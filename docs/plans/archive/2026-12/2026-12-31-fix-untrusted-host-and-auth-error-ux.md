# Kế Hoạch Khắc Phục Sự Cố Production `UntrustedHost` & Cải Thiện UX Trang `/auth/error`

- **Ngày tạo**: 2026-12-31
- **Tier**: Tier 2 — High-Risk (Auth: `src/lib/features/auth/auth.ts`, `src/app/auth/error/page.tsx`)
- **Status**: Completed
- **Revision**: 1
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục tiêu (Goal)

Khắc phục 2 sự cố liên hoàn trên production `https://www.vikini.net` (Oracle Cloud Infrastructure + Coolify Docker `standalone` sau Traefik):

1. **Sự cố chính — Lỗi `UntrustedHost` chặn toàn bộ tuyến Auth trên production (`src/lib/features/auth/auth.ts:32-37`)**:
   - Commit `30063706` (`D1-F06`, 2026-12-30) thay `trustHost: true` bằng `resolveTrustHost(env)` chỉ kiểm tra `env.AUTH_TRUST_HOST === "true" || Boolean(env.VERCEL) || env.NODE_ENV !== "production"`.
   - Production chạy trên OCI + Coolify (`NODE_ENV=production`, `NEXTAUTH_URL=https://www.vikini.net`, không đặt `VERCEL` và `AUTH_TRUST_HOST`), khiến `resolveTrustHost()` trả về `false` và `@auth/core` `assertConfig()` (`node_modules/@auth/core/lib/utils/assert.js:56-58`) trả về `UntrustedHost` cho mọi tuyến `/api/auth/*`.
   - Cập nhật `resolveTrustHost(env)` và bổ sung helper xuất khẩu `hasPinnedHttpsAuthUrl(env)` để tin cậy host khi môi trường đã ghim URL HTTPS chuẩn qua `env.AUTH_URL ?? env.NEXTAUTH_URL` (khớp 100% cơ chế nullish-coalescing của `next-auth` tại `node_modules/next-auth/lib/env.js:5-12` và `@auth/core` tại `node_modules/@auth/core/lib/utils/env.js:66-96`), đồng thời giữ nguyên cơ chế kill-switch fail-closed khi `AUTH_TRUST_HOST="false"` (không phân biệt hoa/thường và khoảng trắng).
2. **Sự cố phụ — Trang `/auth/error` hiển thị sai ngữ cảnh "Truy cập bị từ chối" và nút thoát gọi `/api/auth/signout` hỏng (`src/app/auth/error/page.tsx:16-69`)**:
   - Khi `assertConfig()` gặp lỗi cấu hình (bao gồm `UntrustedHost`), `@auth/core` chuyển hướng tới `/auth/error?error=Configuration` (`node_modules/@auth/core/index.js:103-104`).
   - `src/app/auth/error/page.tsx:17,42-60` chỉ tách riêng `error === "blocked"` và gộp toàn bộ lỗi khác vào thông báo `"Truy cập bị từ chối"` / `"Chỉ những người dùng có trong danh sách được cấp phép..."`, gây hiểu nhầm cho người dùng và quản trị viên.
   - Nút `"Quay lại đăng nhập"` gọi `void signOut({ callbackUrl: "/auth/signin" })` (`src/app/auth/error/page.tsx:25-28`), kích hoạt `GET /api/auth/csrf` + `POST /api/auth/signout` (`node_modules/next-auth/react.js:190-200`) và tiếp tục lỗi 500 hoặc ném lỗi không xử lý khi auth server hỏng.
   - Tách rõ 4 biến thể lỗi (`blocked`, `configuration`, `signin`, `denied`) với bản dịch song ngữ VI/EN 1:1 theo `.agents/rules/02-bilingual-writing.md`, bỏ qua `signOut()` để điều hướng trực tiếp `router.push("/auth/signin")` khi `variant === "configuration"`, và bọc `await signOut({ callbackUrl: "/auth/signin" })` trong `try/catch` với `logger.error`, `toast.error(t("authErrorSignOutFailed"))`, và fallback `router.push("/auth/signin")`.
3. **Tài liệu vận hành, bộ nhớ sự cố & kiểm chứng (`/post-fix`)**:
   - Cập nhật `env.local.example`, `docs/architecture.md`, và `docs/security.md` về quy tắc `AUTH_TRUST_HOST` và ghim HTTPS `NEXTAUTH_URL` / `AUTH_URL` trên Coolify.
   - Ghi bài học sự cố vào `docs/memory/episodes/supabase-rls.md`, cập nhật dòng tóm tắt tại `docs/memory/INDEX.md`, cập nhật `docs/CHANGELOG.md`, chạy Visual QA Playwright qua `scripts/visual-qa-runner.mjs` (Desktop `1440×900` & Mobile `375×812` × Dark/Light) và vượt qua `npm run verify`.

#### Out of Scope (What We're NOT Doing)

- **Không sửa `src/lib/utils/envValidation.ts`**: `src/lib/utils/envValidation.ts:39-41,78,181-182` đã khai báo `nextAuthUrl` và `authTrustHost` tùy chọn cùng `.passthrough()` nên `AUTH_URL` không gây sập cold-start; không thay đổi hợp đồng startup env ngoài phạm vi sự cố.
- **Không sửa `src/app/auth/signin/page.tsx`, `src/app/auth/signin/actions.ts`, `src/proxy.ts`, hay `src/app/features/chat/components/hooks/useAuthGate.ts`**: Các tuyến này đã xử lý đúng (`SignInPage` đã có `toast.error(t("signInFailed"))`, `useAuthGate` chuyển đúng `/auth/error?error=blocked` cho tài khoản bị khóa và `/auth/signin` cho tài khoản đã gỡ).
- **Không thay đổi cấu hình cookie (`__Host-`/`__Secure-`), JWT revocation, hay database schema/RLS**: Không tạo migration Supabase mới và không hạ mức bảo mật cookie tại `src/lib/features/auth/auth.ts:57-85`.
- **Không nâng cấp phiên bản `next-auth` hay `@auth/core`**: Giữ nguyên pin cung ứng `next-auth@5.0.0-beta.32` (`package.json:71`) theo `SG-09`.
- **Không thao tác trực tiếp trên Coolify Dashboard trong mã nguồn**: Kế hoạch chỉ bàn giao sửa lỗi code + hướng dẫn vận hành tùy chọn (`AUTH_TRUST_HOST` / `NEXTAUTH_URL`) cho PM.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài liệu quy chuẩn đã đọc

- `.agents/rules/00-core.md` — TypeScript strict (cấm `any`), cấm `console.log`, bắt buộc `toast.error()` + `logger.error()`, co-located tests, cấm lệnh git thay đổi trạng thái.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk, Zero-Self-Execution, Independent Critic Pass, Visual QA Gate qua `scripts/visual-qa-runner.mjs`, cổng `npm run verify`.
- `.agents/rules/02-bilingual-writing.md` — Bắt buộc `useLanguage()` + `t("key")`, đối xứng 1:1 `vi.ts`/`en.ts`, văn viết tiếng Việt trang trọng (`"Hãy..."`, cấm `"Vui lòng..."`), Fixed Bilingual UI Glossary (`Đăng nhập` / `Đăng xuất` / `Thử lại`), và chuẩn STE-lite.
- `src/lib/AGENTS.md` — Ranh giới kiến trúc AF-01..AF-07, quy chuẩn co-located unit tests cho `src/lib/features/**`.
- `src/components/AGENTS.md` — Token Vikini 3.0 (`--bg`, `--surface`, `--raised`, `--line`, `--text`, `--muted`, `--danger`, `--ring`), chuẩn button `disabled`/`aria-busy`, `<ToastContainer />`, và Visual QA Playwright.
- `docs/memory/INDEX.md` & `docs/memory/episodes/supabase-rls.md` — Kiểm tra bài học hiện hữu thuộc miền Auth & Security trước khi đề xuất phương án.

#### Skills Loaded & Applied

- **`.agents/skills/vikini-investigate/SKILL.md` (Mode 2 `/why` & Mode 4 `/blast-radius`)**: Đã đối chiếu commit `30063706`, đọc trực tiếp mã nguồn `next-auth@5.0.0-beta.32` + `@auth/core@0.41.3`, và quét toàn bộ static/dynamic/mock callers của `src/lib/features/auth/auth.ts`.
- **`.agents/skills/add-translation/SKILL.md`**: Áp dụng bổ sung 7 key camelCase đối xứng 1:1 vào `src/lib/utils/translations/en.ts` và `src/lib/utils/translations/vi.ts`, dùng duy nhất `useLanguage()` + `t("key")`.
- **`.agents/skills/vikini-debug/SKILL.md` (`/debug` & `/post-fix`)**: Đã xác minh nguyên nhân gốc trên mã nguồn sống trước khi thiết kế giải pháp; đưa bước ghi bài học vào `docs/memory/episodes/supabase-rls.md`, cập nhật `docs/memory/INDEX.md` và `docs/CHANGELOG.md` vào checklist thực thi.

---

### 3. Assumptions & Cross-Task Dependencies

#### Bằng chứng gốc & Giả định đã kiểm chứng

1. **Nguyên nhân `UntrustedHost` khi `NEXTAUTH_URL` đã thiết lập**:
   - `[SRC]` `src/lib/features/auth/auth.ts:32-37`: `resolveTrustHost()` hiện chỉ trả `true` khi `AUTH_TRUST_HOST === "true" || Boolean(env.VERCEL) || env.NODE_ENV !== "production"`, truyền thẳng `trustHost: false` vào `NextAuth(...)` trên OCI + Coolify.
   - `[SRC]` `node_modules/@auth/core/lib/utils/assert.js:56-58`: `if (!options.trustHost) { return new UntrustedHost(\`Host must be trusted. URL was: ${request.url}\`); }`.
   - `[SRC]` `node_modules/@auth/core/lib/utils/env.js:40-44`: Mặc định của `@auth/core` chỉ dùng `config.trustHost ?? ...` nên khi `src/lib/features/auth/auth.ts:37` truyền `false`, mặc định không chạy; đồng thời `@auth/core` kiểm tra `AUTH_URL` nhưng `node_modules/next-auth/lib/env.js:19-39` không ánh xạ `NEXTAUTH_URL` vào `trustHost`.
