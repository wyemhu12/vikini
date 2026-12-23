# Implementation Plan: Security Session Revocation, `__Host-` Cookie Prefix & Production Error-Rate Alerting

- **Date**: 2026-12-21
- **Risk Tier**: Tier 2 — High-Risk (chỉnh sửa bề mặt xác thực `src/lib/features/auth/{auth,authRevocation}.ts`, bổ sung module server `src/lib/core/errorAlerting.server.ts`, mở rộng `src/lib/core/ssrfGuard.server.ts`, điểm khởi tạo server `src/instrumentation.ts`, và các tiện ích lõi `logger.ts` / `errors.ts` / `envValidation.ts`)
- **Status**: Completed
- **Revision**: 3
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Triển khai đồng bộ 3 nâng cấp bảo mật & độ tin cậy đã được người dùng phê duyệt trên nền tảng NextAuth v5 + Upstash Redis + Next.js 16 (không thêm gói bên thứ ba như Sentry):

1. **Đăng xuất từng phiên phía máy chủ (Server-Side Single-Session Logout) qua Upstash Redis**:
   - Đảm bảo mọi JWT phát hành khi đăng nhập ban đầu có định danh phiên ngẫu nhiên mật mã ổn định (`token.sessionId`) đồng thời giữ `token.jti` hợp lệ — khắc phục lỗ hổng quay vòng `jti` của `node_modules/@auth/core/jwt.js:59` (nơi `encode()` luôn gọi `.setJti(crypto.randomUUID())` trên mỗi lần làm mới phiên tại `node_modules/@auth/core/lib/actions/session.js:46`).
   - Bổ sung `revokeSessionJti(jti, exp?)`, `isSessionRevoked(jti)`, và `computeSessionRevocationTtl(exp?, nowMs?)` trong `src/lib/features/auth/authRevocation.ts` sử dụng khóa Redis `auth:revoked:jti:<id>` với TTL khớp thời lượng còn lại của token (kẹp trong khoảng `[60, AUTH_VERSION_TTL]`, fallback `AUTH_VERSION_TTL`).
   - Bổ sung `events.signOut` trong `src/lib/features/auth/auth.ts` để chỉ thu hồi đúng phiên đang đăng xuất (tuyệt đối không gọi `bumpAuthVersion`, giúp các thiết bị khác cùng tài khoản duy trì đăng nhập).
   - Kiểm tra `isSessionRevoked(revocationId)` trong callback `jwt()` trên các request tiếp theo (chạy song song `Promise.all` với `getAuthVersion` để giữ nguyên 1 RTT Redis) và fail-closed bằng cách trả về `null` theo hợp đồng chính thức của Auth.js (`node_modules/@auth/core/index.d.ts:331` & `node_modules/@auth/core/lib/actions/session.js:34,54-56`), giúp vừa xóa cookie tức thì trên response vừa đưa toàn bộ client/server callers về trạng thái `unauthenticated` / `401 Unauthorized`.
2. **Nâng cấp tiền tố cookie phiên sang `__Host-`**:
   - Nâng cấp `cookies.sessionToken.name` tại `src/lib/features/auth/auth.ts:36` từ `__Secure-next-auth.session-token` sang `__Host-next-auth.session-token` trong production (giữ nguyên `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure: process.env.NODE_ENV === "production"`, và không có thuộc tính `domain` theo RFC 6265bis).
   - Ghi nhận rõ tác động buộc đăng nhập lại một lần (one-time re-login) trên production sau triển khai.
3. **Theo dõi tỷ lệ lỗi & cảnh báo sản xuất (Production Error-Rate Alerting) qua Upstash Redis + `src/instrumentation.ts`**:
   - Mở rộng `src/lib/core/ssrfGuard.server.ts` (+ `src/lib/core/ssrfGuard.server.test.ts`) với helper `postPinnedHttpsJson()` dùng `node:https` ghim IP + `family` + TLS `servername` từ `resolveSafeUrl()` (triệt tiêu hoàn toàn cửa sổ TOCTOU DNS Rebinding), `rejectUnauthorized: true`, từ chối mọi 3xx redirect, timeout chặt, và dọn socket `res.resume()`/`res.destroy()`.
   - Tạo mới `src/lib/core/errorAlerting.server.ts` (+ `src/lib/core/errorAlerting.server.test.ts`) với bộ đếm sliding-window nguyên tử 1-RTT trong Upstash Redis (Lua script trên `alert:error-rate:events` có member duy nhất `${nowMs}:${crypto.randomUUID()}` + trần phần tử `ZREMRANGEBYRANK` + khóa cooldown `alert:error-rate:cooldown` dạng `SET ... EX ... NX`, kèm bộ nhớ cục bộ có chặn dung lượng làm fallback khi Redis sự cố), lọc bí mật/PII cho `sampleMessage` qua `sanitizeError(..., true)` và `sampleContext` qua `redactAlertContext(...)` (bảo toàn đường dẫn route `/api/...`), gửi webhook HTTPS tùy chọn (`ERROR_ALERT_WEBHOOK_URL`) cho Discord, Slack, Telegram Bot API (`sendMessage?chat_id=...`), và Generic JSON qua `postPinnedHttpsJson()`, có giới hạn đồng thời `MAX_IN_FLIGHT_TRACKS` ngay trong `trackProductionError()` và khóa chống đệ quy tuyệt đối.
   - Tạo mới `src/instrumentation.ts` (+ `src/instrumentation.test.ts`) theo chuẩn Next.js 16 (`register()` và `onRequestError` bọc hoàn toàn trong `if (process.env.NEXT_RUNTIME === "nodejs" ...)` để tree-shaking Edge loại sạch module `node:*`, không rò rỉ header/cookie/query PII).
   - Khắc phục 4 khiếm khuyết hiện hữu trong `src/lib/utils/logger.ts` (cache cứng `isProduction` tại thời điểm load module, mất thông điệp lỗi thật khi gọi `withContext(ctx).error(...)` kể cả chuỗi thuần, thiếu khóa chống tái nhập `isDispatchingErrorTracker`, và bắn trùng `errorTracker` trong `captureException`).
   - Cập nhật `src/lib/utils/errors.ts` (xuất `redactAlertContext()`, bổ sung redaction cho dạng gán `ERROR_ALERT_WEBHOOK_URL=...`, tên biến `ERROR_ALERT_WEBHOOK_URL`, và URL webhook Discord/Slack/Telegram) và `src/lib/utils/envValidation.ts` (khai báo 4 biến môi trường cảnh báo tùy chọn bằng Zod 4).

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** cài đặt gói giám sát bên thứ ba (`@sentry/nextjs`, Datadog, OpenTelemetry SDK) — chỉ sử dụng Upstash Redis + `src/instrumentation.ts` sẵn có.
- **KHÔNG** đổi cơ chế thu hồi toàn bộ thiết bị (`bumpAuthVersion`) khi Admin đổi rank / khóa / xóa tài khoản (`src/app/api/admin/users/route.ts:377,495`), và không đổi sentinel `__blocked__` / `__removed__` trong `src/lib/features/auth/auth.ts:224-249` và `src/app/features/chat/components/hooks/useAuthGate.ts:24-37`.
- **KHÔNG** đổi tên cookie `callbackUrl` (`__Secure-next-auth.callback-url` tại `src/lib/features/auth/auth.ts:45`) hay sửa `tests/e2e/helpers/mock-session.ts` (chạy HTTP `127.0.0.1` trong môi trường test, không dùng prefix `__Host-`).
- **KHÔNG** tạo migration SQL hay thay đổi schema Supabase (mọi trạng thái thu hồi phiên và đếm tỷ lệ lỗi lưu hoàn toàn trên Upstash Redis có TTL tự dọn).
- **KHÔNG** thay đổi giao diện người dùng (UI/CSS/copy `vi.ts`/`en.ts`) — không cần chạy Visual QA Playwright.
- **KHÔNG** sửa đổi danh sách allowlist trong `tests/architecture/architectureRules.ts` (`AF-05`, `AF-06`, `AF-07`) — thiết kế mới phải đạt 0 vi phạm ngay lập tức.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md` — Quy tắc TS strict, cấm `any`/`console.log`, co-located tests, cấm lệnh git mutating.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk (`@planner` ↔ `@reviewer` + Independent Critic Pass), Verification Gate PowerShell 5.1, Test Failure Triage (`Loại A/B/C`).
- `src/lib/AGENTS.md` — Ranh giới 7 luật kiến trúc `AF-01..AF-07`, yêu cầu `/blast-radius` và co-located `*.test.ts`.
- `src/app/api/AGENTS.md` — Hợp đồng auth & `AppError` của các API route tiêu thụ `auth()`.
- `tests/architecture/fitness.test.ts:29-342` và `tests/architecture/architectureRules.ts:89-144,380-466,519-666` — Bộ quét AST `AF-01..AF-07`.
- `node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md:10-152` và `node_modules/next/dist/docs/app/guides/instrumentation.md:13-96` — Đặc tả chính thức `src/instrumentation.ts`, `register()`, `onRequestError`, và `process.env.NEXT_RUNTIME`.
- `node_modules/@auth/core/index.d.ts:285-366`, `node_modules/@auth/core/jwt.js:49-84`, `node_modules/@auth/core/lib/actions/session.js:4-64`, `node_modules/@auth/core/lib/actions/signout.js:9-30`, `node_modules/next-auth/lib/index.js:7-50` — Bằng chứng runtime thực tế của NextAuth v5 (`5.0.0-beta.32`) về `jwt.encode().setJti()`, `callbacks.jwt` trả `null`, và `events.signOut({ token })`.

#### Skills Loaded & Applied

- **`vikini-investigate` (`.agents/skills/vikini-investigate/SKILL.md`, Mode 4 `/blast-radius`)**: Đã quét toàn diện static import, dynamic import, interface/DI, `vi.mock()`, và co-located test trên `auth.ts`, `authRevocation.ts`, toàn bộ 8 caller `useSession()`, `session.user.rank`, `redis.server.ts`, `logger.ts`, `errors.ts`, và `envValidation.ts`.
- **`api-patterns` (`.agents/skills/api-patterns/SKILL.md`)**: Xác minh hợp đồng lỗi `UnauthorizedError` (401) qua `getUserId.ts`, `requireApprovedUser.ts`, và `conversations/auth.ts` khi `auth()` trả về `null`.

---

### 3. Assumptions & Cross-Task Dependencies (Blast-Radius Analysis)

#### Key Verified Assumptions (Evidence-Backed)

1. **`@auth/core/jwt.js` ghi đè `token.jti` trên mỗi lần `jwt.encode()` (`[SRC]` `node_modules/@auth/core/jwt.js:55-60`, `node_modules/@auth/core/lib/actions/session.js:46`)**:
   - `encode()` tạo `new EncryptJWT(token).setIssuedAt().setExpirationTime(now() + maxAge).setJti(crypto.randomUUID())`.
   - `session()` gọi `jwt.encode()` trên mọi lượt `GET /api/auth/session`, làm `token.jti` thay đổi liên tục giữa các request.
   - **Hệ quả thiết kế**: Nếu chỉ thu hồi `token.jti`, cookie cũ bị đánh cắp trước khi trình duyệt tự làm mới phiên vẫn vượt qua bước signOut! Do đó phải lưu thêm `token.sessionId` bất biến tại lần sign-in đầu tiên (Auth.js bảo toàn mọi trường custom trong `token` khi gọi `new EncryptJWT(token)`), và dùng `resolveSessionRevocationId(token)` ưu tiên `token.sessionId` rồi mới fallback `token.jti`.
2. **Trả `null` từ `callbacks.jwt` là hợp đồng chính thức của NextAuth v5 và tương thích 100% với toàn bộ client/server callers (`[SRC]` `node_modules/@auth/core/index.d.ts:331`, `node_modules/@auth/core/lib/actions/session.js:34,54-56`, `node_modules/next-auth/lib/index.js:46-50`)**:
   - Khi `callbacks.jwt` trả `null`, `@auth/core` giữ `response.body = null` và đẩy `...sessionStore.clean()` vào `Set-Cookie`, lập tức xóa cookie phiên bị thu hồi khỏi trình duyệt.
   - Phía server: `auth()` trả `null` -> `getUserId()` (`src/lib/features/auth/getUserId.ts:12-15`), `requireApprovedUser()` (`src/lib/features/auth/requireApprovedUser.ts:32`), `requireAdminUser()` (`src/lib/features/auth/requireApprovedUser.ts:51`), `requireUser()` (`src/app/api/conversations/auth.ts:26-31`) đều fail-closed HTTP `401`.
   - Phía client: Nếu dùng sentinel object như `{ revoked: true }` -> `session.user.rank = "__revoked__"`, các shell `src/app/features/image-gen/components/ImageGenStudio.tsx:35`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:60`, `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx:27` chỉ kiểm tra `status === "authenticated"` sẽ nhận nhầm là đã đăng nhập! Ngược lại, trả `null` làm `useSession()` chuyển ngay sang `status === "unauthenticated"`, đồng bộ kích hoạt `LegacyByokCleanup` (`src/app/features/layout/providers.tsx:27-31`), đóng `GlobalCommandPalette` (`src/app/features/layout/components/GlobalCommandPalette.tsx:67-68`), và điều hướng đăng nhập trên toàn bộ `src/app/features/chat/components/hooks/useAuthGate.ts:41`, `src/app/features/image-gen/components/ImageGenStudio.tsx:51`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:438`, `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx:54`.
3. **Upstash Redis auto-deserialization (`[SRC]` `src/lib/features/auth/authRevocation.ts:46-58`, `src/lib/core/redis.server.test.ts:257-335`)**:
   - `@upstash/redis` tự động parse chuỗi số `"1"` thành kiểu `number` (`1`). Vì vậy `isSessionRevoked()` PHẢI kiểm tra `value !== null && value !== undefined` (không so sánh `value === "1"`).
4. **Hành vi degrade khi Redis không khả dụng (`[SRC]` `src/lib/features/auth/authRevocation.ts:20-24,41-42,61-64`)**:
   - Môi trường dev/test không có `UPSTASH_REDIS_REST_URL` trả `getSharedRedis() === null`. Để tránh khóa 100% người dùng hợp lệ khi thiếu Redis hoặc Redis gián đoạn tạm thời, `isSessionRevoked()` trả `false` (kèm `log.error` nếu Redis ném lỗi), khớp chuẩn `getAuthVersion()`. Riêng `errorAlerting.server.ts` có in-memory sliding-window fallback để vẫn phát cảnh báo `[ALERT]` ngay cả khi chính Redis bị sự cố.
5. **Cookie `__Host-` và tác động production (`[SRC]` `src/lib/features/auth/auth.ts:35-43`, `next.config.ts:51-52`, `tests/e2e/helpers/mock-session.ts:14`, `[URL]` IETF RFC 6265bis)**:
   - Production chạy HTTPS có HSTS (`next.config.ts:51-52`), `secure: true`, `path: "/"`, không có `domain` -> thỏa mãn 4/4 điều kiện RFC 6265bis cho `__Host-next-auth.session-token`.
   - `@auth/core` dùng `options.cookies.sessionToken.name` làm HKDF `salt` (`node_modules/@auth/core/lib/actions/session.js:23`, `node_modules/@auth/core/jwt.js:128`). Do đó sau khi deploy lên production, mọi phiên cũ mang cookie `__Secure-next-auth.session-token` sẽ tự động hết hiệu lực và yêu cầu người dùng đăng nhập Google lại 1 lần duy nhất; mọi phiên mới sinh ra sẽ có đồng thời `__Host-` và `token.sessionId`.
6. **Next.js 16 Instrumentation Convention (`[SRC]` `node_modules/next/dist/docs/app/guides/instrumentation.md:17,43,72-84`, `node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md:10-144`)**:
   - Vì dự án dùng thư mục `src/`, tệp bắt buộc đặt tại `src/instrumentation.ts` (không cần bật `experimental.instrumentationHook` trong `next.config.ts` vì đã ổn định từ Next.js 15+).
   - `register()` phải dynamic `await import(...)` bên trong `if (process.env.NEXT_RUNTIME === "nodejs")` để không kéo `node:dns`/`node:net` (từ `ssrfGuard.server.ts`) vào Edge bundle.
7. **Không tạo chu trình `AF-05` hay vi phạm ranh giới `AF-01..AF-07` (`[SRC]` `tests/architecture/architectureRules.ts:90-143`, `src/lib/core/redis.server.ts:5`, `src/lib/core/ssrfGuard.server.ts:11-12`)**:
   - Đồ thị import mới hoàn toàn là DAG một chiều: `src/instrumentation.ts` -> `{@/lib/utils/logger, @/lib/core/errorAlerting.server}`; `errorAlerting.server.ts` -> `{node:crypto, ./redis.server, ./ssrfGuard.server, @/lib/utils/errors}`; `redis.server.ts` -> `{@upstash/redis, @/lib/utils/logger}`; `ssrfGuard.server.ts` -> `{node:*, @/lib/utils/errors, @/lib/utils/logger}`; `logger.ts` và `errors.ts` có 0 import nội bộ.
8. **Trần kích thước `docs/CHANGELOG.md` (`[CMD]` `node -e` xác nhận `34,420` bytes / `178` dòng)**:
   - `docs/CHANGELOG.md` chỉ còn `580` bytes trước ngưỡng `35,000` bytes của `scripts/verify-docs.mjs`. Khi đóng gói kết quả cần xoay vòng các mục cũ nhất sang `docs/archive/CHANGELOG-legacy.md` trước khi thêm mục mới.

#### Cross-Task Dependencies & `/blast-radius` Matrix

| Caller / Target                                                                                                                               | `file:line`                                                                                                      | Tầng | Cách tham chiếu                             | Usage Pattern                                                                                                                                                       | Compatible?                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/app/api/auth/[...nextauth]/route.ts`                                                                                                     | `src/app/api/auth/[...nextauth]/route.ts:4-6`                                                                    | 1    | `static import`                             | Re-export `handlers` (`GET`, `POST`)                                                                                                                                | `Yes` (chỉ thêm `events.signOut`, đổi tên cookie prod)                                                                                                       |
| `src/lib/features/auth/getUserId.ts`                                                                                                          | `src/lib/features/auth/getUserId.ts:4,12-16,25-32`                                                               | 1    | `static import`                             | Gọi `auth()`, throw `UnauthorizedError` nếu `!session?.user?.email`                                                                                                 | `Yes` (`auth()` trả `null` -> 401 ngay lập tức)                                                                                                              |
| `src/lib/features/auth/requireApprovedUser.ts`                                                                                                | `src/lib/features/auth/requireApprovedUser.ts:4,32,51`                                                           | 2    | `static import` (qua `getUserId`)           | Gọi `getUserId()` -> `getUserProfileStrict()`                                                                                                                       | `Yes` (401 trước khi truy vấn DB)                                                                                                                            |
| `src/app/api/conversations/auth.ts`                                                                                                           | `src/app/api/conversations/auth.ts:4,26-31`                                                                      | 1    | `static import`                             | Gọi `auth()`, trả HTTP 401 nếu `!session?.user?.email`                                                                                                              | `Yes`                                                                                                                                                        |
| 14 API routes gọi trực tiếp `auth()` (ví dụ `chat-stream`, `generate-image`, `edit-image`, `projects`, `gallery`, `user/allowed-models`, ...) | `src/app/api/chat-stream/route.ts:9`, `src/app/api/generate-image/route.ts:2`, `src/app/api/projects/route.ts:8` | 1    | `static import`                             | Kiểm tra `!session?.user?.email` -> 401                                                                                                                             | `Yes` (`auth()` trả `null` khớp kiểm tra hiện có)                                                                                                            |
| `src/app/api/admin/users/route.ts`                                                                                                            | `src/app/api/admin/users/route.ts:17,377,495`                                                                    | 1    | `static import`                             | Gọi `bumpAuthVersion(email)` khi admin đổi rank/xóa user                                                                                                            | `Yes` (signature `bumpAuthVersion` giữ nguyên 100%)                                                                                                          |
| `src/app/features/chat/components/hooks/useAuthGate.ts`                                                                                       | `src/app/features/chat/components/hooks/useAuthGate.ts:22-45`                                                    | 2    | `next-auth/react` (`useSession`)            | `isBlocked`, `isRemoved`, `isAuthed`, auto `signIn()` khi `unauthenticated`                                                                                         | `Yes` (trả `null` giữ nguyên `__blocked__`/`__removed__` và kích hoạt `unauthenticated`)                                                                     |
| `src/app/features/layout/providers.tsx`                                                                                                       | `src/app/features/layout/providers.tsx:22-33`                                                                    | 2    | `next-auth/react` (`useSession`)            | `LegacyByokCleanup` gọi `useByokStore.getState().reset()` khi `status === "unauthenticated"`                                                                        | `Yes` (tự động xóa BYOK store khi phiên bị thu hồi)                                                                                                          |
| `src/app/features/layout/components/AppFrame.tsx`                                                                                             | `src/app/features/layout/components/AppFrame.tsx:34,64-67`                                                       | 2    | `next-auth/react` (`useSession`, `signOut`) | Truyền `session` cho `Sidebar`, gọi `signOut()` kích hoạt `events.signOut`                                                                                          | `Yes`                                                                                                                                                        |
| `src/app/features/image-gen/components/ImageGenStudio.tsx`                                                                                    | `src/app/features/image-gen/components/ImageGenStudio.tsx:34-35,50-52,99-102`                                    | 2    | `next-auth/react` (`useSession`, `signOut`) | `status === "authenticated"` / `"unauthenticated"`                                                                                                                  | `Yes` (trả `null` tránh lỗi `authenticated` ảo)                                                                                                              |
| `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx`                                                                          | `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:59-60,438`                                   | 2    | `next-auth/react` (`useSession`, `signOut`) | `status === "authenticated"` / `"unauthenticated"`                                                                                                                  | `Yes`                                                                                                                                                        |
| `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx`                                                                  | `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx:26-27,53-57,114-117`                 | 2    | `next-auth/react` (`useSession`, `signOut`) | `status === "authenticated"` / `"unauthenticated"`                                                                                                                  | `Yes`                                                                                                                                                        |
| `src/app/features/layout/components/GlobalCommandPalette.tsx`                                                                                 | `src/app/features/layout/components/GlobalCommandPalette.tsx:63-68`                                              | 2    | `next-auth/react` (`useSession`)            | `enabled = status === "authenticated" && ...`                                                                                                                       | `Yes`                                                                                                                                                        |
| `tests/e2e/helpers/mock-session.ts`                                                                                                           | `tests/e2e/helpers/mock-session.ts:14`                                                                           | 1    | Cookie name literal                         | Đặt cookie `"next-auth.session-token"` trên HTTP `127.0.0.1`                                                                                                        | `Yes` (không đổi ở non-production)                                                                                                                           |
| `src/lib/features/auth/auth.test.ts`                                                                                                          | `src/lib/features/auth/auth.test.ts:3-16,45-48`                                                                  | 1    | `mock` (`authRevocation`)                   | Mock `getAuthVersion`, `refreshTokenFromDBDetailed`                                                                                                                 | `No` — **Cần cập nhật mock factory** thêm `isSessionRevoked`, `revokeSessionJti` và mở rộng `CapturedNextAuthConfig` (`cookies`, `events`, `jwt` trả `null`) |
| `src/app/api/admin/users/route.test.ts`                                                                                                       | `src/app/api/admin/users/route.test.ts:20-21`                                                                    | 1    | `mock` (`authRevocation`)                   | Chỉ mock `bumpAuthVersion`                                                                                                                                          | `Yes` (chỉ chạy lại để xác nhận)                                                                                                                             |
| `src/lib/env.ts`                                                                                                                              | `src/lib/env.ts:6,16`                                                                                            | 1    | `static import` (`envValidation`)           | Gọi `validateEnv()` khi import phía server                                                                                                                          | `Yes` (4 biến mới đều `.optional()` + `pickFirstEnv` loại bỏ chuỗi rỗng)                                                                                     |
| `src/lib/utils/logger.ts` (246 importers)                                                                                                     | `src/lib/utils/logger.ts:44-61,78-176`                                                                           | 1    | `static import`                             | `logger.{debug,info,warn,error,audit,withContext}`, `setErrorTracker`, `captureException`                                                                           | `Yes` (giữ nguyên toàn bộ public API & định dạng console)                                                                                                    |
| `src/lib/utils/errors.ts` (159 importers)                                                                                                     | `src/lib/utils/errors.ts:141-187,196-280`                                                                        | 1    | `static import`                             | `AppError` subclasses & `sanitizeError`                                                                                                                             | `Yes` (chỉ bổ sung thêm regex vào `SECRET_PATTERNS`, bảo toàn mọi case hiện tại)                                                                             |
| `src/lib/core/redis.server.ts`                                                                                                                | `src/lib/core/redis.server.ts:16,42`                                                                             | 1    | `static import`                             | `getSharedRedis()` dùng chung bởi `errorAlerting.server.ts` & `authRevocation.ts`                                                                                   | `Yes` (không cần sửa `redis.server.ts`)                                                                                                                      |
| `src/lib/core/ssrfGuard.server.ts`                                                                                                            | `src/lib/core/ssrfGuard.server.ts:98,192-259`                                                                    | 1    | `static import`                             | Xuất thêm `postPinnedHttpsJson()` dùng chung `resolveSafeUrl()` + pinned `lookup` cho `errorAlerting.server.ts`; không đổi `fetchSafeImage()` / `validateSafeUrl()` | `Yes` (chỉ mở rộng thêm export mới)                                                                                                                          |

