# Plan: P1 & P2 Live UX, Button Feedback, Motion & Mobile Polish

- **Status**: Completed
- **Revision**: 1
- **Date**: 2026-12-26
- **Risk Tier**: Tier 1 (Standard Feature/Bugfix — UI components, CSS motion, client interactions; zero server/API/DB/governance changes)

---

## Technical Plan

### 1. Mục Tiêu & Verified Versions

Triển khai tuần tự **Wave 1 (P1)** trước, xác minh live xong mới chuyển sang **Wave 2 (P2)** dựa trên báo cáo live Playwright audit (`25` ảnh chụp màn hình, Desktop `1440×900` Dark/Light, Mobile `375×812` Dark, mid-streaming, overlay/toast, `prefers-reduced-motion: reduce`). Nhóm **P0** (default button `cursor: pointer`, `.toast-exit` `ease-out`, direct `transform` drag toast, reduced-motion `.animate-spin`/`.animate-pulse`/`.typing-dots`, gỡ nested `<main>`, đổi `w-screen` → `w-full`) đã hoàn tất ngày `2026-12-26`.

- **Verified Versions** (`package.json`):
  - `next`: `^16.5.3`
  - `react`: `^19.2.3`
  - `tailwindcss`: `^4.1.18`
  - `framer-motion`: `^12.23.26`
  - `@radix-ui/react-dialog`: `^1.1.15`
  - `vitest`: `^4.1.12`
  - `@playwright/test`: `^1.62.1`
  - `axe-core`: `4.11.1`

### 2. Files Cần Chỉnh Sửa

#### Wave 1 — P1 (Button Feedback, Overlays, Truncation & Mobile Touch Targets)

- `[MODIFY]` `src/components/ui/button.tsx`
- `[MODIFY]` `src/app/features/image-gen/components/DescribeImageView.tsx`
- `[MODIFY]` `src/app/auth/signin/page.tsx`
- `[MODIFY]` `src/app/features/hub/components/FeatureHeroSection.tsx`
- `[MODIFY]` `src/app/features/chat/components/MessageActions.tsx`
- `[MODIFY]` `src/components/ui/dialog.tsx`
- `[MODIFY]` `src/components/ui/sheet.tsx`
- `[MODIFY]` `src/components/ui/ToastContainer.tsx`
- `[MODIFY]` `src/app/features/sidebar/components/SidebarItem.tsx`
- `[MODIFY]` `src/app/features/image-gen/components/TemplateModal.tsx`
- `[MODIFY]` `src/app/features/chat/components/ComposerLeadingControls.tsx`
- `[MODIFY]` `src/app/features/chat/components/ModelSelector.tsx`
- `[MODIFY]` `src/app/features/image-gen/components/ImageSectionHeader.tsx`
- `[MODIFY]` `src/app/features/image-gen/components/StudioComposer.tsx`
- `[MODIFY]` `src/app/features/image-gen/components/AspectRatioPicker.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx`
- `[MODIFY]` `src/components/ui/page-header.tsx`
- `[MODIFY]` `src/app/features/gallery/components/GalleryView.tsx`
- `[MODIFY]` `src/components/ui/switch.tsx`
- `[MODIFY]` `src/components/ui/select.tsx`
- `[MODIFY]` `src/app/features/sidebar/components/AppRail.tsx`
- `[MODIFY]` `src/app/features/chat/components/ComposerSubmitButton.tsx`
- `[MODIFY]` `src/app/features/chat/components/DashboardView.tsx`
- `[MODIFY]` `src/app/features/layout/components/HeaderBar.tsx`

#### Wave 2 — P2 (Motion Craft, GPU Compositing, Reduced-Motion Disclosures & CLS)

