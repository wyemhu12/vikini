# CHANGELOG -- Vikini

> Agent MUST update this file after every task that involves code changes.
> Format: newest entries first.

> [!NOTE]
> Các bản ghi lịch sử phát hành từ ngày 2026-12-21 trở về trước được lưu trữ nguyên vẹn tại [CHANGELOG Legacy Archive](./archive/CHANGELOG-legacy.md).

---

## 2026-12-23: Story Bible Rewrite Written-Chapters Grounding & Live AI Streaming Feedback

- **Written-Chapters Grounding (`writtenChaptersContext.ts`, `storyConstants.ts`, `streamSchemas.ts`, `streamRequestBody.ts`, `promptBuilder.ts`, `featureDirectives.ts`, `NovelcrafterStudioApp.tsx`)**: Added leaf-level `countWrittenChapters()`, `buildWrittenChaptersContext()`, and `formatWrittenChaptersXmlBlock()` (fair water-filling, 60/40 head+tail slicing before XML escaping, inline beat stripping); wired `chapters` from `NovelcrafterStudioApp` into `writtenChapters` for `bible:synopsis` and `bible:outline`, added `<preceding_prose>` grounding for `bible:scenes` rewrite, and relaxed the empty-section rewrite guard when written manuscript content exists.
- **Live Story Bible Streaming Feedback (`novelcrafterStreamStore.ts`, `novelcrafterStreamTypes.ts`, `novelcrafterStreamHelpers.ts`, `StoryBibleStreamingStatusCard.tsx`, `StoryBibleSectionCard.tsx`, `StoryBibleWorkspace.tsx`, `ChapterDraftBeatsCard.tsx`, `vi.ts`, `en.ts`)**: Exposed `bibleTarget` and `actionMode` in streaming metadata; pinned the Story Bible streaming banner outside the scroll container; added per-card `StoryBibleStreamingStatusCard` (spinner, `m:ss` elapsed clock, connecting/thinking/writing phases, thinking disclosure, inline Stop button), active spinners/labels on `Generate`/`Rewrite`/`Beats`/`Summarize`, auto-open for collapsed target sections, and rewrite hints/disabled `Run` guard with 7 matched VI/EN translation keys.

---

## 2026-12-22: CSS Units Standardization (`rem` Typography, `dvh` Overlays & Lint Governance)

- **Typography, `cn()` & ESLint**: Migrated 17 UI files (36 `text-[...px]` tokens) to Vikini 3.0 tokens/`rem` (incl. `ChapterManuscriptEditor` `em`-scaled prose), extended `src/lib/utils/cn.ts` (`extendTailwindMerge` for `text-13`) + `cn.test.ts`, added `vikini-design/no-px-font-size` + tightened `no-sub-12px-text` (`scripts/vikini-design-lint.mjs`, `eslint.config.mjs`, tests), and aligned `InputForm.test.tsx`/`SmartCode.test.tsx` (Loại C).
- **Viewport `dvh` & Governance**: Migrated 18 overlay/stage files (26 lines) from `vh` to `dvh` and removed `max-h-screen` from 3 admin dialogs (`GemsManager`, `PersonasManager`, `RankModelsModal`) to inherit `100dvh` (keeping `ChatApp.tsx` `pt-[12vh] md:pt-[18vh]` to prevent scroll CLS); documented rules in `src/components/AGENTS.md`.

---

## 2026-12-22: Button Standards & UX Upgrade

- **Primitive & Touch Target (`button.tsx`, `utilities.css`, `button.test.tsx`)**: Added `loading?: boolean` to `Button` (width-preserving `opacity-0 select-none gap-[inherit]` wrapper preserving `axe-core` `button-name`, centered `Loader2` `motion-reduce:animate-none`, `disabled`/`aria-busy`/`data-loading`, direct children when idle so flex `gap-*` stays intact, `{...props}` before invariants, and safe `asChild` single-child cloning clearing child `onClick` and forcing `tabIndex={-1}`); added `.touch-target-44` (`44×44px` `::after` under `@media (pointer: coarse)` in `@layer components`).
- **Modals, Forms & Bilingual Hints (`confirm-dialog.tsx`, `CreateProjectModal.tsx`, `AddUserDialog.tsx`, `ChatModalsSection.tsx`, `PersonaEditor.tsx`, `en.ts`, `vi.ts`, tests)**: Adopted `<Button loading>` with `role="status"` SR announcement in `ConfirmDialogHost`; added `submittingRef` re-entry guards and close/input locking in `CreateProjectModal`/`AddUserDialog`; added `noValidate` + `aria-invalid`/`aria-describedby` in `AddUserDialog`; fixed Rename modal CTA `t("save")` → `t("rename")` + Enter guard (Loại C); added 4 matched VI/EN disabled-reason hint keys (`projectNameHintRequired`, `renameChatHintRequired`, `personaSaveHintNameRequired`, `personaSaveHintNoChanges`).
- **Governance (`src/components/AGENTS.md`)**: Documented Button Standards (`<= 5,350B`, `0` GFM tables) covering single primary CTA, action verbs, `loading`, `.touch-target-44`, and `aria-describedby` disabled hints.

