# Implementation Plan: Toast UX Polish, Real Retry/Undo Wiring & Governance Sync

- **Date**: 2026-12-22
- **Risk Tier**: Tier 1 — Standard Feature/Bugfix (bổ sung UX polish cho Toast, nối nút `Retry`/`Undo` vào 4 luồng client thực tế, đồng bộ `docs/plans/INDEX.md`, không đổi DB/API/auth/server)
- **Status**: Completed

---

## Technical Plan

### Mục Tiêu (Goal)

Hoàn thiện cả 3 nhóm việc còn lại sau đợt nâng cấp Toast:

1. **Governance Sync & Clean Verify**: Đồng bộ `docs/plans/INDEX.md` bằng `node scripts/sync-plans-index.mjs` và chạy trọn gói `npm run verify` độc lập (không tranh chấp CPU với Playwright).
2. **Nối `Retry` / `Undo` thực tế**: Gắn nút `Retry` (`t("tryAgain")`) vào 3 lỗi thực tế (`SidebarItem`, `ProjectNode`, `FileManagerPanel`) và nút `Undo` (`t("undo")`) vào thao tác xóa lịch sử prompt của Image Studio (`usePromptHistory` + `useImageGenStudio`).
3. **UX Polish cho Toast**: Bổ sung badge đếm lặp (`×2`, `×3`), animation thoát bất đối xứng `120ms` (`.toast-exit`, hỗ trợ `prefers-reduced-motion`), đóng bằng phím `Escape` (focused toast + global khi không có dialog/popover mở), và kéo vuốt pointer swipe-to-dismiss `60fps` không dùng React inline `style={{}}`.

### Verified Versions

Kiểm chứng trực tiếp từ `package.json`:

- `next`: `^16.5.1`
- `react`: `^19.2.3`
- `zustand`: `^5.0.9`
- `lucide-react`: `^0.562.0`
- `@tailwindcss/postcss`: `^4.1.18`
- `@playwright/test`: `^1.62.1`

### Out of Scope / What We're NOT Doing

- Không chỉnh sửa code Novelcrafter.
- Không thay đổi Auth, API route, schema Supabase hay module `*.server.ts`.
- Không gắn Undo giả cho thao tác xóa cứng DB.
- Không thêm Framer Motion vào `MainLayout` hoặc `ToastContainer`.

### Skills Loaded

- `src/components/AGENTS.md` — Vikini 3.0 tokens, accessibility, Visual QA Playwright Gate (`1440×900` & `375×812` × Dark/Light).
- `src/lib/AGENTS.md` — Ranh giới `AF-01`..`AF-07`, TS strict, co-located unit tests.
- `.agents/rules/02-bilingual-writing.md` — Chuẩn song ngữ VI/EN 1:1 và STE-lite microcopy.
- `.agents/skills/add-translation/SKILL.md` — Thêm key `studioPromptHistoryCleared` đồng thời vào `vi.ts` và `en.ts`.
- `.agents/skills/emil-design-eng/SKILL.md` — Asymmetric enter/exit timing, GPU-composited transitions, reduced motion.
- `.agents/rules/00-core.md` — Bất biến TS strict, cấm `console.log`, cấm silent catch, Git read-only.
- `.agents/rules/01-workflow.md` — Tier 1 Plan Mode, PowerShell 5.1 `;`, Visual QA Gate.

### Assumptions

- Key `tryAgain` (`"Thử lại"` / `"Try Again"`) và `undo` (`"Hoàn tác"` / `"Undo"`) đã tồn tại sẵn trong `vi.ts` và `en.ts`; chỉ cần thêm mới `studioPromptHistoryCleared` 1:1.
- `removeToast` trong `toastStore.ts` vẫn giữ đồng bộ (xóa khỏi `state.toasts` ngay lập tức); hiệu ứng thoát `120ms` do `ToastContainer.tsx` giữ DOM node với `aria-hidden="true"` và bỏ `role`/`aria-live`.
- Mutation biến CSS `--toast-drag-x` chỉ chạy qua `cardRef.current?.style.setProperty` trong pointer drag handler, không dùng React `style={{}}`.

### Implementation Steps

1. [MODIFY] `src/lib/store/toastStore.ts`:
   - Thêm `count?: number` vào `Toast`, khởi tạo `count: 1`, tăng `count` khi dedupe toast không có `action`.
   - Export `TOAST_EXIT_DURATION_MS = 120`.
2. [MODIFY] `src/app/styles/themes/_shared/animations.css`:
   - Thêm `.toast-enter[data-dragging="true"]` và `.toast-exit` (`120ms`), kèm rule `@media (prefers-reduced-motion: reduce)`.