- `[MODIFY]` `src/app/features/chat/components/ChatApp.tsx`
- `[MODIFY]` `src/app/features/chat/components/LandingDisclaimer.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx`
- `[MODIFY]` `src/app/features/sidebar/components/SidebarSection.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx`
- `[MODIFY]` `src/app/features/chat/components/BubbleAvatar.tsx`
- `[MODIFY]` `src/app/features/chat/components/ScrollToBottomButton.tsx`
- `[MODIFY]` `src/app/features/chat/components/StreamingActivityBar.tsx`
- `[MODIFY]` `src/app/features/sidebar/components/MobileNavDrawer.tsx`
- `[MODIFY]` `src/app/styles/themes/_shared/utilities.css`
- `[MODIFY]` `src/app/features/chat/components/StreamErrorBanner.tsx`
- `[MODIFY]` `src/app/features/gems/components/GemManager.tsx`
- `[MODIFY]` `src/app/features/gems/components/GemPreview.tsx`
- `[MODIFY]` `src/app/features/personas/components/PersonaManager.tsx`
- `[MODIFY]` `src/app/features/personas/components/PersonaPreview.tsx`
- `[MODIFY]` `src/app/features/sidebar/components/ContextPanelContent.tsx`

#### Tests & Docs

- `[MODIFY]` `src/components/ui/sheet.test.tsx`
- `[MODIFY]` `src/components/ui/button.test.tsx`
- `[MODIFY]` `src/components/ui/page-header.test.tsx`
- `[MODIFY]` `src/app/features/gallery/components/GalleryView.test.tsx`
- `[MODIFY]` `docs/CHANGELOG.md`

### 3. Các Bước Thực Hiện (Implementation Steps)

#### Wave 1 — P1 (Thực hiện và xác minh live trước khi qua Wave 2)

1. **P1.1 Button Feedback & Tactile Press**:
   - `src/components/ui/button.tsx:8-14`: bổ sung `filter` vào `transition-[background-color,color,border-color,transform,filter]` để hiệu ứng `hover:brightness-110 active:brightness-95` chuyển mượt đồng bộ với `active:scale-[0.97]`.
   - `src/app/features/image-gen/components/DescribeImageView.tsx:338-355`: bổ sung `type="button"`, `transform` trong transition list, `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)`, và `motion-reduce:animate-none` cho `Loader2` (hoặc tái sử dụng `<Button loading={analyzing}>`).
   - `src/app/auth/signin/page.tsx:58-72`: bổ sung `active:scale-[0.97] transition-[background-color,transform] duration-150 ease-out motion-reduce:active:scale-100` và `motion-reduce:animate-none` cho `Loader2`.
   - `src/app/features/hub/components/FeatureHeroSection.tsx:118-136`: chuẩn hóa easing `cubic-bezier(0.23,1,0.32,1)` và bảo đảm phản hồi `:active` (`active:scale-[0.97]`) hoạt động rõ ràng khi nhấn nút Next/Prev carousel.
   - `src/app/features/chat/components/MessageActions.tsx:66-67`: chuẩn hóa `transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.92]` và kiểm chứng lại phản hồi nhấn nút Copy trong live probe.
   - `src/app/features/sidebar/components/AppRail.tsx:63-70`: bổ sung `motion-reduce:active:scale-100 motion-reduce:transition-none`.
   - `src/app/features/layout/components/HeaderBar.tsx:53-57`: bổ sung `active:scale-[0.97]` (và `motion-reduce:active:scale-100`) cho desktop trigger và mobile settings button.
   - `src/components/ui/select.tsx:22-30`: bổ sung `active:scale-[0.99] transition-[background-color,border-color,transform] duration-150` và xoay chevron `group-data-[state=open]:rotate-180` (`data-[state=open]:[&>svg]:rotate-180`).

