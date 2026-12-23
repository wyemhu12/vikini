# Episodic Memory — Novelcrafter Studio Lifecycle, Diffs & Prompts

- **Domain**: Novelcrafter Manuscript Editor, Story Sync Coordinator, Quota Reservation, XML Prompt Safety & Strata Routing
- **File Globs**: `src/app/features/novelcrafter/**`, `src/lib/features/novelcrafter/**`, `src/app/api/novelcrafter/**`
- **Last Synced**: 2026-12-22
- **Navigation**: [Memory Index](../INDEX.md) | [Full Historical Archive](../archive/lessons-learned-v1-v2.md)

---

## Active Lessons (`status: active`)

### 2026-12-23: Story Wizard `braindump` Stripped by `pruneStoryBibleForStream` & Masked by Metadata Fallback `[status: active]`

- **Symptom**: Entering an idea in Guided AI Story Wizard (`StoryGuidedWizardCard.tsx`) and clicking Interview or Build Blueprint generated a completely unrelated story.
- **Root Cause**: `needsBraindumpForStream()` did not allowlist `wizardTask: "interview" | "blueprint"`, so `pruneStoryBibleForStream()` wiped `storyBible.braindump` to `""`. `streamSchemas.ts` passed because `customInstruction` held `"Target chapter count: ..."`, and `featureDirectives.ts` fell back `idea = braindump || customInstruction`, feeding chapter-count metadata into `<story_idea>`.
- **Fix**: Allowlisted `wizardTask: "interview" | "blueprint"` in `needsBraindumpForStream()` and `keepBraindump` (plus `keepStyle` for `blueprint`); removed `customInstruction` fallback from `streamSchemas.ts` and `featureDirectives.ts`; added `<story_idea>` fidelity rules in `storyWizardPrompts.ts`; passed `braindumpVisibleToAI: true`/`styleVisibleToAI: true` explicitly in `StoryGuidedWizardCard.tsx`; added full-pipeline unit tests and E2E request-body assertions.
- **Prevention Rule**: Any new `wizardTask` relying on a Story Bible field MUST be allowlisted in `pruneStoryBibleForStream.ts`, and schema/directive guards MUST validate that required field directly instead of accepting metadata `customInstruction` as a fallback.

### 2026-12-23: Codex Auto-Extract `thinkingMode: "minimal"`, JSON Repair/Salvage & Localized Errors `[status: active]`

- **Symptom**: Running Codex Auto-Extract on `deepseek-v4.1-flash-1214-uncensored-thinking` returned `502 CODEX_EXTRACT_INVALID_JSON` (`outputChars: 7540`), and the UI toast surfaced production's generic English `"An internal error occurred. Please try again later."` with no inline modal error.
- **Root Cause**: `codexExtract.server.ts` omitted `thinkingMode: "minimal"`, letting reasoning models emit verbose/malformed/truncated JSON without `responseMimeType` enforcement; `extractJsonObjectFromModelText` broke on trailing commas, literal newlines inside strings, prose `{}` after fences, and mid-entry truncation; `reconcileCodexExtractProposals` rejected the entire payload on a single invalid field; `useCodexAutoExtract` ignored `error.code`.
- **Fix**: Passed `thinkingMode: "minimal"` + strict concise RFC 8259 prompt rules (<= 15 entries/updates) + `finishReason` warning log in `codexExtract.server.ts`; upgraded `extractJsonObjectFromModelText` with fenced block scanning, string-aware balanced brace extraction, newline/trailing-comma repair, and truncated-array salvage; switched `reconcileCodexExtractProposals` to per-item normalization (aliases, casing, `null`s, clamping); mapped `CODEX_EXTRACT_INVALID_JSON` and `>= 500` in `useCodexAutoExtract` to localized VI/EN copy and rendered an inline `role="alert"` banner inside `CodexAutoExtractModal`.
- **Prevention Rule**: Any structured-JSON server extractor calling multi-provider LLMs MUST pass `thinkingMode: "minimal"`, use string-aware JSON repair + truncated-item salvage + per-item reconciliation, and map server error codes to localized inline alerts rather than displaying raw `sanitizeError` English strings.

### 2026-12-23: Ground Story Bible Rewrite on `<written_chapters>` & Keep Streaming Status Visible `[status: active]`

- **Symptom**: Clicking `Rewrite` on Story Bible `Synopsis`/`Outline` when chapters were already written ignored the manuscript (or threw `ValidationError` on empty `Synopsis`), and users saw no running AI feedback because the streaming banner sat at the non-sticky top of the scroll container while the rewrite bar closed immediately.
- **Root Cause**: `NovelcrafterStudioApp.tsx` did not pass `chapters` into `useNovelcrafterStream`; `promptBuilder.ts` omitted written manuscript content for `bible:synopsis`/`bible:outline` (and `preceding_prose` for `bible:scenes` rewrite); `featureDirectives.ts` rejected empty rewrites without checking written chapters; `novelcrafterStreamStore.ts` lacked `bibleTarget`/`actionMode`; and `StoryBibleWorkspace.tsx` rendered its streaming banner inside `overflow-y-auto`.
- **Fix**: Added leaf-level `writtenChaptersContext.ts` (fair water-filling, 60/40 head+tail slicing before XML escaping, inline beat stripping), optional `writtenChapters` schema/prompt wiring for `bible:synopsis`/`bible:outline` plus `bible:scenes` rewrite prose grounding, `bibleTarget`/`actionMode` in `novelcrafterStreamStore.ts`, pinned non-scrolling banner + per-card `StoryBibleStreamingStatusCard` (spinner, `m:ss` clock, connecting/thinking/writing phases, inline Stop) + active button spinners on `StoryBibleSectionCard` and `ChapterDraftBeatsCard`, and 7 matched VI/EN translation keys.
- **Prevention Rule**: Any Story Bible AI action that summarizes or aligns with the manuscript MUST ground against freshly flushed `writtenChapters` (with XML escaping applied after slicing) rather than throwing on empty target fields; always pin streaming banners outside `overflow-y-auto` containers and show per-card live status during reasoning/thinking phases.

