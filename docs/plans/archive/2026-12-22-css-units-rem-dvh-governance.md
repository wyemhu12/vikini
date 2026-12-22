# Implementation Plan: CSS Units Standardization (`rem` Typography, `dvh` Overlays & ESLint/AGENTS Governance)

- **Date**: 2026-12-22
- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (modifies subtree governance file `src/components/AGENTS.md` and shared `src/lib/utils/cn.ts` + ESLint plugin)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope / What We're NOT Doing

#### Mục Tiêu (Goal)

Chuẩn hóa đơn vị CSS trên toàn bộ `src/` (Phạm vi **Option 1 + Option 3**) để chữ co giãn theo cài đặt cỡ chữ trình duyệt (WCAG), loại bỏ lỗi cắt xén modal/lightbox bởi thanh địa chỉ động trên mobile, và khóa tự động bằng ESLint + tài liệu governance:

1. **Chuẩn hóa `text-[...px]` sang token Vikini 3.0 (`rem`) hoặc giá trị `rem` chính xác (`17` file production, `35` dòng / `36` token)**:
   - Ánh xạ khớp trực tiếp với `@theme` trong `src/app/styles/themes/_shared/base.css:31-40,95-102`: `text-[13px]` ➔ `text-13` (`0.8125rem`), `text-[14px]` ➔ `text-sm` (`0.875rem`), `text-[16px]` ➔ `text-base` (`1rem`), `text-[24px]` ➔ `text-2xl` (`1.5rem`).
   - Ánh xạ các cỡ pixel trung gian sang giá trị `rem` tương đương chính xác tại root `16px` (`15px` ➔ `0.9375rem`, `17px` ➔ `1.0625rem`, `19px` ➔ `1.1875rem`, `21px` ➔ `1.3125rem`, `22px` ➔ `1.375rem`, `26px` ➔ `1.625rem`) để hiển thị pixel-identical ở mặc định `16px` nhưng co giãn theo root font-size của người dùng (bao gồm `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx:126-131` nơi `h1`/`h2` trong `src/app/styles/themes/_shared/utilities.css:365-379` dùng `1.55em`/`1.3em`).
   - Mở rộng `src/lib/utils/cn.ts` bằng `extendTailwindMerge` cho nhóm `font-size: [{ text: ["13"] }]` + thêm co-located test `src/lib/utils/cn.test.ts` để `cn("... text-13 ...", "text-(--text)")` không bị `tailwind-merge` hiểu nhầm `text-13` là màu chữ và xóa mất (phát hiện thực tế trên `src/app/features/chat/components/ComposerChip.tsx:23-32` và `src/app/features/novelcrafter/components/NovelcrafterViewTabs.tsx:82-87`).
   - Cập nhật `2` unit test có assertion khớp class dương (`src/app/features/chat/components/InputForm.test.tsx:501`, `src/app/features/chat/components/SmartCode.test.tsx:88`, **Loại C**) và giữ nguyên `2` unit test hồi quy âm cho sub-12px (`src/app/features/chat/components/BubbleAvatar.test.tsx:57-58`, `src/app/features/chat/components/MessageActions.test.tsx:367`).
2. **Thêm rule ESLint `vikini-design/no-px-font-size` và siết kín phân vùng `vikini-design/no-sub-12px-text`**:
   - Dùng chung `ARBITRARY_FONT_SIZE_CLASS_RE` trong `scripts/vikini-design-lint.mjs` (hỗ trợ `(?:length:)?`, số `0` dẫn đầu, thập phân `.5`, tiền/hậu tố `!`, modifier `/line-height`, và variant `@sm/chat:`) để phân vùng kín không khe hở giữa `findSub12PxClasses` (`px < 12` hoặc `rem < 0.75`) và `findPxFontSizeClasses` (`px >= 12`).
   - Bật `"vikini-design/no-px-font-size": "error"` trong `eslint.config.mjs:120-131` cho `src/**/*.{ts,tsx}` (loại trừ `**/*.test.{ts,tsx}`, `**/*.spec.{ts,tsx}`).
   - Bổ sung unit tests đầy đủ vào `scripts/vikini-design-lint.test.ts` (bao gồm ca đối kháng `text-[length:10px]`, `text-[length:11px]`, `text-[010px]`, `text-[10px]!`, `text-[10px]/4` chỉ báo `no-sub-12px-text`).
3. **Di chuyển chiều cao `vh` / `max-h-screen` sang `dvh` trên toàn bộ modal, dialog, lightbox, popover, dropdown và stage viewer (`21` file, `29` dòng)**:
   - Chuyển đổi toàn bộ `max-h-[...vh]` và `h-[...vh]` thuộc overlay/modal/lightbox/studio stage (`18` file, `26` dòng / `28` token) sang `dvh` để thanh công cụ động trên mobile không cắt nội dung hoặc nút thao tác.
   - Gỡ `max-h-screen` (`100vh`) khỏi `3` admin `<DialogContent>` (`src/app/admin/components/GemsManager.tsx:305`, `src/app/admin/components/PersonasManager.tsx:375`, `src/app/admin/components/RankModelsModal.tsx:73`) để kế thừa `max-h-[calc(100dvh-2rem)]` của `src/components/ui/dialog.tsx:56`.
   - Giữ chủ đích duy nhất `src/app/features/chat/components/ChatApp.tsx:417` (`pt-[12vh] md:pt-[18vh]`) ở `vh` vì đây là top padding trên vùng cuộn landing — dùng `dvh` sẽ gây nhảy bố cục dọc (CLS) khi thanh địa chỉ mobile ẩn/hiện lúc cuộn.
4. **Cập nhật tài liệu governance `src/components/AGENTS.md` (Tier 2)**:
   - Thêm 1 bullet ngắn gọn (`297 bytes`, `+1` LF = `298 bytes`) ngay sau `src/components/AGENTS.md:12` ghi nhận rule `vikini-design/no-px-font-size`, ưu tiên `dvh` thay `vh` cho overlay/modal/sheet/lightbox/popover, và tránh `100vw` trần gây tràn ngang (dùng `w-full` hoặc `calc(100vw-...)`).

#### Out of Scope / What We're NOT Doing

- Không chạm `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/rules/02-bilingual-writing.md`, `AGENTS.md` gốc, hay bất kỳ script hook nào trong `.agents/scripts/`.
- Không thay đổi các giá trị `px` dùng cho kích thước cố định phi-typography (như `w-[232px]`, `min-h-[40px]`, `max-h-[200px]`, `rounded-[10px]`, `h-[18px]`) hoặc các media query/CSS trong `src/app/styles/`.
- Không đổi `w-screen` (`src/app/features/image-gen/components/ImageGenStudio.tsx:85`, `src/app/page.tsx:9`) hoặc `calc(100vw-...)` (đã có `overflow-hidden` hoặc trừ lề an toàn); không di chuyển `pt-[12vh] md:pt-[18vh]` tại `src/app/features/chat/components/ChatApp.tsx:417`.
- Không sửa `src/components/features/projects/CreateProjectModal.tsx:140,201` (`text-[var(--muted)]` là màu chữ, không phải cỡ chữ `px`).
- Không thêm hay sửa translation key trong `src/lib/utils/translations/{vi,en}.ts`.
- Không sửa API routes, Supabase schema/migrations, hay `*.server.ts`.

---