2. **Bảo đảm an toàn chống Host Header Poisoning khi ghim HTTPS `AUTH_URL ?? NEXTAUTH_URL`**:
   - `[SRC]` `node_modules/next-auth/index.js:129-130` & `node_modules/next-auth/lib/env.js:5-12`: Mọi HTTP request qua `handlers` (`/api/auth/*`) đi qua `reqWithEnvURL(req)`. Khi `process.env.AUTH_URL ?? process.env.NEXTAUTH_URL` có giá trị hợp lệ, `reqWithEnvURL` thay thế `req.nextUrl.origin` bằng `new URL(url).origin` trước khi `toInternalRequest` đọc `new URL(req.url)` (`node_modules/@auth/core/lib/utils/web.js:24`). Header giả mạo `Host` hoặc `X-Forwarded-Host` bị vô hiệu hóa hoàn toàn.
   - `[SRC]` `node_modules/next-auth/lib/index.js:7-10`, `node_modules/next-auth/lib/actions.js:9-11,57-59,73-75` & `node_modules/@auth/core/lib/utils/env.js:66-96`: Mọi lời gọi server-side (`auth()`, `signIn()`, `signOut()`, `update()`) tạo action URL qua `createActionURL()`, ưu tiên `envObject.AUTH_URL ?? envObject.NEXTAUTH_URL` và chỉ đọc `x-forwarded-host`/`host` khi cả hai vắng mặt hoặc rỗng.
   - `[SRC]` `node_modules/next-auth/lib/env.js:6` & `node_modules/@auth/core/lib/utils/env.js:68`: Cả hai dùng toán tử nullish coalescing (`??`), KHÔNG dùng `||`. Nếu môi trường đặt `AUTH_URL=""` và `NEXTAUTH_URL="https://www.vikini.net"`, `"" ?? "https://..."` trả về `""` khiến `reqWithEnvURL` không ghim origin. Vì vậy `hasPinnedHttpsAuthUrl(env)` BẮT BUỘC dùng `env.AUTH_URL ?? env.NEXTAUTH_URL` để fail-closed (`false`) khi `AUTH_URL=""` hoặc toàn khoảng trắng.
   - `[URL]` Auth.js v5 Deployment Guide (`https://authjs.dev/getting-started/deployment` & `https://authjs.dev/reference/core#trusthost`): Tài liệu Auth.js v5 yêu cầu bật `trustHost` (`AUTH_TRUST_HOST=true`) trên môi trường container/reverse proxy (Docker, Traefik, Nginx) ngoài Vercel/Cloudflare Pages, và cảnh báo nguy cơ Host Header Injection nếu tin cậy header động mà không khóa origin hoặc reverse proxy. Ghim HTTPS canonical URL (`AUTH_URL ?? NEXTAUTH_URL`) đáp ứng cả yêu cầu vận hành Coolify lẫn phòng thủ Host Header Poisoning (D1-F06).
3. **Chuỗi lỗi `/auth/error?error=Configuration` và khả năng hiển thị Toast**:
   - `[SRC]` `node_modules/@auth/core/index.js:76-105`: Khi `assertConfig()` trả về `UntrustedHost` trên request HTML `GET`, `@auth/core` chuyển hướng tới `${internalRequest.url.origin}${pages.error}?error=Configuration`; trên request `POST` hoặc API (`session`, `csrf`, `signout`), trả về HTTP `500` JSON.
   - `[SRC]` `node_modules/@auth/core/errors.js:407-416`: Tập `clientErrors` do `@auth/core` gửi thẳng qua query `?error=` bao gồm `OAuthCallbackError`, `OAuthAccountNotLinked`, `AccessDenied`, `Verification`, `MissingCSRF`, `CredentialsSignin`, `AccountNotLinked`, `WebAuthnVerificationError`. Các lỗi máy chủ khác đều ánh xạ về `Configuration` (`node_modules/@auth/core/index.js:126-135`).
   - `[SRC]` `src/app/layout.tsx:58-61` & `src/app/features/layout/components/MainLayout.tsx:3,14`: `RootLayout` luôn bọc mọi tuyến (bao gồm `/auth/error` và `/auth/signin`) trong `<MainLayout>` chứa `<ToastContainer />`, vì vậy `toast.error(t("authErrorSignOutFailed"))` hiển thị trực tiếp và không bị mất khi `router.push("/auth/signin")` chuyển tuyến trong cùng layout gốc.
   - `[SRC]` `src/lib/store/byokStore.ts:165-170`: `useByokStore.getState().reset()` đồng bộ gọi `purgeLegacyLocalByokKeys()`, tăng `mutationVersion`, và xóa trạng thái BYOK trong store.
   - `[SRC]` `src/app/auth/error/page.tsx:1-79`: Không được xuất khẩu thêm hàm phụ ngoài `default` trong tệp App Router `page.tsx` để tránh lỗi build Next.js 16 (`is not a valid Page export field`); giữ helper `resolveAuthErrorVariant` ở phạm vi module-private.
4. **Kiểm tra phạm vi Stryker Mutation Testing & Docs Gates**:
   - `[SRC]` `stryker.config.mjs:23-38`: `src/lib/features/auth/auth.ts` nằm trong danh sách `mutate`, nên bộ test cho `resolveTrustHost` và `hasPinnedHttpsAuthUrl` phải phủ đầy đủ mọi nhánh điều kiện biên.
   - `[CMD]` `(Get-Item docs/CHANGELOG.md).Length` = `25,872` bytes (`< 35,000` bytes); `(Get-Item docs/memory/INDEX.md).Length` = `4,937` bytes (`<= 8,192` bytes) — còn dư dung lượng an toàn cho `verify-docs.mjs`.

#### Blast-Radius Analysis (`/blast-radius` cho `src/lib/features/auth/auth.ts`)

`[CMD]` `git grep -n "resolveTrustHost\|features/auth/auth" src/ tests/ scripts/` và `git grep -n "\./auth" src/ tests/` xác nhận toàn bộ callers:

| Caller                                                     | `file:line`                                                                                  | Tầng (1/2/3) | Cách tham chiếu    | Usage Pattern                                            | Compatible? (`Yes` / `No` + Reason)                                              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------ | ------------------ | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `src/app/api/auth/[...nextauth]/route.ts`                  | `src/app/api/auth/[...nextauth]/route.ts:4-6`                                                | `1`          | `static import`    | `import { handlers } from "@/lib/features/auth/auth"`    | `Yes` — giữ nguyên export `handlers`; sửa `trustHost` trực tiếp tại `NextAuth()` |
| `src/app/auth/signin/actions.ts`                           | `src/app/auth/signin/actions.ts:3-7`                                                         | `1`          | `static import`    | `import { signIn } from "@/lib/features/auth/auth"`      | `Yes` — giữ nguyên signature `signIn`                                            |
| `src/lib/features/auth/getUserId.ts`                       | `src/lib/features/auth/getUserId.ts:4,13,26`                                                 | `1`          | `static import`    | `import { auth } from "./auth"`                          | `Yes` — giữ nguyên signature `auth()`                                            |
| `src/lib/features/auth/requireApprovedUser.ts`             | `src/lib/features/auth/requireApprovedUser.ts:4,29,48`                                       | `2`          | `static import`    | Gọi gián tiếp qua `getUserId()`                          | `Yes` — không đổi contract `getUserId()`                                         |
| `src/app/api/conversations/auth.ts`                        | `src/app/api/conversations/auth.ts:4,26`                                                     | `3`          | `static import`    | Gọi gián tiếp qua `requireApprovedUser()`                | `Yes` — không đổi contract                                                       |
| 8 API routes gọi trực tiếp `auth()`                        | `src/app/api/chat-stream/route.ts:9`, `src/app/api/generate-image/route.ts:2`, v.v.          | `1`          | `static import`    | `import { auth } from "@/lib/features/auth/auth"`        | `Yes` — không đổi signature `auth()`                                             |
| `src/lib/features/auth/auth.test.ts`                       | `src/lib/features/auth/auth.test.ts:92,321,388-396`                                          | `1`          | `static`+`dynamic` | `import { resolveTrustHost }` + `await import("./auth")` | `Yes` — giữ nguyên signature & pass 6/6 assert cũ; bổ sung test mới              |
| 11 file test mock `@/lib/features/auth/auth` hoặc `./auth` | `src/lib/features/auth/getUserId.test.ts:8`, `src/app/api/chat-stream/route.test.ts:5`, v.v. | `1`–`3`      | `mock`             | `vi.mock(..., () => ({ auth: ... }))`                    | `Yes` — không đổi export `auth`; chạy lại toàn bộ qua `npm run test:run`         |
| `src/app/features/chat/components/hooks/useAuthGate.ts`    | `src/app/features/chat/components/hooks/useAuthGate.ts:30-35`                                | `1`          | `URL redirect`     | `signOut({ callbackUrl: "/auth/error?error=blocked" })`  | `Yes` — biến thể `blocked` giữ nguyên ngữ nghĩa và UI                            |

- **Co-Located Tests Affected**: `src/lib/features/auth/auth.test.ts`, `src/app/auth/error/page.test.tsx` (sửa bổ sung test), cùng toàn bộ 11 mock-only test files và `src/lib/utils/envValidation.test.ts` (chạy kiểm tra hồi quy qua `npm run test:run`).

---

### 4. Bảng Verified Versions (2026)

| Gói / Runtime                       | Phiên bản dự án (`package.json`)                      | Trạng thái xác minh 2026 (`[SRC]` / `[URL]`)                                                                                                                                                     |
| ----------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `next-auth`                         | `5.0.0-beta.32` (`package.json:71`, exact)            | `[URL]` Bản mới nhất trên kênh npm `next-auth@beta` (2026); dùng `reqWithEnvURL` với `AUTH_URL ?? NEXTAUTH_URL` (`node_modules/next-auth/lib/env.js:5-12`).                                      |
| `@auth/core`                        | `0.41.3` (`node_modules/@auth/core/package.json:2-3`) | `[SRC]` Kiểm tra `options.trustHost` tại `assertConfig()` (`node_modules/@auth/core/lib/utils/assert.js:56-58`) và redirect `?error=Configuration` (`node_modules/@auth/core/index.js:103-104`). |
| `next`                              | `^16.5.3` (`package.json:70`)                         | `[SRC]` App Router (`useRouter`, `useSearchParams`), `output: "standalone"` cho OCI + Coolify; chỉ cho phép standard Page exports trong `page.tsx`.                                              |
| `react` / `react-dom`               | `^19.2.3` (`package.json:74-75`)                      | `[SRC]` Hỗ trợ `Suspense` boundary trên `src/app/auth/error/page.tsx:72-78`.                                                                                                                     |
| `lucide-react`                      | `^0.562.0` (`package.json:68`)                        | `[SRC]` Cung cấp `Lock`, `TriangleAlert`, `Loader2`.                                                                                                                                             |
| `vitest` / `@testing-library/react` | `^4.1.12` / `^16.3.1` (`package.json:115,93`)         | `[SRC]` Chạy co-located unit tests (`auth.test.ts`, `page.test.tsx`).                                                                                                                            |
| `@playwright/test` / `axe-core`     | `^1.62.1` / `4.11.1` (`package.json:89,101`)          | `[SRC]` Chạy Visual QA Gate qua `scripts/visual-qa-runner.mjs` (`stdio: "ignore"`).                                                                                                              |
| `node`                              | `24.x` (`package.json:118`)                           | `[SRC]` Hỗ trợ chuẩn WHATWG `new URL(...)` và ESM scripts.                                                                                                                                       |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

Toàn bộ thay đổi chỉ cập nhật các tệp hiện hữu (không tạo tệp mới trong git và không xóa tệp):

