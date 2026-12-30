# Plan: Animation & Transition Audit Remediation (Waves 1–3)

- **Status**: Completed
- **Revision**: 1
- **Date**: 2026-12-30
- **Risk Tier**: Tier 1 (Standard Feature/Bugfix — UI components, CSS tokens, Framer Motion helpers, and co-located unit tests; zero server/API/DB/auth-proxy/governance changes)

---

## Technical Plan

### 1. Mục Tiêu & Verified Versions

Khắc phục toàn diện các phát hiện từ audit mảng transition/animation của nút bấm và khung UI trong Vikini theo 3 đợt nối tiếp nhau:

- **Đợt 1**: Chuẩn hóa easing tokens (`--ease-out`, `--ease-drawer`, `EASE.ENTER`, `EASE.DRAWER`), sửa lỗi Tailwind CSS v4 `transition-[...,transform]` không chuyển tiếp thuộc tính riêng `scale:` / `translate:`, chuẩn hóa `active:scale` về 2 mức (`0.97` / `0.95`), bổ sung phản hồi nhấn cho các CTA `transition-[filter]`, và thay `motion-reduce:transition-none` bằng transition giữ màu/opacity.
- **Đợt 2**: Khôi phục asymmetric enter/exit cho `Dialog`/`AlertDialog`/`Sheet`, xử lý xung đột swipe-to-dismiss trên Bottom Sheet và drag elasticity trên `MobileNavDrawer`, gắn `instant` cho `KeyboardShortcutsModal`, giữ overlay mounted khi đóng để chạy exit animation (`GalleryDetailDialog`, `ImageCompareModal`, `FileLightbox`), hợp nhất `StudioInspector` mobile sang `Sheet`, `NovelcrafterActionTooltip`/`PromptSourceTooltip` sang `TooltipContent`, chuẩn hóa `DropdownMenu.Content` và chuyển `StreamErrorBanner` sang `@starting-style`.
- **Đợt 3**: Khắc phục `useReducedMotion()` bị `MotionConfig` bỏ lọt trên key `"transform"`, thay shorthands Framer Motion và layout-property transitions (`left/top/width/height`, `max-height`), siết `duration-300`, xóa animation trùng lặp/tần suất cao và dọn dead CSS.

- **Verified Versions** (`package.json`):
  - `next`: `^16.5.3`
  - `react`: `^19.2.3`
  - `tailwindcss`: `^4.1.18`
  - `framer-motion`: `^12.23.26`
  - `@radix-ui/react-dialog`: `^1.1.15`
  - `@radix-ui/react-dropdown-menu`: `^2.1.16`
  - `@radix-ui/react-tooltip`: `^1.2.8`
  - `vitest`: `^4.1.12`
  - `@playwright/test`: `^1.62.1`
  - `axe-core`: `4.11.1`

### 2. Files Cần Chỉnh Sửa

#### Styles & Motion Core

- [MODIFY] `src/app/styles/themes/_shared/base.css`
- [MODIFY] `src/app/styles/themes/_shared/animations.css`
- [MODIFY] `src/app/styles/themes/_shared/utilities.css`
- [MODIFY] `src/lib/utils/motion.ts`

#### Core UI Primitives

- [MODIFY] `src/components/ui/button.tsx`
- [MODIFY] `src/components/ui/switch.tsx`
- [MODIFY] `src/components/ui/select.tsx`
- [MODIFY] `src/components/ui/dialog.tsx`
- [MODIFY] `src/components/ui/alert-dialog.tsx`
- [MODIFY] `src/components/ui/sheet.tsx`
- [MODIFY] `src/components/ui/ToastContainer.tsx`
- [MODIFY] `src/components/ui/library-card.tsx`
- [MODIFY] `src/components/ui/empty-state.tsx`
- [MODIFY] `src/components/ui/error-boundary.tsx`

#### Wave 1/2/3 Feature & App Components

