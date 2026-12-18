# Implementation Plan: Modern Web Modernization — Phương án 1 (Baseline Web Platform, A11y, CSS, ES2023 & Safe Security Headers)

- **Date**: 2026-12-17
- **Status**: Completed
- **Revision**: 2
- **Author**: Subagent @planner ([PLANNER_MODEL: inherit])

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Hiện đại hóa toàn diện nền tảng web của Vikini theo **Phương án 1** của Modern Web Guidance audit (chuẩn Baseline 2026), giải quyết đồng thời 11 hạng mục giá trị cao / rủi ro thấp trên toàn bộ 4 tầng kiến trúc mà không làm thay đổi kiến trúc tổng thể hay hành vi sản phẩm hiện hữu:

1. **IME-safe Enter submit (13 handlers trên 12 file)**: Bổ sung điều kiện chặn IME composition (`if (e.nativeEvent.isComposing || e.keyCode === 229) return;`) đầu handler `onKeyDown` (khớp chuẩn `src/app/features/chat/components/InputForm.tsx:226`) để người dùng gõ tiếng Việt Telex/VNI hoặc CJK không bị gửi nhầm form hoặc đóng thanh tìm kiếm khi đang tổ hợp dấu.
2. **A11y — Forced Colors / High Contrast focus fallback**: Bổ sung `@media (forced-colors: active)` trong `src/app/styles/themes/_shared/utilities.css` để phục hồi viền focus (`outline: 2px solid Highlight`) cho 376 phần tử dùng Tailwind `focus-visible:outline-none focus-visible:ring-2` (bị mất `box-shadow` trong Windows High Contrast) và cho 3 wrapper chứa `[data-focus-ring="container"]` qua `:has(> [data-focus-ring="container"]:focus-visible)`.
3. **Dọn CSS lỗi thời & xác nhận xóa dead CSS**: Thay `word-break: break-word;` (deprecated) bằng `overflow-wrap: break-word;` tại `src/app/styles/themes/_shared/utilities.css:20`. _(Ghi nhận xác minh thực tế: `src/app/features/styles/shimmer.css` và import tương ứng tại `src/app/layout.tsx` đã được xóa trong Wave 3 `A6-14` và được chốt bằng test `src/lib/config/theme-config.test.ts:327-342` nên không cần xóa lại.)_
4. **Modern Scrollbars (`base.css` & `utilities.css`)**: Chuẩn hóa `scrollbar-color: var(--faint) transparent;` và `scrollbar-width: thin;` trên `:root` và `.custom-scrollbar`, di chuyển toàn bộ rule `::-webkit-scrollbar*` vào `@supports not (scrollbar-color: auto)` (kèm reset `scrollbar-width: auto;`), đồng thời nâng tương phản thumb từ `var(--line)` (~1.3:1) lên `var(--faint)` (>= 4.4:1 trên mọi bề mặt `--bg`/`--surface`/`--raised` ở cả 10 biến thể theme, đạt WCAG 1.4.11 >= 3:1).
5. **Dynamic Viewport Units (`100vh` → `100dvh`)**: Chuyển 6 file layout/screen từ `h-screen`/`min-h-screen`/`100vh` sang `h-dvh`/`min-h-dvh`/`100dvh` để tránh bị thanh địa chỉ di động che khuất nội dung.
6. **Browser UI Theming & Typography (`base.css`, `utilities.css`)**: Thêm `accent-color: var(--accent);` trên `:root`, `::selection` dùng `var(--accent)` / `var(--on-accent)` (đã được kiểm chứng >= 4.5:1 trên toàn bộ 10 theme tại `src/lib/config/theme-config.test.ts:204`), `text-wrap: pretty;` cho đoạn văn dài (`.chat-markdown p`, `[data-nc-manuscript] .ProseMirror p`) và `text-wrap: balance;` cho tiêu đề (`.chat-markdown :is(h1, h2, h3, h4)`, `[data-nc-manuscript] .ProseMirror h1/h2`).
7. **CSS `field-sizing: content` kèm `CSS.supports` guard**: Tách helper dùng chung `supportsFieldSizingContent()` tại `src/lib/utils/cssSupports.ts` (kèm co-located test), áp dụng `[field-sizing:content]` cho composer textarea trong `InputForm.tsx` (chỉ khi `!isPreview`, giữ `h-10` khi `isPreview=true`) và edit textarea trong `ChatBubble.tsx` (giữ `ChatBubble.tsx <= 495` dòng < Hard Max 500), đồng thời bảo vệ logic đo `scrollHeight` bằng `supportsFieldSizingContent()` (bảo toàn 100% fallback JS trên trình duyệt chưa hỗ trợ và giữ nguyên `.focus()` ở `ChatBubble.tsx`).
8. **ES2023 Copying Array Methods & Reverse Search (15 điểm trên 9 file)**: Chuyển `[...arr].reverse().find(...)` → `.findLast(...)` (3 điểm), `[...arr].reverse()` → `.toReversed()` (1 điểm), `[...arr].sort(...)` → `.toSorted(...)` (11 điểm), giảm cấp phát mảng trung gian và đảm bảo bất biến dữ liệu đầu vào.
9. **`Intl.RelativeTimeFormat` (`dateFormat.ts` & `ProjectChatView.tsx`)**: Chuẩn hóa `formatRelativeDate` sử dụng `Intl.RelativeTimeFormat` (cache theo locale, truyền `rtf.resolvedOptions().locale` sang `formatDateShort` + bọc `try/catch` fallback `"en-US"` cho cả `< 7` ngày và `>= 7` ngày, hỗ trợ `now` injection cho test tất định), thay thế helper tự tính `formatDate` trùng lặp trong `src/app/features/projects/components/ProjectChatView.tsx:55-70` bằng `formatRelativeDate`, xóa 2 khóa dịch chết `projectDateToday`/`projectDateYesterday` đối xứng ở `vi.ts` và `en.ts`, và bổ sung `src/lib/utils/dateFormat.test.ts`.
10. **`AbortSignal.timeout()` trong `decisionsClient.ts`**: Thay cặp thủ công `AbortController + setTimeout + clearTimeout` tại `src/lib/core/decisionsClient.ts:216-265` bằng `AbortSignal.timeout(timeoutMs)` kết hợp `AbortSignal.any(...)`, chạy `decisionsClient.test.ts` dưới `// @vitest-environment node` (khớp `src/lib/core/strataClient.test.ts:1`) để kiểm chứng timeout thực tế của Node 24 (`500ms`) + `TimeoutError` + Negative Probes không gọi `setTimeout` và dọn listener `removeEventListener`.
11. **Safe Security Headers trong `next.config.ts`**: Xóa header lỗi thời `X-XSS-Protection: 1; mode=block`, bổ sung `Cross-Origin-Opener-Policy: same-origin-allow-popups` và `Cross-Origin-Resource-Policy: same-origin`, nâng `base-uri 'self'` → `base-uri 'none'` trong CSP, bổ sung `src/lib/config/securityHeaders.test.ts`, và cập nhật `docs/security.md` + `docs/CHANGELOG.md`.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** thêm `content-visibility: auto` lên Chat message list hoặc Gallery grid (loại trừ rõ ràng theo Phương án 1 do rủi ro nhảy `scrollHeight` / scroll-anchor trong streaming chat).
- **KHÔNG** triển khai CSP nonce / `'strict-dynamic'` / `Reporting-Endpoints` hay thay đổi `script-src` / `style-src` trong `next.config.ts` (thuộc hạng mục riêng có middleware nonce).
- **KHÔNG** bật `enableSystem` trên `ThemeProvider` (giữ nguyên default sản phẩm `hoanghon-dark` và cơ chế chọn 5×2 theme hiện tại).
- **KHÔNG** thêm `Cross-Origin-Embedder-Policy` (COEP) vì sẽ phá việc tải ảnh Supabase Storage và font bên thứ ba không gửi CORP `cross-origin`.
- **KHÔNG** sửa đổi schema database Supabase, migration SQL, hay cơ chế mã hóa AES-256-GCM hiện có trong `codexEncryption.server.ts` / `storyEncryption.server.ts` (chỉ thay thế phép sắp xếp mảng bất biến `.toSorted()`).
- **KHÔNG** refactor hàng loạt các component UI khác ngoài danh sách file khai báo ở Mục 5.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Skill đã đọc bằng `read_file`                                    | Phạm vi áp dụng                                                     | Quyết định kỹ thuật chịu ảnh hưởng trực tiếp                                                                                                                                                                                                                                                                                                             |
| :-------------------------------------------------------------------------- | :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/rules/00-core.md`                                                  | Core invariants, boundary 4 tầng, cấm `any`/`console.log`           | Giữ strict TypeScript (`unknown` narrowing), co-located tests cho mọi file `src/lib/**`, không dùng lệnh git mutating.                                                                                                                                                                                                                                   |
| `.agents/rules/01-coding.md`                                                | File size limits, co-located tests, error handling                  | Kiểm tra giới hạn dòng file; bắt buộc co-located unit tests cho `dateFormat.ts`, `decisionsClient.ts`, `modelPricing.ts`, `codexContextEngine.ts`, `codexEncryption.server.ts`, `storyEncryption.server.ts`, `conversations.ts`.                                                                                                                         |
| `.agents/rules/02-quality.md`                                               | Quality Gates, Test Triage (Loại C), Visual QA Gate                 | Phân loại rõ cập nhật `TC-DEC-04` trong `decisionsClient.test.ts` là Loại C (Approved Spec Change, không hạ chuẩn assertion); bắt buộc Playwright Visual QA Gate (Desktop `1440×900` + Mobile `375×812` × Dark/Light) + cập nhật `docs/CHANGELOG.md`.                                                                                                    |
| `.agents/rules/03-ui.md`                                                    | Vikini 3.0 tokens, A11y focus rings, Visual QA                      | Dùng thuần semantic tokens (`--accent`, `--on-accent`, `--faint`, `--muted`), không thêm màu cứng hay `style={{}}` mới; đảm bảo focus ring hiển thị trong Forced Colors Mode.                                                                                                                                                                            |
| `.agents/rules/04-bilingual.md` & `.agents/skills/add-translation/SKILL.md` | Quy tắc song ngữ VI/EN & parity                                     | Khi thay thế helper ngày tự viết trong `ProjectChatView.tsx` bằng `formatRelativeDate` (`Intl.RelativeTimeFormat`), xóa đối xứng 2 khóa chết `projectDateToday`/`projectDateYesterday` ở cả `vi.ts` và `en.ts`, giữ parity 100%.                                                                                                                         |
| `.agents/rules/05-plan-review.md`                                           | Code Freeze, Plan Scope Guard, Independent Critic Pass              | Khai báo chính xác từng file `[NEW]`/`[MODIFY]` trong `## Technical Plan`; chạm `next.config.ts` & `*.server.ts` kích hoạt `CRITIC_REQUIRED yes` → hoàn thiện S1–S6 & Adversarial Timelines.                                                                                                                                                             |
| `.agents/skills/api-patterns/SKILL.md`                                      | Chuẩn API routes (`chatStreamCore.ts`, `edit-image-multi/route.ts`) | Bảo toàn nguyên vẹn auth (`await auth()` + `checkDailyMessageLimit` tại `src/app/api/chat-stream/route.ts:50-58` và `await auth()` + `consumeRateLimit` + `getUserProfile(userId)` tại `src/app/api/edit-image-multi/route.ts:50-55,128-139`), Zod validation, `AppError` envelope và `finally` cleanup khi thay `.reverse().find()` bằng `.findLast()`. |
| `.agents/skills/vikini-investigate/SKILL.md`                                | Blast-radius & đọc nguồn thực tế                                    | Đã truy vết toàn bộ caller của `formatRelativeDate`, `data-focus-ring="container"`, `shimmer.css`, `projectDate*`, `public/` và các test hiện hữu trước khi lập kế hoạch.                                                                                                                                                                                |
| `modern-web-guidance` (`SKILL.md`)                                          | Chuẩn nền tảng web hiện đại & chiến lược fallback                   | Giữ inline IME guard cho `legacy-scan` 0 finding; dùng `@supports not (scrollbar-color: auto)` fallback; bảo vệ `field-sizing: content` bằng `CSS.supports(...)`; dùng `Intl.RelativeTimeFormat`, `AbortSignal.timeout`, ES2023 copying methods, COOP/CORP/CSP `base-uri 'none'`.                                                                        |
| `docs/security.md`                                                          | Baseline bảo mật & headers hiện tại                                 | Xác minh tính tương thích của COOP/CORP/`base-uri 'none'` với NextAuth v5, Supabase Storage và CSP production hiện tại (`docs/security.md:195`); cập nhật living doc sau triển khai.                                                                                                                                                                     |
| `.agents/agents/reviewer/evidence-bar.md` & `mental-simulation.md`          | Tiêu chuẩn bằng chứng & 6 kịch bản S1–S6                            | Cung cấp đầy đủ `[SRC]`, `[CMD]`, `[URL]`, Adversarial Timelines 4 trục, Wiring Probes & Negative Probes.                                                                                                                                                                                                                                                |

---

### 3. Assumptions & Cross-Task Dependencies

| ID     | Giả định / Phát hiện thực tế                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Bằng chứng `[SRC]` / `[CMD]`                                                                                                                                                                                                                                        |
| :----- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A1** | `src/app/features/styles/shimmer.css` và dòng import trong `src/app/layout.tsx` **đã bị xóa sẵn** ở Wave 3 (`A6-14`) trong working tree hiện tại và đang được khóa bằng test `TC-11`. Không đưa vào `[DELETE]` nữa để tránh xung đột với trạng thái thực tế.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `[CMD]` `git status --short`: `D src/app/features/styles/shimmer.css`; `[SRC]` `src/app/layout.tsx:1-64` (0 import `shimmer.css`), `src/lib/config/theme-config.test.ts:327-342`.                                                                                   |
| **A2** | `tsconfig.json` cấu hình `"lib": ["dom", "dom.iterable", "esnext"]`, `typescript@^5.9.3`, và `package.json` khóa `engines.node: "24.x"`. Do đó `Array.prototype.findLast`, `toReversed`, `toSorted`, `AbortSignal.timeout`, `AbortSignal.any`, và `Intl.RelativeTimeFormat` đều có sẵn type definitions và native runtime ở Node 24 + trình duyệt hiện đại (không cần polyfill).                                                                                                                                                                                                                                                                                                                                                                 | `[SRC]` `tsconfig.json:3`, `package.json:115,119`.                                                                                                                                                                                                                  |
| **A3** | `src/lib/config/theme-config.test.ts:220` đọc token dark-mode từ `base.css` bằng regex `baseCss.match(/:root\s*\{([^}]+)\}/)` — khớp **block `:root` đầu tiên**. Do đó `accent-color`, `scrollbar-color`, `scrollbar-width` PHẢI đặt bên trong block `:root` hiện có (`src/app/styles/themes/_shared/base.css:70-134`), TUYỆT ĐỐI không mở block `:root` mới trước dòng 70.                                                                                                                                                                                                                                                                                                                                                                      | `[SRC]` `src/lib/config/theme-config.test.ts:220`, `src/app/styles/themes/_shared/base.css:70-134`.                                                                                                                                                                 |
| **A4** | Tất cả 10 biến thể theme (`5 families × dark/light`) đều đã được test toán học đảm bảo `--faint` vs `--bg` >= `4.5:1`, `--faint` vs `--raised` >= `4.5:1`, và `--on-accent` vs `--accent` >= `4.5:1`. Do đó dùng `var(--faint)` cho scrollbar thumb và `var(--accent)` / `var(--on-accent)` cho `::selection` tự động đạt WCAG 1.4.11 (>= 3:1) và WCAG 1.4.3 (>= 4.5:1) trên 10/10 theme.                                                                                                                                                                                                                                                                                                                                                        | `[SRC]` `src/lib/config/theme-config.test.ts:197-216`, `src/app/styles/themes/hoanghon.css:6-34`, `src/app/styles/themes/than.css:6-34`.                                                                                                                            |
| **A5** | Chỉ có đúng 3 input trong toàn bộ codebase dùng `data-focus-ring="container"` (`src/app/features/chat/components/CommandPalette.tsx:244`, `src/app/features/chat/components/ModelComparisonDialog.tsx:149`, `src/app/features/chat/components/ModelPickerList.tsx:144`), và cả 3 đều nằm trực tiếp dưới phần tử cha (`<label>` hoặc `<div>`) chịu trách nhiệm vẽ focus indicator. Do đó `:has(> [data-focus-ring="container"]:focus-visible)` phủ 100% các trường hợp này trong Forced Colors Mode.                                                                                                                                                                                                                                              | `[SRC]` `src/app/features/chat/components/CommandPalette.tsx:225-247`, `src/app/features/chat/components/ModelComparisonDialog.tsx:139-154`, `src/app/features/chat/components/ModelPickerList.tsx:130-154`, `src/app/styles/themes/_shared/utilities.css:194-196`. |
| **A6** | `happy-dom@^20.0.11` (`vitest.config.ts:8`) cài đặt `CSS.supports() { return true; }` (`node_modules/happy-dom/lib/css/CSS.js:48-50` — **luôn trả `true`**). Do đó khi `src/app/features/chat/components/InputForm.tsx:214-222` bỏ qua đo `scrollHeight` lúc `supportsFieldSizingContent() === true`, test fallback JS hiện hữu tại `src/app/features/chat/components/InputForm.test.tsx:484-516` (`expect(textarea.style.height).toBe("140px")`) PHẢI stub tường minh `CSS.supports` trả `false` cho nhánh fallback JS (và thêm test stub `true` cho nhánh CSS native, khôi phục trong `afterEach`). Quét `git grep -n "scrollHeight\|style\.height" src/app/features/chat/` xác nhận không có test nào khác phụ thuộc `textarea.style.height`. | `[SRC]` `vitest.config.ts:8`, `node_modules/happy-dom/lib/css/CSS.js:48-50`, `src/app/features/chat/components/InputForm.test.tsx:484-516`, `src/app/features/chat/components/InputForm.tsx:161,214-222,256,367`.                                                   |
| **A7** | `formatRelativeDate` trong `src/lib/utils/dateFormat.ts:67` hiện chưa có caller nào trong `src/`, trong khi `src/app/features/projects/components/ProjectChatView.tsx:55-70` tự định nghĩa hàm `formatDate` thủ công và là caller duy nhất của `projectDateToday`/`projectDateYesterday` (`src/lib/utils/translations/en.ts:905-906`, `src/lib/utils/translations/vi.ts:913-914`). Không có test nào trong `requiredKeys.test.ts` hay `index.test.ts` phụ thuộc 2 khóa này. Ngoài ra `formatDateShort` (`src/lib/utils/dateFormat.ts:47-61`) chưa bọc `try/catch` quanh `new Intl.DateTimeFormat`, nên cần truyền `rtf.resolvedOptions().locale` + bọc `try/catch` fallback `"en-US"` để an toàn ở cả mốc `>= 7 ngày`.                           | `[SRC]` `src/lib/utils/dateFormat.ts:47-94`, `src/app/features/projects/components/ProjectChatView.tsx:55-70`, `src/lib/utils/translations/en.ts:905-906`, `src/lib/utils/translations/vi.ts:913-914`, `src/lib/utils/translations/requiredKeys.test.ts:6-63`.      |
| **A8** | `src/lib/core/decisionsClient.test.ts` hiện không có directive `// @vitest-environment node` nên chạy dưới `happy-dom` (`vitest.config.ts:8`), nơi `AbortSignal.timeout()` gọi `window.setTimeout` không unref (`node_modules/happy-dom/lib/fetch/AbortSignal.js:109-116`). Thêm `// @vitest-environment node` ở dòng 1 (khớp `src/lib/core/strataClient.test.ts:1`) để chạy native Node 24 `AbortSignal.timeout()` unref'd, và cập nhật `TC-DEC-04` / `NP-05b` (Spec Change Loại C) với real timer `500ms` (`MIN_TIMEOUT_MS`) + spy `AbortSignal.timeout` + Negative Probes `vi.spyOn(globalThis, "setTimeout")` (0 calls) và spy `removeEventListener` (thay cho `vi.getTimerCount()` vô nghĩa dưới real timers).                              | `[SRC]` `src/lib/core/decisionsClient.ts:215-265`, `src/lib/core/decisionsClient.test.ts:165-208`, `src/lib/core/strataClient.test.ts:1`, `node_modules/happy-dom/lib/fetch/AbortSignal.js:109-116`.                                                                |
| **A9** | Thư mục `public/` chỉ chứa asset nội bộ (`public/assets/providers/*`, `public/styles/*`, `public/templates/*`) dùng bởi chính Vikini, không có widget/embed bên thứ ba; không có thẻ `<base>` nào trong `src/`; Next.js 16 App Router không dùng thẻ `<base>`. Do đó `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, và `base-uri 'none'` đều tương thích hoàn toàn với NextAuth v5 (Google OAuth), Supabase images, `/templates/*`, `/styles/*`, và `next/image`.                                                                                                                                                                                                                          | `[SRC]` `next.config.ts:40-113`, `docs/security.md:139-159,195`; `[CMD]` `git grep -n "<base" src/` (0 hits), `git ls-files public/`.                                                                                                                               |

#### Cross-Task Dependencies

- `ProjectChatView.tsx` vừa nhận thay đổi ES2023 (`.toSorted()` ở dòng 47) vừa chuyển sang dùng `formatRelativeDate` từ `src/lib/utils/dateFormat.ts` (Mục 9) — triển khai `dateFormat.ts` trước khi cập nhật `ProjectChatView.tsx` và xóa 2 khóa dịch chết ở `vi.ts`/`en.ts`.
- `CodexProgressionsSection.tsx` vừa nhận IME guard (dòng 150) vừa nhận `.toSorted()` (dòng 38) — gộp trong một lượt chỉnh sửa sạch trên cùng file.
- `base.css` và `utilities.css` kết hợp các hạng mục 2, 3, 4, 6 — kiểm chứng đồng thời bằng `theme-config.test.ts` và Playwright Visual QA Gate (bao gồm `forcedColors: "active"`).

---

### 4. Bảng Verified Versions

| Công nghệ / Web API / Package                                 | Phiên bản / Baseline Status (2026)                                                                                                                   | Nguồn xác minh (`[SRC]` / `[URL]`)                                                                               |
| :------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| `next`                                                        | `^16.5.1` (App Router, standalone, hỗ trợ `base-uri 'none'`)                                                                                         | `[SRC]` `package.json:68`; `[URL]` https://nextjs.org/docs/app/guides/content-security-policy                    |
| `react` / `react-dom`                                         | `^19.2.3` (`React.KeyboardEvent.nativeEvent.isComposing`)                                                                                            | `[SRC]` `package.json:73-74`                                                                                     |
| `tailwindcss` / `@tailwindcss/postcss`                        | `^4.1.18` (Cascade Layers `@layer utilities`, `h-dvh`, `min-h-dvh`, arbitrary `[field-sizing:content]`)                                              | `[SRC]` `package.json:54,113`, `src/app/globals.css:6`                                                           |
| `typescript`                                                  | `^5.9.3` (`strict: true`, `lib: ["dom", "dom.iterable", "esnext"]`)                                                                                  | `[SRC]` `package.json:115`, `tsconfig.json:3,6`                                                                  |
| `vitest` / `happy-dom` / `@playwright/test`                   | `^4.1.12` / `^20.0.11` / `^1.62.1`                                                                                                                   | `[SRC]` `package.json:89,106,116`                                                                                |
| Node.js Runtime                                               | `24.x` (Native `AbortSignal.timeout`, `AbortSignal.any`, ES2023 Array methods)                                                                       | `[SRC]` `package.json:119`                                                                                       |
| CSS `forced-colors` & `:focus-visible` & `:has()`             | Baseline Widely Available (Chrome/Edge, Firefox, Safari)                                                                                             | `[URL]` https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors                                    |
| CSS `scrollbar-color` & `scrollbar-width`                     | Baseline Widely Available 2026 (Firefox 64+, Chrome/Edge 121+, Safari 26.2+); fallback `@supports not (scrollbar-color: auto)`                       | `[URL]` https://developer.mozilla.org/en-US/docs/Web/CSS/scrollbar-color                                         |
| CSS `dvh` (Dynamic Viewport Height)                           | Baseline Widely Available (Chrome/Edge 108+, Firefox 101+, Safari 15.4+)                                                                             | `[URL]` https://developer.mozilla.org/en-US/docs/Web/CSS/length#relative_length_units_based_on_viewport          |
| CSS `field-sizing: content`                                   | Baseline Newly Available 2026 (Chrome/Edge 123+, Firefox 152+, Safari 26.2+); bắt buộc giữ JS fallback qua `CSS.supports("field-sizing", "content")` | `[URL]` https://developer.mozilla.org/en-US/docs/Web/CSS/field-sizing                                            |
| CSS `text-wrap: pretty` / `balance` & `accent-color`          | `balance` & `accent-color` Widely Available; `pretty` progressive enhancement (Chromium + Safari, degrade an toàn ở Gecko)                           | `[URL]` https://developer.mozilla.org/en-US/docs/Web/CSS/text-wrap                                               |
| ES2023 `Array.prototype.toSorted` / `toReversed` / `findLast` | Baseline Widely Available (Chrome 97/110+, Safari 15.4/16+, Firefox 104/115+, Node 20+)                                                              | `[URL]` https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/toSorted          |
| `Intl.RelativeTimeFormat`                                     | Baseline Widely Available (tất cả engine hiện đại + Node 24)                                                                                         | `[URL]` https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/RelativeTimeFormat |
| `AbortSignal.timeout()` & `AbortSignal.any()`                 | Baseline Widely Available (Chrome 124+, Firefox 100/124+, Safari 16/17.4+, Node 20+)                                                                 | `[URL]` https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static                              |
| HTTP `COOP` / `CORP` / deprecate `X-XSS-Protection`           | MDN & OWASP 2026 standard: xóa `X-XSS-Protection`, bật `COOP: same-origin-allow-popups`, `CORP: same-origin`, CSP `base-uri 'none'`                  | `[URL]` https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-XSS-Protection                     |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### A. Mã nguồn ứng dụng (`[NEW]` — 1 file, `[MODIFY]` — 34 files)

**Nhóm 1 — IME-safe Enter submit (12 files):**

- `[MODIFY]` `src/app/features/image-gen/components/StudioComposer.tsx` — thêm IME guard đầu `onKeyDown` (`:273`).
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterFindReplaceBar.tsx` — thêm IME guard đầu `onKeyDown` (`:189`).
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterSelectionToolbar.tsx` — thêm IME guard đầu `onKeyDown` (`:263`).
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx` — thêm IME guard đầu `onKeyDown` (`:97`).
- `[MODIFY]` `src/app/features/novelcrafter/components/CodexChipEditor.tsx` — thêm IME guard đầu `onKeyDown` (`:70`).
- `[MODIFY]` `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx` — thêm IME guard đầu `onKeyDown` (`:150`) và chuyển `[...progressions].sort` → `progressions.toSorted` (`:38`).
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx` — thêm IME guard đầu `onKeyDown` (`:193`).
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx` — thêm IME guard đầu 2 handler `onKeyDown` (`:161` và `:305`).
- `[MODIFY]` `src/app/features/novelcrafter/components/PlotMatrixCellPopover.tsx` — thêm IME guard đầu `onKeyDown` (`:114`).
- `[MODIFY]` `src/app/features/novelcrafter/components/prompt-studio/PromptStudioPresetBar.tsx` — thêm IME guard đầu `onKeyDown` (`:133`).
- `[MODIFY]` `src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx` — thêm IME guard đầu `onKeyDown` (`:209`).
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx` — thêm IME guard đầu `onKeyDown` (`:156`).

**Nhóm 2, 3, 4, 6 — CSS Modern Platform (2 files):**

- `[MODIFY]` `src/app/styles/themes/_shared/base.css` — thêm `accent-color: var(--accent)`, `scrollbar-color: var(--faint) transparent`, `scrollbar-width: thin` vào block `:root` hiện có (`:70-134`); thêm `::selection` (`--accent`/`--on-accent`); bọc fallback `::-webkit-scrollbar*` trong `@supports not (scrollbar-color: auto)` (`:169-181`).
- `[MODIFY]` `src/app/styles/themes/_shared/utilities.css` — thay `word-break: break-word` → `overflow-wrap: break-word` (`:20`); thêm `text-wrap: pretty` cho `.chat-markdown p` & `[data-nc-manuscript] .ProseMirror p`, `text-wrap: balance` cho headings (`:18-22`, `:327-351`); thêm unlayered `@media (forced-colors: active)` focus-visible + `[data-focus-ring="container"]` fallback ngay sau `@layer base` (`:201`); chuẩn hóa `.custom-scrollbar` dùng `scrollbar-color: var(--faint) transparent` + `@supports not (scrollbar-color: auto)` (`:275-301`).

**Nhóm 5 — Dynamic Viewport `100dvh` (6 files):**

- `[MODIFY]` `src/app/features/image-gen/components/ImageGenStudio.tsx` — `h-screen` → `h-dvh` (`:55`, `:84`).
- `[MODIFY]` `src/app/layout.tsx` — `min-h-screen` → `min-h-dvh` (`:54`).
- `[MODIFY]` `src/app/page.tsx` — `h-screen` → `h-dvh` (`:9`).
- `[MODIFY]` `src/app/admin/components/AdminDashboard.tsx` — `min-h-screen` → `min-h-dvh` (`:46`).
- `[MODIFY]` `src/app/components/AccessPendingScreen.tsx` — `min-h-screen` → `min-h-dvh` (`:10`).
- `[MODIFY]` `src/app/components/GlobalErrorView.tsx` — `minHeight: "100vh"` → `minHeight: "100dvh"` (`:54`).

**Nhóm 7 — CSS `field-sizing: content` + `CSS.supports` guard (1 file mới + 2 files sửa):**

- `[NEW]` `src/lib/utils/cssSupports.ts` — helper dùng chung `supportsFieldSizingContent(): boolean` kiểm tra an toàn `typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("field-sizing", "content")` (tránh lặp mã và giữ `ChatBubble.tsx` < Hard Max 500 dòng).
- `[MODIFY]` `src/app/features/chat/components/InputForm.tsx` — import `supportsFieldSizingContent`, guard effect `scrollHeight` (`:214-222`), reset `style.height = ""` tại cả `dispatchSend` (`:161`) và image submit (`:256`), áp `[field-sizing:content]` khi `!isPreview` và giữ `h-10` khi `isPreview` (`:367`).
- `[MODIFY]` `src/app/features/chat/components/ChatBubble.tsx` — import `supportsFieldSizingContent`, guard `style.height` trong `useEffect` (`:142-148`, giữ nguyên `.focus()`) và `onChange` (`:275-282`), thêm `[field-sizing:content]` vào edit `<Textarea>` (`:283`); giữ tổng số dòng `<= 495` (`< 500` Hard Max).

**Nhóm 8 — ES2023 Array Methods (8 files mới + `CodexProgressionsSection.tsx` đã liệt kê ở Nhóm 1):**

- `[MODIFY]` `src/app/api/chat-stream/chatStreamCore.ts` — `.findLast()` (`:508`).
- `[MODIFY]` `src/app/api/edit-image-multi/route.ts` — `.findLast()` (`:72`, `:175-177`).
- `[MODIFY]` `src/lib/features/chat/conversations.ts` — `.toReversed()` (`:974`).
- `[MODIFY]` `src/app/features/projects/components/ProjectChatView.tsx` — `.toSorted()` (`:47`) + dùng `formatRelativeDate` từ `@/lib/utils/dateFormat` thay `formatDate` nội bộ (`:55-70`, `:165`).
- `[MODIFY]` `src/lib/core/modelPricing.ts` — `.toSorted()` (`:367`, `:370`, `:378`, `:385`).
- `[MODIFY]` `src/lib/features/novelcrafter/codexContextEngine.ts` — `.toSorted()` (`:55`).
- `[MODIFY]` `src/lib/features/novelcrafter/codexEncryption.server.ts` — `.toSorted()` (`:108`).
- `[MODIFY]` `src/lib/features/novelcrafter/storyEncryption.server.ts` — `.toSorted()` (`:285`, `:336`, `:340`).

**Nhóm 9 — `Intl.RelativeTimeFormat` & Bilingual Dead Keys (3 files + `ProjectChatView.tsx` ở trên):**

- `[MODIFY]` `src/lib/utils/dateFormat.ts` — hiện đại hóa `formatRelativeDate` dùng `Intl.RelativeTimeFormat` với cache theo locale và tham số tùy chọn `now: Date = new Date()` (`:67-94`).
- `[MODIFY]` `src/lib/utils/translations/vi.ts` — xóa khóa chết `projectDateToday`, `projectDateYesterday` (`:913-914`).
- `[MODIFY]` `src/lib/utils/translations/en.ts` — xóa khóa chết `projectDateToday`, `projectDateYesterday` (`:905-906`).

**Nhóm 10 — `AbortSignal.timeout()` (1 file):**

- `[MODIFY]` `src/lib/core/decisionsClient.ts` — thay `AbortController` + `setTimeout`/`clearTimeout` bằng `AbortSignal.timeout(timeoutMs)` (`:216-265`).

**Nhóm 11 — Safe Security Headers (1 file):**

- `[MODIFY]` `next.config.ts` — xóa `X-XSS-Protection` (`:61-64`), thêm `Cross-Origin-Opener-Policy: same-origin-allow-popups` và `Cross-Origin-Resource-Policy: same-origin`, nâng `base-uri 'self'` → `base-uri 'none'` (`:84`).

#### B. Co-Located Tests (`[NEW]` 3 files, `[MODIFY]` 18 files)

- `[NEW]` `src/lib/utils/cssSupports.test.ts`
- `[NEW]` `src/lib/utils/dateFormat.test.ts`
- `[NEW]` `src/lib/config/securityHeaders.test.ts`
- `[MODIFY]` `src/lib/core/decisionsClient.test.ts`
- `[MODIFY]` `src/lib/config/theme-config.test.ts`
- `[MODIFY]` `src/app/features/chat/components/InputForm.test.tsx`
- `[MODIFY]` `src/app/features/chat/components/ChatBubble.test.tsx`
- `[MODIFY]` `src/app/features/image-gen/components/StudioComposer.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterFindReplaceBar.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterSelectionToolbar.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/ChapterSnapshotsModal.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.test.tsx`
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx`
- `[MODIFY]` `src/app/features/projects/components/ProjectChatView.test.tsx`
- `[MODIFY]` `src/lib/core/modelPricing.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexContextEngine.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/codexEncryption.server.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/storyEncryption.server.test.ts`
- `[MODIFY]` `src/lib/features/chat/conversations.test.ts`
- `[MODIFY]` `src/app/api/chat-stream/chatStreamCore.test.ts`
- `[MODIFY]` `src/app/api/edit-image-multi/route.test.ts`

#### C. Living Docs (`[MODIFY]` — 2 files)

- `[MODIFY]` `docs/security.md` — cập nhật mục headers bảo mật (`:195`).
- `[MODIFY]` `docs/CHANGELOG.md` — thêm entry phát hành mới nhất cho Phương án 1 Modern Web Modernization.

---

### 6. Caller-First Design Sketch

#### 6.1 IME Guard Pattern (13 handlers across 12 components)

```tsx
// Đặt ở dòng đầu tiên trong onKeyDown (trước e.preventDefault() và mọi nhánh Enter/Escape)
onKeyDown={(e) => {
  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
  if (e.key === "Enter") {
    e.preventDefault();
    handleAction();
  }
}}
```

- **Tại sao đặt inline?** Bộ quy tắc tĩnh `modern-web-guidance legacy-scan` kiểm tra trực tiếp thân handler `onKeyDown` có chứa `isComposing` / `keyCode === 229`; đặt inline đảm bảo `legacy-scan` trả 0 finding mà không thêm hàm trung gian.
- **Lợi ích phụ cho `Escape`**: Trong `ChapterFindReplaceBar`, `ChapterSelectionToolbar`, `ChapterSnapshotsModal`, `NovelcrafterLeftNavigator`, return sớm khi đang gõ dấu giúp phím `Escape` chỉ hủy bộ gõ IME thay vì đóng đột ngột modal/thanh tìm kiếm.

#### 6.2 Forced Colors, Scrollbars, Browser Theming & Typography (CSS Layer Order)

```css
/* src/app/styles/themes/_shared/base.css — TRONG block :root hiện có (:70-134) */
:root {
  color-scheme: dark;
  accent-color: var(--accent);
  scrollbar-color: var(--faint) transparent;
  scrollbar-width: thin;
  /* ... các token hiện có giữ nguyên ... */
}

