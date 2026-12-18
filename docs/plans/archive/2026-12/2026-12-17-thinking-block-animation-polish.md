# Implementation Plan: Sửa Lỗi & Tối Ưu Animation `ThinkingBlock` (Decoupled Pill Trigger + Asymmetric GPU Disclosure)

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini])
- **Date**: 2026-12-17
- **Revision**: 2
- **Status**: Completed
- **Sensitive Surfaces**: Không chạm bề mặt nhạy cảm (`CRITIC_REQUIRED no` — chỉ sửa helper motion client `src/lib/utils/motion.ts`, component UI `src/app/features/chat/components/BubbleHelpers.tsx`, co-located unit tests, và `docs/CHANGELOG.md`).

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### 1.1 Mục Tiêu (Goal)

Sửa triệt để các lỗi hình học và chuyển động của `ThinkingBlock` ("Quá trình suy nghĩ") trong `src/app/features/chat/components/BubbleHelpers.tsx` (phát sinh từ commit `b6405fe`) bằng kiến trúc **Decoupled Pill Trigger + Expandable Panel** theo chuẩn craft của `emil-design-eng` và `review-animations`:

1. **Tách bạch Trigger Pill ổn định khỏi Panel nội dung**:
   - Wrapper ngoài cố định `w-full min-w-0 mb-4` (không đổi `width`, `border`, hay `border-radius` khi đóng/mở), loại bỏ hoàn toàn hiện tượng nhảy bề rộng 0ms lúc mở và bóp ngang khối nội dung thành hình con nhộng dọc lúc `AnimatePresence` chạy `exit`.
   - Nút `<button>` mang trọn vẹn hình dạng viên pill (`inline-flex items-center gap-2 max-w-full rounded-full border px-3 py-1.5`), giữ nguyên kích thước và vị trí ở cả trạng thái đóng và mở.
   - Hiệu ứng nhấn `active:scale-[0.97]` co nguyên cả viên pill (viền + nền + icon + chữ), dùng transition tường minh `transition-[background-color,color,border-color,scale,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]` (bao gồm thuộc tính độc lập `scale` mà Tailwind CSS v4 biên dịch từ `active:scale-[0.97]`, cấm `transition-all`).
   - Trạng thái mở của pill đổi sang `bg-(--raised-hover) text-(--text)` kết hợp góc xoay chevron (`rotate-0`), phân biệt rõ với trạng thái đóng (`bg-(--raised) text-(--muted)` + `-rotate-90`) mà không dùng màu đơn lẻ.
   - Giới hạn hiệu ứng hover trên thiết bị trỏ chính xác bằng `pointer-fine:hover:text-(--text) pointer-fine:hover:bg-(--raised-hover)` để tránh dính hover trên màn hình cảm ứng.
2. **Đưa Chevron sang CSS GPU Transition**:
   - Bỏ `<motion.div animate={{ rotate }}>` chạy rAF trên main thread (`src/app/features/chat/components/BubbleHelpers.tsx:98-104`) và bỏ nhảy ngang `ml-0.5 <-> ml-auto`.
   - Gắn trực tiếp `origin-center transition-[rotate,transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity` lên `<ChevronDown aria-hidden="true" />` với `-rotate-90 opacity-60` (đóng) và `rotate-0 opacity-85` (mở) — bao gồm thuộc tính độc lập `rotate` của Tailwind CSS v4, chạy off-main-thread và có thể ngắt/đảo chiều tức thì khi bấm liên tiếp.
3. **Bất đối xứng Enter/Exit & GPU Choreography cho Panel mở rộng**:
   - Bổ sung bộ preset cộng thêm (không phá giá trị cũ) vào `src/lib/utils/motion.ts`: `DURATION.MICRO` (`0.12s`), `EASE.OUT_STRONG` (`[0.23, 1, 0.32, 1]`), `TRANSITION.DISCLOSURE_OPEN` (`0.25s`), `TRANSITION.DISCLOSURE_CLOSE` (`0.20s`), `TRANSITION.DISCLOSURE_CONTENT_IN` (`0.20s`), `TRANSITION.DISCLOSURE_CONTENT_OUT` (`0.12s`), `TRANSITION.REDUCED_FADE` (`0.12s`), và hàm thuần `getDisclosureMotionProps(reduced)`.
   - Lớp ngoài `<motion.div key="thinking-panel" className="overflow-hidden">` animate `height: 0 <-> "auto"` (tuân thủ `.agents/rules/03-ui.md:53`, cấm `max-h-[2000px]`), không mang padding/margin trên chính nó.
   - Đặt `<div className="pt-2">` bên trong lớp `height` để khoảng cách `8px` giữa pill và card mở/đóng liền mạch cùng chiều cao, không bị giật `8px` ở đầu/cuối.
   - Lớp trong `<motion.div>` (card `rounded-xl border border-(--line) bg-(--raised)/60 overflow-hidden`) chỉ animate thuộc tính GPU-composited (`opacity` + chuỗi `transform` đầy đủ `"translateY(-6px)" -> "translateY(0px)" -> "translateY(-4px)"`, không dùng shorthand `y` của Framer Motion), trong đó `exit` mờ chữ sau `120ms` (`80ms` trước khi khung đóng hết `200ms`) để triệt tiêu cảm giác chữ bị cắt xén.
4. **Đầy đủ Accessibility & Bảo toàn hợp đồng hiện hữu**:
   - Nối `useReducedMotion()` vào `ThinkingBlock` đồng bộ triệt để với chuẩn `review-animations` mục 8 ("gentler, not zero — giữ chuyển tiếp màu/opacity hỗ trợ nhận biết trạng thái, loại bỏ mọi chuyển động vị trí/xoay/co giãn"):
     - Panel nội dung: bỏ hoàn toàn hoạt ảnh `height` (`duration: 0`, giữ `"auto"`) và `translateY`, chỉ giữ crossfade `opacity` nhẹ `120ms` (`TRANSITION.REDUCED_FADE`).
     - Trigger pill: gắn `motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100` (gỡ `scale` và `transform` khỏi `transition-property`, giữ chuyển tiếp màu/nền dịu `150ms`).
     - Chevron: gắn `motion-reduce:transition-opacity` (gỡ `rotate` và `transform` khỏi `transition-property`, xoay tức thời không chuyển động xoay, chỉ giữ fade `opacity`).
   - Thêm `useId()` gắn `aria-controls={!isCollapsed ? panelId : undefined}` trên nút và `id={panelId}` trên panel để liên kết ngữ nghĩa chuẩn WAI-ARIA Disclosure mà không tạo dangling ID lúc đóng.
   - Giữ nguyên auto-scroll khi streaming (`useEffect` trên `contentRef`), `whitespace-pre-wrap wrap-anywhere max-h-96 overflow-y-auto overflow-x-hidden` (TC-UB-07), bổ sung `custom-scrollbar` có sẵn, và giữ nguyên chữ ký props của `ThinkingBlock` (tương thích 100% với `src/app/features/chat/components/ChatBubble.tsx:308-314`).

#### 1.2 Out of Scope (What We're NOT Doing)

- Không thay đổi giá trị cũ của `DURATION.FAST/SNAPPY/NORMAL/SLOW/SLOWER/AMBIENT_*`, `EASE.ENTER/EXIT/MOVE/LINEAR/SPRING/SPRING_SOFT`, hay `TRANSITION.COLLAPSE` trong `src/lib/utils/motion.ts` (đang được `src/app/features/chat/components/FilePreviewArea.tsx:106,141`, `src/app/features/sidebar/components/SidebarSection.tsx:97`, và `src/lib/utils/motion.test.ts:5-34` sử dụng).
- Không sửa `TypingDots`, `TypingCursor`, hoặc `PartialMessageStatusBadges` trong `src/app/features/chat/components/BubbleHelpers.tsx`.
- Không sửa `ChatBubble.tsx`, `ChatBubble.test.tsx`, `thinkingStats.ts`, CSS themes (`base.css`/`animations.css`/`utilities.css`), hay file dịch (`vi.ts`/`en.ts` — không thêm chuỗi UI mới).
- Không thay đổi logic SSE streaming, định dạng `<thought>`, hay API backend.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### 2.1 Pre-Work Reading