- **Co-Located Tests Affected**:
  - `src/lib/features/auth/authRevocation.test.ts` (mở rộng test `revokeSessionJti`, `isSessionRevoked`, `computeSessionRevocationTtl`)
  - `src/lib/features/auth/auth.test.ts` (cập nhật mock factory + thêm `expect(result).not.toBeNull()` tại `src/lib/features/auth/auth.test.ts:147,166` + thêm test `sessionId`/`jti`, `events.signOut`, `jwt` fail-closed `null`, cookie `__Host-`)
  - `src/lib/features/auth/getUserId.test.ts` & `src/lib/features/auth/requireApprovedUser.test.ts` (chạy lại xác nhận)
  - `src/app/features/chat/components/hooks/useAuthGate.test.ts` & `src/app/api/admin/users/route.test.ts` (chạy lại xác nhận)
  - `src/lib/core/ssrfGuard.server.test.ts` (mở rộng test `postPinnedHttpsJson`: pinned IP lookup + TLS `servername`, từ chối `http:`, userinfo, private IP, 3xx redirect, timeout, và dọn socket `res.resume()`/`res.destroy()`)
  - `src/lib/core/errorAlerting.server.test.ts` (tạo mới)
  - `src/instrumentation.test.ts` (tạo mới)
  - `src/lib/utils/logger.test.ts` (mở rộng test `isProduction` động, `withContext` truyền `Error` và chuỗi thuần, chống tái nhập, chống double-fire `captureException`)
  - `src/lib/utils/errors.test.ts` (mở rộng test `redactAlertContext` bảo toàn `/api/...`, redaction `ERROR_ALERT_WEBHOOK_URL=...`, tên biến `ERROR_ALERT_WEBHOOK_URL`, và URL webhook Discord/Slack/Telegram)
  - `src/lib/utils/envValidation.test.ts` (mở rộng test 4 biến `ERROR_ALERT_*` hợp lệ/không hợp lệ/rỗng, userinfo, Telegram thiếu `chat_id`)
  - `tests/architecture/fitness.test.ts` (chạy lại xác nhận `AF-01..AF-07`)

---

### 4. Bảng Verified Versions (2026 Grounding)

| Package / Standard                    | Installed / Target Version | Verification Source                                                                                                                                                                                       | Notes                                                                                                                              |
| ------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `next`                                | `^16.5.1`                  | `[SRC]` `package.json:68`, `node_modules/next/dist/docs/app/api-reference/file-conventions/instrumentation.md:10-152`, `[URL]` https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation | `src/instrumentation.ts` ổn định, hỗ trợ `register()` & `onRequestError` + `NEXT_RUNTIME === "nodejs"` không cần flag experimental |
| `next-auth`                           | `^5.0.0-beta.32`           | `[SRC]` `package.json:69`, `node_modules/@auth/core/index.d.ts:285-366`, `[URL]` https://authjs.dev                                                                                                       | `callbacks.jwt` trả `Awaitable<JWT \| null>`, `events.signOut` nhận `{ token }` (JWT strategy), `jwt.encode` ghi đè `jti` mỗi lượt |
| `@upstash/redis`                      | `^1.41.1`                  | `[SRC]` `package.json:59`, `src/lib/core/redis.server.test.ts:124-335`, `[URL]` https://www.npmjs.com/package/@upstash/redis                                                                              | Hỗ trợ `eval()` (Lua 1-RTT), `setex()`, `get()` với auto-JSON-deserialization (`"1"` -> `1`)                                       |
| `zod`                                 | `^4.6.7`                   | `[SRC]` `package.json:83`, `src/lib/utils/envValidation.ts:3-76`                                                                                                                                          | Schema validation cho 4 biến `ERROR_ALERT_*` tùy chọn                                                                              |
| `typescript`                          | `^5.9.3`                   | `[SRC]` `package.json:115`                                                                                                                                                                                | Strict mode, cấm `any`                                                                                                             |
| `vitest`                              | `^4.1.12`                  | `[SRC]` `package.json:116`                                                                                                                                                                                | Co-located unit tests, tuân thủ `AF-07`                                                                                            |
| RFC 6265bis (`__Host-` cookie prefix) | IETF 2026 Draft Standard   | `[URL]` https://datatracker.ietf.org/doc/html/draft-ietf-httpbis-rfc6265bis                                                                                                                               | Bắt buộc: `Secure`, origin HTTPS, `Path=/`, không có `Domain` (host-only)                                                          |
| Telegram Bot API (`sendMessage`)      | Bot API HTTP JSON (2026)   | `[URL]` https://core.telegram.org/bots/api#sendmessage                                                                                                                                                    | `POST https://api.telegram.org/bot<TOKEN>/sendMessage` với `Content-Type: application/json` và body `{ chat_id, text }`            |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