- [MODIFY] `src/app/_components/NotFoundContent.tsx`
- [MODIFY] `src/app/error.tsx`
- [MODIFY] `src/app/auth/signin/page.tsx`
- [MODIFY] `src/app/components/EditImagePromptModal.tsx`
- [MODIFY] `src/app/components/UpgradeModal.tsx`
- [MODIFY] `src/app/admin/components/GemsManager.tsx`
- [MODIFY] `src/app/admin/components/PersonasManager.tsx`
- [MODIFY] `src/app/admin/components/RankConfigManager.tsx`
- [MODIFY] `src/app/admin/components/RankModelsModal.tsx`
- [MODIFY] `src/app/admin/components/UserManager.tsx`
- [MODIFY] `src/app/features/chat/components/BubbleAvatar.tsx`
- [MODIFY] `src/app/features/chat/components/ChatApp.tsx`
- [MODIFY] `src/app/features/chat/components/ChatBubble.tsx`
- [MODIFY] `src/app/features/chat/components/ChatControls.tsx`
- [MODIFY] `src/app/features/chat/components/CompareCandidateCard.tsx`
- [MODIFY] `src/app/features/chat/components/ComposerChip.tsx`
- [MODIFY] `src/app/features/chat/components/ComposerSubmitButton.tsx`
- [MODIFY] `src/app/features/chat/components/ComposerVoiceActions.tsx`
- [MODIFY] `src/app/features/chat/components/DashboardView.tsx`
- [MODIFY] `src/app/features/chat/components/EmptyReasoningNotice.tsx`
- [MODIFY] `src/app/features/chat/components/FileInMessage.tsx`
- [MODIFY] `src/app/features/chat/components/FileLightbox.tsx`
- [MODIFY] `src/app/features/chat/components/FileManagerPanel.tsx`
- [MODIFY] `src/app/features/chat/components/FilePreviewArea.tsx`
- [MODIFY] `src/app/features/chat/components/FilePreviewCard.tsx`
- [MODIFY] `src/app/features/chat/components/ImageGenPreview.tsx`
- [MODIFY] `src/app/features/chat/components/ImageLightbox.tsx`
- [MODIFY] `src/app/features/chat/components/InputForm.tsx`
- [MODIFY] `src/app/features/chat/components/KeyboardShortcutsModal.tsx`
- [MODIFY] `src/app/features/chat/components/LocalSamplingSettings.tsx`
- [MODIFY] `src/app/features/chat/components/MessageActions.tsx`
- [MODIFY] `src/app/features/chat/components/ModelComparisonCards.tsx`
- [MODIFY] `src/app/features/chat/components/ModelComparisonDialog.tsx`
- [MODIFY] `src/app/features/chat/components/ModelPickerList.tsx`
- [MODIFY] `src/app/features/chat/components/ModelSelector.tsx`
- [MODIFY] `src/app/features/chat/components/PendingUploadSendBanner.tsx`
- [MODIFY] `src/app/features/chat/components/ScrollToBottomButton.tsx`
- [MODIFY] `src/app/features/chat/components/SmartCode.tsx`
- [MODIFY] `src/app/features/chat/components/StreamErrorBanner.tsx`
- [MODIFY] `src/app/features/chat/components/VoiceButton.tsx`
- [MODIFY] `src/app/features/gallery/components/GalleryDetailDialog.tsx`
- [MODIFY] `src/app/features/gallery/components/GalleryView.tsx`
- [MODIFY] `src/app/features/gallery/components/ImageCompareModal.tsx`
- [MODIFY] `src/app/features/gems/components/GemManager.tsx`
- [MODIFY] `src/app/features/hub/components/FeatureHeroSection.tsx`
- [MODIFY] `src/app/features/hub/components/FeatureLimitsTab.tsx`
- [MODIFY] `src/app/features/hub/components/FeaturesBottomSections.tsx`
- [MODIFY] `src/app/features/hub/components/FeaturesHubPage.tsx`
- [MODIFY] `src/app/features/hub/components/OpeningHeroStage.tsx`
- [MODIFY] `src/app/features/hub/components/visuals/StudioAndNovelVisuals.tsx`
- [MODIFY] `src/app/features/image-gen/components/DescribeImageView.tsx`
- [MODIFY] `src/app/features/image-gen/components/ImageGenStudio.tsx`
- [MODIFY] `src/app/features/image-gen/components/ImageLightbox.tsx`
- [MODIFY] `src/app/features/image-gen/components/StudioComposer.tsx`
- [MODIFY] `src/app/features/image-gen/components/StudioInspector.tsx`
- [MODIFY] `src/app/features/image-gen/components/SvgStageViewer.tsx`
- [MODIFY] `src/app/features/image-gen/components/UncensoredPromptGuideSheet.tsx`
- [MODIFY] `src/app/features/layout/components/HeaderBar.tsx`
- [MODIFY] `src/app/features/live/components/VikiniLiveControlsBar.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/ChapterFormatMenu.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/ManuscriptTypographyMenu.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterHelpButton.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterHistoryCardItem.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterMobileUtilityBar.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/PromptSourceTooltip.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/WritingGoalSprintPopover.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/prompt-studio/PromptStudioActionEditor.tsx`
- [MODIFY] `src/app/features/novelcrafter/components/prompt-studio/PromptStudioPresetBar.tsx`
- [MODIFY] `src/app/features/personas/components/PersonaManager.tsx`
- [MODIFY] `src/app/features/projects/components/ProjectChatView.tsx`
- [MODIFY] `src/app/features/sidebar/components/AppRail.tsx`
- [MODIFY] `src/app/features/sidebar/components/ContextPanelContent.tsx`
- [MODIFY] `src/app/features/sidebar/components/MobileNavDrawer.tsx`
- [MODIFY] `src/app/features/sidebar/components/ProjectNode.tsx`
- [MODIFY] `src/app/features/sidebar/components/RailMenus.tsx`
- [MODIFY] `src/app/features/sidebar/components/Sidebar.tsx`
- [MODIFY] `src/app/features/sidebar/components/SidebarItem.tsx`
- [MODIFY] `src/app/features/sidebar/components/SidebarSection.tsx`
- [MODIFY] `src/app/projects/[id]/page.tsx`
- [MODIFY] `src/components/features/projects/CreateProjectModal.tsx`
- [MODIFY] `src/components/features/projects/KnowledgePanel.tsx`

