# Implementation Plan: Sheet System Upgrade (Responsive Side, Discrete Presets, Swipe-to-Dismiss & Governance)

- **Date**: 2026-12-22
- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (touches `src/components/AGENTS.md`)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Nâng cấp hệ thống `Sheet` của Vikini theo nguyên tắc "SHEETS ARE A SYSTEM (01–05)" trên 3 hạng mục được duyệt:

1. **Nâng cấp primitive `src/components/ui/sheet.tsx` kèm pure gesture helper và co-located tests**:
   - Thêm `side?: "left" | "right" | "bottom" | "responsive"` (`"responsive"` ánh xạ thành `"bottom"` khi `< 768px` và `"right"` khi `>= 768px` theo cơ chế SSR/hydration-safe).
   - Chuẩn hóa chiều rộng desktop right-side drawer có giới hạn (`clamp(320px,36vw,520px)` trên `md+`, bảo đảm tối thiểu `320px`, dải giữa `36vw <= 40vw` và trần `520px` trên màn hình lớn).
   - Thêm discrete bottom-sheet height presets `size?: "auto" | "half" | "full"` (`"auto"` = `max-h-[82dvh]`, `"half"` = `max-h-[55dvh]`, `"full"` = `h-[90dvh]`).
   - Tích hợp swipe-to-dismiss dựa trên momentum + distance (`velocity.y >= 300 px/s || offset.y >= 50%` chiều cao sheet, fallback `120px`) bằng `framer-motion` có sẵn (0 npm dependency mới), drag handle tích hợp (`showDragHandle`, mặc định `true` cho bottom sheet) gắn `useDragControls()` + `dragListener={false}`, upward boundary damping, multi-touch guard, `useReducedMotion()`, và cơ chế đóng thống nhất cho cả controlled lẫn uncontrolled Radix Dialog.
2. **Migrate toàn bộ 8 caller hiện có của `@/components/ui/sheet` và 3 inner sheet panels**:
   - Chuyển các inspector/detail drawer sang `side="responsive"` (`UserDetailModal`, `UnifiedCodexWorkspace`, `NovelcrafterViewPanel`, history pane của `NovelcrafterWriteStage`).
   - Xóa fake drag-handle pill ở `ComposerOptionsSheet.tsx` và tách container cuộn để tránh double drag handle và giữ drag handle cố định ở đỉnh.
   - Chuẩn hóa chiều cao bottom sheet bằng `size="auto" | "half" | "full"` thay cho các arbitrary height rời rạc (`h-[82dvh]`, `h-[85dvh]`).
   - Sửa `isInSheet` flex-sizing ở `ChapterFeedbackGutter`, `NovelcrafterOutlineDetailPanel`, và `NovelcrafterRightPane` để 24px drag handle không gây tràn chiều cao hoặc cắt thanh footer/composer.
3. **Cập nhật governance rule tại `src/components/AGENTS.md`**:
   - Bổ sung quy tắc quyết định `Sheet vs. Dialog`, chiều rộng desktop bounded (`320px–40vw` / trần `520px`), discrete bottom-sheet presets (`auto` / `half` / `full`), và swipe-to-dismiss mặc định.

#### Out of Scope (What We're NOT Doing)