- `[NEW]` `src/lib/core/errorAlerting.server.ts` — Bộ đếm tỷ lệ lỗi sliding-window 1-RTT trên Upstash Redis (member duy nhất `${nowMs}:${crypto.randomUUID()}` + `ZREMRANGEBYRANK` cap + fallback in-memory có chặn dung lượng), khóa cooldown nguyên tử `alert:error-rate:cooldown`, lọc PII/secret (`sanitizeError(..., true)` cho message + `redactAlertContext(...)` cho context giữ nguyên route `/api/...`), gửi webhook HTTPS (Discord, Slack, Telegram Bot API `sendMessage`, Generic JSON) qua `postPinnedHttpsJson()`, và chốt đồng thời `MAX_IN_FLIGHT_TRACKS` ngay trong `trackProductionError()`.
- `[NEW]` `src/lib/core/errorAlerting.server.test.ts` — Bộ kiểm thử đơn vị co-located bao phủ ngưỡng, cooldown, chốt `MAX_IN_FLIGHT_TRACKS`, fallback không có Redis, redaction (giữ nguyên `/api/...`), SSRF/HTTP/3xx rejection, timeout/network failure không đệ quy, và định dạng payload Discord/Slack/Telegram/Generic.
- `[NEW]` `src/instrumentation.ts` — Next.js 16 server instrumentation: `register()` và `onRequestError` bọc trực tiếp trong `if (process.env.NEXT_RUNTIME === "nodejs" ...)` cho Edge DCE; đăng ký `setErrorTracker(createProductionErrorTracker())` và gửi `routePath`/`routeType`/`method`/`digest` (không header/cookie/query).
- `[NEW]` `src/instrumentation.test.ts` — Kiểm thử `register()` trên `nodejs` vs `edge`/undefined và `onRequestError` (production vs non-production, chuẩn hóa `Error`/non-`Error`/`digest`, không truyền raw headers/query).
- `[MODIFY]` `src/lib/core/ssrfGuard.server.ts` — Bổ sung helper `postPinnedHttpsJson()` thực thi HTTPS POST ghim `resolved.address` + `resolved.family` + TLS `servername` + `rejectUnauthorized: true`, từ chối `http:` / userinfo / mọi 3xx redirect, enforce timeout, và gọi `res.resume()`/`res.destroy()` để tránh rò rỉ socket.
- `[MODIFY]` `src/lib/core/ssrfGuard.server.test.ts` — Bổ sung unit test cho `postPinnedHttpsJson()` (pinned lookup & SNI, reject `http:` / userinfo / private IP / 3xx redirect / timeout, dọn socket).
- `[MODIFY]` `src/types/next-auth.d.ts` — Bổ sung `sessionId?: string;` vào `declare module "next-auth/jwt" { interface JWT }`.
- `[MODIFY]` `src/lib/features/auth/authRevocation.ts` — Bổ sung `SESSION_REVOCATION_MIN_TTL`, `SESSION_REVOCATION_KEY_PREFIX`, `computeSessionRevocationTtl()`, `revokeSessionJti()`, `isSessionRevoked()`.
- `[MODIFY]` `src/lib/features/auth/authRevocation.test.ts` — Bổ sung test đầy đủ cho TTL clamping (`[60, AUTH_VERSION_TTL]`, fallback `AUTH_VERSION_TTL`), `revokeSessionJti`, `isSessionRevoked` (bao gồm giá trị số `1` & chuỗi `"1"`, jti rỗng, thiếu Redis, lỗi Redis).
- `[MODIFY]` `src/lib/features/auth/auth.ts` — Đổi cookie production `sessionToken.name` sang `__Host-next-auth.session-token`, gắn `sessionId`/`jti` ổn định lúc initial sign-in, thêm `events.signOut` gọi `revokeSessionJti` (không gọi `bumpAuthVersion`), và kiểm tra `isSessionRevoked` trong `callbacks.jwt` (trả `null` khi bị thu hồi).
- `[MODIFY]` `src/lib/features/auth/auth.test.ts` — Cập nhật mock `authRevocation`, narrow `expect(result).not.toBeNull()` tại `src/lib/features/auth/auth.test.ts:147,166`, và bổ sung test cho cookie `__Host-`, cấp `sessionId`/`jti`, `events.signOut`, thu hồi đơn phiên (`jwt` trả `null`), giữ nguyên phiên khác, và bảo toàn luồng `blocked`/`removed`.
- `[MODIFY]` `src/lib/utils/logger.ts` — Đánh giá động `isProductionEnv()`, hợp nhất `logger.error` và `withContext(ctx).error` qua `emitError(explicitContext, args)` để bảo toàn thông điệp lỗi thật kể cả lời gọi chuỗi thuần, thêm khóa chống tái nhập `isDispatchingErrorTracker`, và khắc phục lỗi bắn trùng `errorTracker` trong `captureException()`.
- `[MODIFY]` `src/lib/utils/logger.test.ts` — Bổ sung test cho `setErrorTracker` trong môi trường production động, `withContext().error("msg", err)` và `withContext().error("string-only")`, chống tái nhập khi tracker gọi lại `logger.error`, và `captureException` chỉ gọi tracker đúng 1 lần.
- `[MODIFY]` `src/lib/utils/errors.ts` — Xuất `redactAlertContext(text: string): string` (dựa trên `redactSecretsOnly` + ẩn email/IP/Cookie/Authorization/query secret, bảo toàn route path `/api/...` và không fallback câu chung); thêm `/ERROR_ALERT_WEBHOOK_URL\s*[:=]\s*['"]?[^\s'"]+['"]?/gi` trước `/ERROR_ALERT_WEBHOOK_URL/gi` cùng pattern `https?:\/\/(?:(?:ptb|canary)\.)?` ẩn URL webhook Discord (`discord.com`/`discordapp.com`/`ptb.discord.com`/`canary.discord.com`), Slack, Telegram vào `SECRET_PATTERNS`.
- `[MODIFY]` `src/lib/utils/errors.test.ts` — Thêm test cho `redactAlertContext()` (bảo toàn `/api/chat-stream/route`, ẩn email/IP/Bearer/Cookie/query secret) và negative probe kiểm tra `sanitizeError(..., true)` ẩn cả dạng gán `ERROR_ALERT_WEBHOOK_URL=https://...`, tên biến `ERROR_ALERT_WEBHOOK_URL`, và URL webhook Discord (`ptb`/`canary`/`http://` gõ nhầm)/Slack/Telegram.
- `[MODIFY]` `src/lib/utils/envValidation.ts` — Xác thực không gây crash (`.safeParse()` riêng, KHÔNG đưa vào `optionalEnvSchema.parse()`) cho 4 biến cảnh báo tùy chọn (`errorAlertWebhookUrl`, `errorAlertThreshold`, `errorAlertWindowSeconds`, `errorAlertCooldownSeconds`); khi không hợp lệ ghi `envLogger.warn(...)` (tuyệt đối không in raw URL/token) và gán `undefined` trên `ValidatedEnv` để cold-start production không bao giờ sập.
- `[MODIFY]` `src/lib/utils/envValidation.test.ts` — Thêm test cho 4 biến `ERROR_ALERT_*` (hợp lệ trả giá trị trim, chuỗi rỗng/chưa set trả `undefined`, giá trị sai như `http://` / userinfo / Telegram thiếu `chat_id` / `0` / `-1` / `abc` KHÔNG throw mà ghi `warn` không lộ raw URL và gán `undefined`).
- `[MODIFY]` `docs/CHANGELOG.md` — Ghi nhận thay đổi sau khi triển khai (và xoay vòng bản ghi cũ nếu cần để giữ `< 35,000` UTF-8 bytes).
- `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` — Nhận bản ghi xoay vòng từ `docs/CHANGELOG.md` nhằm bảo toàn tổng số heading `## ` theo `scripts/verify-docs.mjs`.
- `[MODIFY]` `docs/plans/INDEX.md` — Đồng bộ chỉ mục kế hoạch qua `node scripts/sync-plans-index.mjs` khi hoàn tất.

---

### 6. Caller-First Design Sketch

#### A. Single-Session Revocation Contract (`authRevocation.ts` & `auth.ts`)

```ts
// src/types/next-auth.d.ts
declare module "next-auth/jwt" {
  interface JWT {
    sessionId?: string; // Stable per-login UUID preserved across @auth/core JWT re-encodes
    userId?: string;
    profileId?: string;
    rank?: string;
    rankVersion?: number;
    rankRefreshedAt?: number;
    blocked?: boolean;
    removed?: boolean;
  }
}

// src/lib/features/auth/authRevocation.ts
export const SESSION_REVOCATION_MIN_TTL = 60;
export const SESSION_REVOCATION_KEY_PREFIX = "auth:revoked:jti:";

export function computeSessionRevocationTtl(exp?: number, nowMs: number = Date.now()): number {
  if (typeof exp !== "number" || !Number.isFinite(exp)) {
    return AUTH_VERSION_TTL;
  }
  const remainingSeconds = Math.ceil(exp - nowMs / 1000);
  return Math.min(AUTH_VERSION_TTL, Math.max(SESSION_REVOCATION_MIN_TTL, remainingSeconds));
}

export async function revokeSessionJti(jti: string, exp?: number): Promise<void>;
export async function isSessionRevoked(jti: string): Promise<boolean>;
```

```ts
// src/lib/features/auth/auth.ts (sketch)
import crypto from "node:crypto";

function resolveSessionRevocationId(
  token: { sessionId?: unknown; jti?: unknown } | null | undefined
): string | null {
  if (!token) return null;
  if (typeof token.sessionId === "string" && token.sessionId.trim()) {
    return token.sessionId.trim();
  }
  if (typeof token.jti === "string" && token.jti.trim()) {
    return token.jti.trim();
  }
  return null;
}

// cookies.sessionToken:
sessionToken: {
  name: `${process.env.NODE_ENV === "production" ? "__Host-" : ""}next-auth.session-token`,
  options: {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    // Intentionally NO `domain` attribute to satisfy RFC 6265bis __Host- host-only requirement
  },
},

// events:
events: {
  async signOut(message) {
    if (!("token" in message) || !message.token) return;
    const revocationId = resolveSessionRevocationId(message.token);
    if (!revocationId) return;
    const exp = typeof message.token.exp === "number" ? message.token.exp : undefined;
    await revokeSessionJti(revocationId, exp);
    // Do NOT call bumpAuthVersion() — other devices remain signed in
  },
},

// callbacks.jwt:
// 1. Inside `if (user)`:
//    Assign stable sessionId (reuse non-empty token.sessionId || token.jti || crypto.randomUUID()),
//    and mirror to token.jti if missing so direct inspection sees a valid jti immediately.
// 2. Subsequent requests (`!user`):
//    if (token.blocked || token.removed) return token;
//    const revocationId = resolveSessionRevocationId(token);
//    When `token.userId && token.email`:
//      const [revoked, currentVersion] = await Promise.all([
//        revocationId ? isSessionRevoked(revocationId) : Promise.resolve(false),
//        getAuthVersion(userId),
//      ]);
//      if (revoked) { authLogger.info("Rejected revoked session token"); return null; }
//    Else if (revocationId && (await isSessionRevoked(revocationId))):
//      return null;
```

#### B. Pinned HTTPS POST Helper (`src/lib/core/ssrfGuard.server.ts`) & Error-Rate Alerting Contract (`src/lib/core/errorAlerting.server.ts`)

```ts
// src/lib/core/ssrfGuard.server.ts (new export, reuses resolveSafeUrl + pinned lookup)
export interface PostPinnedHttpsJsonOptions {
  timeoutMs?: number; // default 3000ms
}

export interface PostPinnedHttpsJsonResult {
  statusCode: number;
}

/**
 * Sends a single HTTPS JSON POST request with DNS-pinned socket lookup (eliminates DNS Rebinding TOCTOU):
 * - Pre-validates `parsed.protocol === "https:"` and empty `username` / `password` BEFORE calling `resolveSafeUrl()` (zero wasted DNS lookups)
 * - Resolves and validates public IP via `resolveSafeUrl()` before opening socket
 * - Pins `{ address, family }` via `https.request({ lookup, servername, rejectUnauthorized: true })` with `Content-Type: application/json; charset=utf-8` and `Content-Length: Buffer.byteLength(payload, "utf8")`
 * - Rejects all 3xx redirects without following them
 * - Enforces strict deadline via AbortController + `req.destroy()`, ALWAYS calls `clearTimeout(timeoutId)` in `finally`, and drains/destroys response (`res.resume()`) immediately
 */
export async function postPinnedHttpsJson(
  urlString: string,
  body: Record<string, unknown>,
  options?: PostPinnedHttpsJsonOptions
): Promise<PostPinnedHttpsJsonResult>;
```

```ts
// src/lib/utils/errors.ts (new export for operational alert context)
// In SECRET_PATTERNS (order matters — assignment form BEFORE bare variable name):
//   /ERROR_ALERT_WEBHOOK_URL\s*[:=]\s*['"]?[^\s'"]+['"]?/gi,
//   /ERROR_ALERT_WEBHOOK_URL/gi,
//   /https?:\/\/(?:(?:ptb|canary)\.)?(?:discord(?:app)?\.com\/api\/webhooks|hooks\.slack\.com\/services|api\.telegram\.org\/bot)[^\s'"]*/gi,

/**
 * Redacts secrets, Bearer tokens, Cookie/Authorization headers, query secrets, emails, and IPv4
 * while preserving operational route paths (`/api/...`) and never falling back to a generic message.
 */
export function redactAlertContext(text: string): string;
```

```ts
// src/lib/core/errorAlerting.server.ts
export const ERROR_RATE_EVENTS_KEY = "alert:error-rate:events";
export const ERROR_RATE_COOLDOWN_KEY = "alert:error-rate:cooldown";
export const DEFAULT_ERROR_ALERT_THRESHOLD = 20;
export const DEFAULT_ERROR_ALERT_WINDOW_SECONDS = 300;
export const DEFAULT_ERROR_ALERT_COOLDOWN_SECONDS = 900;
export const WEBHOOK_TIMEOUT_MS = 3000;
export const MAX_IN_FLIGHT_TRACKS = 32;
export const MAX_REDIS_ZSET_ENTRIES = 10000;

export interface ErrorAlertConfig {
  threshold: number; // clamped [1, 10000]
  windowSeconds: number; // clamped [10, 86400]
  cooldownSeconds: number; // clamped [30, 86400]
  webhookUrl: string | null;
}

export interface ErrorAlertPayload {
  event: "error_rate_alert";
  service: "vikini";
  count: number;
  threshold: number;
  windowSeconds: number;
  cooldownSeconds: number;
  sampleMessage: string; // redacted via sanitizeError(err, true), truncated <= 300 chars
  sampleContext?: string; // redacted via redactAlertContext(ctx), truncated <= 300 chars (preserves /api/...)
  backend: "upstash" | "memory";
  timestamp: string; // ISO-8601
}

export interface FormattedWebhookRequest {
  targetUrl: string;
  body: Record<string, unknown>;
}

export interface TrackErrorResult {
  count: number;
  alertTriggered: boolean;
  webhookAttempted: boolean;
  webhookDelivered: boolean;
  backend: "upstash" | "memory" | "skipped";
}

export function getErrorAlertConfig(): ErrorAlertConfig;
export function formatWebhookRequest(
  rawUrl: URL,
  payload: ErrorAlertPayload
): FormattedWebhookRequest | null;
export async function trackProductionError(
  error: unknown,
  context?: string
): Promise<TrackErrorResult>;
export function createProductionErrorTracker(): (error: Error, context?: string) => void;
export function resetErrorAlertingForTests(): void;
```

- **Định dạng Webhook theo đích (`formatWebhookRequest`)**:
  - **Discord** (`discord.com` / `discordapp.com` / `ptb.discord.com` / `canary.discord.com`, path bắt đầu bằng `/api/webhooks/`): `{ targetUrl: rawUrl.toString(), body: { content: summaryText } }`.
  - **Slack** (`hooks.slack.com`): `{ targetUrl: rawUrl.toString(), body: { text: summaryText } }`.
  - **Telegram Bot API** (`api.telegram.org`, path khớp `/^\/bot[^/]+\/sendMessage$/i`): lấy `chatId = rawUrl.searchParams.get("chat_id")?.trim()`. Nếu thiếu `chatId`, ghi cảnh báo nội bộ qua `console.error("[ALERT_INTERNAL]", ...)` và trả `null` (không gửi HTTP 400). Nếu hợp lệ, xóa `chat_id` khỏi query URL và trả `{ targetUrl: cleanUrl.toString(), body: { chat_id: chatId, text: summaryText } }`.
  - **Generic JSON** (mọi host HTTPS khác): `{ targetUrl: rawUrl.toString(), body: payload }`.
