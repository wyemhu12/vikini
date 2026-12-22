# Implementation Plan: Button Standards & UX Upgrade (`Button` Primitive, Loading/Touch-Target, Disabled Hints & Governance)

- **Date**: 2026-12-22
- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (touches `src/components/AGENTS.md`)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Nâng cấp primitive `Button` và trải nghiệm nút bấm trong các modal/form trọng tâm của Vikini, đồng thời chuẩn hóa quy tắc tại `src/components/AGENTS.md`:

1. **Nâng cấp primitive `src/components/ui/button.tsx` + CSS `.touch-target-44` (`src/app/styles/themes/_shared/utilities.css`) + co-located test `src/components/ui/button.test.tsx`**:
   - Thêm prop `loading?: boolean` vào `ButtonProps`:
     - Giữ nguyên chiều rộng nút khi đang tải (không gây layout shift) bằng wrapper giữ kích thước với `opacity-0 select-none` (bảo toàn accessible name cho `axe-core` `button-name` & WCAG 4.1.2, thay vì CSS `visibility: hidden` vốn xóa nhãn khỏi accessibility tree) kết hợp lớp phủ `<Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />` căn giữa.
     - Tự động đặt `disabled={disabled || loading}`, `aria-busy={loading || undefined}`, và `data-loading={loading ? "" : undefined}` trên `<button>` để chặn double-submit.
     - Xử lý an toàn khi `asChild={true}`: đặt `{...props}` trước mọi thuộc tính bất biến trên cả `<Slot>` lẫn `<button>`, truyền duy nhất 1 phần tử con cho Radix `<Slot>` (không bao giờ chèn Fragment hoặc sibling `<Loader2 />`), chuyển tiếp `aria-busy`, `aria-disabled`, `data-loading`, `pointer-events-none opacity-50`, và khi `isDisabled` đặt `tabIndex={-1}`, chặn `onClick` bằng `e.preventDefault(); e.stopPropagation();`, đồng thời vô hiệu hóa `child.props.onClick` qua `React.cloneElement` (tránh thứ tự `mergeProps` của Radix `Slot` gọi handler con trước).
   - Bổ sung utility `.touch-target-44` trong `@layer components` tại `src/app/styles/themes/_shared/utilities.css` dùng `position: relative` và `@media (pointer: coarse)` pseudo-element `::after` tối thiểu `44×44px` (`width: 100%; height: 100%; min-width: 44px; min-height: 44px`), gắn mặc định vào `buttonVariants`. Chiều cao hiển thị trên desktop giữ nguyên gọn (`h-9` / `h-10` / `h-11`), trong khi thiết bị cảm ứng đạt chuẩn chạm `44×44px` không làm phình layout.
   - Bảo toàn 100% Vikini 3.0 design tokens (`bg-(--accent)`, `text-(--on-accent)`, `bg-(--danger)`, `ring-(--ring)`, `ring-offset-(--surface)`), `focus-visible` ring, và thêm `cursor-pointer motion-reduce:active:scale-100 motion-reduce:transition-none`.
2. **Áp dụng `<Button>` mới + gợi ý lý do khóa nút (`aria-describedby`) + nhãn động từ rõ nghĩa trên 5 modal/form trọng tâm**:
   - `src/components/ui/confirm-dialog.tsx`: dùng `<Button loading={loading}>{confirmLabel}</Button>` thay cho nhánh hoán đổi sang `t("working")` gây nhảy chiều rộng; giữ vùng `role="status" aria-live="polite" className="sr-only"` đọc `t("working")` cho trình đọc màn hình; bổ sung assertions trong `src/components/ui/confirm-dialog.test.tsx`.
   - `src/components/features/projects/CreateProjectModal.tsx`: dùng `<Button type="submit" loading={isSubmitting} disabled={isNameEmpty} aria-describedby={...}>`, xóa `<Loader2>` trùng lặp, bổ sung `submittingRef` re-entry guard trong `handleSubmit`, khóa `Dialog onOpenChange`/`Escape`/nút đóng `X`/`<Input>`/`<Textarea>`/chọn icon-màu khi `isSubmitting === true`, hiển thị gợi ý ngắn (`text-xs text-(--muted)`) khi `!name.trim()`, và tạo `CreateProjectModal.test.tsx`.
   - `src/app/admin/components/AddUserDialog.tsx`: thay 2 thẻ `<button>` thuần ở footer bằng `<Button variant="outline">` và `<Button type="submit" loading={submitting}>`, thêm `noValidate` trên `<form>` để Chromium không chặn bằng tooltip native, bổ sung `submittingRef` re-entry guard trong `handleSubmit`, gắn `aria-invalid`/`aria-describedby` nối `<Input>` với thông báo lỗi `role="alert"`, giữ cơ chế validate khi submit nhất quán (không tắt nút khi rỗng để người dùng bấm gửi hoặc nhấn Enter thấy ngay hướng dẫn email hợp lệ), và tạo `AddUserDialog.test.tsx`.
   - `src/app/features/chat/components/ChatModalsSection.tsx`: sửa nhãn CTA Rename modal từ `t("save")` (`"Save & Send"` / `"Lưu & Gửi"`) sang `t("rename")` (`"Rename"` / `"Đổi tên"`), chặn `Enter` khi rỗng, thêm gợi ý lý do khóa nút (`aria-describedby`) khi `!renameValue.trim()`, và cập nhật `ChatModalsSection.test.tsx` (Loại C).
   - `src/app/features/personas/components/PersonaEditor.tsx`: thay thẻ `<button>` lưu thuần bằng `<Button>`, hiển thị gợi ý động theo đúng logic `canSave` (`!name.trim()` vs `!dirty`) nối qua `aria-describedby`, và bổ sung test trong `PersonaEditor.test.tsx`.
3. **Bổ sung bản dịch song ngữ 1:1 (`src/lib/utils/translations/vi.ts`, `src/lib/utils/translations/en.ts`)**:
   - Tái sử dụng các khóa có sẵn (`rename`, `working`, `cancel`, `createProjectBtn`, `adminAddUserSubmit`, `personaSave`, `confirmAction`) và chỉ thêm 4 khóa mới khớp 1:1 cho các gợi ý lý do khóa nút theo chuẩn STE-lite và Fixed Bilingual UI Glossary.
4. **Cập nhật governance rule tại `src/components/AGENTS.md`**:
   - Bổ sung khối `- **Button Standards**:` ngắn gọn (`655` UTF-8 bytes / `651` chars, 4 gạch đầu dòng, `0` bảng GFM) trong `## Component, State & Bilingual Discipline`.

#### Out of Scope (What We're NOT Doing)