#### Unit Tests & Docs

- [MODIFY] `src/lib/utils/motion.test.ts`
- [MODIFY] `src/lib/config/theme-config.test.ts`
- [MODIFY] `src/components/ui/button.test.tsx`
- [MODIFY] `src/components/ui/sheet.test.tsx`
- [MODIFY] `src/app/features/chat/components/MessageActions.test.tsx`
- [MODIFY] `src/app/features/layout/HeaderBar.test.tsx`
- [MODIFY] `src/app/features/sidebar/components/Sidebar.test.tsx`
- [MODIFY] `docs/CHANGELOG.md`

### 3. Các Bước Thực Hiện (Implementation Steps)

1. **Đợt 1 — Design Tokens, Tailwind v4 `scale`/`translate` Fix & Button Standardization**:
   - Thêm `--ease-out` và `--ease-drawer` trong `@theme` ở `src/app/styles/themes/_shared/base.css`, thêm `@utility animate-ease-drawer` trong `src/app/styles/themes/_shared/animations.css`.
   - Đồng bộ `EASE.ENTER = [0.23, 1, 0.32, 1]`, thêm `EASE.DRAWER`, `TRANSITION.DRAWER_OPEN`, `TRANSITION.DRAWER_CLOSE` trong `src/lib/utils/motion.ts`.
   - Cập nhật các UI primitive (`button.tsx`, `switch.tsx`, `select.tsx`, `dialog.tsx`, `sheet.tsx`, `ToastContainer.tsx`, `library-card.tsx`, `empty-state.tsx`, `error-boundary.tsx`).
   - Sửa toàn bộ các vị trí `transition-[...,transform]` sang `scale` (và `translate` ở `Switch` và `DashboardView`), chuẩn hóa `active:scale-[0.97]` / `active:scale-[0.95]`, bổ sung `motion-reduce:active:scale-100`, thêm phản hồi nhấn cho các CTA `transition-[filter]`, và thay `motion-reduce:transition-none` bằng transition giữ màu/opacity.
   - Bổ sung unit test guard trong `src/lib/config/theme-config.test.ts` chặn tái phát `transition-[...transform...]` kèm `scale-*`/`translate-*`.
   - Chạy verify Đợt 1 (`type-check` + `test:run`).