- **Atomic Redis Sliding-Window + Cooldown Lua Script (`ERROR_RATE_ALERT_LUA`)**:
  - `KEYS = [ERROR_RATE_EVENTS_KEY, ERROR_RATE_COOLDOWN_KEY]`
  - Member duy nhất: `const member = `${nowMs}:${crypto.randomUUID()}``
  - `ARGV = [nowMs, windowMs, threshold, member, windowTtlSec, cooldownSec, MAX_REDIS_ZSET_ENTRIES]`
  - Thực thi nguyên tử: `ZREMRANGEBYSCORE` (xóa mục hết hạn) -> `ZADD` (thêm member duy nhất) -> `ZREMRANGEBYRANK KEYS[1] 0 -(max_entries + 1)` (khống chế trần phần tử) -> `EXPIRE` -> `ZCARD` -> nếu `count >= threshold` thì `SET KEYS[2] now EX cooldownSec NX`; chỉ trả `should_alert = 1` khi giữ được lock duy nhất.
- **Security Invariants**:
  1. **Zero-Recursion**: `errorAlerting.server.ts` KHÔNG import `logger` và KHÔNG bao giờ gọi `logger.error`; mọi dòng `[ALERT]` hoặc cảnh báo nội bộ ghi qua `console.error` (có `/* eslint-disable no-console */` phạm vi tệp). Ngoài ra `logger.ts` có cờ `isDispatchingErrorTracker` ngăn mọi tái nhập đồng bộ (ví dụ từ `src/lib/core/redis.server.ts:34`).
  2. **Zero Secret/PII Leakage & Preserved Route Diagnostics**: `sampleMessage` đi qua `sanitizeError(..., true)`; `sampleContext` đi qua `redactAlertContext(...)` để giữ nguyên đường dẫn route `/api/...` trong khi vẫn ẩn sạch secret, `ERROR_ALERT_WEBHOOK_URL=...`, Bearer, Cookie/Authorization, query token, email, và IPv4.
  3. **Zero TOCTOU DNS Rebinding & Socket Safety**: Webhook gửi duy nhất qua `postPinnedHttpsJson()` (`src/lib/core/ssrfGuard.server.ts`) — ghim trực tiếp IP công cộng + `family` + TLS `servername` + `rejectUnauthorized: true`, cấm `http:`/userinfo/3xx redirect, timeout `3000ms`, và giải phóng response stream tức thì (`res.resume()`/`res.destroy()`).
  4. **Unified Bounded Concurrency**: Chốt `if (inFlightTracks >= MAX_IN_FLIGHT_TRACKS) return { count: 0, alertTriggered: false, webhookAttempted: false, webhookDelivered: false, backend: "skipped" };` nằm trực tiếp trong `trackProductionError()` (kèm `try { inFlightTracks++; ... } finally { inFlightTracks--; }`), bảo vệ cả `createProductionErrorTracker()` lẫn `onRequestError()` dưới bão lỗi.

#### C. Next.js 16 Server Instrumentation (`src/instrumentation.ts`)

```ts
import type { Instrumentation } from "next";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ setErrorTracker }, { createProductionErrorTracker }] = await Promise.all([
      import("@/lib/utils/logger"),
      import("@/lib/core/errorAlerting.server"),
    ]);
    setErrorTracker(createProductionErrorTracker());
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { trackProductionError } = await import("@/lib/core/errorAlerting.server");
    const errorObj = err instanceof Error ? err : new Error(String(err));
    const digest =
      typeof err === "object" && err !== null && "digest" in err
        ? String((err as { digest?: unknown }).digest)
        : undefined;
    const safeContext = [
      `route=${context.routePath}`,
      `type=${context.routeType}`,
      `method=${request.method}`,
      digest ? `digest=${digest}` : null,
    ]
      .filter(Boolean)
      .join(" ");
    await trackProductionError(errorObj, safeContext);
  }
};
```

#### D. Logger Hardening (`src/lib/utils/logger.ts`)

- Thay hằng số load-time `isProduction` bằng hàm `isProductionEnv(): boolean` và `isDevelopmentEnv(): boolean`.
- Hợp nhất `logger.error(...args)` (`emitError(undefined, args)`) và `withContext(context).error(...args)` (`emitError(context, args)`) qua helper nội bộ `emitError(explicitContext: string | undefined, args: unknown[]): void`:
  - Giữ nguyên 100% đầu ra console: `console.error("[ERROR]", ...(explicitContext ? [`[${explicitContext}]`, ...args] : args))` (tương thích tuyệt đối với `src/lib/utils/logger.test.ts:105`).
  - Trích xuất lỗi từ chính `args` (KHÔNG chứa chuỗi tiền tố `"[ctx]"`):
    - Nếu trong `args` có phần tử `instanceof Error`: dùng `Error` đầu tiên đó làm `error`, và ghép `explicitContext` (nếu có) cùng các đối số còn lại (qua `safeSerializeArg` bọc `try/catch` chống circular reference) làm `context`.
    - Nếu `args` chỉ chứa chuỗi / giá trị không phải `Error` (ví dụ `withContext("api").error("String-only failure")`): tạo `new Error(safeSerializeArgs(args))` làm `error` và truyền `[${explicitContext}]` làm `context`, bảo đảm KHÔNG BAO GIỜ mất nội dung lỗi thật thành `new Error("[api]")`.
- Thêm helper `dispatchToErrorTracker(error: Error, context?: string): void` được bảo vệ bởi `isDispatchingErrorTracker`:
  - `emitError(...)` gọi `dispatchToErrorTracker(...)`.
  - `captureException(error, context)` ghi `console.error(...)` trực tiếp và gọi `dispatchToErrorTracker(error, context)` **đúng 1 lần** (sửa lỗi bắn trùng hiện hữu tại `src/lib/utils/logger.ts:166-176`).

#### E. Environment Validation Contract (`src/lib/utils/envValidation.ts` — Non-Fatal Optional Alerting)

```ts
// Non-fatal Zod 4 schemas for optional alerting vars (NEVER throw inside validateEnv() so
// production cold-start via src/lib/env.ts:20-21 can never crash due to a typo in alerting config).
const positiveIntStringSchema = z.string().regex(/^[1-9]\d*$/);

const errorAlertWebhookUrlSchema = z
  .string()
  .url()
  .refine((raw) => {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:") return false;
      if (parsed.username || parsed.password) return false;
      if (
        parsed.hostname.toLowerCase() === "api.telegram.org" &&
        /^\/bot[^/]+\/sendMessage$/i.test(parsed.pathname)
      ) {
        return Boolean(parsed.searchParams.get("chat_id")?.trim());
      }
      return true;
    } catch {
      return false;
    }
  });

function parseOptionalAlertEnv(
  envName: string,
  rawValue: string | undefined,
  schema: z.ZodType<string>,
  hint: string
): string | undefined {
  if (rawValue === undefined) return undefined;
  const result = schema.safeParse(rawValue);
  if (!result.success) {
    // SECURITY: NEVER log rawValue (could contain webhook tokens/secrets)
    envLogger.warn(`Ignoring invalid optional env var ${envName}: ${hint}`);
    return undefined;
  }
  return result.data;
}

// Called inside validateEnv() AFTER requiredEnvSchema.parse() & optionalEnvSchema.parse():
// errorAlertWebhookUrl = parseOptionalAlertEnv("ERROR_ALERT_WEBHOOK_URL", pickFirstEnv(["ERROR_ALERT_WEBHOOK_URL"]), errorAlertWebhookUrlSchema, "must be https:// without credentials (and include chat_id for Telegram sendMessage)");
// errorAlertThreshold = parseOptionalAlertEnv("ERROR_ALERT_THRESHOLD", pickFirstEnv(["ERROR_ALERT_THRESHOLD"]), positiveIntStringSchema, "must be a positive integer");
// errorAlertWindowSeconds = parseOptionalAlertEnv("ERROR_ALERT_WINDOW_SECONDS", pickFirstEnv(["ERROR_ALERT_WINDOW_SECONDS"]), positiveIntStringSchema, "must be a positive integer");
// errorAlertCooldownSeconds = parseOptionalAlertEnv("ERROR_ALERT_COOLDOWN_SECONDS", pickFirstEnv(["ERROR_ALERT_COOLDOWN_SECONDS"]), positiveIntStringSchema, "must be a positive integer");
// All 4 are typed as optional `string` fields on `ValidatedEnv`; invalid values degrade to `undefined`.
```

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 — Mở rộng type JWT & hoàn thiện primitives thu hồi phiên trong `authRevocation.ts`**:
  - Cập nhật `src/types/next-auth.d.ts` thêm `sessionId?: string` vào `JWT`.
  - Cập nhật `src/lib/features/auth/authRevocation.ts` thêm `SESSION_REVOCATION_MIN_TTL`, `SESSION_REVOCATION_KEY_PREFIX`, `computeSessionRevocationTtl`, `revokeSessionJti`, `isSessionRevoked`.
  - Bổ sung unit test trong `src/lib/features/auth/authRevocation.test.ts` (happy path, TTL clamp `[60, AUTH_VERSION_TTL]`, fallback khi thiếu `exp`, Upstash trả `1` và `"1"`, jti rỗng, Redis unavailable/throws).
- [x] **Bước 2 — Nâng cấp `__Host-` cookie, gắn `sessionId`/`jti`, thêm `events.signOut`, và fail-closed `jwt()` trong `auth.ts`**:
  - Đổi `cookies.sessionToken.name` tại `src/lib/features/auth/auth.ts:36` sang `__Host-next-auth.session-token` trong production (xác nhận không có `domain`, có `path: "/"`, `secure: process.env.NODE_ENV === "production"`, `httpOnly: true`, `sameSite: "lax"`).
  - Trong `callbacks.jwt`: khi `if (user)`, khởi tạo `token.sessionId` (ưu tiên `token.sessionId` -> `token.jti` -> `crypto.randomUUID()`) và đảm bảo `token.jti` có giá trị; trên request tiếp theo, bỏ qua nếu `token.blocked || token.removed`, chạy song song `isSessionRevoked(revocationId)` + `getAuthVersion(userId)` và trả về `null` nếu phiên đã bị thu hồi.
  - Thêm `events.signOut` gọi `revokeSessionJti(revocationId, exp)` mà không gọi `bumpAuthVersion`.
  - Cập nhật & mở rộng `src/lib/features/auth/auth.test.ts` (nhớ narrow `expect(result).not.toBeNull()` trước khi đọc `result.rank` / `result.rankRefreshedAt` tại `src/lib/features/auth/auth.test.ts:147,166` sau khi mở rộng kiểu trả về `jwt` thành `Record<string, unknown> | null`).
- [x] **Bước 3 — Gia cố `errors.ts`, `envValidation.ts`, `logger.ts`, và `ssrfGuard.server.ts`**:
  - Cập nhật `src/lib/utils/errors.ts`: thêm `/ERROR_ALERT_WEBHOOK_URL\s*[:=]\s*['"]?[^\s'"]+['"]?/gi` trước `/ERROR_ALERT_WEBHOOK_URL/gi` cùng pattern `https?:\/\/(?:(?:ptb|canary)\.)?` ẩn URL webhook Discord/Slack/Telegram vào `SECRET_PATTERNS`, xuất `redactAlertContext(text: string): string` (bảo toàn `/api/...`, ẩn secret/email/IP/Cookie/Authorization/query secret), và cập nhật `src/lib/utils/errors.test.ts`.
  - Cập nhật `src/lib/utils/envValidation.ts`: xác thực không gây crash bằng `.safeParse()` (mục 6E) cho 4 biến tùy chọn (`errorAlertWebhookUrl`, `errorAlertThreshold`, `errorAlertWindowSeconds`, `errorAlertCooldownSeconds`); khi sai định dạng ghi `envLogger.warn` (KHÔNG in raw URL/token) và gán `undefined` trên `ValidatedEnv`; cập nhật `src/lib/utils/envValidation.test.ts`.
  - Cập nhật `src/lib/utils/logger.ts`: động `isProductionEnv()`, hợp nhất `logger.error` + `withContext(ctx).error` qua `emitError(explicitContext, args)`, khóa `isDispatchingErrorTracker`, sửa double-fire `captureException`, và cập nhật `src/lib/utils/logger.test.ts`.
  - Cập nhật `src/lib/core/ssrfGuard.server.ts`: thêm `postPinnedHttpsJson()` tiền kiểm tra `https:` + không userinfo TRƯỚC `resolveSafeUrl()`, dùng `node:https` ghim `address`/`family`/`servername` + `rejectUnauthorized: true`, header `Content-Type: application/json; charset=utf-8` & `Content-Length: Buffer.byteLength(payload, "utf8")`, từ chối 3xx redirect, timeout chặt có `clearTimeout(timeoutId)` trong `finally`, và `res.resume()`/`res.destroy()`; mở rộng `src/lib/core/ssrfGuard.server.test.ts`.
- [x] **Bước 4 — Xây dựng `src/lib/core/errorAlerting.server.ts` và co-located tests**:
  - Triển khai sliding-window Lua script 1-RTT (`ERROR_RATE_ALERT_LUA` với member `${nowMs}:${crypto.randomUUID()}` và `ZREMRANGEBYRANK` cap `10000`) + khóa cooldown `alert:error-rate:cooldown` trên Upstash Redis, fallback in-memory có trần dung lượng, chốt đồng thời `MAX_IN_FLIGHT_TRACKS` ngay trong `trackProductionError()`, redaction (`sanitizeError(..., true)` cho `sampleMessage`, `redactAlertContext(...)` cho `sampleContext`), `formatWebhookRequest()` hỗ trợ Discord / Slack / Telegram (`sendMessage` + `chat_id`) / Generic JSON gửi qua `postPinnedHttpsJson()`, và `resetErrorAlertingForTests()`.
  - Viết đầy đủ `src/lib/core/errorAlerting.server.test.ts` (không dùng real `setTimeout`/`setInterval` theo `AF-07`).
- [x] **Bước 5 — Tạo `src/instrumentation.ts` và `src/instrumentation.test.ts`**:
  - Triển khai `register()` và `onRequestError` đều bọc trực tiếp trong `if (process.env.NEXT_RUNTIME === "nodejs" ...)` (Edge DCE), đăng ký `setErrorTracker(createProductionErrorTracker())`, và chỉ truyền `routePath`/`routeType`/`method`/`digest` (không raw headers/query).
  - Viết đầy đủ `src/instrumentation.test.ts`.
- [x] **Bước 6 — Xác minh toàn diện & cập nhật tài liệu**:
  - Chạy bộ kiểm tra `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
  - Chạy kiểm tra build `npm run build` để chắc chắn Next.js 16 biên dịch sạch `src/instrumentation.ts` cho cả Node.js và Edge runtime.
  - Xoay vòng mục cũ trong `docs/CHANGELOG.md` sang `docs/archive/CHANGELOG-legacy.md` (giữ `< 35,000` bytes và bảo toàn số heading `## `), thêm mục changelog mới, chạy `node scripts/sync-plans-index.mjs`, và chạy lại `npm run verify`.

---

#### Test Contract