2. **P1.2 Overlay Transitions**:
   - `src/components/ui/sheet.tsx:149-190`: bổ sung exit transition cho bottom `SheetContent` (dùng CSS `data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom` với `data-[state=open]:animate-in` / giữ drag-to-dismiss & `prefers-reduced-motion` fade-only), tránh unmount tức thì `0ms` sau `Escape` (`stillMountedAfter40ms: false`).
   - `src/app/features/sidebar/components/SidebarItem.tsx:115-119`: thêm `data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95` cho `DropdownMenu.Content`.
   - `src/app/features/image-gen/components/TemplateModal.tsx:111-116`: gỡ wrapper `<motion.div>` animation `scale`/`opacity` bên trong để chỉ giữ 1 lớp animation duy nhất trên `DialogContent`.

3. **P1.3 Truncation & Mobile Layout**:
   - `src/app/features/chat/components/ComposerLeadingControls.tsx:136-138` & `src/app/features/chat/components/ModelSelector.tsx:79,99`: ẩn nhãn chữ nút `Tùy chọn` trên màn `< 640px` (`hidden sm:inline`) để chừa chỗ cho Model chip và nới `max-w-[9.5rem]`, chấm dứt cắt chữ `G...` trên mobile `375px`.
   - `src/app/features/image-gen/components/ImageSectionHeader.tsx:33-38`: bổ sung fade cue / `pr-4` cuộn ngang rõ ràng và giảm `px-3` trên mobile nhỏ để tab `Thư viện` không bị cắt thành `Thư v`.
   - `src/app/features/image-gen/components/StudioComposer.tsx:216-218`: dùng `md:flex-wrap` trên desktop để hiển thị đủ 6 mode pills (không cắt `Phân tích khôn`) và giữ cuộn ngang kèm mask fade trên mobile (tránh cắt cứng `Nâng độ phân gi`).
   - `src/app/features/image-gen/components/AspectRatioPicker.tsx:78-82`: đổi `grid-cols-5` thành `grid-cols-[minmax(3.85rem,1.35fr)_repeat(4,minmax(0,1fr))]` khi có option `"auto"` để nhãn `Tự động` không bị cắt thành `Tự đ...`.
   - `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx:188-203`: chuyển bố cục header sidebar nhiều chương thành 2 dòng giống chế độ One-Shot (title + `?` dòng trên, nút `+ Thêm chương` toàn chiều ngang dòng dưới) để không cắt `Danh sá...`.
   - `src/components/ui/page-header.tsx:25-46`: sửa flex layout thành `flex items-start justify-between gap-3` với vùng title `min-w-0 flex-1` và `actions` `shrink-0` để nút xóa dự án trên mobile nằm ngang hàng góc phải thay vì rớt xuống dòng riêng.
   - `src/app/features/gallery/components/GalleryView.tsx:120-130`: thêm mask gradient cuộn ngang ở mép phải hàng filter mode pills trên mobile để người dùng thấy rõ còn tùy chọn bên phải.

4. **P1.4 Mobile Touch Targets (`>= 44×44px`, unclipped & `gap >= 8px`)**:
   - Thêm `.touch-target-44` cho:
     - `src/components/ui/dialog.tsx:66-70` (nút đóng `DialogContent` từ `24×24px` + thêm `active:scale-[0.94]`).
     - `src/components/ui/sheet.tsx:133-140` (nút đóng `SheetContent` từ `32×32px` + thêm `active:scale-[0.94]`).
     - `src/components/ui/ToastContainer.tsx:310-318` (nút đóng toast từ `24×24px` + `active:scale-[0.94]`).
     - `src/components/ui/switch.tsx:14-18` (height `24px` + thêm `motion-reduce:transition-none`).
     - `src/app/features/chat/components/MessageActions.tsx:66-67` (icon buttons `32–36px`).
     - `src/app/features/chat/components/ComposerSubmitButton.tsx:24-26` (nút gửi `34–36px` trên mobile).
     - `src/app/features/chat/components/DashboardView.tsx:249-256` (nút đóng dropdown gợi ý `24×24px`).
     - `src/app/features/layout/components/HeaderBar.tsx:55-56` (nút cài đặt mobile `40×40px`).
     - `src/app/features/gallery/components/GalleryView.tsx:130-138` & `src/app/features/image-gen/components/StudioComposer.tsx:241-252` (tăng padding dọc pills mobile + `.touch-target-44`, đảm bảo `gap-2` `8px`).