### 2. Tài Liệu Cần Tham Chiếu & Skills Loaded

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md` — Quy ước ngôn ngữ, TS strict, co-located tests, cấm mutating git commands.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk (`**/AGENTS.md`), Visual QA Gate, Test Failure Triage (`Loại A`/`B`/`C`), PowerShell 5.1 (`;`), ngân sách `AGENTS.md <= 24,000` bytes và `docs/CHANGELOG.md < 35,000` bytes.
- `.agents/rules/02-bilingual-writing.md` — Quy chuẩn STE-lite cho tài liệu kỹ thuật và `docs/CHANGELOG.md`.
- `src/components/AGENTS.md:1-35` — Tài liệu UI/styling governance đích (`4,673 chars / 4,686 UTF-8 bytes`, `35` dòng LF).
- `src/lib/AGENTS.md:1-21` — Quy tắc layer boundary (`AF-01..AF-07`) và bắt buộc co-located `*.test.ts` khi sửa `src/lib/`.
- `src/app/styles/themes/_shared/base.css:31-40,95-102` — Bảng token typography Vikini 3.0 (`--text-xs`..`--text-3xl`, `--text-13` = `0.8125rem`, `--text-13--line-height: 1.4`).
- `src/app/styles/themes/_shared/utilities.css:347-380` — Quy tắc `.ProseMirror` của Novelcrafter (`h1: 1.55em`, `h2: 1.3em`, `p: 0.9em`).
- `scripts/vikini-design-lint.mjs:1-161`, `scripts/vikini-design-lint.test.ts:1-148`, `eslint.config.mjs:120-145` — Plugin ESLint thiết kế hiện tại và kiểm thử phẳng (`Linter({ configType: "flat" })`).
- `scripts/verify-docs.mjs:12-13,133-149,558` — Kiểm tra trần `16,000 chars / 24,000 bytes` cho mọi `AGENTS.md` và `< 35,000 bytes` cho `docs/CHANGELOG.md`.

#### Skills Loaded & Applied

- **`.agents/skills/vikini-investigate/SKILL.md` (Mode 4 `/blast-radius`)**: Quét blast radius cho `src/lib/utils/cn.ts` (`126` file import trong `src/`) và `scripts/vikini-design-lint.mjs` (`eslint.config.mjs`, `scripts/vikini-design-lint.test.ts`) trước khi thiết kế thay đổi.
- **`.agents/rules/02-bilingual-writing.md`**: Áp dụng câu chủ động, 1 khái niệm = 1 thuật ngữ, không dùng từ hoa mỹ trong `src/components/AGENTS.md`, `docs/CHANGELOG.md`, và kế hoạch này.
- **Online Grounding (`[URL]`)**: Kiểm chứng tài liệu 2026 cho `tailwind-merge` v3 `extendTailwindMerge` với Tailwind CSS v4 `@theme --text-*`, chuẩn WCAG typography `rem`, và MDN CSS dynamic viewport units (`dvh`/`svh`/`lvh`).

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Facts & Assumptions

1. **Khảo sát toàn bộ `text-[...px]` trong `src/` (`[CMD]` `git grep -n "text-\[.*px\]" -- src/`)**:
   - Tìm thấy đúng **`40` dòng** trên **`21` file**: **`17` file production** (`35` dòng, `36` token vì `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx:287` chứa 2 token `text-[22px] md:text-[26px]`) và **`4` file test** (`5` dòng).
   - Trong `4` file test:
     - `src/app/features/chat/components/BubbleAvatar.test.tsx:57-58` và `src/app/features/chat/components/MessageActions.test.tsx:367` là assertion phủ định (`not.toContain("text-[10px]")`, `not.toContain("text-[8px]")`, `not.toHaveClass("text-[10px]")`) — **giữ nguyên 100%**.
     - `src/app/features/chat/components/InputForm.test.tsx:501` (`md:text-[15px]`) và `src/app/features/chat/components/SmartCode.test.tsx:88` (`text-[13px]`) là assertion dương — **cập nhật theo Loại C**.
   - Không có file nào trong `src/app/styles/` chứa `text-[...]` (`[CMD]` `git grep -n "text-\[" -- src/app/styles/` trả về rỗng) và không có snapshot test (`[CMD]` `git grep -n "toMatchSnapshot\|toMatchInlineSnapshot" -- "src/**/*.test.*"` trả về rỗng).
2. **Phát hiện xung đột `tailwind-merge` v3 với token tùy biến `text-13` (`[SRC]` `src/lib/utils/cn.ts:1-6`, `[CMD]` `node -e`)**:
   - Kiểm chứng trực tiếp với `tailwind-merge` `^3.4.0`: `twMerge("text-13 text-(--text)")` trả về `"text-(--text)"` (**xóa mất `text-13`**) và `twMerge("text-(--text) text-13")` trả về `"text-13"` (**xóa mất `text-(--text)`**), vì `tailwind-merge` mặc định xếp mọi `text-*` không nằm trong thang chuẩn vào nhóm `text-color`.
   - `src/app/features/chat/components/ComposerChip.tsx:23-32` và `src/app/features/novelcrafter/components/NovelcrafterViewTabs.tsx:82-87` truyền trực tiếp `text-[13px]` (sẽ đổi thành `text-13`) vào `cn(...)` cùng `text-(--text)` / `text-(--muted)`. Nếu không mở rộng `cn.ts`, cả hai component sẽ mất cỡ chữ `13px` ở runtime.
   - Kiểm chứng bản sửa bằng `extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["13"] }] } } })`: mọi tổ hợp `text-13 text-(--text)`, `text-(--text) text-13`, `text-xs md:text-13 text-(--on-accent)`, `text-xs text-13` (➔ `text-13`), `text-13 text-sm` (➔ `text-sm`), và `text-[0.9375rem] text-(--text)` đều giữ đúng cả cỡ chữ lẫn màu chữ.
   - Tác động `line-height` của `text-13` (`--text-13--line-height: 1.4` tại `src/app/styles/themes/_shared/base.css:34`): trong Tailwind CSS v4, utility `leading-5` (`src/app/features/chat/components/ComposerToolsPopover.tsx:76`), `leading-6` (`src/app/features/chat/components/SmartCode.tsx:159`), và `leading-relaxed` (`src/app/features/novelcrafter/components/ChapterFeedbackCard.tsx:118,159`) ghi đè `--tw-leading` sạch sẽ; với `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx:387-393`, `LINE_HEIGHT_CLASS` (`leading-[1.6|1.8|2.0]`) đứng sau `FONT_SIZE_CLASS` (`text-base` cho `sm`) trong `cn()` nên giữ nguyên giãn dòng biên tập.
3. **Phối hợp kín không khe hở giữa `vikini-design/no-px-font-size` và `vikini-design/no-sub-12px-text` (`[SRC]` `scripts/vikini-design-lint.mjs:21-22,55-58,145-149`, `scripts/vikini-design-lint.test.ts:75-87`)**:
   - `scripts/vikini-design-lint.test.ts:83-86` chạy `lintTsx()` với toàn bộ plugin rules bật cùng lúc và khẳng định `text-[11px]` chỉ sinh duy nhất `["vikini-design/no-sub-12px-text"]`.
   - `SUB_12PX_CLASS_RE` hiện tại (`scripts/vikini-design-lint.mjs:21-22`) chưa khớp `length:`, số `0` dẫn đầu, `/line-height`, hay hậu tố `!` (`text-[length:10px]`, `text-[010px]`, `text-[10px]!`, `text-[10px]/4`), tạo khe hở nếu `no-px-font-size` chỉ bắt `>= 12px`.
   - Hợp nhất chung một `ARBITRARY_FONT_SIZE_CLASS_RE` (không chứa escape thừa `[a-zA-Z0-9._[\]-]` để đạt `no-useless-escape`) rồi lọc số bằng `Number.parseFloat`: `findSub12PxClasses` nhận `(unit === "px" && n < 12) || (unit === "rem" && n < 0.75)` và `findPxFontSizeClasses` nhận `unit === "px" && n >= 12`. Phân vùng `px` đạt **0 trùng lặp, 0 khe hở**, đồng thời `[CMD]` `git grep -n "text-\[.*rem\]" -- src/` hiện trả về `0` kết quả nên không gây false-positive nào trên `rem`.
4. **Khảo sát toàn bộ `vh` và `h-screen` trong `src/` (`[CMD]` `git grep -n "vh" -- src/`, `git grep -n "h-screen" -- src/`)**:
   - Tổng **`58` dòng** khớp chuỗi `vh`:
     - **`31` dòng** đã dùng `dvh` (`AppFrame`, `AuthShell`, `AdminDashboard`, `ChatApp`, `ModelComparisonDialog`, `ChapterAiToolMenus`, `ChapterSnapshotsModal`, `EditorSlashMenu`, `dialog.tsx`, `alert-dialog.tsx`, `sheet.tsx`, `sheet.test.tsx`, v.v.) — không sửa.
     - **`26` dòng** trên **`18` file** (tổng **`28` token** `vh` vì `src/app/features/gems/components/GemModal.tsx:45` và `src/app/features/personas/components/PersonaModal.tsx:45` mỗi dòng có `h-[85vh] sm:h-[85vh]`) thuộc modal, dialog, lightbox, popover, dropdown, và stage viewer bên trong `h-dvh` (`ImageGenStudio` / `GalleryDetailDialog`) — **chuyển toàn bộ sang `dvh`**.
     - **`1` dòng** (`src/app/features/chat/components/ChatApp.tsx:417`, `pt-[12vh] md:pt-[18vh]`) — **giữ chủ đích ở `vh`** để tránh nhảy bố cục dọc (CLS) khi thanh địa chỉ trình duyệt mobile ẩn/hiện trong lúc cuộn trang landing.
   - Tổng **`3` dòng** khớp `h-screen` trên toàn bộ `src/` (tất cả đều là `max-h-screen` = `100vh` trên admin `<DialogContent>`, ghi đè mất `max-h-[calc(100dvh-2rem)]` của `src/components/ui/dialog.tsx:56` qua `tailwind-merge`): `src/app/admin/components/GemsManager.tsx:305`, `src/app/admin/components/PersonasManager.tsx:375`, và `src/app/admin/components/RankModelsModal.tsx:73` — **gỡ `max-h-screen` khỏi cả 3 file** (không còn `h-screen`/`min-h-screen`/`max-h-screen` nào khác trong `src/`).
   - Không có unit test nào trong `src/` assert `vh` cũ hoặc `h-screen` (`[CMD]` `git grep -n "vh" -- "src/**/*.test.*" "src/**/*.spec.*"` chỉ trả về `src/components/ui/sheet.test.tsx:142,160,171` vốn đã dùng `dvh`).
5. **Ngân sách kích thước file Governance (`[CMD]` `node -e` đo ngày 2026-12-22)**:
   - `src/components/AGENTS.md`: hiện `35` dòng LF, `4,673 chars / 4,686 UTF-8 bytes`. Thêm 1 bullet (`297 chars / 297 UTF-8 bytes`, `+1` LF = `298 bytes`) sau dòng `12` đưa tổng lên `4,971 chars / 4,984 UTF-8 bytes` (dư `19,016 bytes` dưới trần `16,000 chars / 24,000 bytes` tại `scripts/verify-docs.mjs:12-13,142-147`).
   - `docs/CHANGELOG.md`: hiện `45` dòng LF, `8,639 chars / 8,698 UTF-8 bytes`. Thêm 1 mục mới ở đầu file (`824 chars / 826 UTF-8 bytes`) đưa tổng lên `9,463 chars / 9,524 UTF-8 bytes` (dư `25,476 bytes` dưới trần `35,000 bytes` tại `scripts/verify-docs.mjs:558`).

#### Cross-Task Dependencies & Blast Radius

| Module dùng chung                | `file:line`                             | Tầng | Cách tham chiếu                        | Tác động & Tương thích                                                                                                                                                 |
| :------------------------------- | :-------------------------------------- | :--- | :------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/utils/cn.ts`            | `126` file import `@/lib/utils/cn`      | 1    | `static import` (`cn(...)`)            | **Yes (Additive)**: Giữ nguyên chữ ký `cn(...inputs: ClassValue[]): string`; chỉ bổ sung nhận diện `text-13` vào nhóm `font-size`, không đổi hành vi class chuẩn khác. |
| `scripts/vikini-design-lint.mjs` | `eslint.config.mjs:6,123`               | 1    | `static import` (`vikiniDesignPlugin`) | **Yes (Additive)**: Xuất thêm `findPxFontSizeClasses` và đăng ký rule `no-px-font-size`; 5 rule cũ giữ nguyên tên và hành vi.                                          |
| `scripts/vikini-design-lint.mjs` | `scripts/vikini-design-lint.test.ts:10` | 1    | `static import` (unit test)            | **Yes**: Đồng bộ bật rule trong `lintTsx()` và bổ sung test case mới; TC-01..TC-03, TC-6E-04, DL-04 giữ nguyên pass 100%.                                              |
| `src/components/AGENTS.md`       | `scripts/verify-docs.mjs:136`           | 1    | Quét governance caps tự động           | **Yes**: Tổng `4,984B <= 24,000B`, `0` bảng GFM, `0` shorthand prefix, `0` tên file V2 cũ.                                                                             |

