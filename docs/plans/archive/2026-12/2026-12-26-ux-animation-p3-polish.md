# Plan: Wave 3 (P3) Mobile Touch Targets, Novelcrafter Polish, Gallery 0px CLS & GPU Motion

- **Status**: Completed
- **Revision**: 2
- **Date**: 2026-12-26
- **Risk Tier**: Tier 1 (Standard Feature/Bugfix — UI components & Framer Motion props only; zero server/API/DB/governance changes)

---

## Technical Plan

### 1. Mục Tiêu & Verified Versions

Hoàn tất các mục tồn đọng mức **P3** từ báo cáo live UX & animation audit sau khi P0, Wave 1 (P1) và Wave 2 (P2) đã hoàn tất và được lưu trữ tại `docs/plans/archive/2026-12/2026-12-26-ux-animation-p1-p2-polish.md`. Trọng tâm gồm: hoàn thiện vùng chạm `.touch-target-44` trên mobile (`/novelcrafter`, `/gems`, `/projects/[id]`, `/features?tab=limits`, composer `/`, `ModelSelector`, `GalleryDetailDialog`), xóa cắt nhãn `ModelSelector` trên mobile `375px`, cố định độ rộng dropdown model trên `/gallery` để đạt CLS `0px`, chuyển các thuộc tính Framer Motion shorthand `y`/`scale` sang chuỗi `transform` GPU, và đóng 2 khoảng trống kiểm thử live (`MobileNavDrawer` dưới `prefers-reduced-motion: reduce` và `GalleryDetailDialog`).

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

#### UI Components (Wave 3 — P3)

- `[MODIFY]` `src/app/features/chat/components/ModelSelector.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterMobileUtilityBar.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterFormatMenu.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ManuscriptTypographyMenu.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/WritingGoalSprintPopover.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx`
- `[MODIFY]` `src/app/features/chat/components/InputForm.tsx`
- `[MODIFY]` `src/app/features/chat/components/ComposerVoiceActions.tsx`
- `[MODIFY]` `src/app/features/chat/components/VoiceButton.tsx`
- `[MODIFY]` `src/app/features/chat/components/DashboardView.tsx`
- `[MODIFY]` `src/components/ui/library-card.tsx`
- `[MODIFY]` `src/components/ui/page-header.tsx`
- `[MODIFY]` `src/app/projects/[id]/page.tsx`
- `[MODIFY]` `src/components/features/projects/KnowledgePanel.tsx`
- `[MODIFY]` `src/app/features/hub/components/FeaturesHubPage.tsx`
- `[MODIFY]` `src/app/features/gallery/components/GalleryView.tsx`
- `[MODIFY]` `src/app/features/gallery/components/GalleryDetailDialog.tsx`
- `[MODIFY]` `src/app/features/chat/components/ChatBubble.tsx`
- `[MODIFY]` `src/app/features/layout/components/HeaderBar.tsx`
- `[MODIFY]` `src/app/features/chat/components/ChatControls.tsx`
- `[MODIFY]` `src/app/features/chat/components/FileLightbox.tsx`
- `[MODIFY]` `src/app/features/image-gen/components/DescribeImageView.tsx`
- `[MODIFY]` `src/app/features/gems/components/GemManager.tsx`
- `[MODIFY]` `src/app/features/personas/components/PersonaManager.tsx`

#### Tests & Docs

- `[MODIFY]` `src/app/features/chat/components/ModelSelector.test.tsx`
- `[MODIFY]` `src/app/features/gallery/components/GalleryView.test.tsx`
- `[MODIFY]` `docs/CHANGELOG.md`

### 3. Các Bước Thực Hiện (Implementation Steps)