- Không cài thêm thư viện npm mới; dùng trực tiếp `@radix-ui/react-slot`, `class-variance-authority`, `lucide-react`, và Tailwind CSS v4 hiện có.
- Không sửa các `<Button>` caller ngoài 5 component mục tiêu (`SettingsModal.tsx`, `TemplateModal.tsx`, `AppFrame.tsx`, `ChapterQuickCheckDialog.tsx`, `ConflictResolutionModal.tsx`, `DestructiveSaveConfirmModal.tsx`, `NovelcrafterTopBar.tsx`, `QuickCheckModelScopeBar.tsx`) — chúng tự hưởng `.touch-target-44` và `cursor-pointer` mà không thay đổi hành vi hay layout.
- Không thay đổi prop `type` mặc định trên `Button` để tránh phá vỡ các form caller hiện có đang dựa vào chuẩn HTML `<button>`.
- Không sửa API routes, database schema, hoặc archive `docs/CHANGELOG.md` sang `docs/archive/CHANGELOG-legacy.md` (dung lượng hiện tại chỉ `8,698` bytes, còn cách ngưỡng `35,000` bytes rất xa).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md` — TS strict (cấm `any`), cấm `console.log`, yêu cầu co-located tests, cấm mutating git commands.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk (`@planner` ↔ `@reviewer` + Independent Critic Pass), PowerShell 5.1 Verification Gate, Visual QA Gate, Test Failure Triage (Loại A/B/C).
- `.agents/rules/02-bilingual-writing.md` — Chuẩn `useLanguage()` + `t("key")`, STE-lite microcopy (động từ mệnh lệnh 1–3 từ, không dùng `"Vui lòng"`), Fixed Bilingual UI Glossary (`Dự án`, `Cuộc trò chuyện`, `Persona`).
- `src/components/AGENTS.md` — Vikini 3.0 tokens, cấm dead shadcn classes/`style={{}}`/sub-12px text/`--faint` trên `--raised`, quy chuẩn Visual QA via Playwright.
- `src/lib/config/theme-config.test.ts` — Static guards (`TC-MW-02`, `LUCIDE_NAMESPACE_IMPORT`, `TRANSITION_ALL_TOKEN`) kiểm tra `utilities.css` và component UI.
- `scripts/verify-docs.mjs` — Giới hạn governance (`<= 16,000` chars / `<= 24,000` UTF-8 bytes cho `AGENTS.md`, `< 35,000` bytes cho `docs/CHANGELOG.md`).
- `scripts/visual-qa-runner.mjs` — Đường dẫn `--script` hợp lệ (`tests/`, `scripts/`, hoặc `<artifactRoot>/<conversation-id>/scratch/`).

#### Skills Loaded & Applied

- **`.agents/skills/add-translation/SKILL.md`**:
  - Kiểm tra khóa hiện có bằng `git grep` trước khi thêm khóa mới; tái sử dụng `rename` (`src/lib/utils/translations/en.ts:999`, `src/lib/utils/translations/vi.ts:1004`) và `working` (`src/lib/utils/translations/en.ts:908`, `src/lib/utils/translations/vi.ts:914`); thêm đúng 4 khóa camelCase đồng thời ở `vi.ts` và `en.ts`, xác minh parity qua `src/lib/utils/translations/index.ts:24-34` khi chạy `npm run type-check`.
- **`.agents/skills/emil-design-eng/SKILL.md` (design principles applied)**:
  - Giữ phản hồi nhấn (`active:scale-[0.97]`) tôn trọng `prefers-reduced-motion`, tránh layout shift khi nút chuyển trạng thái tải, và giữ hit area `44×44px` không làm phồng chiều cao thị giác trên desktop.

---

### 3. Assumptions & Cross-Task Dependencies

Mọi giả định và phạm vi ảnh hưởng (blast radius) đã được xác minh trực tiếp từ mã nguồn và công cụ:

1. **Blast radius của `src/components/ui/button.tsx` (`[CMD]` `git grep -n "<Button" src/` & `git grep -n "asChild" src/`)**:
   - Toàn repo hiện có **27 vị trí** gọi `<Button` trên 11 file, **0 vị trí** truyền `<Button asChild>`, **0 vị trí** truyền `overflow-hidden`, và **0 vị trí** truyền `absolute`/`fixed`/`sticky` vào `<Button>`.
   - **Phát hiện quan trọng về flex `gap-*`**: `[SRC]` `src/app/features/novelcrafter/components/DestructiveSaveConfirmModal.tsx:65,74` và `src/app/features/novelcrafter/components/ConflictResolutionModal.tsx:236,254,272` truyền `gap-1.5` trực tiếp vào `className` của `<Button>` với 2 child (`<Icon />` + `<span>`). Nếu `Button` luôn bọc `{children}` trong một `<span>` trung gian ngay cả khi `loading={false}`, `gap-1.5` sẽ mất tác dụng giữa icon và chữ.
   - **Giải pháp**: Khi `loading` là `false` (mặc định), render `{children}` trực tiếp không bọc thêm `<span>`. Khi `loading` là `true`, bọc `{children}` trong `<span className="inline-flex items-center justify-center gap-[inherit] opacity-0 select-none">` để kế thừa đúng `gap` của `<button>` và giữ khớp chiều rộng từng pixel.
2. **Tại sao dùng `opacity-0 select-none` thay vì CSS `visibility: hidden` (`invisible`) cho wrapper đang tải**:
   - `[URL]` Theo WAI-ARIA AccName 1.2 và quy tắc `button-name` (mức critical) của `axe-core` (Deque University), phần tử có `visibility: hidden` bị loại khỏi accessibility tree. Nếu `{children}` bị gắn `invisible` còn `<Loader2>` gắn `aria-hidden="true"`, thẻ `<button disabled aria-busy="true">` mất hoàn toàn accessible name trên Chromium thực tế và làm **fail `axe-core` `button-name`** trong Visual QA.
   - Dùng `opacity-0 select-none` đạt hiệu ứng thị giác ẩn 100% và bảo toàn hình học khung nút hệt như `invisible`, đồng thời giữ nguyên accessible name từ `{children}` (không phải nhân đôi mount `{children}` vào `sr-only`, không làm gãy `getByRole("button", { name: ... })`).
3. **CSS Cascade Layer cho `.touch-target-44` (`src/app/styles/themes/_shared/utilities.css`)**:
   - `[SRC]` `src/app/globals.css:6,12` import `@import "tailwindcss";` rồi `@import "./styles/themes/_shared/utilities.css";`.
   - `[SRC]` `src/app/styles/themes/_shared/utilities.css:18-30` đã dùng `@layer components`. Đặt `.touch-target-44 { position: relative; }` và `@media (pointer: coarse) { @layer components { .touch-target-44::after { ... } } }` trong `@layer components` bảo đảm các utility định vị Tailwind (`@layer utilities`) vẫn ghi đè được khi cần, không tạo stacking context (`z-index`), và `::after` tự kế thừa `pointer-events: none` từ `disabled:pointer-events-none` khi nút bị khóa.
   - `[SRC]` `src/lib/config/theme-config.test.ts:575-601` kiểm tra nội dung `utilities.css` (`overflow-wrap`, `text-wrap`, `forced-colors`, `.custom-scrollbar`, `.scrollbar-hide`); thêm `.touch-target-44` ở cuối file không ảnh hưởng bất kỳ assertion nào.
4. **Kiểm tra hiện trạng từng component & test hiện hữu**:
   - `[SRC]` `src/components/ui/confirm-dialog.tsx:86-100` và `src/components/ui/confirm-dialog.test.tsx:53-93`: test hiện tại không assert chuỗi `"Working…"` bên trong nút Confirm (chỉ kiểm tra `loading === true`, dialog giữ nguyên, `Escape` bị chặn). Đổi sang `<Button loading={loading}>{confirmLabel}</Button>` + `<span role="status" aria-live="polite" className="sr-only">{loading ? t("working") : ""}</span>` giữ 100% test cũ pass và bổ sung kiểm tra hợp đồng mới.
   - `[SRC]` `src/components/features/projects/CreateProjectModal.tsx:6,72-76,85-116,119,136-160,248-256`: chưa có file test co-located; nút submit đang tự render `{isSubmitting && <Loader2 ... />}` làm giãn chiều rộng khi bấm tạo, `handleSubmit` thiếu `submittingRef` re-entry guard, và `Dialog onOpenChange`/nút `X`/input chưa khóa khi `isSubmitting === true`.
   - `[SRC]` `src/app/admin/components/AddUserDialog.tsx:4,62-102,115,123-135,163-186` và `src/app/admin/components/UserManager.test.tsx:83-92`: `UserManager.test.tsx` mock `AddUserDialog` nên không bị ảnh hưởng; chưa có `AddUserDialog.test.tsx`. `<form>` dòng `115` đang thiếu `noValidate` (khiến Chromium chặn `<Input type="email">` bằng tooltip native trước khi `handleSubmit` chạy) và `handleSubmit` dòng `62` thiếu `submittingRef` guard — bổ sung `noValidate`, `submittingRef`, và gắn `aria-invalid`/`aria-describedby` cho `<Input>`.
   - `[SRC]` `src/app/features/chat/components/ChatModalsSection.tsx:82-105` và `src/app/features/chat/components/ChatModalsSection.test.tsx:47-81`: dòng `101` đang dùng `t("save")` (`src/lib/utils/translations/en.ts:39` `"Save & Send"`, `src/lib/utils/translations/vi.ts:39` `"Lưu & Gửi"`) và test dòng `60,77` đang assert 2 chuỗi sai ngữ cảnh này. Chuyển sang `t("rename")` (`src/lib/utils/translations/en.ts:999` `"Rename"`, `src/lib/utils/translations/vi.ts:1004` `"Đổi tên"`) kèm cập nhật 2 dòng test là thay đổi hợp đồng **Loại C** đã được duyệt rõ ràng.
   - `[SRC]` `src/app/features/personas/components/PersonaEditor.tsx:84-87,117-128` và `src/app/features/personas/components/PersonaEditor.test.tsx:29-89`: `canSave` phụ thuộc cả `!name.trim()` lẫn `dirty`; cần 2 khóa gợi ý rõ ràng cho 2 lý do khóa khác nhau. Test hiện hữu dùng `useLanguageStore` thật (mặc định `"en"`), không assert thẻ `<button>` thuần hay class cũ.
5. **Đo đạc dung lượng Governance & Changelog (`[CMD]` `Get-Item` + `UTF8.GetByteCount`)**:
   - `src/components/AGENTS.md`: hiện `35` dòng, `4,673` ký tự, `4,686` UTF-8 bytes. Sau khi thêm khối `- **Button Standards**:` (đo chính xác `651` ký tự / `655` UTF-8 bytes gồm LF): `40` dòng, `5,324` ký tự, `5,341` UTF-8 bytes (`<< 16,000` chars / `24,000` bytes tại `scripts/verify-docs.mjs:12-13,142-147`).
   - `docs/CHANGELOG.md`: hiện `45` dòng, `8,639` ký tự, `8,698` UTF-8 bytes. Dự kiến sau khi thêm entry mới (`~900` bytes): `~9,600` UTF-8 bytes (`<< 35,000` bytes tại `scripts/verify-docs.mjs:558`), không cần cắt sang `docs/archive/CHANGELOG-legacy.md`.
   - `src/lib/utils/translations/en.ts` (`3,246` dòng) & `vi.ts` (`3,238` dòng): kiểm tra parity lúc biên dịch tại `src/lib/utils/translations/index.ts:24-34`.

---

### 4. Bảng Verified Versions

| Package / Standard              | `package.json` Range   | Installed (`node_modules`) | API / Contract Used                                                                                   | Source Evidence                                                                                                                                                     |
| :------------------------------ | :--------------------- | :------------------------- | :---------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `react`                         | `^19.2.3`              | `19.2.3`                   | `React.forwardRef`, `useId`, `React.ButtonHTMLAttributes<HTMLButtonElement>`                          | `[SRC]` `package.json:73`, `[CMD]` `node_modules/react/package.json`                                                                                                |
| `@radix-ui/react-slot`          | `^1.2.4`               | `1.2.4`                    | `<Slot>` single-child merge (`React.Children.only`), React 19 compatible                              | `[SRC]` `package.json:50`, `[URL]` https://www.radix-ui.com/primitives/docs/utilities/slot                                                                          |
| `class-variance-authority`      | `^0.7.1`               | `0.7.1`                    | `cva()`, `VariantProps<typeof buttonVariants>`                                                        | `[SRC]` `package.json:60`, `[CMD]` `node_modules/class-variance-authority/package.json`                                                                             |
| `lucide-react`                  | `^0.562.0`             | `0.562.0`                  | Named import `Loader2` (`aria-hidden="true"`, `animate-spin motion-reduce:animate-none`)              | `[SRC]` `package.json:66`, `[CMD]` `node_modules/lucide-react/package.json`                                                                                         |
| `tailwindcss`                   | `^4.1.18`              | `4.1.18`                   | CSS-first v4 `@layer components`, `@media (pointer: coarse)`, token shorthand `bg-(--accent)`         | `[SRC]` `package.json:113`, `[URL]` https://tailwindcss.com/docs/hover-focus-and-other-states#pointer-and-any-pointer                                               |
| `tailwind-merge` / `clsx`       | `^3.4.0` / `^2.1.1`    | `3.4.0` / `2.1.1`          | `cn()` utility in `src/lib/utils/cn.ts`                                                               | `[SRC]` `package.json:61,82`                                                                                                                                        |
| `vitest` / `happy-dom`          | `^4.1.12` / `^20.0.11` | `4.1.12` / `20.3.4`        | Co-located unit & component tests (`vitest.config.ts:8`)                                              | `[SRC]` `package.json:106,116`, `[SRC]` `vitest.config.ts:8`                                                                                                        |
| `@testing-library/react`        | `^16.3.1`              | `16.3.2`                   | `render`, `screen`, `fireEvent`, `waitFor`, `act`                                                     | `[SRC]` `package.json:91`                                                                                                                                           |
| `@playwright/test` / `axe-core` | `^1.62.1` / `4.11.1`   | `1.62.1` / `4.11.1`        | Visual QA (`scripts/visual-qa-runner.mjs`) + `axe-core` `button-name` / `color-contrast`              | `[SRC]` `package.json:89,100`, `[URL]` https://dequeuniversity.com/rules/axe/4.10/button-name                                                                       |
| WCAG 2.2 / Apple HIG / WAI-ARIA | 2026 Standards         | N/A                        | SC 2.5.8 (`24px` AA) / Apple HIG & SC 2.5.5 (`44×44px` coarse touch), `aria-busy`, `aria-describedby` | `[URL]` https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html , https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-busy |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tạo Mới (`[NEW]`)

- `[NEW]` `src/components/ui/button.test.tsx` — Co-located test cho `Button` (`loading` width-preservation & `opacity-0` accessible name, `disabled`/`aria-busy`/`data-loading`, double-submit prevention, `asChild` single-child safety, `motion-reduce:animate-none`, và xác minh `.touch-target-44` trong `utilities.css`).
- `[NEW]` `src/components/features/projects/CreateProjectModal.test.tsx` — Co-located test cho `CreateProjectModal` (gợi ý khóa nút + `aria-describedby` khi tên rỗng, bật nút khi có tên, trạng thái `loading` chặn double-submit, song ngữ VI/EN).
- `[NEW]` `src/app/admin/components/AddUserDialog.test.tsx` — Co-located test cho `AddUserDialog` (dùng `<Button>`, validate inline `role="alert"` + `aria-describedby` trên `<Input>`, trạng thái `loading` khi `POST /api/admin/users` đang chạy, xử lý lỗi & đóng dialog).

#### Chỉnh Sửa (`[MODIFY]`)

- `[MODIFY]` `src/app/styles/themes/_shared/utilities.css` — Thêm `.touch-target-44` trong `@layer components` với `@media (pointer: coarse)` mở rộng vùng chạm vô hình tối thiểu `44×44px` qua `::after`.
- `[MODIFY]` `src/components/ui/button.tsx` — Thêm prop `loading?: boolean`, gắn `relative touch-target-44 cursor-pointer motion-reduce:active:scale-100 motion-reduce:transition-none`, giữ chiều rộng bằng `opacity-0 select-none` + `<Loader2>` căn giữa, xử lý `asChild` an toàn.
- `[MODIFY]` `src/components/ui/confirm-dialog.tsx` — Dùng `<Button loading={loading}>{confirmLabel}</Button>`, bỏ `Loader2` thừa, thêm `<span role="status" aria-live="polite" className="sr-only">` cho `t("working")`.
- `[MODIFY]` `src/components/ui/confirm-dialog.test.tsx` — Bổ sung assertions cho `aria-busy`, giữ nguyên tên nút `"Confirm"` khi loading, spinner `motion-reduce:animate-none`, và `role="status"` chứa `"Working…"`.
- `[MODIFY]` `src/components/features/projects/CreateProjectModal.tsx` — Chuyển nút submit sang `<Button type="submit" loading={isSubmitting} disabled={isNameEmpty} aria-describedby={...}>`, bỏ `Loader2` thừa, thêm `submittingRef` re-entry guard, khóa `Dialog onOpenChange`/`Escape`/nút `X`/input khi `isSubmitting`, thêm gợi ý lý do khóa nút `projectNameHintRequired`.
- `[MODIFY]` `src/app/admin/components/AddUserDialog.tsx` — Thay 2 `<button>` thuần bằng `<Button variant="outline">` và `<Button type="submit" loading={submitting}>`, bỏ `Loader2` thừa, thêm `noValidate` trên `<form>`, thêm `submittingRef` re-entry guard, nối `aria-invalid` + `aria-describedby` trên `<Input>` với `<p id={emailErrorId} role="alert">`.
- `[MODIFY]` `src/app/features/chat/components/ChatModalsSection.tsx` — Đổi CTA Rename từ `t("save")` sang `t("rename")`, chặn phím `Enter` khi rỗng, thêm gợi ý `renameChatHintRequired` nối qua `aria-describedby`.
- `[MODIFY]` `src/app/features/chat/components/ChatModalsSection.test.tsx` — Cập nhật assertion CTA Rename (`"Save & Send"` → `"Rename"`, `"Lưu & Gửi"` → `"Đổi tên"`, Loại C) và bổ sung test cho gợi ý `aria-describedby` + chặn `Enter` khi rỗng.
- `[MODIFY]` `src/app/features/personas/components/PersonaEditor.tsx` — Thay `<button>` lưu thuần bằng `<Button>`, thêm gợi ý lý do khóa nút động (`personaSaveHintNameRequired` / `personaSaveHintNoChanges`) nối qua `aria-describedby`.
- `[MODIFY]` `src/app/features/personas/components/PersonaEditor.test.tsx` — Bổ sung test trạng thái khóa do `!dirty` vs `!name.trim()` kèm `aria-describedby` và trạng thái mở khóa khi sửa hợp lệ.
- `[MODIFY]` `src/lib/utils/translations/vi.ts` — Thêm 4 khóa mới (`projectNameHintRequired`, `renameChatHintRequired`, `personaSaveHintNameRequired`, `personaSaveHintNoChanges`).
- `[MODIFY]` `src/lib/utils/translations/en.ts` — Thêm 4 khóa tiếng Anh khớp 1:1 với `vi.ts`.
- `[MODIFY]` `src/components/AGENTS.md` — Thêm mục `- **Button Standards**:` (`655` UTF-8 bytes, `0` bảng GFM, nâng tổng dung lượng lên `5,341` bytes) trong `## Component, State & Bilingual Discipline`.
- `[MODIFY]` `docs/CHANGELOG.md` — Ghi entry `2026-12-22: Button Standards & UX Upgrade` (tổng dung lượng dự kiến `~9,600` bytes `< 35,000` bytes).
- `[MODIFY]` `docs/plans/INDEX.md` — Cập nhật tự động bằng `node scripts/sync-plans-index.mjs` khi hoàn tất.