- `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx` xuất hiện ở cả hai hạng mục (`text-[13px]` tại `:196,295,319,361` và `max-h-[80vh]` tại `:246`); gộp gọn trong một bước chỉnh sửa duy nhất trên file đó để tránh xung đột dòng.
- Thứ tự thực hiện bắt buộc: cập nhật `src/lib/utils/cn.ts` + toàn bộ `17` file `text-[...px]` **trước khi** hoặc cùng đợt bật `"vikini-design/no-px-font-size": "error"` trong `eslint.config.mjs`, để `npm run lint` đi thẳng tới trạng thái `0 errors`.

---

### 4. Verified Versions

Đối chiếu `package.json` (`[SRC]` `package.json:54,61,68,73,82,87,95-96,103,113,115-116`) và tài liệu 2026 (`[URL]`):

| Thư viện / Chuẩn                       | Phiên bản cài đặt (`package.json`)            | Ghi chú kiểm chứng 2026                                                                                                                   |
| :------------------------------------- | :-------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| `tailwindcss` / `@tailwindcss/postcss` | `^4.1.18` (`package.json:54,113`)             | CSS-first `@theme --text-*` + `--text-*--line-height` dùng `rem` đạt chuẩn WCAG resize (`[URL]` `tailwindcss.com`)                        |
| `tailwind-merge`                       | `^3.4.0` (`package.json:82`)                  | `extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["13"] }] } } })` cho custom `@theme` (`[URL]` `github.com`)        |
| `clsx`                                 | `^2.1.1` (`package.json:61`)                  | Giữ nguyên kết hợp trong `src/lib/utils/cn.ts:1-6`                                                                                        |
| `eslint` / `@eslint/js`                | `^9.39.2` (`package.json:87,103`)             | Flat config (`eslint.config.mjs`) và `new Linter({ configType: "flat" })` trong test                                                      |
| `@typescript-eslint/parser` / plugin   | `^8.50.1` (`package.json:95-96`)              | AST `Literal` + `TemplateElement` cho custom rules trong `scripts/vikini-design-lint.mjs`                                                 |
| `next` / `react`                       | `^16.5.1` / `^19.2.3` (`package.json:68,73`)  | App Router client components & Visual QA server                                                                                           |
| `typescript` / `vitest`                | `^5.9.3` / `^4.1.12` (`package.json:115-116`) | Verification Gate (`type-check`, `test:run`)                                                                                              |
| `@playwright/test` / `axe-core`        | `^1.62.1` / `4.11.1` (`package.json:89,100`)  | Visual QA Gate qua `node scripts/visual-qa-runner.mjs`                                                                                    |
| CSS Viewport Units (`dvh`/`svh`/`lvh`) | Baseline Widely Available (2026)              | `dvh` thích ứng thanh địa chỉ động cho modal/sheet/lightbox; giữ `vh` cho padding trang cuộn tránh CLS (`[URL]` `web.dev`, `mozilla.org`) |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

Tổng cộng **`47` file** (**`46` `[MODIFY]`**, **`1` `[NEW]`**):

#### Nhóm A — `tailwind-merge` Token Support (`2` file)

- [MODIFY] `src/lib/utils/cn.ts` — Thay `twMerge` mặc định bằng `extendTailwindMerge` đăng ký `text-13` trong nhóm `font-size`.
- [NEW] `src/lib/utils/cn.test.ts` — Co-located unit tests kiểm chứng `cn()` với `text-13`, `md:text-13`, `md:text-sm`, `leading-6`, `text-[0.9375rem]`, và semantic color tokens (`text-(--text)`, `text-(--muted)`, `text-(--on-accent)`).

#### Nhóm B — ESLint Rule `vikini-design/no-px-font-size` & Sub-12px Partition (`3` file)

- [MODIFY] `scripts/vikini-design-lint.mjs` — Hợp nhất `ARBITRARY_FONT_SIZE_CLASS_RE` dùng chung cho `findSub12PxClasses` (`px < 12` hoặc `rem < 0.75`, hỗ trợ `length:`, số `0` dẫn đầu, `!`, `/line-height`, `@sm/chat:`) và `findPxFontSizeClasses` (`px >= 12`), đăng ký rule `"no-px-font-size"`, cập nhật JSDoc đầu file.
- [MODIFY] `eslint.config.mjs` — Bật `"vikini-design/no-px-font-size": "error"` trong khối `src/**/*.{ts,tsx}` (`eslint.config.mjs:120-131`).
- [MODIFY] `scripts/vikini-design-lint.test.ts` — Import `findPxFontSizeClasses`, bật rule trong `lintTsx()`, mở rộng kiểm thử `findSub12PxClasses` (`text-[length:10px]`, `text-[length:11px]`, `text-[010px]`, `text-[10px]!`, `text-[10px]/4`, `text-[0.74rem]` vs `text-[0.75rem]`), và thêm test suite `TC-PX-01` (dương, ranh giới `< 12px` / `>= 12px`, false-positive, template literal, import specifier).

#### Nhóm C — Di Chuyển `text-[...px]` Sang Vikini 3.0 Tokens / `rem` (`17` file production)

- [MODIFY] `src/app/features/chat/components/BubbleMarkdown.tsx` — `:223` `text-[15px]` ➔ `text-[0.9375rem]`.
- [MODIFY] `src/app/features/chat/components/ComposerChip.tsx` — `:24` `text-[13px]` ➔ `text-13`.
- [MODIFY] `src/app/features/chat/components/ComposerOptionsSheet.tsx` — `:107,126,159,325` `text-[15px]` ➔ `text-[0.9375rem]`; `:108` `text-[13px]` ➔ `text-13`; `:219` `text-[17px]` ➔ `text-[1.0625rem]`.
- [MODIFY] `src/app/features/chat/components/ComposerToolsPopover.tsx` — `:76,216,230,242,271` `text-[13px]` ➔ `text-13`.
- [MODIFY] `src/app/features/chat/components/InputForm.tsx` — `:373` `md:text-[15px]` ➔ `md:text-[0.9375rem]`.
- [MODIFY] `src/app/features/chat/components/SmartCode.tsx` — `:100,159` `text-[13px]` ➔ `text-13`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterAiToolbar.tsx` — `:196,295,319,361` `md:text-[13px]` ➔ `md:text-13` **và** `:246` `max-h-[80vh]` ➔ `max-h-[80dvh]`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterDraftBeatsCard.tsx` — `:74` `text-[13px]` ➔ `text-13`; `:102` `text-[14px]` ➔ `text-sm`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterEditorWorkspace.tsx` — `:287` `text-[22px] md:text-[26px]` ➔ `text-[1.375rem] md:text-[1.625rem]`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterFeedbackCard.tsx` — `:118,159` `md:text-[13px]` ➔ `md:text-13`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx` — `:127-130` `sm: "text-base"`, `md: "text-[1.0625rem]"`, `lg: "text-[1.1875rem]"`, `xl: "text-[1.3125rem]"`.
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterOutlineBoard.tsx` — `:177` `text-[15px]` ➔ `text-[0.9375rem]`.
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterOutlineDetailPanel.tsx` — `:288` `text-[24px]` ➔ `text-2xl`.
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterViewTabs.tsx` — `:83` `text-[13px]` ➔ `text-13`.
- [MODIFY] `src/app/features/novelcrafter/components/StoryBibleTocSidebar.tsx` — `:79` `md:text-[22px]` ➔ `md:text-[1.375rem]`.
- [MODIFY] `src/app/features/novelcrafter/components/storyBibleWorkspaceConfig.ts` — `:53` `text-[14px]` ➔ `text-sm`.
- [MODIFY] `src/components/ui/library-card.tsx` — `:70` `text-[15px]` ➔ `text-[0.9375rem]`.

#### Nhóm D — Đồng Bộ Unit Test Theo Contract Mới (Loại C, `2` file)

- [MODIFY] `src/app/features/chat/components/InputForm.test.tsx` — `:501` `md:text-[15px]` ➔ `md:text-[0.9375rem]`.
- [MODIFY] `src/app/features/chat/components/SmartCode.test.tsx` — `:88` `text-[13px]` ➔ `text-13`.

#### Nhóm E — Di Chuyển Chiều Cao Overlay / Modal / Lightbox / Stage `vh` & `max-h-screen` ➔ `dvh` (`20` file thêm; cộng `ChapterAiToolbar.tsx` ở Nhóm C = `21` file)