- Không cài thêm thư viện npm mới (`vaul`, `react-spring`, v.v.); dùng trực tiếp `@radix-ui/react-dialog` và `framer-motion` hiện có.
- Không thay đổi `MobileNavDrawer.tsx` (`src/app/features/sidebar/components/MobileNavDrawer.tsx:92-161`) hoặc `drawerGesture.ts` (`src/app/features/sidebar/utils/drawerGesture.ts:1-25`) vì mobile navigation drawer dùng `Dialog.Root` + `AnimatePresence` riêng biệt cho swipe-left.
- Không thay đổi `src/components/ui/dialog.tsx` hay các modal xác nhận (`confirm-dialog.tsx`, `AddUserDialog`, `ModelComparisonDialog`).
- Không thêm multi-detent interactive snapping (chỉ dùng discrete presets `auto` / `half` / `full` cố định theo prop).
- Không thay đổi API route, database schema, hoặc translation dictionary (`close` đã có đủ ở cả `src/lib/utils/translations/vi.ts:1001` và `src/lib/utils/translations/en.ts:996`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md` — TS strict (cấm `any`), cấm `console.log`, yêu cầu co-located tests, cấm mutating git commands.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk, Verification Gate, Visual QA Gate, Test Failure Triage.
- `.agents/rules/02-bilingual-writing.md` — Chuẩn `useLanguage()` + `t("key")`, STE-lite technical writing.
- `src/components/AGENTS.md` — Vikini 3.0 tokens, cấm dead shadcn classes/`style={{}}`/`transition-all`, a11y, Visual QA via Playwright.
- `src/lib/AGENTS.md` — Layer boundaries `AF-01`..`AF-07` (`tests/architecture/fitness.test.ts`).
- `eslint.config.mjs` & `scripts/vikini-design-lint.mjs` — ESLint plugin `vikini-design/*` (`no-raw-tailwind-colors`, `no-legacy-tokens`, `no-sub-12px-text`, `no-dead-shadcn-classes`, `no-uppercase`).
- `src/lib/config/theme-config.test.ts` — Static guards (`TC-11`..`TC-14`) kiểm tra dead hover, `transition-all`, unscoped Zustand store calls.

#### Skills Loaded & Applied

- **`.agents/skills/emil-design-eng/SKILL.md` + `references/gestures-performance-a11y.md` + `references/animation-framework-and-springs.md`**:
  - Áp dụng momentum-based dismissal (quick flick đóng ngay không cần kéo hết nửa chiều cao), 1:1 downward tracking kèm upward boundary damping (`dragConstraints={{ top: 0 }}`, `dragElastic={{ top: 0.08, bottom: 1 }}`), primary-pointer + multi-touch guard, `touch-none` trên drag handle, GPU-composited transform/opacity (tách hoàn toàn CSS `transition` khỏi draggable `<motion.div>`), strong ease-out (`EASE.OUT_STRONG`), và `useReducedMotion()` loại bỏ dịch chuyển vị trí (chỉ giữ fade opacity).
- **`.agents/skills/add-translation/SKILL.md`**:
  - Xác nhận khóa `close` đã tồn tại 1:1 tại `src/lib/utils/translations/en.ts:996` (`"Close"`) và `src/lib/utils/translations/vi.ts:1001` (`"Đóng"`), giữ nguyên `useLanguage()` từ `@/lib/store/languageStore` trong `src/components/ui/sheet.tsx:6` (tuân thủ `AF-01`).

---

### 3. Assumptions & Cross-Task Dependencies

Mọi giả định và phạm vi ảnh hưởng (blast radius) đều được xác minh trực tiếp từ mã nguồn và công cụ:

1. **Ràng buộc lớp kiến trúc `AF-01` (`src/components/ui/**`)\*\*:
   - `[SRC]` `tests/architecture/architectureRules.ts:359-380` và `src/lib/AGENTS.md:7` cấm `src/components/ui/**` import `@/app/**` hoặc `@/lib/features/**`.
   - `[SRC]` `src/app/features/layout/hooks/useIsDesktop.ts:1-21` hiện nằm trong `src/app/` nên `src/components/ui/sheet.tsx` không được import trực tiếp từ đó.
   - **Giải pháp**: Đưa canonical implementation của `useIsDesktop()` sang `src/lib/hooks/useIsDesktop.ts` (`"use client"`, không import `*.server.*`, không tạo cycle `AF-05`) và biến `src/app/features/layout/hooks/useIsDesktop.ts` thành 1-line re-export.
   - **Blast radius của `useIsDesktop`** (`[CMD]` `git grep -n "useIsDesktop" src/`): 3 caller (`src/app/features/chat/components/ChatControls.tsx:15`, `src/app/features/chat/components/ModelSelector.tsx:10`, `src/app/features/layout/components/HeaderBar.tsx:23`), 1 unit test (`src/app/features/layout/hooks/useIsDesktop.test.ts:3`), và 1 mock (`src/app/features/chat/components/ModelSelector.test.tsx:7`). Giữ file re-export tại đường dẫn cũ bảo toàn 100% caller và mock hiện hữu.
2. **Toàn bộ 8 caller của `@/components/ui/sheet`** (`[CMD]` `git grep -n "components/ui/sheet" src/`):
   - `[SRC]` `src/app/admin/components/UserDetailModal.tsx:106-115`: đang dùng `side="right"` với `w-full max-w-md border-l border-(--line)` trên mọi viewport, và `<SheetHeader>` chưa có `pr-12` để chừa chỗ cho nút đóng `X`.
   - `[SRC]` `src/app/features/chat/components/ComposerOptionsSheet.tsx:211-223`: đang dùng `side="bottom" hideCloseButton className="gap-0 overflow-y-auto px-4 pt-2 pb-6"` cùng fake drag-handle `div` ở dòng `217`. Tổng chiều cao nội dung khi bật đầy đủ Gemini + Web Search + Compare + Thinking đạt `~552px` (`~68dvh` ở `812px` và `~82dvh` ở `667px`), vượt quá `55dvh` (`446px`), nên phải dùng `size="auto"` (`max-h-[82dvh]`) thay vì `size="half"`.
   - `[SRC]` `src/app/features/chat/components/ModelSelector.tsx:163-174`: dùng `Sheet` khi `!isDesktop`, truyền `side="bottom" className="h-[82dvh] p-0"` (không `hideCloseButton`, `SheetTitle` ẩn `sr-only`), bên trong có `ModelPickerList` (`src/app/features/chat/components/ModelPickerList.tsx:128-154` dùng `flex min-h-0 flex-col` chưa có `flex-1` và ô search `p-3` không có `pr-12` nên bị nút `X` tuyệt đối đè lên).
   - `[SRC]` `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx:442-455`: mở feedback bottom sheet với `side="bottom" className="p-0 flex flex-col"` khi `feedbackMode === "bottom-sheet"` (`< 1180px`, theo `src/lib/features/novelcrafter/studioLayout.ts:50-78`). Bên trong là `ChapterFeedbackGutter` (`src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:129`), hiện đặt `w-full lg:w-80 xl:w-88 shrink-0 border-t lg:border-t-0 lg:border-l border-(--line)`, gây thu hẹp width thành `320px` tại `1024..1179px`, viền đôi dưới drag handle, và không co theo `max-h-[55dvh]`.
   - `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterMobileAiSheet.tsx:107-116`: dùng `side="bottom" className="h-[85dvh] p-0 flex flex-col bg-(--surface)"`, header có `pt-4`.
   - `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterViewPanel.tsx:77-87,164-191`: dùng `isDesktopDetail` (`>= 1024px`); khi `< 1024px` mở `SheetContent side="right"` chứa `NovelcrafterOutlineDetailPanel` (`src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx:251-254` có `shrink-0 h-full`).
   - `[SRC]` `src/app/features/novelcrafter/components/NovelcrafterWriteStage.tsx:332-352`: dùng `renderDrawer("navigator")` (`side="left"`) và `renderDrawer("history")` (hiện cứng `side="right"` dù `src/lib/features/novelcrafter/studioLayout.ts:54` quy định `rightPaneMode: "bottom-sheet"` ở `< 640px`). Bên trong là `NovelcrafterRightPane` (`src/app/features/novelcrafter/components/NovelcrafterRightPane.tsx:109-112` có `shrink-0 h-full`).
   - `[SRC]` `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:69-78,335-364`: mở `SheetContent side="right" className="w-[min(460px,100vw)] p-0 overflow-y-auto"` khi `embedded || !isDesktopLg` (`< 1024px`).
3. **Không xung đột mock `framer-motion` trong test hiện hữu**:
   - `[CMD]` `git grep -n "framer-motion" src/ tests/`: chỉ có 3 file test mock `framer-motion` (`src/app/features/image-gen/components/DescribeImageView.test.tsx:8`, `src/app/features/layout/HeaderBar.test.tsx:27`, `src/app/features/sidebar/components/Sidebar.test.tsx:54`), và không file nào trong số đó render `Sheet`.
   - Tất cả 6 test suite của caller (`ComposerOptionsSheet.test.tsx`, `ModelSelector.test.tsx`, `NovelcrafterMobileAiSheet.test.tsx`, `NovelcrafterViewPanel.test.tsx`, `UnifiedCodexWorkspace.test.tsx`, `UserManager.test.tsx`) chạy trực tiếp với `framer-motion` + `@radix-ui/react-dialog` thật trong `happy-dom` (`vitest.config.ts:8`).
4. **Cơ chế hoạt ảnh và tương thích Radix `asChild` + Motion drag**:
   - `[SRC]` `src/app/styles/themes/_shared/animations.css:7-51,133-164` định nghĩa `animate-in` / `animate-out` / `slide-in-from-*` bằng CSS `@keyframes` trên `transform: translate3d(...)`.
   - Khi `resolvedSide === "bottom"`, `<DialogPrimitive.Content asChild>` bọc `<motion.div>` dùng Framer Motion `initial` / `animate` / `drag="y"` — tuyệt đối loại bỏ cả CSS `animate-in`/`animate-out`/`slide-in-from-bottom` lẫn `transition ease-out duration-200` khỏi `<motion.div>` để trình duyệt không nội suy CSS 200ms trên `transform` trong lúc kéo hoặc snap-back.
   - `[URL]` Framer Motion `useDragControls` + `dragListener={false}` + `touch-action: none` (`touch-none` trong Tailwind) cho phép chỉ kéo từ handle mà không cản trở scroll bên trong (Motion docs: https://motion.dev/docs/react-use-drag-controls).
   - `[URL]` Radix Dialog `DialogPrimitive.Content asChild` + `DialogPrimitive.Close` bảo toàn focus trap, `Escape`, `onPointerDownOutside`, và tự đóng cả controlled lẫn uncontrolled `Dialog.Root` (Radix Dialog docs: https://www.radix-ui.com/primitives/docs/components/dialog).
   - `[URL]` Tailwind CSS v4 hỗ trợ native CSS functions như `clamp(320px,36vw,520px)` trong arbitrary value `md:w-[clamp(320px,36vw,520px)]` (Tailwind CSS v4 docs: https://tailwindcss.com/docs/adding-custom-styles#using-arbitrary-values).
5. **Giới hạn dung lượng tài liệu governance**:
   - `[CMD]` `src/components/AGENTS.md` hiện dài `3,166` UTF-8 bytes (giới hạn `<= 24,000` bytes, `scripts/verify-docs.mjs:13,136-147`).
   - `[CMD]` `docs/CHANGELOG.md` hiện dài `33,167` UTF-8 bytes (giới hạn `< 35,000` bytes, `scripts/verify-docs.mjs:558`), còn `1,833` bytes nên cần ghi entry ngắn gọn (`<= 500` bytes).

---

### 4. Bảng Verified Versions

| Package / Runtime               | `package.json` Spec    | Installed Version (`node_modules`) | Verified Role & 2026 API Notes                                                                                            | Evidence                                                                                                     |
| :------------------------------ | :--------------------- | :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------- |
| `next`                          | `^16.5.1`              | `16.5.1`                           | App Router client components (`"use client"`), SSR-safe hydration                                                         | `[SRC]` `package.json:68`                                                                                    |
| `react` / `react-dom`           | `^19.2.3`              | `19.2.3`                           | React 19 refs, hooks, `useEffect` media-query sync                                                                        | `[SRC]` `package.json:73-74`                                                                                 |
| `@radix-ui/react-dialog`        | `^1.1.15`              | `1.1.15`                           | `Root`, `Trigger`, `Portal`, `Overlay`, `Content asChild`, `Close`, `Title`, `Description`                                | `[SRC]` `package.json:45`, `[URL]` https://www.radix-ui.com/primitives/docs/components/dialog                |
| `framer-motion`                 | `^12.23.26`            | `12.27.5`                          | `motion.div`, `useDragControls`, `dragListener={false}`, `dragElastic`, `dragSnapToOrigin`, `useReducedMotion`, `PanInfo` | `[SRC]` `package.json:64`, `[URL]` https://motion.dev/docs/react-use-drag-controls                           |
| `tailwindcss`                   | `^4.1.18`              | `4.1.18`                           | CSS-first v4 arbitrary `md:w-[clamp(320px,36vw,520px)]`, `touch-none`, token shorthand `bg-(--surface)`                   | `[SRC]` `package.json:113`, `[URL]` https://tailwindcss.com/docs/adding-custom-styles#using-arbitrary-values |
| `tailwind-merge` / `clsx`       | `^3.4.0` / `^2.1.1`    | `3.4.0` / `2.1.1`                  | `cn()` utility in `src/lib/utils/cn.ts` for conflict-free caller class overrides                                          | `[SRC]` `package.json:61,82`                                                                                 |
| `vitest` / `happy-dom`          | `^4.1.12` / `^20.0.11` | `4.1.12` / `20.0.11`               | Co-located unit & component tests (`vitest.config.ts:8`)                                                                  | `[SRC]` `package.json:106,116`                                                                               |
| `@playwright/test` / `axe-core` | `^1.62.1` / `4.11.1`   | `1.62.1` / `4.11.1`                | Visual QA screenshot inspection + a11y audit (`scripts/visual-qa-runner.mjs`)                                             | `[SRC]` `package.json:89,100`                                                                                |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tạo Mới (`[NEW]`)

- `[NEW]` `src/lib/hooks/useIsDesktop.ts` — Canonical SSR-safe `(min-width: 768px)` breakpoint hook (cho phép `src/components/ui/**` dùng mà không vi phạm `AF-01`).
- `[NEW]` `src/lib/hooks/useIsDesktop.test.ts` — Co-located unit test cho `useIsDesktop` (SSR default `true`, reactive media change, cleanup, fallback khi thiếu `matchMedia`).
- `[NEW]` `src/components/ui/sheetGesture.ts` — Pure helper cho bottom-sheet swipe-to-dismiss (`shouldDismissBottomSheet`, `resolveSheetSide`, constants và types).
- `[NEW]` `src/components/ui/sheetGesture.test.ts` — Co-located unit test với boundary + negative probes cho `sheetGesture.ts`.
- `[NEW]` `src/components/ui/sheet.test.tsx` — Co-located component test cho `SheetContent` (responsive side, discrete `size` presets, bounded desktop width, drag handle, controlled + uncontrolled swipe dismiss, reduced motion, bilingual close label).

#### Chỉnh Sửa (`[MODIFY]`)

- `[MODIFY]` `src/app/features/layout/hooks/useIsDesktop.ts` — Re-export `useIsDesktop` từ `@/lib/hooks/useIsDesktop` để bảo toàn import path và test mock hiện có.
- `[MODIFY]` `src/components/ui/sheet.tsx` — Nâng cấp `SheetContent` hỗ trợ `side="responsive"`, `size="auto" | "half" | "full"`, `showDragHandle`, `disableSwipeDismiss`, desktop bounded width, `cn()`, Framer Motion bottom-sheet drag + damping + multi-touch guard + `useReducedMotion()`, và hidden `DialogPrimitive.Close` ref trigger.
- `[MODIFY]` `src/app/admin/components/UserDetailModal.tsx` — Chuyển sang `side="responsive" size="full"`, bỏ hardcode `w-full max-w-md border-l border-(--line)`, và thêm `className="pr-12"` trên `<SheetHeader>` để không đè nút `X`.
- `[MODIFY]` `src/app/features/chat/components/ComposerOptionsSheet.tsx` — Xóa fake drag handle pill (dòng `217`), chuẩn hóa `size="auto"`, tách sticky header và inner scroll body.
- `[MODIFY]` `src/app/features/chat/components/ComposerOptionsSheet.test.tsx` — Bổ sung test xác nhận chỉ có đúng 1 interactive drag handle từ `SheetContent` (không duplicate).
- `[MODIFY]` `src/app/features/chat/components/ModelSelector.tsx` — Chuẩn hóa mobile `SheetContent` từ `h-[82dvh]` sang `size="full" hideCloseButton`, thêm hàng tiêu đề gọn kèm `SheetClose` phía trên `ModelPickerList` (tránh nút `X` đè ô tìm kiếm), và truyền `className="flex-1"` cho `ModelPickerList`.
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx` — Chuẩn hóa feedback bottom sheet sang `side="bottom" size="half" className="p-0 flex flex-col overflow-hidden"`.
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx` — Khi `isInSheet={true}`, dùng `flex-1` và đưa `lg:w-80 xl:w-88 shrink-0 border-t lg:border-t-0 lg:border-l border-(--line)` vào nhánh `!isInSheet` để vừa khít `size="half"` và tránh viền đôi dưới drag handle.
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterMobileAiSheet.tsx` — Chuẩn hóa từ `h-[85dvh]` sang `size="full"` và chỉnh header top padding (`pt-2`) bên dưới drag handle.
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterViewPanel.tsx` — Chuyển outline detail sheet từ `side="right"` sang `side="responsive" size="full"`.
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx` — Khi `isInSheet={true}`, dùng `flex-1 min-h-0` thay vì `shrink-0 h-full lg:w-[380px]` để tránh tràn 24px dưới drag handle.
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterWriteStage.tsx` — Chuyển history drawer sang `side="responsive" size="full"` (giữ navigator drawer `side="left"`).
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterRightPane.tsx` — Khi `isInSheet={true}`, dùng `flex-1 min-h-0` thay vì `shrink-0 h-full` để không cắt composer ở đáy bottom sheet.
- `[MODIFY]` `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx` — Chuyển sang `side="responsive" size="full" className="p-0 overflow-hidden"` kèm inner scroll wrapper `flex-1 min-h-0 overflow-y-auto`.
- `[MODIFY]` `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx` — Bổ sung test mobile viewport (`< 768px`) xác nhận Codex detail mở dạng bottom sheet có drag handle.
- `[MODIFY]` `src/components/AGENTS.md` — Bổ sung mục `Sheet vs. Dialog` vào `## Component, State & Bilingual Discipline`.
- `[MODIFY]` `docs/CHANGELOG.md` — Ghi entry ngắn gọn mô tả nâng cấp hệ thống `Sheet` (giữ tổng dung lượng `< 35,000` bytes).

---

### 6. Caller-First Design Sketch

#### A. Pure Gesture & Side Resolution Contract (`src/components/ui/sheetGesture.ts`)

```ts
export type SheetSide = "left" | "right" | "bottom" | "responsive";
export type ResolvedSheetSide = "left" | "right" | "bottom";
export type SheetSize = "auto" | "half" | "full";

export interface BottomSheetDragInfo {
  offset: { y: number };
  velocity: { y: number };
}

/** Matches horizontal drawerGesture.ts magnitude (300 px/s) for consistent swipe feel. */
export const SHEET_DISMISS_VELOCITY_THRESHOLD = 300;
/** Dismiss when dragged downward past 50% of rendered sheet height. */
export const SHEET_DISMISS_DISTANCE_RATIO = 0.5;
/** Fallback px threshold when DOM height is unavailable (0 / undefined / non-finite). */
export const SHEET_DISMISS_FALLBACK_OFFSET_PX = 120;

export function resolveSheetSide(side: SheetSide, isDesktop: boolean): ResolvedSheetSide {
  if (side === "responsive") {
    return isDesktop ? "right" : "bottom";
  }
  return side;
}

export function shouldDismissBottomSheet(
  info: BottomSheetDragInfo,
  sheetHeightPx?: number
): boolean {
  const offsetY = info.offset.y;
  const velocityY = info.velocity.y;
  if (!Number.isFinite(offsetY) || !Number.isFinite(velocityY)) return false;
  // Never dismiss on upward drag or resting tap (guards against upward bounce/jitter)
  if (offsetY <= 0) return false;

  const distanceThreshold =
    typeof sheetHeightPx === "number" && Number.isFinite(sheetHeightPx) && sheetHeightPx > 0
      ? sheetHeightPx * SHEET_DISMISS_DISTANCE_RATIO
      : SHEET_DISMISS_FALLBACK_OFFSET_PX;

  return offsetY >= distanceThreshold || velocityY >= SHEET_DISMISS_VELOCITY_THRESHOLD;
}
```

#### B. Canonical `useIsDesktop` Hook (`src/lib/hooks/useIsDesktop.ts`)

```ts
"use client";

import { useEffect, useState } from "react";

export const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

/** True at the md breakpoint and up. Defaults to true until mounted so SSR markup stays stable. */
export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return isDesktop;
}
```

#### C. Upgraded `SheetContent` Public API & Behavior (`src/components/ui/sheet.tsx`)

```ts
export interface SheetContentProps extends React.ComponentPropsWithoutRef<
  typeof DialogPrimitive.Content