1. **ModelSelector Mobile Truncation & Custom SheetClose Touch Target**:
   - `src/app/features/chat/components/ModelSelector.tsx:95`: thêm `motion-reduce:active:scale-100` cho inline `triggerButton`.
   - `src/app/features/chat/components/ModelSelector.tsx:99`: đổi `max-w-[6.5rem]` → `max-w-[10.5rem]` (khớp nhánh disabled) để nhãn `GPT-OSS 120B` không bị cắt trên mobile `375px`.
   - `src/app/features/chat/components/ModelSelector.tsx:108`: thêm `touch-target-44 motion-reduce:active:scale-100` cho toolbar `triggerButton`.
   - `src/app/features/chat/components/ModelSelector.tsx:183`: thêm `touch-target-44 active:scale-[0.94] motion-reduce:active:scale-100` và `transition-[background-color,color,transform] duration-150` cho `SheetClose`.

2. **Novelcrafter Mobile Utility Bar & Guided Wizard Polish**:
   - `src/app/features/novelcrafter/components/NovelcrafterMobileUtilityBar.tsx:64,75`: nâng `btnCls` thêm `touch-target-44 min-h-9 active:scale-[0.95] motion-reduce:active:scale-100`; nâng container lên `min-h-12 py-1.5 pr-6 gap-2` và thêm fade mask mép phải `[mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]`.
   - `src/app/features/novelcrafter/components/ChapterFormatMenu.tsx:64-66`: thêm `touch-target-44 active:scale-[0.96] motion-reduce:active:scale-100`, đồng bộ `px-2.5 py-1.5` và `transition-[background-color,transform] duration-150`.
   - `src/app/features/novelcrafter/components/ManuscriptTypographyMenu.tsx:66`: nâng `py-1` → `py-1.5`, thêm `touch-target-44 active:scale-[0.96] motion-reduce:active:scale-100` và `transition-[background-color,transform] duration-150`.
   - `src/app/features/novelcrafter/components/WritingGoalSprintPopover.tsx:47-49`: thêm `touch-target-44 active:scale-[0.96] motion-reduce:active:scale-100`, đồng bộ `px-2.5 py-1.5` và `transition-[background-color,transform] duration-150`.
   - `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx:403-427`: đổi thanh bước wizard `<nav>` sang single-row (`flex-nowrap justify-start sm:justify-center gap-1.5 sm:gap-2 overflow-x-auto [scrollbar-width:none]`, `whitespace-nowrap shrink-0` cho bước và `shrink-0` cho `ChevronRight`).
   - `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx:485,497,576`: thêm `touch-target-44` cho nút `-`/`+` số chương (kèm `active:scale-[0.94] motion-reduce:active:scale-100`) và nút `ncWizardStartBlankLink`.

3. **Chat Landing, Composer, Gems, Projects & Features Hub Mobile Touch Targets**:
   - `src/app/features/chat/components/InputForm.tsx:390,398,428,445`: nới `gap-1.5`, thêm `touch-target-44 motion-reduce:active:scale-100` cho nút `+` và nút `X` hủy chế độ ảnh.
   - `src/app/features/chat/components/ComposerVoiceActions.tsx:29,44`: nới `gap-1.5 sm:gap-1`, thêm `touch-target-44 active:scale-[0.94] motion-reduce:active:scale-100` và `transition-[background-color,color,transform] duration-150` cho nút Live Voice.
   - `src/app/features/chat/components/VoiceButton.tsx:177`: thêm `touch-target-44 motion-reduce:active:scale-100` cho nút Mic.
   - `src/app/features/chat/components/DashboardView.tsx:177-178,193-194,205,229-231,306-307,326,333`: thêm `touch-target-44 motion-reduce:active:scale-100` cho category chips và 2 CTA `<Link>` (`py-2`, `active:scale-[0.97]`); đổi toàn bộ shorthand `y` sang chuỗi `transform: "translateY(...)"`.
   - `src/components/ui/library-card.tsx:94,125`: thêm `touch-target-44` + `active:scale` + `motion-reduce:active:scale-100` cho nút menu `⋯` và nút hành động chính trên `/gems` & `/personas`.
   - `src/components/ui/page-header.tsx:34`: thêm `touch-target-44 py-1` cho link `backHref`.
   - `src/app/projects/[id]/page.tsx:218,225,339,377`: thêm `touch-target-44` + `active:scale-[0.94]` + `motion-reduce:active:scale-100` cho nút xóa dự án và xóa hội thoại; thêm `motion-reduce:animate-none` cho 2 `Loader2`.
   - `src/components/features/projects/KnowledgePanel.tsx:268,272,430-432,502-504,525,535`: thêm `touch-target-44` + `active:scale` + `motion-reduce:active:scale-100` cho nút Làm mới và Xóa tài liệu; thêm `motion-reduce:animate-none` cho spinner; đổi `y`/`scale` shorthand sang chuỗi `transform`.
   - `src/app/features/hub/components/FeaturesHubPage.tsx:82,96,108,115,169`: thêm `touch-target-44 min-h-9 active:scale-[0.97]` cho tabs, `gap-1` cho group ngôn ngữ, `touch-target-44 px-3 py-1.5 active:scale-[0.95]` cho nút `VI`/`EN`, và `active:scale-[0.97]` cho nút tab trong floating dock.

