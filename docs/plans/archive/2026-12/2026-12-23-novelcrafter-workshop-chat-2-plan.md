# Implementation Plan: Novelcrafter Workshop Chat 2.0 — AI Co-Writer Upgrade

- **Date**: 2026-12-23
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 1 — Standard Feature
- **Author**: Orchestrator
- **Approval**: `[PLAN_APPROVED]`

## Technical Plan

### 1. Goal & Out of Scope

#### Goal

Upgrade Novelcrafter Workshop Chat to **Workshop Chat 2.0 (AI Co-Writer)** matching the approved Vikini 3.0 Before-vs-After mockup:

1. **Story-Aware Prompting (`workshopChatPrompt.ts`)**: Inject `<story_format>`, `<pov_tense>`, `<style_guidelines>` (`resolveEffectiveStylePrompt` incl. Style DNA & Anti-AI-Slop), optional `autoMatchCodex` (`resolveCodexContextForChapter`), `roleMode` (`free` | `plotter` | `editor` | `dialogue`), and `30,000`-char excerpt cap for short stories.
2. **Co-Writer Helpers & Local Multi-Thread Store (`workshopHelpers.ts`)**: Context-aware starter cards, `@mention` autocomplete/extraction, smart prose/beat excerpt extractor, and lightweight per-story side threads (`localStorage`, max `6` side threads; `"main"` stays synced to Supabase).
3. **Vikini 3.0 Co-Writer UI (`WorkshopMessageMarkdown.tsx`, `WorkshopContextDock.tsx`, `NovelcrafterWorkshopChatPane.tsx`)**: Compact 2-row header (thread selector + `+ Mới` + role pills + token meter), 4 starter cards on empty state, full Markdown rendering (`react-markdown` + `remark-gfm`), smart auto-scroll with floating jump-to-bottom button, 2-group action bar (`+ Beats` / `+ Bản thảo` / `+ Codex` | `Copy` / `Regenerate` / `Delete`), collapsible context dock with One-Shot chip hiding, and `@mention` popover above an auto-growing textarea.

#### Out of Scope

- Zero `*.server.ts`, zero API route edits, zero DB migrations (BYOK for `/api/novelcrafter/workshop-chat` stays in Phase 8B Tier 2).
- Keep `MAX_WORKSHOP_SELECTED_CODEX = 5` unchanged (`TC-05`) and `autoMatchCodex` default `false` in Zod schema (`TC-A2-10`).

### 2. Files

- [NEW] `src/lib/features/novelcrafter/workshopHelpers.ts`, `workshopHelpers.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/workshopChatPrompt.ts`, `workshopChatPrompt.test.ts`
- [MODIFY] `src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`
- [MODIFY] `src/app/features/novelcrafter/hooks/useStoryPhase4Mutators.ts`
- [MODIFY] `src/app/features/novelcrafter/hooks/useWorkshopChatStream.ts`, `useWorkshopChatStream.test.ts`
- [NEW] `src/app/features/novelcrafter/components/WorkshopMessageMarkdown.tsx`
- [NEW] `src/app/features/novelcrafter/components/WorkshopContextDock.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx`, `NovelcrafterWorkshopChatPane.test.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterRightPane.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterWriteStage.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`
- [MODIFY] `tests/e2e/helpers/mock-novelcrafter.ts`, `tests/e2e/novelcrafter.spec.ts`
- [MODIFY] `docs/CHANGELOG.md`

### 3. Verification Plan

1. `npm run type-check`, `npx eslint` on changed files, `npx vitest run src/lib/features/novelcrafter src/app/features/novelcrafter tests/architecture/fitness.test.ts`.
2. `npx playwright test tests/e2e/novelcrafter.spec.ts --workers=2` (expect 6/6 pass).
3. Playwright Visual QA (`node scripts/visual-qa-runner.mjs`) across Desktop `1440×900` & Mobile `375×812` × Dark/Light inspecting every PNG via `read_file`.
4. Update `docs/CHANGELOG.md` (`< 35,000` bytes) and mark this plan `Status: Completed`.