> {
  side?: SheetSide; // default: "right" (preserves backwards compatibility)
  size?: SheetSize; // default: "auto" (applies only when resolvedSide === "bottom")
  showDragHandle?: boolean; // default: true when resolvedSide === "bottom", false otherwise
  disableSwipeDismiss?: boolean; // default: false (opt-out for special flows)
  closeLabel?: string;
  hideCloseButton?: boolean;
}
```

- **Class Matrices (Vikini 3.0 tokens only, zero `style={{}}`, zero `transition-all`)**:
  - `BASE_SURFACE_CLASSES` (dùng chung, KHÔNG chứa `transition` hay `animate-in`/`animate-out`):
    - `"fixed z-(--z-drawer) flex flex-col bg-(--surface) text-(--text) shadow-(--shadow-elevated) focus:outline-none"`
  - `STATIC_SIDE_TRANSITION_CLASSES` (chỉ áp dụng cho nhánh `left` / `right` thuần CSS, KHÔNG áp dụng cho nhánh bottom `<motion.div>`):
    - `"transition ease-out duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out"`
  - `SIDE_LAYOUT_CLASSES`:
    - `left`: `"inset-y-0 left-0 h-full w-[86vw] max-w-[320px] border-r border-(--line)"`
    - `right`: `"inset-y-0 right-0 h-full w-[90vw] max-w-[400px] md:w-[clamp(320px,36vw,520px)] md:max-w-none border-l border-(--line)"`
    - `bottom`: `"inset-x-0 bottom-0 w-full rounded-t-2xl border-t border-(--line) pb-[env(safe-area-inset-bottom)]"`
  - `SIDE_MOTION_CLASSES` (chỉ dùng cho `left` / `right` khi `!prefersReducedMotion`; khi `prefersReducedMotion`, dùng `data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0`):
    - `left`: `"data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left"`
    - `right`: `"data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right"`
  - `BOTTOM_SIZE_CLASSES`:
    - `auto`: `"max-h-[82dvh]"`
    - `half`: `"max-h-[55dvh]"`
    - `full`: `"h-[90dvh]"`
- **Close Button Positioning (không chồng drag handle `24px`)**:
  - Khi `!hideCloseButton`, `<DialogPrimitive.Close>` đặt `z-10` cùng tọa độ phụ thuộc drag handle:
    - `resolvedSide === "bottom" && shouldShowDragHandle`: `"top-8 right-3"` (`y = 32..64px`, nằm hoàn toàn dưới vùng drag handle `y = 0..24px` và thẳng hàng với header có `pr-12`).
    - Các nhánh còn lại (`left`, `right`, hoặc `showDragHandle={false}`): `"top-3 right-3"` (`y = 12..44px`).
- **Interactive Drag Handle + Primary-Pointer / Multi-Touch Guard + Controlled/Uncontrolled Close**:
  - `const dragControls = useDragControls();`
  - `const prefersReducedMotion = useReducedMotion();`
  - `const contentElRef = React.useRef<HTMLDivElement | null>(null);`
  - `const dismissCloseRef = React.useRef<HTMLButtonElement | null>(null);`
  - `const isDraggingRef = React.useRef(false);`
  - Unmount cleanup: `React.useEffect(() => () => { isDraggingRef.current = false; }, []);`
  - `handleDragHandlePointerDown(e: React.PointerEvent<HTMLDivElement>)`:
    - Guard đầu vào: `if (!enableSwipeDismiss || !e.isPrimary || e.button > 0 || isDraggingRef.current) return;`
    - **KHÔNG** đặt `isDraggingRef.current = true` tại đây (tránh lock-out vĩnh viễn khi user chạm/tap `< 3px` khiến Framer Motion `PanSession` không kích hoạt `onDragStart`/`onDragEnd`).
    - Gọi trực tiếp `dragControls.start(e)`.
  - `handleDragStart()`: đặt `isDraggingRef.current = true;`.
  - `handleDragEnd(_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo)`:
    - Đặt `isDraggingRef.current = false;`.
    - Đọc `const height = contentElRef.current?.getBoundingClientRect().height;`.
    - Nếu `shouldDismissBottomSheet(info, height)` trả về `true`, gọi `dismissCloseRef.current?.click()`.
  - Render `<DialogPrimitive.Close asChild><button ref={dismissCloseRef} type="button" tabIndex={-1} aria-hidden="true" className="hidden" /></DialogPrimitive.Close>` bên trong bottom-sheet `SheetContent`:
    - `hidden` (`display: none`) + `aria-hidden="true"` + `tabIndex={-1}`: vô hình hoàn toàn với screen reader, keyboard focus, `axe-core`, và Testing Library `getByRole("button")`.
    - `.click()` kích hoạt trực tiếp `onOpenChange(false)` nội bộ của Radix `DialogPrimitive.Root` — hoạt động đồng nhất cho cả controlled (`open`/`onOpenChange`) lẫn uncontrolled (`SheetTrigger` không truyền `open`), đồng thời trả focus về trigger ban đầu.
  - Render drag handle bar khi `resolvedSide === "bottom" && shouldShowDragHandle`:
    ```tsx
    <div
      data-testid="sheet-drag-handle"
      data-sheet-drag-handle=""
      aria-hidden="true"
      onPointerDown={handleDragHandlePointerDown}
      className={cn(
        "flex w-full shrink-0 items-center justify-center py-2.5",
        enableSwipeDismiss && "cursor-grab touch-none active:cursor-grabbing"
      )}
    >
      <span className="h-1 w-10 rounded-full bg-(--line)" />
    </div>
    ```
  - Gắn data attributes chẩn đoán sạch trên content element: `data-sheet-side={resolvedSide}` và `data-sheet-size={resolvedSide === "bottom" ? size : undefined}` để unit test và Playwright QA xác minh chính xác trạng thái resolved side/size mà không phải soi nội bộ CSS.
  - Bottom sheet `<DialogPrimitive.Content ref={ref} asChild {...props}>` bọc `<motion.div ref={contentElRef} ...>` (dùng `BASE_SURFACE_CLASSES` + `SIDE_LAYOUT_CLASSES.bottom` + `BOTTOM_SIZE_CLASSES[size]` + `className`, **KHÔNG** gắn `STATIC_SIDE_TRANSITION_CLASSES` hay CSS `transition`/`animate-in`):
    - `initial={prefersReducedMotion ? { opacity: 0 } : { y: "100%" }}`
    - `animate={prefersReducedMotion ? { opacity: 1 } : { y: 0 }}`
    - `transition={prefersReducedMotion ? TRANSITION.REDUCED_FADE : { duration: DURATION.SNAPPY, ease: EASE.OUT_STRONG }}`
    - `drag={enableSwipeDismiss ? "y" : false}`
    - `dragControls={dragControls}`
    - `dragListener={false}`
    - `dragDirectionLock`
    - `dragConstraints={{ top: 0 }}`
    - `dragElastic={{ top: 0.08, bottom: 1 }}`
    - `dragSnapToOrigin`
    - `onDragStart={handleDragStart}`
    - `onDragEnd={handleDragEnd}`
    - Lưu ý: không dùng `style={{}}` (Framer Motion quản lý transform tự động; `touch-none` dùng Tailwind class).

#### D. Caller Migration Matrix

| Caller File                                                        | Before                                                                                                | After                                                                                                                                                                              | Lý Do & Scroll Behavior                                                                                       |
| :----------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| `UserDetailModal.tsx`                                              | `side="right" className="w-full max-w-md ... border-l ..."` + `<SheetHeader>`                         | `side="responsive" size="full" className="bg-(--surface) text-(--text) overflow-hidden"` + `<SheetHeader className="pr-12">`                                                       | Desktop: bounded right drawer; Mobile: full bottom sheet + inner `overflow-y-auto`; `pr-12` chừa chỗ cho `X`. |
| `ComposerOptionsSheet.tsx`                                         | `side="bottom" hideCloseButton className="... overflow-y-auto"` + fake pill                           | `side="bottom" size="auto" hideCloseButton className="gap-0 p-0 overflow-hidden"` + xóa fake pill                                                                                  | Nội dung ~552px (> 55dvh), dùng `auto` (`max-h-[82dvh]`); sticky header + inner scroll.                       |
| `ModelSelector.tsx`                                                | `side="bottom" className="h-[82dvh] p-0"` + `SheetTitle sr-only`                                      | `side="bottom" size="full" hideCloseButton className="p-0 overflow-hidden"` + header bar (`SheetTitle` + `SheetClose` `X`) + `ModelPickerList className="flex-1"`                  | Searchable full picker (`h-[90dvh]`); nút `X` nằm ở hàng tiêu đề riêng, không đè ô search `ModelPickerList`.  |
| `ChapterEditorWorkspace.tsx` + `ChapterFeedbackGutter.tsx`         | `side="bottom" className="p-0 flex flex-col"` + `lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l` | `side="bottom" size="half" className="p-0 flex flex-col overflow-hidden"` + `isInSheet ? "flex-1" : "lg:w-80 xl:w-88 shrink-0 border-t lg:border-t-0 lg:border-l border-(--line)"` | Giữ manuscript hiển thị phía trên (`max-h-[55dvh]`); sửa lỗi width 320px và viền đôi dưới drag handle.        |
| `NovelcrafterMobileAiSheet.tsx`                                    | `side="bottom" className="h-[85dvh] p-0 ..."` + header `pt-4`                                         | `side="bottom" size="full" className="p-0 flex flex-col bg-(--surface) overflow-hidden"` + header `pt-2`                                                                           | Chuẩn hóa `h-[90dvh]`; `pr-12` thẳng hàng nút `X` tại `top-8 right-3`.                                        |
| `NovelcrafterViewPanel.tsx` + `NovelcrafterOutlineDetailPanel.tsx` | `side="right"` + `shrink-0 h-full lg:w-[380px]`                                                       | `side="responsive" size="full" className="p-0 flex flex-col overflow-hidden"` + `isInSheet ? "flex-1 min-h-0" : ...`                                                               | `< 768px` bottom sheet `90dvh`, `768..1023px` bounded right drawer; footer không bị cắt.                      |
| `NovelcrafterWriteStage.tsx` + `NovelcrafterRightPane.tsx`         | `side={isNav ? "left" : "right"}` + `shrink-0 h-full`                                                 | `side={isNav ? "left" : "responsive"} size={isNav ? undefined : "full"} className="p-0 flex flex-col overflow-hidden"` + `isInSheet ? "flex-1 min-h-0" : ...`                      | History `< 768px` chuyển sang bottom sheet (đồng bộ `studioLayout.ts`); Navigator giữ `left`.                 |
| `UnifiedCodexWorkspace.tsx`                                        | `side="right" className="w-[min(460px,100vw)] p-0 overflow-y-auto"`                                   | `side="responsive" size="full" className="p-0 overflow-hidden"` + inner `flex-1 min-h-0 overflow-y-auto`                                                                           | `< 768px` bottom sheet `90dvh`; `>= 768px` bounded right drawer; drag handle cố định.                         |

#### E. Governance Addition (`src/components/AGENTS.md`)

Thêm 1 bullet ngắn gọn ngay dưới `- **Primitives**:` tại `src/components/AGENTS.md:16`:

```markdown
- **Sheet vs. Dialog**: Use `Sheet` (`side="responsive"` default for inspectors, detail panes, and quick edits where parent context stays visible; desktop right drawer bounded to `320px–40vw` / `520px` max, mobile bottom sheet with discrete `size="auto" | "half" | "full"` presets and swipe-to-dismiss drag handle). Use `Dialog` or imperative `confirm()` for hard-stop flows (destructive confirmations, blocking forms, command palettes).
```

---

### 7. Các Bước Thực Hiện Tuần Tự, Test Contract, Verification Plan & Rủi Ro Tiềm Ẩn

#### Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Promote `useIsDesktop` sang `src/lib/hooks/`**: Tạo `src/lib/hooks/useIsDesktop.ts` và `src/lib/hooks/useIsDesktop.test.ts`; cập nhật `src/app/features/layout/hooks/useIsDesktop.ts` thành 1-line re-export.
- [ ] **Bước 2 — Tạo pure gesture helper**: Tạo `src/components/ui/sheetGesture.ts` (`shouldDismissBottomSheet`, `resolveSheetSide`, threshold constants, exported types) và `src/components/ui/sheetGesture.test.ts`.
- [ ] **Bước 3 — Nâng cấp `src/components/ui/sheet.tsx`**: Cập nhật `SheetContent` với `side="responsive"`, `size="auto" | "half" | "full"`, `showDragHandle`, `disableSwipeDismiss`, desktop bounded width, `cn()`, tách `STATIC_SIDE_TRANSITION_CLASSES` khỏi bottom `<motion.div>`, dịch nút đóng `X` sang `top-8 right-3 z-10` khi có drag handle, cấu hình Framer Motion (`useDragControls`, `dragListener={false}`, `dragConstraints={{ top: 0 }}`, `dragElastic={{ top: 0.08, bottom: 1 }}`, primary-pointer guard + `onDragStart`/`onDragEnd` sync, `useReducedMotion()`), và hidden `DialogPrimitive.Close` trigger cho controlled + uncontrolled close.
- [ ] **Bước 4 — Viết co-located tests cho `Sheet`**: Tạo `src/components/ui/sheet.test.tsx` phủ đầy đủ các nhánh responsive, size presets, drag handle, close button clearance, không gắn CSS `transition` lên bottom `<motion.div>`, swipe dismiss (controlled & uncontrolled), tap-without-drag negative probe, reduced motion, và bilingual close label.
- [ ] **Bước 5 — Migrate Chat & Admin callers**: Cập nhật `UserDetailModal.tsx` (thêm `pr-12` trên `SheetHeader`), `ComposerOptionsSheet.tsx` (+ `ComposerOptionsSheet.test.tsx`), và `ModelSelector.tsx` (`size="full" hideCloseButton` + compact header row với `SheetClose` + `ModelPickerList className="flex-1"`).
- [ ] **Bước 6 — Migrate Novelcrafter callers & inner sheet panels**: Cập nhật `ChapterEditorWorkspace.tsx`, `ChapterFeedbackGutter.tsx`, `NovelcrafterMobileAiSheet.tsx`, `NovelcrafterViewPanel.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterWriteStage.tsx`, `NovelcrafterRightPane.tsx`, và `UnifiedCodexWorkspace.tsx` (+ `UnifiedCodexWorkspace.test.tsx`).
- [ ] **Bước 7 — Cập nhật Governance & Changelog**: Bổ sung mục `Sheet vs. Dialog` vào `src/components/AGENTS.md` và thêm entry ngắn gọn vào `docs/CHANGELOG.md` (`< 35,000` bytes).
- [ ] **Bước 8 — Chạy full verification & Visual QA**: Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`, sau đó chạy Playwright Visual QA via `node scripts/visual-qa-runner.mjs --script <path>` chụp Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light và inspect từng PNG qua `read_file`.