5. **Wave 1 Gate & Live Visual QA**:
   - Cập nhật unit tests (`sheet.test.tsx`, `button.test.tsx`, `page-header.test.tsx`).
   - Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand; node scripts/vikini-design-lint.mjs`.
   - Chạy live Playwright verification trên `/` (mobile `G...`), `/images` (desktop + mobile + `TemplateModal`), `/gallery` (mobile), `/novelcrafter` (desktop sidebar + mobile bottom `Sheet` exit), `/projects/[id]` (mobile header), `/describe` (Analyze feedback), `/auth/signin` (Sign-In feedback) và inspect mọi PNG bằng `read_file`.

---

#### Wave 2 — P2 (Chỉ bắt đầu sau khi Wave 1 xanh hoàn toàn)

6. **P2.1 Remove Layout Padding Transitions**:
   - Gỡ `transition-[padding] duration-300` tại:
     - `src/app/features/chat/components/ChatApp.tsx:370`
     - `src/app/features/chat/components/LandingDisclaimer.tsx:17`
     - `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:487`
     - `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx:149`

7. **P2.2 Reduced-Motion Disclosures & GPU-Only Compositing**:
   - `src/app/features/sidebar/components/SidebarSection.tsx:104-110`: dùng `useReducedMotion()` để bỏ animation `height: 0 -> "auto"`, chuyển sang fade `opacity` nhẹ.
   - `src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx:73-79`: dùng `useReducedMotion()` để bỏ animation `height: 0 -> "auto"`, chuyển sang fade `opacity` nhẹ.
   - `src/app/features/chat/components/ScrollToBottomButton.tsx:28-35`: đổi Framer Motion shorthand (`y`, `scale`) sang chuỗi `transform` đầy đủ + `.touch-target-44` + `active:scale-[0.95]`.
   - `src/app/features/chat/components/StreamingActivityBar.tsx:203-210`: đổi shorthand `y` sang `transform: "translateY(...)"`.
   - `src/app/features/sidebar/components/MobileNavDrawer.tsx:113-118`: đọc `useReducedMotion()` (fade-only khi reduced motion) và đổi `x: "-100%"` sang `transform: "translateX(-100%)"`.
   - `src/app/features/chat/components/BubbleAvatar.tsx:66-167`: chuyển `whileHover` sang CSS fine-pointer class (hoặc gate fine-pointer) để tránh hover giả trên cảm ứng và ưu tiên chuỗi `transform`.

8. **P2.3 Duration & Easing Craft**:
   - `src/app/styles/themes/_shared/utilities.css:206-250`: đổi `.press-scale`, `.hover-lift`, `.sidebar-accent-bar` từ built-in `ease` sang `cubic-bezier(0.23, 1, 0.32, 1)`; đổi `.sidebar-accent-bar::before` từ `scaleY(0)` sang `scaleY(0.2)` + `opacity: 0` → `scaleY(1)` + `opacity: 1`.
   - Rút `duration-300` → `duration-200` trên:
     - `src/app/features/chat/components/StreamErrorBanner.tsx:134`
     - `src/app/features/gems/components/GemManager.tsx:370`
     - `src/app/features/gems/components/GemPreview.tsx:27`
     - `src/app/features/personas/components/PersonaManager.tsx:391`
     - `src/app/features/personas/components/PersonaPreview.tsx:48`
     - `src/app/features/sidebar/components/ContextPanelContent.tsx:68` (thêm `motion-reduce:animate-none` cho `Loader2` dòng `72`).

9. **P2.4 Gallery Filter CLS**:
   - `src/app/features/gallery/components/GalleryView.tsx:80-100`: khi `g.loading && g.availableModels.length === 0`, giữ placeholder disabled `<select>` cùng kích thước (hoặc giữ slot ổn định) để nút `Yêu thích` không bị nhảy ngang khi dữ liệu gallery trả về.

10. **Wave 2 Gate, Live Visual QA & Close Plan**:
    - Cập nhật `src/app/features/gallery/components/GalleryView.test.tsx`.
    - Cập nhật `docs/CHANGELOG.md` (`< 35,000` bytes).
    - Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand; node scripts/vikini-design-lint.mjs`.
    - Chạy live Playwright verification + `read_file` PNG screenshots.
    - Cập nhật plan sang `Status: Completed` và chuyển vào `docs/plans/archive/2026-12/`.

