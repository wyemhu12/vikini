# Episodic Memory — Chat, SSE Streaming, Live Voice & File Upload Lifecycle

- **Domain**: Chat UI/Hooks, Multi-Provider SSE Streaming, Live Voice, Context Caching & Composer Uploads
- **File Globs**: `src/app/api/chat-stream/**`, `src/app/api/live/**`, `src/lib/features/chat/**`, `src/lib/features/live/**`, `src/lib/features/files/**`, `src/app/features/chat/**`
- **Last Synced**: 2026-12-18
- **Navigation**: [Memory Index](../INDEX.md) | [Full Historical Archive](../archive/lessons-learned-v1-v2.md)

---

## Active Lessons (`status: active`)

### 2026-12-18: Smart Dictation Language Misclassification, 1.5s Cutoff & Double-Click Race `[status: active]`

- **Symptom**: Vietnamese speech transcribed as Chinese (`到了哥宾哥海鲜咖喱蟹的壳。`), dictation stopped automatically after ~1.5s / first phrase, and clicking the Mic button required 2+ clicks to activate.
- **Root Cause**: `LIVE_MODEL_IDS.TRANSCRIBE_LIVE` used previous-gen `gemini-3.5-transcribe-live` without `languageCodes`; `audioPcmCapture.ts` used default OS sample rate and `pcm16-processor.js` decimated without anti-aliasing (and passed `ratio <= 1` untouched as 16kHz); `useSmartDictation.ts` tore down the session on the first `inputTranscription`, used a 3s/0.015 RMS silence stop, and had no synchronous `isConnecting` state or `sessionGenRef` guard.
- **Prevention Rule**: Use `gemini-transcribe-live-1` with explicit `languageCodes: ["vi-VN", "en-US"]` for Vietnamese UI; request `AudioContext({ sampleRate: 16000 })` with cross-quantum boxcar downsampling and linear upsampling; keep SMART sessions open across committed `inputTranscription` updates until manual stop or 12s silence (RMS `0.006`); gate startup/teardown with monotonic `sessionGenRef`, synchronous `isConnecting` spinner UI, parallel mic+token acquisition, and a bounded PCM pre-connect buffer.

### 2026-12-18: Live Silence Countdown & WebRTC Activity Monitoring `[status: active]`

- **Symptom**: During Vikini Live WebRTC calls, a yellow `"no speech detected"` countdown appeared while the AI was actively telling a story, and speaking during the countdown failed to cancel auto-disconnect.
- **Root Cause**: `parseLiveInteractionEvent` dropped Live Interactions streaming events (`output.audio.*`, `output.transcript.*`, `output.interrupted`, `media.active`, top-level `function_call`); `openLiveConnection` had no RMS monitor on the WebRTC primary path (only WebSocket fallback); `startLiveSessionTimers` did not pause/reset while `rt.isSpeaking` was true.
- **Prevention Rule**: Parse the full Live Interactions `ServerEvent` union (`liveEventParser.ts` + `liveEventPump.ts`), attach echo-free `AnalyserNode` RMS monitors on both local mic and remote AI WebRTC streams (`audioStreamMonitor.ts`), and pause/refresh the silence clock whenever `rt.isSpeaking` is true or transitions.

### 2026-12-18: Live Session Lock TOCTOU, Wire Event Schema & Unmount Generation Guards `[status: active]`

- **Symptom**: Concurrent `POST /api/live/token` bypassed Redis locks when `reconcilePendingLiveSession` unconditionally deleted `activeKey` or lacked `SET NX EX`; `useVikiniLiveSession` sent malformed image turns; `useSmartDictation` closed the WebSocket before final transcripts flushed.
- **Root Cause**: Redis read-check-mutate ran across multiple calls outside Lua; teardown didn't invalidate `connectionGenRef`; SDK payload assumed untyped records instead of `ClientEvent`.
- **Prevention Rule**: Run Redis lock acquisition, orphan reconciliation, metadata updates, and conditional release inside single-RTT Lua scripts (`liveSessionLockScripts.server.ts`); gate async hooks (`teardown` → `fetch` → `openConnection` → `pump`) with monotonic `connectionGenRef` and explicit `ClientEvent` typing; call `cancelPendingFlush()` + flush await before closing WS. _(Source: Archive L1069)_

### 2026-12-17: Streaming Continuation Safety & Mock Reader Teardown `[status: active]`

- **Symptom**: Attachment-only chat submits dropped queued files; mid-stream Gemini retries ran after tokens emitted; continuation streams swallowed errors; minimal test reader mocks threw on unguarded `reader.releaseLock()`.
- **Root Cause**: Continuation loops diverged from `consumeGeminiChunk`; client reader cleanup assumed full `ReadableStreamDefaultReader`.
- **Prevention Rule**: Share `consumeGeminiChunk` with explicit error rethrow across continuations; guard optional Web Stream methods (`if (typeof reader.releaseLock === "function") reader.releaseLock()`). _(Source: Archive L1044–1068)_