/* Sau body { ... } (:167) */
::selection {
  background-color: var(--accent);
  color: var(--on-accent);
}

/* Thay thế khối ::-webkit-scrollbar cũ (:169-181) */
@supports not (scrollbar-color: auto) {
  :root {
    scrollbar-width: auto;
  }
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  ::-webkit-scrollbar-thumb {
    background: var(--faint);
    border-radius: 9999px;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: var(--muted);
  }
  ::-webkit-scrollbar-corner {
    background: transparent;
  }
}
```

```css
/* src/app/styles/themes/_shared/utilities.css */
@layer components {
  .chat-markdown {
    overflow-wrap: break-word;
  }
  .chat-markdown p {
    text-wrap: pretty;
  }
  .chat-markdown :is(h1, h2, h3, h4) {
    text-wrap: balance;
  }
}

/* Unlayered — thắng @layer utilities (focus-visible:outline-none) KHÔNG cần !important */
@media (forced-colors: active) {
  :focus-visible:not([data-focus-ring="container"]) {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
  :has(> [data-focus-ring="container"]:focus-visible) {
    outline: 2px solid Highlight;
    outline-offset: 2px;
  }
}

.custom-scrollbar {
  scrollbar-width: thin;
  scrollbar-color: var(--faint) transparent;
}
@supports not (scrollbar-color: auto) {
  .custom-scrollbar {
    scrollbar-width: auto;
  }
  .custom-scrollbar::-webkit-scrollbar {
    width: 5px;
    height: 5px;
  }
  .custom-scrollbar::-webkit-scrollbar-track {
    background: transparent;
  }
  .custom-scrollbar::-webkit-scrollbar-thumb {
    background: var(--faint);
    border-radius: 9999px;
  }
  .custom-scrollbar::-webkit-scrollbar-thumb:hover {
    background: var(--muted);
  }
}

/* Novelcrafter ProseMirror (:327-351) */
[data-nc-manuscript] .ProseMirror p {
  margin-bottom: 0.9em;
  text-wrap: pretty;
}
[data-nc-manuscript] .ProseMirror h1 {
  /* + text-wrap: balance; */
}
[data-nc-manuscript] .ProseMirror h2 {
  /* + text-wrap: balance; */
}
```

#### 6.3 `field-sizing: content` với `CSS.supports` Guard (`src/lib/utils/cssSupports.ts`, `InputForm.tsx`, `ChatBubble.tsx`)

```ts
// src/lib/utils/cssSupports.ts
export function supportsFieldSizingContent(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("field-sizing", "content")
  );
}
```

- **`InputForm.tsx`** (import `supportsFieldSizingContent` từ `@/lib/utils/cssSupports`, tổng ~485 dòng `<= 500`):
  - Effect (`:214-222`): nếu `isPreview || !input || supportsFieldSizingContent()` → đặt `textareaRef.current.style.height = ""` và `return`; ngược lại giữ fallback `scrollHeight` (tối đa `200px`).
  - Submit resets (`:161` trong `dispatchSend` và `:256` trong image submit): đặt `style.height = ""` thay vì `"auto"`.
  - Class `<Textarea>` (`:367`): khi `isPreview` dùng `h-10 text-(--muted) italic overflow-hidden whitespace-nowrap text-ellipsis`; khi `!isPreview` dùng `[field-sizing:content] text-(--text)` (bỏ `h-10` để không khóa chiều cao 40px, vẫn giữ `min-h-[40px] max-h-[200px] w-full`).
- **`ChatBubble.tsx`** (import `supportsFieldSizingContent` từ `@/lib/utils/cssSupports`, tổng ~492 dòng `< 500` Hard Max):
  - Effect (`:142-148`): luôn gọi `textareaRef.current.focus()`; chỉ gán `style.height` khi `!supportsFieldSizingContent()`.
  - `onChange` (`:275-282`): chỉ đo `scrollHeight` và khôi phục `scrollTop` khi `!supportsFieldSizingContent()`.
  - Class `<Textarea>` (`:283`): thêm `[field-sizing:content]`.

#### 6.4 `formatRelativeDate` (`src/lib/utils/dateFormat.ts`) & `ProjectChatView.tsx`

```ts
const rtfCache = new Map<string, Intl.RelativeTimeFormat>();