---

### 6. Caller-First Design Sketch

#### A. Touch Target Utility (`src/app/styles/themes/_shared/utilities.css`)

```css
/* ===========================================
   TOUCH TARGET - Expanded 44x44px Coarse Pointer Hit Area
   =========================================== */
@layer components {
  .touch-target-44 {
    position: relative;
  }
}

@media (pointer: coarse) {
  @layer components {
    .touch-target-44::after {
      content: "";
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      min-width: 44px;
      min-height: 44px;
      width: 100%;
      height: 100%;
    }
  }
}
```

**Bất biến (Invariants)**:

- `::after` chỉ xuất hiện trên `@media (pointer: coarse)` — desktop `pointer: fine` giữ nguyên box thị giác (`h-9` / `h-10`).
- Không đặt `z-index` (tránh tạo stacking context mới làm đè tooltip/popover).
- `pointer-events` kế thừa từ `<button>`: khi nút có `disabled:pointer-events-none`, `::after` cũng không nhận click.
- Nằm trong `@layer components` để các utility định vị Tailwind (`@layer utilities`) vẫn thắng nếu caller cần ghi đè.

#### B. Upgraded `Button` Primitive (`src/components/ui/button.tsx`)

```tsx
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const buttonVariants = cva(
  "relative touch-target-44 inline-flex items-center justify-center whitespace-nowrap rounded-(--radius) text-sm font-medium cursor-pointer transition-[background-color,color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:ring-offset-2 focus-visible:ring-offset-(--surface) disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-(--accent) text-(--on-accent) hover:brightness-110 active:brightness-95 shadow-sm",
        destructive: "bg-(--danger) text-(--danger-foreground) hover:bg-(--danger-hover) shadow-sm",
        outline: "border border-(--line) bg-transparent text-(--text) hover:bg-(--raised)",
        secondary: "bg-(--raised) text-(--text) border border-(--line) hover:bg-(--raised-hover)",
        ghost: "text-(--text) hover:bg-(--raised)",
        link: "text-(--accent) underline-offset-4 hover:underline",
        glass:
          "bg-(--raised) hover:bg-(--raised-hover) border border-(--line) text-(--text) shadow-sm backdrop-blur-md",
        island:
          "bg-(--raised) hover:bg-(--raised-hover) text-(--text) backdrop-blur-xl border border-(--line) shadow-(--shadow-elevated)",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-[calc(var(--radius)-2px)] px-3",
        lg: "h-11 rounded-[var(--radius)] px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      disabled,
      onClick,
      tabIndex,
      children,
      ...props
    },
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);

    if (asChild) {
      // Radix Slot mergeProps invokes child.props.onClick BEFORE Slot's onClick and lets childProps.tabIndex
      // win over slotProps.tabIndex; clear child onClick and force tabIndex=-1 while disabled/loading.
      const slotChild =
        isDisabled && React.isValidElement<{ onClick?: unknown; tabIndex?: number }>(children)
          ? React.cloneElement(children, { onClick: undefined, tabIndex: -1 })
          : children;

      return (
        <Slot
          {...props}
          ref={ref}
          className={cn(
            buttonVariants({ variant, size, className }),
            isDisabled && "pointer-events-none opacity-50"
          )}
          aria-busy={loading ? true : props["aria-busy"]}
          aria-disabled={isDisabled ? true : props["aria-disabled"]}
          data-loading={loading ? "" : undefined}
          tabIndex={isDisabled ? -1 : tabIndex}
          onClick={
            isDisabled
              ? (e: React.MouseEvent<HTMLButtonElement>) => {
                  e.preventDefault();
                  e.stopPropagation();
                }
              : onClick
          }
        >
          {slotChild}
        </Slot>
      );
    }

    return (
      <button
        {...props}
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={isDisabled}
        aria-busy={loading ? true : props["aria-busy"]}
        data-loading={loading ? "" : undefined}
        tabIndex={tabIndex}
        onClick={onClick}
      >
        {loading ? (
          <>
            <span className="inline-flex items-center justify-center gap-[inherit] opacity-0 select-none">
              {children}
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <Loader2
                aria-hidden="true"
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
              />
            </span>
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
```

#### C. Five Modal/Form Adoption Contracts

1. **`ConfirmDialogHost` (`src/components/ui/confirm-dialog.tsx`)**:
   - Confirm button: `<Button ref={confirmBtnRef} variant={isDanger ? "destructive" : "default"} onClick={handleConfirm} loading={loading}>{confirmLabel}</Button>`.
   - Accessible status announcement: `<span role="status" aria-live="polite" className="sr-only">{loading ? t("working") : ""}</span>` đặt trong `AlertDialogContent` (ngoài nút bấm để giữ nguyên chiều rộng nút và accessible name của nút).
2. **`CreateProjectModal` (`src/components/features/projects/CreateProjectModal.tsx`)**:
   - Thêm `const submittingRef = useRef(false);` và chặn ngay đầu `handleSubmit`: `if (submittingRef.current) return;`; sau kiểm tra `!name.trim()` đặt `submittingRef.current = true; setIsSubmitting(true);`, và giải phóng `submittingRef.current = false; setIsSubmitting(false);` trong `finally`.
   - Khóa đóng modal khi đang submit: `<Dialog open={isOpen} onOpenChange={(open) => !open && !isSubmitting && onClose()}>`, `<DialogContent onEscapeKeyDown={(e) => { if (isSubmitting) e.preventDefault(); }} onPointerDownOutside={(e) => { if (isSubmitting) e.preventDefault(); }} ...>`, đặt `disabled={isSubmitting}` trên nút đóng `X`, `<Input>`, `<Textarea>`, và các nút chọn icon/màu.
   - `const submitHintId = `${baseId}-submit-hint`;` và `const isNameEmpty = !name.trim();`.
   - Khi `isNameEmpty && !isSubmitting`: hiển thị `<p id={submitHintId} className="text-xs text-(--muted) text-right">{t("projectNameHintRequired")}</p>`.
   - Nút submit: `<Button type="submit" loading={isSubmitting} disabled={isNameEmpty} aria-describedby={isNameEmpty && !isSubmitting ? submitHintId : undefined}>{t("createProjectBtn")}</Button>`.