#### Test Contract

| Test Suite                               | Inputs / Scenario                                                                                                                                                          | Expected Output / Assertion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Boundary & Failure Modes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/hooks/useIsDesktop.test.ts`     | `matchMedia("(min-width: 768px)")` = `false` -> `true`; `matchMedia = undefined`                                                                                           | Updates reactively on `change`, cleans up listener on unmount; defaults to `true` when `matchMedia` missing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | SSR / `window.matchMedia` undefined never throws                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/components/ui/sheetGesture.test.ts` | `resolveSheetSide(side, isDesktop)` across all 4 sides × 2 viewports; `shouldDismissBottomSheet(info, height)`                                                             | `"responsive"` -> `"right"` (desktop) / `"bottom"` (mobile); dismisses when `offset.y >= height * 0.5` OR (`offset.y > 0 && velocity.y >= 300`); falls back to `120px` when `height` missing/0/NaN                                                                                                                                                                                                                                                                                                                                                                                                                         | **Negative Probes**: `offset.y <= 0` with `velocity.y = 900` returns `false`; `offset.y = 119, velocity.y = 299` (no height) returns `false`; `NaN`/`Infinity` returns `false`; `offset.y = 200, height = 400` returns `true` (exact 50%); `offset.y = 199, height = 400` returns `false`                                                                                                                                                                                                                        |
| `src/components/ui/sheet.test.tsx`       | Render `<Sheet>` controlled & uncontrolled with `side="responsive"`, `size="auto" \| "half" \| "full"`, `showDragHandle`, `disableSwipeDismiss`, mocked `useReducedMotion` | `data-sheet-side="right"` + `md:w-[clamp(320px,36vw,520px)]` on desktop; `data-sheet-side="bottom"` + drag handle + `max-h-[55dvh]` / `h-[90dvh]` / `max-h-[82dvh]` on mobile; close button uses `top-8 right-3` when bottom drag handle visible and `top-3 right-3` otherwise; bottom `<motion.div>` omits CSS `transition`/`duration-200`/`animate-in`; `showDragHandle={false}` hides handle; triggering `onDragEnd` past threshold closes BOTH controlled (`onOpenChange(false)`) AND uncontrolled (`SheetTrigger` -> dialog unmounts); below threshold keeps dialog open; bilingual `aria-label` from `useLanguage()` | **Negative Probes**: tap drag handle without dragging (`pointerDown` + `pointerUp`, no `onDragStart`/`onDragEnd`) and non-primary pointer (`isPrimary: false` / `button: 2`) do NOT lock out subsequent `dragControls.start` + swipe-to-dismiss; upward drag `offset.y = -150, velocity.y = 500` does NOT close; `disableSwipeDismiss` disables drag (`drag={false}`); reduced motion removes slide offset (`initial={{ opacity: 0 }}`); hidden programmatic close button is excluded from `getByRole("button")` |
| `ComposerOptionsSheet.test.tsx`          | Render open `ComposerOptionsSheet`                                                                                                                                         | Renders `role="dialog"`, renders exactly 1 `[data-testid="sheet-drag-handle"]`, retains all switches/radiogroup/Done close                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Ensures zero double drag handle after removing fake pill                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `UnifiedCodexWorkspace.test.tsx`         | Stub `matchMedia` (`< 768px`), click `codex-card-cx-1`                                                                                                                     | Opens `[role="dialog"]` with `data-sheet-side="bottom"` and `[data-testid="sheet-drag-handle"]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Ensures Codex detail switches to bottom sheet on mobile                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

1. **Co-located Unit & Component Tests (Wiring Probes)**:
   - `npx vitest run src/lib/hooks/useIsDesktop.test.ts src/app/features/layout/hooks/useIsDesktop.test.ts src/components/ui/sheetGesture.test.ts src/components/ui/sheet.test.tsx src/app/features/chat/components/ComposerOptionsSheet.test.tsx src/app/features/chat/components/ModelSelector.test.tsx src/app/features/novelcrafter/components/NovelcrafterMobileAiSheet.test.tsx src/app/features/novelcrafter/components/NovelcrafterViewPanel.test.tsx src/app/features/novelcrafter/components/UnifiedCodexWorkspace.test.tsx src/app/admin/components/UserManager.test.tsx --reporter=dot`
2. **Architecture & Static Design Guards (Negative Probes)**:
   - `npx vitest run tests/architecture/fitness.test.ts src/lib/config/theme-config.test.ts --reporter=dot` — Xác minh 0 vi phạm `AF-01..AF-07`, 0 legacy tokens, 0 dead hovers, 0 `transition-all`, 0 unscoped Zustand store calls.
3. **Full Verification Gate (PowerShell 5.1)**:
   - `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
   - Kiểm tra riêng `src/components/AGENTS.md` `<= 24,000` UTF-8 bytes và `docs/CHANGELOG.md` `< 35,000` UTF-8 bytes.
