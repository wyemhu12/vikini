# Implementation Plan: Novelcrafter Phase 7 — Beat-by-Beat Chapter Drafter (2,500–5,000 Words), 3 Next-Beat Choices, Chapter Health & 1-Click AI Polish, Batch Summarize & Quick Check History

- **Date**: 2026-12-23
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 1 — Standard Feature
- **Author**: Orchestrator
- **Approval**: `[PLAN_APPROVED]`

## Technical Plan

### 1. Goal & Out of Scope

#### Goal

Complete the AI-first drafting and editing workflow for One-Shot and 4–20 chapter short stories (2,500–5,000 words/chapter):

1. **Beat-by-Beat Chapter Drafter** (`beatDrafter.ts`, `useBeatByBeatDrafter.ts`, `BeatProgressStrip.tsx`): Draft 2,500–5,000 word chapters scene-by-scene (single-beat Director mode or Auto-Draft Full Chapter sequential loop with live progress, Stop/Pause, pre-run Snapshot safety, and optional Auto-Summarize).
2. **3 Next-Beat Choices** (`chapterDirectorPrompts.ts`, `NextBeatChoicesCard.tsx`): 1-click bottom selector suggesting 3 distinct narrative directions (_Đẩy kịch tính_ / _Twist bất ngờ_ / _Đào sâu tâm lý_); picking appends the beat and drafts it.
3. **Chapter Health Bar & 1-Click AI Polish** (`chapterHealth.ts`, `ChapterHealthPolishPanel.tsx`): Deterministic local prose health score (0–100, AI-slop cliché count, dialogue ratio) + unified responsive `Sheet` with 3 selectable polish layers, inline word-level red/green Diff cards, and 1-click Accept / Accept All (auto-creating a Snapshot first).
4. **Batch AI Summarize & Quick Check History** (`useBatchChapterSummarizer.ts`, `quickCheckHistory.ts`, `CrossChapterFeedbackPanel.tsx`, `ChapterQuickCheckDialog.tsx`): 1-click batch summarize for missing chapters inside Cross-Chapter Feedback, and persistent latest 10 Quick Check runs per story in `localStorage`.

#### Out of Scope

- No `*.server.ts`, `src/app/api/**`, DB migration, auth, or `.agents/**` edits.
- Keep `MAX_WRITE_LENGTH_WORDS` (`4000`), `NOVELCRAFTER_WRITE_LENGTH_OPTIONS` (`[300, 600, 1000, 2000]`), and `ALL_PROMPT_ACTION_KEYS` (`38` keys) unchanged.
- Do not add controls inside `NovelcrafterTopBar` `<header>`.

### 2. Implementation Steps

1. **Step 1 — Domain Logic (`src/lib/features/novelcrafter/`)**
   - [MODIFY] `storyConstants.ts`
   - [MODIFY] `streamSchemas.ts`, `streamSchemas.test.ts`
   - [NEW] `beatDrafter.ts`, `beatDrafter.test.ts`
   - [NEW] `chapterDirectorPrompts.ts`, `chapterDirectorPrompts.test.ts`
   - [NEW] `chapterHealth.ts`, `chapterHealth.test.ts`
   - [NEW] `quickCheckHistory.ts`, `quickCheckHistory.test.ts`
   - [MODIFY] `featureDirectives.ts`, `featureDirectives.test.ts`
   - [MODIFY] `promptBuilder.ts`, `promptBuilder.test.ts`
2. **Step 2 — Client Hooks & Helpers (`src/app/features/novelcrafter/`)**
   - [MODIFY] `utils/storyWizardStream.ts`, `utils/storyWizardStream.test.ts`
   - [NEW] `hooks/useBeatByBeatDrafter.ts`, `hooks/useBeatByBeatDrafter.test.ts`
   - [NEW] `hooks/useBatchChapterSummarizer.ts`, `hooks/useBatchChapterSummarizer.test.ts`
   - [MODIFY] `hooks/useChapterQuickCheck.ts`
3. **Step 3 — Bilingual Copy**
   - [MODIFY] `src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`
4. **Step 4 — UI Components & Workspace Integration**
   - [NEW] `components/BeatProgressStrip.tsx`, `components/BeatProgressStrip.test.tsx`
   - [NEW] `components/NextBeatChoicesCard.tsx`, `components/NextBeatChoicesCard.test.tsx`
   - [NEW] `components/ChapterHealthPolishPanel.tsx`, `components/ChapterHealthPolishPanel.test.tsx`
   - [MODIFY] `components/ChapterEditorWorkspace.tsx`
   - [MODIFY] `components/NovelcrafterWriteStage.tsx`
   - [MODIFY] `components/CrossChapterFeedbackPanel.tsx`
   - [MODIFY] `components/ChapterAiToolMenus.tsx`
   - [MODIFY] `components/ChapterAiToolbar.tsx`
   - [MODIFY] `components/ChapterQuickCheckDialog.tsx`
5. **Step 5 — Verification, Visual QA & Closure**
   - [MODIFY] `docs/CHANGELOG.md`

### 3. Verification Plan

1. Run targeted Vitest suites (`--reporter=dot`).
2. Run `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
3. Run Playwright Visual QA via `node scripts/visual-qa-runner.mjs` across Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light, inspect every PNG via `read_file`.
4. Update `docs/CHANGELOG.md` and mark this plan `Status: Completed`.