3. **`AddUserDialog` (`src/app/admin/components/AddUserDialog.tsx`)**:
   - Thêm `const submittingRef = useRef(false);` và chặn ngay đầu `handleSubmit`: `if (submittingRef.current) return;`; sau kiểm tra `EMAIL_CHECK.test(normalized)` đặt `submittingRef.current = true; setSubmitting(true);`, và giải phóng `submittingRef.current = false; setSubmitting(false);` trong `finally`.
   - Thêm `noValidate` lên `<form noValidate onSubmit={(e) => void handleSubmit(e)}>` để HTML5 constraint validation trên `<Input type="email">` không chặn `handleSubmit` bằng tooltip native trên Chromium/Playwright.
   - `const emailErrorId = useId();`
   - `<Input id="admin-add-user-email" ... aria-invalid={Boolean(inlineError) || undefined} aria-describedby={inlineError ? emailErrorId : undefined} />`
   - `{inlineError && <p id={emailErrorId} role="alert" className="text-xs text-(--danger)">{inlineError}</p>}`
   - Footer: `<Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={submitting}>{t("cancel")}</Button>` và `<Button type="submit" loading={submitting}>{t("adminAddUserSubmit")}</Button>`.
4. **`ChatModalsSection` (`src/app/features/chat/components/ChatModalsSection.tsx`)**:
   - `const renameHintId = useId();` và `const isRenameEmpty = !renameValue.trim();`.
   - `<Input ... onKeyDown={(e) => { if (e.key === "Enter" && !isRenameEmpty) confirmRename(); }} />`
   - `{isRenameEmpty && <p id={renameHintId} className="text-xs text-(--muted)">{t("renameChatHintRequired")}</p>}`
   - Rename CTA: `<Button type="button" onClick={confirmRename} disabled={isRenameEmpty} aria-describedby={isRenameEmpty ? renameHintId : undefined}>{t("rename")}</Button>` và Cancel CTA `<Button type="button" variant="ghost" onClick={closeRenameModal}>{t("cancel")}</Button>`.
5. **`PersonaEditor` (`src/app/features/personas/components/PersonaEditor.tsx`)**:
   - `const saveHintId = `${baseId}-save-hint`;`
   - `const saveDisabledReason = !name.trim() ? t("personaSaveHintNameRequired") : !dirty ? t("personaSaveHintNoChanges") : null;`
   - Nút lưu: `<Button type="button" size="sm" onClick={save} disabled={!canSave} aria-describedby={saveDisabledReason ? saveHintId : undefined}>{t("personaSave")}</Button>`.
   - Dưới hàng header: `{saveDisabledReason && <p id={saveHintId} className="mb-3 text-xs text-(--muted)">{saveDisabledReason}</p>}`.

#### D. Bilingual Keys (4 New 1:1 Pairs)

| Key                           | `en.ts`                                           | `vi.ts`                                      |
| :---------------------------- | :------------------------------------------------ | :------------------------------------------- |
| `projectNameHintRequired`     | `"Enter a project name to create."`               | `"Nhập tên dự án để tạo."`                   |
| `renameChatHintRequired`      | `"Enter a new name to rename this conversation."` | `"Nhập tên mới để đổi tên cuộc trò chuyện."` |
| `personaSaveHintNameRequired` | `"Enter a Persona name to save."`                 | `"Nhập tên Persona để lưu."`                 |
| `personaSaveHintNoChanges`    | `"Edit a field to enable saving."`                | `"Chỉnh sửa ít nhất một mục để lưu."`        |

#### E. Governance Rule Addition (`src/components/AGENTS.md`)

Chèn ngay sau `- **Toast Standards**:` (`src/components/AGENTS.md:25`, đo chính xác `651` chars / `655` UTF-8 bytes gồm LF ➔ tổng `5,341` bytes, `0` bảng GFM):

```markdown
- **Button Standards**:
  - Reuse `Button` (`src/components/ui/button.tsx`) with one primary CTA per form/dialog and a 1–3 word verb matching intent (ban `OK`/`Submit`).
  - Pass `loading={isPending}` on async submits (`disabled`, `aria-busy`, width-preserving `opacity-0` label + centered `Loader2` `motion-reduce:animate-none`; `asChild` never injects siblings into `Slot`).
  - Keep `.touch-target-44` (`44×44px` `::after` on `pointer: coarse` in `utilities.css`) unclipped (no `overflow-hidden`; `>= 8px` gap).
  - Link disabled form CTA prerequisites via `aria-describedby` (`text-xs text-(--muted)`) or use submit-time `role="alert"` validation.
```

---

### 7. Các Bước Thực Hiện Tuần Tự, Test Contract, Kế Hoạch Kiểm Thử Co-Located & Verification Plan, và Rủi Ro

#### Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 — Thêm 4 khóa song ngữ 1:1**: Cập nhật `src/lib/utils/translations/en.ts` và `src/lib/utils/translations/vi.ts` với `projectNameHintRequired`, `renameChatHintRequired`, `personaSaveHintNameRequired`, và `personaSaveHintNoChanges`.
- [x] **Bước 2 — Thêm CSS `.touch-target-44`**: Bổ sung block `@layer components` cho `.touch-target-44` và `@media (pointer: coarse)` `::after` (`min-width: 44px; min-height: 44px; width: 100%; height: 100%`) vào cuối `src/app/styles/themes/_shared/utilities.css`.
- [x] **Bước 3 — Nâng cấp `Button` primitive & viết co-located test**: Cập nhật `src/components/ui/button.tsx` với `{...props}` đặt trước các thuộc tính bất biến, prop `loading?: boolean`, `relative touch-target-44 cursor-pointer motion-reduce:active:scale-100 motion-reduce:transition-none`, wrapper `opacity-0 select-none gap-[inherit]`, overlay `<Loader2>` (`motion-reduce:animate-none`), và nhánh `asChild` an toàn (`tabIndex={-1}`, `e.preventDefault(); e.stopPropagation();`, vô hiệu hóa `child.props.onClick` qua `React.cloneElement` khi `isDisabled`). Tạo `src/components/ui/button.test.tsx`.
- [x] **Bước 4 — Nâng cấp `ConfirmDialogHost` & test**: Cập nhật `src/components/ui/confirm-dialog.tsx` dùng `<Button loading={loading}>{confirmLabel}</Button>` + `role="status"` `sr-only`; bổ sung assertions trong `src/components/ui/confirm-dialog.test.tsx`.
- [x] **Bước 5 — Nâng cấp `CreateProjectModal` & viết test**: Cập nhật `src/components/features/projects/CreateProjectModal.tsx` thêm `submittingRef` re-entry guard, khóa `Dialog onOpenChange`/`Escape`/nút `X`/input khi `isSubmitting`, dùng `loading={isSubmitting}` + gợi ý `projectNameHintRequired` nối qua `aria-describedby`; tạo `src/components/features/projects/CreateProjectModal.test.tsx`.
- [x] **Bước 6 — Nâng cấp `AddUserDialog` & viết test**: Cập nhật `src/app/admin/components/AddUserDialog.tsx` thêm `noValidate` trên `<form>`, thêm `submittingRef` re-entry guard, dùng `<Button variant="outline">` và `<Button type="submit" loading={submitting}>`, nối `aria-invalid`/`aria-describedby` với `role="alert"`; tạo `src/app/admin/components/AddUserDialog.test.tsx`.
- [x] **Bước 7 — Nâng cấp `ChatModalsSection` & cập nhật test (Loại C)**: Cập nhật `src/app/features/chat/components/ChatModalsSection.tsx` đổi `t("save")` → `t("rename")`, chặn `Enter` khi rỗng, thêm gợi ý `renameChatHintRequired` + `aria-describedby`; cập nhật `src/app/features/chat/components/ChatModalsSection.test.tsx`.
- [x] **Bước 8 — Nâng cấp `PersonaEditor` & cập nhật test**: Cập nhật `src/app/features/personas/components/PersonaEditor.tsx` dùng `<Button>` và gợi ý động `personaSaveHintNameRequired` / `personaSaveHintNoChanges` nối qua `aria-describedby`; bổ sung tests trong `src/app/features/personas/components/PersonaEditor.test.tsx`.
- [x] **Bước 9 — Cập nhật governance, changelog & index**: Thêm mục `- **Button Standards**:` vào `src/components/AGENTS.md`; ghi entry vào `docs/CHANGELOG.md`; chạy `node scripts/sync-plans-index.mjs` khi đóng plan.
- [x] **Bước 10 — Chạy Verification Gate & Playwright Visual QA Gate**: Chạy đầy đủ type-check, lint, test suite, `verify-docs.mjs --strict-shorthand`, và Playwright Visual QA qua `node scripts/visual-qa-runner.mjs` (Desktop `1440×900` & Mobile `375×812` × Dark/Light + `axe-core` + `read_file` từng ảnh PNG).

#### Test Contract

