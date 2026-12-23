# Implementation Plan: Novelcrafter Phase 6 — Short-Story/One-Shot Mode, Guided AI Story Wizard, Style Studio & Anti-AI-Slop Engine

- **Date**: 2026-12-23
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 1 — Standard Feature
- **Author**: Orchestrator
- **Approval**: `[PLAN_APPROVED]`

## Technical Plan

### 1. Goal & Out of Scope

#### Goal

Reform Novelcrafter Studio for One-Shot (1 chapter) and short stories (4–10 chapters, up to 20 chapters, 2,500–5,000 words/chapter) with AI guidance for beginners:

1. **Story Format & Adaptive Short-Story Context**: Add optional `storyFormat` (`one_shot` | `short_series` | `novella` | `novel`) and `targetChapterWords` (`500..6000`) to `StoryBible`, boost `previousChapterTailChars` up to `28,000` chars (Zod cap `30,000`) for short stories on large/XL models, inject `<story_format>` pacing guidance, and adapt One-Shot UI (`NovelcrafterViewTabs` hides `outline`/`matrix` for 1-chapter One-Shot; `NovelcrafterLeftNavigator` shows Scene Beats outline + word progress bar).
2. **Style Studio & Anti-AI-Slop Engine**: Wire `storyBible.styleMode` (`featured` | `match` | `custom`) into prompt assembly via `stylePresets.ts` (8 curated presets with sample excerpts, Style DNA extraction from pasted prose, and default-on `ANTI_AI_SLOP_RULES`), and replace the plain Style section in `StoryBibleWorkspace.tsx` with `StyleStudioCard.tsx`.
3. **Guided AI Story Wizard (3 Steps)**: Show `StoryGuidedWizardCard.tsx` for fresh empty stories (1. Idea + Format + Target Words + Tone Chips → 2. AI 3–4 multiple-choice interview questions → 3. Full Blueprint preview & 1-click apply populating Title, Synopsis, Codex Entries, Outline, and Chapters with Scene Beats), powered by existing `POST /api/novelcrafter/stream` via optional `wizardTask`.

#### Out of Scope

- No `*.server.ts` edits, no `src/app/api/**` edits, no SQL migrations, no auth changes, and no `.agents/**` edits.
- Keep `NOVELCRAFTER_WRITE_LENGTH_OPTIONS` (`[300, 600, 1000, 2000]`), `MAX_WRITE_LENGTH_WORDS` (`4000`), and `ALL_PROMPT_ACTION_KEYS` (`38` keys) unchanged.
- Do not add extra controls inside `NovelcrafterTopBar` `<header>` (preserves 5-control invariant).
- Do not alter `bible:synopsis` Case 4A invariant (`selectStoryBibleDependencies` returns only `braindump` + `genre`).

### 2. Implementation Steps

1. **Step 1 — Constants, Schemas, Limits & Pruning**
   - [MODIFY] `src/lib/features/novelcrafter/storyConstants.ts`
   - [MODIFY] `src/lib/features/novelcrafter/storySchemas.ts`
   - [MODIFY] `src/lib/features/novelcrafter/storySchemas.test.ts`
   - [MODIFY] `src/lib/features/novelcrafter/storyBibleLimits.ts`
   - [MODIFY] `src/lib/features/novelcrafter/storyBibleLimits.test.ts`
   - [MODIFY] `src/lib/features/novelcrafter/pruneStoryBibleForStream.ts`
   - [MODIFY] `src/lib/features/novelcrafter/pruneStoryBibleForStream.test.ts`
2. **Step 2 — Style Studio Engine & Anti-AI-Slop**
   - [NEW] `src/lib/features/novelcrafter/stylePresets.ts`
   - [NEW] `src/lib/features/novelcrafter/stylePresets.test.ts`
   - [MODIFY] `src/lib/features/novelcrafter/storyBibleDependencies.ts`
   - [MODIFY] `src/lib/features/novelcrafter/storyBibleDependencies.test.ts`
3. **Step 3 — Adaptive Short-Story Context Budget & Guided Wizard Prompts**
   - [MODIFY] `src/lib/features/novelcrafter/contextBudget.ts`
   - [MODIFY] `src/lib/features/novelcrafter/contextBudget.test.ts`
   - [MODIFY] `src/lib/features/novelcrafter/streamSchemas.ts`
   - [MODIFY] `src/lib/features/novelcrafter/streamSchemas.test.ts`
   - [NEW] `src/lib/features/novelcrafter/storyWizardPrompts.ts`
   - [NEW] `src/lib/features/novelcrafter/storyWizardPrompts.test.ts`
   - [MODIFY] `src/lib/features/novelcrafter/featureDirectives.ts`
   - [MODIFY] `src/lib/features/novelcrafter/featureDirectives.test.ts`
   - [MODIFY] `src/lib/features/novelcrafter/promptBuilder.ts`
   - [MODIFY] `src/lib/features/novelcrafter/promptBuilder.test.ts`
   - [MODIFY] `src/lib/features/novelcrafter/streamRequestBody.ts`
   - [MODIFY] `src/lib/features/novelcrafter/streamRequestBody.test.ts`
   - [MODIFY] `src/app/features/novelcrafter/utils/storyCrudActions.ts`
4. **Step 4 — Client Stream Helper & Bilingual Copy**
   - [NEW] `src/app/features/novelcrafter/utils/storyWizardStream.ts`
   - [NEW] `src/app/features/novelcrafter/utils/storyWizardStream.test.ts`
   - [MODIFY] `src/lib/utils/translations/vi.ts`
   - [MODIFY] `src/lib/utils/translations/en.ts`
5. **Step 5 — UI Components & Studio Integration**
   - [NEW] `src/app/features/novelcrafter/components/StyleStudioCard.tsx`
   - [NEW] `src/app/features/novelcrafter/components/StyleStudioCard.test.tsx`
   - [NEW] `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx`
   - [NEW] `src/app/features/novelcrafter/components/StoryGuidedWizardCard.test.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/StoryBibleWorkspace.test.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/ChapterEmptyStateActions.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterViewTabs.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterWriteStage.tsx`
   - [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`
6. **Step 6 — Verification, Visual QA & Closure**
   - [MODIFY] `docs/CHANGELOG.md`

### 3. Verification Plan

1. Run targeted Vitest suites (`--reporter=dot`) for all new and modified Novelcrafter files.
2. Run `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
3. Run Playwright Visual QA via `node scripts/visual-qa-runner.mjs --script <scratch-path>` for Desktop (`1440×900`) & Mobile (`375×812`) × Dark & Light, inspect every PNG via `read_file`, verify `scrollWidth <= innerWidth` and 0 serious/critical `axe-core` issues.
4. Update `docs/CHANGELOG.md` and mark this plan `Status: Completed`.