| Tài liệu / Mã nguồn đã đọc bằng `read_file`                                                                                                                                               | Nội dung kỹ thuật rút ra                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.agents/rules/02-quality.md`, `.agents/rules/03-ui.md:53,77-78,89-97,121-128`                                                                                                            | Cấm `max-h-[2000px]` (bắt buộc Framer Motion `height: "auto"`), cấm hardcode duration/easing trên component (dùng `src/lib/utils/motion.ts`), bắt buộc Vikini 3.0 tokens, a11y focus/ARIA, và Playwright Visual QA.                                                                                                |
| `src/app/features/chat/components/BubbleHelpers.tsx:57-127`                                                                                                                               | Xác nhận 5 lỗi trực tiếp trong `ThinkingBlock`: wrapper đổi `w-fit rounded-full <-> w-full rounded-xl`, `active:scale-[0.98]` bên trong viền, chevron nhảy `ml-0.5 <-> ml-auto` bằng `motion.div`, `TRANSITION.COLLAPSE` đối xứng, thiếu `useReducedMotion()`.                                                     |
| `src/app/features/chat/components/BubbleHelpers.test.tsx:45-141`                                                                                                                          | Xác nhận các assertion hiện hữu cần cập nhật theo Loại C (`active:scale-[0.98]`, `hover:text-(--text)`, wrapper `w-fit rounded-full <-> w-full rounded-xl` ở TC-06 & TC-UB-07).                                                                                                                                    |
| `src/app/features/chat/components/ChatBubble.tsx:308-314`, `src/app/features/chat/components/ChatBubble.test.tsx:174-226`                                                                 | Xác nhận `ChatBubble` gọi `<ThinkingBlock content={thought} t={t} stats={safeMessage.meta?.thinkingStats} />` và `ChatBubble.test.tsx` chỉ query nút theo role/name + click kiểm tra nội dung — không bị ảnh hưởng.                                                                                                |
| `src/lib/utils/motion.ts:1-49`, `src/lib/utils/motion.test.ts:1-58`                                                                                                                       | Xác nhận toàn bộ hằng số hiện có (`EASE.EXIT` đã là `[0.23, 1, 0.32, 1]`), `reducedMotionTransition(reduced, transition)` xử lý `boolean \| null`, và `motion.test.ts` khóa chính xác các preset cũ.                                                                                                               |
| `src/app/styles/themes/_shared/base.css:79-116`, `src/app/styles/themes/_shared/animations.css:31-46,158-182`, `src/app/styles/themes/_shared/utilities.css:148-182,278-300`              | Xác nhận các token `--raised`, `--raised-hover`, `--line`, `--text`, `--muted`, `--ring`; đường cong `cubic-bezier(0.23, 1, 0.32, 1)`; `.custom-scrollbar`; và khối `@media (prefers-reduced-motion: reduce)` (`src/app/styles/themes/_shared/utilities.css:148-182`) không ghi đè `transition-duration` toàn cục. |
| `src/app/features/chat/components/ComposerChip.tsx:17-39`, `src/app/features/sidebar/components/SidebarSection.tsx:85-99`, `src/app/features/chat/components/FilePreviewArea.tsx:100-145` | Xác nhận tính đồng nhất toàn UI: `ComposerChip` dùng `active:scale-[0.97]` + transition thuộc tính tường minh `150ms`; `SidebarSection` dùng CSS `rotate-0`/`-rotate-90`; `FilePreviewArea` & `SidebarSection` vẫn dùng `TRANSITION.COLLAPSE`.                                                                     |
| `eslint.config.mjs:120-144`, `scripts/vikini-design-lint.mjs:12-24`                                                                                                                       | Xác nhận 4 rule `vikini-design/*` ở mức `error` không chặn `pointer-fine:hover:*`, `ease-[cubic-bezier(...)]`, `bg-(--raised)/60`, hay `motion-reduce:*`.                                                                                                                                                          |
| `node_modules/framer-motion/dist/types/index.d.ts:122-124,979`, `node_modules/motion-dom/dist/index.d.ts:121-124`                                                                         | Xác nhận `AnimatePresence` đợi tất cả `motion` con hoàn tất `exit` trước khi unmount, `TargetAndTransition` hỗ trợ `transition` riêng cho từng trạng thái `animate`/`exit`, và `useReducedMotion(): boolean \| null`.                                                                                              |

#### 2.2 Skills Loaded & Applied

| Skill (`SKILL.md`)                                                                            | Lý do nạp                                                                              | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/skills/emil-design-eng/SKILL.md`                                                     | Thiết kế lại tương tác pill trigger, đường cong easing, nhịp mở/đóng, và GPU transform | Tách trigger pill ổn định với `active:scale-[0.97]` (`150ms`), chỉ định tường minh `transition-[background-color,color,border-color,scale,transform]`, dùng chuỗi `transform: "translateY(-6px)"` thay vì shorthand `y`, bất đối xứng mở (`250ms`) > đóng (`200ms`) > content exit (`120ms`), giữ fade màu/opacity nhẹ và bỏ chuyển động khi `prefers-reduced-motion`.                    |
| `.agents/skills/review-animations/SKILL.md` & `.agents/skills/review-animations/STANDARDS.md` | Đối chiếu 10 Non-Negotiable Standards & ngân sách thời lượng/easing                    | Đưa chevron sang CSS `transition-[rotate,transform,opacity]` (khớp thuộc tính độc lập `rotate` của Tailwind v4, interruptible, off-main-thread), giữ mọi UI transition `< 300ms`, dùng custom curve `cubic-bezier(0.23, 1, 0.32, 1)`, khóa hover bằng `pointer-fine:hover:*`, tuân thủ mục 8 (`motion-reduce:` giữ màu/opacity, bỏ `scale`/`rotate`), lập bảng Before/After chuẩn review. |

#### 2.3 Bảng Đối Chiếu Before / After (Theo Chuẩn `emil-design-eng` & `review-animations`)

| Before (`src/app/features/chat/components/BubbleHelpers.tsx:83-124`)                         | After (Đề xuất)                                                                                                                                                                                                                                                                   | Why                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outer `div` đổi `w-fit rounded-full` <-> `w-full rounded-xl` theo `isCollapsed`              | Outer `div` cố định `w-full min-w-0 mb-4`; trigger `<button>` luôn là pill `inline-flex max-w-full rounded-full`; panel `rounded-xl` tách riêng bên dưới                                                                                                                          | Chấm dứt nhảy rộng 0ms lúc mở và lỗi bóp ngang nội dung thành hình con nhộng dọc khi `AnimatePresence` đang chạy `exit`                                                                                             |
| `active:scale-[0.98]` + `transition-colors` trên `<button>` nằm trong wrapper có viền        | `active:scale-[0.97]` + `transition-[background-color,color,border-color,scale,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]` trên chính pill có viền                                                                                                                | Co nguyên cả viên pill có viền (không thụt nền khỏi border), animate đúng thuộc tính độc lập `scale` của Tailwind v4, thống nhất với `src/app/features/chat/components/ComposerChip.tsx:24`                         |
| `<motion.div className={isCollapsed ? "ml-0.5" : "ml-auto"} animate={{ rotate }}>`           | `<ChevronDown aria-hidden="true" className="... origin-center transition-[rotate,transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity" />`                                                                                         | Bỏ nhảy ngang màn hình (`ml-0.5 -> ml-auto`), animate đúng thuộc tính độc lập `rotate` của Tailwind v4 trên GPU compositor, ngắt/đảo chiều tức thì và giữ opacity dịu khi reduced motion                            |
| `TRANSITION.COLLAPSE` (`0.2s`, `EASE.MOVE`) đối xứng cho cả `height` và `opacity`            | Bất đối xứng từ `motion.ts`: mở height `250ms` / đóng height `200ms`, card GPU `opacity` + `transform: "translateY(-6px)" -> "translateY(0px)"` (`200ms` in / `120ms` out), curve `[0.23, 1, 0.32, 1]`                                                                            | Mở đáp ứng nhanh từ frame đầu (`ease-out`), đóng dứt khoát hơn mở, chữ mờ trước `80ms` tránh cảm giác bị cắt xén; dùng full `transform` GPU                                                                         |
| Không tách spacing giữa trigger và card; thiếu `useReducedMotion()` và `pointer-fine:` hover | Đặt `pt-2` bên trong `motion.div` đang animate `height`; gọi `useReducedMotion()` + `getDisclosureMotionProps(shouldReduce)`; pill dùng `motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100`; gating hover bằng `pointer-fine:hover:*` | Không giật `8px` khi height chạm `0`; reduced-motion bỏ mọi chuyển động (`height`/`translateY`/`scale`/`rotate`) nhưng giữ màu & fade dịu theo chuẩn `review-animations` mục 8; không dính hover trên thiết bị chạm |

---

### 3. Assumptions & Cross-Task Dependencies

#### 3.1 Verified Assumptions

| #   | Giả định / Sự thật đã kiểm chứng                                                                                                                                                                                                                                                                                                                              | Bằng chứng                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Chỉ có duy nhất `src/app/features/chat/components/ChatBubble.tsx:309` tiêu thụ `ThinkingBlock` trong toàn bộ `src/`; props interface `{ content: string; t: (key: string) => string; stats?: ThinkingStatsSnapshot \| null }` giữ nguyên 100%.                                                                                                                | `[CMD]` `git grep -n "ThinkingBlock" src/ tests/` (exit 0), `[SRC]` `src/app/features/chat/components/ChatBubble.tsx:308-314`                                                                         |
| A2  | `TRANSITION.COLLAPSE` đang được `src/app/features/chat/components/FilePreviewArea.tsx:106,141`, `src/app/features/sidebar/components/SidebarSection.tsx:97`, và `src/lib/utils/motion.test.ts:31` dùng trực tiếp -> chỉ **thêm mới** preset vào `src/lib/utils/motion.ts`, giữ nguyên 100% giá trị cũ.                                                        | `[CMD]` `git grep -n "TRANSITION\.COLLAPSE" src/` (exit 0), `[SRC]` `src/lib/utils/motion.test.ts:31`, `src/app/features/chat/components/FilePreviewArea.tsx:106,141`                                 |
| A3  | Framer Motion v12 (`12.27.5` installed) hỗ trợ `transition` riêng bên trong mỗi `TargetAndTransition` (`animate` và `exit`), và `<AnimatePresence>` chờ mọi `motion` con hoàn tất `exit` trước khi unmount.                                                                                                                                                   | `[SRC]` `node_modules/motion-dom/dist/index.d.ts:121-124`, `node_modules/framer-motion/dist/types/index.d.ts:122-124`, `node_modules/framer-motion/package.json:3`                                    |
| A4  | Tailwind CSS v4 (`4.1.18` installed) tự bọc `hover:` trong `@media (hover: hover)`, hỗ trợ `pointer-fine:` (`@media (pointer: fine)`), và biên dịch `scale-*`/`rotate-*` thành các thuộc tính CSS độc lập `scale` và `rotate` (không ghi vào `transform`), nên `transition-[...]` tùy ý phải liệt kê tường minh `scale` (cho pill) và `rotate` (cho chevron). | `[SRC]` `node_modules/tailwindcss/package.json:3`, `[URL]` https://tailwindcss.com/docs/hover-focus-and-other-states (xác minh 2026 qua `search_web`)                                                 |
| A5  | `.custom-scrollbar`, khối `@media (prefers-reduced-motion: reduce)` (không ghi đè `transition-duration` toàn cục), và các semantic token `--raised`, `--raised-hover`, `--line`, `--text`, `--muted`, `--ring` đã tồn tại và phủ đủ 10 biến thể theme × sáng/tối (`hoanghon`, `muc`, `reu`, `sen`, `than`).                                                   | `[SRC]` `src/app/styles/themes/_shared/base.css:79-116`, `src/app/styles/themes/_shared/utilities.css:148-182,278-300`, `src/app/styles/themes/than.css:6-34`                                         |
| A6  | `BubbleHelpers.test.tsx` hiện có các assertion gắn với kiến trúc cũ (`active:scale-[0.98]`, `hover:text-(--text)`, wrapper đổi `w-fit rounded-full <-> w-full rounded-xl` ở dòng 63, 67, 98-109, 127-132) -> cần cập nhật theo **Loại C (Approved Spec Change)** trong mục 8.                                                                                 | `[SRC]` `src/app/features/chat/components/BubbleHelpers.test.tsx:59-68,95-109,121-140`                                                                                                                |
| A7  | Baseline unit tests cho `motion.test.ts`, `BubbleHelpers.test.tsx`, và `ChatBubble.test.tsx` hiện pass 100% (3 files, 39 tests).                                                                                                                                                                                                                              | `[CMD]` `npx vitest run src/lib/utils/motion.test.ts src/app/features/chat/components/BubbleHelpers.test.tsx src/app/features/chat/components/ChatBubble.test.tsx --reporter=dot` (exit 0, 39 passed) |

#### 3.2 Cross-Task Dependencies

- Không phụ thuộc vào task khác, API route, hay migration database nào.
- Tái sử dụng trực tiếp `cn` (`src/lib/utils/cn.ts`), `formatThinkingDuration` / `ThinkingStatsSnapshot` (`src/lib/features/chat/thinkingStats.ts:3-40`), và `reducedMotionTransition` (`src/lib/utils/motion.ts:44-48`).
- **Default Assumption (không chặn sản phẩm)**:
  - **D1 — Độ trong suốt nền card nội dung**: Dùng `bg-(--raised)/60` trên card mở rộng (tăng nhẹ từ `bg-(--raised)/50` cũ) kết hợp `border border-(--line)` để tách biệt rõ với `--bg` trên cả Dark (`than-dark` `#000000`) và Light (`than-light` `#ffffff`, `hoanghon-light` `#fbf6f1`), sẽ kiểm chứng trực quan bằng Visual QA Gate trên cả 2 chế độ.

---

### 4. Bảng Verified Versions

| Thư viện / Công cụ                     | `package.json`          | Phiên bản cài đặt & Ghi chú xác minh 2026                                                                                                        | Nguồn                                                                                                                                                                                                              |
| -------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `next`                                 | `^16.5.1`               | Next.js 16 App Router (`"use client"` components)                                                                                                | `[SRC]` `package.json:73`                                                                                                                                                                                          |
| `react` / `react-dom`                  | `^19.2.3`               | React 19 (`React.memo`, `useId`, `useState`, `useEffect`, `useRef`)                                                                              | `[SRC]` `package.json:78-79`                                                                                                                                                                                       |
| `framer-motion`                        | `^12.23.26` (`12.27.5`) | `AnimatePresence`, `motion.div`, `useReducedMotion`, `TargetAndTransition` per-state `transition`, WAAPI GPU cho `opacity` + full `transform`    | `[SRC]` `package.json:67`, `node_modules/framer-motion/package.json:3`, `node_modules/motion-dom/dist/index.d.ts:121-124`, `[URL]` https://motion.dev/docs/react-animate-presence (xác minh 2026 qua `search_web`) |
| `tailwindcss` / `@tailwindcss/postcss` | `^4.1.18` (`4.1.18`)    | Tailwind CSS v4: `hover:` tự bọc `@media (hover: hover)`, native `pointer-fine:` (`@media (pointer: fine)`), `motion-reduce:*`, arbitrary tokens | `[SRC]` `package.json:56,122`, `node_modules/tailwindcss/package.json:3`, `[URL]` https://tailwindcss.com/docs/hover-focus-and-other-states (xác minh 2026 qua `search_web`)                                       |
| `lucide-react`                         | `^0.562.0`              | Icon duy nhất được phép (`Brain`, `ChevronDown`)                                                                                                 | `[SRC]` `package.json:71`                                                                                                                                                                                          |
| `vitest` / `@testing-library/react`    | `^4.1.12` / `^16.3.1`   | Co-located unit tests (`motion.test.ts`, `BubbleHelpers.test.tsx`, `ChatBubble.test.tsx`)                                                        | `[SRC]` `package.json:97,126`                                                                                                                                                                                      |
| `@playwright/test` / `axe-core`        | `^1.62.1` / `4.11.1`    | Visual QA Gate qua `scripts/visual-qa-runner.mjs` (Desktop `1440×900` + Mobile `375×812` × Dark/Light)                                           | `[SRC]` `package.json:95,108`, `scripts/visual-qa-runner.mjs:27-28`                                                                                                                                                |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### 5.1 `[NEW]` Files (Tạo mới)

- Không tạo file mới (tuân thủ nguyên lý Subtract Before You Add — mở rộng trực tiếp `motion.ts` và tái cấu trúc `ThinkingBlock` tại chỗ trong `BubbleHelpers.tsx`).

#### 5.2 `[MODIFY]` Files (Chỉnh sửa)

- [MODIFY] `src/lib/utils/motion.ts` — Bổ sung `DURATION.MICRO` (`0.12`), `EASE.OUT_STRONG` (`[0.23, 1, 0.32, 1]`), các preset `TRANSITION.DISCLOSURE_OPEN`, `DISCLOSURE_CLOSE`, `DISCLOSURE_CONTENT_IN`, `DISCLOSURE_CONTENT_OUT`, `REDUCED_FADE`, interface `DisclosureMotionConfig`, và hàm thuần `getDisclosureMotionProps(reduced: boolean | null)`; giữ nguyên 100% hằng số cũ.
- [MODIFY] `src/lib/utils/motion.test.ts` — Bổ sung unit test cho các hằng số disclosure mới, bất biến bất đối xứng (`close < open`, `contentOut < close`, mọi duration `< 0.3`), chuỗi `transform` GPU (không có shorthand `y`/`x`/`scale`), và nhánh `getDisclosureMotionProps(true | false | null)`.
- [MODIFY] `src/app/features/chat/components/BubbleHelpers.tsx` — Tái cấu trúc `ThinkingBlock` sang kiến trúc Decoupled Pill Trigger + Expandable Panel, tách nội bộ `formatThinkingHeaderLabel`, `ThinkingTriggerButton`, và `ThinkingPanel` giữ mọi hàm `< 40` dòng, thêm `useReducedMotion()`, `useId()` (`aria-controls`), CSS GPU transitions cho Tailwind v4 individual transform properties (`transition-[background-color,color,border-color,scale,transform]` trên pill, `transition-[rotate,transform,opacity]` trên chevron), reduced-motion giữ màu/opacity và loại bỏ chuyển động (`motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100` và `motion-reduce:transition-opacity`), `active:scale-[0.97]`, `pointer-fine:hover:*`, `getDisclosureMotionProps(shouldReduce)`, wrapper spacing `pt-2` bên trong height `motion.div`, và `custom-scrollbar`.
- [MODIFY] `src/app/features/chat/components/BubbleHelpers.test.tsx` — Cập nhật Loại C cho kiến trúc pill tách bạch (`w-full min-w-0 mb-4` cố định ở wrapper, pill button giữ `rounded-full` không nhảy width, `active:scale-[0.97]`, `transition-[background-color,color,border-color,scale,transform]`, `pointer-fine:hover:*`), bổ sung test `aria-controls`, chevron CSS rotation (`-rotate-90` <-> `rotate-0`, `transition-[rotate,transform,opacity]`, `motion-reduce:transition-opacity`, không `ml-auto`), `useReducedMotion()` mode, streaming auto-scroll, và bảo toàn TC-UB-07.
- [MODIFY] `docs/CHANGELOG.md` — Ghi nhận bản sửa lỗi animation `ThinkingBlock`.

#### 5.3 `[DELETE]` Files (Xóa)

- Không xóa file nào.

---

### 6. Caller-First Design Sketch

#### 6.1 Caller Contract (Không đổi — `src/app/features/chat/components/ChatBubble.tsx:308-314`)

```tsx
{
  thought && typeof thought === "string" && (
    <ThinkingBlock content={thought} t={t} stats={safeMessage.meta?.thinkingStats} />
  );
}
```

#### 6.2 Motion Presets & Helper (`src/lib/utils/motion.ts`)

```ts
import type { TargetAndTransition, Transition } from "framer-motion";

export const DURATION = {
  MICRO: 0.12,
  FAST: 0.15,
  SNAPPY: 0.2,
  NORMAL: 0.25,
  SLOW: 0.4,
  SLOWER: 0.6,
  AMBIENT_CURSOR: 0.8,
  AMBIENT_PULSE: 1.25,
  AMBIENT_SLOW: 2.0,
  AMBIENT_FLOAT: 3.0,
  AMBIENT_SPIN: 4.0,
} as const;

export const EASE = {
  ENTER: [0.0, 0.0, 0.2, 1.0] as const,
  EXIT: [0.23, 1, 0.32, 1] as const,
  OUT_STRONG: [0.23, 1, 0.32, 1] as const,
  MOVE: [0.4, 0.0, 0.2, 1.0] as const,
  LINEAR: "linear" as const,
  SPRING: { type: "spring" as const, stiffness: 400, damping: 30 },
  SPRING_SOFT: { type: "spring" as const, stiffness: 300, damping: 25 },
} as const;

export const TRANSITION = {
  // ...existing keys preserved verbatim...
  DISCLOSURE_OPEN: { duration: DURATION.NORMAL, ease: EASE.OUT_STRONG },
  DISCLOSURE_CLOSE: { duration: DURATION.SNAPPY, ease: EASE.OUT_STRONG },
  DISCLOSURE_CONTENT_IN: { duration: DURATION.SNAPPY, ease: EASE.OUT_STRONG },
  DISCLOSURE_CONTENT_OUT: { duration: DURATION.MICRO, ease: EASE.OUT_STRONG },
  REDUCED_FADE: { duration: DURATION.MICRO, ease: EASE.ENTER },
} as const satisfies Record<string, Transition>;

export interface DisclosureMotionConfig {
  container: {
    initial: TargetAndTransition;
    animate: TargetAndTransition;
    exit: TargetAndTransition;
  };
  content: {
    initial: TargetAndTransition;
    animate: TargetAndTransition;
    exit: TargetAndTransition;
  };
}

export function getDisclosureMotionProps(reduced: boolean | null): DisclosureMotionConfig {
  if (reduced) {
    return {
      container: {
        initial: { height: "auto" },
        animate: {
          height: "auto",
          transition: reducedMotionTransition(true, TRANSITION.DISCLOSURE_OPEN),
        },
        exit: {
          height: "auto",
          transition: reducedMotionTransition(true, TRANSITION.DISCLOSURE_CLOSE),
        },
      },
      content: {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: TRANSITION.REDUCED_FADE },
        exit: { opacity: 0, transition: TRANSITION.REDUCED_FADE },
      },
    };
  }

  return {
    container: {
      initial: { height: 0 },
      animate: { height: "auto", transition: TRANSITION.DISCLOSURE_OPEN },
      exit: { height: 0, transition: TRANSITION.DISCLOSURE_CLOSE },
    },
    content: {
      initial: { opacity: 0, transform: "translateY(-6px)" },
      animate: {
        opacity: 1,
        transform: "translateY(0px)",
        transition: TRANSITION.DISCLOSURE_CONTENT_IN,
      },
      exit: {
        opacity: 0,
        transform: "translateY(-4px)",
        transition: TRANSITION.DISCLOSURE_CONTENT_OUT,
      },
    },
  };
}
```

#### 6.3 `ThinkingBlock` DOM & Motion Architecture (`src/app/features/chat/components/BubbleHelpers.tsx`)

```tsx
function formatThinkingHeaderLabel(
  t: (key: string) => string,
  stats?: ThinkingStatsSnapshot | null
): string {
  if (!stats) {
    return t("thinkingProcess") || "Thinking Process";
  }
  const template = stats.live ? t("thinkingLiveStats") : t("thinkingDoneStats");
  return template
    .replace("{tokens}", stats.tokens.toLocaleString())
    .replace("{seconds}", formatThinkingDuration(stats.elapsedMs));
}

function ThinkingTriggerButton({
  isCollapsed,
  panelId,
  headerLabel,
  onToggle,
}: {
  isCollapsed: boolean;
  panelId: string;
  headerLabel: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!isCollapsed}
      aria-controls={!isCollapsed ? panelId : undefined}
      className={cn(
        "inline-flex items-center gap-2 max-w-full rounded-full border border-(--line) px-3 py-1.5 text-xs font-medium cursor-pointer",
        "transition-[background-color,color,border-color,scale,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
        "pointer-fine:hover:text-(--text) pointer-fine:hover:bg-(--raised-hover)",
        "active:scale-[0.97] motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100",
        "focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
        isCollapsed ? "bg-(--raised) text-(--muted)" : "bg-(--raised-hover) text-(--text)"
      )}
    >
      <Brain aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">{headerLabel}</span>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "w-3.5 h-3.5 shrink-0 origin-center transition-[rotate,transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
          isCollapsed ? "-rotate-90 opacity-60" : "rotate-0 opacity-85"
        )}
      />
    </button>
  );
}

function ThinkingPanel({
  panelId,
  content,
  contentRef,
  motionConfig,
}: {
  panelId: string;
  content: string;
  contentRef: React.RefObject<HTMLDivElement | null>;
  motionConfig: DisclosureMotionConfig;
}) {
  return (
    <motion.div
      initial={motionConfig.container.initial}
      animate={motionConfig.container.animate}
      exit={motionConfig.container.exit}
      className="overflow-hidden"
    >
      <div className="pt-2">
        <motion.div
          initial={motionConfig.content.initial}
          animate={motionConfig.content.animate}
          exit={motionConfig.content.exit}
          className="rounded-xl border border-(--line) bg-(--raised)/60 overflow-hidden"
        >
          <div
            id={panelId}
            ref={contentRef}
            className="px-3.5 py-3 text-sm text-(--muted) font-mono leading-relaxed whitespace-pre-wrap wrap-anywhere max-h-96 overflow-y-auto overflow-x-hidden custom-scrollbar"
          >
            {content}
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

export const ThinkingBlock = React.memo(function ThinkingBlock({
  content,
  t,
  stats,
}: {
  content: string;
  t: (key: string) => string;
  stats?: ThinkingStatsSnapshot | null;
}) {
  const [isCollapsed, setIsCollapsed] = useState(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const shouldReduce = useReducedMotion();

  useEffect(() => {
    if (!isCollapsed && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [content, isCollapsed]);

  const headerLabel = formatThinkingHeaderLabel(t, stats);
  const disclosureMotion = getDisclosureMotionProps(shouldReduce);

  return (
    <div className="mb-4 w-full min-w-0">
      <ThinkingTriggerButton
        isCollapsed={isCollapsed}
        panelId={panelId}
        headerLabel={headerLabel}
        onToggle={() => setIsCollapsed((prev) => !prev)}
      />
      <AnimatePresence initial={false}>
        {!isCollapsed && (
          <ThinkingPanel
            key="thinking-panel"
            panelId={panelId}
            content={content}
            contentRef={contentRef}
            motionConfig={disclosureMotion}
          />
        )}
      </AnimatePresence>
    </div>
  );
});
```

- **Kiểm tra độ dài & modularity**: `formatThinkingHeaderLabel` = 12 dòng; `ThinkingTriggerButton` = 36 dòng (`< 50`); `ThinkingPanel` = 36 dòng (`< 50`); `ThinkingBlock` = 44 dòng (`< 50` dòng theo `.agents/rules/01-coding.md`); tổng `BubbleHelpers.tsx` ~210 dòng (trong vùng mục tiêu 150–400 dòng); `motion.ts` ~98 dòng (`<= 400` dòng).
- **Kiểm tra interruption khi bấm nhanh**:
  - `setIsCollapsed((prev) => !prev)` dùng functional updater chống stale state.
  - Child trực tiếp của `<AnimatePresence initial={false}>` (`<ThinkingPanel key="thinking-panel" />` render `<motion.div>` làm root) mang `key="thinking-panel"` cố định -> khi user bấm mở lại giữa chừng lúc đang đóng (ví dụ tại 60ms), Framer Motion hủy `exit` và retarget liền mạch từ độ cao/opacity/transform hiện tại về trạng thái mở.
  - Chevron và pill button dùng CSS transition bao gồm đúng thuộc tính độc lập của Tailwind v4 (`transition-[rotate,transform,opacity]` và `transition-[background-color,color,border-color,scale,transform]`), tự động đảo chiều tức thì không cần reset frame.

---

### 7. Các Bước Thực Hiện Tuần Tự

- [x] **Bước 1 — Mở rộng Motion Presets & Helper (`src/lib/utils/motion.ts` + `motion.test.ts`)**:
  - Thêm `DURATION.MICRO`, `EASE.OUT_STRONG`, `TRANSITION.DISCLOSURE_OPEN`, `DISCLOSURE_CLOSE`, `DISCLOSURE_CONTENT_IN`, `DISCLOSURE_CONTENT_OUT`, `REDUCED_FADE`, interface `DisclosureMotionConfig`, và `getDisclosureMotionProps(reduced)` vào `src/lib/utils/motion.ts` (giữ nguyên toàn bộ hằng số cũ).
  - Thêm unit tests vào `src/lib/utils/motion.test.ts` kiểm tra đủ TC-01 & Negative Probe 1.
  - Chạy `npm run type-check; npx vitest run src/lib/utils/motion.test.ts --reporter=dot`.
- [x] **Bước 2 — Tái cấu trúc `ThinkingBlock` (`src/app/features/chat/components/BubbleHelpers.tsx` + `BubbleHelpers.test.tsx`)**:
  - Import `useId` từ `"react"`, `cn` từ `"@/lib/utils/cn"`, và `getDisclosureMotionProps` từ `"@/lib/utils/motion"` (xóa import `TRANSITION` không còn dùng trong `BubbleHelpers.tsx` để sạch ESLint `no-unused-vars`).
  - Tách `formatThinkingHeaderLabel`, `ThinkingTriggerButton`, `ThinkingPanel` và cập nhật `ThinkingBlock` đúng theo §6.3.
  - Cập nhật `src/app/features/chat/components/BubbleHelpers.test.tsx` (Loại C + thêm test cases TC-02..TC-05).
  - Chạy `npm run type-check; npx vitest run src/app/features/chat/components/BubbleHelpers.test.tsx src/app/features/chat/components/ChatBubble.test.tsx --reporter=dot`.
- [x] **Bước 3 — Full Verification Suite & ESLint Wiring Probe**:
  - Chạy `npx eslint --print-config src/app/features/chat/components/BubbleHelpers.tsx` xác nhận 4 rule `vikini-design/*` ở mức `error`.
  - Chạy `npm run type-check; npm run lint; npm run test:run` (0 lỗi, 0 warning, 100% tests pass).
- [x] **Bước 4 — Visual QA Gate (Playwright qua `scripts/visual-qa-runner.mjs`)**:
  - Viết script scratch ngoài git (`~/.gemini/antigravity/brain/<id>/scratch/visual-qa-thinking-block.mjs`), mock auth/API theo `tests/e2e/helpers/*` với tin nhắn assistant chứa `<thought>` nhiều đoạn + URL dài 180+ ký tự + `thinkingStats`.
  - Chạy `node scripts/visual-qa-runner.mjs --script <scratch-path>/visual-qa-thinking-block.mjs`.
  - Kiểm tra automated probes (Pill Geometry Stability `<= 1px`, Chevron Left Stability `<= 1px`, `scrollWidth <= innerWidth`, `prefers-reduced-motion`, `axe-core`) và chụp ảnh Desktop `1440×900` + Mobile `375×812` × Dark & Light ở các trạng thái collapsed, mid-transition (~80ms expand & collapse), expanded, và long URL.
  - Gọi `read_file` đọc trực tiếp từng ảnh `.png` kiểm chứng bằng mắt; sửa nếu phát hiện bất kỳ lỗi thị giác nào và chụp lại.
- [x] **Bước 5 — Living Docs**:
  - Cập nhật `docs/CHANGELOG.md` ghi nhận sửa lỗi animation `ThinkingBlock`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID        | Thành phần / Luồng                                            | Input / Trạng thái                                                                                                                                              | Output / Hành vi bắt buộc (Pass Criteria)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Failure Modes & Boundary Conditions (Chống Specification Gaming)                                                                                                                                                                                |
| --------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- | ---------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **TC-01** | `src/lib/utils/motion.ts` (`getDisclosureMotionProps`)        | `reduced = false`, `reduced = null`, `reduced = true`; kiểm tra toàn bộ `DURATION`, `EASE`, `TRANSITION` cũ và mới                                              | (a) Mọi hằng số cũ giữ nguyên giá trị (`TRANSITION.COLLAPSE` không đổi). (b) `DISCLOSURE_OPEN.duration === 0.25`, `DISCLOSURE_CLOSE.duration === 0.20`, `DISCLOSURE_CONTENT_IN.duration === 0.20`, `DISCLOSURE_CONTENT_OUT.duration === 0.12`, `REDUCED_FADE.duration === 0.12` (tất cả `< 0.3`, bất đối xứng `close < open` và `contentOut < close`). (c) Khi `reduced` là `false`/`null`: `container` animate `height: 0 <-> "auto"`, `content` dùng chuỗi GPU `transform: "translateY(-6px)" -> "translateY(0px)" -> "translateY(-4px)"` và **không** có key `y`/`x`/`scale`. (d) Khi `reduced === true`: `container` giữ `height: "auto"` với `transition.duration === 0`, `content` chỉ animate `opacity` (`0 -> 1 -> 0`) với `TRANSITION.REDUCED_FADE` và **không** có thuộc tính `transform`.                          | Không dùng `toBeDefined()` chung chung; kiểm tra tường minh `expect("y" in cfg.content.initial).toBe(false)` và `expect("transform" in reducedCfg.content.initial).toBe(false)` để chống shorthand rAF hoặc rò rỉ transform khi reduced motion. |
| **TC-02** | `ThinkingBlock` — Decoupled Geometry & Visual Tokens          | Render `<ThinkingBlock content="..." t={mockT} />`, đo class ở trạng thái đóng, click mở, click đóng lại                                                        | Wrapper ngoài **luôn** mang `w-full min-w-0 mb-4` và **không bao giờ** mang `w-fit`, `rounded-full`, `rounded-xl`, `border`, hay `bg-(--raised)`. Nút `<button>` **luôn** mang `inline-flex max-w-full rounded-full border border-(--line) transition-[background-color,color,border-color,scale,transform] active:scale-[0.97] motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100 pointer-fine:hover:text-(--text) pointer-fine:hover:bg-(--raised-hover) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none`, không mang `w-full`, không dùng `transition-all`. Đóng: `bg-(--raised) text-(--muted)`; mở: `bg-(--raised-hover) text-(--text)`. Card mở nằm bên trong `<div className="pt-2">` với `rounded-xl border border-(--line) bg-(--raised)/60`. | Phải kiểm tra cả phủ định (`not.toHaveClass("w-fit", "rounded-full", "rounded-xl")` trên wrapper; `not.toHaveClass("w-full", "transition-all")` trên trigger) để chống regression quay lại wrapper morphing.                                    |
| **TC-03** | `ThinkingBlock` — CSS Chevron & WAI-ARIA Disclosure           | Trạng thái đóng (`aria-expanded="false"`) -> click mở (`aria-expanded="true"`) -> click đóng                                                                    | Chevron `<svg>` nằm trực tiếp trong `<button>` (không bọc `<motion.div>` có `ml-auto`), mang `aria-hidden="true"`, `origin-center`, `transition-[rotate,transform,opacity]`, `motion-reduce:transition-opacity`; chuyển `-rotate-90 opacity-60` (đóng) <-> `rotate-0 opacity-85` (mở). Khi đóng: nút **không** có thuộc tính `aria-controls`; khi mở: `aria-controls` khớp chính xác `id` của khối nội dung đang hiển thị.                                                                                                                                                                                                                                                                                                                                                                                                    | Không để `aria-controls` trỏ tới ID không tồn tại trong DOM khi panel đóng (tránh lỗi `aria-valid-attr-value`); không bỏ sót thuộc tính `rotate` trong `transition-[...]`.                                                                      |
| **TC-04** | `ThinkingBlock` — Reduced Motion, Stats & Streaming           | (a) Giả lập `prefers-reduced-motion: reduce`; (b) Truyền `stats={{ tokens: 1234, elapsedMs: 3450, live: true/false }}`; (c) Cập nhật prop `content` khi đang mở | (a) Khi `useReducedMotion()` trả `true`, mở/đóng vẫn cập nhật `aria-expanded` và hiển thị nội dung sạch không ném lỗi; trigger giữ `motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100` và chevron giữ `motion-reduce:transition-opacity`. (b) Nhãn hiển thị đúng template `thinkingLiveStats`/`thinkingDoneStats` kèm `truncate`. (c) Khi `content` tăng lúc đang mở, `contentRef.current.scrollTop === contentRef.current.scrollHeight`.                                                                                                                                                                                                                                                                                                                                         | Kiểm tra cả fallback `"Thinking Process"` khi `t("thinkingProcess")` trả chuỗi rỗng.                                                                                                                                                            |
| **TC-05** | `ThinkingBlock` — TC-UB-07 Long Unbroken URL Overflow         | `content` chứa URL dài 180+ ký tự không có khoảng trắng                                                                                                         | Panel nội dung giữ đủ `whitespace-pre-wrap wrap-anywhere max-h-96 overflow-y-auto overflow-x-hidden custom-scrollbar` và `text-(--muted)` (không legacy tokens); wrapper giữ `w-full min-w-0`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Cấm xóa hoặc nới lỏng bất kỳ class chống tràn nào của TC-UB-07.                                                                                                                                                                                 |
| **TC-06** | Visual QA Gate — Live Browser Geometry, Mid-Transition & A11y | Playwright qua `scripts/visual-qa-runner.mjs`: Desktop `1440×900` & Mobile `375×812` × Dark (`than`, `hoanghon`) & Light (`than`, `hoanghon`)                   | (a) `pillBtn.getBoundingClientRect()` giữ `                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | deltaWidth                                                                                                                                                                                                                                      | <= 1px`, ` | deltaHeight | <= 1px`, ` | deltaLeft | <= 1px`và`borderRadius === "9999px"`xuyên suốt đóng -> mid-expand (~80ms) -> mở -> mid-collapse (~80ms);`getComputedStyle(pillBtn).transitionProperty`chứa`"scale"`. (b) `chevron.getBoundingClientRect().left`giữ` | deltaLeft | <= 1px`và`getComputedStyle(chevron).transitionProperty`chứa`"rotate"`. (c) `scrollWidth <= innerWidth`ở cả Desktop & Mobile kể cả URL 180+ ký tự & nhãn`stats`dài. (d) Khi`emulateMedia({ reducedMotion: "reduce" })`: `getComputedStyle(pillBtn).transitionProperty`chứa`"background-color"`và **không** chứa`"scale"`hay`"transform"`; `getComputedStyle(chevron).transitionProperty === "opacity"`(**không** chứa`"rotate"`hay`"transform"`). (e) `axe-core`0 vi phạm`button-name`/`aria-valid-attr-value`/`color-contrast`. (f) Đọc từng ảnh `.png`bằng`read_file` xác nhận thị giác không có bóp chữ, không biến dạng con nhộng, không nhấp nháy, đủ tương phản. | Cấm chỉ chạy DOM test mà bỏ qua ảnh chụp mid-transition hoặc bỏ qua `read_file` soi ảnh thực tế. |

> **Phân loại cập nhật test hiện hữu (Loại C — Approved Spec Change theo `.agents/rules/02-quality.md`)**:
> Chỉ cập nhật các assertion cũ trong `src/app/features/chat/components/BubbleHelpers.test.tsx` gắn với thiết kế wrapper morphing bị lỗi (dòng 63 `active:scale-[0.98]`, dòng 67 `hover:text-(--text)`, dòng 95-109 TC-06 wrapper `w-fit rounded-full <-> w-full rounded-xl`, dòng 127-132 wrapper của TC-UB-07) để khớp chính xác Test Contract TC-02..TC-05; **cấm** xóa `expect()` hay hạ chuẩn matcher.

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Co-Located Unit Tests

- Cập nhật:
  - `src/lib/utils/motion.test.ts` (co-located cạnh `src/lib/utils/motion.ts`)
  - `src/app/features/chat/components/BubbleHelpers.test.tsx` (co-located cạnh `src/app/features/chat/components/BubbleHelpers.tsx`)
- Regression suite chạy kèm (không sửa):
  - `src/app/features/chat/components/ChatBubble.test.tsx`

#### 9.2 Lệnh Xác Minh Chuẩn (Windows PowerShell 5.1 — dùng `;`)

1. **Targeted unit tests**:
   ```powershell
   npx vitest run src/lib/utils/motion.test.ts src/app/features/chat/components/BubbleHelpers.test.tsx src/app/features/chat/components/ChatBubble.test.tsx --reporter=dot
   ```
2. **Full verification gate**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run
   ```
3. **Playwright Visual QA Gate (Bắt buộc cho UI/CSS — `.agents/rules/03-ui.md:121-128`)**:

   ```powershell
   node scripts/visual-qa-runner.mjs --script <scratch-path>/visual-qa-thinking-block.mjs
   ```

   - Ảnh chụp bắt buộc lưu ngoài git (`~/.gemini/antigravity/brain/<id>/scratch/`):
     - `desktop-1440-than-dark-collapsed.png`, `desktop-1440-than-dark-mid-expand.png`, `desktop-1440-than-dark-expanded.png`, `desktop-1440-than-dark-mid-collapse.png`
     - `desktop-1440-hoanghon-dark-expanded.png`, `desktop-1440-hoanghon-light-expanded.png`, `desktop-1440-than-light-collapsed.png`, `desktop-1440-than-light-expanded.png`
     - `mobile-375-than-dark-collapsed.png`, `mobile-375-than-dark-expanded-long-url.png`, `mobile-375-hoanghon-light-expanded-long-url.png`
   - Gọi `read_file` đọc trực tiếp từng ảnh `.png` để tự kiểm tra bố cục, không bóp chữ/con nhộng lúc đóng, độ tương phản Dark/Light, và ngắt dòng URL dài.

#### 9.3 Wiring Probes & Negative Probes (`.agents/agents/reviewer/evidence-bar.md` §4.5.3)

- **Wiring Probe 1 — ESLint Design Guards (`vikini-design/*`)**:
  - Chạy `npx eslint --print-config src/app/features/chat/components/BubbleHelpers.tsx` xác nhận 4 rule `vikini-design/no-raw-tailwind-colors`, `vikini-design/no-legacy-tokens`, `vikini-design/no-sub-12px-text`, `vikini-design/no-uppercase` đều ở mức `[2]` (`error`).
- **Wiring Probe 2 — TypeScript Strict Mode**:
  - `npm run type-check` xác nhận `TargetAndTransition` và `DisclosureMotionConfig` tương thích nghiêm ngặt, không dùng `any`.
- **Negative Probe 1 — Chống Framer Motion Main-Thread Shorthand & Sai Asymmetric Timing (`motion.test.ts`)**:
  - Assert `"y" in config.content.initial === false`, `"x" in config.content.initial === false`, `"scale" in config.content.initial === false` (bắt buộc dùng chuỗi `transform` đầy đủ cho GPU); assert `DISCLOSURE_CLOSE.duration < DISCLOSURE_OPEN.duration` và `DISCLOSURE_CONTENT_OUT.duration < DISCLOSURE_CLOSE.duration`; khi `reduced === true`, assert `"transform" in config.content.initial === false` và `config.container.animate.transition.duration === 0`.
- **Negative Probe 2 — Chống Regression Wrapper Morphing, `transition-all`, và Dangling `aria-controls` (`BubbleHelpers.test.tsx`)**:
  - Assert wrapper ngoài **không** chứa `w-fit`, `rounded-full`, `rounded-xl`; trigger `<button>` **không** chứa `w-full`, `transition-all`, `active:scale-[0.98]`; chevron **không** chứa `ml-auto`; khi `isCollapsed === true`, `button.getAttribute("aria-controls")` là `null`.
- **Negative Probe 3 — Live Browser Mid-Transition Geometry, Tailwind v4 `scale`/`rotate` Transitions & Reduced-Motion Probe (Playwright Visual QA)**:
  - Đo `getBoundingClientRect()` của `pillBtn` ở `t=0ms` (đóng), `t=80ms` (đang mở), `t=350ms` (đã mở), và `t=80ms` sau click đóng: thất bại ngay nếu `|deltaWidth| > 1px` hoặc `|deltaHeight| > 1px` hoặc `chevron` dịch ngang `> 1px`.
  - Ở chế độ motion mặc định: xác nhận `getComputedStyle(pillBtn).transitionProperty` chứa `"scale"` và `getComputedStyle(chevron).transitionProperty` chứa `"rotate"` (chứng minh Tailwind v4 individual transform properties thực sự được chuyển tiếp).
  - Bật `page.emulateMedia({ reducedMotion: "reduce" })`: xác nhận `getComputedStyle(pillBtn).transitionProperty` chứa `"background-color"` và **không** chứa `"scale"` hay `"transform"`, `getComputedStyle(chevron).transitionProperty === "opacity"` (**không** chứa `"rotate"` hay `"transform"`), và `axe-core` trả `0` vi phạm.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro                                                                                              | Mức độ         | Technical Control & Dẫn chứng (`[SRC]` / Probe)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1 — Phá vỡ các component khác dùng chung `TRANSITION.COLLAPSE` trong `motion.ts`**               | **Cao**        | Giữ nguyên 100% giá trị `DURATION.FAST..AMBIENT_*`, `EASE.ENTER..SPRING_SOFT`, và `TRANSITION.COLLAPSE` (`[SRC]` `src/lib/utils/motion.ts:4-37`, `src/app/features/chat/components/FilePreviewArea.tsx:106,141`, `src/app/features/sidebar/components/SidebarSection.tsx:97`); chỉ thêm preset mới (`DISCLOSURE_*`, `REDUCED_FADE`) và khóa bằng `src/lib/utils/motion.test.ts:5-34`.                                                                                                                                                                                                                                                    |
| **R2 — Lệch nhịp unmount của 2 `motion.div` lồng nhau trong `AnimatePresence` hoặc bấm đúp nhanh**  | **Trung bình** | Framer Motion `AnimatePresence` đợi mọi `motion` con hoàn tất `exit` trước khi unmount (`[SRC]` `node_modules/framer-motion/dist/types/index.d.ts:122-124`); đặt `key="thinking-panel"` cố định trên child trực tiếp của `AnimatePresence` để bấm mở lại giữa chừng hủy `exit` và retarget liền mạch; `content` exit (`120ms`) kết thúc sớm hơn `container` exit (`200ms`) nên không bị mất chữ đột ngột (kiểm chứng qua Negative Probe 1 & Visual QA mid-collapse).                                                                                                                                                                     |
| **R3 — Giật `8px` ở đầu/cuối hoạt ảnh `height: 0 <-> "auto"` do margin/padding đặt sai chỗ**        | **Trung bình** | Lớp `<motion.div>` animate `height` chỉ mang `className="overflow-hidden"` (không margin, không padding, không border); toàn bộ khoảng cách `pt-2` nằm trong `<div className="pt-2">` bên trong để được đo trọn trong `height: "auto"` (kiểm chứng bằng TC-02 & Negative Probe 3 mid-transition screenshots).                                                                                                                                                                                                                                                                                                                            |
| **R4 — Dính trạng thái `:hover` trên thiết bị chạm hoặc gây khó chịu cho người bật Reduced Motion** | **Trung bình** | Gắn `pointer-fine:hover:*` (`@media (pointer: fine)` + `@media (hover: hover)` gốc của Tailwind v4, `[SRC]` `node_modules/tailwindcss/package.json:3`); nối `useReducedMotion()` (`[SRC]` `node_modules/framer-motion/dist/types/index.d.ts:979`) vào `getDisclosureMotionProps(shouldReduce)`, đồng thời tách chuyển tiếp màu/opacity khỏi chuyển động (`motion-reduce:transition-[background-color,color,border-color] motion-reduce:active:scale-100` trên pill và `motion-reduce:transition-opacity` trên chevron, tương thích `[SRC]` `src/app/styles/themes/_shared/utilities.css:148-182`; kiểm chứng bằng Negative Probe 1 & 3). |
| **R5 — Tràn ngang trên Mobile `375px` khi nhãn `stats` dài hoặc nội dung chứa URL dài không ngắt**  | **Trung bình** | Wrapper ngoài giữ `w-full min-w-0`, pill giữ `max-w-full` với `<span className="truncate">` và icon `shrink-0`; vùng nội dung giữ đủ `whitespace-pre-wrap wrap-anywhere max-h-96 overflow-y-auto overflow-x-hidden` (`[SRC]` `src/app/features/chat/components/BubbleHelpers.tsx:118`, TC-05 & Visual QA Mobile `375×812`).                                                                                                                                                                                                                                                                                                              |

---

## Audit History

<!-- @reviewer appends ### Audit Run [X] below -->

### Audit Run 1

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-thinking-block-animation-polish.md` (exit 0):
  ```text
  [PASS] SECTIONS 7/7
  [PASS] LINE_REF (52/52 references valid)
  [INFO] CRITIC_REQUIRED no
  [INFO] CRITIC_FLOOR skipped (no audit run)
  VERIFY_PLAN: PASS (0 failures, 0 warnings)
  ```
- Kiểm chứng lỗi cũ: `N/A` (Revision 1 — lượt thẩm định đầu tiên).

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                    | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------- | ------- | -------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MAJOR] | `node_modules/tailwindcss/package.json:3`                      | [SRC], [URL] | Tailwind CSS v4 (`4.1.18`) biên dịch `active:scale-[0.97]` thành thuộc tính CSS độc lập `scale` và `-rotate-90`/`rotate-0` thành `rotate` (không ghi vào `transform`). Khác với `transition-transform` dựng sẵn (`src/app/features/sidebar/components/SidebarSection.tsx:84`), cú pháp tùy ý `transition-[background-color,color,border-color,transform]` trên nút pill và `transition-[transform,opacity]` trên `<ChevronDown>` không bao gồm `scale` và `rotate`, khiến cả hiệu ứng co nhấn pill lẫn xoay chevron nhảy cứng 0ms không có chuyển tiếp. Cần đổi sang `transition-[background-color,color,border-color,scale]` (hoặc kèm `transform,scale`) và `transition-[rotate,opacity]` (hoặc kèm `transform,rotate,opacity`), đồng thời xác minh `getComputedStyle(el).transitionProperty` chứa `scale`/`rotate` trong TC-06 & Negative Probe 3. |
| 2   | DEFECT         | [MAJOR] | `src/app/styles/themes/_shared/utilities.css:148-182`          | [SRC], [URL] | `motion-reduce:transition-none` trong Tailwind CSS v4 chỉ đặt `transition-property: none;`, không đặt `transition-duration: 0s;` (`duration-150` vẫn giữ `"0.15s"`, `duration-200` vẫn giữ `"0.2s"`). Khối `@media (prefers-reduced-motion: reduce)` tại `src/app/styles/themes/_shared/utilities.css:148-182` cũng không ghi đè `transition-duration` toàn cục. Vì vậy assertion `getComputedStyle(pillBtn).transitionDuration === "0s"` tại TC-06(d) và Negative Probe 3 sẽ thất bại tất định khi chạy Visual QA. Cần sửa probe kiểm tra `transitionProperty === "none"` (hoặc bổ sung `motion-reduce:duration-0` vào pill & chevron nếu giữ assertion `"0s"`), và làm rõ liệu pill/chevron có cần giữ chuyển tiếp màu/opacity dịu nhẹ theo chuẩn `review-animations` mục 8 hay tắt hẳn.                                                            |
| 3   | DEFECT         | [MINOR] | `src/app/features/chat/components/BubbleHelpers.tsx:57-127`    | [SRC]        | Kế hoạch ước lượng `ThinkingBlock` ~48 dòng (`< 50` dòng), nhưng code sketch §6.3 dài 83 dòng (thân hàm 73 dòng). Vẫn dưới Hard Max 100 dòng của `.agents/rules/01-coding.md:106` nên không chặn, cần cập nhật số liệu chính xác hoặc tách sub-helper nếu muốn giữ `< 50` dòng.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 4   | RISK_DISMISSED | [MINOR] | `node_modules/tailwind-merge/dist/bundle-mjs.mjs:520-547`      | [SRC]        | Đã kiểm tra `isArbitraryVariable` và `isArbitraryVariableLength` trong `tailwind-merge@3.4.0` dùng bởi `src/lib/utils/cn.ts:1-6`: `text-(--muted)` không bị nhầm với `font-size` (`shouldMatchNoLabel = false`) nên `cn("text-xs", "text-(--muted)")` giữ nguyên cả hai lớp, khớp thực tế tại `src/app/features/chat/components/ComposerChip.tsx:24-31`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 5   | RISK_DISMISSED | [MINOR] | `src/app/features/chat/components/ChatBubble.test.tsx:174-226` | [SRC], [CMD] | `git grep` xác nhận `src/app/features/chat/components/ChatBubble.tsx:309` là consumer duy nhất của `ThinkingBlock`; `ChatBubble.test.tsx` chỉ query nút theo role/name và bấm mở kiểm tra nội dung nên không bị vỡ. Các preset cũ của `src/lib/utils/motion.ts:4-37` (`TRANSITION.COLLAPSE` tại `FilePreviewArea.tsx:106,141` và `SidebarSection.tsx:97`) được bảo toàn. Ghi chú: `ChatBubble.tsx:305` có `overflow-hidden` có sẵn trước đó có thể cắt nhẹ viền trên/trái `focus-visible:ring-2`, không phải hồi quy của kế hoạch.                                                                                                                                                                                                                                                                                                                    |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng   | Chi tiết                                                                                                                                                                                                                                                                                   |
| ---------------------------------------- | ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan Completeness Gate (7/7 mục)         | PASS    | [CMD]        | `node scripts/verify-plan.mjs` pass 7/7 mục, 52/52 `LINE_REF` hợp lệ, ánh xạ đủ `emil-design-eng` và `review-animations`.                                                                                                                                                                  |
| S1: Cold-start & Build                   | PASS    | [CMD], [SRC] | `npm run type-check` exit 0; `npx eslint --print-config src/app/features/chat/components/BubbleHelpers.tsx` xác nhận 4 rule `vikini-design/*` ở mức `[2]`; `package.json` và `node_modules/{framer-motion,tailwindcss}/package.json` khớp phiên bản.                                       |
| S2: Runner Lifecycle & Teardown          | PASS    | [SRC]        | `tests/setup.ts:7-9` có `afterEach(cleanup)`; `scripts/visual-qa-runner.mjs:1-60` quản lý dừng server; `ThinkingBlock` không tạo timer hay event listener rò rỉ (`BubbleHelpers.tsx:70-74`).                                                                                               |
| S3: Database & Temporal Logic            | N/A     | —            | Task thuần UI client và motion helpers, không chạm Supabase/SQL/migrations.                                                                                                                                                                                                                |
| S4: Cross-Task State Flow                | FAIL    | [SRC], [URL] | Thiếu `scale` và `rotate` trong `transition-[...]` trên Tailwind CSS v4 (`4.1.18`) làm hỏng hoạt ảnh nhấn pill và xoay chevron; đồng thời assertion `transitionDuration === "0s"` trong TC-06(d)/Negative Probe 3 sai lệch với `motion-reduce:transition-none` và `utilities.css:148-182`. |
| S5: Security Boundary & 3-Tier Auth      | N/A     | —            | Không chạm API routes, `*.server.ts`, NextAuth, RLS hay Upstash Redis.                                                                                                                                                                                                                     |
| S6: External Resilience & Serverless Cap | N/A     | —            | Không gọi LLM/API ngoài hoặc định nghĩa serverless route.                                                                                                                                                                                                                                  |
| Domain: Motion Craft, Tokens & Bilingual | FAIL    | [SRC], [URL] | Đạt chuẩn token Vikini 3.0 (`base.css:79-116`, `than.css:6-34`), không thêm chuỗi UI mới (song ngữ N/A), nhưng lỗi thiếu `scale`/`rotate` trong `transition-[...]` vi phạm trực tiếp mục tiêu chuyển tiếp của `emil-design-eng` & `review-animations`.                                     |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines**:
  - **Trục 1 — Đồng thời (Rapid double-click toggle trên `ThinkingBlock`)**:
    - Cơ chế: `AnimatePresence` + `key="thinking-panel"` + CSS transitions trên pill/chevron.
    - T1: Người dùng bấm mở `ThinkingBlock` (`isCollapsed: true -> false`), `container` bắt đầu mở `height` (250ms), `content` chạy `opacity` + `translateY` (200ms) | T2: Tại `t=60ms` người dùng bấm đóng rồi tại `t=100ms` bấm mở lại | T3: `setIsCollapsed((prev) => !prev)` cập nhật tuần tự; `AnimatePresence` giữ `key="thinking-panel"` nên hủy `exit` và retarget `height`/`opacity`/`transform` của panel liên tục (`[SRC]` `node_modules/framer-motion/dist/types/index.d.ts:122-124`), nhưng trên Tailwind v4 chevron dùng `transition-[transform,opacity]` thiếu `rotate` nên nhảy góc tức thời 0ms thay vì đảo chiều theo đường cong.
    - Kết cục: Panel retarget an toàn, chevron & pill press mất chuyển tiếp -> Lỗi `[MAJOR]` (Finding #1).
  - **Trục 2 — Khoảng trống check→use (TOCTOU)**: `N/A` — Không có biên kiểm tra quyền, SSRF, hoặc quota check-then-act.
  - **Trục 3 — Thất bại giữa chừng & cleanup**: `N/A` — Không có SSE stream hay tài nguyên bất đồng bộ nền cần abort cleanup.
  - **Trục 4 — Môi trường serverless**: `N/A` — Chỉ sửa client component (`"use client"`) và pure motion utility.
- **Commands Executed (Allowlist Read-Only)**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-17-thinking-block-animation-polish.md` (exit 0 — `VERIFY_PLAN: PASS`)
  - `npm run type-check` (exit 0)
  - `npx vitest run src/lib/utils/motion.test.ts src/app/features/chat/components/BubbleHelpers.test.tsx src/app/features/chat/components/ChatBubble.test.tsx --reporter=dot` (exit 0 — 3 files, 39 tests passed)
  - `git grep -n "ThinkingBlock" src/ tests/` (exit 0)
  - `git grep -n "TRANSITION\.COLLAPSE" src/` (exit 0)
  - `git grep -n "pointer-fine" src/` (exit 1 — 0 matches)
  - `git grep -n "custom-variant" src/` (exit 1 — 0 matches)
  - `git grep -n "tailwindcss" src/` (exit 0 — `src/app/globals.css:6`)
  - `git grep -n "prefers-reduced-motion" src/` (exit 0)
  - `git grep -n "useReducedMotion" src/ tests/` (exit 0)
  - `npx eslint --print-config src/app/features/chat/components/BubbleHelpers.tsx` (exit 0 — xác nhận 4 rule `vikini-design/*` ở mức `[2]`)

#### 4. Kết Luận

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: gemini]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-thinking-block-animation-polish.md` (exit 0):
  ```text
  [PASS] SECTIONS 7/7
  [PASS] LINE_REF (53/53 references valid)
  [INFO] CRITIC_REQUIRED no
  [PASS] CRITIC_FLOOR 5 findings with valid file:line
  VERIFY_PLAN: PASS (0 failures, 0 warnings)
  ```
- Bảng kiểm chứng lỗi cũ từ Audit Run 1:

| # (Run 1)   | Mô tả lỗi cũ                                                                               | Trạng thái | Bằng chứng đối chiếu                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 `[MAJOR]` | Bỏ sót thuộc tính độc lập `scale` và `rotate` của Tailwind CSS v4 trong `transition-[...]` | **ĐÃ SỬA** | `[SRC]` `node_modules/tailwindcss/package.json:3`, `[URL]` https://tailwindcss.com/docs/transition-property — Revision 2 dùng `transition-[background-color,color,border-color,scale,transform]` trên `ThinkingTriggerButton` và `transition-[rotate,transform,opacity]` trên `<ChevronDown>`, kèm kiểm chứng `getComputedStyle(el).transitionProperty` chứa `"scale"` / `"rotate"` tại TC-06 & Negative Probe 3.     |
| 2 `[MAJOR]` | Mâu thuẫn giữa `motion-reduce:transition-none` và assertion `transitionDuration === "0s"`  | **ĐÃ SỬA** | `[SRC]` `src/app/styles/themes/_shared/utilities.css:148-182` — Revision 2 chuyển sang `motion-reduce:transition-[background-color,color,border-color]` + `motion-reduce:active:scale-100` (pill) và `motion-reduce:transition-opacity` (chevron), đồng bộ TC-06(d) & Negative Probe 3 kiểm tra `transitionProperty` (giữ màu/opacity dịu nhẹ, bỏ `scale`/`rotate`/`transform` đúng chuẩn `review-animations` mục 8). |
| 3 `[MINOR]` | Ước lượng độ dài hàm `ThinkingBlock` chưa khớp code sketch (83 dòng vs ~48 dòng)           | **ĐÃ SỬA** | `[SRC]` `.agents/rules/01-coding.md:106` — Revision 2 tách thành `formatThinkingHeaderLabel` (12 dòng), `ThinkingTriggerButton` (38 dòng), `ThinkingPanel` (37 dòng), `ThinkingBlock` (45 dòng), mọi hàm đều `< 50` dòng.                                                                                                                                                                                             |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                | Bằng chứng   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------- | ------- | ---------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `src/app/features/chat/components/BubbleHelpers.tsx:13`    | [SRC], [CMD] | Bước 2 nêu import `getDisclosureMotionProps` từ `"@/lib/utils/motion"` nhưng chưa liệt kê kèm `type DisclosureMotionConfig` dùng cho `ThinkingPanel`; do `eslint --print-config` cấu hình `no-duplicate-imports` mức `[2]` với `allowSeparateTypeImports: false`, khi triển khai cần gộp chung vào một dòng `import { DURATION, EASE, getDisclosureMotionProps, reducedMotionTransition, type DisclosureMotionConfig } from "@/lib/utils/motion";`.               |
| 2   | RISK_DISMISSED | [MINOR] | `node_modules/framer-motion/dist/types/index.d.ts:95-128`  | [SRC]        | Kiểm tra việc đặt `<ThinkingPanel key="thinking-panel" />` làm child trực tiếp của `<AnimatePresence initial={false}>`: do dùng chế độ mặc định (`mode="sync"`, không dùng `mode="popLayout"`), `AnimatePresence` cấp `PresenceContext` xuống cây con để cả hai `<motion.div>` chạy hết `exit` trước khi unmount mà không cần `forwardRef`.                                                                                                                       |
| 3   | RISK_DISMISSED | [MINOR] | `node_modules/tailwind-merge/dist/bundle-mjs.mjs:398-405`  | [SRC]        | Kiểm tra `mergeClassList` của `tailwind-merge@3.4.0` (`src/lib/utils/cn.ts:1-6`): lớp gốc (`variantModifier = ""`) và lớp biến thể `motion-reduce:*` (`variantModifier = "motion-reduce"`) có `classId` tách biệt nên `cn()` giữ nguyên cả `transition-[background-color,color,border-color,scale,transform]` + `motion-reduce:transition-[background-color,color,border-color]` và `transition-[rotate,transform,opacity]` + `motion-reduce:transition-opacity`. |
| 4   | RISK_DISMISSED | [MINOR] | `src/app/features/chat/components/BubbleHelpers.tsx:70-74` | [SRC]        | Kiểm tra `useEffect` auto-scroll khi tách `ThinkingPanel` nhận `contentRef: React.RefObject<HTMLDivElement                                                                                                                                                                                                                                                                                                                                                        | null>`(khớp React 19 tại`package.json:78`): khi `isCollapsed`đổi`true -> false`, React gắn `contentRef.current`ở pha commit trước khi chạy`useEffect`, đảm bảo `scrollTop = scrollHeight`thực thi đúng khi mở và khi streaming cập nhật`content`. |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                      | Kết quả | Bằng chứng          | Chi tiết                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------- | ------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7 mục)         | PASS    | [CMD]               | `node scripts/verify-plan.mjs` pass 7/7 mục, 53/53 `LINE_REF` hợp lệ, `CRITIC_REQUIRED no`.                                                                                                                                                                                                                                                                                      |
| S1: Cold-start & Build                   | PASS    | [CMD], [SRC]        | `npm run type-check` exit 0; `npx eslint --print-config src/app/features/chat/components/BubbleHelpers.tsx` xác nhận 4 rule `vikini-design/*` ở mức `[2]`; `package.json` và `node_modules/{framer-motion,tailwindcss}/package.json` khớp phiên bản cài đặt.                                                                                                                     |
| S2: Runner Lifecycle & Teardown          | PASS    | [SRC]               | `tests/setup.ts:7-9` có `afterEach(cleanup)`; `scripts/visual-qa-runner.mjs:1-60` thu hồi server; `ThinkingBlock` không tạo timer hay listener nền (`BubbleHelpers.tsx:70-74`).                                                                                                                                                                                                  |
| S3: Database & Temporal Logic            | N/A     | —                   | Task thuần client UI và motion helpers, không chạm Supabase/SQL/migrations.                                                                                                                                                                                                                                                                                                      |
| S4: Cross-Task State Flow                | PASS    | [SRC], [CMD], [URL] | Đã xác minh props contract duy nhất tại `ChatBubble.tsx:308-314`, không ảnh hưởng `ChatBubble.test.tsx` (baseline 39/39 unit tests pass), `transition-[...]` đã bao gồm `scale`/`rotate` của Tailwind v4 (`4.1.18`), và `motion-reduce:*` khớp `utilities.css:148-182` cùng TC-06(d)/Negative Probe 3.                                                                           |
| S5: Security Boundary & 3-Tier Auth      | N/A     | —                   | Không chạm API routes, `*.server.ts`, NextAuth, RLS hay Upstash Redis.                                                                                                                                                                                                                                                                                                           |
| S6: External Resilience & Serverless Cap | N/A     | —                   | Không gọi LLM/API ngoài hoặc route serverless.                                                                                                                                                                                                                                                                                                                                   |
| Domain: Motion Craft, Tokens & Bilingual | PASS    | [SRC], [URL]        | Đạt đủ chuẩn `emil-design-eng` & `review-animations` (duration `< 300ms`, bất đối xứng `250ms`/`200ms`/`120ms`, GPU full `transform` string, CSS `scale`/`rotate` interruptible, `pointer-fine:hover:*`, `prefers-reduced-motion` giữ màu/opacity và loại bỏ chuyển động); token Vikini 3.0 hợp lệ (`base.css:79-116`, `than.css:6-34`); không thêm chuỗi UI mới (song ngữ N/A). |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines**:
  - **Trục 1 — Đồng thời (Rapid double-click toggle trên `ThinkingBlock`)**:
    - Cơ chế: `AnimatePresence` (`mode="sync"`) + `<ThinkingPanel key="thinking-panel" />` + CSS transitions trên pill/chevron.
    - T1: Người dùng bấm mở `ThinkingBlock` (`isCollapsed: true -> false`), `container` mở `height` (250ms), `content` chạy `opacity` + `transform: translateY` (200ms), chevron xoay `-90deg -> 0deg` qua CSS `rotate` (200ms) | T2: Tại `t=60ms` người dùng bấm đóng rồi tại `t=100ms` bấm mở lại | T3: `setIsCollapsed((prev) => !prev)` cập nhật tuần tự; `AnimatePresence` giữ `key="thinking-panel"` hủy `exit` và retarget `height`/`opacity`/`transform` của panel liên tục (`[SRC]` `node_modules/framer-motion/dist/types/index.d.ts:95-128`); CSS `transition-[rotate,transform,opacity]` và `transition-[background-color,color,border-color,scale,transform]` đảo chiều trực tiếp trên compositor không reset về frame 0.
    - Kết cục: Không kẹt trạng thái, không nhảy hình học pill, không mất chuyển tiếp -> An toàn.
  - **Trục 2 — Khoảng trống check→use (TOCTOU)**: `N/A` — Không có biên kiểm tra quyền, SSRF, hoặc quota check-then-act.
  - **Trục 3 — Thất bại giữa chừng & cleanup**: `N/A` — Không có SSE stream hay tài nguyên bất đồng bộ nền cần abort cleanup.
  - **Trục 4 — Môi trường serverless**: `N/A` — Chỉ sửa client component (`"use client"`) và pure motion utility.
- **Commands Executed (Allowlist Read-Only)**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-17-thinking-block-animation-polish.md` (exit 0 — `VERIFY_PLAN: PASS`)
  - `git status` (exit 0)
  - Baseline đã xác minh trong phiên thẩm định: `npm run type-check` (exit 0), `npx vitest run src/lib/utils/motion.test.ts src/app/features/chat/components/BubbleHelpers.test.tsx src/app/features/chat/components/ChatBubble.test.tsx --reporter=dot` (exit 0 — 3 files, 39 passed), `npx eslint --print-config src/app/features/chat/components/BubbleHelpers.tsx` (exit 0).

#### 4. Kết Luận

[PLAN_APPROVED]
