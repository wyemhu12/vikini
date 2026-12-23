# Implementation Plan: Story Bible Rewrite Written-Chapters Context & Live AI Running Feedback

- **Date**: 2026-12-23
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 1 — Standard Feature/Bugfix
- **Author**: Orchestrator
- **Approval**: `[PLAN_APPROVED]`

## Technical Plan

### 1. Goal & Out of Scope (What We're NOT Doing)

#### Goal

Fix two issues in Novelcrafter Studio Story Bible:

1. Allow Story Bible Synopsis and Outline (`generate` and `rewrite`) and `bible:scenes` (`rewrite`) to reference written manuscript chapters via `<written_chapters>` (with fair water-filling budget, head+tail slicing, XML escaping, and `ValidationError` only when an empty section has neither instructions nor written content).
2. Show clear, always-visible AI running feedback when streaming in Story Bible: pin the top streaming banner outside the scroll container, add a per-card `StoryBibleStreamingStatusCard` (spinner, elapsed timer, thinking/writing phase, inline Stop button), show active spinners/labels on `Generate`/`Rewrite`/`Beats`/`Summarize` buttons, and show written-chapter/input hints inside the rewrite instruction bar.

#### Out of Scope (What We're NOT Doing)

- Do not alter `selectStoryBibleDependencies` (preserves Case 4A invariant that `bible:synopsis` `<story_bible>` contains only `braindump` + `genre`).
- Do not change database schemas, API route handlers, or add npm dependencies.
- Do not alter existing History Pane or Feedback streaming behavior.

### 2. Skills Loaded & Verified Versions

#### Skills Loaded

- `.agents/rules/00-core.md` — TS strict, no `any`, no `console.log`, co-located tests, no mutating git.
- `.agents/rules/01-workflow.md` — Tier 1 plan gate, PowerShell verification, test failure triage.
- `.agents/rules/02-bilingual-writing.md` — VI/EN parity via `useLanguage()` + `t("key")`, STE-lite microcopy.
- `.agents/skills/add-translation/SKILL.md` — simultaneous `vi.ts` + `en.ts` edits.
- `.agents/skills/vikini-debug/SKILL.md` — confirmed root causes and `/post-fix` protocol.
- `src/components/AGENTS.md` — Vikini 3.0 tokens, a11y, Button standards.
- `src/lib/AGENTS.md` — layer boundaries `AF-01`..`AF-07`, co-located tests.

#### Verified Versions

- Existing repository dependencies only (no new packages).
- Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4, Vitest, Zod v4, Zustand (verified in repo `package.json`).

### 3. Assumptions

- `countWrittenChapters` counts chapters with non-empty stripped prose (`stripInlineBeatBlocks(ch.content).trim()`) or non-empty `summary`.
- `writtenChapters` uses `computeDynamicContextBudget(effectiveModel).crossChapterSummariesChars` as its fair total budget.
- Existing `StoryBibleWorkspace.test.tsx` and `NovelcrafterViewPanel.test.tsx` assert `novelcrafterBibleStreamingBanner` text and `stopBtn` click when `isStreaming && onStopStream`; we preserve that contract.

### 4. Implementation Steps (Các Bước Thực Hiện)

1. **[NEW] & [MODIFY] Written Chapters Context & Schema**
   - [MODIFY] src/lib/features/novelcrafter/storyConstants.ts
   - [MODIFY] src/lib/features/novelcrafter/streamSchemas.ts
   - [MODIFY] src/lib/features/novelcrafter/streamSchemas.test.ts
   - [NEW] src/lib/features/novelcrafter/writtenChaptersContext.ts
   - [NEW] src/lib/features/novelcrafter/writtenChaptersContext.test.ts
