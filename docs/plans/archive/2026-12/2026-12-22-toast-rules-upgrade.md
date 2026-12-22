# Implementation Plan: Toast System Rules Upgrade (`toastStore` + `ToastContainer`)

- **Date**: 2026-12-22
- **Risk Tier**: Tier 1 — Standard Feature/Bugfix (nâng cấp `toastStore.ts` và `ToastContainer.tsx` kèm co-located unit tests, không đổi DB/API/auth/server)
- **Status**: Completed

---

## Technical Plan

### Mục Tiêu (Goal)

Áp dụng đủ 4 cải tiến hệ thống Toast theo yêu cầu người dùng ("làm hết"), giữ tương thích ngược hoàn toàn với toàn bộ call site `toast.*` hiện tại:

1. **Thời lượng động theo độ dài chữ**: `4000ms + Math.floor(wordCount / 10) * 1000ms`, cộng `+1000ms` cho `error`, tối thiểu `7000ms` khi có `action`, trần tự động `10_000ms`, giữ nguyên giá trị `duration` tường minh khi caller truyền số cụ thể (bao gồm sticky `duration <= 0`).
2. **Giới hạn 3 toast hiển thị (`MAX_VISIBLE_TOASTS = 3`) & chống trùng lặp**: Ưu tiên loại bỏ toast cũ nhất không sticky và không hover-paused (rồi đến toast cũ nhất không sticky, rồi mới đến index `0`), luôn dọn sạch timer; dedupe các toast không có `action` khi trùng `type + message` bằng cách reset timer tại chỗ.
3. **Nút hành động `action` (`Undo` / `Retry`)**: Mở rộng API `toast.*(msg, durationOrOptions?)` để nhận `{ duration?, action?: { label, onClick } }`, render nút `<button type="button">` dùng đúng Vikini 3.0 tokens, gọi `onRemove(toast.id)` trước `toast.action.onClick()`.
4. **Tách WAI-ARIA role & đồng bộ `document.hidden` khi mount**: `error`/`warning` dùng `role="alert"` + `aria-live="assertive"`; `success`/`info` dùng `role="status"` + `aria-live="polite"`; tất cả có `aria-atomic="true"`; bỏ `aria-live="polite"` dư ở outer container; gọi `setVisibilityPaused(document.hidden)` ngay khi mount.

### Verified Versions

Kiểm chứng trực tiếp từ `package.json`:

- `next`: `^16.5.1`
- `react`: `^19.2.3`
- `zustand`: `^5.0.9`
- `lucide-react`: `^0.562.0`
- `@tailwindcss/postcss`: `^4.1.18`
- `@playwright/test`: `^1.62.1`

### Out of Scope / What We're NOT Doing

- Không chỉnh sửa các caller `toast.*` trên `src/app/**`.
- Không viết lại CSS animation `.toast-enter` trong `animations.css`.
- Không thêm key dịch mới vào `src/lib/utils/translations/{vi,en}.ts`.
- Không thay đổi API route, server module, hay schema Supabase.

### Skills Loaded

- `src/components/AGENTS.md` — Quy tắc Vikini 3.0 design tokens, accessibility, Visual QA Playwright Gate (`1440×900` & `375×812` × Dark/Light).
- `src/lib/AGENTS.md` — Quy tắc ranh giới `AF-01`..`AF-07`, TS strict (cấm `any`), co-located unit tests.
- `.agents/skills/vikini-investigate/SKILL.md` — Kiểm tra blast radius của `useToastStore` và `toast.*`.
- `.agents/rules/00-core.md` — Bất biến TS strict, cấm `console.log`, cấm silent catch, quy tắc Git chỉ đọc.
- `.agents/rules/01-workflow.md` — Quy trình Tier 1 Plan Mode, PowerShell 5.1 `;`, Visual QA Gate, Test Failure Triage.

### Assumptions

- Chữ ký `toast.*(msg, durationOrOptions?)` giữ tương thích ngược 100% với toàn bộ call site hiện có (bao gồm `toast.success("Saved", 3000)`).
- Caller tự truyền `action.label` đã dịch qua `t("key")`.
- `<ToastContainer />` tiếp tục được mount duy nhất tại `src/app/features/layout/components/MainLayout.tsx`.

### Implementation Steps

