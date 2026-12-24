# Plan: Đợt 2 — NovelCrafter UI, Sync, Trash Restore, Tiptap & Audit Fixes

- **Status**: Completed
- **Revision**: 1
- **Date**: 2026-12-24
- **Risk Tier**: Tier 1 (Standard Feature/Bugfix — UI, client hooks, non-server lib helpers, translations, E2E)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope

Khắc phục các lỗi thực tế còn lại đã được xác nhận qua Audit tĩnh, Visual QA (Desktop/Mobile/Tablet × Dark/Light), và Live QA trên `https://www.vikini.net/novelcrafter`:

1. **Core Lib & Sync (`src/lib/features/novelcrafter/`)**:
   - `promptStudioStore.ts`: sửa ESLint warning `prefer-const` tại dòng `409`.
   - `indexedDbDraftStore.ts`: reset `cachedDb = null` khi `InvalidStateError` / DB closed; sửa race `markIdbDraftSynced()` không làm rơi `baseVersion` khi user gõ trong lúc save ack (hỗ trợ optional `chapterVersions`).
   - `draftReconciler.ts`: tạo snapshot dự phòng theo từng chương khi xung đột load (`localEnvelope.baseVersion < remoteState.version`) để không cắt cụt bản thảo cục bộ > 16 KB.
   - `tiptapMarkdown.ts`: giữ `id` (khi có) và escape/unescape dòng bắt đầu bằng `:::` bên trong `sceneBeat`.
   - `codexExtract.ts`: lọc `targetId` tạm bị bỏ chọn và chống trùng ID trong `applySelectedCodexProposals()`.
2. **Trash Restore Sync & Mobile/UI Fixes (`src/app/features/novelcrafter/`)**:
   - `useNovelcrafterTrash.ts`, `useNovelcrafterStory.ts`, `NovelcrafterStudioApp.tsx`: hủy `loadTrash` khi đổi truyện (`AbortController`), kiểm tra `validStoryIdRef.current === targetStoryId`, đồng bộ lại client state/IDB/editor ngay sau khi Trash `Restore` (không cần reload trang).
   - `useStoryHydrationEffect.ts`: gọi `onBeforeFlushRef?.current?.()` trước khi autosave khi đổi truyện theo hiệu ứng.
   - `useChapterEditorController.ts`: không tự bật bottom Sheet Feedback Gutter trên mobile khi tải trang hoặc chuyển chương.
   - `NovelcrafterLeftNavigator.tsx`: tuân thủ hợp đồng `isInSheet` (`w-full flex-1`, không khóa `md:w-64 shrink-0 border-r h-full`).
   - `ChapterHealthPolishPanel.tsx`, `ManuscriptImportModal.tsx`, `useStudioWorkspaceActions.ts`, `useCodexAutoExtract.ts`, `NextBeatChoicesCard.tsx`: sửa thông báo sai sau `Accept All`, tránh false success toast khi `new_story` fail, thêm `catch` + `toast.error` + `logger.error`, trả Promise từ `handleExportManuscript`.
   - A11y, Radix warnings & visual polish: `DialogDescription` cho `ChapterSnapshotsModal.tsx` & `WorkshopQuickCodexDialog.tsx`; cân đối thanh Summary DNA Chips ở `StyleStudioCard.tsx`; dịch `aria-label` ở `StoryGuidedWizardCard.tsx` & `WorkshopContextDock.tsx`; focus tab ở `NovelcrafterRightPane.tsx`; `aria-label`/`aria-pressed` ở `ChapterFindReplaceBar.tsx`; phân biệt `aria-label` 3 nút `Insert this opening` ở `NovelcrafterHistoryCardItem.tsx`.
   - Dịch các chuỗi lỗi fallback tiếng Anh cứng (`storyWizardStream.ts`, `usePromptTestRun.ts`, `useWorkshopChatStream.ts`, `novelcrafterStreamHelpers.ts`, `useNovelcrafterStream.ts`) qua `vi.ts`/`en.ts`.
   - Khóa toàn bộ thao tác chỉnh sửa trong `StoryBibleWorkspace.tsx` / `UnifiedCodexWorkspace.tsx` (qua `NovelcrafterViewPanel.tsx`) khi `isLoadLocked === true`.
3. **Tests & E2E**: Cập nhật unit tests tương ứng và siết assertion thật cho E2E Tests 3, 5, 6 trong `tests/e2e/novelcrafter.spec.ts`.

**Out of Scope**: Không chỉnh sửa `*.server.ts`, DB migrations, API routes, hoặc `.agents/**`.

---

### 2. Files Cần Chỉnh Sửa

#### Production Code (`[MODIFY]`)

- `[MODIFY]` `src/lib/features/novelcrafter/promptStudioStore.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/indexedDbDraftStore.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/draftReconciler.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/tiptapMarkdown.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexExtract.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useNovelcrafterTrash.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useStoryHydrationEffect.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useChapterEditorController.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useStudioWorkspaceActions.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useCodexAutoExtract.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/usePromptTestRun.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useWorkshopChatStream.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useNovelcrafterStream.ts`
- `[MODIFY]` `src/app/features/novelcrafter/utils/storyWizardStream.ts`
- `[MODIFY]` `src/app/features/novelcrafter/utils/novelcrafterStreamHelpers.ts`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterViewPanel.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterRightPane.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/StoryBibleWorkspace.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/StyleStudioCard.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/WorkshopContextDock.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NextBeatChoicesCard.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/WorkshopQuickCodexDialog.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ManuscriptImportModal.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterFindReplaceBar.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterHistoryCardItem.tsx`
- `[MODIFY]` `src/lib/utils/translations/vi.ts`
- `[MODIFY]` `src/lib/utils/translations/en.ts`

#### Tests & Docs (`[MODIFY]`)

- `[MODIFY]` `src/lib/features/novelcrafter/indexedDbDraftStore.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/draftReconciler.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/tiptapMarkdown.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexExtract.test.ts`
- `[MODIFY]` `src/app/features/novelcrafter/hooks/useNovelcrafterTrash.test.ts`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterSnapshotsModal.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ManuscriptImportModal.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterFindReplaceBar.test.tsx`
- `[MODIFY]` `tests/e2e/novelcrafter.spec.ts`
- `[MODIFY]` `docs/CHANGELOG.md`

---

### 3. Verification Plan

- `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
- `npx playwright test tests/e2e/novelcrafter.spec.ts --reporter=list` (0 Radix `DialogContent` warnings, 7/7 pass)
- Visual QA runner (`node scripts/visual-qa-runner.mjs --script ... --port 3101`) + inspect updated PNGs via `read_file`.

---

[PLAN_APPROVED]