2. **Đợt 2 — Overlays, Modals, Sheets, Drawers, Tooltips, Dropdowns & Interruptibility**:
   - Bỏ `duration-200` cứng ở `dialog.tsx` và `alert-dialog.tsx` để giữ nhịp bất đối xứng `180ms` mở / `150ms` đóng.
   - Dọn bare `transition` và `transition-opacity` thừa trên `sheet.tsx`, chuyển sang `animate-ease-drawer`, và vô hiệu hóa `dragSnapToOrigin` khi swipe-to-dismiss đã kích hoạt.
   - Bật `instant` cho `KeyboardShortcutsModal.tsx`.
   - Giữ mounted khi đóng để chạy exit animation ở `GalleryDetailDialog.tsx`, `ImageCompareModal.tsx`, và `FileLightbox.tsx` (kèm `ChatBubble.tsx`, `InputForm.tsx`).
   - Chuyển mobile drawer ở `StudioInspector.tsx` sang `Sheet`, chuyển `NovelcrafterActionTooltip.tsx` và `PromptSourceTooltip.tsx` sang `TooltipContent` chuẩn, và đồng bộ class enter/exit/origin trên `DropdownMenu.Content` ở `ProjectNode.tsx`, `ProjectChatView.tsx`, `SidebarItem.tsx` (giữ nguyên import `@radix-ui/react-dropdown-menu` để tương thích unit test mock).
   - Tinh chỉnh `MobileNavDrawer.tsx` (`DRAWER_OPEN`/`DRAWER_CLOSE`, `dragConstraints={{ left: -320, right: 0 }}`, `dragElastic={{ left: 0.08, right: 0 }}`), bỏ delay `250ms` double-exit ở `Sidebar.tsx`, dùng full GPU `transform` trong `SidebarItem.tsx`, đổi `AnimatePresence` ở `DashboardView.tsx`, và thêm `.banner-enter` (`@starting-style`) cho `StreamErrorBanner.tsx`.
   - Chạy verify Đợt 2 (`type-check` + `test:run`).

3. **Đợt 3 — Reduced Motion, GPU Performance, Duration Tightening & Dead CSS Cleanup**:
   - Bổ sung `useReducedMotion()` cho 6 component dùng full `transform` string (`ChatBubble.tsx`, `ChatControls.tsx`, `HeaderBar.tsx`, `DashboardView.tsx`, `FileLightbox.tsx`, `DescribeImageView.tsx`).
   - Thay Framer Motion shorthands (`scale`/`x`/`y`) ở `FilePreviewCard.tsx`, `FileManagerPanel.tsx`, `ImageLightbox.tsx` bằng full `transform` string kèm reduced motion.
   - Thay layout-property transition ở `StudioAndNovelVisuals.tsx` bằng GPU fade/zoom và bỏ `transition-[max-height]` chết ở `NovelcrafterHistoryCardItem.tsx`.
   - Siết `duration-300` xuống `200ms`/`150ms`, bỏ animation trùng lặp/tần suất cao ở `InputForm.tsx` và `ChatApp.tsx`, gate hover scale bằng `pointer-fine:` và thêm `motion-reduce:transition-none` cho chevron rotations.
   - Xóa dead CSS ở `utilities.css` và `base.css`, và bổ sung reduced-motion rule cho `.sidebar-accent-bar::before`.

### 4. Test Contract