- [MODIFY] `src/app/admin/components/GemsManager.tsx` — `:305` gỡ `max-h-screen` để `<DialogContent>` kế thừa `max-h-[calc(100dvh-2rem)]` của `src/components/ui/dialog.tsx:56`.
- [MODIFY] `src/app/admin/components/PersonasManager.tsx` — `:375` gỡ `max-h-screen` để `<DialogContent>` kế thừa `max-h-[calc(100dvh-2rem)]` của `src/components/ui/dialog.tsx:56`.
- [MODIFY] `src/app/admin/components/RankModelsModal.tsx` — `:73` gỡ `max-h-screen` để `<DialogContent>` kế thừa `max-h-[calc(100dvh-2rem)]` của `src/components/ui/dialog.tsx:56`.
- [MODIFY] `src/app/features/chat/components/FileLightbox.tsx` — `:260,266,275` `max-h-[80vh]` ➔ `max-h-[80dvh]`.
- [MODIFY] `src/app/features/chat/components/ImageLightbox.tsx` — `:180,186` `max-h-[85vh]` ➔ `max-h-[85dvh]`.
- [MODIFY] `src/app/features/gallery/components/GalleryDetailDialog.tsx` — `:103,122,204` `max-h-[95vh]` ➔ `max-h-[95dvh]`; `:168` `max-h-[75vh]` ➔ `max-h-[75dvh]`.
- [MODIFY] `src/app/features/gallery/components/ImageCompareModal.tsx` — `:277,308` `max-h-[70vh]` ➔ `max-h-[70dvh]`.
- [MODIFY] `src/app/features/gems/components/GemModal.tsx` — `:45` `h-[85vh] sm:h-[85vh]` ➔ `h-[85dvh] sm:h-[85dvh]`.
- [MODIFY] `src/app/features/image-gen/components/ImageLightbox.tsx` — `:351` `max-h-[80vh]` ➔ `max-h-[80dvh]`.
- [MODIFY] `src/app/features/image-gen/components/LayerStackPanel.tsx` — `:55,65` `max-h-[55vh]` ➔ `max-h-[55dvh]`.
- [MODIFY] `src/app/features/image-gen/components/MaskCanvasOverlay.tsx` — `:233` `max-h-[60vh]` ➔ `max-h-[60dvh]`.
- [MODIFY] `src/app/features/image-gen/components/SplitCompareSlider.tsx` — `:101` `max-h-[65vh]` ➔ `max-h-[65dvh]`.
- [MODIFY] `src/app/features/image-gen/components/StudioStage.tsx` — `:290` `max-h-[60vh]` ➔ `max-h-[60dvh]`.
- [MODIFY] `src/app/features/image-gen/components/SvgStageViewer.tsx` — `:233` `max-h-[55vh]` ➔ `max-h-[55dvh]`.
- [MODIFY] `src/app/features/layout/components/HeaderBar.tsx` — `:188` `max-h-[80vh]` ➔ `max-h-[80dvh]`.
- [MODIFY] `src/app/features/novelcrafter/components/ChapterQuickCheckDialog.tsx` — `:401` `max-h-[88vh]` ➔ `max-h-[88dvh]`.
- [MODIFY] `src/app/features/novelcrafter/components/CodexAutoExtractModal.tsx` — `:54` `max-h-[85vh]` ➔ `max-h-[85dvh]`.
- [MODIFY] `src/app/features/novelcrafter/components/NovelcrafterTopBarMenu.tsx` — `:232` `max-h-[85vh]` ➔ `max-h-[85dvh]`.
- [MODIFY] `src/app/features/personas/components/PersonaModal.tsx` — `:45` `h-[85vh] sm:h-[85vh]` ➔ `h-[85dvh] sm:h-[85dvh]`.
- [MODIFY] `src/components/features/projects/ProjectSettingsModal.tsx` — `:225` `max-h-[90vh]` ➔ `max-h-[90dvh]`.

#### Nhóm F — Governance & Living Docs (`3` file)

- [MODIFY] `src/components/AGENTS.md` — Chèn 1 bullet `- **Typography & Viewport Units ...**` ngay sau `src/components/AGENTS.md:12`.
- [MODIFY] `docs/CHANGELOG.md` — Thêm mục phát hành mới ở đầu file (`docs/CHANGELOG.md:11`).
- [MODIFY] `docs/plans/INDEX.md` — Đồng bộ tự động qua `node scripts/sync-plans-index.mjs`.

---

### 6. Caller-First Design Sketch

#### 6.1. `src/lib/utils/cn.ts` (Custom `text-13` Font-Size Group)

```ts
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const customTwMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["13"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return customTwMerge(clsx(inputs));
}
```

#### 6.2. `scripts/vikini-design-lint.mjs` (`no-sub-12px-text` + `no-px-font-size` — Airtight Partition)

```js
const ARBITRARY_FONT_SIZE_CLASS_RE =
  /(?<![a-zA-Z0-9_-])(?:[a-z0-9@/_-]+:)*(?:!)?text-\[(?:length:)?([0-9]+(?:\.[0-9]+)?|\.[0-9]+)(px|rem)\](?:\/[a-zA-Z0-9._[\]-]+)?(?:!)?(?![a-zA-Z0-9_-])/g;

/**
 * Flags arbitrary font-size classes smaller than 12px (`< 12px` or `< 0.75rem`),
 * including Tailwind v4 `length:` type hints, leading zeros, `/line-height`, and `!`.
 *
 * @param {string} value
 * @returns {string[]}
 */
export function findSub12PxClasses(value) {
  if (typeof value !== "string" || !value) return [];
  return [...value.matchAll(ARBITRARY_FONT_SIZE_CLASS_RE)]
    .filter((m) => (m[2] === "px" ? Number.parseFloat(m[1]) < 12 : Number.parseFloat(m[1]) < 0.75))
    .map((m) => m[0]);
}

/**
 * Flags Tailwind arbitrary pixel font-size classes >= 12px (`text-[13px]`, `md:text-[15px]`,
 * `text-[14px]/6`, `text-[length:14px]`, `!text-[14px]`, `text-[14px]!`).
 * Sub-12px pixel utilities are exclusively reported by `no-sub-12px-text` with 0 overlap and 0 gaps.
 *
 * @param {string} value
 * @returns {string[]}
 */
export function findPxFontSizeClasses(value) {
  if (typeof value !== "string" || !value) return [];
  return [...value.matchAll(ARBITRARY_FONT_SIZE_CLASS_RE)]
    .filter((m) => m[2] === "px" && Number.parseFloat(m[1]) >= 12)
    .map((m) => m[0]);
}
```

Đăng ký trong `vikiniDesignPlugin.rules`:

```js
"no-px-font-size": createStringTokenRule(
  findPxFontSizeClasses,
  (token) =>
    `Pixel font-size utility "${token}" is banned in Vikini 3.0. Use Vikini typography tokens (text-xs, text-13, text-sm, text-base, text-xl, text-2xl, text-3xl) or rem (e.g. text-[0.9375rem]) so text scales with browser font-size settings.`
),
```

Và trong `eslint.config.mjs:125-130`:

```js
rules: {
  "vikini-design/no-raw-tailwind-colors": "error",
  "vikini-design/no-legacy-tokens": "error",
  "vikini-design/no-sub-12px-text": "error",
  "vikini-design/no-px-font-size": "error",
  "vikini-design/no-dead-shadcn-classes": "error",
},
```

#### 6.3. Bảng Ánh Xạ Typography Chính Xác (`px` ➔ Vikini 3.0 Token / `rem`)

| Giá trị cũ (`px`) | Giá trị mới (Vikini 3.0 / `rem`) | Kích thước tính tại root `16px` | Ghi chú                                                                                         |
| :---------------- | :------------------------------- | :------------------------------ | :---------------------------------------------------------------------------------------------- |
| `text-[12px]`     | `text-xs`                        | `0.75rem` (`12px`)              | Khớp `--type-12` (`src/app/styles/themes/_shared/base.css:96`); hiện `0` vị trí trong `src/`    |
| `text-[13px]`     | `text-13`                        | `0.8125rem` (`13px`)            | Khớp `--type-13` (`src/app/styles/themes/_shared/base.css:33,97`), bảo vệ qua `cn.ts`           |
| `text-[14px]`     | `text-sm`                        | `0.875rem` (`14px`)             | Khớp `--type-14` (`src/app/styles/themes/_shared/base.css:98`)                                  |
| `text-[15px]`     | `text-[0.9375rem]`               | `0.9375rem` (`15px`)            | `15 / 16 = 0.9375`                                                                              |
| `text-[16px]`     | `text-base`                      | `1rem` (`16px`)                 | Khớp `--type-16` (`src/app/styles/themes/_shared/base.css:99`)                                  |
| `text-[17px]`     | `text-[1.0625rem]`               | `1.0625rem` (`17px`)            | `17 / 16 = 1.0625`                                                                              |
| `text-[19px]`     | `text-[1.1875rem]`               | `1.1875rem` (`19px`)            | `19 / 16 = 1.1875` (`src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx:129`) |
| `text-[20px]`     | `text-xl`                        | `1.25rem` (`20px`)              | Khớp `--type-20` (`src/app/styles/themes/_shared/base.css:100`); hiện `0` vị trí trong `src/`   |
| `text-[21px]`     | `text-[1.3125rem]`               | `1.3125rem` (`21px`)            | `21 / 16 = 1.3125` (`src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx:130`) |
| `text-[22px]`     | `text-[1.375rem]`                | `1.375rem` (`22px`)             | `22 / 16 = 1.375`                                                                               |
| `text-[24px]`     | `text-2xl`                       | `1.5rem` (`24px`)               | Khớp `--type-24` (`src/app/styles/themes/_shared/base.css:101`)                                 |
| `text-[26px]`     | `text-[1.625rem]`                | `1.625rem` (`26px`)             | `26 / 16 = 1.625`                                                                               |
| `text-[32px]`     | `text-3xl`                       | `2rem` (`32px`)                 | Khớp `--type-32` (`src/app/styles/themes/_shared/base.css:102`); hiện `0` vị trí trong `src/`   |