4. **Gallery 0px Filter Bar CLS & GalleryDetailDialog Touch Target**:
   - `src/app/features/gallery/components/GalleryView.tsx:85,103,177,346`: thêm `w-44 sm:w-48 truncate` cho `<select>` model để `Yêu thích` dịch `0px` khi tải danh sách model; thêm `active:scale-[0.97] motion-reduce:active:scale-100` cho nút `Yêu thích` và `Compare`; thêm `motion-reduce:animate-none` cho `Loader2`.
   - `src/app/features/gallery/components/GalleryDetailDialog.tsx:115`: thêm `touch-target-44 active:scale-[0.94] motion-reduce:active:scale-100 transition-[background-color,color,transform] duration-150` cho nút đóng mobile.

5. **ChatBubble Polish & Remaining Framer Motion GPU Transform Shorthands**:
   - `src/app/features/chat/components/ChatBubble.tsx:251-255,299-313`: đổi `y: 8` / `y: 0` + `TRANSITION.SPRING` sang chuỗi `transform: "translateY(8px)"` / `"translateY(0px)"` + `TRANSITION.EXIT_FAST`; thêm `active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)` cho nút Hủy/Lưu khi chỉnh sửa tin nhắn.
   - `src/app/features/layout/components/HeaderBar.tsx:61,77`: đổi `animate={{ y: ... }}` sang `animate={{ transform: ... }}`; thêm `motion-reduce:active:scale-100` cho nút menu mobile.
   - `src/app/features/chat/components/ChatControls.tsx:162`: đổi `animate={{ y: ... }}` sang `animate={{ transform: ... }}`.
   - `src/app/features/chat/components/FileLightbox.tsx:172-174,256-258`: đổi `y`/`scale` shorthand sang chuỗi `transform`.
   - `src/app/features/image-gen/components/DescribeImageView.tsx:264-265,313-314,340-341,365-367`: đổi `scale`/`y` shorthand sang chuỗi `transform`.

### 4. Test Contract

- **TC-P3-01 (`ModelSelector.test.tsx`)**: Kiểm tra inline trigger label cho phép `max-w-[10.5rem]` và nút `SheetClose` custom trên mobile có class `touch-target-44`.
- **TC-P3-02 (`GalleryView.test.tsx`)**: Mở rộng `TC-P2-04` kiểm tra `galleryModelFilter` có độ rộng cố định `w-44` để ngăn CLS ngang khi dữ liệu model tải về.
- **TC-P3-03 (Live Visual QA & Coverage Gaps)**:
  - Mobile `/` (`375×812`, Dark & Light): tên model không bị cắt, `ModelSelector` `SheetClose` có `.touch-target-44`.
  - Mobile `/` `prefers-reduced-motion: reduce`: mở `MobileNavDrawer` và chụp `p3-mobile-drawer-reduced.png`.
  - Mobile `/novelcrafter` (`375×812`, Dark & Light): utility bar có fade mask & `touch-target-44`; bước wizard nằm trên 1 dòng.
  - Desktop (`1440×900`) & Mobile (`375×812`) `/gallery`: dịch chuyển nút `Yêu thích` bằng `0px` khi hydrate model slug dài; mở thành công `GalleryDetailDialog` và chụp ảnh xác nhận.
  - Mobile `/gems` & `/features?tab=limits` (`375×812`): `scrollWidth <= innerWidth`, `.touch-target-44` hiện diện, `0` lỗi `axe-core` critical/serious.