### 4. Test Contract

- **TC-P1-01 (Button Feedback)**: `button.tsx` chứa `filter` trong transition list; `DescribeImageView` chứa `transform` + `type="button"` + `focus-visible:ring-2` + `motion-reduce:animate-none`; `SignInPage` có `active:scale-[0.97]` và `motion-reduce:animate-none`; live probe xác nhận `:active` feedback trên nút Copy (`MessageActions`), Next carousel (`FeatureHeroSection`), Analyze (`/describe`), Sign-In (`/auth/signin`).
- **TC-P1-02 (Overlay Transitions)**: Bottom `SheetContent` có exit transition (không biến mất tức thì `0ms` sau `Escape` trong live Playwright); `SidebarItem` dropdown có `data-[state=closed]:animate-out`; `TemplateModal` chỉ chạy animation từ `DialogContent` (không còn inner `<motion.div>` scale).
- **TC-P1-03 (Truncation Fixes)**: Live screenshots xác nhận: mobile `/` hiện tên Model rõ ràng (không `G...`), desktop `/images` hiện đủ 6 mode pills (không cắt `Phân tích khôn`) và `Tự động` (không cắt `Tự đ...`), mobile `/images` không cắt `Thư viện` thành `Thư v`, desktop `/novelcrafter` không cắt `Danh sách chương` thành `Danh sá...`.
- **TC-P1-04 (Mobile PageHeader)**: Live screenshot `/projects/[id]` mobile `375×812` xác nhận nút xóa dự án nằm cùng hàng header góc phải bên cạnh tiêu đề dự án.
- **TC-P1-05 (Touch Targets)**: Nút đóng `DialogContent`, `SheetContent`, `ToastContainer`, `DashboardView`, `Switch`, `MessageActions`, `ComposerSubmitButton`, `HeaderBar` mobile settings đều có `.touch-target-44` unclipped (`gap >= 8px`).
- **TC-P2-01 (Zero Shell Padding Transitions)**: Live Playwright `shellLayoutTransitions` trả về `0` trên `/`, `/?id=...`, `/novelcrafter`, `/novelcrafter/prompts`.
- **TC-P2-02 (Reduced-Motion Disclosures & GPU Motion)**: `SidebarSection` và `ChapterDraftBeatsCard` bỏ `height` animation khi `useReducedMotion()` là `true`; `ScrollToBottomButton`, `StreamingActivityBar`, `MobileNavDrawer` dùng chuỗi `transform` đầy đủ; `BubbleAvatar` không chạy hover giả trên touch.
- **TC-P2-03 (Timing & Easing)**: `.press-scale`, `.hover-lift`, `.sidebar-accent-bar` dùng `cubic-bezier(0.23, 1, 0.32, 1)`; 6 file `duration-300` chuyển sang `duration-200`.
- **TC-P2-04 (Gallery CLS)**: Khi `loading: true` trên `/gallery`, vị trí nút `Yêu thích` không bị dịch ngang sau khi dữ liệu model tải xong (`GalleryView.test.tsx` + live PNG `08`/`09`).