2. **[MODIFY] Stream Request Body, Prompt Builder & Directives**
   - [MODIFY] src/lib/features/novelcrafter/streamRequestBody.ts
   - [MODIFY] src/lib/features/novelcrafter/streamRequestBody.test.ts
   - [MODIFY] src/lib/features/novelcrafter/promptBuilder.ts
   - [MODIFY] src/lib/features/novelcrafter/promptBuilder.test.ts
   - [MODIFY] src/lib/features/novelcrafter/featureDirectives.ts
   - [MODIFY] src/lib/features/novelcrafter/featureDirectives.test.ts
3. **[MODIFY] Stream Store Metadata & App Wiring**
   - [MODIFY] src/lib/features/novelcrafter/novelcrafterStreamStore.ts
   - [MODIFY] src/lib/features/novelcrafter/novelcrafterStreamStore.test.ts
   - [MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamTypes.ts
   - [MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.ts
   - [MODIFY] src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.test.ts
   - [MODIFY] src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx
4. **[MODIFY] Bilingual Translations**
   - [MODIFY] src/lib/utils/translations/vi.ts
   - [MODIFY] src/lib/utils/translations/en.ts
5. **[NEW] & [MODIFY] Story Bible Streaming Feedback UI & Beats Spinner**
   - [NEW] src/app/features/novelcrafter/components/StoryBibleStreamingStatusCard.tsx
   - [NEW] src/app/features/novelcrafter/components/StoryBibleStreamingStatusCard.test.tsx
   - [MODIFY] src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx
   - [MODIFY] src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx
   - [MODIFY] src/app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx
   - [MODIFY] src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx
6. **[MODIFY] Post-Fix Records**
   - [MODIFY] docs/memory/episodes/novelcrafter.md
   - [MODIFY] docs/CHANGELOG.md

### 5. Test Contract

- **Co-located unit & component tests**:
  - `writtenChaptersContext.test.ts`: empty chapters skipped, inline beat blocks stripped, summary+prose combined, head+tail slicing under tight budget, fair water-filling across short+long chapters, XML escaping of `</chapter><evil>&`, `countWrittenChapters`.
  - `streamSchemas.test.ts`: valid `writtenChapters`, duplicate `chapterId` rejected, empty text rejected.
  - `streamRequestBody.test.ts`: patches active chapter prose for `synopsis`/`outline`, omits when empty or other features.
  - `promptBuilder.test.ts`: `<written_chapters>` block emitted for `bible:synopsis`/`bible:outline`, `<story_bible>` Case 4A invariant preserved, `bible:scenes` rewrite includes `<preceding_prose>`.
  - `featureDirectives.test.ts`: empty `synopsis`/`outline` rewrite succeeds with `writtenChapters`, empty `scenes` rewrite succeeds with `chapterProse`, empty rewrite without content/instructions throws `ValidationError`, generate mode adds fidelity instruction when `writtenChapters` exist.
  - `novelcrafterStreamStore.test.ts` & `novelcrafterStreamHelpers.test.ts`: `bibleTarget` and `actionMode` preserved across `beginStreamRun` / `updateStreamMeta`.
  - `StoryBibleStreamingStatusCard.test.tsx` & `StoryBibleWorkspace.test.tsx`: pinned banner, per-card status card phases/timer/Stop button, auto-open collapsed target, rewrite input hints and disabled Run button when empty without written chapters.
- **Verification Gate**: `npm run verify` (`type-check`, `lint`, `test:run`, `node scripts/verify-docs.mjs --strict-shorthand`) exits 0.
- **Visual QA**: Run `node scripts/visual-qa-runner.mjs` if runnable locally without auth blocker.

### 6. Verification Plan

1. Run targeted Vitest suites for all new and modified Novelcrafter files with `--reporter=dot`.
2. Run `npm run verify` (`npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`).
3. Run Playwright Visual QA via `node scripts/visual-qa-runner.mjs` if runnable locally without auth block.
4. Append `/post-fix` lesson to `docs/memory/episodes/novelcrafter.md`, update `docs/CHANGELOG.md`, and mark plan `Status: Completed`.