| ID          | Surface                                                                                                                                                    | Input / Precondition                                                                                                                                                                                                                                                              | Expected Output / Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Boundary & Failure Modes                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-SEC-01` | `authRevocation.ts` (`computeSessionRevocationTtl`, `revokeSessionJti`, `isSessionRevoked`)                                                                | `jti = "sid-1"`, `exp = nowSec + 3600`                                                                                                                                                                                                                                            | `r.setex("auth:revoked:jti:sid-1", 3600, "1")`; `isSessionRevoked("sid-1")` trả `true` với cả Redis return `1` (number) lẫn `"1"` (string)                                                                                                                                                                                                                                                                                                                                                                                                                             | `exp` đã quá hạn (`nowSec - 100`) -> clamp về `60`; `exp` vượt 31 ngày -> clamp về `AUTH_VERSION_TTL`; `exp = undefined` / `NaN` -> `AUTH_VERSION_TTL`; `jti = "   "` -> no-op / `false`; Redis `null` hoặc throw -> không throw, `isSessionRevoked` trả `false`                                                                                                                                                                                |
| `TC-SEC-02` | `auth.ts` (initial sign-in `jwt` + `events.signOut` + subsequent `jwt`)                                                                                    | (a) Initial sign-in không có `jti`; (b) Sign-out với `{ token: { sessionId: "sid-A", jti: "rotated-jti", exp } }`; (c) Request tiếp theo mang `sessionId: "sid-A"` (dù `jti` đã đổi); (d) Thiết bị B mang `sessionId: "sid-B"`                                                    | (a) Gán `sessionId` UUID ngẫu nhiên & `jti`; (b) Gọi `revokeSessionJti("sid-A", exp)`, KHÔNG gọi `bumpAuthVersion`; (c) `jwt()` trả `null` và không gọi DB refresh; (d) Thiết bị B vẫn trả token hợp lệ                                                                                                                                                                                                                                                                                                                                                                | `events.signOut` nhận `{ session }` (non-JWT) hoặc `{ token: null }` hoặc không có `sessionId`/`jti` -> no-op an toàn; token `blocked: true` / `removed: true` giữ nguyên sentinel cho `useAuthGate`                                                                                                                                                                                                                                            |
| `TC-SEC-03` | `auth.ts` (`cookies.sessionToken`)                                                                                                                         | Load config khi `NODE_ENV="production"` vs `NODE_ENV="test"`                                                                                                                                                                                                                      | Production: `name === "__Host-next-auth.session-token"`, `options` có `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure: true`, và `!("domain" in options)`; Non-prod: `name === "next-auth.session-token"`, `secure: false`                                                                                                                                                                                                                                                                                                                                   | Không được rò rỉ thuộc tính `domain` trong production (RFC 6265bis)                                                                                                                                                                                                                                                                                                                                                                             |
| `TC-SEC-04` | `errors.ts` (`sanitizeError`, `redactAlertContext`) & `envValidation.ts` (`validateEnv`)                                                                   | Lỗi chứa `ERROR_ALERT_WEBHOOK_URL=https://alerts.example/hook/secret`, tên biến `ERROR_ALERT_WEBHOOK_URL`, URL Discord (`ptb`/`canary`/`http://` gõ nhầm)/Slack/Telegram; context chứa `route=/api/chat-stream/route` kèm email/IP/Bearer/Cookie; env có/không có `ERROR_ALERT_*` | `sanitizeError(..., true)` thay toàn bộ cặp `ERROR_ALERT_WEBHOOK_URL=...` và URL Discord/Slack/Telegram bằng `[REDACTED]`; `redactAlertContext()` giữ nguyên `/api/chat-stream/route` nhưng ẩn sạch secret/email/IP/Cookie/Authorization; `validateEnv()` chấp nhận `https://` hợp lệ (kèm `chat_id` cho Telegram) & số nguyên dương, bỏ qua chuỗi rỗng, và với giá trị sai (`http://`, userinfo, Telegram thiếu `chat_id`, `0`/`-1`/`abc`) thì **KHÔNG throw**, ghi `envLogger.warn` (không chứa raw URL/token), và trả `undefined` cho trường đó trên `ValidatedEnv` | Không làm vỡ 100% test `sanitizeError` & `validateEnv` hiện hữu; lỗi gõ nhầm biến cảnh báo tùy chọn không bao giờ đánh sập `validateEnv()`                                                                                                                                                                                                                                                                                                      |
| `TC-SEC-05` | `logger.ts` (`setErrorTracker`, `logger.error`, `withContext`, `captureException`)                                                                         | Stub `NODE_ENV="production"`, đăng ký tracker mock                                                                                                                                                                                                                                | (a) `withContext("api").error("Failed", new Error("boom"))` truyền `Error("boom")` + context chứa `[api]` và `Failed`; (b) `withContext("api").error("String-only failure")` truyền `Error("String-only failure")` (KHÔNG phải `Error("[api]")`) + context `"[api]"`; (c) `captureException(err, "ctx")` gọi tracker **đúng 1 lần**                                                                                                                                                                                                                                    | Giữ nguyên `console.error("[ERROR]", "[/api/test]", "Error message")`; tracker gọi đệ quy `logger.error(...)` -> bị chặn bởi `isDispatchingErrorTracker`; `NODE_ENV !== "production"` -> không gọi tracker; đối số circular -> không ném lỗi                                                                                                                                                                                                    |
| `TC-SEC-06` | `ssrfGuard.server.ts` (`postPinnedHttpsJson`) & `errorAlerting.server.ts` (`trackProductionError`, `formatWebhookRequest`, `createProductionErrorTracker`) | N lỗi vượt `ERROR_ALERT_THRESHOLD` trong `windowSeconds`; test 4 đích webhook (Discord, Slack, Telegram `sendMessage?chat_id=...`, Generic JSON)                                                                                                                                  | Redis `eval` nhận 2 keys + 7 args (kèm member `${nowMs}:${uuid}` & `MAX_REDIS_ZSET_ENTRIES`); khi `should_alert === 1`, phát 1 log `[ALERT]` giữ nguyên route path `/api/...` trong `sampleContext` và gọi `postPinnedHttpsJson` với IP ghim + TLS `servername` + payload đúng chuẩn đích (Telegram strip `chat_id` khỏi query sang body `{ chat_id, text }`); các lỗi tiếp theo trong `cooldownSeconds` có `alertTriggered: false`                                                                                                                                    | `inFlightTracks >= MAX_IN_FLIGHT_TRACKS` trong `trackProductionError()` trả `backend: "skipped"`; fallback in-memory khi `getSharedRedis() === null` hoặc `eval` lỗi; `postPinnedHttpsJson` chặn `http://`, userinfo, loopback/private IP/metadata, 3xx redirect, dọn socket `res.resume()`/`res.destroy()`; Telegram thiếu `chat_id` -> skip an toàn; lỗi mạng/timeout/HTTP 500 -> catch nội bộ, ghi `console.error`, KHÔNG gọi `logger.error` |
| `TC-SEC-07` | `src/instrumentation.ts` (`register`, `onRequestError`)                                                                                                    | Gọi `register()` với `NEXT_RUNTIME="nodejs"` vs `"edge"`; gọi `onRequestError(err, req, ctx)`                                                                                                                                                                                     | `nodejs`: đăng ký `errorTracker` vào `logger`; `edge`: bỏ qua không import server module; `onRequestError` trong `if (NEXT_RUNTIME === "nodejs" && NODE_ENV === "production")` gọi và `await trackProductionError` với chỉ `routePath`/`routeType`/`method`/`digest`                                                                                                                                                                                                                                                                                                   | Không truyền `request.headers` (chứa Cookie/Authorization) hay `request.path` (có thể chứa query token) vào `trackProductionError`; bỏ qua khi `NODE_ENV !== "production"` hoặc `NEXT_RUNTIME !== "nodejs"`                                                                                                                                                                                                                                     |

---

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

##### 1. Targeted Co-Located Unit Tests (PowerShell 5.1)

```powershell
npx vitest run --reporter=dot src/lib/features/auth/authRevocation.test.ts src/lib/features/auth/auth.test.ts src/lib/features/auth/getUserId.test.ts src/lib/features/auth/requireApprovedUser.test.ts src/app/features/chat/components/hooks/useAuthGate.test.ts src/app/api/admin/users/route.test.ts src/lib/core/ssrfGuard.server.test.ts src/lib/core/errorAlerting.server.test.ts src/instrumentation.test.ts src/lib/utils/logger.test.ts src/lib/utils/errors.test.ts src/lib/utils/envValidation.test.ts tests/architecture/fitness.test.ts
```

##### 2. Wiring Probes (Positive Verification)

- **WP-01 (Single-Session Logout End-to-End Wiring)**: Xác nhận `auth.ts` import `isSessionRevoked` và `revokeSessionJti` từ `authRevocation.ts`; `events.signOut` gọi `revokeSessionJti(sessionId, exp)` (0 lời gọi `bumpAuthVersion`); `callbacks.jwt` gọi `isSessionRevoked` và trả về `null` khi bị thu hồi.
- **WP-02 (`__Host-` Cookie Prefix Wiring)**: Xác nhận khi load `src/lib/features/auth/auth.ts` với `NODE_ENV="production"`, `cookies.sessionToken.name === "__Host-next-auth.session-token"` và `options` đáp ứng đầy đủ 4 thuộc tính RFC 6265bis (`secure: true`, `path: "/"`, `httpOnly: true`, không có `domain`).
- **WP-03 (Instrumentation -> Logger -> Error Alerting -> Pinned HTTPS Wiring)**: Gọi `await register()` trong `src/instrumentation.test.ts` với `NEXT_RUNTIME="nodejs"` -> xác nhận `getErrorTracker()` khác `null` -> kích hoạt `logger.withContext("POST /api/chat-stream").error("db fail")` ở `NODE_ENV="production"` -> xác nhận chuỗi gọi dẫn tới `trackProductionError` với `Error("db fail")`, bảo toàn `/api/chat-stream` trong `sampleContext`, và gọi `postPinnedHttpsJson()` ghim IP.
- **WP-04 (Architecture Fitness & Next.js Build)**: `tests/architecture/fitness.test.ts` đạt `0` vi phạm cho toàn bộ `AF-01..AF-07`; `npm run build` biên dịch thành công `src/instrumentation.ts` không cảnh báo Edge incompatibility.

##### 3. Negative Probes (Adversarial / Failure Verification)

- **NP-01 (Rotated `jti` Replay Attack)**: Giả lập phiên đăng nhập nhận `sessionId: "S1", jti: "J1"`; phiên được NextAuth làm mới sang `sessionId: "S1", jti: "J2"`; người dùng đăng xuất với `(S1, J2)`; kẻ tấn công gửi lại cookie cũ `(S1, J1)` -> xác nhận `callbacks.jwt` vẫn phát hiện `isSessionRevoked("S1") === true` và trả `null`!
- **NP-02 (Cross-Device Non-Disruption)**: Phiên A (`sessionId: "S1"`) đăng xuất -> xác nhận phiên B (`sessionId: "S2"`) cùng `userId` vẫn đi qua `callbacks.jwt` bình thường, `bumpAuthVersion` không bị gọi.
- **NP-03 (SSRF, DNS Rebinding TOCTOU, Redirect & HTTP Webhook Rejection)**: Cấu hình `ERROR_ALERT_WEBHOOK_URL` trỏ tới `http://example.com/hook`, `https://127.0.0.1/hook`, `https://169.254.169.254/latest/meta-data/`, `https://user:pass@hooks.slack.com/...`, hoặc endpoint trả `302 Location: https://127.0.0.1/` -> xác nhận `postPinnedHttpsJson()` chặn tuyệt đối (ghim IP qua `lookup` chống DNS rebinding, không follow 3xx, dọn socket).
- **NP-04 (Webhook Failure / Error-Tracker Recursion Bomb & Concurrency Cap)**: Mock `postPinnedHttpsJson` reject và `getSharedRedis()` gọi `logger.error` -> xác nhận không xảy ra vòng lặp vô hạn (`errorTracker` không bị gọi đệ quy), process không crash, không có unhandled rejection; khi vượt `MAX_IN_FLIGHT_TRACKS` trong `trackProductionError()`, trả `backend: "skipped"`.
- **NP-05 (Secret, Generic Webhook Assignment & Header PII Redaction)**: Truyền lỗi chứa `ERROR_ALERT_WEBHOOK_URL=https://alerts.example/hook/secret-xyz`, URL `https://discord.com/api/webhooks/123/secretToken`, `GEMINI_API_KEY`, và `onRequestError` kèm header `cookie: __Host-next-auth.session-token=secret` + `path: /api/x?token=abc` -> xác nhận cả `[ALERT]` log lẫn body webhook hoàn toàn không chứa secret, URL webhook bí mật, cookie, hay query token, trong khi vẫn giữ rõ `route=/api/x` trong `sampleContext`.

##### 4. Full Repository Verification Gate (PowerShell 5.1)

```powershell
npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand; npm run build
```