#### 6.4. Exact Addition cho `src/components/AGENTS.md`

Chèn 1 bullet duy nhất (`297 chars / 297 UTF-8 bytes`, `+1` LF = `298 bytes`) ngay sau `src/components/AGENTS.md:12` (`- **BANNED Dead Shadcn Classes ...**`) và trước dòng trống `src/components/AGENTS.md:13`:

```markdown
- **Typography & Viewport Units (`vikini-design/no-px-font-size`)**: Ban `text-[...px]` (use Vikini 3.0 tokens `text-xs`/`text-13`/`text-sm`/`text-base`/`text-xl`/`text-2xl`/`text-3xl` or `rem`); use `dvh` over `vh` for modals/sheets/lightboxes/popovers, and avoid bare `100vw` layout overflow (use `w-full` or `calc(100vw-...)`).
```

- **Độ dài dự kiến của `src/components/AGENTS.md`**: `4,686 + 298 = 4,984 UTF-8 bytes` (`4,971 chars`), nằm sâu dưới ngưỡng `16,000 chars / 24,000 bytes`, `0` bảng GFM, `0` shorthand prefix.

#### 6.5. Exact Addition cho `docs/CHANGELOG.md`

Chèn ngay trước `docs/CHANGELOG.md:11` (`## 2026-12-22: Sheet System Upgrade ...`):

```markdown
## 2026-12-22: CSS Units Standardization (`rem` Typography, `dvh` Overlays & Lint Governance)

- **Typography, `cn()` & ESLint**: Migrated 17 UI files (36 `text-[...px]` tokens) to Vikini 3.0 tokens/`rem` (incl. `ChapterManuscriptEditor` `em`-scaled prose), extended `src/lib/utils/cn.ts` (`extendTailwindMerge` for `text-13`) + `cn.test.ts`, added `vikini-design/no-px-font-size` + tightened `no-sub-12px-text` (`scripts/vikini-design-lint.mjs`, `eslint.config.mjs`, tests), and aligned `InputForm.test.tsx`/`SmartCode.test.tsx` (Loại C).
- **Viewport `dvh` & Governance**: Migrated 18 overlay/stage files (26 lines) from `vh` to `dvh` and removed `max-h-screen` from 3 admin dialogs (`GemsManager`, `PersonasManager`, `RankModelsModal`) to inherit `100dvh` (keeping `ChatApp.tsx` `pt-[12vh] md:pt-[18vh]` to prevent scroll CLS); documented rules in `src/components/AGENTS.md`.

---
```

- **Độ dài dự kiến của `docs/CHANGELOG.md`**: `8,698 + 826 = 9,524 UTF-8 bytes` (`< 35,000 bytes`, dư `25,476 bytes`).

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps), Test Contract, Verification Plan & Rủi Ro

#### Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 — Mở rộng `cn()` và tạo co-located test**: Cập nhật `src/lib/utils/cn.ts` dùng `extendTailwindMerge` cho `font-size: [{ text: ["13"] }]`; tạo `src/lib/utils/cn.test.ts` (bao gồm `cn("text-13", "md:text-sm")` và `cn("text-13", "leading-6")`) và chạy `npx vitest run src/lib/utils/cn.test.ts --reporter=dot`.
- [x] **Bước 2 — Di chuyển toàn bộ `text-[...px]` ở `6` file Chat + `library-card.tsx` (`7` file)**: Chỉnh sửa `BubbleMarkdown.tsx`, `ComposerChip.tsx`, `ComposerOptionsSheet.tsx`, `ComposerToolsPopover.tsx`, `InputForm.tsx`, `SmartCode.tsx`, và `src/components/ui/library-card.tsx` theo bảng ánh xạ ở Mục 6.3.
- [x] **Bước 3 — Di chuyển toàn bộ `text-[...px]` ở `10` file Novelcrafter (kèm `max-h-[80dvh]` trong `ChapterAiToolbar.tsx`)**: Chỉnh sửa `ChapterAiToolbar.tsx`, `ChapterDraftBeatsCard.tsx`, `ChapterEditorWorkspace.tsx`, `ChapterFeedbackCard.tsx`, `ChapterManuscriptEditor.tsx`, `NovelcrafterOutlineBoard.tsx`, `NovelcrafterOutlineDetailPanel.tsx`, `NovelcrafterViewTabs.tsx`, `StoryBibleTocSidebar.tsx`, và `storyBibleWorkspaceConfig.ts`.
- [x] **Bước 4 — Đồng bộ `2` unit test Loại C**: Cập nhật `src/app/features/chat/components/InputForm.test.tsx:501` (`md:text-[0.9375rem]`) và `src/app/features/chat/components/SmartCode.test.tsx:88` (`text-13`), giữ nguyên `src/app/features/chat/components/BubbleAvatar.test.tsx:57-58` và `src/app/features/chat/components/MessageActions.test.tsx:367`.
- [x] **Bước 5 — Siết `no-sub-12px-text`, thêm `vikini-design/no-px-font-size` và unit tests**: Hợp nhất `ARBITRARY_FONT_SIZE_CLASS_RE` trong `scripts/vikini-design-lint.mjs` cho `findSub12PxClasses` và `findPxFontSizeClasses`, bật `"vikini-design/no-px-font-size": "error"` trong `eslint.config.mjs:125-130`, và bổ sung test cases (bao gồm `text-[length:10px]`, `text-[length:11px]`, `text-[010px]`, `text-[10px]!`, `text-[10px]/4`) trong `scripts/vikini-design-lint.test.ts`; chạy `npx vitest run scripts/vikini-design-lint.test.ts --reporter=dot`.
- [x] **Bước 6 — Di chuyển `vh` & gỡ `max-h-screen` ➔ `dvh` trên `20` file overlay/modal/lightbox/stage còn lại**: Chỉnh sửa `FileLightbox.tsx`, `src/app/features/chat/components/ImageLightbox.tsx`, `GalleryDetailDialog.tsx`, `ImageCompareModal.tsx`, `GemModal.tsx`, `src/app/features/image-gen/components/ImageLightbox.tsx`, `LayerStackPanel.tsx`, `MaskCanvasOverlay.tsx`, `SplitCompareSlider.tsx`, `StudioStage.tsx`, `SvgStageViewer.tsx`, `HeaderBar.tsx`, `ChapterQuickCheckDialog.tsx`, `CodexAutoExtractModal.tsx`, `NovelcrafterTopBarMenu.tsx`, `PersonaModal.tsx`, `ProjectSettingsModal.tsx`; đồng thời gỡ `max-h-screen` trên `src/app/admin/components/GemsManager.tsx:305`, `src/app/admin/components/PersonasManager.tsx:375`, và `src/app/admin/components/RankModelsModal.tsx:73` để kế thừa `max-h-[calc(100dvh-2rem)]`. Giữ nguyên `src/app/features/chat/components/ChatApp.tsx:417`.
- [x] **Bước 7 — Cập nhật Governance & Living Docs**: Chèn bullet vào `src/components/AGENTS.md` (ngay sau dòng `12`), thêm mục mới ở đầu `docs/CHANGELOG.md`, và chạy `node scripts/sync-plans-index.mjs` cập nhật `docs/plans/INDEX.md`.
- [x] **Bước 8 — Chạy Visual QA Gate (Playwright + `axe-core`)**: Chạy kịch bản Playwright tạm ngoài git qua `node scripts/visual-qa-runner.mjs --script <path>` chụp Desktop `1440×900` và Mobile `375×812` ở cả Dark và Light mode (kiểm tra Chat composer/chips/sheet, Novelcrafter workspace/tabs, và 1 modal/dialog dùng `dvh`), kiểm tra `scrollWidth <= innerWidth` + `axe-core`, và gọi `read_file` trên từng ảnh `.png`.
- [x] **Bước 9 — Chạy Full Verification Gate**: Thực thi `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand` và xác nhận `exit 0`.

#### Test Contract