4. **Visual QA Gate (Playwright Screenshot Inspection)**:
   - Chạy script tạm ngoài git qua `node scripts/visual-qa-runner.mjs --script <path>` (tuân thủ `stdio: "ignore"`, watchdog, explicit exit).
   - Chụp PNG ở **Desktop (`1440×900`)** và **Mobile (`375×812`)** × **Dark** & **Light** cho các Sheet surface trọng yếu (Composer Options bottom sheet, Model Selector bottom sheet, Codex / User Detail responsive sheet).
   - Xác minh `document.documentElement.scrollWidth <= window.innerWidth`, chạy `axe-core` (0 serious/critical violations), và gọi `read_file` trên từng ảnh PNG để kiểm tra drag handle, căn lề nút đóng `X`, không cắt nội dung và tương phản màu.

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Adversarial Timeline / Failure Mode                                                                                                                                                                                                                        | Root Cause Potential                                                                                                      | Technical Control                                                                                                                                                                                                                                                                                                                     |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Inner scroll vs. vertical drag conflict**: Người dùng cuộn danh sách dài trong `ModelPickerList`, `ComposerOptionsSheet`, hoặc `NovelcrafterRightPane` thì toàn bộ sheet bị kéo xuống đóng mất.                                                       | Framer Motion `drag="y"` lắng nghe pointer toàn phần tử nếu không tắt `dragListener`.                                     | Bắt buộc `dragListener={false}` + `dragControls={useDragControls()}` chỉ gắn vào thanh handle (`touch-none`), và tách scroll container nội bộ (`flex-1 min-h-0 overflow-y-auto`) tách rời khỏi drag handle `shrink-0`.                                                                                                                |
| **2. Tràn 24px cắt footer/composer trên mobile bottom sheet**: Các panel con (`NovelcrafterRightPane`, `NovelcrafterOutlineDetailPanel`) có sẵn `shrink-0 h-full` nên cộng thêm 24px drag handle làm vượt quá `h-[90dvh]`.                                 | Flex child đặt `h-full` + `shrink-0` bên cạnh anh em `shrink-0` trong flex-col container.                                 | Cập nhật nhánh `isInSheet` của `NovelcrafterRightPane`, `NovelcrafterOutlineDetailPanel`, và `ChapterFeedbackGutter` sang `flex-1 min-h-0` (bỏ `h-full` / `shrink-0` / `lg:w-*` khi nằm trong Sheet).                                                                                                                                 |
| **3. Chiều rộng desktop `768px` bị co dưới `320px`**: Dùng `md:max-w-[40vw]` làm tại `768px` (`40vw = 307px < 320px`) ghi đè `min-w-[320px]`.                                                                                                              | `max-width` thắng `width` trong CSS box model.                                                                            | Dùng `w-[90vw] max-w-[400px] md:w-[clamp(320px,36vw,520px)] md:max-w-none`: tại `768px` đạt đúng `320px`, từ `800px..1440px` đạt `36vw <= 40vw`, từ `1445px+` chặn trần `520px`.                                                                                                                                                      |
| **4. Swipe-to-dismiss không đóng được uncontrolled `<Sheet>`**: Nếu dựa vào prop `onOpenChange` ngoài `SheetContent` thì uncontrolled `<Sheet><SheetTrigger /><SheetContent /></Sheet>` không thể tự đóng.                                                 | `SheetContent` không nhận trực tiếp `onOpenChange` từ `DialogPrimitive.Root`.                                             | Đặt 1 `<DialogPrimitive.Close asChild><button ref={dismissCloseRef} type="button" tabIndex={-1} aria-hidden="true" className="hidden" /></DialogPrimitive.Close>` bên trong `SheetContent` và kích hoạt `.click()` khi `shouldDismissBottomSheet` trả `true`.                                                                         |
| **5. Hydration mismatch trên mobile SSR với `side="responsive"`**: Server không có `window.matchMedia`, render desktop rồi client lập tức đổi sang bottom.                                                                                                 | `Sheet` khi đóng (`open={false}`) không mount portal DOM trên SSR; khi mở ở client `useIsDesktop` đã sync từ `useEffect`. | `useIsDesktop` giữ initial state `true` ổn định giữa SSR và first render (giống `src/app/features/layout/hooks/useIsDesktop.ts:9`), cập nhật ngay trong `useEffect`, tránh hoàn toàn React hydration mismatch.                                                                                                                        |
| **6. Vi phạm `AF-01` (`src/components/ui/**`import`@/app/**`)**: Import nhầm `useIsDesktop` từ `src/app/features/layout/hooks/` hoặc `useLanguage` từ `src/app/features/chat/hooks/`.                                                                      | `tests/architecture/fitness.test.ts` fail trên CI.                                                                        | Import `useIsDesktop` từ `@/lib/hooks/useIsDesktop` và giữ `useLanguage` từ `@/lib/store/languageStore`; chạy `tests/architecture/fitness.test.ts` trong Verification Plan.                                                                                                                                                           |
| **7. `docs/CHANGELOG.md` vượt trần `35,000` bytes**: Hiện file đã đạt `33,167` bytes (`1,833` bytes còn lại).                                                                                                                                              | Ghi release notes quá dài gây fail `scripts/verify-docs.mjs`.                                                             | Giữ entry mới dưới `500` bytes và kiểm tra bằng `node scripts/verify-docs.mjs --strict-shorthand`.                                                                                                                                                                                                                                    |
| **8. Tap handle `< 3px` khóa vĩnh viễn swipe hoặc CSS `transition` giật drag**: Set `isDraggingRef = true` ở `onPointerDown` không bao giờ reset nếu `PanSession` không fire `onDragEnd`; CSS `transition duration-200` nội suy `transform` mỗi frame kéo. | Lệch vòng đời `PanSession` và xung đột CSS transition với Framer Motion.                                                  | Guard `!e.isPrimary \|\| e.button > 0 \|\| isDraggingRef.current` trong `onPointerDown`, chỉ sync `isDraggingRef` ở `onDragStart`/`onDragEnd` (+ unmount reset); tách hoàn toàn CSS `transition` khỏi bottom `<motion.div>`; dùng `dragConstraints={{ top: 0 }}` + `dragElastic={{ top: 0.08, bottom: 1 }}` để kéo xuống bám tay 1:1. |

---

## Audit History