---

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| #   | Adversarial Timeline / Risk Scenario                                                                                                                                                                                         | Impact                                                                            | Technical Control & Mitigation                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Tấn công phát lại cookie cũ trước lần refresh (`jti` rotation bypass)**: `node_modules/@auth/core/jwt.js:59` tạo `jti` mới mỗi lượt `GET /api/auth/session`; kẻ tấn công giữ cookie `J1`, nạn nhân signOut với `J2`.       | Cao — kẻ tấn công giữ phiên sau khi nạn nhân đã đăng xuất.                        | Lưu `token.sessionId = crypto.randomUUID()` ổn định tại lúc sign-in đầu tiên (không bị `jwt.encode()` ghi đè). Cả `events.signOut` và `callbacks.jwt` khóa/tra cứu theo `resolveSessionRevocationId(token)` (`sessionId` trước, fallback `jti`).                                                                                                                                                                                                                                    |
| 2   | **Vòng lặp đệ quy vô hạn khi Redis hoặc Webhook sự cố**: `logger.error` -> `errorTracker` -> `getSharedRedis()` lỗi -> `redisLogger.error` -> `logger.error` (hoặc webhook fail -> `logger.error`).                          | Nghiêm trọng — stack overflow / cạn kiệt kết nối serverless / bão yêu cầu.        | 3 lớp chặn độc lập: (1) `errorAlerting.server.ts` không import `logger` và chỉ dùng `console.error`; (2) `logger.ts` đặt cờ đồng bộ `isDispatchingErrorTracker`; (3) `trackProductionError()` bọc toàn bộ bằng `try/catch` và chặn `MAX_IN_FLIGHT_TRACKS = 32` cho cả `logger` lẫn `onRequestError`.                                                                                                                                                                                |
| 3   | **Gây `AF-05` value-import cycle trong `src/lib/**`hoặc kéo module Node.js vào Edge bundle**:`logger.ts`import`errorAlerting.server.ts`hoặc`src/instrumentation.ts`để dynamic import ngoài nhánh`NEXT_RUNTIME === "nodejs"`. | Trung bình — vỡ `tests/architecture/fitness.test.ts` hoặc lỗi `next build`.       | Đảo chiều phụ thuộc (DI) qua `setErrorTracker()` đã có sẵn trong `logger.ts`; cả `register()` lẫn `onRequestError()` trong `src/instrumentation.ts` bọc toàn bộ thân trong `if (process.env.NEXT_RUNTIME === "nodejs" ...)` cho Edge DCE.                                                                                                                                                                                                                                           |
| 4   | **Rò rỉ bí mật / PII hoặc DNS Rebinding TOCTOU SSRF qua `ERROR_ALERT_WEBHOOK_URL`**: Thông báo lỗi chứa API key / URL webhook generic, hoặc DNS TTL=0 trỏ sang `169.254.169.254` sau bước kiểm tra DNS.                      | Cao — lộ thông tin nhạy cảm / SSRF.                                               | `sampleMessage` qua `sanitizeError(..., true)` (đã bổ sung `ERROR_ALERT_WEBHOOK_URL=...` trước tên biến + URL Discord/Slack/Telegram), `sampleContext` qua `redactAlertContext(...)` (bảo toàn `/api/...` nhưng ẩn secret/PII); `onRequestError` bỏ hoàn toàn `request.headers` và `request.path`; webhook gửi duy nhất qua `postPinnedHttpsJson()` (`src/lib/core/ssrfGuard.server.ts`) ghim IP + SNI + `rejectUnauthorized: true`, cấm 3xx, timeout `3000ms`, dọn socket tức thì. |
| 5   | **Bão cảnh báo (Alert Fatigue), phình ZSET, hoặc mất cảnh báo khi Redis chết**: 1.000 lỗi/phút bắn 1.000 webhook, tràn ZSET, hoặc Upstash Redis mất kết nối khiến mù vận hành.                                               | Trung bình — bị Discord/Slack/Telegram rate-limit hoặc mù vận hành khi Redis lỗi. | Lua script 1-RTT dùng member `${nowMs}:${uuid}` + `ZREMRANGEBYRANK` cap `10000` + `SET alert:error-rate:cooldown ... EX cooldown NX` bảo đảm tối đa 1 cảnh báo / cửa sổ cooldown trên toàn cụm serverless; fallback in-memory sliding window có chặn kích thước vẫn phát `[ALERT]` khi Redis không phản hồi.                                                                                                                                                                        |
| 6   | **Đăng nhập lại 1 lần trên production khi đổi cookie sang `__Host-`**: Toàn bộ cookie `__Secure-next-auth.session-token` hiện hữu không thể giải mã bằng salt mới `__Host-next-auth.session-token`.                          | Thấp (đã dự kiến) — người dùng cần nhấn Đăng nhập Google 1 lần sau deploy.        | Hành vi bảo mật chủ đích; mọi client shell (`useAuthGate`, `ImageGenStudio`, `NovelcrafterStudioApp`, `PromptStudioApp`) đều tự điều hướng sạch sang `/auth/signin` mà không gây lỗi kẹt trạng thái. Ghi rõ trong `docs/CHANGELOG.md` để vận hành nắm được.                                                                                                                                                                                                                         |
| 7   | **Redis gián đoạn tạm thời làm khóa toàn bộ người dùng**: Nếu `isSessionRevoked()` fail-closed khi Redis lỗi, 100% người dùng hợp lệ bị đá khỏi phiên.                                                                       | Cao — gián đoạn dịch vụ toàn hệ thống.                                            | `isSessionRevoked()` trả `false` và ghi `log.error` khi Redis không cấu hình hoặc lỗi mạng (đồng bộ hành vi `getAuthVersion()` tại `src/lib/features/auth/authRevocation.ts:61-64`); khi Redis hồi phục, thu hồi phiên hoạt động ngay lập tức.                                                                                                                                                                                                                                      |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Mode**: Primary Architecture Review (`CRITIC_REQUIRED: yes`)
- **Prior Findings Check**: N/A (Lượt kiểm duyệt đầu tiên — Revision 1).
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-security-session-and-error-alerting.md` -> `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (5 guarded files).
  - `node scripts/verify-docs.mjs --strict-shorthand` -> `PASS` (60 files, `docs/CHANGELOG.md` = `34,420` bytes < `35,000` bytes).
  - `npx vitest run --reporter=dot src/lib/features/auth/auth.test.ts src/lib/features/auth/authRevocation.test.ts src/lib/utils/logger.test.ts src/lib/utils/errors.test.ts src/lib/utils/envValidation.test.ts tests/architecture/fitness.test.ts` -> `PASS` (`6` test files, `72` tests passed).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                                                      | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                               | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ---------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/core/ssrfGuard.server.ts:94-98,192-259`                                                                                                                                                               | `[SRC]` `resolveSafeUrl` trả về `{ url, address, family }` để ghim IP (`performPinnedRequest` dùng `https.request` + `lookup: pinnedLookup` + TLS `servername`), nhưng kế hoạch (dòng `28,145,312,401,425`) gọi `resolveSafeUrl` rồi bỏ qua `{ address, family }` để gọi `fetch(url, ...)`                                                                                                                                                               | **Lỗ hổng TOCTOU DNS Rebinding & rò rỉ socket**: `fetch` (undici) tự phân giải DNS lần thứ hai độc lập với `resolveSafeUrl`, cho phép DNS TTL=0 rebind sang `127.0.0.1`/`169.254.169.254` giữa bước kiểm tra và bước gửi. Phải gửi HTTPS POST bằng `node:https` ghim `resolved.address` + `resolved.family` + TLS `servername` (tái sử dụng hoặc xuất helper `postPinnedHttpsJson` từ `ssrfGuard.server.ts`), từ chối mọi 3xx không follow redirect, enforce timeout qua `AbortSignal`/`req.destroy`, và gọi `res.resume()`/`res.destroy()` ngay sau khi đọc status.                                                                                                                                                                                                                                   |
| 2   | `DEFECT`         | `[MAJOR]` | `src/lib/utils/errors.ts:233-235,248,270-273`                                                                                                                                                                  | `[SRC]` `sanitizeError` thay mọi `/[^\s]+` thành `/[path]`, chuỗi 20+ ký tự alphanumeric thành `[id]`, và ép về `"An error occurred. Please try again later."` khi `sanitizationRatio < 0.5`; trong khi `[SRC]` `src/app/api/chat-stream/route.ts:20` (`withContext("POST /api/chat-stream")`), `src/app/api/conversations/[id]/branch/route.ts:14`, và `onRequestError` (dòng `341`: `route=${context.routePath}`) đều chứa route path bắt đầu bằng `/` | **Phá hủy hoàn toàn `sampleContext` trong cảnh báo sản xuất**: Kế hoạch (dòng `285`) dùng `sanitizeError(new Error(ctx), true)` cho `sampleContext`. Với `route=/api/chat-stream/route type=route method=POST` hay `["[POST /api/chat-stream]","Failed"]`, regex `/\/[^\s]+/g` xóa sạch route path thành `/[path]` và làm `sanitizationRatio < 0.5` khiến toàn bộ `sampleContext` rơi về câu thông báo chung, làm mù ngữ cảnh sự cố. Cần xuất helper riêng từ `errors.ts` (dựa trên `redactSecretsOnly` + ẩn email/IP/cookie/Bearer, KHÔNG chạy regex xóa đường dẫn `/...` và KHÔNG fallback câu chung) để lọc `sampleContext`.                                                                                                                                                                        |
| 3   | `DEFECT`         | `[MAJOR]` | `src/lib/utils/errors.ts:165-169,175-187`                                                                                                                                                                      | `[SRC]` `SECRET_PATTERNS` chỉ redact `*_KEY=...`, `*_SECRET=...`, `*_TOKEN=...`, KHÔNG có pattern `ERROR_ALERT_WEBHOOK_URL=...`; đồng thời kế hoạch nhắc Telegram ở 7 vị trí (`errors.ts` redaction, dòng `31,156,157,311,376,399,444`) nhưng `formatWebhookBody` (dòng `145,299,401`) chỉ hỗ trợ Discord (`{ content }`), Slack (`{ text }`), và Generic JSON                                                                                           | **Hai lỗ hổng hợp đồng webhook & redaction**: (a) Nếu `ERROR_ALERT_WEBHOOK_URL` là endpoint generic chứa token trong path/query (`ERROR_ALERT_WEBHOOK_URL=https://alerts.example/hook/secret`), chỉ thêm `/ERROR_ALERT_WEBHOOK_URL/gi` sẽ chỉ ẩn tên biến và làm lộ nguyên URL bí mật trong nhánh `redactSecretsOnly` (4xx `AppError`) — phải thêm `/ERROR_ALERT_WEBHOOK_URL\s*[:=]\s*['"]?[^\s'"]+['"]?/gi` trước `/ERROR_ALERT_WEBHOOK_URL/gi`. (b) Telegram Bot API (`https://api.telegram.org/bot<TOKEN>/sendMessage`) yêu cầu `{ chat_id, text }` và trả HTTP 400 nếu nhận Generic JSON không có `text` — cần hoặc hỗ trợ rõ Telegram trong `formatWebhookBody` (đọc `chat_id` từ query/env) hoặc tuyên bố rõ Telegram Bot API thuộc Out of Scope (chỉ giữ redaction phòng vệ trong `errors.ts`). |
| 4   | `DEFECT`         | `[MAJOR]` | `src/lib/utils/logger.ts:116-124,135-142`                                                                                                                                                                      | `[SRC]` `withContext(ctx).error(...args)` gọi `logger.error(\`[${ctx}]\`, ...args)`; nhiều call site thực tế truyền lỗi dạng chuỗi không có object `Error` (`[SRC]` `src/lib/core/contextCache.ts:190`, `src/lib/core/rankConfigs.ts:280`, `src/lib/features/byok/byokVault.server.ts:81`)                                                                                                                                                               | **Mất nội dung lỗi thật khi gọi `withContext(ctx).error("message")` không kèm `Error`**: Thiết kế `extractErrorAndContext` (dòng `355-357`) chỉ tìm `Error` đầu tiên trong `args`, nên khi không có `Error`, phần tử `args[0]` vẫn là `"[ctx]"`, khiến `errorTracker` nhận `new Error("[ctx]")` thay vì thông điệp lỗi thật. Cần tách helper nội bộ `emitError(explicitContext, args)` được gọi bởi cả `logger.error` (`undefined`) và `withContext(ctx).error` (`ctx`), giữ nguyên định dạng `console.error("[ERROR]", ...)` (tương thích 100% `logger.test.ts:105`) và bổ sung case `withContext("api").error("String-only failure")` vào `TC-SEC-05`.                                                                                                                                               |
| 5   | `DEFECT`         | `[MINOR]` | `src/instrumentation.ts` (sketch dòng `330-349`) & `src/lib/core/errorAlerting.server.ts` (dòng `268,295,313`)                                                                                                 | `[SRC]` `node_modules/next/dist/docs/app/guides/instrumentation.md:74-84` bọc dynamic `import()` trực tiếp trong khối `if (process.env.NEXT_RUNTIME === "nodejs") { ... }`; `TrackErrorResult.backend` đã có `"skipped"` nhưng dòng `313` chỉ đặt chặn `MAX_IN_FLIGHT_TRACKS` trong `createProductionErrorTracker()`                                                                                                                                     | **Đồng nhất giới hạn đồng thời & an toàn tree-shaking Edge**: Đưa chốt `inFlightTracks >= MAX_IN_FLIGHT_TRACKS` (kèm `try/finally` giảm biến đếm) vào ngay trong `trackProductionError()` để bảo vệ cả `onRequestError()` khi có bão request lỗi; đồng thời bọc thân `onRequestError` trong `if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") { ... }` thay vì early-return để bảo đảm Webpack/Turbopack loại bỏ sạch import server khỏi Edge bundle. Bổ sung rõ member ZSET duy nhất `${nowMs}:${crypto.randomUUID()}` và giới hạn kích thước ZSET (`ZREMRANGEBYRANK`) trong `ERROR_RATE_ALERT_LUA`.                                                                                                                                                               |
| 6   | `DEFECT`         | `[MINOR]` | `src/lib/utils/envValidation.ts:38-107,151-189`                                                                                                                                                                | `[SRC]` `optionalEnvSchema` chạy `.parse()` trực tiếp trong `validateEnv()` (gây fail-fast production tại `src/lib/env.ts:20-21`) và mọi biến số tùy chọn trong `ValidatedEnv` đều có kiểu `string`                                                                                                                                                                                                                                                      | **Thiếu đặc tả Zod 4 schema trong mục 6**: Cần chốt rõ trong Section 6 schema Zod 4 cho `errorAlertWebhookUrl` (kiểm tra `https:` và `!u.username && !u.password` khớp với `errorAlerting.server.ts`) và 3 biến số nguyên dương (`z.string().regex(/^[1-9]\d*$/)`, tránh bẫy `z.coerce.number()` với `undefined`), đồng thời cập nhật interface `ValidatedEnv`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 7   | `RISK_DISMISSED` | `N/A`     | `node_modules/@auth/core/index.d.ts:331`, `node_modules/@auth/core/jwt.js:55-60`, `node_modules/@auth/core/lib/actions/session.js:34,54-56`, `tests/architecture/architectureRules.ts:224-240,425-446,519-666` | `[SRC]` Xác minh trực tiếp kiểu `Awaitable<JWT \| null>`, hành vi `sessionStore.clean()` khi `jwt()` trả `null`, bảo toàn trường custom `token.sessionId` qua `new EncryptJWT(token)` dù `jti` bị ghi đè, điều kiện RFC 6265bis cho `__Host-` kèm HSTS (`next.config.ts:51-52`), và đồ thị import không chu trình / không vi phạm `AF-01..AF-07`                                                                                                         | **Phần Auth Single-Session Revocation, `__Host-` cookie & ranh giới kiến trúc hợp lệ**: Thiết kế `sessionId` bất biến chống bypass quay vòng `jti`, fail-closed `null` đồng bộ trên cả server callers (`getUserId`/`requireApprovedUser`) lẫn 8 client `useSession()` callers, và đảm bảo `0` vi phạm `AF-01..AF-07`. Lưu ý nhỏ khi thực thi `auth.test.ts:147,166`: cần narrow `expect(result).not.toBeNull()` do kiểu trả về mở rộng thành `Record<string, unknown> \| null`.                                                                                                                                                                                                                                                                                                                        |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: `PASS với điều kiện` — `callbacks.jwt` trả `null` khớp `@auth/core/index.d.ts:331`; `src/instrumentation.ts` cần bọc thân `onRequestError` trong `if (process.env.NEXT_RUNTIME === "nodejs" && ...)` để chắc chắn không rò rỉ module `node:*` vào Edge build (Finding #5), và chốt Zod 4 schema trong `envValidation.ts` (Finding #6).
- **S2 (Lifecycle & Concurrency)**: `FAIL (MAJOR)` — (1) `resolveSafeUrl` + unpinned `fetch` tạo cửa sổ TOCTOU DNS rebinding và thiếu hủy response stream (Finding #1); (2) `onRequestError` gọi trực tiếp `trackProductionError` nên bỏ qua ngưỡng `MAX_IN_FLIGHT_TRACKS` nếu chỉ chặn ở `createProductionErrorTracker` (Finding #5).
- **S3 (DB / Redis State)**: `PASS với lưu ý` — Không đổi schema Supabase; Redis `auth:revoked:jti:<id>` xử lý đúng Upstash auto-deserialization (`1` và `"1"`) và degrade an toàn khi Redis lỗi; Lua script `ERROR_RATE_ALERT_LUA` cần quy định rõ member duy nhất `${nowMs}:${crypto.randomUUID()}` và giới hạn kích thước ZSET (Finding #5).
- **S4 (Client/Server State & Logger)**: `FAIL (MAJOR)` — (1) `sanitizeError(new Error(ctx), true)` xóa sạch route path `/api/...` trong `sampleContext` (Finding #2); (2) `withContext(ctx).error("string")` không có object `Error` sẽ lấy nhầm `"[ctx]"` làm `Error.message` (Finding #4); (3) Hợp đồng webhook Telegram chưa nhất quán giữa redaction và `formatWebhookBody` (Finding #3).
- **S5 (Security & Redaction)**: `FAIL (MAJOR)` — (1) DNS Rebinding TOCTOU khi dùng `fetch` không ghim IP (Finding #1); (2) Thiếu pattern `ERROR_ALERT_WEBHOOK_URL\s*[:=]\s*...` khiến generic webhook URL chứa secret có thể lọt qua `redactSecretsOnly` (Finding #3).
- **S6 (Governance Caps)**: `PASS` — Không chỉnh sửa `.agents/**` hay `**/AGENTS.md`; đã có phương án xoay vòng `docs/CHANGELOG.md` (`34,420` bytes) trước ngưỡng `35,000` bytes.

**Verdict**: Có `4` `[MAJOR]` và `2` `[MINOR]` findings cần `@planner` khắc phục trong Revision 2 trước khi chuyển sang duyệt lại và Independent Critic Pass.

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Mode**: Primary Architecture Review — Revision 2 (`CRITIC_REQUIRED: yes`)
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-security-session-and-error-alerting.md` -> `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (6 guarded files).
- **Prior Findings Check (Audit Run 1 -> Revision 2)**:
  - **Finding #1 (`[MAJOR]`, DNS Rebinding TOCTOU)**: `ĐÃ SỬA` — Đã bổ sung `postPinnedHttpsJson()` trong `src/lib/core/ssrfGuard.server.ts` dùng `resolveSafeUrl()` + `https.request({ lookup, servername, rejectUnauthorized: true })`, từ chối 3xx, enforce timeout, và dọn socket `res.resume()`/`res.destroy()`.
  - **Finding #2 (`[MAJOR]`, `sanitizeError` phá hủy `sampleContext`)**: `ĐÃ SỬA` — Đã tách và xuất `redactAlertContext()` trong `src/lib/utils/errors.ts` bảo toàn đường dẫn route `/api/...` mà không rơi về câu thông báo chung.
  - **Finding #3 (`[MAJOR]`, redaction `ERROR_ALERT_WEBHOOK_URL=...` & Telegram webhook)**: `ĐÃ SỬA` — Đã đặt `/ERROR_ALERT_WEBHOOK_URL\s*[:=]\s*['"]?[^\s'"]+['"]?/gi` trước `/ERROR_ALERT_WEBHOOK_URL/gi` và bổ sung hỗ trợ Telegram Bot API `sendMessage` (`chat_id` chuyển từ query sang JSON body `{ chat_id, text }`) trong `formatWebhookRequest()`.
  - **Finding #4 (`[MAJOR]`, `withContext(ctx).error("string-only")` mất thông điệp lỗi)**: `ĐÃ SỬA` — Đã hợp nhất qua `emitError(explicitContext, args)` trong `src/lib/utils/logger.ts`, giữ nguyên định dạng `console.error` (`src/lib/utils/logger.test.ts:105`) và bổ sung case chuỗi thuần trong `TC-SEC-05`.
  - **Finding #5 (`[MINOR]`, `MAX_IN_FLIGHT_TRACKS`, Edge DCE, ZSET cap)**: `ĐÃ SỬA` — Đã đưa chốt `MAX_IN_FLIGHT_TRACKS` vào trực tiếp trong `trackProductionError()`, bọc thân `onRequestError` trong `if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production")`, và thêm member `${nowMs}:${crypto.randomUUID()}` + `ZREMRANGEBYRANK` cap `10000`.
  - **Finding #6 (`[MINOR]`, thiếu đặc tả Zod 4 `envValidation.ts`)**: `SỬA MỘT PHẦN` — Đã bổ sung schema Zod 4 tại Section 6E nhưng đặt trực tiếp vào `optionalEnvSchema.parse()`, phát sinh rủi ro sập toàn bộ ứng dụng production (xem Finding #1 bên dưới).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                                                              | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ---------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/env.ts:14-25`, `src/lib/utils/envValidation.ts:153-189`, `src/lib/features/auth/auth.ts:2`                                       | `[SRC]` `src/lib/env.ts:20-21` ném lại lỗi `validateEnv()` ở production (`throw error`); `import "@/lib/env"` chạy ở top-level của `auth.ts:2`, `supabase.server.ts:3`, `genaiClient.ts:4`, `claudeClient.ts:1`, `groqClient.ts:1`; `envValidation.ts:164` chạy `optionalEnvSchema.parse(normalizedEnv)` và ném lỗi `Missing or invalid required environment variables` | **Lỗi cấu hình biến cảnh báo tùy chọn làm sập 100% production**: Đặt 4 schema chặt `errorAlertWebhookUrlSchema` / `positiveIntStringSchema` (Section 6E, dòng `428-459`) vào `optionalEnvSchema.parse()` khiến bất kỳ lỗi gõ nhầm nào ở biến giám sát tùy chọn (ví dụ dán URL Telegram quên `?chat_id=...`, đặt `ERROR_ALERT_THRESHOLD=0`, hoặc dán `http://...`) làm `import "@/lib/env"` ném lỗi ở production, đánh sập toàn bộ Auth, Supabase và mọi API AI — đồng thời mâu thuẫn trực tiếp với cơ chế degrade/clamping an toàn ở Section 6B (dòng `318-320,363`). **Cách sửa bắt buộc**: Parse riêng 4 biến `ERROR_ALERT_*` bằng `.safeParse()` trong `validateEnv()` (KHÔNG ném lỗi làm sập startup); nếu không hợp lệ, ghi `envLogger.warn(...)` (tuyệt đối KHÔNG in giá trị raw URL để tránh lộ token webhook trong startup log) và trả `undefined` cho trường đó trên `ValidatedEnv` để `errorAlerting.server.ts` tự degrade sang mặc định / `[ALERT]` console; cập nhật lại `TC-SEC-04` và `envValidation.test.ts` tương ứng. |
| 2   | `DEFECT`         | `[MINOR]` | `src/lib/core/ssrfGuard.server.ts:98-115,284-292`                                                                                         | `[SRC]` `resolveSafeUrl` chỉ kiểm tra `http:`/`https:` và thực hiện `dns.promises.lookup()` ngay trước khi trả về; `fetchSafeImage` dọn `clearTimeout(timeoutId)` trong `finally` tại dòng `390-392`                                                                                                                                                                    | **Thứ tự kiểm tra & dọn timer trong `postPinnedHttpsJson`**: Trong `postPinnedHttpsJson()`, cần kiểm tra `parsed.protocol === "https:"` và `!parsed.username && !parsed.password` **trước** khi gọi `resolveSafeUrl()` (tránh phát DNS lookup thừa cho URL `http:` hoặc có userinfo), luôn dọn `clearTimeout(timeoutId)` trong khối `finally`, và đảm bảo gửi đủ `Content-Type: application/json` + `Content-Length` tính theo `Buffer.byteLength(bodyJson, "utf8")`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 3   | `DEFECT`         | `[MINOR]` | `src/lib/utils/errors.ts:141-170`                                                                                                         | `[SRC]` Revision 2 dòng `297` dùng `/https:\/\/(?:discord(?:app)?\.com\/api\/webhooks\|hooks\.slack\.com\/services\|api\.telegram\.org\/bot)[^\s'"]*/gi` và dòng `361` chỉ khớp `discord.com` / `discordapp.com`                                                                                                                                                        | **Mở rộng phủ subdomain Discord & redaction URL `http://` gõ nhầm**: Nên dùng `https?:\/\/(?:(?:ptb\|canary)\.)?` trong regex `SECRET_PATTERNS` (để vẫn ẩn token nếu URL webhook bị gõ nhầm `http://` hoặc dùng `ptb.discord.com` / `canary.discord.com`), và hỗ trợ tương ứng `ptb.discord.com` / `canary.discord.com` trong `formatWebhookRequest()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 4   | `RISK_DISMISSED` | `N/A`     | `src/lib/core/ssrfGuard.server.ts:11-12,192-259`, `src/lib/utils/logger.ts:135-142,166-176`, `src/lib/core/ssrfGuard.server.test.ts:1-76` | `[SRC]` Xác minh `ssrfGuard.server.ts` chỉ gọi `ssrfLogger.warn` (không gọi `logger.error` nên không tạo vòng lặp đệ quy với `errorAlerting.server.ts`), `ssrfGuard.server.test.ts` đã mock `node:https` sẵn sàng mở rộng cho `postPinnedHttpsJson`, và toàn bộ 5 finding lớn/nhỏ còn lại của Audit Run 1 đã được giải quyết nhất quán                                  | **Hợp đồng pinned HTTPS, `redactAlertContext`, Telegram `sendMessage`, `emitError`, và Edge DCE của `src/instrumentation.ts` đã đạt chuẩn**: Không phát hiện vòng lặp đệ quy, không vi phạm `AF-01..AF-07`, và không làm vỡ test hiện hữu. Chỉ cần khắc phục Finding #1 (`[MAJOR]`) để chuyển sang `[AWAITING_CRITIC]`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: `PASS` — `src/instrumentation.ts` bọc toàn bộ nhánh Node.js trực tiếp trong `if (process.env.NEXT_RUNTIME === "nodejs" ...)`, `auth.ts` trả `null` khớp `@auth/core/index.d.ts:331`, `auth.test.ts` đã đánh dấu narrow `expect(result).not.toBeNull()`.
- **S2 (Lifecycle & Concurrency)**: `FAIL (MAJOR)` — `validateEnv()` ném lỗi khi biến tùy chọn `ERROR_ALERT_*` sai định dạng sẽ làm sập toàn bộ cold-start production qua `src/lib/env.ts:20-21` (Finding #1). Phần `MAX_IN_FLIGHT_TRACKS` trong `trackProductionError()` và socket cleanup `res.resume()`/`res.destroy()` trong `postPinnedHttpsJson()` đã `PASS`.
- **S3 (DB / Redis State)**: `PASS` — Lua script 1-RTT có member duy nhất `${nowMs}:${crypto.randomUUID()}` + `ZREMRANGEBYRANK` cap `10000` + cooldown `NX`; `auth:revoked:jti:<id>` tương thích auto-deserialization Upstash.
- **S4 (Client/Server State & Logger)**: `PASS` — `redactAlertContext()` bảo toàn `/api/...`; `emitError(explicitContext, args)` giữ nguyên nội dung chuỗi thuần; `formatWebhookRequest()` xử lý đầy đủ Discord/Slack/Telegram/Generic.
- **S5 (Security & Redaction)**: `PASS với điều kiện` — DNS Rebinding TOCTOU đã được triệt tiêu bằng `postPinnedHttpsJson()`; redaction đã phủ `ERROR_ALERT_WEBHOOK_URL=...`. Lưu ý Finding #1 cũng đảm bảo `envLogger.warn` không in giá trị raw URL webhook khi cảnh báo biến sai định dạng.
- **S6 (Governance Caps)**: `PASS` — 0 thay đổi `.agents/**` hay `**/AGENTS.md`; kế hoạch xoay vòng `docs/CHANGELOG.md` hợp lệ.

**Verdict**: Còn `1` `[MAJOR]` (Finding #1 — không được để lỗi cấu hình biến `ERROR_ALERT_*` tùy chọn đánh sập production startup qua `src/lib/env.ts`) và `2` `[MINOR]` khuyến nghị. Yêu cầu `@planner` cập nhật Revision 3 để chuyển sang `[AWAITING_CRITIC]`.

[CHANGES_REQUESTED]

---

### Audit Run 3

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Mode**: Primary Architecture Review — Revision 3 (`CRITIC_REQUIRED: yes`)
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-security-session-and-error-alerting.md` -> `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (6 guarded files).
- **Prior Findings Check (Audit Run 2 -> Revision 3)**:
  - **Finding #1 (`[MAJOR]`, non-fatal `ERROR_ALERT_*` validation trong `envValidation.ts`)**: `ĐÃ SỬA` — Đã tách `parseOptionalAlertEnv()` dùng `.safeParse()` chạy sau `requiredEnvSchema.parse()` & `optionalEnvSchema.parse()` (dòng `451-472`), chỉ ghi `envLogger.warn(...)` kèm `hint` tĩnh (tuyệt đối không in `rawValue`), trả `undefined` khi sai định dạng để không bao giờ đánh sập cold-start production qua `src/lib/env.ts:20-21`, và đã đồng bộ `TC-SEC-04` (dòng `513`) + `envValidation.test.ts` (dòng `165`).
  - **Finding #2 (`[MINOR]`, `postPinnedHttpsJson` pre-check, headers, `clearTimeout` trong `finally`)**: `ĐÃ SỬA` — Đã chốt tiền kiểm tra `https:` + không userinfo trước `resolveSafeUrl()`, header `Content-Type: application/json; charset=utf-8` + `Content-Length: Buffer.byteLength(payload, "utf8")`, và luôn gọi `clearTimeout(timeoutId)` trong `finally` + `res.resume()`/`res.destroy()` (dòng `279-284,492`).
  - **Finding #3 (`[MINOR]`, Discord `ptb`/`canary` & redaction `http://` gõ nhầm)**: `ĐÃ SỬA` — Đã mở rộng regex `SECRET_PATTERNS` thành `/https?:\/\/(?:(?:ptb|canary)\.)?.../gi` (dòng `297,489`) và hỗ trợ `ptb.discord.com` / `canary.discord.com` trong `formatWebhookRequest()` (dòng `361`).

#### Critic Findings

| #   | Loại             | Mức   | file:line                                                                                                                                                                              | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                           | Lý do                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ---------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `RISK_DISMISSED` | `N/A` | `src/lib/utils/envValidation.ts:76,164-171`, `src/lib/env.ts:14-25`                                                                                                                    | `[SRC]` `optionalEnvSchema` dùng `.passthrough()` tại dòng `76` và trả `{ ...required, ...optional }` tại dòng `168-171`; Revision 3 dòng `451-472` gọi `parseOptionalAlertEnv()` qua `pickFirstEnv(...)` tách rời khỏi `optionalEnvSchema` sau bước parse bắt buộc                                                                                                                                  | **An toàn startup production khi biến `ERROR_ALERT_*` sai định dạng**: `validateEnv()` không còn ném lỗi ở production (`src/lib/env.ts:20-21`) do lỗi gõ nhầm biến giám sát tùy chọn, và `envLogger.warn` không in `rawValue` nên không lộ token webhook. (Lưu ý thực thi: giữ 4 trường `errorAlert*` nằm ngoài `normalizedEnv` hoặc gán sau `...optional` để `.passthrough()` không ghi đè lại giá trị chưa lọc.) |
| 2   | `RISK_DISMISSED` | `N/A` | `src/lib/core/ssrfGuard.server.ts:98-115,192-259,390-392`, `src/lib/utils/errors.ts:141-187`                                                                                           | `[SRC]` `postPinnedHttpsJson()` tiền kiểm tra `https:` và userinfo trước `resolveSafeUrl()`, ghim IP + TLS `servername` + `rejectUnauthorized: true`, cấm 3xx, dọn timer trong `finally`, và giải phóng socket; `SECRET_PATTERNS` đặt `ERROR_ALERT_WEBHOOK_URL\s*[:=]...` trước tên biến và phủ `https?:` + `ptb`/`canary` Discord                                                                   | **Triệt tiêu DNS Rebinding TOCTOU & rò rỉ bí mật webhook**: Không phát DNS lookup thừa cho URL không hợp lệ, không mở cửa sổ TOCTOU như `fetch`, và phủ redaction đầy đủ cả URL generic lẫn URL Discord/Slack/Telegram (kể cả gõ nhầm `http://`).                                                                                                                                                                  |
| 3   | `RISK_DISMISSED` | `N/A` | `node_modules/@auth/core/index.d.ts:331`, `node_modules/@auth/core/jwt.js:55-60`, `src/lib/utils/logger.ts:135-142,166-176`, `tests/architecture/architectureRules.ts:224-240,519-666` | `[SRC]` Xác minh toàn bộ hợp đồng `auth.ts` (`sessionId` bất biến, `callbacks.jwt` trả `null`, cookie `__Host-`), `logger.ts` (`emitError` + `isDispatchingErrorTracker` + sửa double-fire `captureException`), `src/instrumentation.ts` (Edge DCE bọc trực tiếp trong `if (NEXT_RUNTIME === "nodejs" ...)`), và 0 vi phạm `AF-01..AF-07`; `[CMD]` `verify-plan.mjs` `PASS (0 failures, 0 warnings)` | **Toàn bộ hợp đồng kiến trúc, vòng đời, bảo mật và kiểm thử co-located đã hội tụ**: `0` `[BLOCKER]`, `0` `[MAJOR]`, `0` `[MINOR]` còn lại. Đủ điều kiện chuyển sang **Independent Critic Pass** (fresh zero-history).                                                                                                                                                                                              |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: `PASS` — Kiểu trả về `JWT | null`, `ValidatedEnv`, `postPinnedHttpsJson`, `redactAlertContext`, và Edge DCE của `src/instrumentation.ts` đều khớp chặt với `@auth/core`, Next.js 16, và TypeScript strict.
- **S2 (Lifecycle & Concurrency)**: `PASS` — `validateEnv()` fail-safe bằng `.safeParse()` cho 4 biến cảnh báo tùy chọn; `MAX_IN_FLIGHT_TRACKS` bảo vệ cả `logger` lẫn `onRequestError`; `postPinnedHttpsJson()` dọn timer trong `finally` và đóng/drain socket ngay lập tức.
- **S3 (DB / Redis State)**: `PASS` — Không đổi schema Supabase; Lua script 1-RTT có member duy nhất + `ZREMRANGEBYRANK` cap `10000` + cooldown `NX`; `auth:revoked:jti:<id>` xử lý đúng Upstash auto-deserialization (`1` / `"1"`).
- **S4 (Client/Server State & Logger)**: `PASS` — `callbacks.jwt` trả `null` đồng bộ toàn bộ 8 client `useSession()` shells và server API guards; `emitError` bảo toàn cả `Error` lẫn chuỗi thuần; `redactAlertContext` giữ nguyên route `/api/...`; `formatWebhookRequest` hỗ trợ đủ Discord (`ptb`/`canary`), Slack, Telegram (`sendMessage`), và Generic JSON.
- **S5 (Security & Redaction)**: `PASS` — Đáp ứng RFC 6265bis (`__Host-`), chống replay `jti` rotation (`sessionId`), chống DNS Rebinding TOCTOU (`postPinnedHttpsJson`), không lộ raw webhook URL trong startup warn hay alert payload, và khóa chống đệ quy 3 lớp.
- **S6 (Governance Caps)**: `PASS` — Không sửa `.agents/**` hay `**/AGENTS.md`; kế hoạch xoay vòng `docs/CHANGELOG.md` (`34,420` < `35,000` bytes) đầy đủ.

**Verdict**: `0` `[BLOCKER]`, `0` `[MAJOR]`, `0` `[MINOR]`. Vì `CRITIC_REQUIRED: yes`, chuyển trạng thái sang `Awaiting Critic` để chạy **Independent Critic Pass** (fresh zero-history).

[AWAITING_CRITIC]

---

### Audit Run 4 (Independent Critic Pass)

- **Reviewer**: Independent Critic (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Mode**: Fresh Zero-History Independent Critic Pass (`CRITIC_REQUIRED: yes`, Revision 3)
- **Prior Findings Check (Audit Run 1–3 -> Revision 3)**:
  - Toàn bộ `4` `[MAJOR]` + `2` `[MINOR]` (Run 1) và `1` `[MAJOR]` + `2` `[MINOR]` (Run 2) đều `ĐÃ SỬA` và được kiểm chứng độc lập lại trên mã nguồn thực tế (DNS-pinned `postPinnedHttpsJson()`, `redactAlertContext()` bảo toàn `/api/...`, redaction `ERROR_ALERT_WEBHOOK_URL=...` & hỗ trợ Discord `ptb`/`canary` + Telegram `sendMessage`, `emitError` bảo toàn chuỗi thuần & chống tái nhập/double-fire, và non-fatal `.safeParse()` ngoài `optionalEnvSchema` cho 4 biến `ERROR_ALERT_*`).
- **Automated Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-security-session-and-error-alerting.md` -> `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (6 guarded files).
  - `node scripts/verify-docs.mjs --strict-shorthand` -> `PASS` (60 files, `docs/CHANGELOG.md` = `29,103` bytes < `35,000` bytes, `19` current + `203` legacy = `222` headings).
  - `npx vitest run --reporter=dot src/lib/features/auth/auth.test.ts src/lib/features/auth/authRevocation.test.ts src/lib/core/ssrfGuard.server.test.ts src/lib/utils/logger.test.ts src/lib/utils/errors.test.ts src/lib/utils/envValidation.test.ts tests/architecture/fitness.test.ts` -> `PASS` (`7` test files, `93` tests passed).
  - `git grep` xác nhận không có tệp nào khác trong `src/` hoặc `tests/` hardcode `__Secure-next-auth.session-token`, và không tồn tại `middleware.ts`/`proxy.ts`/`instrumentation.ts` xung đột.

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức   | file:line                                                                                                                                                                                                                                                                                                                                                          | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A` | `node_modules/@auth/core/jwt.js:55-60`, `node_modules/@auth/core/lib/actions/callback/index.js:72-94`, `node_modules/@auth/core/lib/actions/session.js:34-56`, `node_modules/@auth/core/lib/actions/signout.js:15-29`, `node_modules/next-auth/lib/index.js:46-50`                                                                                                 | `[SRC]` Kiểm chứng trực tiếp vòng đời NextAuth v5 (`5.0.0-beta.32`): `callback/index.js:72-85` tạo `defaultToken` sạch khi đăng nhập ban đầu; `jwt.js:55-60` ghi đè `jti` nhưng bảo toàn trường custom `token.sessionId`; `signout.js:15-29` giải mã JWT và `await events.signOut({ token })` trước `sessionStore.clean()`; `session.js:34-56` giữ `response.body = null` và xóa cookie khi `callbacks.jwt` trả `null`; `next-auth/lib/index.js:46-50` và `node_modules/next-auth/lib/index.js:103-107` trả `null` cho mọi caller `auth()`                                                                                                              | **Thu hồi đơn phiên & chống race condition hợp lệ**: Ngay cả khi `GET /api/auth/session` chạy song song ngay trước `events.signOut` và tái mã hóa JWT với `jti` mới, cookie mới vẫn mang cùng `sessionId` bất biến nên bị từ chối ở lượt gọi kế tiếp; nhánh `else if` trong `callbacks.jwt` xử lý cả token thiếu `userId`/`email`; `isSessionRevoked()` trả `false` khi Redis lỗi (khớp `src/lib/features/auth/authRevocation.ts:41-64`), không khóa nhầm toàn bộ người dùng; các client shell (`src/app/features/chat/components/hooks/useAuthGate.ts:22-45`, `src/app/features/layout/providers.tsx:22-33`) phản hồi sạch với `status === "unauthenticated"` trong khi bảo toàn sentinel `__blocked__`/`__removed__`. |
| 2   | `RISK_DISMISSED` | `N/A` | `src/lib/features/auth/auth.ts:35-43`, `src/lib/features/auth/auth.ts:53-61`, `node_modules/@auth/core/lib/utils/cookie.js:154-205`                                                                                                                                                                                                                                | `[SRC]` `auth.ts:53-61` hiện đã chạy `__Host-next-auth.csrf-token` trên production với cùng bộ tùy chọn (`httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure: process.env.NODE_ENV === "production"`, không `domain`); `cookie.js:154-205` bảo toàn `{ ...options }` khi chunk cookie (`__Host-next-auth.session-token.0`) và khi xóa cookie (`maxAge: 0`); `[CMD]` `git grep` xác nhận không có caller/E2E helper nào hardcode `__Secure-next-auth.session-token`                                                                                                                                                                                | **Tuân thủ tuyệt đối RFC 6265bis & tương thích `SessionStore`**: Kết hợp HSTS tại `next.config.ts:51-52`, nâng cấp sang `__Host-next-auth.session-token` thỏa mãn 4/4 điều kiện host-only cookie, xóa/chunk đúng chuẩn, và tác động buộc đăng nhập lại một lần (do salt HKDF đổi theo tên cookie) đã được dự liệu đầy đủ.                                                                                                                                                                                                                                                                                                                                                                                               |
| 3   | `RISK_DISMISSED` | `N/A` | `src/lib/core/ssrfGuard.server.ts:11-12`, `src/lib/core/ssrfGuard.server.ts:98-166`, `src/lib/core/ssrfGuard.server.ts:192-259`, `src/lib/core/redis.server.ts:16-37`, `src/lib/core/redis.server.test.ts:311-328`                                                                                                                                                 | `[SRC]` `ssrfGuard.server.ts` chỉ dùng `ssrfLogger.warn` (0 lời gọi `error`); `postPinnedHttpsJson()` tiền kiểm tra `https:` và credentials trước `resolveSafeUrl()`, ghim IP + `family` + TLS `servername` + `rejectUnauthorized: true`, cấm 3xx redirect, dọn timer trong `finally`, và giải phóng socket (`res.resume()`/`res.destroy()`); `redis.server.test.ts:311-328` xác nhận `@upstash/redis` hỗ trợ `eval(script, keys, args)` nguyên tử; `[ADV]` Kiểm toán chỉ số âm Redis `ZREMRANGEBYRANK key 0 -(max_entries + 1)` cho kết quả chính xác (`0` mục bị xóa khi `len <= max_entries`, xóa đúng phần tử cũ nhất khi `len == max_entries + 1`) | **Triệt tiêu DNS Rebinding TOCTOU, khóa chống đệ quy 3 lớp & trạng thái Redis an toàn**: Cả đường dẫn đồng bộ (`redis.server.ts:34` bị chặn bởi `isDispatchingErrorTracker` trong `src/lib/utils/logger.ts:109-176`) lẫn đường dẫn bất đồng bộ (`errorAlerting.server.ts` không import `logger`, `ssrfGuard.server.ts` chỉ gọi `warn`) đều không thể tạo vòng lặp đệ quy vô hạn; `MAX_IN_FLIGHT_TRACKS = 32` trong `trackProductionError()` bảo vệ cả `logger` lẫn `onRequestError`.                                                                                                                                                                                                                                    |
| 4   | `RISK_DISMISSED` | `N/A` | `src/lib/utils/envValidation.ts:76`, `src/lib/utils/envValidation.ts:151-171`, `src/lib/env.ts:14-25`, `src/lib/utils/errors.ts:165-187`, `node_modules/next/dist/server/instrumentation/types.d.ts:8-18`, `tests/architecture/architectureRules.ts:224-240`, `tests/architecture/architectureRules.ts:380-466`, `tests/architecture/architectureRules.ts:519-666` | `[SRC]` `envValidation.ts:76` dùng `.passthrough()` trên `normalizedEnv` và `src/lib/env.ts:20-21` ném lỗi ở production; Revision 3 parse 4 biến `ERROR_ALERT_*` tách rời ngoài `normalizedEnv` qua `.safeParse()`, không ném lỗi và không log raw URL; `errors.ts:165-187` bổ sung `ERROR_ALERT_WEBHOOK_URL\s*[:=]...` trước tên biến + `redactAlertContext()` bảo toàn `/api/...`; `types.d.ts:8-18` khớp `Instrumentation.onRequestError`; đồ thị import tuân thủ DAG và 0 vi phạm `AF-01..AF-07`                                                                                                                                                    | **Startup fail-safe, Edge DCE sạch & 0 vi phạm Fitness**: Không còn nguy cơ `.passthrough()` ghi đè giá trị chưa lọc hay biến cảnh báo tùy chọn làm sập cold-start production; bọc cả `register()` và `onRequestError` trong `if (process.env.NEXT_RUNTIME === "nodejs" ...)` bảo đảm Edge bundle không dính `node:*`; không có chu trình `AF-05` hay rò rỉ ranh giới `AF-01..AF-04`/`AF-06`/`AF-07`.                                                                                                                                                                                                                                                                                                                   |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: `PASS` — Đã xác minh trực tiếp `Instrumentation.onRequestError` (`node_modules/next/dist/server/instrumentation/types.d.ts:8-18`), `Awaitable<JWT | null>` (`node_modules/@auth/core/index.d.ts:331`), Edge DCE trong `src/instrumentation.ts`, và narrow `expect(result).not.toBeNull()` cho `src/lib/features/auth/auth.test.ts:147,166`.
- **S2 (Lifecycle & Concurrency)**: `PASS` — Đã mô phỏng race condition `signOut` song song `GET /api/auth/session` (chống bypass nhờ `sessionId` bất biến), bão lỗi trên cả `logger` lẫn `onRequestError` (chặn thống nhất bằng `MAX_IN_FLIGHT_TRACKS = 32`), dọn timer trong `finally` và giải phóng socket `res.resume()`/`res.destroy()`, và startup fail-safe qua `.safeParse()` ngoài `optionalEnvSchema`.
- **S3 (DB / Redis State)**: `PASS` — Không sửa schema Supabase; Lua script 1-RTT (`ZREMRANGEBYSCORE` + `ZADD` member duy nhất + `ZREMRANGEBYRANK 0 -(max+1)` + `EXPIRE` + `SET ... EX ... NX`) khớp Upstash `eval()`; `isSessionRevoked()` xử lý đúng Upstash auto-deserialization (`1` và `"1"`) và degrade an toàn khi Redis gián đoạn.
- **S4 (Client/Server State & Logger)**: `PASS` — `callbacks.jwt -> null` đồng bộ 100% giữa API guards (`401`) và client `useSession()` (`unauthenticated`); `emitError` bảo toàn cả `Error` lẫn chuỗi thuần, sửa double-fire `captureException`; `redactAlertContext` giữ nguyên `/api/...`; `formatWebhookRequest` chuẩn hóa Discord (`ptb`/`canary`), Slack, Telegram (`sendMessage` + `chat_id`), và Generic JSON.
- **S5 (Security & Redaction)**: `PASS` — Đạt chuẩn RFC 6265bis (`__Host-`), chống replay `jti` rotation, chống DNS Rebinding TOCTOU (`postPinnedHttpsJson`), ẩn đầy đủ `ERROR_ALERT_WEBHOOK_URL=...` & URL webhook (kể cả `http://` gõ nhầm), bỏ hoàn toàn `request.headers`/`request.path` ở `onRequestError`, và miễn nhiễm đệ quy 3 lớp.
- **S6 (Governance Caps)**: `PASS` — Không chỉnh sửa `.agents/**` hay `**/AGENTS.md`; `[CMD]` `verify-docs.mjs --strict-shorthand` xác nhận `PASS` (`docs/CHANGELOG.md` hiện `29,103` bytes < `35,000` bytes).

**Verdict**: Independent Critic **ĐỒNG Ý (`CRITIC_VERDICT: AGREE`)** — `0` `[BLOCKER]`, `0` `[MAJOR]`, `0` `[MINOR]`. Kế hoạch đủ điều kiện chuyển sang trạng thái `Approved` để xin phê duyệt thực thi 1-click từ người dùng.

[PLAN_APPROVED]
