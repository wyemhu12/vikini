# Implementation Plan: Novelcrafter Phase 8A — Multi-Tab Sync, Human-Readable Diff, Snapshot A vs B, Preset JSON, Manuscript Import/Export Studio (PDF) & Functional E2E

- **Date**: 2026-12-23
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 1 — Standard Feature
- **Author**: Orchestrator
- **Approval**: `[PLAN_APPROVED]`

## Technical Plan

### 1. Goal & Out of Scope

#### Goal

Complete all Tier 1 client reliability, import/export, preset portability, and functional E2E deliverables for Novelcrafter Studio:

1. **Multi-Tab Story Sync (`BroadcastChannel`)** (`storyTabSync.ts`, `storyRecoveryHelpers.ts`, `useStoryLifecycleListeners.ts`, `useStoryPersistenceLifecycle.ts`, `useNovelcrafterStory.ts`, `NovelcrafterStudioApp.tsx`): Auto-reload clean tabs when another tab saves a newer version; show a non-destructive reload banner on dirty tabs.
2. **Human-Readable Conflict Diff** (`conflictDiff.ts`): Replace raw `JSON.stringify` output for `characterCards`, `worldElements`, `outlineItems`, `codexEntries`, and `plotMatrix` with structured readable text.
3. **Snapshot A vs Snapshot B Comparison** (`ChapterSnapshotsModal.tsx`) + **Prompt Studio Preset JSON Export/Import** (`promptStudioSettings.ts`, `promptStudioStore.ts`, `usePromptStudioController.ts`, `PromptStudioPresetBar.tsx`, `NovelcrafterAiSettingsWorkspace.tsx`).
4. **Manuscript Importer (`.docx`, `.md`, `.txt`)** (`manuscriptImporter.ts`, `ManuscriptImportModal.tsx`): Auto-split chapters using Markdown/Vietnamese/English headings and `jszip` `.docx` XML parsing with Append / Replace / New Story modes.
5. **Print-Ready PDF Export & Enhanced Export Modal** (`pdfExporter.ts`, `manuscriptExporter.ts`, `docxExporter.ts`, `epubExporter.ts`, `ManuscriptExportModal.tsx`): Selective chapter checkboxes, Author Name & Dedication metadata, and print-layout PDF export.
6. **Functional Playwright E2E Suite** (`tests/e2e/helpers/mock-novelcrafter.ts`, `tests/e2e/novelcrafter.spec.ts`): Verify Wizard/One-Shot, Beat-by-Beat + 3 Next Turns, Style Studio, AI Polish + Snapshot A vs B, and Manuscript Import/Export.

#### Out of Scope

- Zero `*.server.ts`, zero `src/app/api/**`, zero DB migrations, zero auth edits (deferred to Phase 8B Tier 2 via `@planner` ↔ `@reviewer` + Independent Critic Pass).
- Preserve `NovelcrafterTopBar` `<header>` 5-control invariant, existing export/import labels, and `menuitemcheckbox` count (`2`).
- Preserve `ALL_PROMPT_ACTION_KEYS` (`38`), `MAX_WRITE_LENGTH_WORDS` (`4000`), and `NOVELCRAFTER_WRITE_LENGTH_OPTIONS`.

### 2. Files

- [NEW] `src/lib/features/novelcrafter/storyTabSync.ts`, `storyTabSync.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/conflictDiff.ts`, `conflictDiff.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/promptStudioSettings.ts`, `promptStudioSettings.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/promptStudioStore.ts`, `promptStudioStore.test.ts`
- [NEW] `src/lib/features/novelcrafter/manuscriptImporter.ts`, `manuscriptImporter.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/manuscriptExporter.ts`, `manuscriptExporter.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/docxExporter.ts`, `docxExporter.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/epubExporter.ts`, `epubExporter.test.ts`
- [NEW] `src/lib/features/novelcrafter/pdfExporter.ts`, `pdfExporter.test.ts`
- [MODIFY] `src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`
- [MODIFY] `src/app/features/novelcrafter/utils/storyRecoveryHelpers.ts`
- [MODIFY] `src/app/features/novelcrafter/hooks/useStoryLifecycleListeners.ts`
- [MODIFY] `src/app/features/novelcrafter/hooks/useStoryPersistenceLifecycle.ts`
- [MODIFY] `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts`
- [MODIFY] `src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx`, `ChapterSnapshotsModal.test.tsx`
- [MODIFY] `src/app/features/novelcrafter/hooks/usePromptStudioController.ts`
- [MODIFY] `src/app/features/novelcrafter/components/prompt-studio/PromptStudioPresetBar.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterAiSettingsWorkspace.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterTopBarMenu.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx`
- [MODIFY] `src/app/features/novelcrafter/utils/exportManuscriptAction.ts`, `exportManuscriptAction.test.ts`
- [NEW] `src/app/features/novelcrafter/components/ManuscriptExportModal.tsx`, `ManuscriptExportModal.test.tsx`
- [NEW] `src/app/features/novelcrafter/components/ManuscriptImportModal.tsx`, `ManuscriptImportModal.test.tsx`
- [MODIFY] `src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.ts`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterModalsHost.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`
- [NEW] `tests/e2e/helpers/mock-novelcrafter.ts`
- [NEW] `tests/e2e/novelcrafter.spec.ts`
- [MODIFY] `docs/CHANGELOG.md`

### 3. Verification Plan

1. `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
2. `npx playwright test tests/e2e/novelcrafter.spec.ts`
3. Visual QA via `node scripts/visual-qa-runner.mjs` across Desktop `1440×900` & Mobile `375×812` × Dark/Light inspecting every PNG via `read_file`.
4. Update `docs/CHANGELOG.md` and mark this plan `Status: Completed`.