- **TC-ANIM-01 (`motion.test.ts`)**: `EASE.ENTER` khớp `[0.23, 1, 0.32, 1]`, có `EASE.DRAWER`, `TRANSITION.DRAWER_OPEN`, `TRANSITION.DRAWER_CLOSE` bất đối xứng (`close < open`).
- **TC-ANIM-02 (`button.test.tsx`, `MessageActions.test.tsx`)**: Button/MessageActions dùng `scale` trong `transition-[...]` và giữ color/filter transition khi reduced motion (không giảm số `expect()`).
- **TC-ANIM-03 (`theme-config.test.ts`)**: Quét toàn bộ `src/**/*.tsx` đảm bảo `0` vi phạm `transition-[...transform...]` đi cùng `scale-*` hoặc `translate-*` mà thiếu `scale`/`translate` trong danh sách property (kèm negative probe).
- **TC-ANIM-04 (`sheet.test.tsx`)**: Bottom sheet giữ sạch substring `transition`/`duration-200`, chuyển `dragSnapToOrigin` về `false` khi swipe-dismiss kích hoạt.
- **TC-ANIM-05 (`Sidebar.test.tsx`)**: `MobileNavDrawer` dùng `dragConstraints={{ left: -320, right: 0 }}` và `dragElastic={{ left: 0.08, right: 0 }}`.
- **TC-ANIM-06 (Live Visual QA)**: `/`, `/features`, `/auth/signin` trên Desktop `1440×900` và Mobile `375×812` × Dark/Light có `scrollWidth <= innerWidth`, `0` lỗi `axe-core` critical/serious, `transitionProperty` chứa `scale`, `--ease-out` khớp `cubic-bezier(0.23, 1, 0.32, 1)`, và reduced-motion được tôn trọng.

### 5. Verification Plan

- Sau Đợt 1: `npm run type-check; npm run test:run -- --reporter=dot`
- Sau Đợt 2: `npm run type-check; npm run test:run -- --reporter=dot`
- Sau Đợt 3: `npm run type-check; npm run lint; npm run test:run -- --reporter=dot; node scripts/verify-docs.mjs --strict-shorthand`
- Live Visual QA: `node scripts/visual-qa-runner.mjs --script <scratch>/verify-animation-waves.mjs` và gọi `read_file` kiểm tra toàn bộ PNG.
- Cập nhật `docs/CHANGELOG.md`, đổi plan sang `Status: Completed`, lưu trữ tại `docs/plans/archive/2026-12/`, chạy `node scripts/sync-plans-index.mjs; node scripts/verify-docs.mjs --strict-shorthand`.

### 6. Assumptions

- Tailwind CSS `4.1.18` biên dịch `scale-*` sang `scale:`, `translate-*` sang `translate:`, và `rotate-*` sang `rotate:`.
- Giữ nguyên import `@radix-ui/react-dropdown-menu` ở `SidebarItem.tsx` và `ProjectNode.tsx` để không làm vỡ partial mocks trong unit tests.
- Giữ nguyên `active:scale-[0.95]` trên `SmartCode.tsx` để khớp contract hiện tại của `SmartCode.test.tsx`.
- Các thay đổi chỉ giới hạn ở lớp UI, CSS, motion helper và unit tests tương ứng.

### 7. Out of Scope / What We're NOT Doing

- Không thay đổi API routes, server modules (`*.server.ts`), DB migrations, auth/proxy hoặc `.agents/**`.
- Không thực hiện mutating git commands (`add`, `commit`, `push`, `mv`, ...).
- Không viết lại toàn bộ layout/copy hoặc đổi bảng màu theme Vikini 3.0.
- Không thêm dependency npm mới.

### 8. Skills Loaded

- `.agents/skills/vikini-audit/SKILL.md`
- `.agents/skills/review-animations/SKILL.md` (+ `STANDARDS.md`)
- `.agents/skills/emil-design-eng/SKILL.md` (+ references)
- `src/components/AGENTS.md`
- `src/lib/AGENTS.md`

[PLAN_APPROVED]