### 2026-12-07: `loadingMessages` Leak on Aborted Load, `await mutate()` Race & Search Toggle Desync `[status: active]`

- **Symptom**: Switching or creating New Chat left Chat permanently stuck on `"Đang tải..."` spinner (`loadingMessages === true`); web search toggle desynced (`alwaysSearch` unwired) and naive XML truncation split tags.
- **Root Cause**: `resetChatUI()`/`handleNewChat()` nulled `loadAbortRef` before `finally`, skipping `setLoadingMessages(false)`; `createConversation()` activated the new ID before `await mutate()`.
- **Prevention Rule**: Clear boolean loading refs through one shared `abortMessageLoad()` primitive (with `finally` handling `ref.current === null`); gate early entity activation on `onBeforeActivate?.(id) !== false`; sync downstream refs BEFORE setting active ID. _(Source: Archive L278–296, L644–659)_

### 2026-11-21: Composer Upload Blind Window, Swap-Free In-Place Morph & `withIdleTimeout` Leaks `[status: active]`

- **Symptom**: Quick-pressing `Enter` after picking a file dropped the image during `ensureConversationId()`; completed uploads rendered duplicate cards; `withIdleTimeout` leaked timers and called `processPostStream` after failures; Claude `code_execution` appeared frozen.
- **Root Cause**: File enqueue awaited async conversation creation (`300–800ms`); mismatched keys (`tempId` vs `file.id`); `blob:` previews violated CSP (`img-src 'self' data: https:`).
- **Prevention Rule**: Enqueue optimistic uploads synchronously BEFORE awaiting conversation creation, and cancel queued auto-sends BEFORE lowering busy flags on error; bind `renderKeyByFileId` + `data:` previews (never `blob:`) for atomic 0ms morphing; always consume `codeExecutionStatus`/`webSearchStatus`/`webFetchStatus` SSE meta events; clear `Promise.race` timers in `finally` with `iterator.return()` and skip `processPostStream` when `streamFailed === true`. _(Source: Archive L959–1043)_

### 2026-10-24: `thoughtSignatures` Context Forwarding, Reasoning Budget & Composite Context Cache `[status: active]`

- **Symptom**: Multi-turn Gemini 3/4 tool chats lost `thoughtSignatures`; DeepSeek V4 thinking models exhausted `8,192` output tokens before answering; GEM personas using `CachedContent` plus `tools` threw 400 `INVALID_ARGUMENT`.
- **Root Cause**: `contextBuilder.ts` stripped `meta.thoughtSignatures`; reasoning tokens shared `max_tokens`; `generateContentStream` passed `tools` alongside `cachedContent`.
- **Prevention Rule**: Forward `thoughtSignatures` through `contextBuilder.ts` → `mapMessages`; provision reasoning headroom (`maxOutputTokens` >= 16k–65k) and emit structured SSE `meta` notices rather than hardcoded text; bundle `tools` + `toolConfig` + `systemInstruction` inside `ai.caches.create()` and omit them when referencing `cachedContent`. _(Source: Archive L486–493, L562–593, L839–866)_

### 2026-10-08: Dedicated `event: thinking` Protocol, Multi-Turn File Leak & Abort Persistence `[status: active]`

- **Symptom**: Thinking leaked into exported prose; inactive prior-turn PDFs bloated subsequent prompts; aborted SSE streams wiped partial output via premature SWR `mutate()`.
- **Root Cause**: Coupled `<think>` text with answer stream; missing abort checks around `req.signal` and client `mutate()`.
- **Prevention Rule**: Stream thinking over dedicated `event: thinking` and encrypt `meta.reasoning` at rest (AES-GCM); inject newly uploaded attachments cleanly without re-sending stale binary parses; wire `req.signal.addEventListener("abort", ...)` to tear down upstream streams and skip blind SWR overwrites on partial abort; validate `OpenAI` history (`normalizeOpenAIMessages`: `image_url` only in user turns); close Vitest stream reader mocks explicitly so RAF loops do not leak OOM. _(Source: Archive L304–366, L660–674, L751–779)_

---

## Deprecated / Superseded Lessons (`status: deprecated`)

| Original Date & Topic                                                                 |    Status    | Why Superseded                                                                                                                                                                                              | Archive Link                                              |
| :------------------------------------------------------------------------------------ | :----------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| `2026-06-28` / `2026-07-01` / `2026-07-03`: Deep Research UI & SSE Pollers            | `deprecated` | Deep Research feature & `/api/deep-research/*` routes were removed from Vikini; core rule ("preserve `undefined` initializing states & close multi-phase SSE at phase boundaries") still applies generally. | [L232–252, L528–559](../archive/lessons-learned-v1-v2.md) |
| `2026-05`: Gemini 2.5 single-tool-category limit (`includeServerSideToolInvocations`) | `deprecated` | Gemini 2.5 models are retired; Vikini 3.0 runs Gemini 3/4 family (`includeServerSideToolInvocations: true` with tool ID passthrough).                                                                       | [L478–485](../archive/lessons-learned-v1-v2.md)           |