1. [MODIFY] `src/lib/store/toastStore.ts`:
   - Export `ToastAction`, `ToastOptions`, `ToastDurationOrOptions`, hằng số `MAX_VISIBLE_TOASTS`, `TOAST_BASE_DURATION_MS`, `TOAST_MS_PER_10_WORDS`, `TOAST_ERROR_BONUS_MS`, `TOAST_ACTION_MIN_DURATION_MS`, `TOAST_MAX_AUTO_DURATION_MS`, và hàm thuần `computeToastDuration`.
   - Dùng `nextToastSeq` để sinh ID không trùng.
   - Bổ sung deduplication cho toast không có `action` trùng `type + message` (reset timer và giữ trạng thái `hoverPaused`).
   - Bổ sung giới hạn `MAX_VISIBLE_TOASTS = 3` kèm `pickEvictionIndex` và dọn sạch timer của toast bị đẩy ra.
   - Mở rộng `addToast` và facade `toast.{success,error,info,warning}` nhận `durationOrOptions?: ToastDurationOrOptions`.
2. [MODIFY] `src/components/ui/ToastContainer.tsx`:
   - Gọi `setVisibilityPaused(document.hidden)` ngay trong `useEffect` khi mount.
   - Bỏ `aria-live="polite"` khỏi container ngoài để tránh thông báo kép.
   - Gắn `role="alert"` / `aria-live="assertive"` cho `error`/`warning`, `role="status"` / `aria-live="polite"` cho `success`/`info`, cùng `aria-atomic="true"`.
   - Render nút hành động `toast.action` bằng `<button type="button">` với Vikini 3.0 tokens (`border-(--line)`, `bg-(--raised)`, `text-xs`, `text-(--text)`, `hover:bg-(--soft)`, `focus-visible:ring-2 focus-visible:ring-(--ring)`), gọi `onRemove(toast.id)` trước `toast.action.onClick()`.
3. [MODIFY] `src/lib/store/toastStore.test.ts`:
   - Giữ nguyên toàn bộ test hiện có.
   - Thêm unit tests cho `computeToastDuration`, deduplication, và `MAX_VISIBLE_TOASTS = 3` (eviction ưu tiên non-paused, non-sticky, và sticky cap).
4. [MODIFY] `src/components/ui/ToastContainer.test.tsx`:
   - Cập nhật 2 query `info`/`success` theo **Loại C** (`role="alert"` → `role="status"`).
   - Bổ sung test tách WAI-ARIA role, sync `document.hidden` khi mount (kèm reset `document.hidden = false` ở `afterEach`), và hành vi nút `action`.
5. [MODIFY] `docs/CHANGELOG.md`:
   - Bổ sung mục tóm tắt thay đổi dưới ngày `2026-12-22`, đảm bảo file `< 35,000` bytes.

### Test Contract

- **Loại C (Approved Contract Change)**: Trong `src/components/ui/ToastContainer.test.tsx`, 2 test hiện có cho toast `info` và `success` chuyển từ `getByRole("alert")` sang `getByRole("status")` do hợp đồng A11y mới tách rõ `alert` (`error`/`warning`) và `status` (`success`/`info`). Không xóa hay làm yếu bất kỳ assertion nào khác.
- **Test mới trong `toastStore.test.ts`**:
  - `computeToastDuration`: `<10` từ (`4000ms`), `10` từ (`5000ms`), `25` từ (`6000ms`), `error` bonus (`+1000ms`), `action` floor (`7000ms`), cap tự động (`10_000ms`), override số tường minh (cả `2500`, `15000`, `0`).
  - Deduplication: trùng `type + message` giữ length `1`, trả về cùng `id`, reset timer; khác `type` tạo 2 toast; có `action` không dedupe.
  - Stack cap `3`: toast thứ 4 đẩy toast cũ nhất và clear timer; ưu tiên giữ toast đang hover-paused; vẫn giữ cap `3` khi toàn bộ sticky.
- **Test mới trong `ToastContainer.test.tsx`**:
  - Role split: `error`/`warning` → `role="alert"` + `aria-live="assertive"`, `success`/`info` → `role="status"` + `aria-live="polite"`, đều có `aria-atomic="true"`.
  - Mount khi `document.hidden === true`: pause ngay cả khi chưa có event `visibilitychange`, resume khi `document.hidden = false` và phát event `visibilitychange`.
  - Action button: render button `"Undo"`, click xóa toast ngay và gọi `onClick` đúng 1 lần, callback có thể tạo toast tiếp theo.

### Verification Plan

- Automated checks (PowerShell 5.1):
  `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
- Visual QA Gate (Playwright):
  Chạy `node scripts/visual-qa-runner.mjs --script <scratch>/verify-toast-ui.mjs`, kiểm tra luồng thật `/auth/signin` (mock POST 500 → live `toast.error`) và chụp PNG **Desktop `1440×900`** + **Mobile `375×812`** × **Dark/Light** với stack 3 toast (ngắn `success`, dài `error`, có nút `Undo`), xác nhận `scrollWidth <= innerWidth`, `axe-core` 0 lỗi serious/critical, rồi kiểm tra mọi file PNG bằng `read_file`.

[PLAN_APPROVED]