- [MODIFY] `src/lib/features/auth/auth.ts` — Export helper `hasPinnedHttpsAuthUrl(env = process.env)` dùng `env.AUTH_URL ?? env.NEXTAUTH_URL` và nâng cấp `resolveTrustHost(env = process.env)` (non-prod -> `true`; explicit `AUTH_TRUST_HOST="false"` -> `false`; `"true"` -> `true`; fallback `Boolean(env.VERCEL) || hasPinnedHttpsAuthUrl(env)`).
- [MODIFY] `src/lib/features/auth/auth.test.ts` — Giữ nguyên 6 assert cũ của `resolveTrustHost`, bổ sung unit test + negative probes cho `hasPinnedHttpsAuthUrl`, `resolveTrustHost` (Coolify `NEXTAUTH_URL`, `AUTH_URL`, kill-switch `AUTH_TRUST_HOST="false"`, `AUTH_URL=""`, HTTP/malformed/userinfo), và wiring probe khởi tạo `NextAuth` ở `NODE_ENV=production`.
- [MODIFY] `src/app/auth/error/page.tsx` — Tách 4 biến thể lỗi (`blocked`, `configuration`, `signin`, `denied`) qua helper module-private `resolveAuthErrorVariant()`, cập nhật giao diện song ngữ theo từng biến thể, chống double-click bằng `isNavigating` + `aria-busy`, điều hướng trực tiếp `router.push("/auth/signin")` khi `variant === "configuration"`, và bọc `await signOut(...)` trong `try/catch` với `logger.error` + `toast.error(t("authErrorSignOutFailed"))` + fallback `router.push("/auth/signin")`.
- [MODIFY] `src/app/auth/error/page.test.tsx` — Bổ sung mock `useRouter`, `toastStore`, `logger`; giữ nguyên `TC-05` & `TC-06`; bổ sung test cho cả 4 biến thể (`blocked`, `Configuration`, 4 mã `signin`, `AccessDenied`/unknown), bỏ qua `signOut` trên `Configuration`, và fallback khi `signOut` reject.
- [MODIFY] `src/lib/utils/translations/en.ts` — Thêm 7 key tiếng Anh (`authErrorConfigTitle`, `authErrorConfigDesc`, `authErrorConfigHint`, `authErrorSignInTitle`, `authErrorSignInDesc`, `authErrorSignInHint`, `authErrorSignOutFailed`) ngay sau `authErrorBackToSignIn`.
- [MODIFY] `src/lib/utils/translations/vi.ts` — Thêm đúng 7 key tiếng Việt đối xứng 1:1 theo chuẩn `.agents/rules/02-bilingual-writing.md`.
- [MODIFY] `env.local.example` — Ghi rõ yêu cầu `NEXTAUTH_URL` / `AUTH_URL` HTTPS chuẩn trên production và biến tùy chọn `AUTH_TRUST_HOST` (`true`/`false`) kèm ghi chú deploy OCI + Coolify.
- [MODIFY] `docs/architecture.md` — Cập nhật bảng biến môi trường Coolify (Mục 5) bổ sung `AUTH_URL` / `AUTH_TRUST_HOST` và cơ chế tự tin cậy khi đã ghim `NEXTAUTH_URL` / `AUTH_URL` HTTPS.
- [MODIFY] `docs/security.md` — Cập nhật mục `Web AppSec & AI Security Hardening` và `Environment Variables & Secrets` mô tả chính xác `resolveTrustHost()` (bao gồm kill-switch `AUTH_TRUST_HOST=false` và ghim HTTPS `AUTH_URL ?? NEXTAUTH_URL`).
- [MODIFY] `docs/memory/episodes/supabase-rls.md` — Ghi bài học `/post-fix` ngày `2026-12-31` (`[status: active]`) về sự cố `UntrustedHost` trên Coolify và trang `/auth/error?error=Configuration`.
- [MODIFY] `docs/memory/INDEX.md` — Cập nhật ngắn gọn cột `Key Active Lessons` dòng `Supabase, RLS & Security` (giữ tổng dung lượng `<= 8,192` bytes).
- [MODIFY] `docs/CHANGELOG.md` — Thêm mục phát hành đầu trang cho bản vá `2026-12-31` (giữ tổng dung lượng `< 35,000` bytes).

---

### 6. Caller-First Design Sketch

#### 6.1. Auth Host Trust Resolution (`src/lib/features/auth/auth.ts`)

```ts
export function hasPinnedHttpsAuthUrl(env: NodeJS.ProcessEnv = process.env): boolean {
  // Mirror next-auth's nullish coalescing (`env.AUTH_URL ?? env.NEXTAUTH_URL`) so an explicit
  // empty `AUTH_URL=""` fails closed instead of trusting a fallback `NEXTAUTH_URL` that
  // `reqWithEnvURL` and `createActionURL` will ignore.
  const rawUrl = (env.AUTH_URL ?? env.NEXTAUTH_URL)?.trim();
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function resolveTrustHost(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== "production") {
    return true;
  }
  const explicit = env.AUTH_TRUST_HOST?.trim().toLowerCase();
  if (explicit === "false") {
    return false;
  }
  if (explicit === "true") {
    return true;
  }
  return Boolean(env.VERCEL) || hasPinnedHttpsAuthUrl(env);
}
```

- **Thứ tự ưu tiên bảo mật (Security Precedence)**:
  1. Non-production (`NODE_ENV !== "production"`) ➔ `true`.
  2. Kill-switch tường minh `AUTH_TRUST_HOST` chuẩn hóa `trim().toLowerCase()`:
     - `"false"` ➔ `false` (chặn tuyệt đối kể cả khi có `VERCEL`, `AUTH_URL`, hay `NEXTAUTH_URL`).
     - `"true"` ➔ `true` (cho phép reverse proxy đáng tin cậy như Traefik/Nginx khi cố ý không ghim URL).
  3. Tự động tin cậy an toàn trên production: `Boolean(env.VERCEL) || hasPinnedHttpsAuthUrl(env)`.
  4. Mọi trường hợp khác (production thiếu cả `AUTH_TRUST_HOST=true`, `VERCEL`, và HTTPS URL chuẩn; hoặc `AUTH_URL=""`, `http://`, URL lỗi cú pháp, URL chứa `user:pass@`) ➔ `false` (fail-closed).

#### 6.2. Auth Error Page State & Escape Hatch (`src/app/auth/error/page.tsx`)

```ts
type AuthErrorVariant = "blocked" | "configuration" | "signin" | "denied";

const SIGNIN_ERROR_CODES = new Set([
  "OAuthCallbackError",
  "OAuthAccountNotLinked",
  "Verification",
  "MissingCSRF",
]);

function resolveAuthErrorVariant(error: string | null): AuthErrorVariant {
  if (error === "blocked") return "blocked";
  if (error === "Configuration") return "configuration";
  if (error && SIGNIN_ERROR_CODES.has(error)) return "signin";
  return "denied";
}
```

Bảng ánh xạ 4 biến thể hiển thị (toàn bộ chuỗi đi qua `t("key")`, dùng chặt chẽ token Vikini 3.0 `border-(--danger)/30 bg-(--danger)/10 text-(--danger)`, `text-(--text)`, `text-(--muted)`):

| Variant         | Query `?error=`                                                                      | Icon            | `h1` Title Key          | Alert Description Key  | Alert Hint Key           | Show `authErrorContactAdmin` | Action on `"Back to sign in"` Click                                                                                            |
| --------------- | ------------------------------------------------------------------------------------ | --------------- | ----------------------- | ---------------------- | ------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `blocked`       | `"blocked"`                                                                          | `Lock`          | `authErrorBlockedTitle` | `authErrorBlockedDesc` | _(không hiển thị)_       | `false`                      | `byokStore.reset()` ➔ `await signOut({ callbackUrl: "/auth/signin" })` (catch: `logger.error` + `toast.error` + `router.push`) |
| `configuration` | `"Configuration"`                                                                    | `TriangleAlert` | `authErrorConfigTitle`  | `authErrorConfigDesc`  | `authErrorConfigHint`    | `true`                       | `byokStore.reset()` ➔ `router.push("/auth/signin")` trực tiếp (KHÔNG gọi `signOut()`)                                          |
| `signin`        | `"OAuthCallbackError"`, `"OAuthAccountNotLinked"`, `"Verification"`, `"MissingCSRF"` | `TriangleAlert` | `authErrorSignInTitle`  | `authErrorSignInDesc`  | `authErrorSignInHint`    | `false`                      | `byokStore.reset()` ➔ `await signOut({ callbackUrl: "/auth/signin" })` (catch: `logger.error` + `toast.error` + `router.push`) |
| `denied`        | `null`, `"AccessDenied"`, hoặc mã lạ khác                                            | `TriangleAlert` | `authErrorDeniedTitle`  | `authErrorDeniedDesc`  | `authErrorAllowlistHint` | `true`                       | `byokStore.reset()` ➔ `await signOut({ callbackUrl: "/auth/signin" })` (catch: `logger.error` + `toast.error` + `router.push`) |

- **Kháng lỗi & chống bấm đúp cho nút thoát**:
  - Thêm state `isNavigating` (`useState(false)`), gán `disabled={isNavigating}` và `aria-busy={isNavigating}` cùng biểu tượng `<Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />` khi đang điều hướng, giữ nguyên nhãn văn bản `{t("authErrorBackToSignIn")}` để không đổi accessible name.
  - Chuẩn motion nút bấm theo Vikini 3.0 (`src/app/auth/signin/page.tsx:62`): `transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 hover:bg-(--raised) disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)`.

#### 6.3. Bản dịch song ngữ mới (`src/lib/utils/translations/en.ts` & `vi.ts`)