---

## 2026-12-22: Fix `PUT /api/novelcrafter/state` 400 `<=100000` Chars Validation Error

- **3-Layer Ephemeral Clamping (`stateLimits.ts`, `novelcrafterStreamHelpers.ts`, `storyTransportApi.ts`, `useNovelcrafterVoiceBridge.ts`)**: Added `clampHistoryCardToLimits()` and `clampEphemeralHistoryAndWorkshop()` (preserving user chapters, `storyBible`, and `plotMatrix` untouched, and preserving object identity when already within limits); applied at history card creation (`thinking <= 100_000`, `content <= 150_000` with `CARD_TRUNCATION_NOTICE`), defensively before `PUT` serialization in `putStoryStateOnServer()` (auto-healing already-stuck stories), and on live Workshop transcripts (`id <= 100`, `content <= MAX_WORKSHOP_MESSAGE_CHARS`).
- **Route Zod Path Diagnostics & Lesson (`src/app/api/novelcrafter/state/route.ts`, `docs/memory/episodes/novelcrafter.md`)**: Prefixed Zod `ValidationError` messages with `firstIssue.path.join(".")` for faster production triage; added unit/integration tests across all 5 files and recorded the `/post-fix` lesson.

---

## 2026-12-22: Novelcrafter Feedback Live Progress & Streaming Status UI

- **Progress Parser & Stream Metadata (`feedbackParser.ts`, `novelcrafterStreamStore.ts`, `novelcrafterStreamTypes.ts`, `novelcrafterStreamHelpers.ts`, `useNovelcrafterStream.ts`)**: Added `FeedbackStreamProgress` and pure `parseFeedbackStreamProgress()` (tracking completed items, `<feedback_ok>`, and XML-free in-flight category/comment preview); added optional `feedbackMode`, `targetChapterId`, and auto-stamped `startedAtMs` to streaming metadata without overwriting on SSE `meta` updates.
- **Live Feedback Streaming UI & Bilingual Copy (`ChapterFeedbackStreamingCard.tsx`, `ChapterFeedbackGutter.tsx`, `ChapterAiToolbar.tsx`, `ChapterEditorWorkspace.tsx`, `vi.ts`, `en.ts`)**: Added live streaming card in the Feedback gutter (7 phase messages, `m:ss` `tabular-nums` elapsed clock, model/gem badges, collapsible `NovelcrafterThinkingDisclosure`, connecting skeleton, dashed XML-free draft preview, Stop button), auto-switch to `"open"` tab + scroll-to-top on start, spinner + `aria-busy` on `[Feedback]` and `Đang nhận xét ({count})...` / `Analyzing ({count})...` on `[Feedback (N)]`, and slim closed-gutter banner (`Xem tiến trình` + `Dừng`); added 10 1:1 VI/EN keys.
- **Tests & Visual QA**: Added/updated co-located tests (`feedbackParser.test.ts`, `novelcrafterStreamStore.test.ts`, `novelcrafterStreamHelpers.test.ts`, `ChapterFeedbackStreamingCard.test.tsx`, `ChapterFeedbackGutter.test.tsx`, `ChapterAiToolbar.test.tsx`); verified via Playwright across Desktop `1440×900` & Mobile `375×812` × Dark/Light (fixed Light-mode contrast on active running gutter button `bg-(--accent)/12` → `bg-(--surface)`).

---

## 2026-12-22: Sheet System Upgrade (Responsive Side, Presets & Swipe-to-Dismiss)

- **Primitive & Callers**: Promoted `useIsDesktop` to `src/lib/hooks/` (`AF-01`, re-exported); added `sheetGesture.ts`; upgraded `SheetContent` (`side="responsive"`, `clamp(320px,36vw,520px)`, `size="auto"|"half"|"full"`, drag handle + momentum swipe-to-dismiss, `useReducedMotion()`, hidden close trigger + tests). Migrated 8 callers + 3 `isInSheet` panels, removed duplicate pill, cleared `X` overlaps, and added `Sheet vs. Dialog` rule in `src/components/AGENTS.md`.

---

## 2026-12-22: Novelcrafter Audit Fixes — Wave 3 (P2)