function getRelativeTimeFormatter(locale: string): Intl.RelativeTimeFormat {
  const normalized = locale === "vi" ? "vi-VN" : locale === "en" ? "en-US" : locale;
  const cached = rtfCache.get(normalized);
  if (cached) return cached;
  let formatter: Intl.RelativeTimeFormat;
  try {
    formatter = new Intl.RelativeTimeFormat(normalized, { numeric: "auto", style: "long" });
  } catch {
    formatter = new Intl.RelativeTimeFormat("en-US", { numeric: "auto", style: "long" });
  }
  if (rtfCache.size < 16) rtfCache.set(normalized, formatter);
  return formatter;
}

export function formatDateShort(
  date: Date | string | number | null | undefined,
  locale: string = "en-US"
): string {
  if (!date) return "";
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  }
}

export function formatRelativeDate(
  date: Date | string | number | null | undefined,
  locale: string = "en",
  now: Date = new Date()
): string {
  if (!date) return "";
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";

  const diffSeconds = Math.trunc((d.getTime() - now.getTime()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const rtf = getRelativeTimeFormatter(locale);

  if (absSeconds < 60) return rtf.format(0, "second");
  if (absSeconds < 3600) return rtf.format(Math.trunc(diffSeconds / 60), "minute");
  if (absSeconds < 86400) return rtf.format(Math.trunc(diffSeconds / 3600), "hour");
  if (absSeconds < 7 * 86400) return rtf.format(Math.trunc(diffSeconds / 86400), "day");

  return formatDateShort(d, rtf.resolvedOptions().locale);
}
```

- `ProjectChatView.tsx`: xóa helper `formatDate` nội bộ (`:55-70`), import `formatRelativeDate` từ `@/lib/utils/dateFormat`, gọi `formatRelativeDate(conv.updatedAt || conv.createdAt, language)` tại `:165`.

#### 6.5 `AbortSignal.timeout()` (`src/lib/core/decisionsClient.ts`)

```ts
const timeoutSignal = AbortSignal.timeout(timeoutMs);
const mergedSignal = options.signal
  ? AbortSignal.any([timeoutSignal, options.signal])
  : timeoutSignal;

const abortRace = createAbortRace(mergedSignal);
abortRace.promise.catch(() => {});
const startedAt = Date.now();
try {
  // ... client.decisions.create(..., { timeout: timeoutMs, maxRetries: 0, fetchOptions: { signal: mergedSignal } })
} catch (err: unknown) {
  // ... fail-open log + return null
} finally {
  abortRace.cleanup();
}
```

- Loại bỏ hoàn toàn `AbortController`, `setTimeout`, `clearTimeout`. Node.js 24 tự unref timer nội bộ của `AbortSignal.timeout()`; `abortRace.cleanup()` gỡ bỏ listener `"abort"` khỏi `mergedSignal` ngay khi SDK settle hoặc caller hủy.

#### 6.6 Safe Security Headers (`next.config.ts`)

Trong `headers()` cho `source: "/:path*"`:

- **Xóa**: `{ key: "X-XSS-Protection", value: "1; mode=block" }` (`next.config.ts:61-64`).
- **Thêm**:
  - `{ key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }`
  - `{ key: "Cross-Origin-Resource-Policy", value: "same-origin" }`
- **Nâng cấp trong CSP**: `"base-uri 'self'"` (`next.config.ts:84`) → `"base-uri 'none'"`.
- **Giữ nguyên**: `X-DNS-Prefetch-Control`, `Strict-Transport-Security`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, các directive CSP còn lại, và `Cache-Control` trên `/templates/:path*` & `/styles/:path*`.

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [ ] **Bước 1 — IME-safe Enter submit (12 files)**: Thêm `if (e.nativeEvent.isComposing || e.keyCode === 229) return;` đầu tất cả 13 handler `onKeyDown` tại `src/app/features/image-gen/components/StudioComposer.tsx:273`, `src/app/features/novelcrafter/components/ChapterFindReplaceBar.tsx:189`, `src/app/features/novelcrafter/components/ChapterSelectionToolbar.tsx:263`, `src/app/features/novelcrafter/components/ChapterSnapshotsModal.tsx:97`, `src/app/features/novelcrafter/components/CodexChipEditor.tsx:70`, `src/app/features/novelcrafter/components/CodexProgressionsSection.tsx:150`, `src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.tsx:193`, `src/app/features/novelcrafter/components/NovelcrafterTopBar.tsx:161,305`, `src/app/features/novelcrafter/components/PlotMatrixCellPopover.tsx:114`, `src/app/features/novelcrafter/components/prompt-studio/PromptStudioPresetBar.tsx:133`, `src/app/features/novelcrafter/components/StoryBibleSectionCard.tsx:209`, `src/app/features/novelcrafter/components/ChapterAiToolMenus.tsx:156`.
- [ ] **Bước 2 — CSS Platform Modernization (`base.css`, `utilities.css`)**:
  - Trong `src/app/styles/themes/_shared/base.css`: bổ sung `accent-color: var(--accent)`, `scrollbar-color: var(--faint) transparent`, `scrollbar-width: thin` vào block `:root` đầu tiên (`:70-134`), thêm `::selection`, di chuyển `::-webkit-scrollbar*` vào `@supports not (scrollbar-color: auto)` kèm `scrollbar-width: auto` và thumb `var(--faint)` / hover `var(--muted)`.
  - Trong `src/app/styles/themes/_shared/utilities.css`: thay `word-break: break-word` → `overflow-wrap: break-word` (`:20`), thêm `text-wrap: pretty`/`balance` cho `.chat-markdown` và `[data-nc-manuscript] .ProseMirror`, bổ sung unlayered `@media (forced-colors: active)` sau `@layer base` (`:201`), chuẩn hóa `.custom-scrollbar` (`:275-301`).
- [ ] **Bước 3 — Dynamic Viewport Units (`100dvh`)**: Cập nhật 6 file `src/app/features/image-gen/components/ImageGenStudio.tsx:55,84`, `src/app/layout.tsx:54`, `src/app/page.tsx:9`, `src/app/admin/components/AdminDashboard.tsx:46`, `src/app/components/AccessPendingScreen.tsx:10`, `src/app/components/GlobalErrorView.tsx:54`.
- [ ] **Bước 4 — CSS `field-sizing: content` + `CSS.supports` guard**: Tạo `src/lib/utils/cssSupports.ts` (`supportsFieldSizingContent`) và cập nhật `src/app/features/chat/components/InputForm.tsx:161,214-222,256,367` + `src/app/features/chat/components/ChatBubble.tsx:142-148,275-283` (xác nhận `ChatBubble.tsx <= 495` dòng).
- [ ] **Bước 5 — ES2023 Array Methods (15 sites / 9 files)**: Chuyển sang `.findLast()` (`src/app/api/chat-stream/chatStreamCore.ts:508`, `src/app/api/edit-image-multi/route.ts:72,175-177`), `.toReversed()` (`src/lib/features/chat/conversations.ts:974`), và `.toSorted()` (`src/app/features/novelcrafter/components/CodexProgressionsSection.tsx:38`, `src/app/features/projects/components/ProjectChatView.tsx:47`, `src/lib/core/modelPricing.ts:367,370,378,385`, `src/lib/features/novelcrafter/codexContextEngine.ts:55`, `src/lib/features/novelcrafter/codexEncryption.server.ts:108`, `src/lib/features/novelcrafter/storyEncryption.server.ts:285,336,340`).
- [ ] **Bước 6 — `Intl.RelativeTimeFormat` & Dead i18n Keys**: Nâng cấp `src/lib/utils/dateFormat.ts:47-94` (thêm `try/catch` ở `formatDateShort` + `rtf.resolvedOptions().locale` ở `formatRelativeDate`), chuyển `src/app/features/projects/components/ProjectChatView.tsx:55-70,165` sang `formatRelativeDate`, xóa đối xứng `projectDateToday` & `projectDateYesterday` trong `src/lib/utils/translations/vi.ts:913-914` và `src/lib/utils/translations/en.ts:905-906`.
- [ ] **Bước 7 — `AbortSignal.timeout()`**: Cập nhật `src/lib/core/decisionsClient.ts:216-265` loại bỏ `AbortController` + `setTimeout`/`clearTimeout`, thêm `// @vitest-environment node` vào dòng 1 `src/lib/core/decisionsClient.test.ts`.
- [ ] **Bước 8 — Safe Security Headers**: Cập nhật `next.config.ts:40-93` (xóa `X-XSS-Protection`, thêm COOP `same-origin-allow-popups`, CORP `same-origin`, đổi `base-uri 'none'`).
- [ ] **Bước 9 — Co-Located Tests**: Tạo `cssSupports.test.ts`, `dateFormat.test.ts`, `securityHeaders.test.ts`; cập nhật 18 file test hiện hữu theo đúng Test Contract ở Mục 8.
- [ ] **Bước 10 — Verification, Visual QA Gate & Living Docs**: Chạy `npm run type-check; npm run lint; npm run test:run`, chạy `modern-web-guidance` verify trên các file sửa đổi, chạy Playwright Visual QA Gate (Desktop `1440×900` & Mobile `375×812` × Dark/Light + Forced Colors check) và gọi `read_file` soi từng `.png`, sau đó cập nhật `docs/security.md` và `docs/CHANGELOG.md`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

Mọi test case dưới đây là hợp đồng pass/fail cứng (chống specification gaming — cấm nới lỏng matcher, cấm `.skip`, cấm tautological mock):

| ID           | Hạng mục                                                                                                                                                                                      | Đầu vào / Điều kiện biên                                                                                                                                                                                                                                                                                                                                                                                                                 | Đầu ra / Trạng thái kỳ vọng (Pass Criteria)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Failure Mode / Negative Probe                                                                                                                                                                                                             |
| :----------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-MW-01** | IME-safe Enter (`StudioComposer`, `ChapterFindReplaceBar`, `ChapterSelectionToolbar`, `ChapterSnapshotsModal`, `NovelcrafterLeftNavigator`, `NovelcrafterTopBar`)                             | Bắn `KeyboardEvent("keydown", { key: "Enter" })` với (a) `isComposing = true`, (b) `keyCode = 229`, và (c) normal `Enter` (`isComposing = false`, `keyCode = 13`).                                                                                                                                                                                                                                                                       | Với (a) và (b): callback submit/commit/stepMatch KHÔNG được gọi (`toHaveBeenCalledTimes(0)`) và `event.defaultPrevented === false`. Với (c): callback được gọi đúng 1 lần.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Nếu thiếu guard trước `e.preventDefault()`, `defaultPrevented` sẽ thành `true` hoặc callback bị bắn trong lúc gõ Telex/IME → FAIL.                                                                                                        |
| **TC-MW-02** | Forced Colors & CSS Platform (`theme-config.test.ts`)                                                                                                                                         | Đọc `base.css` và `utilities.css` thật từ đĩa.                                                                                                                                                                                                                                                                                                                                                                                           | (1) `base.css` chứa `accent-color: var(--accent);`, `scrollbar-color: var(--faint) transparent;`, `scrollbar-width: thin;` trong block `:root` đầu tiên, `::selection` dùng `--accent`/`--on-accent`, và `::-webkit-scrollbar` chỉ nằm trong `@supports not (scrollbar-color: auto)`. (2) `utilities.css` chứa `@media (forced-colors: active)` (unlayered) với `:focus-visible:not([data-focus-ring="container"])` & `:has(> [data-focus-ring="container"]:focus-visible)`, chứa `overflow-wrap: break-word;`, chứa `text-wrap: pretty` & `text-wrap: balance`, và không còn `word-break: break-word`. (3) Mọi contrast check cũ (`TC-09`) & `TC-11` (`shimmer.css` đã xóa) vẫn PASS. | **NP-01**: Khẳng định `utilities.css` không chứa chuỗi `word-break: break-word`, không có `::-webkit-scrollbar` trần nằm ngoài `@supports not (scrollbar-color: auto)` trong `base.css` & `.custom-scrollbar`.                            |
| **TC-MW-03** | Dynamic Viewport `100dvh`                                                                                                                                                                     | Kiểm tra 6 file (`ImageGenStudio`, `layout`, `page`, `AdminDashboard`, `AccessPendingScreen`, `GlobalErrorView`).                                                                                                                                                                                                                                                                                                                        | Sử dụng `h-dvh` / `min-h-dvh` / `100dvh`; 0 xuất hiện `h-screen` / `min-h-screen` / `100vh` còn sót trong 6 file mục tiêu; `AdminDashboard.test.tsx` PASS.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | **NP-02**: `git grep` trên 6 file mục tiêu cho `h-screen\|min-h-screen\|100vh` phải trả về 0 dòng.                                                                                                                                        |
| **TC-MW-04** | `field-sizing: content` + `CSS.supports` (`cssSupports.test.ts`, `InputForm.test.tsx`, `ChatBubble.test.tsx`)                                                                                 | Vì `happy-dom` mặc định trả `true` cho `CSS.supports()`, mọi test PHẢI stub tường minh qua `vi.stubGlobal("CSS", ...)` và khôi phục trong `afterEach`: (a) `CSS.supports` stub trả `true` cho `("field-sizing", "content")`; (b) `CSS.supports` stub trả `false` hoặc `CSS = undefined` (cập nhật harness cho `src/app/features/chat/components/InputForm.test.tsx:484-516`); (c) `InputForm` với `isPreview=true` vs `isPreview=false`. | (a) Khi `true`: `supportsFieldSizingContent() === true`, `<textarea>` mang class `[field-sizing:content]` (khi `!isPreview`), không mang `h-10`, và `textarea.style.height === ""` (không chạy `scrollHeight`); trong `ChatBubble`, `textarea` vẫn nhận `.focus()` và `onChange` không set `style.height`. (b) Khi `false` hoặc `CSS = undefined`: `supportsFieldSizingContent() === false`, fallback JS set `style.height = "140px"` (capped `"200px"` ở `InputForm`). (c) Khi `isPreview=true`: mang `h-10`, KHÔNG mang `[field-sizing:content]`, `style.height === ""`.                                                                                                             | Nếu quên stub `CSS.supports` ở nhánh JS fallback trong `happy-dom`, hoặc bỏ quên `h-10` trên `!isPreview`, hoặc không giữ `.focus()` ở `ChatBubble` → FAIL.                                                                               |
| **TC-MW-05** | ES2023 Copying Array Methods (7 test suites: `modelPricing`, `codexContextEngine`, `codexEncryption.server`, `storyEncryption.server`, `conversations`, `chatStreamCore`, `edit-image-multi`) | Truyền mảng chưa sắp xếp / cần đảo ngược / tìm phần tử cuối (dùng bản sao snapshot ban đầu để kiểm tra không đột biến).                                                                                                                                                                                                                                                                                                                  | Kết quả sắp xếp/đảo ngược/tìm cuối khớp 100% logic cũ VÀ mảng đầu vào giữ nguyên thứ tự gốc (`expect(input).toEqual(originalSnapshot)`). Riêng `chatStreamCore.ts` và `edit-image-multi/route.ts` trả về đúng phần tử user/image cuối cùng, trả `undefined` khi rỗng hoặc không khớp.                                                                                                                                                                                                                                                                                                                                                                                                  | Nếu vô tình dùng `.sort()`/`.reverse()` trực tiếp trên prop/readonly array sẽ làm đột biến dữ liệu gốc → FAIL.                                                                                                                            |
| **TC-MW-06** | `Intl.RelativeTimeFormat` (`dateFormat.test.ts` + `ProjectChatView.test.tsx`)                                                                                                                 | Đầu vào: `null`, `undefined`, `""`, `"invalid-date"`, mốc `now` cố định (`2026-12-17T12:00:00Z`), `-30s`, `-5m`, `-2h`, `-1d`, `-3d`, `-10d`, `+5m`, `+1d`, locale `"en"`, `"vi"`, `"$$$"` (locale lỗi cho cả `-5m` và `-10d`).                                                                                                                                                                                                          | Trả `""` cho null/invalid; với mọi mốc `< 7 ngày`, đối chiếu chính xác theo đầu ra thực của `new Intl.RelativeTimeFormat("en-US" \| "vi-VN", { numeric: "auto", style: "long" }).format(delta, unit)` (không hardcode suy đoán CLDR); với mốc `>= 7 ngày` (`-10d`), khớp `formatDateShort(d, "en-US" \| "vi-VN")`. `ProjectChatView` hiển thị đúng kết quả `formatRelativeDate` theo `language` và `translations/index.test.ts` xác nhận 100% parity VI/EN (không còn khóa chết `projectDateToday`/`projectDateYesterday`).                                                                                                                                                            | **NP-03**: Truyền `"not-a-date"` trả `""`; truyền locale lỗi `"$$$"` cho **cả `< 7 ngày` (`-5m`) lẫn `>= 7 ngày` (`-10d`)** phải fallback an toàn về `"en-US"` và không bao giờ ném `RangeError`.                                         |
| **TC-MW-07** | `AbortSignal.timeout()` (`decisionsClient.test.ts` với `// @vitest-environment node` — Spec Change Loại C)                                                                                    | (a) `TC-DEC-04`: SDK promise treo vô hạn, `timeoutMs: 500`, real timers dưới Node 24, spy `AbortSignal.timeout`, spy `globalThis.setTimeout`, spy `removeEventListener`. (b) `NP-05b`: caller `AbortController.abort()` trước timeout `3000ms`. (c) Happy path SDK resolve nhanh.                                                                                                                                                        | (a) `AbortSignal.timeout` được gọi với `500`; `evaluateDecisions` trả `null`; `capturedSignal.aborted === true`; `(capturedSignal.reason as Error)?.name === "TimeoutError"`; `setTimeoutSpy` gọi `0` lần; `removeEventListener("abort", ...)` được gọi trên `capturedSignal`. (b) Trả `null` tức thì (`< 150ms`), `capturedSignal.aborted === true`, `setTimeoutSpy` gọi `0` lần, `removeEventListener("abort", ...)` đã chạy để dọn `abortRace`.                                                                                                                                                                                                                                     | **NP-04**: Chạy thật dưới Node 24 (`// @vitest-environment node`), dùng `setTimeoutSpy` (`toHaveBeenCalledTimes(0)`) + `removeEventListener` spy làm Negative Probe thực (không dùng `vi.getTimerCount()` tautological dưới real timers). |
| **TC-MW-08** | Safe Security Headers (`securityHeaders.test.ts`)                                                                                                                                             | Gọi trực tiếp `await nextConfig.headers()` từ `next.config.ts` (không mock output).                                                                                                                                                                                                                                                                                                                                                      | Rule `"/:path*"` (1) KHÔNG chứa `X-XSS-Protection`; (2) chứa `Cross-Origin-Opener-Policy: same-origin-allow-popups`; (3) chứa `Cross-Origin-Resource-Policy: same-origin`; (4) CSP chứa `base-uri 'none'` và KHÔNG chứa `base-uri 'self'`; (5) bảo toàn `Strict-Transport-Security`, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `object-src 'none'`, `form-action 'self'`, `frame-ancestors 'self'`; (6) giữ nguyên rule cache `/templates/:path*` và `/styles/:path*`.                                                                                                                                                | **NP-05**: Assertion âm tính xác nhận sự tồn tại của `X-XSS-Protection` hoặc `Cross-Origin-Embedder-Policy` hoặc `base-uri 'self'` sẽ làm test FAIL ngay.                                                                                 |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Co-Located Unit Tests (bắt buộc chạy xanh)

Chạy theo nhóm scoped (`--reporter=dot`) trong quá trình phát triển và chạy full suite khi hoàn tất (PowerShell 5.1 dùng `;`, cấm `&&`):

```powershell
npx vitest run --reporter=dot src/lib/utils/cssSupports.test.ts src/lib/utils/dateFormat.test.ts src/lib/config/securityHeaders.test.ts src/lib/config/theme-config.test.ts src/lib/core/decisionsClient.test.ts src/lib/core/modelPricing.test.ts src/lib/features/chat/conversations.test.ts src/lib/features/novelcrafter/codexContextEngine.test.ts src/lib/features/novelcrafter/codexEncryption.server.test.ts src/lib/features/novelcrafter/storyEncryption.server.test.ts src/lib/utils/translations/index.test.ts src/lib/utils/translations/requiredKeys.test.ts
```

```powershell
npx vitest run --reporter=dot src/app/features/chat/components/InputForm.test.tsx src/app/features/chat/components/ChatBubble.test.tsx src/app/features/image-gen/components/StudioComposer.test.tsx src/app/features/projects/components/ProjectChatView.test.tsx src/app/admin/components/AdminDashboard.test.tsx src/app/api/chat-stream/chatStreamCore.test.ts src/app/api/edit-image-multi/route.test.ts src/app/features/novelcrafter/components/ChapterFindReplaceBar.test.tsx src/app/features/novelcrafter/components/ChapterSelectionToolbar.test.tsx src/app/features/novelcrafter/components/ChapterSnapshotsModal.test.tsx src/app/features/novelcrafter/components/NovelcrafterLeftNavigator.test.tsx src/app/features/novelcrafter/components/NovelcrafterTopBar.test.tsx
```

#### 9.2 Full Quality Gate (Tier 2 — Mandatory)

```powershell
npm run type-check; npm run lint; npm run test:run
```

#### 9.3 Wiring Probes & Negative Probes (`.agents/agents/reviewer/evidence-bar.md` §4.5.3)

- **WP-01 (TS/ESLint Wiring)**: `npm run type-check` xác minh `tsconfig.json` `strict: true` + `esnext` biên dịch sạch toàn bộ `.findLast`/`.toReversed`/`.toSorted`/`AbortSignal.timeout` và `TranslationKey` sau khi xóa `projectDateToday`/`projectDateYesterday`.
- **WP-02 (Modern Web Guidance Verification)**: Chạy `npx.cmd -y modern-web-guidance@latest legacy-scan src/ next.config.ts --json` trên các file đã sửa để xác nhận 0 finding mới/tồn đọng trên 13 IME handlers, `word-break: break-word`, `100vh`, `::-webkit-scrollbar` không bọc `@supports`, ES2023 patterns, và `X-XSS-Protection`.
- **WP-03 (Next.js Production Build Check)**: Chạy `npm run build` (xác nhận Tailwind CSS v4 biên dịch `@media (forced-colors: active)`, `:has(...)`, `@supports not (scrollbar-color: auto)`, `[field-sizing:content]`, `h-dvh`/`min-h-dvh` và `next.config.ts` headers không lỗi build).
- **NP-01..NP-05 (Negative Probes)**: Được thực thi tự động trong Vitest qua `theme-config.test.ts` (NP-01), `dateFormat.test.ts` (NP-03), `decisionsClient.test.ts` (NP-04), `securityHeaders.test.ts` (NP-05), và `git grep` trên 6 file viewport (NP-02).

#### 9.4 Visual QA Gate (Bắt buộc cho thay đổi CSS/UI — `.agents/rules/03-ui.md`)

- Chạy qua runner chống treo `node scripts/visual-qa-runner.mjs --script <scratch-script>` (mock auth/API qua `page.route` để render dữ liệu đầy đủ).
- Chụp ảnh `.png` vào thư mục scratch ngoài git cho:
  1. Chat chính (`/`) — kiểm tra composer `field-sizing: content` (1 dòng + nhiều dòng + hover preview), scrollbar thumb `--faint`, `::selection`, và prose `.chat-markdown` `text-wrap: pretty`.
  2. Image Studio (`/features/image-gen`) & Admin (`/admin`) — kiểm tra khung `h-dvh` / `min-h-dvh` trên **Desktop (`1440×900`)** và **Mobile (`375×812`)** × **Dark** & **Light**, kèm kiểm tra `scrollWidth <= innerWidth`.
  3. Emulate `page.emulateMedia({ forcedColors: "active" })` + `Tab` focus vào button có `focus-visible:outline-none focus-visible:ring-2` và vào search input `[data-focus-ring="container"]` (CommandPalette / ModelPicker) — xác nhận `getComputedStyle(el).outlineStyle !== "none"` và chụp ảnh kiểm tra bằng mắt.
- Gọi `read_file` đọc trực tiếp từng file `.png` trước khi nghiệm thu; dọn sạch file scratch sau kiểm tra.

---

### 10. Rủi Ro Tiềm Ẩn, Ma Trận Đối Kháng (S1–S6) & Phương Án Phòng Ngừa / Rollback

#### 10.1 Bảng Rủi Ro & Technical Controls (`.agents/agents/reviewer/evidence-bar.md` §4.5.4)

| Rủi ro                                                                                                                                                                                                    | Mức độ         | Technical Control cụ thể (`[SRC]` / Probe)                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`next.config.ts` CORP `same-origin` hoặc `base-uri 'none'` gây chặn OAuth / tải ảnh Supabase / `/_next/image`**                                                                                         | **Cao**        | CORP chỉ điều khiển quyền origin khác nhúng tài nguyên CỦA Vikini (không ảnh hưởng chiều Vikini tải ảnh Supabase/Google Fonts vì không bật COEP). OAuth Google là top-level navigation, và `COOP: same-origin-allow-popups` bảo toàn luồng popup. Đã kiểm tra `git ls-files public/` (0 widget bên thứ ba) và `git grep "<base" src/` (0 thẻ `<base>`). Xác minh qua `securityHeaders.test.ts` (TC-MW-08, NP-05) + `npm run build` + Playwright Visual QA Gate trên server live. |
| **Block `:root` mới trong `base.css` làm hỏng regex test contrast trong `src/lib/config/theme-config.test.ts:220`**                                                                                       | **Trung bình** | `src/lib/config/theme-config.test.ts:220` dùng `.match(/:root\s*\{([^}]+)\}/)`. Control: đặt `accent-color`, `scrollbar-color`, `scrollbar-width` trực tiếp BÊN TRONG block `:root` hiện có (`src/app/styles/themes/_shared/base.css:70-134`), chỉ đặt reset `scrollbar-width: auto` bên trong `@supports not` ở cuối file (`:169+`), xác minh bằng `npx vitest run src/lib/config/theme-config.test.ts`.                                                                        |
| **Tailwind v4 `focus-visible:outline-none` ghi đè fallback Forced Colors hoặc gây viền đôi trên `[data-focus-ring="container"]`**                                                                         | **Trung bình** | Đặt `@media (forced-colors: active)` dạng **unlayered** ngay sau `@layer base` trong `src/app/styles/themes/_shared/utilities.css:201` (unlayered thắng `@layer utilities` trong CSS Cascade Layer spec không cần `!important`), dùng `:not([data-focus-ring="container"])` kết hợp `:has(> [data-focus-ring="container"]:focus-visible)`. Xác minh qua `theme-config.test.ts` (TC-MW-02) và Playwright `forcedColors: "active"` check.                                          |
| **`field-sizing: content` xung đột với `h-10`, làm gãy `src/app/features/chat/components/InputForm.test.tsx:515` do `happy-dom` `CSS.supports` luôn trả `true`, hoặc đẩy `ChatBubble.tsx` vượt 500 dòng** | **Trung bình** | Tách `supportsFieldSizingContent()` sang `src/lib/utils/cssSupports.ts` (giữ `ChatBubble.tsx <= 495` dòng); tách nhánh `src/app/features/chat/components/InputForm.tsx:367` (`isPreview ? "h-10 ..." : "[field-sizing:content] ..."`) + reset `style.height = ""` tại `:161` & `:256`; stub tường minh `CSS.supports` trả `false`/`true` trong `InputForm.test.tsx` & `ChatBubble.test.tsx` (TC-MW-04).                                                                          |
| **`AbortSignal.timeout()` rò rỉ `window.setTimeout` trong `happy-dom` hoặc rò rỉ listener**                                                                                                               | **Trung bình** | Thêm `// @vitest-environment node` vào dòng 1 `src/lib/core/decisionsClient.test.ts` (khớp `src/lib/core/strataClient.test.ts:1`) để dùng Node 24 native unref'd `AbortSignal.timeout()`; kiểm chứng bằng Negative Probes `vi.spyOn(globalThis, "setTimeout")` (`0` calls) + spy `removeEventListener` cho `abortRace.cleanup()` tại `src/lib/core/decisionsClient.ts:262-265` (TC-MW-07 / NP-04).                                                                               |
| **`formatRelativeDate` ném `RangeError` với locale lỗi ở mốc `>= 7 ngày`**                                                                                                                                | **Trung bình** | Truyền `rtf.resolvedOptions().locale` sang `formatDateShort` tại `src/lib/utils/dateFormat.ts:47-94` và bọc `try/catch` fallback `"en-US"` ngay trong `formatDateShort`; kiểm chứng bằng `NP-03` trên cả `-5m` (`< 7 ngày`) và `-10d` (`>= 7 ngày`) với locale `"$$$"`.                                                                                                                                                                                                          |
| **`codexEncryption.server.ts` / `storyEncryption.server.ts` bị ảnh hưởng thứ tự bản ghi khi đổi `[...arr].sort` → `.toSorted()`**                                                                         | **Trung bình** | Giữ nguyên hàm comparator `(a, b) => a.sort_order - b.sort_order` tại `src/lib/features/novelcrafter/codexEncryption.server.ts:108` và `src/lib/features/novelcrafter/storyEncryption.server.ts:285,336,340`; bổ sung assertion bất biến mảng đầu vào trong `codexEncryption.server.test.ts` & `storyEncryption.server.test.ts` (TC-MW-05). Không chạm bất kỳ logic AES-256-GCM nào.                                                                                             |
| **Xóa khóa `projectDateToday`/`projectDateYesterday` gây lệch parity `vi.ts`/`en.ts` hoặc lỗi compile `TranslationKey`**                                                                                  | **Thấp**       | Xóa đồng thời ở `src/lib/utils/translations/vi.ts:913-914` và `src/lib/utils/translations/en.ts:905-906`; đã `git grep` xác nhận 0 caller khác ngoài `src/app/features/projects/components/ProjectChatView.tsx:61-62`; xác minh bằng `npm run type-check` và `translations/index.test.ts` + `requiredKeys.test.ts`.                                                                                                                                                              |

#### 10.2 Tiền Kiểm Định 6 Kịch Bản Đối Kháng (S1–S6) & Adversarial Timelines

- **S1 (Cold-start & Build)**: Không thêm dependency mới, không thêm biến môi trường `.env` mới, toàn bộ API nằm trong `tsconfig.json` `lib: ["dom", "dom.iterable", "esnext"]` và Node `24.x`. Xác minh bằng `npm run type-check; npm run lint; npm run test:run; npm run build`.
- **S2 (Runner Lifecycle & Teardown — `decisionsClient.ts`)**:
  ```
  Cơ chế: AbortSignal.timeout(timeoutMs) + AbortSignal.any() + createAbortRace() trong decisionsClient.ts
  T1: Caller gọi evaluateDecisions({ timeoutMs: 1800, signal: req.signal }) → tạo AbortSignal.timeout(1800) và mergedSignal = AbortSignal.any([timeoutSignal, req.signal]); đăng ký 1 listener `{ once: true }` qua createAbortRace(mergedSignal).
  T2: (Trục 3 — Thất bại giữa chừng / Client đóng tab ở t = 400ms) req.signal fire abort trước timeout; hoặc SDK resolve ở t = 200ms.
  T3: Promise.race settle ngay lập tức; khối finally() gọi abortRace.cleanup() → removeEventListener("abort", onAbort) trên mergedSignal; abortRace.promise.catch(() => {}) ngăn unhandledRejection; timer nội bộ của AbortSignal.timeout là unref'd nên không giữ sống event loop và được GC khi mergedSignal ra khỏi scope.
  Kết cục: Trả về kết quả hoặc null (fail-open), 0 timer rò rỉ, 0 unhandledRejection -> An toàn.
  ```
- **S3 (Database & Temporal Logic)**: `N/A` cho schema/RLS/migration vì không đụng bảng SQL hay policy nào. Về logic thời gian (`dateFormat.ts`), `formatRelativeDate` tính hiệu theo UTC epoch ms (`d.getTime() - now.getTime()`) độc lập múi giờ máy chủ/client và rơi về `formatDateShort(d, resolvedLocale)` sau 7 ngày.
- **S4 (Cross-Task State Flow)**: Không sửa Zustand store, SWR cache key, hay `useUrlSync`. `ProjectChatView` chỉ đổi hiển thị nhãn ngày cục bộ; `InputForm` giữ nguyên state `input`/`isPreview`/`isImageMode`/`isSubmittingRef`; `ChatBubble` giữ nguyên state `isEditing`/`editContent`.
- **S5 (Security Boundary & 3-Tier Auth — `next.config.ts`, `*.server.ts`, API routes)**:
  - Auth (`await auth()` + `checkDailyMessageLimit` tại `src/app/api/chat-stream/route.ts:50-58` và `await auth()` + `consumeRateLimit` + `getUserProfile(userId)` tại `src/app/api/edit-image-multi/route.ts:50-55,128-139`), cùng phân tách `.server.ts` tại `codexEncryption.server.ts`, `storyEncryption.server.ts` giữ nguyên 100%.
  - **Adversarial Timelines (4 trục `evidence-bar.md` §4.5.2)**:
    1. _Đồng thời (Concurrent)_: 2 request song song vào `POST /api/edit-image-multi` hoặc `evaluateDecisions()` dùng mảng/signal cục bộ theo từng request (không chia sẻ mutable array hay module-level AbortController); `.findLast()` chỉ đọc mảng, không tạo bản sao mutable → An toàn.
    2. _TOCTOU / Origin Boundary_:
       ```
       Cơ chế: HTTP Security Headers (COOP + CORP + CSP base-uri 'none') tại next.config.ts
       T1: Trang độc hại (https://evil.example) mở cửa sổ tới https://www.vikini.net hoặc cố nhúng <img src="https://www.vikini.net/api/..."> / tiêm thẻ <base href="https://www.vikini.net/attacker-path/">.
       T2: Trình duyệt nhận response từ Vikini có COOP: same-origin-allow-popups, CORP: same-origin, CSP base-uri 'none'.
       T3: Trình duyệt cô lập Browsing Context Group (cắt window.opener từ trang độc hại), chặn subresource cross-origin load bởi CORP, và từ chối tuyệt đối mọi thẻ <base> bởi base-uri 'none' (trong khi popup do chính Vikini mở vẫn hoạt động bình thường).
       Kết cục: Chặn cross-origin tabnabbing, Spectre cross-origin resource read và base-tag hijacking mà không vỡ OAuth/Supabase -> An toàn.
       ```
    3. _Thất bại giữa chừng_: Đã phân tích ở S2 cho `decisionsClient.ts`; ở `edit-image-multi/route.ts`, `finally` dọn temp Storage path giữ nguyên không đổi.
    4. _Môi trường Serverless_: `rtfCache` trong `src/lib/utils/dateFormat.ts` chỉ cache bất biến tối đa 16 đối tượng `Intl.RelativeTimeFormat` stateless (không lưu dữ liệu người dùng hay PII, không phụ thuộc trạng thái xuyên instance) → An toàn.
- **S6 (External Resilience & Serverless Execution Cap)**: Không thay đổi `maxDuration` trên các route; `decisionsClient.ts` giữ trần `clampDecisionsTimeoutMs` (`500..5000ms`), `maxRetries: 0`, và fail-open trả `null` không leak API key/env name.

#### 10.3 Rollback Plan

Mọi thay đổi đều là cải tiến cục bộ trên từng module độc lập (không có database migration hay thay đổi định dạng lưu trữ):

1. **Headers (`next.config.ts`)**: Nếu phát hiện dịch vụ bên thứ ba cần nhúng tài nguyên tĩnh của Vikini, chỉ cần hoàn nguyên duy nhất dòng `Cross-Origin-Resource-Policy` hoặc scope loại trừ route cụ thể — không ảnh hưởng 10 hạng mục còn lại.
2. **CSS (`base.css`, `utilities.css`)**: Hoàn nguyên từng khối `@media (forced-colors: active)`, `scrollbar-color`, `::selection`, `text-wrap` độc lập không ảnh hưởng JS/TS.
3. **JS/TS (`InputForm`, `ChatBubble`, `dateFormat`, `decisionsClient`, ES2023, IME)**: Hoàn nguyên từng file tương ứng; toàn bộ hợp đồng dữ liệu DB, encryption format, và API response envelope không thay đổi nên rollback là 100% lossless.

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: inherit]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- **Lượt đầu (Revision 1)**: Không có lỗi cũ cần đối soát lại.
- **Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-modern-web-modernization.md`** (`exit 0`):
  - `[PASS] SECTIONS 7/7`
  - `[PASS] LINE_REF` cho toàn bộ 87 tham chiếu `file:line`
  - `[INFO] CRITIC_REQUIRED yes (next.config.ts, src/lib/features/novelcrafter/codexEncryption.server.ts, src/lib/features/novelcrafter/storyEncryption.server.ts)`
  - `[INFO] CRITIC_FLOOR skipped (no audit run)`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                                      | Bằng chứng              | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :-- | :------------- | :------ | :--------------------------------------------------------------------------------------------------------------- | :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MAJOR] | `node_modules/happy-dom/lib/css/CSS.js:48-50` & `src/app/features/chat/components/InputForm.test.tsx:484-516`    | `[SRC]`                 | **Giả định A6 sai lệch với `happy-dom` thực tế, làm gãy ngay test hiện hữu**: `happy-dom@^20.0.11` (`vitest.config.ts:8`) cài đặt `CSS.supports(_condition, _value) { return true; }` (luôn trả `true`, KHÔNG trả `false`/undefined như A6 mô tả). Khi `InputForm.tsx:214-222` thêm guard `supportsFieldSizingContent()`, test hiện có tại `InputForm.test.tsx:515` (`expect(textarea.style.height).toBe("140px")`) sẽ nhận `""` và **FAIL** ngay lập tức. Cần sửa A6, `TC-MW-04`, và cập nhật harness `InputForm.test.tsx` / `ChatBubble.test.tsx` (stub tường minh `CSS.supports` trả `false` cho nhánh fallback JS và `true` cho nhánh native, khôi phục ở `afterEach`).                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2   | DEFECT         | [MAJOR] | `node_modules/happy-dom/lib/fetch/AbortSignal.js:109-116` & `src/lib/core/decisionsClient.test.ts:165-208`       | `[SRC]`                 | **Giả định A8 sai môi trường test, rò rỉ `window.setTimeout` trong `happy-dom` và assertion `vi.getTimerCount()` vô nghĩa dưới real timers (S2 FAIL)**: `decisionsClient.test.ts` thiếu `// @vitest-environment node` (khác với `src/lib/core/strataClient.test.ts:1`) nên chạy dưới `happy-dom` (`vitest.config.ts:8`). Trong `happy-dom`, `AbortSignal.timeout(time)` gọi `window.setTimeout(...)` không unref và không clear (`AbortSignal.js:112-114`), nên `NP-05b` (`timeoutMs: 3000`) sẽ để lại timer 3 giây treo trên `window`. Đồng thời, trong `TC-MW-07` chạy real timers, `expect(vi.getTimerCount()).toBe(0)` là tautological assertion (Vitest chỉ đếm fake timers, luôn trả `0` khi dùng real timers kể cả khi rò rỉ `setTimeout`). Cần thêm `// @vitest-environment node` vào `decisionsClient.test.ts` để chạy `AbortSignal.timeout()`/`any()` thật của Node 24, và thay `vi.getTimerCount()` dưới real timers bằng Negative Probe thực: `vi.spyOn(globalThis, "setTimeout")` gọi `0` lần + spy `removeEventListener` xác nhận `abortRace.cleanup()` đã chạy. |
| 3   | DEFECT         | [MAJOR] | `src/lib/utils/dateFormat.ts:47-61`                                                                              | `[SRC]`                 | **`formatRelativeDate` vẫn ném `RangeError` với locale lỗi khi mốc thời gian >= 7 ngày**: Trong thiết kế Mục 6.4, `getRelativeTimeFormatter(resolvedLocale)` có `try/catch` fallback về `"en-US"`, nhưng nhánh `>= 7 ngày` gọi thẳng `formatDateShort(d, resolvedLocale)` với `resolvedLocale` chưa qua xác thực. Đọc `src/lib/utils/dateFormat.ts:47-61` cho thấy `formatDateShort` gọi trực tiếp `new Intl.DateTimeFormat(locale, ...)` không có `try/catch`, do đó `formatRelativeDate(tenDaysAgo, "$$$", now)` sẽ ném `RangeError` (vi phạm `TC-MW-06` / `NP-03`). Cần truyền locale đã chuẩn hóa/fallback (`rtf.resolvedOptions().locale`) vào `formatDateShort` (hoặc bọc `try/catch` trong `formatDateShort`), mở rộng `NP-03` kiểm tra locale lỗi trên cả `< 7 ngày` và `>= 7 ngày`, và tránh hardcode cứng chuỗi suy đoán CLDR như `"sau 5 phút"` trong `TC-MW-06` nếu Node 24 ICU trả `"sau 5 phút nữa"`.                                                                                                                                                            |
| 4   | DEFECT         | [MAJOR] | `src/app/features/chat/components/ChatBubble.tsx:1-488` & `src/app/features/chat/components/InputForm.tsx:1-483` | `[SRC]`                 | **Nguy cơ vượt Hard Max 500 dòng UI component (`00-core.md`) & trùng lặp helper**: `ChatBubble.tsx` hiện đã `488` dòng và `InputForm.tsx` hiện `483` dòng. Nếu thêm hàm `supportsFieldSizingContent()` (7–8 dòng) và 2 nhánh điều kiện `if (!supportsFieldSizingContent())` (+4–6 dòng) trực tiếp vào `ChatBubble.tsx`, file sẽ chạm/vượt ngưỡng Hard Max `500` dòng và lặp mã ở 2 component. Cần tách `supportsFieldSizingContent()` thành 1 helper nhỏ dùng chung tại `src/lib/utils/` (kèm co-located unit test `*.test.ts`) và import ở cả `InputForm.tsx` và `ChatBubble.tsx` để giữ `ChatBubble.tsx <= 495` dòng.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 5   | DEFECT         | [MINOR] | `src/app/api/edit-image-multi/route.ts:50-55,128-139` & `src/app/api/chat-stream/route.ts:50-58`                 | `[SRC]`                 | **Lệch tên helper auth trong mô tả & thiếu khai báo test API ở Mục 5.B**: Mục 2 và S5 ghi `edit-image-multi/route.ts` / `chatStreamCore.ts` dùng `requireApprovedUser`, nhưng mã nguồn thật gọi `await auth()` + `getUserProfile(userId)` / `checkDailyMessageLimit`. Ngoài ra, `TC-MW-05` yêu cầu kiểm tra trường hợp rỗng/không khớp cho `chatStreamCore.ts` và `edit-image-multi/route.ts`, nên nếu bổ sung test case vào `src/app/api/chat-stream/chatStreamCore.test.ts` và `src/app/api/edit-image-multi/route.test.ts`, cần liệt kê 2 file này trong Mục 5.B `[MODIFY]` để khớp Plan Scope Guard.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 6   | RISK_DISMISSED | [MINOR] | `next.config.ts:40-127` & `node_modules/@next/bundle-analyzer/index.js:1-6`                                      | `[SRC]` `[CMD]` `[URL]` | **Xác nhận an toàn `COOP`/`CORP`/`base-uri 'none'` và `nextConfig.headers()`**: `withBundleAnalyzer({ enabled: false })(config)` trả thẳng object `config` (`index.js:4-6`) nên gọi `await nextConfig.headers()` trực tiếp trong test hợp lệ. `git ls-files public/` chỉ chứa ảnh nội bộ và `git grep "<base" src/` trả 0 kết quả; `COOP: same-origin-allow-popups` + `CORP: same-origin` (không bật COEP) + `base-uri 'none'` phù hợp chuẩn Next.js/MDN 2026 và không chặn Google OAuth hay tải ảnh Supabase.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 7   | RISK_DISMISSED | [MINOR] | `src/app/styles/themes/_shared/base.css:70-181` & `src/app/styles/themes/_shared/utilities.css:187-201`          | `[SRC]` `[CMD]` `[URL]` | **Xác nhận tương thích Cascade Layer & regex `theme-config.test.ts:220`**: Đặt `accent-color`/`scrollbar-color`/`scrollbar-width` trong block `:root` đầu tiên (`base.css:70-134`) bảo toàn regex `TC-09`. Cả 3 input `[data-focus-ring="container"]` (`CommandPalette.tsx:244`, `ModelComparisonDialog.tsx:149`, `ModelPickerList.tsx:144`) đều là con trực tiếp của wrapper nên unlayered `@media (forced-colors: active)` + `:has(> [data-focus-ring="container"]:focus-visible)` thắng `@layer utilities` (`focus-visible:outline-none`) theo chuẩn CSS Cascade Layers & MDN `forced-colors`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                          | Kết quả | Bằng chứng                                                                                                                                                                                                                   | Chi tiết                                                                                                                                                                                                                                                                                                                     |
| :------------------------------------------- | :------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plan Completeness Gate (7/7 mục)**         | `PASS`  | `[CMD]` `node scripts/verify-plan.mjs`                                                                                                                                                                                       | Đủ 7 mục bắt buộc, 87 `file:line` tồn tại; 16/16 file test `[MODIFY]` xác nhận tồn tại qua `git ls-files`.                                                                                                                                                                                                                   |
| **Skills Loaded & Applied**                  | `PASS`  | `[SRC]` `.agents/rules/02-quality.md`, `03-ui.md`, `04-bilingual.md`, `api-patterns`, `modern-web-guidance`                                                                                                                  | Đã ánh xạ đầy đủ các miền chạm tới (CSS/UI, bilingual, API routes, security headers, Vitest Triage Loại C).                                                                                                                                                                                                                  |
| **S1: Cold-start & Build**                   | `PASS`  | `[CMD]` `npm run type-check` (exit 0); `[SRC]` `tsconfig.json:3`, `package.json:68,113-119`, `npx eslint --print-config`                                                                                                     | Không thêm dependency hay `.env` mới; `tsconfig.json` bật `esnext` + `strict: true`, Node `24.x`, ESLint enforces `@typescript-eslint/no-explicit-any: 2`, `no-console: 2`.                                                                                                                                                  |
| **S2: Runner Lifecycle & Teardown**          | `FAIL`  | `[SRC]` `node_modules/happy-dom/lib/fetch/AbortSignal.js:109-116`, `vitest.config.ts:8`, `src/lib/core/decisionsClient.test.ts:165-208`                                                                                      | **Defect #2 (`[MAJOR]`)**: `decisionsClient.test.ts` chạy trên `happy-dom` (nơi `AbortSignal.timeout` dùng `window.setTimeout` không unref), và `vi.getTimerCount() === 0` dưới real timers là tautological assertion.                                                                                                       |
| **S3: Database & Temporal Logic**            | `FAIL`  | `[SRC]` `src/lib/utils/dateFormat.ts:47-61`                                                                                                                                                                                  | Database/RLS: `N/A` (task không thay đổi SQL/migration/policy). Temporal logic: **Defect #3 (`[MAJOR]`)** — `formatRelativeDate` truyền `resolvedLocale` chưa kiểm tra sang `formatDateShort` gây `RangeError` khi `absSeconds >= 7 ngày` và locale không hợp lệ.                                                            |
| **S4: Cross-Task State Flow**                | `FAIL`  | `[SRC]` `node_modules/happy-dom/lib/css/CSS.js:48-50`, `src/app/features/chat/components/InputForm.tsx:214-222,367`, `src/app/features/chat/components/ChatBubble.tsx:1-488`                                                 | **Defect #1 (`[MAJOR]`)** & **Defect #4 (`[MAJOR]`)**: Giả định A6 sai về `happy-dom` `CSS.supports` (làm gãy `InputForm.test.tsx:515`), và lặp helper đẩy `ChatBubble.tsx` chạm/vượt ngưỡng 500 dòng. Không ảnh hưởng Zustand/SWR/`useUrlSync`.                                                                             |
| **S5: Security Boundary & 3-Tier Auth**      | `PASS`  | `[SRC]` `next.config.ts:40-127`, `src/app/api/edit-image-multi/route.ts:50-55,128-139`, `src/app/api/chat-stream/route.ts:50-58`, `codexEncryption.server.ts:108`, `storyEncryption.server.ts:285,336,340`; `[ADV]`; `[URL]` | Phân tách `.server.ts`, auth, rate limit, và AES-256-GCM giữ nguyên; headers mới (`COOP: same-origin-allow-popups`, `CORP: same-origin`, `base-uri 'none'`, bỏ `X-XSS-Protection`) đã kiểm chứng tương thích qua `git ls-files public/` và `git grep "<base" src/` (chỉ cần chỉnh tên hàm auth mô tả ở Defect #5 `[MINOR]`). |
| **S6: External Resilience & Serverless Cap** | `PASS`  | `[SRC]` `src/lib/core/decisionsClient.ts:77-90,214-265`, `src/app/api/chat-stream/route.ts:6`, `src/app/api/edit-image-multi/route.ts:43`                                                                                    | `maxDuration` không đổi (`800s` chat-stream, `300s` edit-image-multi); `decisionsClient` giữ `clampDecisionsTimeoutMs` (`500..5000ms`), `maxRetries: 0`, và fail-open trả `null` không rò rỉ key/env.                                                                                                                        |
| **Domain: Bilingual & Codebase Conventions** | `PASS`  | `[SRC]` `src/lib/utils/translations/vi.ts:913-914`, `en.ts:905-906`, `requiredKeys.test.ts:6-63`; `[CMD]` `git grep "projectDate" src/`, `npx vitest run`                                                                    | Xác nhận `projectDateToday`/`projectDateYesterday` chỉ có 1 caller duy nhất (`ProjectChatView.tsx:61-62`); xóa đối xứng ở `vi.ts`/`en.ts` bảo toàn parity kiểm chứng bởi `translations/index.test.ts`.                                                                                                                       |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines (4 trục `evidence-bar.md` §4.5.2)**:
  1. **Đồng thời (Concurrent)**:
     - Cơ chế: `.findLast()` trên `editHistory` trong `src/app/api/edit-image-multi/route.ts:72,175-177` và `AbortSignal.timeout` cục bộ trong `decisionsClient.ts:216-265`.
     - `T1`: Request A và Request B đồng thời gọi `POST /api/edit-image-multi` hoặc `evaluateDecisions()` | `T2`: Hai request đọc/tạo signal song song trên cùng worker | `T3`: Không chia sẻ mảng mutable hay `AbortController` ở mức module; `.findLast()` chỉ duyệt đọc.
     - Kết cục: Không tranh chấp dữ liệu giữa các request -> **An toàn**.
  2. **Khoảng trống check→use (TOCTOU / Origin Boundary)**:
     - Cơ chế: HTTP Headers `COOP: same-origin-allow-popups`, `CORP: same-origin`, `CSP base-uri 'none'` tại `next.config.ts:40-93`.
     - `T1`: Trang ngoài nhúng tài nguyên `/api/*` hoặc `/templates/*` của Vikini hoặc tiêm `<base href="https://attacker.example/">` | `T2`: Response trả từ Next.js mang đầy đủ header bảo mật | `T3`: Trình duyệt chặn cross-origin subresource read (CORP), cắt `window.opener` từ trang ngoài (COOP) và chặn mọi `<base>` (`base-uri 'none'`), trong khi OAuth popup và ảnh Supabase (không bật COEP) vẫn tải bình thường.
     - Kết cục: Khép bề mặt tabnabbing/CORP/base-hijacking không phá OAuth/Supabase -> **An toàn**.
  3. **Thất bại giữa chừng & thất bại bước dọn dẹp**:
     - Cơ chế: `AbortSignal.timeout(3000)` + `AbortSignal.any([timeoutSignal, callerSignal])` trong `src/lib/core/decisionsClient.ts` chạy dưới Vitest `happy-dom` (`vitest.config.ts:8`).
     - `T1`: Test `NP-05b` gọi `evaluateDecisions({ timeoutMs: 3000, signal: callerAc.signal })` dưới môi trường `happy-dom` | `T2`: `callerAc.abort()` bắn ở `t = 5ms` | `T3`: `happy-dom`'s `AbortSignal.timeout(3000)` (`AbortSignal.js:112`) đã tạo `window.setTimeout(..., 3000)` không unref/không clear, nên timer tiếp tục tồn tại sau khi test kết thúc trong khi `vi.getTimerCount()` vẫn báo `0` vì real timers đang bật.
     - Kết cục: Rò rỉ timer trong test runner `happy-dom` + assertion `getTimerCount()` không phát hiện được lỗi -> **Lỗi (`[MAJOR]` — Defect #2)**.
  4. **Môi trường serverless**:
     - Cơ chế: `rtfCache` (`Map<string, Intl.RelativeTimeFormat>`) trong `src/lib/utils/dateFormat.ts` & fallback `formatDateShort(d, resolvedLocale)`.
     - `T1`: Request tới instance serverless với `locale = "$$$"` và `date` cách hiện tại `10 ngày` | `T2`: `getRelativeTimeFormatter("$$$")` bắt lỗi và fallback `"en-US"`, nhưng nhánh `>= 7 ngày` gọi `formatDateShort(d, "$$$")` | `T3`: `new Intl.DateTimeFormat("$$$", ...)` ném `RangeError` chưa bắt làm sập render component.
     - Kết cục: Ngoại lệ runtime với locale lỗi cho ngày >= 7 ngày -> **Lỗi (`[MAJOR]` — Defect #3)**.

- **Commands Executed (Allowlist read-only)**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-17-modern-web-modernization.md` (exit 0)
  - `npm run type-check` (exit 0)
  - `git ls-files -- ...` (kiểm tra 18 file test Mục 5.B, danh sách test Novelcrafter/API, và `public/`) (exit 0)
  - `git grep -n -E "h-screen|min-h-screen|100vh" src/`; `git grep -n "data-focus-ring" src/`; `git grep -n "projectDate" src/`; `git grep -n "AbortSignal.timeout" src/ tests/`; `git grep -n "getTimerCount" src/ tests/` (exit 0)
  - `git status --short` (exit 0)
  - `npx vitest run --reporter=dot src/lib/config/theme-config.test.ts src/lib/core/decisionsClient.test.ts src/app/features/projects/components/ProjectChatView.test.tsx src/lib/utils/translations/index.test.ts` (exit 0 — 4 files, 79 tests passed)
  - `npx eslint --print-config src/lib/core/decisionsClient.ts` (exit 0)

#### 4. Kết Luận

Yêu cầu `@planner` sửa **4 lỗi `[MAJOR]`** (Defect #1–#4) và cân nhắc **1 góp ý `[MINOR]`** (Defect #5) trước khi thẩm định lại (Audit Run 2) và chuyển sang Independent Critic Pass (`CRITIC_REQUIRED: yes`).

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: inherit]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- **Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-modern-web-modernization.md`** (`exit 0`):
  - `[PASS] SECTIONS 7/7`
  - `[PASS] LINE_REF` toàn bộ 101 tham chiếu `file:line`
  - `[INFO] CRITIC_REQUIRED yes (next.config.ts, src/lib/features/novelcrafter/codexEncryption.server.ts, src/lib/features/novelcrafter/storyEncryption.server.ts)`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

- **Bảng đối soát lỗi từ Audit Run 1**:

| Lỗi cũ                                                                                                                                | Trạng thái | Bằng chứng đối chiếu (`[SRC]` / `[CMD]`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| :------------------------------------------------------------------------------------------------------------------------------------ | :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Defect #1 (`[MAJOR]`)** — A6 sai về `happy-dom` `CSS.supports` làm gãy `InputForm.test.tsx:515`                                     | `ĐÃ SỬA`   | `[SRC]` `node_modules/happy-dom/lib/css/CSS.js:48-50`, `src/app/features/chat/components/InputForm.tsx:161,214-222,256,367`, `src/app/features/chat/components/InputForm.test.tsx:484-516`; `[CMD]` `git grep -n -E "scrollHeight\|style\.height" src/app/features/chat/` xác nhận không còn test khác phụ thuộc `textarea.style.height`. Kế hoạch đã sửa A6, `TC-MW-04` (stub tường minh `CSS.supports` qua `vi.stubGlobal("CSS", ...)` ở cả `true`/`false`/`undefined`, restore trong `afterEach`) và bổ sung luôn reset `style.height = ""` ở `InputForm.tsx:161`. |
| **Defect #2 (`[MAJOR]`)** — A8 sai môi trường `happy-dom`, rò rỉ `window.setTimeout` & `vi.getTimerCount()` vô nghĩa dưới real timers | `ĐÃ SỬA`   | `[SRC]` `src/lib/core/strataClient.test.ts:1`, `tests/setup.ts:12,16`, `src/lib/core/decisionsClient.ts:176-265`, `src/lib/core/decisionsClient.test.ts:1-238` (không dùng DOM API). Kế hoạch thêm `// @vitest-environment node` vào dòng 1 `decisionsClient.test.ts` để chạy Node 24 native unref'd `AbortSignal.timeout()`, và thay `vi.getTimerCount()` dưới real timers bằng Negative Probes thực (`vi.spyOn(globalThis, "setTimeout")` gọi `0` lần + spy `removeEventListener("abort", ...)`).                                                                   |
| **Defect #3 (`[MAJOR]`)** — `formatRelativeDate` ném `RangeError` với locale lỗi khi `>= 7 ngày`                                      | `ĐÃ SỬA`   | `[SRC]` `src/lib/utils/dateFormat.ts:47-94`, `src/app/features/gallery/components/GalleryDetailDialog.tsx:240`; `[CMD]` `git grep -n "formatDateShort" src/`. Thiết kế Mục 6.4 đã bọc `try/catch` fallback `"en-US"` ngay trong `formatDateShort`, truyền `rtf.resolvedOptions().locale` từ `formatRelativeDate`, mở rộng `NP-03` kiểm tra locale `"$$$"` trên cả `-5m` và `-10d`, và bỏ hardcode chuỗi CLDR suy đoán.                                                                                                                                                |
| **Defect #4 (`[MAJOR]`)** — `ChatBubble.tsx` (488 dòng) vượt Hard Max 500 dòng & lặp helper                                           | `ĐÃ SỬA`   | `[SRC]` `src/app/features/chat/components/ChatBubble.tsx:1-488`, `src/app/features/chat/components/InputForm.tsx:1-483`; `[CMD]` `git ls-files -- src/lib/utils/cssSupports.ts src/lib/utils/cssSupports.test.ts` (trả rỗng, xác nhận `[NEW]`). Tách `supportsFieldSizingContent()` sang `[NEW]` `src/lib/utils/cssSupports.ts` + co-located `[NEW]` `src/lib/utils/cssSupports.test.ts`, giữ `ChatBubble.tsx` ở mức ~493 dòng (`< 500` Hard Max).                                                                                                                    |
| **Defect #5 (`[MINOR]`)** — Lệch tên helper auth & thiếu khai báo test API ở Mục 5.B                                                  | `ĐÃ SỬA`   | `[SRC]` `src/app/api/chat-stream/route.ts:50-58`, `src/app/api/edit-image-multi/route.ts:50-55,128-139`. Mục 2 và S5 khớp code thật; Mục 5.B đã khai báo `[MODIFY]` `src/app/api/chat-stream/chatStreamCore.test.ts` và `src/app/api/edit-image-multi/route.test.ts`.                                                                                                                                                                                                                                                                                                 |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                             | Bằng chứng      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :-- | :------------- | :------ | :------------------------------------------------------------------------------------------------------ | :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `src/lib/utils/dateFormat.ts:47-61`                                                                     | `[SRC]`         | Mục 10.2 S3 vẫn ghi tên biến cũ `formatDateShort(d, resolvedLocale)` trong câu văn mô tả dù Mục 6.4 và Bước 6 đã chuẩn hóa sang `formatDateShort(d, rtf.resolvedOptions().locale)` kèm `try/catch` trong `formatDateShort`. Không gây lỗi thực thi (chỉ khác chữ trong mô tả S3).                                                                                                                                                                              |
| 2   | RISK_DISMISSED | [MINOR] | `src/app/features/chat/components/InputForm.tsx:161,256`                                                | `[SRC]` `[CMD]` | Đã đối chiếu toàn bộ vị trí `style.height` trong `src/app/features/chat/` qua `git grep`: `InputForm.tsx:161` (`dispatchSend`) và `InputForm.tsx:256` (image submit) là hai vị trí duy nhất gán `"auto"`, đều đã được bao phủ trong Revision 2 để reset về `""` (tránh lưu inline `height: auto` xung đột `[field-sizing:content]`).                                                                                                                           |
| 3   | RISK_DISMISSED | [MINOR] | `src/lib/core/decisionsClient.ts:176-200` & `src/lib/core/strataClient.test.ts:1`                       | `[SRC]`         | Kiểm tra kỹ `createAbortRace(mergedSignal)` (`decisionsClient.ts:189-198`): `onAbort` chỉ bị gán `null` trong `cleanup()` (không bị xóa bên trong callback `onAbort`), do đó `finally { abortRace.cleanup(); }` luôn gọi `signal.removeEventListener("abort", onAbort)` trong cả nhánh timeout (`TC-DEC-04`), nhánh caller abort (`NP-05b`) và nhánh resolve nhanh; spy `removeEventListener` sẽ bắt được lời gọi tất định dưới `// @vitest-environment node`. |
| 4   | RISK_DISMISSED | [MINOR] | `src/app/features/gallery/components/GalleryDetailDialog.tsx:240` & `src/lib/utils/dateFormat.ts:47-61` | `[SRC]` `[CMD]` | Xác minh qua `git grep "formatDateShort" src/`: ngoài `dateFormat.ts`, chỉ có `GalleryDetailDialog.tsx:240` gọi `formatDateShort(item.createdAt, language === "vi" ? "vi-VN" : "en-US")`. Bọc `try/catch` fallback `"en-US"` trong `formatDateShort` không làm đổi hành vi caller hợp lệ và ngăn crash runtime khi locale lỗi.                                                                                                                                 |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                          | Kết quả | Bằng chứng                                                                                                                                                                                                                   | Chi tiết                                                                                                                                                                                                                                                               |
| :------------------------------------------- | :------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plan Completeness Gate (7/7 mục)**         | `PASS`  | `[CMD]` `node scripts/verify-plan.mjs` (exit 0)                                                                                                                                                                              | Đủ 7/7 mục, 101 tham chiếu `file:line` hợp lệ; 4 file `[NEW]` xác nhận chưa tồn tại qua `git ls-files`, 18 file test `[MODIFY]` tồn tại đầy đủ.                                                                                                                        |
| **Skills Loaded & Applied**                  | `PASS`  | `[SRC]` `.agents/rules/02-quality.md`, `03-ui.md`, `04-bilingual.md`, `api-patterns`, `modern-web-guidance`                                                                                                                  | Mọi miền chạm tới (CSS/UI, song ngữ, API routes, bảo mật headers, Test Triage Loại C) đều được ánh xạ đầy đủ.                                                                                                                                                          |
| **S1: Cold-start & Build**                   | `PASS`  | `[CMD]` `npm run type-check` (exit 0), `npx eslint --print-config src/lib/core/decisionsClient.ts`; `[SRC]` `tsconfig.json:3`, `package.json:68,113-119`                                                                     | Không thêm package hay biến `.env`; `cssSupports.ts` nằm trong phạm vi `[NEW]` có co-located test; `tsconfig.json` bật `esnext` + `strict: true`, Node `24.x`.                                                                                                         |
| **S2: Runner Lifecycle & Teardown**          | `PASS`  | `[SRC]` `src/lib/core/decisionsClient.ts:176-265`, `src/lib/core/strataClient.test.ts:1`, `tests/setup.ts:12,16`; `[ADV]`                                                                                                    | `decisionsClient.test.ts` chạy với `// @vitest-environment node` (dùng Node 24 native unref'd `AbortSignal.timeout()`), `finally` luôn chạy `abortRace.cleanup()`, và `NP-04` dùng Negative Probes thực (`setTimeoutSpy` 0 calls + `removeEventListener` spy).         |
| **S3: Database & Temporal Logic**            | `PASS`  | `[SRC]` `src/lib/utils/dateFormat.ts:47-94`, `src/app/features/gallery/components/GalleryDetailDialog.tsx:240`; `[CMD]` `git grep -n "formatDateShort" src/`                                                                 | Database/RLS/Migration: `N/A` (không thay đổi schema hay SQL policy). Temporal logic: `formatRelativeDate` tính theo UTC epoch ms, truyền `rtf.resolvedOptions().locale` sang `formatDateShort` có `try/catch` fallback `"en-US"`, kèm `NP-03` phủ cả `-5m` và `-10d`. |
| **S4: Cross-Task State Flow**                | `PASS`  | `[SRC]` `node_modules/happy-dom/lib/css/CSS.js:48-50`, `src/app/features/chat/components/InputForm.tsx:161,214-222,256,367`, `src/app/features/chat/components/ChatBubble.tsx:1-488`                                         | Tách `supportsFieldSizingContent()` sang `src/lib/utils/cssSupports.ts` giữ `ChatBubble.tsx <= 495` dòng; `TC-MW-04` stub tường minh `CSS.supports` ở cả 2 nhánh; không thay đổi Zustand/SWR/`useUrlSync`.                                                             |
| **S5: Security Boundary & 3-Tier Auth**      | `PASS`  | `[SRC]` `next.config.ts:40-127`, `src/app/api/chat-stream/route.ts:50-58`, `src/app/api/edit-image-multi/route.ts:50-55,128-139`, `codexEncryption.server.ts:108`, `storyEncryption.server.ts:285,336,340`; `[ADV]`; `[URL]` | Auth, rate limit, `.server.ts` boundary, và AES-256-GCM giữ nguyên; headers bảo mật (`COOP: same-origin-allow-popups`, `CORP: same-origin`, `base-uri 'none'`, bỏ `X-XSS-Protection`) đã xác minh không phá OAuth hay tài nguyên tĩnh.                                 |
| **S6: External Resilience & Serverless Cap** | `PASS`  | `[SRC]` `src/lib/core/decisionsClient.ts:77-90,214-265`, `src/app/api/chat-stream/route.ts:6`, `src/app/api/edit-image-multi/route.ts:43`                                                                                    | `maxDuration` giữ nguyên (`800s` / `300s`); `decisionsClient` giữ `clampDecisionsTimeoutMs` (`500..5000ms`), `maxRetries: 0`, fail-open trả `null` không rò rỉ credentials/env.                                                                                        |
| **Domain: Bilingual & Codebase Conventions** | `PASS`  | `[SRC]` `src/lib/utils/translations/vi.ts:913-914`, `en.ts:905-906`, `requiredKeys.test.ts:6-63`; `[CMD]` `git grep -n "projectDate" src/`, `npx vitest run`                                                                 | Xóa đối xứng 2 khóa chết `projectDateToday`/`projectDateYesterday` ở `vi.ts`/`en.ts`, giữ đồng bộ song ngữ kiểm chứng qua `translations/index.test.ts`.                                                                                                                |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines (4 trục `evidence-bar.md` §4.5.2 — cập nhật sau Revision 2)**:
  1. **Đồng thời (Concurrent)**:
     - Cơ chế: `.findLast()` trong `edit-image-multi/route.ts:72,175-177` và `AbortSignal.timeout()` cục bộ trong `decisionsClient.ts:216-265`.
     - `T1`: Hai request song song đi vào `POST /api/edit-image-multi` hoặc `evaluateDecisions()` | `T2`: Đồng thời đọc `editHistory` hoặc khởi tạo signal timeout | `T3`: Không có mutable shared state; `.findLast()` chỉ đọc mảng.
     - Kết cục: Không tranh chấp trạng thái -> **An toàn**.
  2. **Khoảng trống check→use (TOCTOU / Origin Boundary)**:
     - Cơ chế: `COOP: same-origin-allow-popups`, `CORP: same-origin`, `CSP base-uri 'none'` tại `next.config.ts:40-93`.
     - `T1`: Origin lạ cố nhúng subresource Vikini hoặc tiêm `<base>` | `T2`: Trình duyệt nhận bộ header từ `next.config.ts` | `T3`: CORP chặn đọc chéo origin, COOP cách ly `window.opener` từ trang ngoài, `base-uri 'none'` chặn thẻ `<base>` trong khi không ảnh hưởng OAuth popup và ảnh Supabase (không bật COEP).
     - Kết cục: Bảo vệ origin boundary an toàn -> **An toàn**.
  3. **Thất bại giữa chừng & thất bại bước dọn dẹp**:
     - Cơ chế: `AbortSignal.timeout(timeoutMs)` + `AbortSignal.any(...)` + `createAbortRace(mergedSignal)` trong `decisionsClient.ts` chạy dưới Node 24 (`// @vitest-environment node`).
     - `T1`: `evaluateDecisions({ timeoutMs: 3000, signal: callerAc.signal })` đăng ký listener `abort` | `T2`: `callerAc.abort()` kích hoạt ở `t = 5ms` | `T3`: `Promise.race` settle ngay, `finally` gọi `abortRace.cleanup()` thực thi `removeEventListener("abort", onAbort)`, `abortRace.promise.catch(() => {})` chặn unhandledRejection, và timer nội bộ của Node 24 `AbortSignal.timeout()` tự unref không giữ event loop.
     - Kết cục: Trả `null` tức thì, 0 `setTimeout` thủ công, 0 listener rò rỉ -> **An toàn**.
  4. **Môi trường serverless**:
     - Cơ chế: `rtfCache` (tối đa 16 entries stateless) + `formatDateShort` có `try/catch` fallback `"en-US"` tại `src/lib/utils/dateFormat.ts:47-94`.
     - `T1`: Request tới instance serverless với `locale = "$$$"` và ngày cách hiện tại `10 ngày` | `T2`: `getRelativeTimeFormatter("$$$")` fallback về `"en-US"`, truyền `rtf.resolvedOptions().locale` (`"en-US"`) sang `formatDateShort` (cũng có `try/catch` riêng) | `T3`: Trả chuỗi ngày hợp lệ thay vì ném `RangeError`, không lưu PII trong `rtfCache`.
     - Kết cục: Không ngoại lệ runtime, không rò rỉ trạng thái xuyên instance -> **An toàn**.

- **Commands Executed (Audit Run 2 — Allowlist read-only)**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-17-modern-web-modernization.md` (exit 0)
  - `git ls-files -- src/lib/utils/cssSupports.ts src/lib/utils/cssSupports.test.ts src/lib/utils/dateFormat.test.ts src/lib/config/securityHeaders.test.ts` (exit 0 — 0 hits, xác nhận `[NEW]`)
  - `git grep -n "formatDateShort" src/` (exit 0)
  - `git grep -n -E "scrollHeight|style\.height" src/app/features/chat/` (exit 0)

#### 4. Kết Luận

Toàn bộ 4 lỗi `[MAJOR]` và 1 lỗi `[MINOR]` từ Audit Run 1 đã được sửa và xác minh trên mã nguồn thực tế; còn 0 lỗi `[BLOCKER]` và 0 lỗi `[MAJOR]`. Do kế hoạch chạm `next.config.ts`, `src/lib/features/novelcrafter/codexEncryption.server.ts`, và `src/lib/features/novelcrafter/storyEncryption.server.ts` (`CRITIC_REQUIRED: yes`), chuyển trạng thái sang `Awaiting Critic` chờ **Independent Critic Pass** bởi phiên `@reviewer` độc lập mới.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

[REVIEWER_MODEL: inherit (critic)]

CRITIC_VERDICT: AGREE

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- **Output `node scripts/verify-plan.mjs docs/plans/2026-12-17-modern-web-modernization.md`** (`exit 0`):
  - `[PASS] SECTIONS 7/7`
  - `[PASS] LINE_REF` cho toàn bộ 101 tham chiếu `file:line`
  - `[INFO] CRITIC_REQUIRED yes (next.config.ts, src/lib/features/novelcrafter/codexEncryption.server.ts, src/lib/features/novelcrafter/storyEncryption.server.ts)`
  - `[PASS] CRITIC_FLOOR 4 findings with valid file:line`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`
- **Kiểm chứng độc lập các điểm nhạy cảm & toàn bộ phạm vi**: Đã đọc trực tiếp mã nguồn thực tế (`next.config.ts`, `codexEncryption.server.ts`, `storyEncryption.server.ts`, `decisionsClient.ts`, `decisionsClient.test.ts`, `dateFormat.ts`, `ProjectChatView.tsx`, `ProjectChatView.test.tsx`, `base.css`, `utilities.css`, `globals.css`, `theme-config.test.ts`, `InputForm.tsx`, `InputForm.test.tsx`, `ChatBubble.tsx`, `ChatBubble.test.tsx`, `textarea.tsx`, `chatStreamCore.ts`, `edit-image-multi/route.ts`, `conversations.ts`, `modelPricing.ts`, `codexContextEngine.ts`, toàn bộ 12 component IME, toàn bộ 6 file viewport `100vh`/`h-screen`, `auth.ts`, `svg/[messageId]/route.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `tests/setup.ts`, `vi.ts`, `en.ts`). Không phát hiện lỗi `[BLOCKER]` hoặc `[MAJOR]` bị bỏ sót ở Audit Run 2.

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                                                                                         | Bằng chứng              | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :-- | :------------- | :------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | RISK_DISMISSED | [MINOR] | `next.config.ts:40-127`, `src/lib/features/auth/auth.ts:13-62`, `node_modules/@next/bundle-analyzer/index.js:4-6`                                                   | `[SRC]` `[CMD]` `[URL]` | Xác minh độc lập bộ security headers: xóa `X-XSS-Protection: 1; mode=block`, thêm `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, và đổi `base-uri 'self'` sang `base-uri 'none'` phù hợp chuẩn MDN/OWASP 2026. `git grep "Access-Control" src/` trả 0 kết quả, `git grep "<base" src/ public/` trả 0 kết quả, `git ls-files public/` chỉ chứa asset nội bộ; NextAuth v5 dùng Google OAuth với cookie `sameSite: "lax"`; không bật COEP nên ảnh Supabase Storage không bị chặn; `withBundleAnalyzer({ enabled: false })` trả thẳng `config` nên `securityHeaders.test.ts` gọi `nextConfig.headers()` trực tiếp hợp lệ (và `tsconfig.json:28` đã include `**/*.ts`). |
| 2   | RISK_DISMISSED | [MINOR] | `src/lib/features/novelcrafter/codexEncryption.server.ts:101-108`, `src/lib/features/novelcrafter/storyEncryption.server.ts:281-287,336-341`                        | `[SRC]` `[CMD]`         | Đối chiếu độc lập 4 vị trí chuyển `[...arr].sort(...)` sang `.toSorted(...)` trong 2 file `.server.ts`: giữ nguyên comparator `(a, b) => a.sort_order - b.sort_order`, không chạm logic mã hóa AES-256-GCM (`encryptText`/`decryptText`/`GCM_CIPHERTEXT_REGEX`), tương thích kiểu `readonly` array dưới `tsconfig.json:3` (`lib: ["esnext"]`) và Node `24.x`. Baseline tests `codexEncryption.server.test.ts` và `storyEncryption.server.test.ts` chạy xanh.                                                                                                                                                                                                                                                             |
| 3   | RISK_DISMISSED | [MINOR] | `src/components/ui/textarea.tsx:10-14`, `src/app/features/chat/components/InputForm.tsx:350-368`, `src/app/features/chat/components/ChatBubble.tsx:142-148,272-285` | `[SRC]`                 | Kiểm tra độc lập tương tác giữa primitive `<Textarea>` (`min-h-[60px]`) và `[field-sizing:content]` khi gỡ `h-10` ở nhánh `!isPreview`: `cn()` (`tailwind-merge`) ưu tiên `min-h-[40px]`; trên trình duyệt chưa hỗ trợ `field-sizing: content`, `rows={1}` + `min-h-[40px]` giữ chiều cao 40px khi rỗng và fallback JS `scrollHeight` chạy khi `!supportsFieldSizingContent()`. Tách `supportsFieldSizingContent()` sang `src/lib/utils/cssSupports.ts` giữ `ChatBubble.tsx` (~493 dòng) dưới ngưỡng Hard Max 500 dòng.                                                                                                                                                                                                  |
| 4   | DEFECT         | [MINOR] | `src/app/styles/themes/_shared/utilities.css:40-48,275-301`, `src/app/styles/themes/_shared/base.css:169-181`                                                       | `[SRC]`                 | Lưu ý nhỏ không chặn duyệt: (a) `.scrollbar-hide::-webkit-scrollbar` tại `utilities.css:46-48` vẫn cần giữ để ẩn scrollbar trên WebKit cũ, do đó test `NP-01` trong `theme-config.test.ts` cần giới hạn kiểm tra `::-webkit-scrollbar` trần trong `base.css` và phần `.custom-scrollbar` (không bắt nhầm `.scrollbar-hide`); (b) tiêu đề Mục 5.A ghi `[MODIFY] — 34 files` trong khi danh sách chi tiết khai báo đầy đủ 35 file `[MODIFY]` (không ảnh hưởng Plan Scope Guard vì toàn bộ 35 file đều đã liệt kê tường minh).                                                                                                                                                                                              |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                          | Kết quả | Bằng chứng                                                                                                                                                                                                                                                                             | Chi tiết                                                                                                                                                                                                                                                       |
| :------------------------------------------- | :------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plan Completeness Gate (7/7 mục)**         | `PASS`  | `[CMD]` `node scripts/verify-plan.mjs` (exit 0), `git ls-files`                                                                                                                                                                                                                        | Đủ 7/7 mục, 101 `file:line` hợp lệ, toàn bộ 18 file test `[MODIFY]` xác nhận tồn tại trên đĩa.                                                                                                                                                                 |
| **Skills Loaded & Applied**                  | `PASS`  | `[SRC]` `.agents/rules/02-quality.md`, `03-ui.md`, `04-bilingual.md`, `api-patterns`, `modern-web-guidance`                                                                                                                                                                            | Đã ánh xạ đầy đủ các miền CSS/UI, song ngữ, API routes, bảo mật headers và Test Triage Loại C.                                                                                                                                                                 |
| **S1: Cold-start & Build**                   | `PASS`  | `[CMD]` `npm run type-check` (exit 0); `[SRC]` `tsconfig.json:3,28`, `package.json:68,113-119`, `eslint.config.mjs:11-166`                                                                                                                                                             | Không thêm package hay `.env` mới; `tsconfig.json` bật `strict: true` + `esnext` và include `next.config.ts`; Node `24.x` hỗ trợ native ES2023 và `AbortSignal.timeout`/`any`.                                                                                 |
| **S2: Runner Lifecycle & Teardown**          | `PASS`  | `[CMD]` `npx vitest run src/lib/core/strataClient.test.ts src/lib/core/decisionsClient.test.ts` (exit 0); `[SRC]` `src/lib/core/decisionsClient.ts:176-266`, `tests/setup.ts:1-33`                                                                                                     | `strataClient.test.ts` xác nhận `// @vitest-environment node` hoạt động sạch cùng `tests/setup.ts`; `finally { abortRace.cleanup(); }` gỡ listener `abort` trên `mergedSignal`, kết hợp Negative Probes `setTimeoutSpy` (0 calls) + `removeEventListener` spy. |
| **S3: Database & Temporal Logic**            | `PASS`  | `[SRC]` `src/lib/utils/dateFormat.ts:47-94`, `src/app/features/projects/components/ProjectChatView.tsx:45-70,165`                                                                                                                                                                      | Database/RLS/Migration: `N/A` (không thay đổi schema, migration hoặc RLS policy). Temporal logic: `formatRelativeDate` tính hiệu theo UTC epoch ms, chuẩn hóa locale và bọc `try/catch` fallback `"en-US"` cho cả `< 7 ngày` và `>= 7 ngày`.                   |
| **S4: Cross-Task State Flow**                | `PASS`  | `[SRC]` `src/app/features/chat/components/InputForm.tsx:156-164,213-222,250-262,350-368`, `src/app/features/chat/components/ChatBubble.tsx:139-148,272-285`, `src/components/ui/textarea.tsx:10-14`                                                                                    | Không thay đổi Zustand store, SWR cache key hay URL sync; guard `supportsFieldSizingContent()` bảo toàn fallback JS và giữ `.focus()` trong `ChatBubble`.                                                                                                      |
| **S5: Security Boundary & 3-Tier Auth**      | `PASS`  | `[SRC]` `next.config.ts:40-127`, `src/lib/features/auth/auth.ts:13-62`, `src/app/api/edit-image-multi/route.ts:50-75,128-189`, `src/app/api/image-studio/svg/[messageId]/route.ts:31-90`, `codexEncryption.server.ts:101-108`, `storyEncryption.server.ts:281-342`; `[CMD]` `git grep` | Auth, rate limit, phân tách `.server.ts` và AES-256-GCM được giữ nguyên; headers bảo mật mới không mở lỗ hổng và không xung đột với OAuth hay tài nguyên tĩnh.                                                                                                 |
| **S6: External Resilience & Serverless Cap** | `PASS`  | `[SRC]` `src/lib/core/decisionsClient.ts:77-90,214-265`, `src/app/api/chat-stream/chatStreamCore.ts:495-521`                                                                                                                                                                           | `maxDuration` các route giữ nguyên; `decisionsClient` duy trì trần timeout `500..5000ms`, `maxRetries: 0`, và fail-open trả `null` không ghi log secrets.                                                                                                      |
| **Domain: Bilingual & Codebase Conventions** | `PASS`  | `[CMD]` `git grep -n -E "projectDate                                                                                                                                                                                                                                                   | formatRelativeDate" src/`, `git grep -n -E "h-screen                                                                                                                                                                                                           | min-h-screen | 100vh" src/`, `npx vitest run`(translation & encryption suites exit 0);`[SRC]` `vi.ts:913-914`, `en.ts:905-906` | `projectDateToday`/`projectDateYesterday` chỉ dùng tại `ProjectChatView.tsx:61-62` nên xóa đối xứng ở `vi.ts`/`en.ts` giữ parity song ngữ; 6 file viewport khớp đúng toàn bộ xuất hiện `h-screen`/`min-h-screen`/`100vh` trong `src/`. |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines (4 trục `evidence-bar.md` §4.5.2 — đối chiếu độc lập)**:
  1. **Đồng thời (Concurrent)**:
     - Cơ chế: `.findLast()` trong `src/app/api/edit-image-multi/route.ts:72,175-177` & `chatStreamCore.ts:508` và `.toSorted()` trong `codexEncryption.server.ts:108` & `storyEncryption.server.ts:285,336,340`.
     - `T1`: Hai request song song đi vào API route hoặc giải mã bundle Novelcrafter | `T2`: Các request truy cập mảng cục bộ theo request và gọi `.findLast()` / `.toSorted()` | `T3`: Không có đột biến tại chỗ hay trạng thái chia sẻ mức module; mảng đầu vào giữ nguyên bất biến.
     - Kết cục: Không có race condition hay làm lệch dữ liệu giữa các request -> **An toàn**.
  2. **Khoảng trống check→use (TOCTOU / Origin Boundary)**:
     - Cơ chế: `COOP: same-origin-allow-popups`, `CORP: same-origin`, `CSP base-uri 'none'` trong `next.config.ts:40-93`.
     - `T1`: Origin ngoài mở cửa sổ tới Vikini, nhúng subresource `/api/*` qua `no-cors`, hoặc cố tiêm `<base>` vào DOM | `T2`: Next.js trả response kèm bộ header bảo mật mới | `T3`: Trình duyệt cô lập `window.opener` từ trang ngoài (vẫn giữ popup do chính Vikini mở), chặn subresource cross-origin load bởi CORP, và từ chối mọi `<base>` bởi `base-uri 'none'` mà không ảnh hưởng Google OAuth hay tải ảnh Supabase (không bật COEP).
     - Kết cục: Khép bề mặt tấn công cross-origin không gây hồi quy tính năng -> **An toàn**.
  3. **Thất bại giữa chừng & thất bại bước dọn dẹp**:
     - Cơ chế: `AbortSignal.timeout(timeoutMs)` + `AbortSignal.any([timeoutSignal, options.signal])` + `createAbortRace(mergedSignal)` tại `src/lib/core/decisionsClient.ts:176-265`.
     - `T1`: `evaluateDecisions` tạo `mergedSignal` và gắn listener `abort` qua `createAbortRace` | `T2`: Caller hủy `options.signal` sớm hoặc SDK treo vượt `timeoutMs` | `T3`: `Promise.race` kết thúc, khối `finally` luôn chạy `abortRace.cleanup()` (`removeEventListener`), `abortRace.promise.catch(() => {})` chặn unhandledRejection, và timer nội bộ của Node 24 `AbortSignal.timeout()` tự unref.
     - Kết cục: Fail-open trả `null`, không rò rỉ listener hay timer -> **An toàn**.
  4. **Môi trường serverless**:
     - Cơ chế: `rtfCache` (tối đa 16 entries stateless) và `formatDateShort` có `try/catch` fallback `"en-US"` tại `src/lib/utils/dateFormat.ts:47-94`.
     - `T1`: Instance serverless nhận request với `locale = "$$$"` và mốc ngày cách hiện tại `10 ngày` | `T2`: `getRelativeTimeFormatter("$$$")` fallback về `"en-US"` (giới hạn cache `< 16`), sau đó truyền `rtf.resolvedOptions().locale` sang `formatDateShort` (cũng có `try/catch` riêng) | `T3`: Trả chuỗi ngày hợp lệ, không lưu PII hay trạng thái phiên trong cache in-memory.
     - Kết cục: Không ném `RangeError` và không phụ thuộc chia sẻ bộ nhớ giữa các instance -> **An toàn**.

- **Commands Executed (Allowlist read-only)**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-17-modern-web-modernization.md` (exit 0)
  - `npm run type-check` (exit 0)
  - `git grep -n -E "Access-Control|Cross-Origin|window\.open|Content-Security-Policy|X-XSS-Protection|base-uri" src/ next.config.ts docs/security.md` (exit 0)
  - `git grep -n -E "X-XSS-Protection|base-uri|next\.config|word-break|scrollbar-color|field-sizing" src/ tests/ scripts/` (exit 0)
  - `git grep -n "<base" src/ public/` (exit 1 — 0 hits)
  - `git grep -n -E "projectDate|formatRelativeDate" src/` (exit 0)
  - `git grep -n -E "h-screen|min-h-screen|100vh" src/` (exit 0)
  - `git ls-files -- src/proxy.ts src/middleware.ts src/app/manifest.ts src/app/manifest.json public/ src/lib/utils/dateFormat* src/lib/config/securityHeaders*` (exit 0)
  - `git ls-files -- src/app/api/` (exit 0)
  - `git ls-files -- <18 modified test files>` (exit 0 — 18/18 files confirmed)
  - `npx vitest run --reporter=dot src/lib/core/strataClient.test.ts src/lib/core/decisionsClient.test.ts src/lib/config/theme-config.test.ts` (exit 0 — 3 files, 73 tests passed)
  - `npx vitest run --reporter=dot src/lib/features/novelcrafter/codexEncryption.server.test.ts src/lib/features/novelcrafter/storyEncryption.server.test.ts src/lib/utils/translations/index.test.ts src/lib/utils/translations/requiredKeys.test.ts` (exit 0 — 4 files, 16 tests passed)

#### 4. Kết Luận

Độc lập kiểm chứng toàn bộ các hạng mục (đặc biệt `next.config.ts`, `codexEncryption.server.ts`, `storyEncryption.server.ts`, `decisionsClient.ts`, `dateFormat.ts`, CSS/A11y/IME/ES2023 và phạm vi test): ghi nhận `0` lỗi `[BLOCKER]` và `0` lỗi `[MAJOR]`. `CRITIC_VERDICT: AGREE` — phê duyệt kế hoạch mở khóa triển khai theo đúng phạm vi đã khai báo.

[PLAN_APPROVED]