| Test ID     | Target Module                 | Inputs / Preconditions                                                                                                                                                                 | Expected Outputs / Assertions                                                                                                                                                                                                                                                                                                                                                                 | Boundary & Failure Modes Covered                                                                                                    |
| :---------- | :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| `TC-BTN-01` | `button.test.tsx`             | `<Button>Save</Button>` (default)                                                                                                                                                      | Renders native `<button>` with `touch-target-44`, `relative`, `focus-visible:ring-2`, direct text child (no extra `<span>`), `disabled=false`, `aria-busy=null`, no spinner                                                                                                                                                                                                                   | Default non-loading state preserves flex `gap-*` for all 27 callers                                                                 |
| `TC-BTN-02` | `button.test.tsx`             | `<Button loading onClick={fn}>Create Project</Button>`                                                                                                                                 | Button is `disabled`, `aria-busy="true"`, `data-loading=""`, accessible name remains `"Create Project"` (`getByRole("button", { name: "Create Project" })`), inner wrapper has `opacity-0 select-none gap-[inherit]`, overlay `<svg>` has `aria-hidden="true"` + `animate-spin motion-reduce:animate-none`, clicking invokes `fn` `0` times                                                   | Double-submit prevention + zero width shift + `axe-core` `button-name` preservation                                                 |
| `TC-BTN-03` | `button.test.tsx`             | `<Button asChild loading onClick={parentFn} aria-busy={false}><a href="/x" onClick={childFn}>Open</a></Button>`                                                                        | Does NOT throw Radix `Slot` `React.Children.only` error; renders `<a>` with `aria-busy="true"` (caller `aria-busy={false}` cannot overwrite), `aria-disabled="true"`, `data-loading=""`, `tabIndex={-1}`, `pointer-events-none opacity-50`, no injected `<svg>` sibling, and clicking calls `preventDefault()` + `stopPropagation()` while BOTH `parentFn` AND `childFn` are called `0` times | `asChild` single-child invariant + Radix `Slot` `mergeProps` child `onClick` block + keyboard `tabIndex={-1}` + spread-order safety |
| `TC-BTN-04` | `button.test.tsx`             | Read `src/app/styles/themes/_shared/utilities.css`                                                                                                                                     | Contains `@layer components`, `.touch-target-44`, `@media (pointer: coarse)`, `.touch-target-44::after`, `min-width: 44px`, `min-height: 44px`                                                                                                                                                                                                                                                | Coarse-pointer touch target CSS contract & cascade layer                                                                            |
| `TC-BTN-05` | `confirm-dialog.test.tsx`     | `confirm({ title, onConfirm: pendingPromise })` + click Confirm                                                                                                                        | Confirm button has `disabled`, `aria-busy="true"`, retains accessible name `"Confirm"`, renders spinner with `motion-reduce:animate-none`, `role="status"` announces `"Working…"`, Escape still blocked until resolved                                                                                                                                                                        | Async confirm loading without width jump + SR announcement                                                                          |
| `TC-BTN-06` | `CreateProjectModal.test.tsx` | Open modal with empty `name`, then type `"Alpha"`, then fire duplicate `fireEvent.submit(form)` / double click while `createProject` promise is pending, and click header `X` / Escape | Empty: submit disabled + `aria-describedby` points to `projectNameHintRequired` (EN & VI); Typed: submit enabled, hint unmounted, `aria-describedby` absent; Submitting: `loading` sets `disabled` + `aria-busy="true"`, Cancel/`X`/`<Input>`/`<Textarea>` disabled, `onClose` NOT called while pending, and duplicate `fireEvent.submit(form)` invokes `createProject` strictly `1` time     | Disabled-reason hint + `submittingRef` same-tick re-entry guard + close/input lock while pending                                    |
| `TC-BTN-07` | `AddUserDialog.test.tsx`      | Open dialog, verify `<form noValidate>`, submit empty and malformed (`"not-an-email"`) email, then fire duplicate `fireEvent.submit(form)` on valid email with pending `fetch`         | Form has `noValidate`; invalid email triggers `handleSubmit` rendering `<p role="alert">` (`adminAddUserEmailInvalid`) and `<Input>` has `aria-invalid="true"` + `aria-describedby` matching error ID; valid pending submit: `<Button>` has `disabled` + `aria-busy="true"`, Cancel disabled, duplicate `fireEvent.submit(form)` sends strictly `1` `POST /api/admin/users`                   | Chromium `noValidate` inline alert contract + `submittingRef` double-submit guard                                                   |
| `TC-BTN-08` | `ChatModalsSection.test.tsx`  | Open Rename modal with `"   "` (EN & VI), press `Enter`, then with non-empty title                                                                                                     | Blank: CTA button labeled `"Rename"` (EN) / `"Đổi tên"` (VI) (Loại C — never `"Save & Send"`), disabled, `aria-describedby` linked to `renameChatHintRequired`, `Enter` does NOT invoke `confirmRename`; Non-empty: enabled, hint hidden, click invokes `confirmRename` once                                                                                                                  | Action verb fix (Loại C) + Enter-key bypass guard + disabled hint                                                                   |
| `TC-BTN-09` | `PersonaEditor.test.tsx`      | Render existing persona clean (`!dirty`), clear name (`!name.trim()`), then edit name                                                                                                  | Clean: Save `<Button>` disabled, `aria-describedby` points to `personaSaveHintNoChanges`; Blank name: disabled, `aria-describedby` points to `personaSaveHintNameRequired`; Valid dirty edit: enabled, hint unmounted, click invokes `onSave`                                                                                                                                                 | Dual-reason `canSave` inline hints + raw `<button>` replacement                                                                     |

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

1. **Co-Located Vitest Suite**:
   - Chạy đích danh các test liên quan trước:
     `npx vitest run src/components/ui/button.test.tsx src/components/ui/confirm-dialog.test.tsx src/components/features/projects/CreateProjectModal.test.tsx src/app/admin/components/AddUserDialog.test.tsx src/app/features/chat/components/ChatModalsSection.test.tsx src/app/features/personas/components/PersonaEditor.test.tsx src/lib/config/theme-config.test.ts --reporter=dot`