### 2026-12-22: Clamp History Card Thinking/Content at Creation & Pre-PUT Boundary `[status: active]`

- **Symptom**: `PUT /api/novelcrafter/state` failed repeatedly with `400 VALIDATION_ERROR: Too big: expected string to have <=100000 characters` (`Retry save (Ctrl+S)` / `Failed to save story state`) after long reasoning turns (e.g., DeepSeek V4.1 Flash Uncensored).
- **Root Cause**: `createNovelcrafterHistoryCard()` stored raw unbounded `thinking` and `content`, exceeding `NovelcrafterHistoryCardSchema.thinking` (`max(100_000)`). Because `putStoryStateOnServer()` only checked total JSON byte budget (`1.8 MB`) and never clamped ephemeral per-field caps before `PUT`, any oversized card permanently jammed retries.
- **Fix**: Exported `clampHistoryCardToLimits()` and `clampEphemeralHistoryAndWorkshop()` in `stateLimits.ts` (touching only `historyCards` and `workshopMessages`, never user chapters/Story Bible), applied them in `createNovelcrafterHistoryCard()` and `putStoryStateOnServer()` (auto-healing stuck stories), clamped live transcript turns in `useNovelcrafterVoiceBridge.ts`, and included `firstIssue.path.join(".")` in `PUT /api/novelcrafter/state` Zod `ValidationError` messages.
- **Prevention Rule**: Every client producer that appends AI-generated records into synced story state (`historyCards`, `workshopMessages`, live transcripts) MUST clamp fields to the exact Zod schema limits at creation time AND defensively before `PUT` serialization; API Zod `ValidationError` messages should include the failing `issue.path` without exposing user data.

### 2026-12-17: Tiptap ProseMirror `useLayoutEffect` Flush & Inline Diff Guard `[status: active]`

- **Symptom**: Rapid chapter switching or unmount lost debounced ProseMirror edits or wrote them into the wrong chapter; Inline Diff `Tab` fired after story switch or unmount; backup import skipped full-story `PUT`; multi-chapter saves flagged only a single dirty scope.
- **Root Cause**: `useEffect` cleanup ran after `useEditor` destroyed the ProseMirror view; uncaptured chapter commit callback read current active chapter at flush time.
- **Prevention Rule**: Capture `(storyId, chapterId, commitCallback)` at keystroke time and flush pending Tiptap timers inside `useLayoutEffect` BEFORE ProseMirror teardown; verify active story/chapter epoch in Inline Diff handlers and filter AI refusal strings from diff output. _(Source: Archive L1044–1056)_

### 2026-10-24: Prompt XML Escaping Boundaries, Quota `.finally()`, Read-Only `GET` & Strata Routing `[status: active]`

- **Symptom**: Escaping XML inside `storyBibleSerializer.ts` leaked HTML entities into exports; `PUT` corruption overwrote stories on `200` decryption errors or blank fallbacks; `streamQuotaGuard` double-counted concurrent streams; `GET` state fetches deleted duplicate rows by `created_at`; `strata-local` fell through to OpenRouter; feedback replies hit 5k schema cap; SSE cutoff without `done` looked complete.
- **Root Cause**: Mixing export serialization with XML prompt assembly; resetting corrupt stories to defaults; mutating DB in `GET` handlers; omitting `providerId === "local"` parity.
- **Prevention Rule**: Escape XML (`escapeXmlPromptText`) strictly at the prompt assembly boundary after character slicing (decode in parser) and strip `<studio_context>` clutter; block unconfirmed shrinkage `< 20%` (`409`) and corrupt decryption (`500 STORY_STATE_CORRUPTED`, never silent blank fallback); keep `GET` read-only and dedup after CAS success; release Redis in-flight quota in `.finally()` immediately after durable DB commit; keep `ModelSelector` providers synced across both Chat and Novelcrafter; use uppercase SDK enum `ThinkingLevel` (`@google/genai`). _(Source: Archive L594–612, L787–866)_

### 2026-10-15: Store Isolation, Ref-Tracked Sync Metadata & DOM Mirror Scroll Positioning `[status: active]`

- **Symptom**: Entering `/novelcrafter` with a regular Chat ID triggered 400 errors every 900ms; updating React state with `serverVersion` after background `PUT` caused `<textarea>` cursor jumps; `null -> newStoryId` draft creation self-aborted the first stream; model behavioral refusals overwrote chapters; character-ratio scroll missed feedback quotes.
- **Root Cause**: Shared `selectedConversationId` wasn't checked against `MODEL_IDS.NOVELCRAFTER`; React state held persistence metadata; `[entityId]` cleanup canceled initial promotion runs.
- **Prevention Rule**: Validate `selectedConversationId` against `MODEL_IDS.NOVELCRAFTER` (`storySyncCoordinator.ts`); store `serverVersionRef` in a `useRef` (never `setStoryState` on background sync); guard draft promotion effects with `isPromoting` + dedicated `useEffect(..., [])` unmount cleanup; bind direct streams to `{ storyId, chapterId, baseContent }` with `isLikelyModelRefusalOutput` rollback; validate model aliases strictly in `isModelAllowedById`; measure feedback scroll offsets with a 24-property computed DOM mirror inside `requestAnimationFrame`. _(Source: Archive L675–710, L914–922)_