| Hạng mục / File test                                                                                                           | Đầu vào kiểm thử                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Kết quả kỳ vọng                                                                                                                                                                                            | Điều kiện biên / Chế độ lỗi phải chặn                                                                                                                                                                                                                                                                                                                    |
| :----------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/utils/cn.test.ts` (`[NEW]`)                                                                                           | `cn("text-13", "text-(--text)")`, `cn("text-(--muted)", "text-13")`, `cn("text-xs", "text-13")`, `cn("text-13", "text-sm")`, `cn("text-13", "md:text-sm")`, `cn("text-13", "leading-6")`, `cn("text-xs md:text-13", "text-(--on-accent)")`, `cn("text-[0.9375rem]", "text-(--text)")`                                                                                                                                                                                                                                                                                                           | Giữ đồng thời `text-13` với màu chữ (`text-(--text)`/`--muted`/`--on-accent`), với responsive (`md:text-sm`), và với `leading-6` đứng sau; `text-13` ghi đè `text-xs` và bị `text-sm` ghi đè               | Chặn hồi quy `tailwind-merge` xóa mất `text-13`, `text-(--text)`, hoặc `leading-6` trong `ComposerChip`/`NovelcrafterViewTabs`/`SmartCode`                                                                                                                                                                                                               |
| `scripts/vikini-design-lint.test.ts` (`[MODIFY]`)                                                                              | `findSub12PxClasses(...)`, `findPxFontSizeClasses(...)`, & `lintTsx(...)` với `text-[12px]`, `text-[012px]`, `text-[length:12px]`, `md:text-[15px]`, `@sm/chat:text-[13px]`, `!text-[14px]`, `text-[16px]!`, `text-[length:14px]`, `text-[14px]/6`, `text-[14px]/[1.5]`, `text-[12.5px]`, `text-[100px]`, plus sub-12px đối kháng (`text-[length:10px]`, `text-[length:11px]`, `text-[010px]`, `text-[10px]!`, `text-[10px]/4`, `text-[0.74rem]`), template literal, và import specifier                                                                                                        | Phân vùng kín: mọi `px >= 12` chỉ báo `vikini-design/no-px-font-size`; mọi `px < 12` (gồm `length:`, `010px`, `!`, `/4`) và `rem < 0.75` chỉ báo `vikini-design/no-sub-12px-text`; bỏ qua import specifier | Ranh giới `text-[0.75rem]`/`text-[0.9375rem]` pass `0` lỗi; `text-[11px]`/`text-[length:10px]`/`text-[010px]`/`text-[10px]!` trả `[]` ở `findPxFontSizeClasses` và chỉ sinh `["vikini-design/no-sub-12px-text"]` trong `lintTsx`; `0` false-positive trên `text-13`, `text-[var(--muted)]`, `text-(--text)`, `text-[#fff]`, `w-[16px]`, `my-text-[14px]` |
| `src/app/features/chat/components/InputForm.test.tsx:501`, `src/app/features/chat/components/SmartCode.test.tsx:88` (Loại C)   | Render `<InputForm />` và `<SmartCode inline />`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `textarea.className` chứa `"md:text-[0.9375rem]"`; inline `code.className` chứa `"text-13"`                                                                                                                | Không làm yếu assertion; đổi 1:1 theo hợp đồng typography mới đã duyệt                                                                                                                                                                                                                                                                                   |
| `src/app/features/chat/components/BubbleAvatar.test.tsx:57-58`, `src/app/features/chat/components/MessageActions.test.tsx:367` | Render `<BubbleAvatar />`, `<MessageActions />`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Tiếp tục pass 100% không cần chỉnh sửa                                                                                                                                                                     | Cấm xóa hoặc làm yếu assertion hồi quy âm `not.toContain("text-[10px]")`                                                                                                                                                                                                                                                                                 |
| Co-located component tests hiện có                                                                                             | `ComposerChip.test.tsx`, `ComposerOptionsSheet.test.tsx`, `ComposerToolsPopover.test.tsx`, `ChapterAiToolbar.test.tsx`, `NovelcrafterViewTabs.test.tsx`, `NovelcrafterOutlineBoard.test.tsx`, `NovelcrafterOutlineDetailPanel.test.tsx`, `library-card.test.tsx`, `GemModal.test.tsx`, `PersonaModal.test.tsx`, `FileLightbox.test.tsx`, `ImageLightbox.test.tsx` (chat & image-gen), `ImageCompareModal.test.tsx`, `ProjectSettingsModal.test.tsx`, `HeaderBar.test.tsx`, `ChapterQuickCheckDialog.test.tsx`, `SplitCompareSlider.test.tsx`, `StudioStage.test.tsx`, `SvgStageViewer.test.tsx` | Toàn bộ pass `100%` không cần sửa assertion                                                                                                                                                                | Mọi thất bại phát sinh phải phân loại theo `Loại A`/`B`/`C` trước khi xử lý                                                                                                                                                                                                                                                                              |

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

1. **Wiring Probes**:
   - Chạy `npx vitest run src/lib/utils/cn.test.ts scripts/vikini-design-lint.test.ts src/app/features/chat/components/InputForm.test.tsx src/app/features/chat/components/SmartCode.test.tsx src/app/features/chat/components/ComposerChip.test.tsx src/app/features/novelcrafter/components/NovelcrafterViewTabs.test.tsx --reporter=dot`.
   - Đọc lại toàn bộ `src/components/AGENTS.md` sau chỉnh sửa để xác nhận bullet `Typography & Viewport Units` nằm đúng sau dòng `12`, không lỗi chính tả hay shorthand prefix.
   - Chạy `node scripts/verify-docs.mjs --strict-shorthand` xác nhận `[1/5]..[5/5]` `PASS`, `src/components/AGENTS.md <= 24,000B`, và `docs/CHANGELOG.md < 35,000B`.
2. **Negative Probes**:
   - `git grep -n "text-\[.*px\]" -- src/` — chỉ được phép xuất hiện đúng `3` dòng negative regression test (`src/app/features/chat/components/BubbleAvatar.test.tsx:57-58`, `src/app/features/chat/components/MessageActions.test.tsx:367`) và **`0` dòng** trong file production.
   - `git grep -n "[^dls]vh" -- src/` (hoặc `git grep -n "\[.*[^dls]vh\]" -- src/`) — chỉ được phép xuất hiện duy nhất `src/app/features/chat/components/ChatApp.tsx:417` (`pt-[12vh] md:pt-[18vh]`) và **`0` dòng** `vh` còn sót trong modal/dialog/lightbox/popover/stage.
   - `git grep -n "h-screen" -- src/` — bắt buộc trả về **`0` kết quả** (xác nhận đã gỡ toàn bộ `max-h-screen` khỏi 3 admin dialogs và không còn `h-screen`/`min-h-screen`/`max-h-screen` nào ghi đè `dvh`).
   - Xác nhận `src/components/features/projects/CreateProjectModal.tsx:140,201` (`text-[var(--muted)]`) không bị `npm run lint` gắn cờ.
3. **Visual QA Gate (Playwright Screenshot Inspection)**:
   - Viết script Playwright tạm ngoài git (ví dụ trong thư mục scratch của session) và chạy qua `node scripts/visual-qa-runner.mjs --script <path>` (`stdio: "ignore"`).
   - Chụp PNG ở **Desktop (`1440×900`)** và **Mobile (`375×812`)** × **Dark** và **Light** trên các bề mặt chịu thay đổi (`/` chat landing & composer chips/popover/sheet, `/features/novelcrafter` nếu có thể truy cập hoặc các dialog/modal mở trực tiếp trên UI), đồng thời kiểm tra `document.documentElement.scrollWidth <= window.innerWidth` và `axe-core` (`0` lỗi serious/critical).
   - Bắt buộc gọi `read_file` trên từng file `.png` để mắt kiểm tra trực tiếp font-size, line-height, không tràn ngang, không cắt modal/sheet trên mobile, và độ tương phản.
4. **Full Verification Gate (PowerShell 5.1)**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand
   ```

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản đối kháng                                                                                                                                                                                                                                                                                | Biện pháp phòng ngừa kỹ thuật                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`tailwind-merge` xóa âm thầm `text-13` khi đi kèm `text-(--text)` trong `cn()`**: `src/app/features/chat/components/ComposerChip.tsx:24` và `src/app/features/novelcrafter/components/NovelcrafterViewTabs.tsx:83` bị mất font-size `13px` mà không báo lỗi TS hay ESLint.                               | Mở rộng `src/lib/utils/cn.ts` bằng `extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["13"] }] } } })` ở **Bước 1** trước khi chuyển `text-[13px]` ➔ `text-13`, và khóa bằng co-located `src/lib/utils/cn.test.ts`.                                                                                                                                                                                                                           |
| **Báo lỗi trùng hoặc lọt khe giữa `no-px-font-size` và `no-sub-12px-text`**: Nếu `SUB_12PX_CLASS_RE` bỏ qua `length:`/`010px`/`!`, các lớp `< 12px` dạng này lọt cả hai rule; ngược lại nếu `no-px-font-size` khớp `< 12px` sẽ gây báo trùng và làm gãy `TC-02` (`scripts/vikini-design-lint.test.ts:86`). | Hợp nhất chung `ARBITRARY_FONT_SIZE_CLASS_RE` và phân vùng bằng ngưỡng số (`findSub12PxClasses`: `px < 12                                                                                                                                                                                                                                                                                                                                                         |     | rem < 0.75`; `findPxFontSizeClasses`: `px >= 12`); khóa test đối kháng với `text-[11px]`, `text-[length:10px]`, `text-[010px]`, `text-[10px]!`, `text-[12px]`, và `text-[0.75rem]`. |
| **False positive của ESLint trên `text-[var(--muted)]` hoặc `no-useless-escape` trên chính file lint**: `src/components/features/projects/CreateProjectModal.tsx:140,201` dùng `text-[var(--muted)]`; escape `\[` trong character class regex bị `@eslint/js` chặn.                                        | Regex chỉ khớp đơn vị số + `px` (`([0-9]+(?:\.[0-9]+)?)px`) và viết character class không escape thừa (`[a-zA-Z0-9._[\]-]`); khóa test với `text-[var(--muted)]` và chạy `npm run lint` toàn repo (`eslint .` gồm cả `scripts/`).                                                                                                                                                                                                                                 |
| **Nhảy bố cục dọc (CLS) trên mobile khi đổi `src/app/features/chat/components/ChatApp.tsx:417` sang `dvh`**: `pt-[12vh] md:pt-[18vh]` là top padding trang cuộn; đổi sang `dvh` làm nội dung giật khi thanh địa chỉ mobile ẩn/hiện.                                                                        | Loại trừ tường minh `src/app/features/chat/components/ChatApp.tsx:417` khỏi danh sách đổi sang `dvh` và ghi rõ lý do trong Out of Scope + Negative Probe.                                                                                                                                                                                                                                                                                                         |
| **Chênh lệch `line-height` khi chuyển `text-[13px]` ➔ `text-13` hoặc `text-[16px]` ➔ `text-base`**: Token `text-13` gắn `--text-13--line-height: 1.4`.                                                                                                                                                     | Mọi khối cần giãn dòng riêng (`src/app/features/chat/components/ComposerToolsPopover.tsx:76` `leading-5`, `src/app/features/chat/components/SmartCode.tsx:159` `leading-6`, `src/app/features/novelcrafter/components/ChapterFeedbackCard.tsx:118,159` `leading-relaxed`, `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx:391` `LINE_HEIGHT_CLASS`) đều có utility `leading-*` ghi đè `--tw-leading`; xác minh thị giác qua Visual QA Gate. |

---

## Audit History

### Audit Run 1

- `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Check (`verify-plan.mjs`)**: `PASS (0 failures, 0 warnings)`; `CRITIC_REQUIRED yes (src/components/AGENTS.md)`.
- **Baseline Checks**: `node scripts/verify-docs.mjs --strict-shorthand` (`PASS` 5/5; `docs/CHANGELOG.md` `8,698B < 35,000B`), `npx vitest run scripts/vikini-design-lint.test.ts --reporter=dot` (`5/5 PASS`).
- **Prior Findings Check**: Lần rà soát đầu tiên (`N/A`).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                                | Bằng chứng                                                                                                                   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :-- | :--------------- | :-------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/app/admin/components/GemsManager.tsx:305`, `src/app/admin/components/PersonasManager.tsx:375`, `src/app/admin/components/RankModelsModal.tsx:73`, `src/components/ui/dialog.tsx:56` | `[SRC]` + `[CMD]` `git grep -n "h-screen" -- src/`                                                                           | Bỏ sót 3 admin `<DialogContent>` đang truyền `max-h-screen` (`max-height: 100vh` trong Tailwind v4). Do `tailwind-merge` xếp cả `screen` và giá trị tùy biến vào cùng nhóm `max-h`, `max-h-screen` chủ động xóa `max-h-[calc(100dvh-2rem)]` của `src/components/ui/dialog.tsx:56` và kéo 3 modal này về `100vh` (cắt nội dung trên mobile). Cần bổ sung 3 file này vào Mục 5 (Nhóm E), Bước 6 (gỡ `max-h-screen` để kế thừa `max-h-[calc(100dvh-2rem)]`), và thêm `git grep -n "h-screen" -- src/` vào Negative Probes ở Mục 7.                                                                                                                                                                           |
| 2   | `DEFECT`         | `[MAJOR]` | `scripts/vikini-design-lint.mjs:21-22`                                                                                                                                                   | `[SRC]` + `[ADV]`                                                                                                            | Lỗ hổng phân vùng giữa `no-sub-12px-text` và `no-px-font-size`: `findPxFontSizeClasses` chỉ báo `>= 12px` và dựa vào `SUB_12PX_CLASS_RE` để chặn `< 12px`, nhưng `SUB_12PX_CLASS_RE` tại `scripts/vikini-design-lint.mjs:21-22` không hỗ trợ tiền tố kiểu Tailwind v4 `length:` hay số `0` dẫn đầu (`text-[length:10px]`, `text-[length:11px]`, `text-[010px]`). Các lớp hợp lệ này trả về `[]` ở **cả hai** rule (lọt lưới `0` lỗi ESLint). Cần mở rộng `SUB_12PX_CLASS_RE` hỗ trợ `(?:length:)?0*` cho nhánh `px` và bổ sung test đối kháng (`text-[length:10px]`, `text-[010px]`) vào `scripts/vikini-design-lint.test.ts` (khẳng định chỉ báo `no-sub-12px-text`, không trùng với `no-px-font-size`). |
| 3   | `DEFECT`         | `[MINOR]` | `src/lib/utils/cn.ts:1-6`                                                                                                                                                                | `[SRC]`                                                                                                                      | Test Contract cho `src/lib/utils/cn.test.ts` nên bổ sung thêm 2 ca biên: `cn("text-13", "md:text-sm")` (giữ cả hai do khác breakpoint modifier) và `cn("text-13", "leading-6")` (xác nhận `leading-*` đứng sau `text-13` không bị gỡ, vì `tailwind-merge` đặt `conflictingClassGroups["font-size"] = ["leading"]`).                                                                                                                                                                                                                                                                                                                                                                                       |
| 4   | `RISK_DISMISSED` | `[NOTE]`  | `src/app/styles/themes/_shared/base.css:33-34`, `src/app/features/chat/components/ComposerChip.tsx:24`, `src/app/features/novelcrafter/components/NovelcrafterViewTabs.tsx:83`           | `[SRC]` + `[CMD]` `git grep -n "text-13" -- src/`                                                                            | Đã xác minh trực tiếp mã nguồn `tailwind-merge@3.4.0`: `extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["13"] }] } } })` ghi `nextPart.get("text").nextPart.get("13").classGroupId = "font-size"`, được `getGroupRecursive` khớp trước validator `isAny` của `text-color`. `text-13` chỉ xuất hiện tại `base.css:33-34` nên không gây xung đột trên 126 file gọi `cn()`, đồng thời bảo vệ an toàn `ComposerChip`, `NovelcrafterViewTabs`, và `ChapterAiToolbar`.                                                                                                                                                                                                                    |
| 5   | `RISK_DISMISSED` | `[NOTE]`  | `src/components/AGENTS.md:1-35`, `src/app/features/chat/components/ChatApp.tsx:417`, `scripts/verify-docs.mjs:133-149`                                                                   | `[SRC]` + `[CMD]` `git grep -ni "text-\[" -- src/`, `git grep -n "vh" -- src/`, `git grep -n "font-size" -- src/app/styles/` | Khớp 100% toàn bộ 17 file production (`35` dòng / `36` token) `text-[...px]`, 4 file test (`2` Loại C + `2` negative giữ nguyên), 26 dòng `vh` tường minh + 1 ngoại lệ chủ đích `ChatApp.tsx:417` (tránh CLS), và `src/app/styles/` sạch (`0` `vh`, chỉ dùng `em`). Ngân sách governance an toàn: `src/components/AGENTS.md` `4,686B -> 4,984B <= 24,000B` (`0` bảng GFM, `0` shorthand), `.agents/rules/{00-core,01-workflow}.md` không bị chạm, `docs/CHANGELOG.md` `8,698B -> 9,458B < 35,000B`.                                                                                                                                                                                                       |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / TS / ESLint)**: **FAIL** — `cn.ts` hợp lệ về kiểu với `tailwind-merge@3.4.0`, `PX_FONT_SIZE_CLASS_RE` không vi phạm `no-useless-escape`, nhưng lỗ hổng `text-[length:10px]` / `text-[010px]` lọt cả `no-sub-12px-text` lẫn `no-px-font-size` (`Finding #2`).
- **S2 (Lifecycle / Viewport & Layout)**: **FAIL** — 3 modal admin dùng `max-h-screen` (`100vh`) ghi đè `max-h-[calc(100dvh-2rem)]` của `DialogContent` (`Finding #1`). Ngoại lệ `ChatApp.tsx:417` và ghi đè `--tw-leading` qua `leading-*` trong Tailwind v4 đạt chuẩn.
- **S3 (DB / Migrations)**: `N/A` (không chạm Supabase schema, migration hay query).
- **S4 (State / `cn()` Merge)**: **PASS** — `text-13` thuộc `font-size`, giữ nguyên đồng thời `text-(--text)` / `text-(--muted)` / `text-(--on-accent)`, ghi đè đúng chiều `text-xs` ⇄ `text-13` ⇄ `text-sm`.
- **S5 (Security / Layer Boundaries)**: **PASS** — Không vi phạm `AF-01..AF-04`, không chạm auth/secret/`*.server.*`/`.agents/rules/`.
- **S6 (Governance Caps)**: **PASS** — `src/components/AGENTS.md` (`4,984B <= 24,000B`), `docs/CHANGELOG.md` (`9,458B < 35,000B`), `docs/plans/INDEX.md` đồng bộ qua `sync-plans-index.mjs`.