- **Codex A11y & Bilingual Labels (`CodexEntryList.tsx`, `CodexEntryDetailPanel.tsx`, `CodexChipEditor.tsx`, `CodexRelationsSection.tsx`, `CodexProgressionsSection.tsx`, `CodexAutoExtractModal.tsx`, `UnifiedCodexWorkspace.tsx`, `vi.ts`, `en.ts`)**: Replaced `div[role="list"]` with semantic `<ul role="list">` + `<li>` (`aria-required-children` = 0); bound `<label htmlFor>` via `useId()` across all Codex inputs and separated `<NovelcrafterHelpButton>` & `+` button `aria-label`s (`label` = 0); swapped `text-(--faint)` → `text-(--muted)` and removed `opacity-75` on category counts (`color-contrast` = 0); added `aria-pressed` on filter/scope buttons; added `novelcrafterCodexMentionsCount` & `novelcrafterChapterShort` and replaced hardcoded `Aliases`/`ch`/`Ch.`.
- **Silent Catch Logging, Modularization, Tests & Docs**: Added metadata-only `logger.warn`/`logger.debug` across 9 files (0 prose/ciphertext/secrets) and intent comments on 4 probe files; extracted `useStudioWorkspaceActions.ts` reducing `NovelcrafterStudioApp.tsx` (`813 -> 631` lines); synced `src/app/api/AGENTS.md` (`quick-check/route.ts` `60s`); added `storySchemas.test.ts` + `useStudioWorkspaceActions.test.ts` + A11y/logging tests; archived Wave 1–2 & Wave 3 plans (`16/16` Visual QA shots, `0` overflow, `0` serious/critical `axe-core`).

---

## 2026-12-22: Novelcrafter Audit Fixes — Wave 1 (P0) & Wave 2 (P1)

- **Wave 1 — Stuck Stop Banner, Editor Read-Only, Goals & QuickCheck**: Fixed stuck red Stop banner and permanent `readOnly` lock on manual stop via `markRunStopped`/`completeRun` in `streamRunRegistry.ts` (`useNovelcrafterStreamGuards.ts`, `useNovelcrafterStream.ts`, `novelcrafterStreamHelpers.ts`, `useDirectStreamBridge.ts`, incl. `hasNotifiedStartedRef` & `prevInline` cleanup before `feedback`). Guarded `scheduleDocEmit`, `flushPendingChanges`, and `useTiptapEditorSync` against committing preview text while `readOnly`; deduplicated Writing Goals deltas by `(storyId, chId)`; removed render-phase `getFreshChapterProse()` from `useChapterQuickCheck.ts` (Loại C).
- **Wave 1 — UI Overlap, Sticky & Narrow Panes**: Added `isInSheet` + `pr-12` in `CodexEntryDetailPanel`/`UnifiedCodexWorkspace` (single `X` button) and Sheet headers; moved docked `ChapterSelectionToolbar` after `<EditorContent>`; swapped `overflow-hidden` → `overflow-x-clip` in `NovelcrafterPlotMatrixView`; repositioned `NovelcrafterMobileAiDock` badge; measured actual height in `EditorSlashMenu`; added `flex-wrap`/`min-w-0`/`shrink-0`/`whitespace-nowrap`/`sm:pl-8` across 12 narrow-pane components.
- **Wave 2 — Persistence, Codex Extract, Dedup, Collector & Client Races**: Fixed corrupted normalized story recovery (`p_expected_version` + per-chapter `version` lift + 409 fallback in `storyPersistence.server.ts`); charged `codex-extract` quota only when `analyzedChars > 0`, added JSON mode + 50s timeout + `502 CODEX_EXTRACT_INVALID_JSON`; added `claimUniqueId` suffix-safe dedup across `codexLimits`/`storyBibleLimits`/`stateLimits`; aborted upstream stream on `maxCollectedChars` (`finishReason: "length"`, Loại C); preserved `unflushedScope` on `rate_limited`/`destructive_rejected`/`error` (keeping `TC-P2-09 (4)`); fixed Workshop/Codex/InlineDiff/Transport draft promotion, un-rate feedback, `Ctrl+S` load guard, `useTiptapEditorSync` IME reset, `titleDraft`/`beatDrafts` flush on switch, `indexedDbDraftStore` `writeSeqByKey` TOCTOU guards, and unmount cleanup (`ChapterManuscriptEditor`, `NovelcrafterWriteStage`, `useNovelcrafterCatalog`).

---

## 2026-12-22: Toast System Rules Upgrade (`toastStore` + `ToastContainer`)