### 5. Verification Plan

- **Static & Unit Gate (PowerShell 5.1)**:
  - `npm run type-check` (chạy standalone sau chỉnh sửa `src/` cuối cùng)
  - `npm run lint; node scripts/vikini-design-lint.mjs; npm run test:run -- --reporter=dot`
- **Live Playwright Visual QA Gate**:
  - `node scripts/visual-qa-runner.mjs --script <scratch>/verify-p3.js`
  - Gọi `read_file` kiểm tra toàn bộ PNG sinh ra.
- **Docs & Archive Gate**:
  - Cập nhật `docs/CHANGELOG.md` (`< 35,000` bytes).
  - Đổi plan sang `Status: Completed`, chuyển vào `docs/plans/archive/2026-12/`, chạy `node scripts/sync-plans-index.mjs; node scripts/verify-docs.mjs --strict-shorthand`.

### 6. Assumptions

- P0, Wave 1 (P1) và Wave 2 (P2) đã hoàn tất và xanh `572/572` test files (`4,055` tests) trước khi khởi tạo kế hoạch này.
- Lớp `.touch-target-44` trong `src/app/styles/themes/_shared/utilities.css` mở rộng vùng chạm `44×44px` trên `pointer: coarse` miễn là không bị `overflow-hidden` cắt và giữ khoảng cách `gap-1.5`–`gap-2`.
- Overlay `<nextjs-portal>` chỉ bị ẩn tạm trong script kiểm thử Playwright bằng CSS test-only, không chỉnh mã nguồn ứng dụng.

### 7. Out of Scope (What We're NOT Doing)

- Không thay đổi bất kỳ file `*.server.ts`, API route (`src/app/api/**`), migration DB (`supabase/**`), hoặc governance hook (`.agents/**`).
- Không sửa copy dịch thuật `vi.ts`/`en.ts`.
- Không kiểm thử giao diện quản trị `/admin` bên trong do cần tài khoản admin DB thật.
- Không chạy lệnh git mutating (`add`, `commit`, `push`, v.v.).

### 8. Skills Loaded

- `vikini-audit` (`c:\Users\wyemh\vikini\.agents\skills\vikini-audit\SKILL.md`)
- `review-animations` (`c:\Users\wyemh\vikini\.agents\skills\review-animations\SKILL.md` + `STANDARDS.md`)
- `emil-design-eng` (`c:\Users\wyemh\vikini\.agents\skills\emil-design-eng\SKILL.md`)
- `src/components/AGENTS.md` (Design tokens, Button/Sheet/Toast/Touch-target & Visual QA rules)

---

## Audit History

- **Revision 1 (2026-12-26)**: Drafted from remaining P3 audit gaps after archiving P1–P2 plan (`572/572` test files passing).
- **Revision 2 (2026-12-26)**: Added `GemManager.tsx` and `PersonaManager.tsx` after live Visual QA (`verify-p3.js`) caught mobile `PageHeader` squeezing (`Q...`), plus scoped spacing fixes for `GalleryDetailDialog.tsx` duplicate mobile `X`, `StoryGuidedWizardCard.tsx` right-edge step nav clip, and `ModelSelector.tsx` / `InputForm.tsx` / `ComposerVoiceActions.tsx` mobile `12px` width.

[PLAN_APPROVED]