**Kết luận Audit Run 1**: Phát hiện `0` `[BLOCKER]`, `2` `[MAJOR]`, `1` `[MINOR]`. Yêu cầu `@planner` bổ sung sửa chữa cho `Finding #1` và `Finding #2` (khuyến nghị kèm `Finding #3`) trước khi rà soát lại và chuyển sang Independent Critic Pass.

[CHANGES_REQUESTED]

---

### Audit Run 2 — Independent Critic Pass

- `[REVIEWER_MODEL: Gemini 4 Neon (critic)]`
- **Pre-Check (`verify-plan.mjs`)**: `PASS (0 failures, 0 warnings)`; `CRITIC_REQUIRED yes (src/components/AGENTS.md)`; `SECTIONS 7/7`; toàn bộ `LINE_REF` `PASS`.
- **Independent Baseline Checks**:
  - `node scripts/verify-docs.mjs --strict-shorthand`: `PASS` (`5/5`; `docs/CHANGELOG.md` `8,698B < 35,000B`).
  - `npx vitest run scripts/vikini-design-lint.test.ts src/app/features/chat/components/InputForm.test.tsx src/app/features/chat/components/SmartCode.test.tsx src/app/features/chat/components/BubbleAvatar.test.tsx src/app/features/chat/components/MessageActions.test.tsx --reporter=dot`: `5/5` test files, `89/89` tests `PASS`.
  - Node adversarial harness (`--input-type=module`): `43/43` regex partition cases `PASS`, `0` ESLint `js.configs.recommended` issues (`[]`) trên `ARBITRARY_FONT_SIZE_CLASS_RE`, `12/12` `tailwind-merge@3.4.0` `extendTailwindMerge` cases `PASS`, `47/47` declared files (`46 [MODIFY]` tồn tại, `1 [NEW]` chưa tồn tại), `66/66` exact line-content targets khớp 100%.