2. **PowerShell 5.1 Verification Gate (toàn repo)**:
   - `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
   - Xác nhận:
     - `0` lỗi TypeScript (gồm `_AssertTranslationsParity` tại `src/lib/utils/translations/index.ts:26-34`).
     - `0` lỗi ESLint (gồm `vikini-design/*`).
     - `100%` test pass (không thêm `.skip` / `.only`).
     - `verify-docs.mjs --strict-shorthand` pass (`src/components/AGENTS.md <= 24,000` bytes, `docs/CHANGELOG.md < 35,000` bytes).
3. **Wiring Probes (xác minh nối dây thực tế)**:
   - `git grep -n "touch-target-44" src/` — xác nhận xuất hiện ở cả `utilities.css` và `button.tsx`.
   - `git grep -n "loading={" src/components/ui/confirm-dialog.tsx src/components/features/projects/CreateProjectModal.tsx src/app/admin/components/AddUserDialog.tsx` — xác nhận cả 3 modal async đều dùng prop `loading` của `Button`.
   - `git grep -n "aria-describedby" src/components/features/projects/CreateProjectModal.tsx src/app/admin/components/AddUserDialog.tsx src/app/features/chat/components/ChatModalsSection.tsx src/app/features/personas/components/PersonaEditor.tsx` — xác nhận cả 4 form đều nối hint/error qua `aria-describedby`.
4. **Negative Probes (xác minh không rò rỉ anti-pattern)**:
   - `git grep -n "t(\"save\")" src/app/features/chat/components/ChatModalsSection.tsx` — phải trả về `0` kết quả.
   - `git grep -n "Loader2" src/components/ui/confirm-dialog.tsx src/components/features/projects/CreateProjectModal.tsx src/app/admin/components/AddUserDialog.tsx` — phải trả về `0` kết quả (spinner tập trung hoàn toàn trong `Button`).
   - `git grep -n "overflow-hidden" src/components/ui/button.tsx` — phải trả về `0` kết quả.
   - `git grep -n "invisible" src/components/ui/button.tsx` — phải trả về `0` kết quả (dùng `opacity-0 select-none` để bảo toàn accessible name).
5. **Playwright Visual QA Gate (MANDATORY cho UI/CSS)**:
   - Viết script Playwright tạm trong `<artifactRoot>/<conversation-id>/scratch/visual-qa-buttons.mjs` (đường dẫn hợp lệ theo `scripts/visual-qa-runner.mjs:159`) và chạy qua:
     `node scripts/visual-qa-runner.mjs --script <artifactRoot>/<conversation-id>/scratch/visual-qa-buttons.mjs`
   - Kịch bản chụp và kiểm tra trên **Desktop (`1440×900`)** và **Mobile (`375×812`, mô phỏng `pointer: coarse` / touch context)** × cả **Dark** lẫn **Light** theme (tối thiểu 4 tổ hợp viewport × theme trên các bề mặt chứa `<Button>` và modal/form đã nâng cấp):
     - Đo `document.documentElement.scrollWidth <= window.innerWidth` (`0` tràn ngang).
     - Xác minh trực tiếp trên Chromium thật ở `AddUserDialog` (submit email sai định dạng `"invalid"`): `<p role="alert">` hiển thị ngay bằng ngôn ngữ đang chọn, `aria-invalid="true"` và `aria-describedby` được gắn đúng, không bị tooltip native HTML5 chặn (`noValidate`).
     - Chạy `axe-core` xác nhận `0` lỗi mức `serious`/`critical` (đặc biệt xác minh `button-name` và `color-contrast` cho cả trạng thái disabled hint lẫn loading button).
     - Kiểm tra computed style trên `pointer: coarse`: `.touch-target-44::after` đạt `>= 44px × 44px` và không tạo tràn layout.
   - Gọi `read_file` trực tiếp trên từng file `.png` xuất ra ngoài git để kiểm tra căn chỉnh, khoảng cách, text hint không bị cắt, và độ tương phản trước khi chốt hoàn thành.

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa (Adversarial Timelines + Technical Controls)

| Risk / Adversarial Timeline                                                                                                                                                                                                                                                                                                                                                                                                      | Impact                                                                                                | Technical Control                                                                                                                                                                                                                                                                                                                |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. `visibility: hidden` (`invisible`) xóa accessible name trên nút đang tải** — Người dùng hoặc `axe-core` quét `<Button loading>` trên Chromium thực tế; `visibility: hidden` loại text khỏi AccName, gây lỗi critical `button-name`.                                                                                                                                                                                         | Fail WCAG 4.1.2 & Visual QA `axe-core` gate.                                                          | Dùng `opacity-0 select-none` trên wrapper giữ chiều rộng thay vì `invisible`; khóa bằng `TC-BTN-02` và kiểm tra trực tiếp bằng `axe-core` trong Visual QA.                                                                                                                                                                       |
| **2. Radix `<Slot>` crash hoặc gọi `child.props.onClick` / nhận `Tab` khi `asChild` + `loading`** — Caller viết `<Button asChild loading><Link href="..." onClick={fn}>...</Link></Button>`: (a) Fragment 2 con gây crash `React.Children.only`; (b) Radix `mergeProps` gọi `child.props.onClick` trước `Slot` `onClick`; (c) người dùng `Tab` tới link và nhấn `Enter`; (d) `{...props}` đặt sau ghi đè `aria-busy`/`disabled`. | Crash trang hoặc kích hoạt hành động trùng lặp qua bàn phím/click khi đang tải.                       | Đặt `{...props}` trước mọi thuộc tính bất biến trên cả `<Slot>` và `<button>`; nhánh `if (asChild)` truyền duy nhất 1 phần tử con qua `React.cloneElement(children, { onClick: undefined })` khi `isDisabled`, đặt `tabIndex={isDisabled ? -1 : tabIndex}` và `e.preventDefault(); e.stopPropagation();`, khóa bằng `TC-BTN-03`. |
| **3. Wrapper `<span>` làm mất `gap-1.5` ở 27 `<Button>` caller hiện hữu** — `DestructiveSaveConfirmModal.tsx` và `ConflictResolutionModal.tsx` đặt `gap-1.5` trên `<Button>` có 2 con (`<Icon>` + `<span>`).                                                                                                                                                                                                                     | Icon dính sát chữ trên các modal Novelcrafter.                                                        | Chỉ bọc `<span>` khi `loading === true` và gắn `gap-[inherit]`; khi `loading === false` render `{children}` trực tiếp (`TC-BTN-01`).                                                                                                                                                                                             |
| **4. `.touch-target-44::after` chồng lấn nút liền kề hoặc chặn click sai trên mobile** — Hai nút đặt sát nhau `< 8px` hoặc nút bị `disabled` vẫn bắt sự kiện chạm trên vùng `44×44px`.                                                                                                                                                                                                                                           | Nhấn nhầm nút Hủy/Xóa trên màn hình cảm ứng.                                                          | Dùng `width: 100%; height: 100%; min-width: 44px; min-height: 44px` (chỉ mở rộng trục nhỏ hơn `44px`, tức `+2px`/`+4px` mỗi phía với `h-10`/`h-9`), nằm trong `@media (pointer: coarse)` + `@layer components`, kế thừa `disabled:pointer-events-none`, và giữ `gap-2` (`8px`) ở tất cả footer.                                  |
| **5. `PersonaEditor` khóa nút Lưu không rõ nguyên nhân** — Người dùng mở Persona đã có tên sẵn và thấy nút `Save Persona` bị mờ nhưng không hiểu vì sao (do `!dirty` chứ không phải thiếu tên).                                                                                                                                                                                                                                  | Gây nhầm lẫn UX tưởng form bị lỗi.                                                                    | Tách 2 thông điệp rõ ràng theo thứ tự ưu tiên: `!name.trim()` → `personaSaveHintNameRequired`, `!dirty` → `personaSaveHintNoChanges`, nối qua `aria-describedby` (`TC-BTN-09`).                                                                                                                                                  |
| **6. `ChatModalsSection` nhấn `Enter` vượt qua nút Rename bị khóa** — Người dùng xóa trắng ô nhập rồi bấm `Enter`; `onKeyDown` cũ gọi thẳng `confirmRename()`.                                                                                                                                                                                                                                                                   | Gọi rename rỗng bỏ qua trạng thái disabled.                                                           | Chặn `if (e.key === "Enter" && !isRenameEmpty) confirmRename()` và khóa bằng `TC-BTN-08`.                                                                                                                                                                                                                                        |
| **7. Same-tick double submit, đóng modal đang tải, hoặc HTML5 tooltip chặn `role="alert"` trên Chromium** — Bấm `Enter` liên tiếp trong `<Input>` ở `CreateProjectModal`/`AddUserDialog`, đóng modal giữa chừng khi `isSubmitting === true`, hoặc Chromium chặn `<Input type="email">` trong `AddUserDialog` trước khi `handleSubmit` chạy.                                                                                      | Gửi trùng 2 request tạo bản ghi hoặc mất thông báo lỗi song ngữ `role="alert"` trên trình duyệt thật. | Thêm `submittingRef` re-entry guard trong cả 2 `handleSubmit` (reset ở `finally`), khóa `Dialog onOpenChange`/`Escape`/nút `X`/input khi `isSubmitting` ở `CreateProjectModal`, thêm `noValidate` trên `<form>` của `AddUserDialog`, và khóa bằng `TC-BTN-06`, `TC-BTN-07` + Playwright Visual QA.                               |

---

## Audit History

### Audit Run 1

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Mode**: Primary Review (`CRITIC_REQUIRED yes (src/components/AGENTS.md)`)
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-button-standards-and-ux-upgrade.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes (src/components/AGENTS.md)`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `PASS` (`src/components/AGENTS.md`: `35` lines, `4,673` chars, `4,686` UTF-8 bytes; `docs/CHANGELOG.md`: `45` lines, `8,639` chars, `8,698` UTF-8 bytes).
  - `npx vitest run src/components/ui/confirm-dialog.test.tsx src/app/features/chat/components/ChatModalsSection.test.tsx src/app/features/personas/components/PersonaEditor.test.tsx src/app/admin/components/UserManager.test.tsx src/lib/config/theme-config.test.ts --reporter=dot` ➔ `5/5` test files, `75/75` tests `PASS`.
  - `tailwindcss@4.1.18` `compile()` + `tailwind-merge@3.4.0` `twMerge()` probe ➔ `PASS` (`.touch-target-44`, `@media (pointer: coarse)` `@layer components`, `gap-[inherit]`, `motion-reduce:*`, and `absolute` override over `relative touch-target-44` compile cleanly).
- **Prior Findings Check**: N/A (Audit Run 1).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                  | Bằng chứng                                                                                                                                                                                                                                      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :-- | :--------------- | :-------- | :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/app/admin/components/AddUserDialog.tsx:115`             | `[SRC]` `AddUserDialog.tsx:115,123-135`, `[ADV]` HTML5 native constraint validation trên `<Input type="email">` không có `noValidate`                                                                                                           | Plan (`TC-BTN-07`, lines `301-305,365`) cam kết submit email sai định dạng sẽ kích hoạt `handleSubmit` để hiển thị `<p id={emailErrorId} role="alert">` + `aria-invalid="true"` + `aria-describedby`. Nhưng `<form>` tại `AddUserDialog.tsx:115` thiếu `noValidate` trong khi `<Input>` tại `:125` có `type="email"`. Trên Chromium thật (và Playwright Visual QA), trình duyệt chặn submit trước khi `handleSubmit` chạy và hiện tooltip native không song ngữ, làm fail hợp đồng `role="alert"` / `aria-describedby` dù `happy-dom` có thể pass giả. **Yêu cầu sửa**: thêm `noValidate` lên `<form>` và kiểm chứng trên cả `TC-BTN-07` lẫn Visual QA.                                                                                                                                                                                                                                                                                                                                                                 |
| 2   | `DEFECT`         | `[MAJOR]` | `src/components/features/projects/CreateProjectModal.tsx:85` | `[SRC]` `CreateProjectModal.tsx:85-116,119,136-143,153-160`, `[SRC]` `AddUserDialog.tsx:62-102`, `[ADV]` same-tick double submit / `Enter` trong `<Input>` / đóng modal khi đang submit                                                         | Cả `CreateProjectModal.tsx:85` lẫn `AddUserDialog.tsx:62` thiếu chốt chặn đồng bộ trong `handleSubmit` (`submittingRef` / `if (isSubmitting) return;`). Riêng `CreateProjectModal.tsx` không khóa `<Input>`/`:153`, nút `X`/`:136`, và `Dialog onOpenChange`/`:119` khi `isSubmitting === true` — bấm `Enter` liên tiếp trong `<Input>`, gọi submit hai lần trong cùng tick, hoặc `fireEvent.submit(form)` vượt qua `<Button disabled>` sẽ gọi `createProject` / `POST /api/admin/users` 2 lần (tạo bản ghi trùng) hoặc đóng modal giữa lúc request chưa xong (khác `ConfirmDialogHost:50,57` và `AddUserDialog:53-60`). **Yêu cầu sửa**: bổ sung `submittingRef` guard trong cả 2 `handleSubmit`, khóa `Dialog onOpenChange` + nút `X` + `<Input>`/`<Textarea>` khi `isSubmitting` ở `CreateProjectModal`, và kiểm thử double `form` submit trong `TC-BTN-06`/`TC-BTN-07`.                                                                                                                                             |
| 3   | `DEFECT`         | `[MAJOR]` | `src/components/ui/button.tsx:45`                            | `[SRC]` `node_modules/@radix-ui/react-slot/dist/index.mjs:75-98` (`mergeProps` gọi `childPropValue` TRƯỚC `slotPropValue`), plan lines `230-264`                                                                                                | Nhánh `asChild` trong Design Sketch (`plan:230-253`) có 3 lỗ hổng: (a) thiếu `tabIndex={isDisabled ? -1 : props.tabIndex}` nên người dùng bàn phím vẫn `Tab` tới `<a href>` đang `loading`/`disabled` và nhấn `Enter`; (b) Radix `Slot` `mergeProps` gọi `child.props.onClick` TRƯỚC `Slot`'s `onClick` nên handler của phần tử con (vd `<Link onClick={...}>`) vẫn chạy dù `loading={true}`, và thiếu `e.stopPropagation()`; (c) đặt `{...props}` SAU `disabled`/`aria-busy`/`aria-disabled`/`data-loading` (`plan:248,263`) cho phép prop spread từ caller ghi đè ngược các thuộc tính bất biến. **Yêu cầu sửa**: đưa `{...props}` lên trước các thuộc tính bất biến ở cả `<Slot>` và `<button>`, thêm `tabIndex={isDisabled ? -1 : props.tabIndex}` + `e.stopPropagation()` ở nhánh `asChild`, vô hiệu hóa `onClick` của child element khi `isDisabled` (clone child với `onClick: undefined` hoặc chặn tương đương trước khi vào `<Slot>`), và bổ sung assertion child `onClick` + `tabIndex={-1}` vào `TC-BTN-03`. |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/app/styles/themes/_shared/utilities.css:18`             | `[CMD]` `tailwindcss@4.1.18` `compile()` + `tailwind-merge@3.4.0` `twMerge()`, `[SRC]` `DestructiveSaveConfirmModal.tsx:65,74`, `ConflictResolutionModal.tsx:236,254,272`, `theme-config.test.ts:575-601`                                       | Đã kiểm chứng trực tiếp: `@layer components` + `@media (pointer: coarse)` `.touch-target-44::after`, `gap-[inherit]`, `motion-reduce:*`, và `twMerge` với `absolute` đều biên dịch đúng; toàn bộ `27` vị trí `<Button` có `0` `asChild`/`overflow-hidden`/`absolute`/`fixed`/`sticky`; `opacity-0 select-none` giữ nguyên accessible name (tránh lỗi `axe-core` `button-name` của `visibility: hidden`). Không phát hiện lỗi.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/components/AGENTS.md:25`                                | `[CMD]` `verify-docs.mjs --strict-shorthand` (`PASS`), đo UTF-8 bytes thực tế (`src/components/AGENTS.md`: `4,686B`, block mới `651` chars / `655B` gồm LF ➔ `5,341B`; `docs/CHANGELOG.md`: `8,698B`), `[SRC]` `en.ts`/`vi.ts`/`index.ts:24-34` | Khối `- **Button Standards**:` thực đo `655` UTF-8 bytes (plan ước lượng `~644B`, lệch làm tròn `11B` — không ảnh hưởng trần), đưa `src/components/AGENTS.md` lên `5,341B` (`<< 24,000B`, kể cả gộp cùng plan song song `2026-12-22-css-units-rem-dvh-governance.md` `+298B` vẫn chỉ `~5,639B`), `0` bảng GFM, `0` shorthand prefix; `docs/CHANGELOG.md` `8,698B << 35,000B`; toàn bộ khóa dịch tái sử dụng khớp chính xác từng dòng và 4 khóa mới không trùng lặp, đúng glossary VI/EN.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / CSS)**: `PASS` — Đã xác minh phiên bản cài đặt thực tế (`react 19.2.3`, `@radix-ui/react-slot 1.2.4`, `tailwindcss 4.1.18`, `tailwind-merge 3.4.0`, `vitest 4.1.12`, `axe-core 4.11.1`) và đầu ra biên dịch Tailwind v4 cho `.touch-target-44`, `gap-[inherit]`, `motion-reduce:*`. Không vi phạm `vikini-design/*` hay `theme-config.test.ts`.
- **S2 (Lifecycle / Concurrency / Double-Submit)**: `FAIL` (`Finding #2`) — `CreateProjectModal.tsx:85` và `AddUserDialog.tsx:62` thiếu `submittingRef` re-entry guard trong `handleSubmit`, và `CreateProjectModal.tsx:119,136,153` cho phép đóng dialog hoặc bấm `Enter` trong `<Input>` giữa lúc `isSubmitting === true`.
- **S3 (Database / Migrations)**: `N/A` — Không thay đổi schema/migration/RLS.
- **S4 (State / DOM / Accessibility / Radix Slot)**: `FAIL` (`Finding #1`, `Finding #3`) — Thiếu `noValidate` tại `AddUserDialog.tsx:115` khiến HTML5 native validation chặn `role="alert"`/`aria-invalid`/`aria-describedby` trên Chromium; nhánh `asChild` tại `button.tsx` thiếu `tabIndex={-1}`, chưa chặn `child.props.onClick` do thứ tự `mergeProps` của Radix `Slot`, và đặt `{...props}` sau các thuộc tính bất biến.
- **S5 (Security / Layer Boundaries / Auth)**: `PASS` — Chỉ sửa client UI/CSS/translations/governance, không vi phạm AF-01..AF-04, không đụng `*.server.*` hay secret.
- **S6 (Governance & Size Caps)**: `PASS` — `src/components/AGENTS.md` sau chỉnh sửa `5,341B <= 24,000B` (`0` bảng GFM), `docs/CHANGELOG.md` `~9,600B < 35,000B`, mọi file UI giữ nguyên dưới ngưỡng advisory `800` dòng.

**Kết luận Audit Run 1**: Phát hiện `0` `[BLOCKER]`, `3` `[MAJOR]`, `2` `[MINOR]` (`RISK_DISMISSED`). Yêu cầu `@planner` bổ sung phương án khắc phục cho 3 `[MAJOR]` trên vào Revision 2 trước khi kiểm duyệt lại và chuyển sang Independent Critic Pass.

[CHANGES_REQUESTED]

### Audit Run 2

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Mode**: Primary Review — Re-Audit of Revision 2 (`CRITIC_REQUIRED yes (src/components/AGENTS.md)`)
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-button-standards-and-ux-upgrade.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `54/54` `LINE_REF` checks `PASS`, `CRITIC_REQUIRED yes (src/components/AGENTS.md)`.
- **Prior Findings Check (Audit Run 1)**:
  - **Finding #1 (`[MAJOR]`, `AddUserDialog.tsx:115` missing `noValidate`)**: `ĐÃ SỬA` — Plan lines `27, 83, 125, 326, 374, 390, 420, 435` bổ sung `noValidate` trên `<form>`, khóa bằng `TC-BTN-07` và kiểm chứng trực tiếp trên Chromium trong Playwright Visual QA.
  - **Finding #2 (`[MAJOR]`, `CreateProjectModal.tsx:85` & `AddUserDialog.tsx:62` double-submit & close-while-submitting)**: `ĐÃ SỬA` — Plan lines `26-27, 82-83, 124-125, 319-320, 325, 373-374, 389-390, 435` bổ sung `submittingRef` re-entry guard (reset trong `finally`) ở cả 2 modal, khóa `Dialog onOpenChange`/`onEscapeKeyDown`/`onPointerDownOutside`/nút `X`/`<Input>`/`<Textarea>`/icon-màu trong `CreateProjectModal` (đã xác minh `src/components/ui/dialog.tsx:53-63` chuyển tiếp `{...props}` sang `DialogPrimitive.Content`), và khóa bằng `TC-BTN-06`/`TC-BTN-07`.
  - **Finding #3 (`[MAJOR]`, `button.tsx:45` `asChild` keyboard/Radix `Slot` `mergeProps` & `{...props}` spread order)**: `ĐÃ SỬA` — Plan lines `21, 241-285, 371, 386, 430` đưa `{...props}` lên trước mọi thuộc tính bất biến trên cả `<Slot>` và `<button>`, clone child với `{ onClick: undefined, tabIndex: -1 }` khi `isDisabled` (loại bỏ `childPropValue` trong `mergeProps` tại `node_modules/@radix-ui/react-slot/dist/index.mjs:81-90` và ghi đè `childProps.tabIndex`), gọi `e.preventDefault(); e.stopPropagation();`, và khóa bằng `TC-BTN-03`.
  - **Finding #5 (`[MINOR]`, `src/components/AGENTS.md:25` byte rounding)**: `ĐÃ SỬA` — Plan lines `33, 87, 132, 353` đồng bộ chính xác `651` chars / `655` UTF-8 bytes (gồm LF) ➔ tổng `5,341` UTF-8 bytes.

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                  | Bằng chứng                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :-- | :--------------- | :-------- | :----------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/components/ui/button.tsx:45`                            | `[SRC]` `node_modules/@radix-ui/react-slot/dist/index.mjs:75-98`, plan lines `241-285,386`                                                             | Đã đối chiếu từng nhánh trong `mergeProps(slotProps, childProps)`: `React.cloneElement(children, { onClick: undefined, tabIndex: -1 })` khi `isDisabled` làm `childPropValue` của `onClick` là `undefined` nên Radix đi vào nhánh `else if (slotPropValue)` (chỉ chạy `e.preventDefault(); e.stopPropagation();`), đồng thời ép `tabIndex={-1}` kể cả khi phần tử con có `tabIndex={0}`. Đặt `{...props}` trước `disabled`/`aria-busy`/`aria-disabled`/`data-loading` bảo vệ bất biến trên cả `<Slot>` và `<button>`. Không còn lỗi. |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/components/features/projects/CreateProjectModal.tsx:85` | `[SRC]` `src/components/ui/dialog.tsx:53-63`, `CreateProjectModal.tsx:85-160`, `AddUserDialog.tsx:53-102,115`, plan lines `319-330,389-390`            | `DialogContent` tại `src/components/ui/dialog.tsx:62` chuyển tiếp trực tiếp `{...props}` (`onEscapeKeyDown`, `onPointerDownOutside`) tới `DialogPrimitive.Content`; `submittingRef` trong cả `CreateProjectModal` và `AddUserDialog` giải phóng ở `finally` nên không deadlock sau lỗi mạng; `noValidate` tại `AddUserDialog.tsx:115` bảo đảm `<p role="alert">` + `aria-invalid` + `aria-describedby` hiển thị thống nhất trên Chromium. Không còn lỗi.                                                                             |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/components/AGENTS.md:25`                                | `[CMD]` `verify-plan.mjs` (`PASS`, `54/54` LINE_REF), `[SRC]` `scripts/verify-docs.mjs:12-13,142-147,558`, `src/lib/utils/translations/index.ts:24-34` | Toàn bộ giới hạn governance (`5,341B <= 24,000B`, `0` bảng GFM; `docs/CHANGELOG.md` `~9,600B < 35,000B`), kiểm tra parity song ngữ 1:1, và kiểm tra Visual QA Playwright (`scripts/visual-qa-runner.mjs:159`) đều được xác minh đầy đủ. Không có regression mới ở Revision 2.                                                                                                                                                                                                                                                        |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / CSS)**: `PASS` — `React.isValidElement<{ onClick?: unknown; tabIndex?: number }>(children)` + `React.cloneElement` hợp lệ TS strict (không `any`), Tailwind v4 `.touch-target-44` & `gap-[inherit]` & `motion-reduce:*` đã biên dịch thực tế không lỗi.
- **S2 (Lifecycle / Concurrency / Double-Submit)**: `PASS` — `submittingRef` guard (reset trong `finally`) chặn re-entry cùng tick ở cả `CreateProjectModal` và `AddUserDialog`; khóa đóng modal (`onOpenChange`, `Escape`, `PointerDownOutside`, nút `X`) và khóa input trong lúc submit ở cả 3 modal async (`ConfirmDialogHost`, `CreateProjectModal`, `AddUserDialog`).
- **S3 (Database / Migrations)**: `N/A` — Không chỉnh sửa schema, migration, hay RLS.
- **S4 (State / DOM / Accessibility / Radix Slot)**: `PASS` — `noValidate` giữ nguyên inline `role="alert"` + `aria-invalid` + `aria-describedby` trên Chromium; `opacity-0 select-none` giữ accessible name (`axe-core` `button-name`); `asChild` vô hiệu hóa `child.props.onClick` + `tabIndex={-1}` + `e.preventDefault(); e.stopPropagation();` và bảo vệ spread order `{...props}`.
- **S5 (Security / Layer Boundaries / Auth)**: `PASS` — Không vi phạm AF-01..AF-04, không chạm `*.server.*`, auth, hay secret.
- **S6 (Governance & Size Caps)**: `PASS` — `src/components/AGENTS.md` `5,341B <= 24,000B` (`0` bảng GFM), `docs/CHANGELOG.md` `~9,600B < 35,000B`.

**Kết luận Audit Run 2**: `0` `[BLOCKER]`, `0` `[MAJOR]`, `3` `[MINOR]` (`RISK_DISMISSED`). Toàn bộ phát hiện từ Audit Run 1 đã được sửa đầy đủ và kiểm chứng độc lập. Vì `CRITIC_REQUIRED yes (src/components/AGENTS.md)`, chuyển kế hoạch sang trạng thái chờ **Independent Critic Pass**.

[AWAITING_CRITIC]

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon (critic)]`
- **Mode**: Independent Critic Pass (fresh zero-history verification; `CRITIC_REQUIRED yes (src/components/AGENTS.md)`)

CRITIC_VERDICT: AGREE

- **Independent Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-button-standards-and-ux-upgrade.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `54/54` `LINE_REF` checks `PASS`, `CRITIC_REQUIRED yes (src/components/AGENTS.md)`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `ALL DOCUMENTATION VERIFICATION CHECKS PASSED` (60 files scanned, `0` broken links, `0` legacy paths, `0` shorthand prefixes, `CHANGELOG.md` `8,698` bytes `< 35,000` bytes).
  - Exact UTF-8 byte & char audit (`System.IO.File::ReadAllText` + `UTF8.GetByteCount`): `src/components/AGENTS.md` = `4,673` chars / `4,686` UTF-8 bytes (LF); proposed `- **Button Standards**:` block (LF) = `652` chars / `655` UTF-8 bytes (`0` GFM tables) ➔ projected total `5,325` chars / `5,341` UTF-8 bytes (`<= 16,000` chars & `<= 24,000` bytes); `docs/CHANGELOG.md` = `8,639` chars / `8,698` UTF-8 bytes (`<< 35,000` bytes).
  - In-memory strict TypeScript compilation (`ts.createProgram` against `tsconfig.json`) of Section 6.B `src/components/ui/button.tsx` ➔ `buttonTsErrors: 0`.
  - Live `tailwindcss@4.1.18` `compile()` + `tailwind-merge@3.4.0` `twMerge()` probe ➔ `hasTouchTarget: true`, `hasCoarseAfter: true`, `hasGapInherit: true`, `hasMotionReduce: true`, `twMerge("relative touch-target-44", "absolute") === "touch-target-44 absolute"`.
  - Live `node_modules/*/package.json` version check ➔ all 12 installed versions in Section 4 (`react 19.2.3`, `@radix-ui/react-slot 1.2.4`, `class-variance-authority 0.7.1`, `lucide-react 0.562.0`, `tailwindcss 4.1.18`, `tailwind-merge 3.4.0`, `clsx 2.1.1`, `vitest 4.1.12`, `happy-dom 20.3.4`, `@testing-library/react 16.3.2`, `@playwright/test 1.62.1`, `axe-core 4.11.1`) match 100%.
  - `npx vitest run src/components/ui/confirm-dialog.test.tsx src/app/features/chat/components/ChatModalsSection.test.tsx src/app/features/personas/components/PersonaEditor.test.tsx src/app/admin/components/UserManager.test.tsx src/lib/config/theme-config.test.ts --reporter=dot` ➔ `5/5` files, `75/75` tests `PASS`.
  - `git grep -n "<Button" src/` & `git grep -n "asChild" src/` & collision grep ➔ confirmed `27` `<Button` call sites across `11` files, `0` `<Button asChild>`, `0` `overflow-hidden`/`absolute`/`fixed`/`sticky` in the 6 target files, and `0` collisions for the 4 new translation keys and `.touch-target-44`.
- **Independent Prior Findings Check (Audit Run 1 → Revision 2)**:
  - **Finding #1 (`[MAJOR]`, `AddUserDialog.tsx:115` missing `noValidate`)**: `ĐÃ SỬA` — Verified live `AddUserDialog.tsx:115,125` currently lacks `noValidate` on `<form>` while `<Input type="email">`; Revision 2 adds `noValidate` on `<form>`, binds `aria-invalid`/`aria-describedby` to `<p id={emailErrorId} role="alert">`, and locks both `TC-BTN-07` and Playwright Chromium Visual QA.
  - **Finding #2 (`[MAJOR]`, `CreateProjectModal.tsx:85` & `AddUserDialog.tsx:62` double-submit & close-while-submitting)**: `ĐÃ SỬA` — Verified live `CreateProjectModal.tsx:85-160` and `AddUserDialog.tsx:53-102` lack synchronous `submittingRef` re-entry guards and `CreateProjectModal` leaves `Dialog onOpenChange`/`X`/`<Input>`/`<Textarea>` unlocked during submit; Revision 2 adds `submittingRef` (released in `finally`) to both modals, locks `Dialog onOpenChange`/`onEscapeKeyDown`/`onPointerDownOutside`/header `X`/form controls in `CreateProjectModal` (confirmed `src/components/ui/dialog.tsx:53-63` forwards `{...props}` to `DialogPrimitive.Content`), and locks duplicate `fireEvent.submit(form)` in `TC-BTN-06`/`TC-BTN-07`.
  - **Finding #3 (`[MAJOR]`, `button.tsx:45` `asChild` Radix `Slot` `mergeProps` & `{...props}` spread order)**: `ĐÃ SỬA` — Verified live `node_modules/@radix-ui/react-slot/dist/index.mjs:75-98` invokes `childPropValue` before `slotPropValue` when both exist and lets `childProps.tabIndex` win in `{ ...slotProps, ...overrideProps }`; Revision 2 places `{...props}` before all invariant attributes on both `<Slot>` and `<button>`, clones the single child with `{ onClick: undefined, tabIndex: -1 }` when `isDisabled` (forcing Radix into `else if (slotPropValue)` which calls `e.preventDefault(); e.stopPropagation();`), compiles cleanly with `0` strict TS errors, and is covered by `TC-BTN-03`.
  - **Finding #5 (`[MINOR]`, `src/components/AGENTS.md:25` byte estimate)**: `ĐÃ SỬA` — Synchronized to exact `655` UTF-8 bytes ➔ `5,341` UTF-8 bytes total.

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                  | Bằng chứng                                                                                                                                                                                                                                      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :-- | :--------------- | :-------- | :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/components/ui/button.tsx:44`                            | `[SRC]` `node_modules/@radix-ui/react-slot/dist/index.mjs:75-98`, `[CMD]` in-memory `ts.createProgram` (`0` errors), plan lines `241-305`                                                                                                       | Kiểm tra độc lập từng nhánh `mergeProps(slotProps, childProps)` trong `@radix-ui/react-slot@1.2.4`: khi `isDisabled === true`, `React.cloneElement(children, { onClick: undefined, tabIndex: -1 })` triệt tiêu `childPropValue` của `onClick` nên `Slot` chỉ chạy handler chặn (`e.preventDefault(); e.stopPropagation();`), đồng thời ép `tabIndex={-1}` vượt lên `childProps.tabIndex`. `{...props}` đặt trước mọi thuộc tính bất biến trên cả `<Slot>` và `<button>` ngăn ghi đè ngược `disabled`/`aria-busy`/`aria-disabled`/`data-loading`. Biên dịch TS strict `0` lỗi (không `any`). |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/components/features/projects/CreateProjectModal.tsx:85` | `[SRC]` `CreateProjectModal.tsx:85-160`, `AddUserDialog.tsx:53-102,115,123-135`, `src/components/ui/dialog.tsx:53-63`, `src/lib/store/confirmStore.ts:41-57`                                                                                    | Xác minh trực tiếp trên mã nguồn: `DialogContent` tại `dialog.tsx:62` chuyển tiếp `{...props}` (`onEscapeKeyDown`, `onPointerDownOutside`) thẳng tới `DialogPrimitive.Content`; `submittingRef` ở cả `CreateProjectModal` và `AddUserDialog` được giải phóng trong `finally` nên không deadlock sau lỗi mạng; `noValidate` trên `<form>` của `AddUserDialog` ngăn tooltip HTML5 native chặn inline `role="alert"` + `aria-invalid`/`aria-describedby`; `ConfirmDialogHost` hưởng đồng thời `loading={loading}` và guard `confirmStore.ts:45` (`set({ loading: true })`).                    |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/app/styles/themes/_shared/utilities.css:18`             | `[CMD]` `tailwindcss@4.1.18` `compile()` + `twMerge()`, `git grep -n "<Button" src/`, `vitest run` (`75/75` PASS), `[SRC]` `DestructiveSaveConfirmModal.tsx:65,74`, `ConflictResolutionModal.tsx:236,254,272`, `theme-config.test.ts:575-601`   | `.touch-target-44` và `@media (pointer: coarse)` `::after` trong `@layer components`, `gap-[inherit]`, và `motion-reduce:*` biên dịch sạch; `opacity-0 select-none` giữ accessible name (`axe-core` `button-name`); chỉ bọc `<span>` khi `loading === true` bảo toàn nguyên vẹn `gap-1.5` trên các modal Novelcrafter; không chạm bất kỳ static guard nào trong `theme-config.test.ts`.                                                                                                                                                                                                     |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/components/AGENTS.md:25`                                | `[CMD]` `verify-docs.mjs --strict-shorthand` (`PASS`), đo UTF-8 bytes (`5,341B <= 24,000B`, `0` bảng GFM; `CHANGELOG.md` `8,698B < 35,000B`), `[SRC]` `en.ts:39,908,999`, `vi.ts:39,914,1004`, `AppFrame.tsx:114`, `NovelcrafterTopBar.tsx:318` | Toàn bộ trần governance, parity song ngữ 1:1 (`index.ts:24-34`), đường dẫn Visual QA (`scripts/visual-qa-runner.mjs:159`), và thay đổi Loại C tại `ChatModalsSection.test.tsx:60,77` đều chính xác và không có xung đột khóa. Ghi chú nhỏ không chặn duyệt: `AppFrame.tsx:114` và `NovelcrafterTopBar.tsx:318` vẫn dùng `t("save")` cho modal đổi tên và đã được khai báo rõ trong Out of Scope (`plan:38`) để tách sang đợt riêng.                                                                                                                                                         |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / CSS)**: `PASS` — Đã xác minh độc lập `0` lỗi TS strict cho `button.tsx`, Tailwind v4 `compile()` + `twMerge()` cho `.touch-target-44`/`gap-[inherit]`/`motion-reduce:*`, và `12/12` phiên bản gói cài đặt thực tế khớp bảng Verified Versions.
- **S2 (Lifecycle / Concurrency / Double-Submit)**: `PASS` — `submittingRef` (reset trong `finally`) chặn re-entry cùng tick ở `CreateProjectModal` & `AddUserDialog`; khóa đóng dialog & khóa input khi đang gửi ở cả 3 modal async (`ConfirmDialogHost`, `CreateProjectModal`, `AddUserDialog`).
- **S3 (Database / Migrations)**: `N/A` — Không chỉnh sửa database schema, migration, hay RLS.
- **S4 (State / DOM / Accessibility / Radix Slot)**: `PASS` — `opacity-0 select-none` bảo toàn accessible name (`axe-core` `button-name`); `asChild` khi `isDisabled` vô hiệu hóa `child.props.onClick`, đặt `tabIndex={-1}`, chặn click bằng `e.preventDefault(); e.stopPropagation();`, và giữ bất biến spread order `{...props}`; `noValidate` trên `AddUserDialog` bảo đảm `role="alert"` + `aria-invalid`/`aria-describedby` chạy nhất quán trên Chromium.
- **S5 (Security / Layer Boundaries / Auth)**: `PASS` — Chỉ chạm tầng UI/CSS/translations/governance; không vi phạm AF-01..AF-04, không đụng `*.server.*`, auth, hay secret.
- **S6 (Governance & Size Caps)**: `PASS` — `src/components/AGENTS.md` sau chỉnh sửa `5,325` chars / `5,341` UTF-8 bytes (`<= 16,000` chars / `24,000` bytes, `0` bảng GFM); `docs/CHANGELOG.md` dự kiến `~9,600` bytes (`< 35,000` bytes).

**Kết luận Audit Run 3 (Independent Critic Pass)**: Đồng thuận (`CRITIC_VERDICT: AGREE`) với `0` `[BLOCKER]`, `0` `[MAJOR]`, `4` `[MINOR]` (`RISK_DISMISSED`). Kế hoạch đạt đầy đủ điều kiện phê duyệt Tier 2 High-Risk.

[PLAN_APPROVED]