### 5. Verification Plan

- **Static & Unit Gate (PowerShell 5.1)**:
  - `npm run type-check`
  - `npm run lint`
  - `npm run test:run`
  - `node scripts/verify-docs.mjs --strict-shorthand`
  - `node scripts/vikini-design-lint.mjs`
- **Live Playwright Visual QA Gate**:
  - Chạy qua `node scripts/visual-qa-runner.mjs --script <scratch-verify.js>` sau mỗi Wave (Wave 1 rồi Wave 2).
  - Chụp Desktop `1440×900` (Dark + Light) và Mobile `375×812` (Dark), kiểm tra `scrollWidth <= innerWidth`, `axe-core` = `0`, và gọi `read_file` kiểm tra trực tiếp từng PNG.

### 6. Assumptions

- Nhóm P0 (`base.css` cursor pointer, `skeleton.tsx` & `utilities.css` reduced-motion, `FeaturesHubPage.tsx` nested `<main>`, `page.tsx` `w-full`, `animations.css` & `ToastContainer.tsx` toast exit/drag) đã được triển khai và xanh toàn bộ `572/572` test files (`4,054` tests) trước khi tạo kế hoạch này.
- Các quy tắc `.touch-target-44` trong `src/app/styles/themes/_shared/utilities.css` (`::after` `44×44px` trên `pointer: coarse`) hoạt động đúng miễn là phần tử cha không có `overflow-hidden` cắt mất vùng chạm.
- Không có thay đổi API/DB/server nào trong phạm vi kế hoạch; toàn bộ kiểm thử live chạy bằng mocked routes trong `visual-qa-runner.mjs`.

### 7. Out of Scope (What We're NOT Doing)

- Không thay đổi bất kỳ file `*.server.ts`, API route (`src/app/api/**`), migration DB (`supabase/**`), hoặc governance hook (`.agents/**`).
- Không đổi nội dung/dịch thuật UI copy ngoài bố cục/class (nếu cần nhãn ngắn hơn mới tách sang PR translation riêng tuân thủ `02-bilingual-writing.md`).
- Không refactor lớn cấu trúc feature module hoặc chia nhỏ file đang hoạt động ổn định.
- Không sửa Next.js dev indicator (`N` badge) vì chỉ xuất hiện ở `next dev`.
- Không thực hiện lệnh git mutating (`add`, `commit`, `push`, v.v.).

### 8. Skills Loaded

- `vikini-audit` (`c:\Users\wyemh\vikini\.agents\skills\vikini-audit\SKILL.md`)
- `review-animations` (`c:\Users\wyemh\vikini\.agents\skills\review-animations\SKILL.md` + `STANDARDS.md`)
- `emil-design-eng` (`c:\Users\wyemh\vikini\.agents\skills\emil-design-eng\SKILL.md`)
- `src/components/AGENTS.md` (Design tokens, Button/Sheet/Toast/Touch-target & Visual QA rules)

---

## Audit History

- **Revision 1 (2026-12-26)**: Drafted from verified live Playwright audit report (`ux_animation_live_audit.md`, 25 inspected PNGs across Pass 1–3) after completing P0 fixes (`572/572` test files green). Split into sequential Wave 1 (P1) and Wave 2 (P2) for controlled execution and live verification after each wave.
- **Wave 1 (P1) Completed (2026-12-26)**: All 24 UI/primitive edits verified (`572/572` test files / `4054` tests, `type-check`, `lint`, `verify-docs`, `vikini-design-lint`, and live Playwright 7 PNGs).
- **Wave 2 (P2) Completed (2026-12-26)**: Layout padding transitions removed (`shellTransitions: 0` live on 4 routes), GPU `transform` strings & reduced-motion disclosures added, easing/duration standardized, Gallery disabled model filter placeholder added (`TC-P2-04`), and `CHANGELOG.md` updated.

---

[PLAN_APPROVED]