- **Prior Findings Check (Audit Run 1)**:
  - **Finding #1 (`[MAJOR]` — 3 Admin Dialogs `max-h-screen`)**: `ĐÃ SỬA` — Đã bổ sung `src/app/admin/components/GemsManager.tsx:305`, `src/app/admin/components/PersonasManager.tsx:375`, `src/app/admin/components/RankModelsModal.tsx:73` vào Mục 5 (Nhóm E), Bước 6, và Negative Probe `git grep -n "h-screen" -- src/` (`0` kết quả kỳ vọng).
  - **Finding #2 (`[MAJOR]` — Khe hở phân vùng `no-sub-12px-text` vs `no-px-font-size`)**: `ĐÃ SỬA` — Hợp nhất `ARBITRARY_FONT_SIZE_CLASS_RE` dùng chung và phân vùng số (`px < 12 || rem < 0.75` vs `px >= 12`) cùng ca đối kháng trong Test Contract.
  - **Finding #3 (`[MINOR]` — Ca biên `cn.test.ts`)**: `ĐÃ SỬA` — Đã bổ sung `cn("text-13", "md:text-sm")` và `cn("text-13", "leading-6")` vào Bước 1 và Test Contract.

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                                                                                       | Bằng chứng                                                                              | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| :-- | :--------------- | :-------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[NOTE]`  | `src/app/admin/components/GemsManager.tsx:9,305`, `src/app/admin/components/PersonasManager.tsx:9,375`, `src/app/admin/components/RankModelsModal.tsx:6,73`, `src/components/ui/dialog.tsx:56`                                                  | `[SRC]` + `[CMD]` `git grep -n "screen" -- src/`, `git grep -n "vh" -- src/app/styles/` | Xác minh độc lập cả 3 admin modal đều import `DialogContent` từ `@/components/ui/dialog`, nơi `src/components/ui/dialog.tsx:56` đã cấp sẵn `max-h-[calc(100dvh-2rem)]`. Gỡ `max-h-screen` khôi phục đúng `dvh` mà không còn bất kỳ `h-screen`/`min-h-screen`/`max-h-screen` nào khác trong `src/` hay `vh` trong `src/app/styles/`.                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2   | `RISK_DISMISSED` | `[NOTE]`  | `scripts/vikini-design-lint.mjs:21-22,55-58,145-149`, `scripts/vikini-design-lint.test.ts:75-87`, `eslint.config.mjs:120-131`                                                                                                                   | `[SRC]` + `[CMD]` + `[ADV]` Node `43/43` + ESLint `Linter`                              | Kiểm thử độc lập `ARBITRARY_FONT_SIZE_CLASS_RE` và hàm lọc `Number.parseFloat` trên 43 đầu vào đối kháng (`text-[length:10px]`, `text-[length:11.99px]`, `text-[010px]`, `text-[00px]`, `text-[10px]!`, `!text-[10px]`, `text-[10px]/4`, `text-[10px]/[1.2]`, `text-[0.74rem]`, `text-[.74rem]`, `text-[length:0.74rem]`, `text-[12px]`, `text-[012px]`, `text-[length:12px]`, `text-[12.5px]`, `text-[0.75rem]`, `text-[0.9375rem]`, `text-[var(--text)]`, `text-[#fff]`, `text-13`, `leading-[1.7]`, `max-h-[12px]`, `my-text-[14px]`, `text-[14px]foo`, `@sm/chat:text-[13px]`, `data-[state=open]:text-[14px]`): **0 trùng lặp, 0 khe hở `px`, 0 false-positive**, và `eslint` `js.configs.recommended` báo `0` lỗi `no-useless-escape`. |
| 3   | `RISK_DISMISSED` | `[NOTE]`  | `src/lib/utils/cn.ts:1-6`, `src/app/features/chat/components/ComposerChip.tsx:23-32`, `src/app/features/novelcrafter/components/NovelcrafterViewTabs.tsx:82-87`, `src/app/features/novelcrafter/components/ChapterManuscriptEditor.tsx:387-393` | `[SRC]` + `[CMD]` + `[ADV]` `tailwind-merge@3.4.0` `12/12`                              | Kiểm thử trực tiếp `extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["13"] }] } } })`: bảo toàn `text-13` với `text-(--text)`/`--muted`/`--on-accent`/`text-left`, giữ cả hai ở `cn("text-13", "md:text-sm")` và `cn("text-13", "leading-6")`, ghi đè đúng chiều `text-xs` ➔ `text-13` ➔ `text-sm`. Rà soát toàn bộ call site `text-[13px]` (gồm `ChapterAiToolbar.tsx:194-202`, `ComposerChip.tsx:24`, `NovelcrafterViewTabs.tsx:83`): không có `leading-*` đứng trước `text-[13px]` trong `cn(...)`, nên `conflictingClassGroups["font-size"] = ["leading"]` không gây mất `line-height`.                                                                                                                             |
| 4   | `RISK_DISMISSED` | `[NOTE]`  | `src/components/AGENTS.md:1-35`, `eslint.config.mjs:120-131`, `scripts/sync-plans-index.mjs:1`, `scripts/visual-qa-runner.mjs:1`                                                                                                                | `[SRC]` + `[CMD]` `extractDeclaredFilesByTag` + `66/66` line probe + `git status`       | Xác minh đầy đủ 47 file khai báo (`46 [MODIFY]` tồn tại, `1 [NEW]` `src/lib/utils/cn.test.ts` chưa tồn tại), `66/66` mốc dòng + token khớp chính xác 100% mã nguồn thực tế (`17` file typography, `2` file test Loại C, `21` file viewport gồm `ChapterAiToolbar.tsx` + 3 admin dialogs), `.agents/rules/{00-core,01-workflow}.md` không bị sửa, và hạ tầng Visual QA Gate + `sync-plans-index.mjs` sẵn sàng.                                                                                                                                                                                                                                                                                                                                |
| 5   | `DEFECT`         | `[MINOR]` | `src/components/AGENTS.md:12`, `docs/CHANGELOG.md:11`, `scripts/verify-docs.mjs:12-13,558`                                                                                                                                                      | `[SRC]` + `[CMD]` `Buffer.byteLength`                                                   | Sai lệch số học nhỏ trong văn bản ước tính byte của kế hoạch: bullet thực tế ở Mục 6.4 dài `330B` (`+1` LF = `331B`, tổng `src/components/AGENTS.md` dự kiến `5,017B`, văn bản ghi `297B`/`4,984B`) và mục `docs/CHANGELOG.md` ở Mục 6.5 dài `886B` (tổng dự kiến `9,584B`, văn bản ghi `826B`/`9,524B`). Không ảnh hưởng an toàn: `5,017B <= 24,000B` (dư `18,983B`, `0` bảng GFM, `0` shorthand) và `9,584B < 35,000B` (dư `25,416B`); không chặn phê duyệt.                                                                                                                                                                                                                                                                               |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / TS / ESLint)**: **PASS** — `cn.ts` hợp lệ TS strict với `tailwind-merge@3.4.0`; `ARBITRARY_FONT_SIZE_CLASS_RE` đạt `43/43` ca đối kháng và `0` lỗi ESLint `no-useless-escape`; `eslint.config.mjs:120-131` bật `"vikini-design/no-px-font-size": "error"` đúng phạm vi `src/**/*.{ts,tsx}` (loại trừ test/spec).
- **S2 (Lifecycle / Viewport & Layout)**: **PASS** — Toàn bộ 18 file `vh` (`26` dòng / `28` token) và 3 admin `<DialogContent>` (`max-h-screen` gỡ sạch, kế thừa `max-h-[calc(100dvh-2rem)]`) chuyển sang `dvh`; ngoại lệ `ChatApp.tsx:417` (`pt-[12vh] md:pt-[18vh]`) giữ nguyên để tránh CLS khi cuộn trên mobile; `Visual QA Gate` kiểm tra Desktop `1440×900` & Mobile `375×812` × Dark/Light + `axe-core` + `read_file` PNG.
- **S3 (DB / Migrations)**: `N/A` (không chạm Supabase schema, migration, RLS hay query).
- **S4 (State / `cn()` Merge)**: **PASS** — `text-13` thuộc `font-size`, tương thích 100% với semantic color tokens, responsive modifiers (`md:text-sm`), và `leading-*` đứng sau (`SmartCode`, `ComposerToolsPopover`, `ChapterFeedbackCard`, `ChapterManuscriptEditor`).
- **S5 (Security / Layer Boundaries)**: **PASS** — Tuân thủ `AF-01..AF-04`, không chạm auth/secret/`*.server.*`/`.agents/rules/`, không thêm dependency ngoài kế hoạch.
- **S6 (Governance Caps)**: **PASS** — `src/components/AGENTS.md` dự kiến `5,004 chars / 5,017B <= 16,000 chars / 24,000B` (`0` bảng GFM, `0` shorthand prefix), `docs/CHANGELOG.md` dự kiến `9,584B < 35,000B`, `docs/plans/INDEX.md` đồng bộ qua `node scripts/sync-plans-index.mjs`.

**Kết luận Audit Run 2 (Independent Critic Pass)**: Phát hiện `0` `[BLOCKER]`, `0` `[MAJOR]`, `1` `[MINOR]`. Tất cả phát hiện của Audit Run 1 đã được xử lý triệt để và kiểm chứng độc lập trên mã nguồn thực tế. Phê duyệt kế hoạch thực thi.

[PLAN_APPROVED]