- **`toastStore.ts`, `animations.css`, `ToastContainer.tsx` (+ tests)**: Added `computeToastDuration()` (`4s + 1s/10w`, `+1s` error, `7s` action floor, `10s` cap, verbatim override), `count` repeat badge (`×N`), `MAX_VISIBLE_TOASTS = 3` smart eviction, `120ms` `.toast-exit`, `Escape` dismiss (overlay-safe), pointer swipe-to-dismiss, `action` button (`onRemove` before `onClick`), split `alert`/`status` roles, and mount `document.hidden` sync.
- **Retry/Undo Wiring**: Added `Retry` (`t("tryAgain")`) on `SidebarItem`, `ProjectNode`, `FileManagerPanel`; added `Undo` (`t("undo")`, `studioPromptHistoryCleared`) on Image Studio `usePromptHistory`/`useImageGenStudio` (+ tests).
- **Governance**: Documented Vikini Toast Standards in `src/components/AGENTS.md` (auto reading-time duration, single host/queue dedupe, Retry/Undo + `isMountedRef`, WAI-ARIA split, pause, `Escape`, `.toast-exit`, pointer swipe).

---

## 2026-12-22: Novelcrafter Quick Check (Multi-Model & Multi-Chapter) + Cross-Chapter Feedback Mode

- **Quick Check Multi-Model & Multi-Chapter (`quickCheckTypes.ts`, `quickCheckScope.ts`, `streamProviders.server.ts`, `novelcrafterStrataProvider.server.ts`, `collectNovelcrafterText.server.ts`, `quickCheck.server.ts`, `quick-check/route.ts`)**: Added model selection defaulting to `"inherit"` (story master model) with `gemini-decision-1` pinned as Recommended + interactive tooltip, free daily quota across all models (`requireApprovedUser`, rate limit 20 req/60s, `assertModelAllowedForUser`, IDOR ownership, Strata `503`/`429` admission), `maxDuration = 60`, `MIN_REASONING_OUTPUT_TOKENS = 4096`, `responseMimeType` scoped strictly to Gemini, and sequential multi-chapter execution (`current`/`range`/`all`, caps 20 Decisions / 10 LLM) with Stop preservation fix (`useChapterQuickCheck.ts` guards `stoppedRef.current` before `clearDeferredStaleState()`), short-chapter skip (`< 50` chars), HTTP 429 graceful stop, and race-free editor flush guards (`useNovelcrafterStream.ts` `useLayoutEffect`, `useTiptapManuscriptEditor.ts`, `useTiptapEditorSync.ts`).
- **Cross-Chapter Feedback Mode (`crossChapterFeedback.ts`, `storyConstants.ts`, `streamSchemas.ts`, `contextBudget.ts`, `promptBuilder.ts`, `streamRequestBody.ts`, `promptActions.ts`, `CrossChapterFeedbackPanel.tsx`, `useDirectStreamBridge.ts`, `NovelcrafterHistoryPane.tsx`, `NovelcrafterHistoryCardItem.tsx`)**: Added `feedback:cross_chapter` (37 -> 38 Prompt Studio actions) analyzing 2..50 summarized chapters in a single `/api/novelcrafter/stream` call (1 daily quota) with water-filling budget truncation before XML escaping and integer-only `<chapter index="N">` attributes. Routed output strictly to story-wide History Pane cards (`chapterId: undefined`, `subSlot: "feedback"`), bypassing `activeChapter.feedbackItems`. Updated VI/EN translations 1:1 and Visual QA (`Desktop 1440×900` & `Mobile 375×812` × Dark/Light): fixed mobile `<select>` overlap in `QuickCheckModelScopeBar.tsx`, added `aria-label` on `ChapterAiToolbar.tsx` `PopoverContent`, removed `opacity-80` contrast loss on inactive Feedback mode cards in `ChapterAiToolMenus.tsx`, and added `tabIndex={0}` on scrollable `role="tabpanel"` in `ChapterQuickCheckDialog.tsx` (`0` overflow, `0` serious/critical `axe-core` issues across all 8 captures).
- **Collapsible Streaming Thinking & History Header Fix (`NovelcrafterThinkingDisclosure.tsx`, `NovelcrafterWorkshopChatPane.tsx`, `NovelcrafterHistoryPane.tsx`)**: Replaced non-interactive streaming thinking boxes with a reusable `NovelcrafterThinkingDisclosure` toggle (`aria-expanded`, auto-scroll when open & streaming, state preserved across chunks) and added `flex-wrap` on `NovelcrafterHistoryPane` header so `?` never overlaps the `"Tất cả"` filter pill on narrow panes.
- **Zero-Issue Editorial Feedback (`outputContracts.ts`, `feedbackParser.ts`, `ChapterFeedbackCard.tsx`, `vi.ts`, `en.ts`)**: Changed feedback floor from `3`/`1` to `0` (`0 to 6`, `0 to 10` for `copy_editing`) with anti-nitpick & abstain rules plus `<feedback_ok>` / empty-JSON parsing into `NO_ISSUES` green confirmation cards (`--success` tokens).