| Key                      | `en.ts`                                                                                                            | `vi.ts`                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `authErrorConfigTitle`   | `"Sign-in service unavailable"`                                                                                    | `"Lỗi cấu hình đăng nhập"`                                                                                                |
| `authErrorConfigDesc`    | `"The server authentication configuration could not process your sign-in request."`                                | `"Cấu hình xác thực của máy chủ đang gặp sự cố nên không thể xử lý yêu cầu đăng nhập."`                                   |
| `authErrorConfigHint`    | `"This is a server configuration issue, not an account restriction. Try again later or notify the administrator."` | `"Đây là lỗi cấu hình máy chủ, không phải do tài khoản bị hạn chế truy cập. Hãy thử lại sau hoặc báo cho quản trị viên."` |
| `authErrorSignInTitle`   | `"Sign-in failed"`                                                                                                 | `"Không thể đăng nhập"`                                                                                                   |
| `authErrorSignInDesc`    | `"The sign-in process was interrupted or the authentication session expired."`                                     | `"Quá trình đăng nhập bị gián đoạn hoặc phiên xác thực đã hết hạn."`                                                      |
| `authErrorSignInHint`    | `"Return to the sign-in page and try signing in with Google again."`                                               | `"Hãy quay lại trang đăng nhập và thử đăng nhập lại bằng Google."`                                                        |
| `authErrorSignOutFailed` | `"Could not clear the current session. Returning to sign in."`                                                     | `"Không thể kết thúc phiên đăng nhập hiện tại. Đang chuyển về trang đăng nhập."`                                          |

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Sửa logic `resolveTrustHost` & thêm `hasPinnedHttpsAuthUrl`**: Cập nhật `src/lib/features/auth/auth.ts:32-37` theo thiết kế Mục 6.1, bảo đảm `trustHost: resolveTrustHost()` không đổi cấu hình cookie hay callbacks.
- [ ] **Bước 2 — Cập nhật co-located unit tests cho `auth.ts`**: Cập nhật `src/lib/features/auth/auth.test.ts:92,388-396` để import thêm `hasPinnedHttpsAuthUrl`, giữ nguyên 6 assert cũ, và bổ sung đầy đủ test case happy path, boundary, negative probe và production module-init wiring probe theo Mục 8 & Mục 9.
- [ ] **Bước 3 — Thêm 7 khóa dịch song ngữ VI/EN**: Cập nhật `src/lib/utils/translations/en.ts:1774` và `src/lib/utils/translations/vi.ts:1777` thêm đúng 7 key theo bảng Mục 6.3, kiểm tra không có từ cấm (`"Vui lòng..."`) và giữ đối xứng compile-time qua `translations/index.ts`.
- [ ] **Bước 4 — Sửa trang lỗi Auth & escape hatch**: Cập nhật `src/app/auth/error/page.tsx:1-79` thêm `useRouter`, `toast`, `logger`, `Loader2`, helper module-private `resolveAuthErrorVariant()`, cấu hình 4 biến thể, trạng thái `isNavigating`, nhánh `router.push("/auth/signin")` trực tiếp cho `configuration`, và `try/catch` + `logger.error` + `toast.error(t("authErrorSignOutFailed"))` + `router.push("/auth/signin")` cho `signOut`.
- [ ] **Bước 5 — Cập nhật unit tests cho `src/app/auth/error/page.tsx`**: Cập nhật `src/app/auth/error/page.test.tsx:1-68` bổ sung mock `useRouter`, `toastStore`, `logger`, giữ nguyên `TC-05` & `TC-06`, và thêm toàn bộ test cho 4 biến thể + luồng thoát + fallback khi `signOut` reject.
- [ ] **Bước 6 — Cập nhật tài liệu vận hành & bảo mật**: Cập nhật `env.local.example:8-12`, `docs/architecture.md:233-234`, và `docs/security.md:26,146` mô tả chính xác `NEXTAUTH_URL` / `AUTH_URL` HTTPS chuẩn, `AUTH_TRUST_HOST` (`true`/`false`), và lưu ý triển khai OCI + Coolify.
- [ ] **Bước 7 — Thực thi `/post-fix` Memory & Changelog**: Ghi bài học `[status: active]` vào `docs/memory/episodes/supabase-rls.md`, cập nhật dòng `Supabase, RLS & Security` trong `docs/memory/INDEX.md`, và thêm mục phát hành đầu trang `docs/CHANGELOG.md`.
- [ ] **Bước 8 — Chạy Visual QA Playwright trên `/auth/error`**: Tạo kịch bản tạm ngoài git (trong thư mục artifact `scratch/`) chạy qua `node scripts/visual-qa-runner.mjs --script <scratch-script>` kiểm tra `/auth/error?error=Configuration`, `/auth/error?error=OAuthCallbackError`, `/auth/error?error=blocked`, `/auth/error?error=AccessDenied` ở Desktop `1440×900` và Mobile `375×812` × Dark (`hoanghon-dark`) & Light (`hoanghon-light`) với `scrollWidth <= innerWidth` + `axe-core`, sau đó gọi `read_file` soi từng ảnh `.png`.
- [ ] **Bước 9 — Chạy Verification Gate đầy đủ**: Chạy `npm run verify` (PowerShell 5.1: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand; node scripts/verify-security-guards.mjs`) và xác nhận `exit 0`.

---

### 8. Test Contract

#### Đầu vào, Đầu ra & Ranh giới lỗi

1. **`hasPinnedHttpsAuthUrl(env?: NodeJS.ProcessEnv): boolean`** (`src/lib/features/auth/auth.ts`):
   - **Input**: Đối tượng biến môi trường `NodeJS.ProcessEnv` (mặc định `process.env`).
   - **Output**: `true` khi `(env.AUTH_URL ?? env.NEXTAUTH_URL)?.trim()` là URL hợp lệ thỏa `protocol === "https:"`, `hostname` không rỗng, và không chứa `username` hay `password`; `false` cho mọi đầu vào khác.
   - **Boundary / Failure Modes**: `AUTH_URL=""` kết hợp `NEXTAUTH_URL="https://www.vikini.net"` ➔ `false`; `AUTH_URL="   "` ➔ `false`; `http://www.vikini.net` / `http://localhost:3000` ➔ `false`; `ftp://www.vikini.net` / `javascript:alert(1)` ➔ `false`; chuỗi lỗi cú pháp `"not-a-url"` / `"https://"` ➔ `false`; URL nhúng thông tin đăng nhập `"https://user:pass@www.vikini.net"`, `"https://user@www.vikini.net"`, `"https://:pass@www.vikini.net"` ➔ `false`; URL HTTPS có đường dẫn hoặc cổng (`"https://www.vikini.net/api/auth"`, `"https://www.vikini.net:8443"`) ➔ `true`.
2. **`resolveTrustHost(env?: NodeJS.ProcessEnv): boolean`** (`src/lib/features/auth/auth.ts`):
   - **Input**: Đối tượng `NodeJS.ProcessEnv` (mặc định `process.env`).
   - **Output**:
     - `NODE_ENV !== "production"` ➔ `true`.
     - `NODE_ENV === "production"` & `AUTH_TRUST_HOST?.trim().toLowerCase() === "false"` ➔ `false` (kể cả khi đặt `VERCEL="1"`, `AUTH_URL="https://..."`, hoặc `NEXTAUTH_URL="https://..."`).
     - `NODE_ENV === "production"` & `AUTH_TRUST_HOST?.trim().toLowerCase() === "true"` ➔ `true`.
     - `NODE_ENV === "production"` & không đặt `AUTH_TRUST_HOST` (hoặc giá trị không phải `"true"`/`"false"`) ➔ `Boolean(env.VERCEL) || hasPinnedHttpsAuthUrl(env)`.
3. **`AuthErrorPage`** (`src/app/auth/error/page.tsx`):
   - **Input**: Query string `?error=` từ `useSearchParams()`.
   - **Output**: Render đúng 1 thẻ `h1`, vùng `role="alert"` có mô tả và gợi ý tương ứng với 1 trong 4 biến thể (`blocked`, `configuration`, `signin`, `denied`), và nút thoát `"Quay lại đăng nhập"` / `"Back to sign in"`.
   - **Boundary / Failure Modes**:
     - `error="Configuration"` ➔ hiển thị `authErrorConfigTitle` / `authErrorConfigDesc` / `authErrorConfigHint` + `authErrorContactAdmin`; bấm nút thoát luôn xóa khóa BYOK cũ (`useByokStore.getState().reset()`), gọi `router.push("/auth/signin")`, và KHÔNG gọi `signOut()`.
     - `error` thuộc `{"OAuthCallbackError", "OAuthAccountNotLinked", "Verification", "MissingCSRF"}` ➔ hiển thị `authErrorSignInTitle` / `authErrorSignInDesc` / `authErrorSignInHint` (không hiển thị `authErrorAllowlistHint` hay `authErrorContactAdmin`).
     - `error="blocked"` ➔ hiển thị `Lock` + `authErrorBlockedTitle` / `authErrorBlockedDesc` (không hiển thị `authErrorAllowlistHint` hay `authErrorContactAdmin`).
     - `error=null`, `error="AccessDenied"`, hoặc chuỗi bất kỳ khác ➔ hiển thị `authErrorDeniedTitle` / `authErrorDeniedDesc` / `authErrorAllowlistHint` + `authErrorContactAdmin` (bảo toàn 100% `TC-05`).
     - Khi `signOut()` reject ở biến thể khác `configuration` ➔ gọi `logger.error`, gọi `toast.error(t("authErrorSignOutFailed"))`, mở lại nút (`disabled=false`), và gọi `router.push("/auth/signin")`.

#### Invariants (`requires` / `ensures`)

- **INV-01 — Host Trust Fail-Closed Parity (`resolveTrustHost` & `hasPinnedHttpsAuthUrl`)**:
  - `requires`: `env` là bất kỳ bản đồ `NodeJS.ProcessEnv` nào (có thể thiếu key, chứa chuỗi rỗng `""`, khoảng trắng, giá trị hoa/thường hỗn hợp, URL HTTP, URL lỗi cú pháp, hoặc URL chứa userinfo).
  - `ensures`:
    1. Không bao giờ ném ngoại lệ (pure total function trả về `boolean`).
    2. Khi `env.NODE_ENV === "production"` và `env.AUTH_TRUST_HOST?.trim().toLowerCase() === "false"`, kết quả LUÔN bằng `false` bất kể `VERCEL`, `AUTH_URL`, hay `NEXTAUTH_URL`.
    3. Khi `env.NODE_ENV === "production"` và `AUTH_TRUST_HOST` không phải `"true"`/`"false"` và `!env.VERCEL`, kết quả chỉ bằng `true` KHI VÀ CHỈ KHI `env.AUTH_URL ?? env.NEXTAUTH_URL` là chuỗi HTTPS hợp lệ không có `username`/`password` — đồng bộ tuyệt đối với `reqWithEnvURL` (`node_modules/next-auth/lib/env.js:6`) nên `AUTH_URL=""` luôn trả về `false`.
- **INV-02 — Auth Error Escape Hatch & BYOK Purge (`AuthErrorPage`)**:
  - `requires`: Người dùng ở `/auth/error` với mọi giá trị `searchParams.get("error")` (bao gồm `Configuration` khi máy chủ auth đang lỗi `500`, hoặc lỗi mạng khi gọi `signOut()`).
  - `ensures`:
    1. Mọi lần bấm nút quay lại đăng nhập đều gọi `useByokStore.getState().reset()` (xóa sạch trạng thái BYOK và khóa `localStorage` cũ) trước khi điều hướng hoặc gọi `signOut()`.
    2. Với `error === "Configuration"`, nút quay lại KHÔNG BAO GIỜ gọi `signOut()` và luôn gọi `router.push("/auth/signin")`.
    3. Với các biến thể khác, nếu `signOut()` reject, trang KHÔNG nuốt lỗi im lặng (gọi đủ `logger.error` + `toast.error(t("authErrorSignOutFailed"))`) và luôn điều hướng thoát về `/auth/signin`.
- **INV-03 — Bilingual Key Parity & Zero Raw Tokens**:
  - `requires`: Thêm 7 khóa dịch mới và chỉnh sửa JSX `src/app/auth/error/page.tsx`.
  - `ensures`: `translations.vi` và `translations.en` khớp 1:1 qua `_AssertTranslationsParity` (`src/lib/utils/translations/index.ts:22-34`), 0 chuỗi văn bản cứng trong JSX, 0 từ `"Vui lòng"` trong các key tiếng Việt mới, và 0 raw hex/class cấm (`RAW_STYLE`, `vikini-design/*`).

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Co-Located Unit Tests

1. **`src/lib/features/auth/auth.test.ts`**:
   - **Wiring Probe WP-01 (Production Module Init)**: Dùng `vi.stubEnv("NODE_ENV", "production")` + `vi.stubEnv("NEXTAUTH_URL", "https://www.vikini.net")` + `vi.resetModules()` + `await import("./auth")` (theo mẫu có sẵn tại `src/lib/features/auth/auth.test.ts:315-333`), xác nhận `NextAuth(config)` nhận `config.trustHost === true`; lặp lại với `NODE_ENV="production"` không có `NEXTAUTH_URL`/`AUTH_URL`/`AUTH_TRUST_HOST`/`VERCEL` và xác nhận `config.trustHost === false`.
   - **Unit Cases TC-TH-01 (`resolveTrustHost` & `hasPinnedHttpsAuthUrl`)**:
     - Giữ nguyên 6 assert cũ của `D1-F06 / NP-05`.
     - `NODE_ENV="production"` + `NEXTAUTH_URL="https://www.vikini.net"` ➔ `true`.
     - `NODE_ENV="production"` + `AUTH_URL="https://www.vikini.net"` và `"https://www.vikini.net/api/auth"` ➔ `true`.
     - `NODE_ENV="production"` + `AUTH_TRUST_HOST="  TRUE  "` ➔ `true`.
     - `hasPinnedHttpsAuthUrl` với `AUTH_URL="  https://www.vikini.net  "` ➔ `true`.
   - **Negative Probes NP-TH-01..05**:
     - **NP-TH-01 (Explicit Kill-Switch Precedence)**: `NODE_ENV="production"` + `AUTH_TRUST_HOST="false"` (và `"  FALSE  "`) kèm `NEXTAUTH_URL="https://www.vikini.net"`, `AUTH_URL="https://www.vikini.net"`, `VERCEL="1"` ➔ `false`.
     - **NP-TH-02 (Nullish-Coalescing Empty `AUTH_URL=""` Parity)**: `NODE_ENV="production"` + `AUTH_URL=""` (và `"   "`) + `NEXTAUTH_URL="https://www.vikini.net"` ➔ `false`.
     - **NP-TH-03 (Insecure Protocol Rejection)**: `NODE_ENV="production"` + `NEXTAUTH_URL="http://www.vikini.net"` / `"http://localhost:3000"` / `"ftp://www.vikini.net"` / `"javascript:alert(1)"` ➔ `false`.
     - **NP-TH-04 (Malformed & Userinfo Rejection)**: `NODE_ENV="production"` + `NEXTAUTH_URL="not-a-url"` / `"https://"` / `"https://user:pass@www.vikini.net"` / `"https://user@www.vikini.net"` / `"https://:pass@www.vikini.net"` ➔ `false`.
     - **NP-TH-05 (Unrecognized `AUTH_TRUST_HOST` Value)**: `NODE_ENV="production"` + `AUTH_TRUST_HOST="yes"` (hoặc `"1"`) không kèm `VERCEL` hay HTTPS URL ➔ `false`.

2. **`src/app/auth/error/page.test.tsx`**:
   - **Wiring Probe WP-02 (`Configuration` Bypass)**: Đặt `mockError = "Configuration"`, lưu `vikini-gemini-key` vào `localStorage`, render `<AuthErrorPage />`, xác nhận tiêu đề `authErrorConfigTitle`, alert chứa `authErrorConfigDesc` + `authErrorConfigHint`, hiện `authErrorContactAdmin`, không hiện `authErrorDeniedTitle`/`authErrorAllowlistHint`. Bấm nút `authErrorBackToSignIn` ➔ xác nhận `localStorage.getItem("vikini-gemini-key") === null`, `mockPush` được gọi với `"/auth/signin"`, và `mockSignOut` KHÔNG được gọi (`toHaveBeenCalledTimes(0)`).
   - **Unit Cases TC-AE-01 (`signin` & `denied` variants)**:
     - Lần lượt kiểm tra cả 4 mã `OAuthCallbackError`, `OAuthAccountNotLinked`, `Verification`, `MissingCSRF` ➔ hiển thị `authErrorSignInTitle`, `authErrorSignInDesc`, `authErrorSignInHint`; không hiển thị `authErrorAllowlistHint` hay `authErrorContactAdmin`.
     - Kiểm tra `mockError = "AccessDenied"` và `mockError = "UnknownCode"` ➔ hiển thị `denied` (bảo toàn `TC-05`).
   - **Negative Probe NP-AE-01 (`signOut` Rejection Fallback)**: Đặt `mockError = "OAuthCallbackError"`, giả lập `mockSignOut.mockRejectedValueOnce(new Error("CSRF 500"))`, bấm `authErrorBackToSignIn` ➔ xác nhận `useByokStore` đã purge `localStorage`, `logger.error` được gọi, `toast.error` được gọi với `"authErrorSignOutFailed"`, `mockPush` được gọi với `"/auth/signin"`, và nút được mở khóa trở lại (`not.toBeDisabled()`).
   - **Negative Probe NP-AE-02 (Double-Click Guard)**: Giả lập `mockSignOut` pending promise, bấm nút 2 lần liên tiếp ➔ xác nhận `mockSignOut` chỉ gọi đúng 1 lần và nút mang `disabled` + `aria-busy="true"`.
   - Bảo toàn 100% `TC-05` (denied & blocked) và `TC-06` (theme tokens, zero `RAW_STYLE`, zero `<style>`).

#### Visual QA Gate (Playwright)

- Viết kịch bản tạm ngoài git tại thư mục artifact `scratch/qa-auth-error.mjs` (được `scripts/visual-qa-runner.mjs:142` cho phép) chạy lệnh:
  `node scripts/visual-qa-runner.mjs --script <artifact-scratch>/qa-auth-error.mjs --ready-path /auth/error`
- Ma trận kiểm thử:
  - Tuyến: `/auth/error?error=Configuration`, `/auth/error?error=OAuthCallbackError`, `/auth/error?error=blocked`, `/auth/error?error=AccessDenied`.
  - Viewport: Desktop `1440×900` và Mobile `375×812` (`document.documentElement.scrollWidth <= window.innerWidth`).
  - Theme: Dark (`hoanghon-dark`) và Light (`hoanghon-light`) + kiểm tra cả ngôn ngữ VI và EN.
  - Tự động tiêm `axe-core` (`node_modules/axe-core/axe.min.js`) xác nhận `0` vi phạm các luật chặn (`button-name`, `color-contrast`, `heading-order`, `region`, `aria-valid-attr-value`).
  - Lưu ảnh `.png` ngoài git (thư mục artifact `scratch/`) và gọi `read_file` kiểm tra trực quan từng ảnh PNG về căn lề, khoảng cách, cắt chữ, raw translation key và độ tương phản.

#### Lệnh Verification Gate (PowerShell 5.1)

```powershell
npx vitest run src/lib/features/auth/auth.test.ts src/app/auth/error/page.test.tsx src/lib/utils/envValidation.test.ts --reporter=dot
npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand; node scripts/verify-security-guards.mjs
```

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| #   | Rủi ro & Adversarial Timeline                                                                                                                                                                                                                                                                                                            | Mức độ     | Biện pháp kiểm soát kỹ thuật                                                                                                                                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **T1 — Host Header Poisoning qua `AUTH_URL=""` trên Coolify**: Quản trị viên thêm biến rỗng `AUTH_URL=""` bên cạnh `NEXTAUTH_URL="https://www.vikini.net"`. Nếu `hasPinnedHttpsAuthUrl()` dùng `\|\|`, nó trả `true` nhưng `next-auth` (`reqWithEnvURL` dùng `??`) bỏ qua `NEXTAUTH_URL` và quay lại tin cậy `X-Forwarded-Host` giả mạo. | Cao        | Bắt buộc dùng `env.AUTH_URL ?? env.NEXTAUTH_URL` trong `hasPinnedHttpsAuthUrl()` để khớp 100% `node_modules/next-auth/lib/env.js:6` và `node_modules/@auth/core/lib/utils/env.js:68`; khóa bằng `NP-TH-02`.                                                                                                               |
| 2   | **T2 — Kill-switch `AUTH_TRUST_HOST="false"` bị bỏ qua trên môi trường có `NEXTAUTH_URL` / `VERCEL`**: Quản trị viên muốn tắt tạm `trustHost` khi nghi ngờ cấu hình reverse proxy nhưng điều kiện `VERCEL` hoặc `hasPinnedHttpsAuthUrl` ghi đè thành `true`.                                                                             | Cao        | Kiểm tra `explicit === "false"` ngay sau kiểm tra `NODE_ENV !== "production"` và trả về `false` trước khi đánh giá `VERCEL` hay URL; khóa bằng `NP-TH-01`.                                                                                                                                                                |
| 3   | **T3 — Vòng lặp lỗi 500 trên `/auth/error?error=Configuration`**: Khi máy chủ auth lỗi cấu hình (thiếu `NEXTAUTH_SECRET`, `UntrustedHost`, v.v.), bấm `"Quay lại đăng nhập"` tiếp tục gọi `signOut()` ➔ lỗi `500` tại `/api/auth/csrf` & `/api/auth/signout`, giữ kẹt người dùng hoặc gây unhandled promise rejection.                   | Trung bình | Tách riêng biến thể `configuration` để gọi `useByokStore.getState().reset()` + `router.push("/auth/signin")` trực tiếp (0 lời gọi `signOut`); bọc `await signOut(...)` ở các biến thể khác trong `try/catch` có `logger.error`, `toast.error`, và fallback `router.push("/auth/signin")`; khóa bằng `WP-02` & `NP-AE-01`. |
| 4   | **T4 — Next.js 16 build lỗi do export hàm phụ từ `page.tsx`**: Xuất khẩu `resolveAuthErrorVariant` trực tiếp từ `src/app/auth/error/page.tsx` làm `next build` báo lỗi invalid Page export.                                                                                                                                              | Trung bình | Giữ `resolveAuthErrorVariant` ở phạm vi module-private trong `src/app/auth/error/page.tsx` và kiểm thử toàn bộ nhánh qua `<AuthErrorPage />` trong `page.test.tsx`.                                                                                                                                                       |
| 5   | **T5 — Lệch key song ngữ hoặc hồi quy `page.test.tsx` do thiếu mock `useRouter`**: Thêm `useRouter()` vào `AuthErrorContent` mà quên cập nhật `vi.mock("next/navigation")` trong `page.test.tsx`, hoặc thiếu key 1 bên `vi.ts`/`en.ts`.                                                                                                  | Thấp       | Cập nhật đồng bộ `en.ts`/`vi.ts` (được `_AssertTranslationsParity` kiểm compile-time) và mở rộng mock `next/navigation` trong `page.test.tsx` ngay cùng bước sửa UI.                                                                                                                                                      |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Date**: 2026-12-31
- **Mode**: Primary Review (`CRITIC_REQUIRED yes`)
- **Revision Audited**: `Revision 1` (`0 [NEW]`, `12 [MODIFY]`, `0 [DELETE]`)
- **Verdict Summary**: `0 [BLOCKER]`, `0 [MAJOR]`, `3 [MINOR]` (`4` `RISK_DISMISSED`) — `### Audit Run 2 (Independent Critic Pass)

- **Reviewer**: Independent Critic (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Date**: 2026-12-31
- **Mode**: Independent Critic Pass (fresh zero-history audit; `CRITIC_REQUIRED yes`)
- **Revision Audited**: `Revision 1` (`0 [NEW]`, `12 [MODIFY]`, `0 [DELETE]`)
- **Verdict Summary**: `0 [BLOCKER]`, `0 [MAJOR]`, `2 [MINOR]` (`5` `RISK_DISMISSED`) — `[PLAN_APPROVED]`

CRITIC_VERDICT: AGREE

#### Automated Checks Run (`[CMD]`) & Prior Findings Check

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-untrusted-host-and-auth-error-ux.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `INVARIANTS requires/ensures documented in Test Contract`, `CRITIC_REQUIRED yes (src/lib/features/auth/auth.test.ts, src/lib/features/auth/auth.ts)`.
- `git grep -n "auth/error\|resolveTrustHost\|features/auth/auth\|authError" src/ tests/ scripts/` ➔ independently verified all production callers, test mocks, and existing translation keys (`0` unlisted production callers; `0` key collisions).
- `git show --stat 30063706` ➔ verified commit `30063706` introduced `resolveTrustHost()` (`D1-F06`) in `src/lib/features/auth/auth.ts`.
- `npx vitest run src/lib/features/auth/auth.test.ts src/app/auth/error/page.test.tsx --reporter=dot` ➔ `2 passed (2)`, `17 passed (17)` baseline green.
- `node scripts/verify-docs.mjs --strict-shorthand` ➔ `ALL DOCUMENTATION VERIFICATION CHECKS PASSED`; `(Get-Item docs/CHANGELOG.md).Length` = `25,872` bytes (`< 35,000`), `(Get-Item docs/memory/INDEX.md).Length` = `4,937` bytes (`<= 8,192`).
- **Prior Findings Check (`Audit Run 1`)**: `0 [BLOCKER]`, `0 [MAJOR]` reported in `Audit Run 1`; all `3 [MINOR]` non-blocking implementation-hygiene notes (`CapturedNextAuthConfig.trustHost` + `WP-01` env isolation, button `gap-2` + `void handleBackToSignIn()`, optional `!parsed.search && !parsed.hash`) independently verified accurate and non-blocking on `Revision 1` (`N/A` for re-edit gate).

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Lý do                                                                                                                                                                                                                                                                                                        |
| :-: | :--------------- | :-------: | :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` |   `N/A`   | `node_modules/@auth/core/lib/utils/providers.js:8-18`     | `[SRC]` Independently traced end-to-end URL propagation across `reqWithEnvURL` (`node_modules/next-auth/lib/env.js:5-12`), `createActionURL` (`node_modules/@auth/core/lib/utils/env.js:66-96`), `toInternalRequest` (`node_modules/@auth/core/lib/utils/web.js:24`), `parseProviders` (`node_modules/@auth/core/lib/utils/providers.js:8-18`), and `createCallbackUrl` (`node_modules/@auth/core/lib/utils/callback-url.js:5-20`). Every OAuth `callbackUrl`, `signinUrl`, and redirect origin derives exclusively from `internalRequest.url.origin` pinned via `AUTH_URL ?? NEXTAUTH_URL`, never from `req.headers.host` or `x-forwarded-host`.                                                     | Proves Host Header Poisoning is fully neutralized whenever `hasPinnedHttpsAuthUrl(env)` returns `true`, and `AUTH_URL=""` + valid `NEXTAUTH_URL` fails closed via strict `??` parity.                                                                                                                        |
|  2  | `RISK_DISMISSED` |   `N/A`   | `node_modules/@auth/core/lib/utils/env.js:40-44`          | `[SRC]` `coreSetEnvDefaults` uses `config.trustHost ?? !!(envObject.AUTH_URL ?? envObject.AUTH_TRUST_HOST ?? ...)`, which would evaluate `"false"` as truthy if `config.trustHost` were omitted; `src/lib/features/auth/auth.ts:37` passes the concrete boolean from `resolveTrustHost()`, so `explicit === "false"` strictly overrides `VERCEL`, `AUTH_URL`, and `NEXTAUTH_URL`. `[SRC]` `.github/workflows/ci.yml:162-173` sets `AUTH_TRUST_HOST: "true"` for HTTP `127.0.0.1:3100`, matching `explicit === "true"`. `[ADV]` Unicode whitespace (e.g. `\u00A0`) stripped by `.trim()` still fails closed in `reqWithEnvURL`'s `new URL()` (throws `TypeError` -> `500`, never trusts spoofed host). | Confirms kill-switch fail-closed precedence (`INV-01`), zero CI E2E build regression, and preserved `__Host-`/`__Secure-` cookie hardening (`src/lib/features/auth/auth.ts:57-85`).                                                                                                                          |
|  3  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/layout/components/MainLayout.tsx:10-16` | `[SRC]` Verified `src/app/layout.tsx:58-61` mounts `<MainLayout>` with persistent `<ToastContainer />` above `/auth/error` and `/auth/signin`, while `node_modules/next-auth/react.js:187-205` confirms `signOut()` issues `GET /api/auth/csrf` + `POST /api/auth/signout` (both returning `500` on `UntrustedHost` per `node_modules/@auth/core/index.js:76-105`). `[SRC]` `src/lib/store/byokStore.ts:165-170` synchronously runs `purgeLegacyLocalByokKeys()`, bumps `mutationVersion`, and resets store state. `[SRC]` `resolveAuthErrorVariant` stays module-private (zero invalid Next.js 16 `page.tsx` exports).                                                                               | Confirms 4-variant routing (`blocked`, `configuration`, `signin`, `denied`), direct `router.push("/auth/signin")` bypass on `Configuration`, reliable BYOK purge, double-click prevention, and non-silent `signOut()` rejection recovery (`INV-02`).                                                         |
|  4  | `RISK_DISMISSED` |   `N/A`   | `src/lib/utils/translations/en.ts:1767-1774`              | `[SRC]` Checked all 7 new keys (`§6.3`) against `en.ts:1767-1774`, `vi.ts:1769-1777`, `_AssertTranslationsParity` (`src/lib/utils/translations/index.ts:22-34`), `tsconfig.strict-core.json:7`, and `.agents/rules/02-bilingual-writing.md`: `0` collisions, exact 1:1 parity, formal Vietnamese (`"Hãy..."`, zero `"Vui lòng..."`), canonical glossary terms (`Đăng nhập`, `Thử lại`), and `[What failed] + [Next step]` phrasing for `authErrorSignOutFailed`.                                                                                                                                                                                                                                      | Satisfies compile-time translation parity (`noUncheckedIndexedAccess` safe), bilingual copy standards, and zero hardcoded UI copy (`INV-03`).                                                                                                                                                                |
|  5  | `RISK_DISMISSED` |   `N/A`   | `.agents/scripts/guard-paths.js:230-237`                  | `[SRC]` Audited all 12 declared `[MODIFY]` paths (`§5`) against `extractDeclaredFilesByTag` (`.agents/scripts/plan-scope.js:250-310`), `ENV_SEGMENT_PATTERN` (`.agents/scripts/guard-paths.js:230`, confirming `env.local.example` is not blocked as `.env*`), `docs/plans/INDEX.md:3` (auto-generated via `sync-plans-index.mjs`), `scripts/verify-security-guards.mjs` (`SG-01..SG-11`), and `tests/architecture/fitness.test.ts` (`AF-01..AF-07`).                                                                                                                                                                                                                                                 | Confirms complete execution scope (`auth.ts`, `auth.test.ts`, `page.tsx`, `page.test.tsx`, `en.ts`, `vi.ts`, `env.local.example`, `architecture.md`, `security.md`, `supabase-rls.md`, `INDEX.md`, `CHANGELOG.md`) with zero governance-cap or layer-boundary conflicts.                                     |
|  6  | `DEFECT`         | `[MINOR]` | `src/app/auth/error/page.test.tsx:29-33`                  | `[SRC]` `beforeEach` in `src/app/auth/error/page.test.tsx:30-33` currently only clears `mockSignOut` and `mockError`; adding `NP-AE-02` (pending `signOut` promise) and `WP-02` (`localStorage` + `useRouter` + `toast` + `logger`) requires resetting all new mocks and clearing `localStorage` / `useByokStore` between tests to prevent cross-test leakage.                                                                                                                                                                                                                                                                                                                                        | Non-blocking test hygiene note: reset `mockPush`, `mockToastError`, `mockLoggerError`, `window.localStorage.clear()`, and `useByokStore.getState().reset()` inside `beforeEach`; also apply Audit Run 1's `[MINOR]` button `gap-2` and `onClick={() => void handleBackToSignIn()}` (`eslint.config.mjs:69`). |
|  7  | `DEFECT`         | `[MINOR]` | `src/lib/features/auth/auth.test.ts:3-35`                 | `[SRC]` Confirmed `CapturedNextAuthConfig` (`auth.test.ts:3-35`) lacks `trustHost?: boolean` needed by `WP-01`, and clearing `AUTH_URL`/`AUTH_TRUST_HOST`/`VERCEL` via `vi.stubEnv(..., undefined)` (never `""`) in `WP-01` is necessary to avoid `??` shadowing from developer shell envs.                                                                                                                                                                                                                                                                                                                                                                                                           | Non-blocking test hygiene note (confirms Audit Run 1 #5): add `trustHost?: boolean` to `CapturedNextAuthConfig` and isolate `WP-01` with `vi.stubEnv(..., undefined)` + `vi.unstubAllEnvs()` in `finally`.                                                                                                   |

#### Mental Simulation & Adversarial Summary (`S1`–`S6`)

- **S1 (Build / Types / Lint / Next.js 16)**: `PASS`. `auth.ts` uses pure WHATWG `URL` (`0` new imports), `page.tsx` keeps `resolveAuthErrorVariant` module-private (Next.js 16 Page export valid), `en.ts`/`vi.ts` satisfy `_AssertTranslationsParity` + `tsconfig.strict-core.json`, and Tailwind v4 classes comply with `vikini-design/*` and `TC-ANIM-03` (`src/lib/config/theme-config.test.ts:471`).
- **S2 (Lifecycle / Concurrency / Hydration / Toast)**: `PASS`. `mounted` hydration guard (`src/app/auth/error/page.tsx:14,19-23`) preserved; `isNavigating` + `disabled` + `aria-busy` prevents duplicate `signOut()` calls; `Configuration` exits via `router.push("/auth/signin")` without calling `/api/auth/{csrf,signout}`; `signOut()` rejection logs via `logger.error`, displays persistent `toast.error(t("authErrorSignOutFailed"))` via `MainLayout`, re-enables the button, and navigates to `/auth/signin`.
- **S3 (DB / Migrations / RLS)**: `N/A` (`0` Supabase migrations, schema changes, or RLS modifications).
- **S4 (State / Test Mocks / Test Integrity)**: `PASS`. Zero test weakening (`6/6` existing `resolveTrustHost` assertions + `TC-05`/`TC-06` retained; `WP-01`, `TC-TH-01`, `NP-TH-01..05`, `WP-02`, `TC-AE-01`, `NP-AE-01..02` added); synchronous `fireEvent.click` in `TC-05` remains green with zero post-await `setState` on happy path; Stryker (`stryker.config.mjs:29`) branch/operator mutants in `auth.ts` are covered.
- **S5 (Security / Layer Boundaries / Auth)**: `PASS`. Zero `AF-01..AF-07` or `SG-01..SG-11` violations; `resolveTrustHost` fail-closed precedence (`NODE_ENV !== "production"` -> `AUTH_TRUST_HOST="false"` -> `"true"` -> `VERCEL || hasPinnedHttpsAuthUrl`) matches `reqWithEnvURL` and `createActionURL` (`??` parity); `__Host-`/`__Secure-` cookies and `envValidation.ts` startup checks stay intact; raw `?error=` is never rendered into DOM.
- **S6 (Caps / Governance / Docs / Visual QA)**: `PASS`. All 12 `[MODIFY]` files verified; zero `.agents/**` or `**/AGENTS.md` edits; `docs/CHANGELOG.md` (`25,872 < 35,000` bytes) and `docs/memory/INDEX.md` (`4,937 <= 8,192` bytes) remain well within caps; Playwright Visual QA via `scripts/visual-qa-runner.mjs` (Desktop `1440×900` & Mobile `375×812` × Dark/Light × `axe-core` + `read_file` PNG inspection) and `/post-fix` updates are scheduled.

[PLAN_APPROVED]`

#### Automated Checks Run (`[CMD]`)

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-untrusted-host-and-auth-error-ux.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `INVARIANTS requires/ensures documented in Test Contract`, `CRITIC_REQUIRED yes (src/lib/features/auth/auth.test.ts, src/lib/features/auth/auth.ts)`.
- `git show --stat 30063706` ➔ confirmed `30063706` (`2026-12-30`) introduced `resolveTrustHost()` (`D1-F06`) in `src/lib/features/auth/auth.ts`.
- `git grep -n "resolveTrustHost\|features/auth/auth" src/ tests/ scripts/` ➔ confirmed every static/dynamic/mock caller matches the Blast-Radius table (`0` unlisted production callers).
- `git grep -n "authErrorConfigTitle\|authErrorConfigDesc\|authErrorConfigHint\|authErrorSignInTitle\|authErrorSignInDesc\|authErrorSignInHint\|authErrorSignOutFailed" src/` ➔ exit `1` (`0` collisions for all 7 new translation keys).
- `npx vitest run src/lib/features/auth/auth.test.ts src/app/auth/error/page.test.tsx --reporter=dot` ➔ `2 passed (2)`, `17 passed (17)` baseline green.
- `node scripts/verify-docs.mjs --strict-shorthand` ➔ `ALL DOCUMENTATION VERIFICATION CHECKS PASSED` (`CHANGELOG.md` = `25,872` bytes `< 35,000`; `docs/memory/INDEX.md` = `4,937` bytes `<= 8,192`).
- Prior Audit Findings Check ➔ `N/A` (initial Audit Run 1 on `Revision 1`).

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                    | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Lý do                                                                                                                                                                                                                                                                                                                     |
| :-: | :--------------- | :-------: | :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `RISK_DISMISSED` |   `N/A`   | `node_modules/next-auth/lib/env.js:5-12`     | `[SRC]` Verified `reqWithEnvURL` (`node_modules/next-auth/lib/env.js:6-11`), `createActionURL` (`node_modules/@auth/core/lib/utils/env.js:68-96`), `toInternalRequest` (`node_modules/@auth/core/lib/utils/web.js:24`), and `init` (`node_modules/@auth/core/lib/init.js:34-90`): when `AUTH_URL ?? NEXTAUTH_URL` is a valid HTTPS URL, both HTTP handlers and server actions overwrite `req.nextUrl.origin` / action URL and never read spoofed `Host` / `X-Forwarded-Host`. `[ADV]` Empty `AUTH_URL=""` + valid `NEXTAUTH_URL` returns `false` via `??` parity (`INV-01`), and `AUTH_TRUST_HOST="false"` beats `VERCEL`/`AUTH_URL`/`NEXTAUTH_URL` while preventing `@auth/core` `setEnvDefaults` (`node_modules/@auth/core/lib/utils/env.js:40-44`) from treating `"false"` as truthy. `[SRC]` `.github/workflows/ci.yml:173-181` sets `AUTH_TRUST_HOST="true"` for `http://127.0.0.1:3100` E2E builds, which passes via `explicit === "true"`. | Host Header Poisoning (`D1-F06`), `AUTH_URL=""` shadowing, kill-switch override, and CI HTTP E2E compatibility are all provably safe without regressing `__Host-`/`__Secure-` cookies (`src/lib/features/auth/auth.ts:57-85`).                                                                                            |
|  2  | `RISK_DISMISSED` |   `N/A`   | `src/app/auth/error/page.tsx:16-69`          | `[SRC]` Verified `@auth/core` redirects HTML `GET` config errors (`UntrustedHost`, missing secret) to `${pages.error}?error=Configuration` (`node_modules/@auth/core/index.js:76-105`), while `signOut()` calls `getCsrfToken()` + `POST /api/auth/signout` + `res.json()` (`node_modules/next-auth/react.js:187-205`). `[SRC]` `src/app/layout.tsx:58-61` and `src/app/features/layout/components/MainLayout.tsx:14` mount `<ToastContainer />` above both `/auth/error` and `/auth/signin`, preserving `toast.error(t("authErrorSignOutFailed"))` across `router.push("/auth/signin")`. `[SRC]` `resolveAuthErrorVariant` is module-private (zero invalid Next.js 16 Page exports) and never interpolates raw query text into DOM.                                                                                                                                                                                                              | Eliminates misleading `"Truy cập bị từ chối"` copy and wasted/failing `signOut()` calls on `Configuration`, guarantees synchronous `useByokStore.getState().reset()` (`src/lib/store/byokStore.ts:165-170`), and prevents silent catches or double-click races (`INV-02`).                                                |
|  3  | `RISK_DISMISSED` |   `N/A`   | `src/lib/features/auth/auth.test.ts:388-396` | `[SRC]` Plan preserves all 6 existing `resolveTrustHost` assertions (`auth.test.ts:390-395`) plus `TC-05` & `TC-06` (`src/app/auth/error/page.test.tsx:35-68`), and adds `WP-01`, `TC-TH-01`, `NP-TH-01..05`, `WP-02`, `TC-AE-01`, and `NP-AE-01..02`. `[SRC]` Mental Stryker mutation audit against `stryker.config.mjs:29` (`src/lib/features/auth/auth.ts`) confirms every non-equivalent operator/branch mutant (`?? -> \|\|`, `=== "https:"`, `!username`, `!password`, `trim().toLowerCase()`, `explicit === "false"` precedence, `VERCEL \|\| hasPinnedHttpsAuthUrl`) is killed by the planned tests.                                                                                                                                                                                                                                                                                                                                      | Zero Test Integrity weakening (`newExpects > oldExpects`) and strong mutation-testing coverage on a Stryker-targeted Tier 2 auth module.                                                                                                                                                                                  |
|  4  | `RISK_DISMISSED` |   `N/A`   | `src/lib/utils/translations/index.ts:22-34`  | `[SRC]` All 7 new camelCase keys in `§6.3` are unique (`0` collisions via `git grep`), matched 1:1 across `en.ts`/`vi.ts` (enforced compile-time by `_AssertTranslationsParity`), follow `.agents/rules/02-bilingual-writing.md` (`"Hãy..."`, zero `"Vui lòng..."`, canonical `Đăng nhập`/`Thử lại`, `[What failed] + [Next step]` for `authErrorSignOutFailed`), and Visual QA Gate uses `scripts/visual-qa-runner.mjs:140-143` across Desktop/Mobile × Dark/Light × `axe-core` + `read_file` PNG review.                                                                                                                                                                                                                                                                                                                                                                                                                                        | Full compliance with bilingual UI quality rules, Vikini 3.0 tokens (`vikini-design/*`, `TC-ANIM-03`), and mandatory Playwright Visual QA Gate.                                                                                                                                                                            |
|  5  | `DEFECT`         | `[MINOR]` | `src/lib/features/auth/auth.test.ts:3-35`    | `[SRC]` `CapturedNextAuthConfig` (`auth.test.ts:3-35`) currently omits `trustHost?: boolean`, and in `WP-01` (`§9`), stubbing `AUTH_URL` to `""` during the positive `NEXTAUTH_URL`-pinned subcase would fail closed via `??` parity if a local shell exports `AUTH_URL` or `AUTH_TRUST_HOST`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Implementation hygiene note (non-blocking): add `trustHost?: boolean` to `CapturedNextAuthConfig` and clear `AUTH_URL`/`AUTH_TRUST_HOST`/`VERCEL` with `vi.stubEnv(..., undefined)` (or `delete` + restore in `finally`) rather than `""` in `WP-01` Case A so the test stays isolated regardless of host shell env vars. |
|  6  | `DEFECT`         | `[MINOR]` | `src/app/auth/error/page.tsx:62-68`          | `[SRC]` `page.tsx:65` currently uses `flex h-12 w-full items-center justify-center rounded-full ...` without `gap-2` (`src/app/auth/signin/page.tsx:62` uses `gap-3`), and the `§6.2` table renders `authErrorContactAdmin` (`"Nếu cho rằng đây là nhầm lẫn, hãy liên hệ quản trị viên."`) directly below `authErrorConfigHint` (`"Đây là lỗi cấu hình máy chủ... báo cho quản trị viên."`) on `variant === "configuration"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Non-blocking UI polish: add `gap-2` on the `<button>` so `<Loader2 />` has horizontal breathing room beside `{t("authErrorBackToSignIn")}` during `isNavigating`, and ensure `onClick={() => void handleBackToSignIn()}` satisfies `@typescript-eslint/no-floating-promises` (`eslint.config.mjs:69`).                    |
|  7  | `DEFECT`         | `[MINOR]` | `src/lib/features/auth/auth.ts:32-37`        | `[SRC]` `createActionURL` (`node_modules/@auth/core/lib/utils/env.js:89-95`) concatenates `/${sanitizedBasePath}/${action}` onto `url.toString()`, so a misconfigured `AUTH_URL` containing `?query` or `#hash` breaks action URLs even though `reqWithEnvURL` (`node_modules/next-auth/lib/env.js:9`) still pins `.origin` safely (no Host Header Poisoning).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Optional defensive polish (non-blocking): `hasPinnedHttpsAuthUrl` may also check `!parsed.search && !parsed.hash` if desired, though omitted query/hash checks pose zero Host Header Poisoning risk.                                                                                                                      |

#### Mental Simulation & Adversarial Summary (`S1`–`S6`)

- **S1 (Build / Types / Lint / Next.js 16)**: `PASS`. Pure WHATWG `URL` in `auth.ts` (Node `24.x`), zero `any`, zero invalid Page exports in `src/app/auth/error/page.tsx` (`resolveAuthErrorVariant` module-private), `_AssertTranslationsParity` compile-time 1:1 parity, `vikini-design/*` + `TC-ANIM-03` (`transition-[background-color,scale]`) clean; keep `onClick={() => void handleBackToSignIn()}` for `@typescript-eslint/no-floating-promises`.
- **S2 (Lifecycle / Concurrency / Hydration / Toast)**: `PASS`. Preserves `mounted` hydration guard (`src/app/auth/error/page.tsx:14,19-23`); `isNavigating` disables button + sets `aria-busy` to block double-clicks; `configuration` exits directly via `router.push("/auth/signin")` with `0` `signOut()` calls; `signOut()` rejections log via `logger.error`, surface `toast.error(t("authErrorSignOutFailed"))` on `<MainLayout>`'s persistent `<ToastContainer />`, reset `isNavigating`, and fallback to `router.push("/auth/signin")`.
- **S3 (DB / Migrations / RLS)**: `N/A` (`0` Supabase migrations, schema, or RLS changes; verified in Out of Scope & `§5`).
- **S4 (State / Test Mocks / Test Integrity)**: `PASS` (with minor note #5 on `CapturedNextAuthConfig.trustHost` & `vi.stubEnv(..., undefined)` isolation in `WP-01`). `TC-05` synchronous `fireEvent.click` assertions remain compatible with `async handleBackToSignIn` (zero post-await `setState` on happy path, zero `act(...)` warnings); `TC-06` and all 6 existing `resolveTrustHost` assertions stay intact (`newExpects > oldExpects`).
- **S5 (Security / Layer Boundaries / Auth)**: `PASS`. Zero `AF-01..AF-07` violations (`0` `*.server` client imports, `0` new cross-feature edges/cycles); `resolveTrustHost` enforces non-prod -> `AUTH_TRUST_HOST="false"` kill-switch -> `"true"` -> `VERCEL || hasPinnedHttpsAuthUrl` with exact `AUTH_URL ?? NEXTAUTH_URL` parity; `__Host-`/`__Secure-` cookies and `src/lib/utils/envValidation.ts` startup validation remain intact; `/auth/error` never reflects raw `?error=` into DOM.
- **S6 (Caps / Governance / Docs / Visual QA)**: `PASS`. Zero `.agents/**` or `**/AGENTS.md` edits; `docs/CHANGELOG.md` (`25,872 < 35,000` bytes) and `docs/memory/INDEX.md` (`4,937 <= 8,192` bytes) have ample headroom; `auth.ts` (~348 lines) and `page.tsx` (~140 lines) are well under the 800-line advisory cap; Visual QA Playwright (`scripts/visual-qa-runner.mjs` + `axe-core` + `read_file` PNG inspection) and `/post-fix` updates are fully planned.

### Audit Run 2 (Independent Critic Pass)

- **Reviewer**: Independent Critic (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Date**: 2026-12-31
- **Mode**: Independent Critic Pass (fresh zero-history audit; `CRITIC_REQUIRED yes`)
- **Revision Audited**: `Revision 1` (`0 [NEW]`, `12 [MODIFY]`, `0 [DELETE]`)
- **Verdict Summary**: `0 [BLOCKER]`, `0 [MAJOR]`, `2 [MINOR]` (`5` `RISK_DISMISSED`) — `[PLAN_APPROVED]`

CRITIC_VERDICT: AGREE

#### Automated Checks Run (`[CMD]`) & Prior Findings Check

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-untrusted-host-and-auth-error-ux.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `INVARIANTS requires/ensures documented in Test Contract`, `CRITIC_REQUIRED yes (src/lib/features/auth/auth.test.ts, src/lib/features/auth/auth.ts)`.
- `git grep -n "auth/error\|resolveTrustHost\|features/auth/auth\|authError" src/ tests/ scripts/` ➔ independently verified all production callers, test mocks, and existing translation keys (`0` unlisted production callers; `0` key collisions).
- `git show --stat 30063706` ➔ verified commit `30063706` introduced `resolveTrustHost()` (`D1-F06`) in `src/lib/features/auth/auth.ts`.
- `npx vitest run src/lib/features/auth/auth.test.ts src/app/auth/error/page.test.tsx --reporter=dot` ➔ `2 passed (2)`, `17 passed (17)` baseline green.
- `node scripts/verify-docs.mjs --strict-shorthand` ➔ `ALL DOCUMENTATION VERIFICATION CHECKS PASSED`; `(Get-Item docs/CHANGELOG.md).Length` = `25,872` bytes (`< 35,000`), `(Get-Item docs/memory/INDEX.md).Length` = `4,937` bytes (`<= 8,192`).
- **Prior Findings Check (`Audit Run 1`)**: `0 [BLOCKER]`, `0 [MAJOR]` reported in `Audit Run 1`; all `3 [MINOR]` non-blocking implementation-hygiene notes (`CapturedNextAuthConfig.trustHost` + `WP-01` env isolation, button `gap-2` + `void handleBackToSignIn()`, optional `!parsed.search && !parsed.hash`) independently verified accurate and non-blocking on `Revision 1` (`N/A` for re-edit gate).

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Lý do                                                                                                                                                                                                                                                                                                        |
| :-: | :--------------- | :-------: | :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` |   `N/A`   | `node_modules/@auth/core/lib/utils/providers.js:8-18`     | `[SRC]` Independently traced end-to-end URL propagation across `reqWithEnvURL` (`node_modules/next-auth/lib/env.js:5-12`), `createActionURL` (`node_modules/@auth/core/lib/utils/env.js:66-96`), `toInternalRequest` (`node_modules/@auth/core/lib/utils/web.js:24`), `parseProviders` (`node_modules/@auth/core/lib/utils/providers.js:8-18`), and `createCallbackUrl` (`node_modules/@auth/core/lib/utils/callback-url.js:5-20`). Every OAuth `callbackUrl`, `signinUrl`, and redirect origin derives exclusively from `internalRequest.url.origin` pinned via `AUTH_URL ?? NEXTAUTH_URL`, never from `req.headers.host` or `x-forwarded-host`.                                                     | Proves Host Header Poisoning is fully neutralized whenever `hasPinnedHttpsAuthUrl(env)` returns `true`, and `AUTH_URL=""` + valid `NEXTAUTH_URL` fails closed via strict `??` parity.                                                                                                                        |
|  2  | `RISK_DISMISSED` |   `N/A`   | `node_modules/@auth/core/lib/utils/env.js:40-44`          | `[SRC]` `coreSetEnvDefaults` uses `config.trustHost ?? !!(envObject.AUTH_URL ?? envObject.AUTH_TRUST_HOST ?? ...)`, which would evaluate `"false"` as truthy if `config.trustHost` were omitted; `src/lib/features/auth/auth.ts:37` passes the concrete boolean from `resolveTrustHost()`, so `explicit === "false"` strictly overrides `VERCEL`, `AUTH_URL`, and `NEXTAUTH_URL`. `[SRC]` `.github/workflows/ci.yml:162-173` sets `AUTH_TRUST_HOST: "true"` for HTTP `127.0.0.1:3100`, matching `explicit === "true"`. `[ADV]` Unicode whitespace (e.g. `\u00A0`) stripped by `.trim()` still fails closed in `reqWithEnvURL`'s `new URL()` (throws `TypeError` -> `500`, never trusts spoofed host). | Confirms kill-switch fail-closed precedence (`INV-01`), zero CI E2E build regression, and preserved `__Host-`/`__Secure-` cookie hardening (`src/lib/features/auth/auth.ts:57-85`).                                                                                                                          |
|  3  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/layout/components/MainLayout.tsx:10-16` | `[SRC]` Verified `src/app/layout.tsx:58-61` mounts `<MainLayout>` with persistent `<ToastContainer />` above `/auth/error` and `/auth/signin`, while `node_modules/next-auth/react.js:187-205` confirms `signOut()` issues `GET /api/auth/csrf` + `POST /api/auth/signout` (both returning `500` on `UntrustedHost` per `node_modules/@auth/core/index.js:76-105`). `[SRC]` `src/lib/store/byokStore.ts:165-170` synchronously runs `purgeLegacyLocalByokKeys()`, bumps `mutationVersion`, and resets store state. `[SRC]` `resolveAuthErrorVariant` stays module-private (zero invalid Next.js 16 `page.tsx` exports).                                                                               | Confirms 4-variant routing (`blocked`, `configuration`, `signin`, `denied`), direct `router.push("/auth/signin")` bypass on `Configuration`, reliable BYOK purge, double-click prevention, and non-silent `signOut()` rejection recovery (`INV-02`).                                                         |
|  4  | `RISK_DISMISSED` |   `N/A`   | `src/lib/utils/translations/en.ts:1767-1774`              | `[SRC]` Checked all 7 new keys (`§6.3`) against `en.ts:1767-1774`, `vi.ts:1769-1777`, `_AssertTranslationsParity` (`src/lib/utils/translations/index.ts:22-34`), `tsconfig.strict-core.json:7`, and `.agents/rules/02-bilingual-writing.md`: `0` collisions, exact 1:1 parity, formal Vietnamese (`"Hãy..."`, zero `"Vui lòng..."`), canonical glossary terms (`Đăng nhập`, `Thử lại`), and `[What failed] + [Next step]` phrasing for `authErrorSignOutFailed`.                                                                                                                                                                                                                                      | Satisfies compile-time translation parity (`noUncheckedIndexedAccess` safe), bilingual copy standards, and zero hardcoded UI copy (`INV-03`).                                                                                                                                                                |
|  5  | `RISK_DISMISSED` |   `N/A`   | `.agents/scripts/guard-paths.js:230-237`                  | `[SRC]` Audited all 12 declared `[MODIFY]` paths (`§5`) against `extractDeclaredFilesByTag` (`.agents/scripts/plan-scope.js:250-310`), `ENV_SEGMENT_PATTERN` (`.agents/scripts/guard-paths.js:230`, confirming `env.local.example` is not blocked as `.env*`), `docs/plans/INDEX.md:3` (auto-generated via `sync-plans-index.mjs`), `scripts/verify-security-guards.mjs` (`SG-01..SG-11`), and `tests/architecture/fitness.test.ts` (`AF-01..AF-07`).                                                                                                                                                                                                                                                 | Confirms complete execution scope (`auth.ts`, `auth.test.ts`, `page.tsx`, `page.test.tsx`, `en.ts`, `vi.ts`, `env.local.example`, `architecture.md`, `security.md`, `supabase-rls.md`, `INDEX.md`, `CHANGELOG.md`) with zero governance-cap or layer-boundary conflicts.                                     |
|  6  | `DEFECT`         | `[MINOR]` | `src/app/auth/error/page.test.tsx:29-33`                  | `[SRC]` `beforeEach` in `src/app/auth/error/page.test.tsx:30-33` currently only clears `mockSignOut` and `mockError`; adding `NP-AE-02` (pending `signOut` promise) and `WP-02` (`localStorage` + `useRouter` + `toast` + `logger`) requires resetting all new mocks and clearing `localStorage` / `useByokStore` between tests to prevent cross-test leakage.                                                                                                                                                                                                                                                                                                                                        | Non-blocking test hygiene note: reset `mockPush`, `mockToastError`, `mockLoggerError`, `window.localStorage.clear()`, and `useByokStore.getState().reset()` inside `beforeEach`; also apply Audit Run 1's `[MINOR]` button `gap-2` and `onClick={() => void handleBackToSignIn()}` (`eslint.config.mjs:69`). |
|  7  | `DEFECT`         | `[MINOR]` | `src/lib/features/auth/auth.test.ts:3-35`                 | `[SRC]` Confirmed `CapturedNextAuthConfig` (`auth.test.ts:3-35`) lacks `trustHost?: boolean` needed by `WP-01`, and clearing `AUTH_URL`/`AUTH_TRUST_HOST`/`VERCEL` via `vi.stubEnv(..., undefined)` (never `""`) in `WP-01` is necessary to avoid `??` shadowing from developer shell envs.                                                                                                                                                                                                                                                                                                                                                                                                           | Non-blocking test hygiene note (confirms Audit Run 1 #5): add `trustHost?: boolean` to `CapturedNextAuthConfig` and isolate `WP-01` with `vi.stubEnv(..., undefined)` + `vi.unstubAllEnvs()` in `finally`.                                                                                                   |

#### Mental Simulation & Adversarial Summary (`S1`–`S6`)

- **S1 (Build / Types / Lint / Next.js 16)**: `PASS`. `auth.ts` uses pure WHATWG `URL` (`0` new imports), `page.tsx` keeps `resolveAuthErrorVariant` module-private (Next.js 16 Page export valid), `en.ts`/`vi.ts` satisfy `_AssertTranslationsParity` + `tsconfig.strict-core.json`, and Tailwind v4 classes comply with `vikini-design/*` and `TC-ANIM-03` (`src/lib/config/theme-config.test.ts:471`).
- **S2 (Lifecycle / Concurrency / Hydration / Toast)**: `PASS`. `mounted` hydration guard (`src/app/auth/error/page.tsx:14,19-23`) preserved; `isNavigating` + `disabled` + `aria-busy` prevents duplicate `signOut()` calls; `Configuration` exits via `router.push("/auth/signin")` without calling `/api/auth/{csrf,signout}`; `signOut()` rejection logs via `logger.error`, displays persistent `toast.error(t("authErrorSignOutFailed"))` via `MainLayout`, re-enables the button, and navigates to `/auth/signin`.
- **S3 (DB / Migrations / RLS)**: `N/A` (`0` Supabase migrations, schema changes, or RLS modifications).
- **S4 (State / Test Mocks / Test Integrity)**: `PASS`. Zero test weakening (`6/6` existing `resolveTrustHost` assertions + `TC-05`/`TC-06` retained; `WP-01`, `TC-TH-01`, `NP-TH-01..05`, `WP-02`, `TC-AE-01`, `NP-AE-01..02` added); synchronous `fireEvent.click` in `TC-05` remains green with zero post-await `setState` on happy path; Stryker (`stryker.config.mjs:29`) branch/operator mutants in `auth.ts` are covered.
- **S5 (Security / Layer Boundaries / Auth)**: `PASS`. Zero `AF-01..AF-07` or `SG-01..SG-11` violations; `resolveTrustHost` fail-closed precedence (`NODE_ENV !== "production"` -> `AUTH_TRUST_HOST="false"` -> `"true"` -> `VERCEL || hasPinnedHttpsAuthUrl`) matches `reqWithEnvURL` and `createActionURL` (`??` parity); `__Host-`/`__Secure-` cookies and `envValidation.ts` startup checks stay intact; raw `?error=` is never rendered into DOM.
- **S6 (Caps / Governance / Docs / Visual QA)**: `PASS`. All 12 `[MODIFY]` files verified; zero `.agents/**` or `**/AGENTS.md` edits; `docs/CHANGELOG.md` (`25,872 < 35,000` bytes) and `docs/memory/INDEX.md` (`4,937 <= 8,192` bytes) remain well within caps; Playwright Visual QA via `scripts/visual-qa-runner.mjs` (Desktop `1440×900` & Mobile `375×812` × Dark/Light × `axe-core` + `read_file` PNG inspection) and `/post-fix` updates are scheduled.

[PLAN_APPROVED]