### Audit Run 1

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Check (`[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-sheet-system-upgrade.md`)**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `SECTIONS 7/7` | `CRITIC_REQUIRED: yes (src/components/AGENTS.md)`.
- **Baseline Guards (`[CMD]`)**: `node scripts/verify-docs.mjs --strict-shorthand` PASS (`docs/CHANGELOG.md` = `33,167` bytes / `< 35,000` bytes; `src/components/AGENTS.md` = `3,166` bytes / `<= 24,000` bytes); `npx vitest run tests/architecture/fitness.test.ts src/lib/config/theme-config.test.ts --reporter=dot` PASS (`2` files, `72` tests).
- **Prior Findings Check**: N/A (lượt kiểm định đầu tiên — Revision 1).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                              | Bằng chứng                                                                                                                                                                                   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :-- | :--------------- | :-------- | :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ------------ | --- | ------------ | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `docs/plans/active/2026-12-22-sheet-system-upgrade.md:245-265`           | `[SRC]` `node_modules/framer-motion/dist/es/gestures/pan/PanSession.mjs:48-85`, `node_modules/framer-motion/dist/es/gestures/drag/VisualElementDragControls.mjs:146-160`                     | **Permanent swipe-to-dismiss lock-out (`isDraggingRef`)**: Plan đặt `isDraggingRef.current = true` ngay trong `handleDragHandlePointerDown`, nhưng chỉ reset trong `handleDragEnd` và `onPointerCancel`. Trong Framer Motion `12.27.5`, `PanSession` không gọi `onStart`/`onDragEnd` nếu chuyển động `< 3px` (chạm/tap vào handle rồi thả `pointerup`) hoặc nếu là non-primary pointer (`!isPrimaryPointer(event)`). Kết quả: chỉ 1 cú chạm nhẹ hoặc click chuột phải lên drag handle sẽ khóa vĩnh viễn `isDraggingRef.current === true`, vô hiệu hóa hoàn toàn swipe-to-dismiss cho tới khi sheet unmount. **Cần sửa**: Không set `isDraggingRef.current = true` trong `onPointerDown`; guard `if (!enableSwipeDismiss                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |     | !e.isPrimary |     | e.button > 0 |     | isDraggingRef.current) return;`trong`onPointerDown`, chỉ sync `isDraggingRef`qua cặp`onDragStart` (`true`) / `onDragEnd` (`false`) (kèm reset an toàn khi unmount) và thêm negative test probe trong `sheet.test.tsx`. |
| 2   | `DEFECT`         | `[MAJOR]` | `src/components/ui/sheet.tsx:60-67`                                      | `[SRC]` `src/app/features/chat/components/ModelSelector.tsx:170-173`, `src/app/features/chat/components/ModelPickerList.tsx:129-154`, `src/app/admin/components/UserDetailModal.tsx:110-115` | **Nút đóng `X` (`absolute top-3 right-3`) chồng lên drag handle 24px và đè lên ô tìm kiếm `ModelPickerList` / header của caller**: Thanh drag handle mới chiếm `y = 0..24px` (`py-2.5` + `h-1`), đẩy toàn bộ header xuống `y >= 24px`, trong khi plan giữ nguyên nút `X` `32×32px` ở `top-3 right-3` (`y = 12..44px`). Hậu quả: (a) nút `X` nằm vắt ngang ranh giới drag handle và viền trên header ở `UserDetailModal`, `ChapterFeedbackGutter`, `NovelcrafterOutlineDetailPanel`, `NovelcrafterRightPane`, `CodexEntryDetailPanel`, `NovelcrafterMobileAiSheet` dù 5 panel đã chừa `pr-12` ở hàng header phía dưới; (b) trong `ModelSelector.tsx:170-173`, `hideCloseButton` đang là `false` và `SheetTitle` là `sr-only`, nên nút `X` đè trực tiếp lên góc phải ô `<input>` tìm kiếm của `ModelPickerList` (`p-3`, không có `pr-12`). **Cần sửa**: (1) Trong `sheet.tsx`, dịch vị trí nút `X` xuống dưới drag handle (ví dụ `top-7 right-3` / `top-8 right-3` kèm `z-10`) khi `resolvedSide === "bottom" && shouldShowDragHandle`, đồng thời bảo đảm `UserDetailModal` (`SheetHeader`) có `pr-12`; (2) Trong `ModelSelector.tsx`, tách rõ hàng header gọn phía trên `{list}` (hoặc dùng `hideCloseButton` kèm hàng tiêu đề + `SheetClose`) để nút `X` không đè lên ô tìm kiếm. |
| 3   | `DEFECT`         | `[MAJOR]` | `src/components/ui/sheet.tsx:56`                                         | `[SRC]` `src/components/ui/sheet.tsx:56`, `docs/plans/active/2026-12-22-sheet-system-upgrade.md:84,228-235,275-287`                                                                          | **CSS `transition ease-out duration-200` xung đột với Framer Motion `drag="y"`**: `SheetContent` hiện có `transition ease-out duration-200` trong base class (`sheet.tsx:56`). Trong Tailwind CSS v4, `transition` áp dụng `transition-duration: 200ms` lên cả `transform`, `translate`, `opacity`. Plan chỉ loại `animate-in`/`animate-out`/`slide-in-from-bottom` khỏi `<motion.div>` nhưng không tách/loại bỏ `transition ease-out duration-200`, khiến trình duyệt nội suy CSS 200ms trên từng khung hình kéo tay (`transform: translateY(...)`) và phá vỡ vật lý `dragSnapToOrigin`. **Cần sửa**: Chỉ định rõ trong Mục 6C rằng nhánh bottom `<motion.div>` KHÔNG gắn `transition ease-out duration-200` (chỉ giữ trên nhánh `left`/`right` thuần CSS).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 4   | `DEFECT`         | `[MAJOR]` | `docs/plans/active/2026-12-22-sheet-system-upgrade.md:283-285`           | `[SRC]` `node_modules/framer-motion/dist/es/gestures/drag/utils/constraints.mjs:9-23`, `docs/plans/active/2026-12-22-sheet-system-upgrade.md:184`                                            | **`dragConstraints={{ top: 0, bottom: 0 }}` + `dragElastic={{ top: 0.08, bottom: 0.55 }}` bóp dịch chuyển kéo xuống còn 55% và lệch ngưỡng 50%**: Theo `constraints.mjs:16-20`, khi `bottom: 0` và `elastic.max = 0.55`, mọi thao tác kéo xuống (`point > 0`) bị nhân `0.55` (`mixNumber(0, point, 0.55)`). Sheet chỉ trượt theo tay 55% (cảm giác nặng/trễ), và khi ngón tay kéo đủ 50% chiều cao (`PanInfo.offset.y >= 0.5 * height`) thì sheet mới dịch chuyển thị giác `27.5%` đã bất ngờ biến mất. **Cần sửa**: Dùng `dragConstraints={{ top: 0 }}` với `dragElastic={{ top: 0.08, bottom: 1 }}` (hoặc `dragConstraints={{ top: 0, bottom: 0 }}` + `dragElastic={{ top: 0.08, bottom: 1 }}`) để kéo xuống bám ngón tay 1:1, kéo lên vẫn bị damping `0.08`, và `dragSnapToOrigin` vẫn bật đàn hồi về `y = 0` khi chưa đạt ngưỡng dismiss.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 5   | `DEFECT`         | `[MINOR]` | `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:129` | `[SRC]` `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:129`, `docs/plans/active/2026-12-22-sheet-system-upgrade.md:128,296`                                             | Khi `isInSheet={true}`, `ChapterFeedbackGutter` còn `border-t lg:border-t-0 lg:border-l` trên `<aside>`; nên gộp vào nhánh `!isInSheet` (tương tự `NovelcrafterOutlineDetailPanel.tsx:253` và `NovelcrafterRightPane.tsx:111`) để tránh kẻ viền đôi ngay dưới drag handle hoặc viền trái ở `1024..1179px`. Ngoài ra, `docs/CHANGELOG.md` hiện thực tế là `33,167` bytes (không phải `33,159`, vẫn còn `1,833` bytes dưới trần `35,000`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 6   | `RISK_DISMISSED` | —         | `tests/architecture/architectureRules.ts:359-380`                        | `[SRC]` `tests/architecture/architectureRules.ts:359-380`, `src/app/features/chat/components/ModelSelector.test.tsx:7-9`, `[CMD]` `npx vitest run tests/architecture/fitness.test.ts`        | Đưa `useIsDesktop` sang `src/lib/hooks/useIsDesktop.ts` và giữ re-export tại `src/app/features/layout/hooks/useIsDesktop.ts` thỏa mãn hoàn toàn `AF-01..AF-07`, không tạo cycle `src/lib/**`, và không làm hỏng mock của `ModelSelector.test.tsx` (vì `ModelSelector` truyền `side="bottom"` cố định).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 7   | `RISK_DISMISSED` | —         | `node_modules/@radix-ui/react-slot/dist/index.mjs:49-54`                 | `[SRC]` `node_modules/@radix-ui/react-slot/dist/index.mjs:49-54,99-111`, `node_modules/@radix-ui/react-dialog/dist/index.mjs:261-276`                                                        | Radix `Slot` (`asChild`) trong `@radix-ui/react-dialog@1.1.15` tự động gọi `composeRefs(forwardedRef, childrenRef)` tương thích React 19, nên `<DialogPrimitive.Content ref={ref} asChild>` bọc `<motion.div ref={contentElRef}>` bảo toàn cả hai ref; hidden `<DialogPrimitive.Close asChild><button ... className="hidden" tabIndex={-1} aria-hidden="true" /></DialogPrimitive.Close>` gọi đúng `context.onOpenChange(false)` cho cả controlled và uncontrolled `Dialog.Root`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 8   | `RISK_DISMISSED` | —         | `scripts/verify-docs.mjs:136-147`                                        | `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`, `[SRC]` `src/components/AGENTS.md:1-26`                                                                                           | `src/components/AGENTS.md` hiện `3,166` UTF-8 bytes; bổ sung 1 bullet `Sheet vs. Dialog` (~430 bytes) đạt `~3,600` bytes, an toàn xa dưới trần `16,000` chars / `24,000` UTF-8 bytes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` về ranh giới lớp (`AF-01..AF-07`, `vikini-design/*`, `theme-config.test.ts`), nhưng **FAIL** ở thiết kế CSS class cho bottom `<motion.div>` (Finding #3: còn sót `transition ease-out duration-200`).
- **S2 (Lifecycle & Gesture Interaction)**: **FAIL** — Finding #1 (tap `< 3px` hoặc non-primary pointer khóa chết `isDraggingRef.current === true` do `PanSession` không phát `onDragEnd`) và Finding #4 (`dragConstraints.bottom = 0` + `dragElastic.bottom = 0.55` làm kéo xuống bị bóp 55% và lệch ngưỡng 50%).
- **S3 (DB / Migration)**: `N/A` (không chạm database hay API route).
- **S4 (UI Layout & Visual State)**: **FAIL** — Finding #2 (`DialogPrimitive.Close` ở `top-3 right-3` cắt ngang drag handle `24px` và đè lên ô tìm kiếm của `ModelPickerList` trên mobile `ModelSelector`).
- **S5 (Security / Auth / Boundary)**: `PASS` (`[SRC]` `tests/architecture/architectureRules.ts:359-400` — thuần client UI primitive, không import `*.server.*` hay xử lý secrets).
- **S6 (Governance Caps)**: `PASS` (`[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` — `src/components/AGENTS.md` ~3.6KB / 24KB; `docs/CHANGELOG.md` 33,167B + <=500B < 35,000B).

#### Yêu Cầu Sửa Đổi Cho Revision 2

1. Sửa cơ chế `isDraggingRef` trong Mục 6C (bỏ set `true` trong `onPointerDown`; guard `!e.isPrimary || e.button > 0`; đồng bộ trạng thái qua `onDragStart` / `onDragEnd` + cleanup) và bổ sung negative probe "tap handle không khóa lần kéo kế tiếp" vào Test Contract `sheet.test.tsx`.
2. Chỉ định rõ tọa độ nút đóng `X` khi `resolvedSide === "bottom" && shouldShowDragHandle` (không chồng drag handle 24px), thêm `pr-12` cho `UserDetailModal` `SheetHeader`, và xử lý tường minh va chạm nút `X` với ô search trong `ModelSelector.tsx` (`ModelPickerList`).
3. Tách riêng `transition ease-out duration-200` khỏi nhánh bottom `<motion.div>` trong Mục 6C để tránh CSS transition nội suy `transform` khi kéo.
4. Đổi `dragConstraints` / `dragElastic` cho kéo xuống 1:1 (`dragConstraints={{ top: 0 }}` + `dragElastic={{ top: 0.08, bottom: 1 }}`) để khớp ngưỡng `50%` của `shouldDismissBottomSheet`.
5. _(Minor)_ Đưa `border-t lg:border-t-0 lg:border-l` của `ChapterFeedbackGutter.tsx:129` vào nhánh `!isInSheet` và cập nhật số bytes hiện tại của `docs/CHANGELOG.md` (`33,167`).

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Check (`[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-sheet-system-upgrade.md`)**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `SECTIONS 7/7` | `CRITIC_REQUIRED: yes (src/components/AGENTS.md)`.
- **Prior Findings Check (Audit Run 1 → Revision 2)**:
  - **#1 (`[MAJOR]` — `isDraggingRef` permanent lock-out)**: **`ĐÃ SỬA`** (`plan:253-263, 294-295, 340, 369` — bỏ set `true` ở `onPointerDown`, guard `!e.isPrimary || e.button > 0 || isDraggingRef.current`, đồng bộ qua `onDragStart` / `onDragEnd` + unmount reset, bổ sung negative probe tap-without-drag & non-primary pointer).
  - **#2 (`[MAJOR]` — Nút `X` chồng drag handle 24px & đè ô search `ModelPickerList`)**: **`ĐÃ SỬA`** (`plan:123, 126, 244-247, 302, 304, 327, 329, 340` — dịch `DialogPrimitive.Close` xuống `top-8 right-3 z-10` khi có bottom drag handle, thêm `pr-12` cho `UserDetailModal` `SheetHeader`, và tách header gọn + `SheetClose` với `hideCloseButton` trong `ModelSelector.tsx`).
  - **#3 (`[MAJOR]` — CSS `transition ease-out duration-200` xung đột Framer Motion `drag="y"`)**: **`ĐÃ SỬA`** (`plan:84, 229-232, 283, 327, 340, 369` — tách `BASE_SURFACE_CLASSES` khỏi `STATIC_SIDE_TRANSITION_CLASSES`, chỉ áp dụng CSS transition/animate cho nhánh `left`/`right`, thêm assertion trong `sheet.test.tsx`).
  - **#4 (`[MAJOR]` — `dragConstraints.bottom = 0` + `dragElastic.bottom = 0.55` bóp kéo xuống 55%)**: **`ĐÃ SỬA`** (`plan:55, 291-293, 327, 369` — đổi sang `dragConstraints={{ top: 0 }}` + `dragElastic={{ top: 0.08, bottom: 1 }}` + `dragSnapToOrigin`).
  - **#5 (`[MINOR]` — `ChapterFeedbackGutter` border khi `isInSheet` & số bytes `docs/CHANGELOG.md`)**: **`ĐÃ SỬA`** (`plan:74, 90, 128, 305, 368` — đưa `border-t lg:border-t-0 lg:border-l border-(--line)` vào nhánh `!isInSheet` và cập nhật `docs/CHANGELOG.md` = `33,167` bytes).

#### Critic Findings

| #   | Loại             | Mức | `file:line`                                                                   | Bằng chứng                                                                                                                                                                              | Lý do                                                                                                                                                                                                                                                                                                                                                                                              |
| :-- | :--------------- | :-- | :---------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | —   | `node_modules/framer-motion/dist/es/gestures/pan/PanSession.mjs:48-85`        | `[SRC]` `PanSession.mjs:48-85`, `node_modules/framer-motion/dist/es/gestures/drag/VisualElementDragControls.mjs:69,146-160`, `plan:253-263,294-295`                                     | Revision 2 chuyển ghi `isDraggingRef.current = true` sang `onDragStart` (chỉ chạy sau khi vượt `distanceThreshold = 3px` và `isPrimaryPointer(event)` là `true`) và reset ở `onDragEnd` + unmount cleanup, loại bỏ hoàn toàn kịch bản tap/click chuột phải khóa chết drag handle.                                                                                                                  |
| 2   | `RISK_DISMISSED` | —   | `node_modules/framer-motion/dist/es/gestures/drag/utils/constraints.mjs:9-23` | `[SRC]` `constraints.mjs:9-23`, `plan:291-293`                                                                                                                                          | Với `dragConstraints={{ top: 0 }}` (`max === undefined`) và `dragElastic={{ top: 0.08, bottom: 1 }}`, `applyConstraints` chỉ giảm chấn khi `point < 0` (`mixNumber(0, point, 0.08)`) và giữ nguyên tỷ lệ 1:1 khi kéo xuống (`point > 0`), khớp tuyệt đối với ngưỡng `50%` trong `shouldDismissBottomSheet` và vẫn snap-back nhờ `dragSnapToOrigin`.                                                |
| 3   | `RISK_DISMISSED` | —   | `src/app/features/chat/components/ModelSelector.tsx:163-174`                  | `[SRC]` `ModelSelector.tsx:163-174`, `src/app/features/chat/components/ModelSelector.test.tsx:42-58,140-159`, `src/components/ui/sheet.tsx:10`, `src/lib/utils/translations/vi.ts:1001` | Thêm `hideCloseButton` + hàng tiêu đề gọn (`SheetTitle` + `SheetClose` dùng `t("close")`) trong `ModelSelector.tsx` loại bỏ va chạm với ô tìm kiếm `ModelPickerList.tsx:129-154` mà không làm hỏng bất kỳ selector/assertion nào trong `ModelSelector.test.tsx`, đồng thời dịch nút `X` mặc định sang `top-8 right-3 z-10` giải quyết căn lề dưới drag handle `24px` cho toàn bộ 6 caller còn lại. |
| 4   | `RISK_DISMISSED` | —   | `src/app/styles/themes/_shared/animations.css:31-67`                          | `[SRC]` `animations.css:31-67`, `src/components/ui/sheet.tsx:56`, `plan:229-239,283`                                                                                                    | Tách `STATIC_SIDE_TRANSITION_CLASSES` ra khỏi `BASE_SURFACE_CLASSES` bảo đảm bottom `<motion.div>` không bị CSS `transition duration-200` nội suy `transform` khi kéo, trong khi nhánh `left`/`right` vẫn giữ đủ `fade-in-0`/`fade-out-0` (khi `prefersReducedMotion`) và `slide-in-*`/`slide-out-*` (khi motion mặc định).                                                                        |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` — `[SRC]` `tests/architecture/architectureRules.ts:359-380`, `scripts/vikini-design-lint.mjs`, `[CMD]` `npx vitest run tests/architecture/fitness.test.ts src/lib/config/theme-config.test.ts --reporter=dot` (`72/72` pass).
- **S2 (Lifecycle & Gesture Interaction)**: `PASS` — `[SRC]` `PanSession.mjs:48-85`, `VisualElementDragControls.mjs:69,146-160`, `constraints.mjs:9-23`: không còn lock-out khi tap/non-primary pointer, kéo xuống 1:1 khớp ngưỡng 50%, không xung đột CSS transition với `transform`.
- **S3 (DB / Migration)**: `N/A` (không chạm database hay API route).
- **S4 (UI Layout & Visual State)**: `PASS` — `[SRC]` `sheet.tsx:60-67`, `ModelSelector.tsx:163-174`, `UserDetailModal.tsx:106-115`, `ChapterFeedbackGutter.tsx:129`: nút `X` tại `top-8 right-3 z-10` nằm hoàn toàn dưới drag handle `24px`; `ModelSelector` tách header + `SheetClose`; `ChapterFeedbackGutter` không còn viền đôi.
- **S5 (Security / Auth / Boundary)**: `PASS` — `[SRC]` `tests/architecture/architectureRules.ts:359-400` (thuần client UI primitive, zero `*.server.*` / secrets).
- **S6 (Governance Caps)**: `PASS` — `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` (`src/components/AGENTS.md` `3,166`B + ~430B << `24,000`B; `docs/CHANGELOG.md` `33,167`B + <=500B < `35,000`B).

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon (critic)]`
- **Pre-Flight Check (`[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-22-sheet-system-upgrade.md`)**: `VERIFY_PLAN: PASS (0 failures, 0 warnings)` | `SECTIONS 7/7` | `CRITIC_REQUIRED: yes (src/components/AGENTS.md)`.
- **Independent Baseline Guards (`[CMD]`)**:
  - `node scripts/verify-docs.mjs --strict-shorthand`: PASS (`src/components/AGENTS.md` = `3,166` bytes / `<= 24,000` bytes; `docs/CHANGELOG.md` = `33,167` bytes / `< 35,000` bytes).
  - `npx vitest run tests/architecture/fitness.test.ts src/lib/config/theme-config.test.ts --reporter=dot`: PASS (`2` files, `72/72` tests).
  - `git grep -n "components/ui/sheet" src/` & `git grep -n "useIsDesktop" src/`: khớp 100% danh sách 8 caller Sheet và 5 tham chiếu `useIsDesktop` (3 caller + 1 unit test + 1 test mock).
- **Prior Findings Independent Re-Verification (Audit Run 1 → Revision 2)**:
  - **#1 (`[MAJOR]` — `isDraggingRef` lock-out)**: **`ĐÃ SỬA`** — Xác minh trực tiếp `node_modules/framer-motion/dist/es/gestures/pan/PanSession.mjs:49-96` và `node_modules/framer-motion/dist/es/gestures/drag/VisualElementDragControls.mjs:55-105,166-179`: `onDragStart` chỉ fire sau khi vượt `distanceThreshold = 3px` và `isPrimaryPointer(event)`; đặt `isDraggingRef.current = true` ở `onDragStart` và reset ở `onDragEnd` + unmount cleanup loại bỏ hoàn toàn lock-out khi tap/click chuột phải.
  - **#2 (`[MAJOR]` — Nút `X` chồng drag handle 24px & đè ô search `ModelPickerList`)**: **`ĐÃ SỬA`** — Xác minh trực tiếp `src/components/ui/sheet.tsx:60-67`, `src/app/admin/components/UserDetailModal.tsx:110-115`, `src/app/features/chat/components/ModelSelector.tsx:135-196`, `src/app/features/chat/components/ModelPickerList.tsx:128-154`: dịch `DialogPrimitive.Close` xuống `top-8 right-3 z-10` khi có bottom drag handle, thêm `pr-12` trên `UserDetailModal` `SheetHeader`, và dùng `hideCloseButton` + compact header row kèm `SheetClose` trong `ModelSelector.tsx` (truyền `className="flex-1"` tương thích cả `Sheet` lẫn `Popover`).
  - **#3 (`[MAJOR]` — CSS `transition ease-out duration-200` xung đột Framer Motion `drag="y"`)**: **`ĐÃ SỬA`** — Xác minh trực tiếp `src/components/ui/sheet.tsx:56` và `src/app/styles/themes/_shared/animations.css:7-51,133-164`: tách `STATIC_SIDE_TRANSITION_CLASSES` ra khỏi `BASE_SURFACE_CLASSES`, giữ bottom `<motion.div>` hoàn toàn sạch khỏi CSS `transition` và `@keyframes` `animate-in`/`animate-out`.
  - **#4 (`[MAJOR]` — `dragConstraints`/`dragElastic` bóp kéo xuống 55%)**: **`ĐÃ SỬA`** — Xác minh trực tiếp `node_modules/framer-motion/dist/es/gestures/drag/utils/constraints.mjs:9-23` và `VisualElementDragControls.mjs:282-318`: `dragConstraints={{ top: 0 }}` + `dragElastic={{ top: 0.08, bottom: 1 }}` + `dragSnapToOrigin` giữ kéo xuống bám ngón tay 1:1 (khớp ngưỡng 50%), damping kéo lên `0.08`, và snap-back mượt về `y = 0` khi thả sớm.
  - **#5 (`[MINOR]` — `ChapterFeedbackGutter` border & `docs/CHANGELOG.md` byte count)**: **`ĐÃ SỬA`** — Xác minh trực tiếp `src/app/features/novelcrafter/components/ChapterFeedbackGutter.tsx:129` và `fs.statSync("docs/CHANGELOG.md").size === 33167`.

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức | `file:line`                                                                        | Bằng chứng                                                                                                                                                                                                                                           | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :-- | :--------------- | :-- | :--------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | —   | `tests/architecture/architectureRules.ts:359-402`                                  | `[SRC]` `tests/architecture/architectureRules.ts:359-402`, `src/app/features/layout/hooks/useIsDesktop.ts:1-21`, `src/app/features/chat/components/ModelSelector.test.tsx:7-9`, `[CMD]` `npx vitest run tests/architecture/fitness.test.ts`          | Chuyển canonical `useIsDesktop()` sang `src/lib/hooks/useIsDesktop.ts` (`"use client"`, chỉ import `"react"`) và giữ 1-line re-export tại `src/app/features/layout/hooks/useIsDesktop.ts` đáp ứng hoàn toàn `AF-01..AF-07`: `src/components/ui/sheet.tsx` không import `@/app/**` hay `@/lib/features/**`, không tạo chu trình trong `src/lib/**`, và không phá mock của `ModelSelector.test.tsx` (vì `ModelSelector` truyền `side="bottom"` cố định nên `resolveSheetSide("bottom", isDesktop)` luôn trả `"bottom"`).                                                                                                               |
| 2   | `RISK_DISMISSED` | —   | `node_modules/@radix-ui/react-presence/dist/index.mjs:50-71`                       | `[SRC]` `node_modules/@radix-ui/react-presence/dist/index.mjs:50-71`, `node_modules/@radix-ui/react-slot/dist/index.mjs:48-55,75-98`, `node_modules/@radix-ui/react-dialog/dist/index.mjs:261-276`                                                   | Khi bỏ CSS `animate-out` trên bottom `<motion.div>` bọc trong `<DialogPrimitive.Content ref={ref} asChild>`, Radix `Presence` thấy `animationName === "none"` nên gửi `UNMOUNT` ngay lập tức (không treo DOM); `SlotClone` tự gọi `composeRefs(forwardedRef, contentElRef)` tương thích React 19; hidden `<DialogPrimitive.Close asChild><button ref={dismissCloseRef} type="button" tabIndex={-1} aria-hidden="true" className="hidden" /></DialogPrimitive.Close>` gọi trực tiếp `context.onOpenChange(false)` qua `.click()` cho cả controlled lẫn uncontrolled `<Sheet>` mà vẫn vô hình với `axe-core` và `getByRole("button")`. |
| 3   | `RISK_DISMISSED` | —   | `node_modules/framer-motion/dist/es/gestures/drag/use-drag-controls.mjs:51-55`     | `[SRC]` `use-drag-controls.mjs:51-55`, `PanSession.mjs:49-96`, `VisualElementDragControls.mjs:55-105,166-179,282-318`                                                                                                                                | `dragControls.start(e)` tự bóc `event.nativeEvent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |     | event`nên nhận an toàn`React.PointerEvent<HTMLDivElement>`; kết hợp `dragListener={false}`+`touch-none`trên handle,`dragDirectionLock`, `dragConstraints={{ top: 0 }}`, `dragElastic={{ top: 0.08, bottom: 1 }}`, `dragSnapToOrigin`, và đồng bộ `isDraggingRef`qua`onDragStart`/`onDragEnd` (+ unmount reset) không gây xung đột scroll nội bộ hay lock-out khi tap/multi-touch. |
| 4   | `RISK_DISMISSED` | —   | `src/app/features/novelcrafter/components/UnifiedCodexWorkspace.tsx:69-78,335-364` | `[SRC]` `UnifiedCodexWorkspace.tsx:69-78,335-364`, `CodexEntryDetailPanel.tsx:72-79`, `NovelcrafterOutlineDetailPanel.tsx:250-260`, `NovelcrafterRightPane.tsx:108-120`, `ComposerOptionsSheet.tsx:211-223`, `NovelcrafterMobileAiSheet.tsx:107-116` | Toàn bộ 8 caller và 3 inner panels đều đã được đối chiếu trực tiếp: các panel con (`ChapterFeedbackGutter`, `NovelcrafterOutlineDetailPanel`, `NovelcrafterRightPane`) chuyển nhánh `isInSheet` sang `flex-1 min-h-0` (bỏ `shrink-0 h-full` / `lg:w-*` / viền lặp); `CodexEntryDetailPanel` đã có `isInSheet && "pr-12"` và được bọc inner scroll `flex-1 min-h-0 overflow-y-auto`; `ComposerOptionsSheet` xóa fake pill và tách sticky header + inner scroll; toàn bộ 6 test suite caller không mock `framer-motion` và giữ nguyên selector/contract hiện hữu.                                                                      |
| 5   | `RISK_DISMISSED` | —   | `scripts/vikini-design-lint.mjs:12-28`                                             | `[SRC]` `scripts/vikini-design-lint.mjs:12-28`, `src/lib/config/theme-config.test.ts:604-612`, `src/components/AGENTS.md:1-26`, `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`                                                            | Mọi utility class đề xuất (`md:w-[clamp(320px,36vw,520px)]`, `bg-(--surface)`, `border-(--line)`, `max-h-[82dvh]`, `max-h-[55dvh]`, `h-[90dvh]`, `touch-none`) sạch hoàn toàn trước `vikini-design/*` và `TC-11..TC-14`; bổ sung `Sheet vs. Dialog` (~439 bytes) đưa `src/components/AGENTS.md` lên `~3,605` bytes (`<< 24,000` bytes) và `docs/CHANGELOG.md` giữ `< 35,000` bytes.                                                                                                                                                                                                                                                  |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / Type / Lint / Architecture)**: `PASS` — `[SRC]` `tests/architecture/architectureRules.ts:359-402`, `scripts/vikini-design-lint.mjs:12-28`, `src/lib/utils/motion.ts:4-44`, `[CMD]` `npx vitest run tests/architecture/fitness.test.ts src/lib/config/theme-config.test.ts --reporter=dot` (`72/72` pass).
- **S2 (Lifecycle & Gesture Interaction)**: `PASS` — `[SRC]` `PanSession.mjs:49-96`, `VisualElementDragControls.mjs:55-179,282-318`, `constraints.mjs:9-23`, `use-drag-controls.mjs:51-55`, `Presence` `index.mjs:50-71`: vòng đời mở/kéo/thả sớm/dismiss (controlled & uncontrolled)/unmount và `useReducedMotion()` đồng nhất, không treo DOM hay lock-out.
- **S3 (DB / Migration)**: `N/A` (không thay đổi database schema, migration, hay API route).
- **S4 (UI Layout & Visual State)**: `PASS` — `[SRC]` `sheet.tsx:33-68`, `UserDetailModal.tsx:106-117`, `ComposerOptionsSheet.tsx:211-223`, `ModelSelector.tsx:163-196`, `ChapterFeedbackGutter.tsx:127-137`, `NovelcrafterOutlineDetailPanel.tsx:249-261`, `NovelcrafterRightPane.tsx:104-121`, `UnifiedCodexWorkspace.tsx:335-364`: không chồng drag handle với nút `X`, không tràn 24px cắt footer/composer, chiều rộng desktop bounded `clamp(320px,36vw,520px)` đạt `>= 320px` tại `768px` và `<= 520px` tại `1920px`.
- **S5 (Security / Auth / Boundary)**: `PASS` — `[SRC]` `tests/architecture/architectureRules.ts:359-402` (thuần client UI primitive + hook, zero `*.server.*` / secrets / auth mutation).
- **S6 (Governance Caps)**: `PASS` — `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` (`src/components/AGENTS.md` `3,166`B + `~439`B = `~3,605`B `<= 24,000`B; `docs/CHANGELOG.md` `33,167`B + `<= 500`B `< 35,000`B).

[PLAN_APPROVED]