3. [MODIFY] `src/components/ui/ToastContainer.tsx`:
   - Quản lý `exitingToasts` giữ DOM `120ms` (`aria-hidden="true"`, không `role`/`aria-live`/`aria-atomic`, `toast-exit`, disable interaction).
   - Render badge đếm lặp `×N` khi `(toast.count ?? 1) > 1`.
   - Đóng bằng `Escape` (focused toast có `stopPropagation`, và global listener khi không có `[role="dialog"], [role="alertdialog"], [data-state="open"]`).
   - Hỗ trợ kéo vuốt ngang `touch-pan-y` qua pointer events (`>= 80px` hoặc flick `>= 48px` trong `<= 200ms`), bỏ qua khi bấm từ `<button>`.
4. [MODIFY] `src/lib/utils/translations/vi.ts` & [MODIFY] `src/lib/utils/translations/en.ts`:
   - Thêm `studioPromptHistoryCleared` (`"Đã xóa lịch sử prompt"` / `"Prompt history cleared"`).
5. [MODIFY] `src/app/features/sidebar/components/SidebarItem.tsx`:
   - Thêm `isMountedRef`, `isDownloadingRef`, nối nút `Retry` (`t("tryAgain")`) vào `toast.error` khi tải cuộc trò chuyện thất bại.
6. [MODIFY] `src/app/features/sidebar/components/ProjectNode.tsx`:
   - Thêm `isMountedRef`, `isExportingRef`, nối nút `Retry` (`t("tryAgain")`) vào `toast.error` khi xuất thất bại.
7. [MODIFY] `src/app/features/chat/components/FileManagerPanel.tsx`:
   - Thêm `isMountedRef`, nối nút `Retry` (`t("tryAgain")`) vào `toast.error` ở cả nhánh `!res.ok` và `catch` của `handleDelete`.
8. [MODIFY] `src/app/features/image-gen/components/hooks/usePromptHistory.ts` & [MODIFY] `src/app/features/image-gen/components/hooks/useImageGenStudio.ts`:
   - Giữ `historyRef` đồng bộ, cho `clearPromptHistory()` trả snapshot `string[]`, thêm `restorePromptHistory(items)`.
   - Trong `useImageGenStudio.ts`, bọc `handleClearPromptHistory` hiện `toast.info(t("studioPromptHistoryCleared"), { action: { label: t("undo"), onClick: () => restorePromptHistory(previous) } })` khi `previous.length > 0`.
9. [MODIFY] `src/lib/store/toastStore.test.ts`, [MODIFY] `src/components/ui/ToastContainer.test.tsx`, [MODIFY] `src/app/features/sidebar/components/SidebarItem.test.tsx`, [MODIFY] `src/app/features/sidebar/components/ProjectNode.test.tsx`, [MODIFY] `src/app/features/chat/components/FileManagerPanel.test.tsx`, [NEW] `src/app/features/image-gen/components/hooks/usePromptHistory.test.ts`:
   - Bổ sung unit test cho toàn bộ tính năng mới, giữ nguyên không làm yếu test cũ.
10. [MODIFY] `docs/CHANGELOG.md` & [MODIFY] `docs/plans/INDEX.md`:
    - Cập nhật ngắn gọn mục `2026-12-22: Toast System Rules Upgrade` giữ `< 35,000` bytes; chạy `node scripts/sync-plans-index.mjs` sau khi archive plan.

### Test Contract

- Không xóa hay làm yếu bất kỳ assertion hiện có nào.
- Test mới trong `toastStore.test.ts`: `count` khởi tạo `1`, dedupe tăng `2`/`3`, action toast giữ `count: 1`.
- Test mới trong `ToastContainer.test.tsx`: badge `×2`/`×3`, lifecycle `.toast-exit` `120ms` (`aria-hidden="true"`, mất `role` ngay lập tức, unmount sau `120ms`), `Escape` focused & global (bị chặn khi có `[role="dialog"]`), pointer swipe dismiss (`>= 80px`), snap back (`< 80px`), và bỏ qua swipe từ `<button>`.
- Test mới cho `SidebarItem.test.tsx`, `ProjectNode.test.tsx`, `FileManagerPanel.test.tsx`: `toast.error` nhận `{ action: { label, onClick } }`, gọi `onClick` thực thi lại thao tác.
- Test mới trong `usePromptHistory.test.ts`: `addToPromptHistory`, `clearPromptHistory()` trả snapshot & xóa `localStorage`, `restorePromptHistory()` khôi phục mà vẫn giữ prompt mới thêm sau khi xóa.

### Verification Plan

- Chạy Visual QA Playwright trước (không song song với `test:run`): `node scripts/visual-qa-runner.mjs --script <scratch>/verify-toast-ui.js`, kiểm tra PNG (`desktop-dark`, `desktop-light`, `mobile-dark`, `mobile-light`) qua `read_file`.
- Archive plan + chạy `node scripts/sync-plans-index.mjs`.
- Chạy độc lập full verify (PowerShell 5.1 `;`):
  `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`

[PLAN_APPROVED]
