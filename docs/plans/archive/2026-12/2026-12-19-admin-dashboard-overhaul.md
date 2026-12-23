# Implementation Plan: Làm mới Bảng điều khiển Admin & Tính năng Gỡ người dùng khỏi danh sách

- **Status**: Completed
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Revision**: 2
- **Date**: 2026-12-19
- **Risk Tier**: Tier 2 — High-Risk (chạm `src/lib/features/auth/auth.ts`, `src/types/next-auth.d.ts`, `src/app/features/chat/components/hooks/useAuthGate.ts`, `src/lib/features/admin/adminRateLimit.server.ts`, và toàn bộ `src/app/api/admin/**`)
- **CRITIC_REQUIRED**: yes (declares `src/lib/features/auth/auth.ts` và `src/lib/features/admin/adminRateLimit.server.ts`)

---

## Technical Plan

### 1. Mục Tiêu (Goal)

Xây dựng đợt nâng cấp Bảng điều khiển Admin (`src/app/admin/**`) và nhóm API quản trị (`src/app/api/admin/**`) kèm cơ chế gỡ tài khoản khỏi danh sách `profiles` không gây khóa nhầm phiên đăng nhập:

1. **Gỡ Email khỏi danh sách (`DELETE /api/admin/users`) + Tách biệt trạng thái Auth `__removed__` khỏi `__blocked__`**:
   - Cho phép Admin gỡ 1 hoặc hàng loạt người dùng khỏi bảng `profiles`, chặn tự gỡ chính mình, gọi `bumpAuthVersion(canonicalEmail)` thu hồi phiên JWT ngay lập tức, và ghi nhật ký `DELETE_USER` / `BULK_DELETE_USERS`.
   - Sửa `src/lib/features/auth/auth.ts` tách rõ `fresh.status === "not_found"` thành `{ removed: true }` → `session.user.rank = "__removed__"` (thay vì `{ blocked: true }` → `"__blocked__"`), và cập nhật `useAuthGate.ts` để reset `useByokStore` rồi gọi `signOut({ callbackUrl: "/auth/signin" })` thay vì chuyển hướng `/auth/error?error=blocked`.
   - Khi người dùng đăng nhập lại bằng Google, `signIn` callback ở `src/lib/features/auth/auth.ts:98-103` tự động tạo lại hồ sơ `not_whitelisted` (`is_blocked: false`) và giữ nguyên toàn bộ `conversations`, `messages`, `projects`.
2. **Hoàn thiện hợp đồng Admin APIs (`src/app/api/admin/**`)\*\*:
   - Bổ sung `POST /api/admin/users` (duyệt trước email với rank `basic | pro | admin`), nâng cấp `GET /api/admin/users` (tìm kiếm, lọc rank/trạng thái, sắp xếp, phân trang tương thích ngược), nâng cấp `PATCH /api/admin/users` bằng Zod v4 hỗ trợ cả single lẫn bulk (`BULK_UPDATE_USERS`) và dùng `DatabaseError`.
   - Mở rộng `GET /api/admin/stats` (toàn hệ thống thêm `byokUsers`, `liveUsageToday`, `dailySeries` 7 ngày UTC; chi tiết user thêm `defaultModel`, `byokProviders`, `todayMessages`, `todayLiveSeconds`, `recentAuditLogs` tối đa 10 mục).
   - Nâng cấp `GET /api/admin/audit-log` hỗ trợ `?limit=&offset=&action=&q=` (`limit <= 100`), trả `pagination`, đổi `new Error()` sang `DatabaseError`.
   - Sửa `DELETE /api/admin/gems` và `DELETE /api/admin/personas` kiểm tra tồn tại bằng `.select("id").maybeSingle()` (ném `NotFoundError` 404 khi không thấy), sửa `GET /api/admin/personas` đổi `new Error()` sang `DatabaseError`.
   - Áp dụng giới hạn tốc độ (`consumeRateLimit`) qua helper dùng chung cho tất cả mutation routes của Admin (`users`, `rank-configs`, `gems`, `personas`), giữ cơ chế fail-safe in-memory khi Redis chưa cấu hình.
3. **Thiết kế lại giao diện Admin Console chuẩn Vikini 3.0**:
   - Chuyển sang bố cục 2 cột (Sidebar trái trên Desktop + tab cuộn ngang trên Mobile), đồng bộ `?tab=`, hiển thị badge đếm số tài khoản `Chưa duyệt`, cảnh báo `confirm()` khi rời tab `limits` đang có thay đổi chưa lưu.
   - Nâng cấp 6 màn hình con (`StatisticsOverview`, `UserManager`, `RankConfigManager`, `GemsManager`, `PersonasManager`, `AuditLogViewer`), loại bỏ hoàn toàn `style={{}}`, arbitrary pixel widths (`w-[160px]`, `min-w-[200px]`, `w-[140px]`), hardcoded English fallbacks (`t("...") || "..."`), và chuẩn hóa song ngữ VI/EN 1:1 theo Glossary.

### Out of Scope (What We're NOT Doing)

- **Không thêm hoặc thay đổi SQL migration**: Schema hiện tại của `profiles`, `daily_live_usage`, `user_byok_keys`, `daily_message_counts`, `admin_audit_logs` đã đủ cho toàn bộ truy vấn mới; không sửa `supabase/migrations/**`.
- **Không xóa dữ liệu lịch sử của người dùng khi gỡ khỏi danh sách**: `DELETE /api/admin/users` chỉ xóa dòng trong bảng `profiles`; giữ nguyên `conversations`, `messages`, `projects`, `files`, `gems`, `personas`, `user_byok_keys`.
- **Không lộ khóa BYOK hoặc `key_hint`**: `GET /api/admin/stats` chỉ đếm `user_id` (toàn hệ thống) và trả mảng tên `provider` (chi tiết user), tuyệt đối không `select("encrypted_key")` hay `key_hint`.
- **Không thay đổi màn hình `/auth/error` hay `/auth/signin`**: Giữ nguyên luồng `/auth/error?error=blocked` cho tài khoản thực sự bị khóa (`is_blocked = true`) và luồng `/auth/signin` cho người dùng đã gỡ.
- **Không sửa `src/app/admin/page.tsx`**: Giữ nguyên cơ chế xác thực `requireAdminUser()` và test `src/app/admin/page.test.tsx`.
- **Không thêm thư viện biểu đồ mới**: Dùng SVG thuần chuẩn token Vikini 3.0 thay cho Recharts để tránh lỗi `ResizeObserver` trong test và loại bỏ inline `style={{}}`.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Pre-Work Reading (`read_file` Completed)

- `.agents/rules/01-workflow.md:1-34` — phân tầng Tier 2 High-Risk, Code Freeze Guard, Verification Gate PowerShell 5.1, Visual QA Playwright.
- `.agents/rules/02-bilingual-writing.md:1-74` — chuẩn `useLanguage()` + `t("key")`, bảng thuật ngữ cố định (`Cuộc trò chuyện`, `Tin nhắn`, `Gem`, `Persona`, `Xếp hạng`, `Khóa`, `Mở khóa`, `Xóa` vs `Gỡ`, `Hủy`), STE-lite.
- `src/app/api/AGENTS.md:1-21` — quy tắc route mỏng `<= 500L`, xác thực trước, Zod validation, chuẩn hóa `AppError`, áp dụng `consumeRateLimit` cho mutation routes.
- `src/components/AGENTS.md:1-26` — Vikini 3.0 tokens (`bg-(--bg)`, `bg-(--surface)`, `bg-(--raised)`, `--accent`, `--danger`, `--success`, `--warning`), cấm legacy tokens / dead Shadcn classes / arbitrary px / `style={{}}`, 4 trạng thái async, A11y, Visual QA Playwright.
- `src/lib/AGENTS.md:1-18` — ranh giới AF-01..AF-04, TS strict (cấm `any`), co-located tests bắt buộc trong `src/lib/features/**`.
- `docs/database-schema.md:32-71,204-217,345-353,451-466` — cấu trúc `profiles`, `daily_message_counts`, `daily_live_usage`, `user_byok_keys`, `admin_audit_logs`.
- `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-88` — xác nhận cột thực tế của `daily_live_usage` (`user_id`, `date`, `dictation_seconds`, `live_1_seconds`, `live_duplex_seconds`).
- `supabase/migrations/20261218230000_user_byok_keys.sql:3-11` — xác nhận cột thực tế của `user_byok_keys` (`user_id`, `provider`, `encrypted_key`, `key_hint`).
- `src/app/styles/themes/_shared/base.css:82-158` — xác nhận bộ token semantic Dark/Light đạt WCAG 2.2 AA `>= 4.5:1`.
- `eslint.config.mjs:119-145` và `scripts/vikini-design-lint.mjs:12-160` — xác nhận 5 rule ESLint thiết kế (`no-raw-tailwind-colors`, `no-legacy-tokens`, `no-sub-12px-text`, `no-dead-shadcn-classes`, `no-uppercase`).
- `src/lib/config/theme-config.test.ts:368-493,604-613` — xác nhận các kiểm tra tự động (0 `transition-all`, 0 dead hover `bg-(--raised)` / `bg-(--soft)`, 0 prop-drilling `t: Record<string, string>`, `MAX_USER_MANAGER_LINES = 800`, `MAX_HOOK_LINES = 800`).

#### Skills Loaded & Applied

- **`.agents/skills/api-patterns/SKILL.md`** — Áp dụng `ValidationError`, `ForbiddenError`, `NotFoundError`, `DatabaseError`, `AppError` (409), `success()`, `error()`, `errorFromAppError()`, `rateLimitError()`.
- **`.agents/skills/add-translation/SKILL.md`** — Áp dụng bổ sung đồng bộ khóa camelCase trong cả `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`, chỉ dùng `useLanguage()` + `t("key")`.
- **`.agents/skills/vikini-investigate/SKILL.md`** — Áp dụng phân tích blast-radius (`/blast-radius`) cho `token.blocked`, `__blocked__`, `useAuthGate`, `bumpAuthVersion`, `profiles` FK constraints, `UI_GROUP_LABELS`, và các khóa dịch Admin.

---

### 3. Assumptions & Cross-Task Dependencies

| #   | Giả định / Ràng buộc kỹ thuật                                                                                                                                                                                                                             | Bằng chứng (`[SRC]` / `[CMD]` / `[URL]`)                                                                                                                                               | Hệ quả thiết kế                                                                                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | Không có khóa ngoại (`FOREIGN KEY ... REFERENCES profiles`) nào trong toàn bộ `supabase/migrations/` tham chiếu bảng `profiles`                                                                                                                           | `[CMD]` `git grep -in "references.*profiles" supabase/migrations/` (exit 1, 0 hits)                                                                                                    | Xóa dòng trong `profiles` qua `DELETE /api/admin/users` không bị lỗi FK và tự động giữ nguyên `conversations`, `messages`, `projects`, `files`.                                                                                                                                                                          |
| A2  | Khi `refreshTokenFromDBDetailed` trả `status: "not_found"`, `auth.ts` hiện trả `{ blocked: true }` và map sang `rank: "__blocked__"`                                                                                                                      | `[SRC]` `src/lib/features/auth/auth.ts:202-204,224-235`; `src/types/next-auth.d.ts:18-26`                                                                                              | Phải thêm `removed?: boolean` trên `JWT`, trả `{ removed: true }` ở nhánh `not_found`, và map sang `rank: "__removed__"` với PII bị xóa sạch (`email: undefined`).                                                                                                                                                       |
| A3  | Khi `session.user.email === undefined`, `getUserId()` ném `UnauthorizedError` (401) nên mọi API được bảo vệ bởi `getUserId`/`requireApprovedUser`/`requireAdminUser` lập tức từ chối phiên đã gỡ                                                          | `[SRC]` `src/lib/features/auth/getUserId.ts:11-17`; `src/lib/features/auth/requireApprovedUser.ts:31-59`                                                                               | Phiên `__removed__` fail-closed tuyệt đối trên server mà không cần gán cờ `blocked`.                                                                                                                                                                                                                                     |
| A4  | Khi người dùng đã gỡ đăng nhập lại qua Google, `signIn` callback thấy `profile === null` và tự `INSERT` `{ id: email, email, rank: "not_whitelisted", is_blocked: false }`, sau đó `jwt` gán `rankVersion = Date.now()`                                   | `[SRC]` `src/lib/features/auth/auth.ts:72-104,154-165`; `src/lib/features/auth/authRevocation.ts:27-29`                                                                                | Thời điểm `Date.now()` lúc đăng nhập lại luôn `>=` timestamp `bumpAuthVersion` lúc xóa trước đó, nên phiên mới không bị revoke vòng lặp.                                                                                                                                                                                 |
| A5  | Chỉ `auth.ts` và `useAuthGate.ts` (cùng 2 file test tương ứng) tham chiếu `__blocked__` / `token.blocked` trong toàn bộ `src/`                                                                                                                            | `[CMD]` `git grep -n "token\.blocked\|__blocked__" src/`; `[SRC]` `src/app/features/chat/components/hooks/useAuthGate.ts:24-38`                                                        | Tách `__removed__` có blast radius khép kín tại 2 file production (`auth.ts`, `useAuthGate.ts`), 1 file type (`next-auth.d.ts`), và 2 file test.                                                                                                                                                                         |
| A6  | `consumeRateLimit()` import `crypto` và `./redis.server` (chỉ chạy server) đồng thời có fallback bounded in-memory tự động khi Upstash Redis không cấu hình hoặc lỗi mạng                                                                                 | `[SRC]` `src/lib/core/rateLimit.ts:5-6,166-225`; `src/app/api/AGENTS.md:8`                                                                                                             | Tách riêng helper server-only vào `src/lib/features/admin/adminRateLimit.server.ts` (bảo vệ bởi AF-02) và giữ `adminValidators.ts` thuần 100%; trả 429 qua `rateLimitError()`.                                                                                                                                           |
| A7  | Cột thực tế của `user_byok_keys` là `(user_id, provider, encrypted_key, key_hint)` (lưu ý `docs/database-schema.md:66` ghi cũ là `encrypted_api_key`), và `daily_live_usage` có `(user_id, date, dictation_seconds, live_1_seconds, live_duplex_seconds)` | `[SRC]` `supabase/migrations/20261218230000_user_byok_keys.sql:3-11`; `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-79`; `src/lib/core/limits.ts:123-139`     | Chỉ `select("user_id")` / `select("provider")` trên `user_byok_keys`; phân trang `.range()` có trần an toàn (10 trang × 1.000 dòng) cho `user_byok_keys` và `daily_live_usage` để không bị cắt cụt khi > 1.000 dòng.                                                                                                     |
| A8  | `GET /api/admin/stats` fail-closed bằng `DatabaseError` (500) khi bất kỳ truy vấn thống kê nào lỗi; head-only `count: "exact", head: true` tránh giới hạn 1.000 dòng PostgREST                                                                            | `[SRC]` `src/app/api/admin/stats/route.ts:65-116`; `src/app/api/admin/stats/route.test.ts:141-236,244`                                                                                 | `dailySeries` 7 ngày UTC dùng head-only `count: "exact", head: true` theo từng ngày `[dayStart, nextDayStart)` (tái sử dụng `todayConvs`, `todayMsgs`); `byokUsers` & `liveUsageToday` phân trang `.range()` có trần; `src/app/api/admin/stats/route.test.ts:244` cập nhật `legacy-uuid-1` sang UUID v4 hợp lệ (Loại C). |
| A9  | `GET /api/admin/audit-log` hiện ném `new Error()` và `GET /api/admin/personas` ném `new Error()`; `PATCH /api/admin/users` dòng 203 ném `new Error()`; `DELETE` ở `gems` và `personas` không kiểm tra số dòng bị xóa                                      | `[SRC]` `src/app/api/admin/audit-log/route.ts:27`; `src/app/api/admin/personas/route.ts:63,188-194`; `src/app/api/admin/users/route.ts:203`; `src/app/api/admin/gems/route.ts:283-289` | Chuẩn hóa toàn bộ sang `DatabaseError` và `.select("id").maybeSingle()` → `NotFoundError`.                                                                                                                                                                                                                               |
| A10 | `UI_GROUP_LABELS` và `SELECTABLE_MODELS` đã export sẵn `uiGroup` cho mọi model chat                                                                                                                                                                       | `[SRC]` `src/lib/core/modelRegistry.ts:15-50,250-260`                                                                                                                                  | `RankModelsModal` gom nhóm trực tiếp theo `UI_GROUP_LABELS[model.uiGroup]`, kèm tìm kiếm và nút Chọn tất cả / Bỏ chọn tất cả mỗi nhóm.                                                                                                                                                                                   |
| A11 | `src/app/admin/**` hiện có 1 inline `style={{ width }}`, 7 arbitrary pixel width classes (`w-[160px]`, `min-w-[200px]`, `w-[140px]`), và 28 fallback tiếng Anh `t("...") \|\| "..."`                                                                      | `[CMD]` `git grep -n "\[.*px\]\|style=" src/app/admin/`; `git grep -n 't(".*") \|\|' src/app/admin/`; `[SRC]` `src/app/admin/components/StatisticsOverview.tsx:186`                    | Loại bỏ 100% trong đợt làm mới; dùng SVG thuần cho thanh phân bố rank, biểu đồ 7 ngày và chấm màu Gem/Persona; dùng `w-40`, `min-w-52`, `w-36`.                                                                                                                                                                          |
| A12 | 4 màu semantic của Vikini 3.0 (`--warning`, `--accent`, `--success`, `--muted`) đều đã qua kiểm thử WCAG 2.2 AA `>= 4.5:1` trên cả 10 theme                                                                                                               | `[SRC]` `src/app/styles/themes/_shared/base.css:83-158`; `src/lib/config/theme-config.test.ts:197-253`                                                                                 | Gán màu phân biệt hoàn toàn cho 4 rank: `admin` (`--warning`), `pro` (`--accent`), `basic` (`--success`), `not_whitelisted` (`--muted`).                                                                                                                                                                                 |
| A13 | `UserManager.tsx` (hiện 476L) có kiểm tra trần `<= 800L` trong `theme-config.test.ts`                                                                                                                                                                     | `[SRC]` `src/lib/config/theme-config.test.ts:475-477,612`                                                                                                                              | Tách `AddUserDialog.tsx`, `UserTableRow.tsx`, `UserDetailModal.tsx` để giữ `UserManager.tsx` gọn (`~450–580L`), luôn dưới trần 800L.                                                                                                                                                                                     |
| A14 | `NextRequest` của Next.js 16 hỗ trợ đọc `request.json()` trong handler `DELETE` và đọc `request.nextUrl.searchParams`; Zod v4 dùng top-level `z.email()` và `safeParse()`                                                                                 | `[URL]` `https://nextjs.org/docs/app/building-your-application/routing/route-handlers`; `[URL]` `https://zod.dev/v4`                                                                   | `DELETE /api/admin/users` hỗ trợ JSON body (`{ userId }` / `{ userIds }`) và fallback `?userId=`; toàn bộ validator dùng Zod v4 `z.email()` + `safeParse()`.                                                                                                                                                             |

#### Cross-Task Blast Radius

| Caller                                                                               | `file:line`                                                                                                                                                                                                                                                                                                              | Tầng | Cách tham chiếu          | Usage Pattern                                                                                                                                                           | Compatible? (`Yes` / `No` + Reason)                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/features/auth/auth.test.ts`                                                 | `src/lib/features/auth/auth.test.ts:115-130,172-194`                                                                                                                                                                                                                                                                     | 1    | `static import`          | Kiểm tra `jwt()` khi `not_found` và `session()` khi `token.blocked`                                                                                                     | **No (Loại C)** — Cần cập nhật assertion `not_found` sang `{ removed: true }` và thêm test `__removed__`.                                                                                                                              |
| `src/app/features/chat/components/hooks/useAuthGate.ts`                              | `src/app/features/chat/components/hooks/useAuthGate.ts:24-38`                                                                                                                                                                                                                                                            | 2    | `static import`          | Đọc `session?.user?.rank === "__blocked__"` để gọi `signOut`                                                                                                            | **No (Migration bắt buộc)** — Cần xử lý nhánh `rank === "__removed__"` gọi `signOut({ callbackUrl: "/auth/signin" })` và chặn race `signIn()`.                                                                                         |
| `src/app/features/chat/components/hooks/useAuthGate.test.ts`                         | `src/app/features/chat/components/hooks/useAuthGate.test.ts:23`                                                                                                                                                                                                                                                          | 2    | `static import`          | Test hành vi `__blocked__` và unauthenticated                                                                                                                           | **Yes** (giữ nguyên test cũ + bổ sung test cho `__removed__`).                                                                                                                                                                         |
| `src/app/features/chat/components/ChatApp.tsx`                                       | `src/app/features/chat/components/ChatApp.tsx:29,62`                                                                                                                                                                                                                                                                     | 3    | `static import`          | Destructure `{ session, isAuthLoading, isAuthed, isPendingAccess }` từ `useAuthGate()`                                                                                  | **Yes** — Giá trị trả về của `useAuthGate()` không đổi chữ ký; khi `__removed__`, `isAuthed === false`.                                                                                                                                |
| `src/app/admin/page.tsx` & `page.test.tsx`                                           | `src/app/admin/page.tsx:12,23`                                                                                                                                                                                                                                                                                           | 2    | `static import`          | Gọi `requireAdminUser()` và render `<AdminDashboard currentUserId={adminUserId} />`                                                                                     | **Yes** — Props của `AdminDashboard` giữ nguyên `currentUserId: string`.                                                                                                                                                               |
| `src/app/admin/components/AdminDashboard.test.tsx`                                   | `src/app/admin/components/AdminDashboard.test.tsx:48-161`                                                                                                                                                                                                                                                                | 1    | `static import`          | Assert fetch `/api/admin/users` lúc mount và cấu trúc tablist                                                                                                           | **No (Loại C)** — Cập nhật khi `AdminDashboard` đổi bố cục 2 cột / default tab & `UserManager` gửi query phân trang.                                                                                                                   |
| `src/app/admin/components/UserManager.test.tsx`                                      | `src/app/admin/components/UserManager.test.tsx:148-312`                                                                                                                                                                                                                                                                  | 1    | `static import`          | Mock `PATCH` theo vòng lặp cũ và khớp chính xác URL `/api/admin/users`                                                                                                  | **No (Loại C)** — Cập nhật sang 1 request bulk `PATCH` + `confirm()`, phân trang query params, và thêm test `DELETE`/`POST`.                                                                                                           |
| `src/app/api/admin/{users,stats,audit-log,gems,personas,rank-configs}/route.test.ts` | `src/app/api/admin/users/route.test.ts:13-60`; `src/app/api/admin/stats/route.test.ts:144-208,244`; `src/app/api/admin/audit-log/route.test.ts:75-165`; `src/app/api/admin/gems/route.test.ts:112-119,484-506`; `src/app/api/admin/personas/route.test.ts:174-195`; `src/app/api/admin/rank-configs/route.test.ts:52-75` | 1    | `static import` / `mock` | Mock chuỗi Supabase cố định theo số lượng truy vấn, chain `.delete().eq().eq()` cũ, `legacy-uuid-1` ở `src/app/api/admin/stats/route.test.ts:244`, và mock rate limiter | **No (Loại B/C)** — Đồng bộ mock chain (`.range()`, `.select("id").maybeSingle()`, truy vấn phân trang ở `stats`), cập nhật `legacy-uuid-1` sang UUID hợp lệ (Loại C), và mock `adminRateLimit.server` / `rateLimit` để thêm test 429. |

---

### 4. Bảng Verified Versions

| Package / Platform      | Version trong `package.json` | 2026 Grounding Source (`[SRC]` / `[URL]`)                                                                         | Ghi chú hợp đồng sử dụng                                                                                                          |
| ----------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `next`                  | `^16.5.1`                    | `[SRC]` `package.json:68`; `[URL]` `https://nextjs.org/docs/app/building-your-application/routing/route-handlers` | App Router Route Handlers (`GET`, `POST`, `PATCH`, `PUT`, `DELETE`) dùng `NextRequest.nextUrl.searchParams` & `req.json()`.       |
| `react` / `react-dom`   | `^19.2.3`                    | `[SRC]` `package.json:73-74`                                                                                      | React 19 hooks, không cần `useSearchParams` Suspense nếu sync URL bằng `window.history.replaceState` an toàn SSR.                 |
| `next-auth`             | `^5.0.0-beta.32`             | `[SRC]` `package.json:69`; `[URL]` `https://authjs.dev/guides/extending-the-session`                              | JWT strategy (`jwt` + `session` callbacks); client `signOut({ callbackUrl })` nhất quán với toàn bộ codebase hiện hữu.            |
| `zod`                   | `^4.6.7`                     | `[SRC]` `package.json:83`; `[URL]` `https://zod.dev/v4`                                                           | Top-level `z.email()`, `z.enum()`, `z.union()`, `safeParse()`, kiểm tra strict không `.passthrough()`.                            |
| `tailwindcss`           | `^4.1.18`                    | `[SRC]` `package.json:113`; `[URL]` `https://tailwindcss.com/docs/adding-custom-styles#using-css-variables`       | Cú pháp shorthand token `bg-(--surface)`, `text-(--text)`, `border-(--line)`, `fill-(--accent)`; cấm cú pháp bracket var cũ.      |
| `@supabase/supabase-js` | `^2.89.0`                    | `[SRC]` `package.json:53`                                                                                         | `service_role` admin client (`getSupabaseAdmin()`), `.select(..., { count: "exact", head: true })`, `.range()`, `.maybeSingle()`. |
| `@upstash/redis`        | `^1.41.1`                    | `[SRC]` `package.json:59`                                                                                         | Dùng gián tiếp qua `consumeRateLimit()` (`src/lib/core/rateLimit.ts`) và `bumpAuthVersion()` (`authRevocation.ts`).               |
| `lucide-react`          | `^0.562.0`                   | `[SRC]` `package.json:66`                                                                                         | Chỉ dùng named imports (cấm `import * as Icons` theo `src/lib/config/theme-config.test.ts:456-459`).                              |
| `vitest`                | `^4.1.12`                    | `[SRC]` `package.json:116`                                                                                        | Chạy unit/component test qua `npm run test:run` hoặc `npx vitest run <file> --reporter=dot`.                                      |
| `@playwright/test`      | `^1.62.1`                    | `[SRC]` `package.json:89`                                                                                         | Visual QA Gate qua `node scripts/visual-qa-runner.mjs --script <path>` (Desktop `1440×900`, Mobile `375×812` × Dark/Light).       |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tạo mới (`[NEW]`)

- `[NEW]` `src/lib/features/admin/adminValidators.ts` — Module thuần 100% (0 import server/NextResponse): Zod v4 `.strict()` schemas cho `users` (`GET`/`POST`/`PATCH`/`DELETE`), `audit-log` (`GET`), helper `sanitizePostgrestSearch()`, `isValidAdminUserId()`, hằng `ADMIN_USER_RANKS`, `PREAPPROVE_RANKS`, `USER_SORT_OPTIONS`, `ADMIN_AUDIT_ACTIONS`.
- `[NEW]` `src/lib/features/admin/adminValidators.test.ts` — Co-located unit tests cho toàn bộ `.strict()` schemas và phòng chống PostgREST filter injection (kể cả `"`).
- `[NEW]` `src/lib/features/admin/adminRateLimit.server.ts` — Server-only rate-limit helper (`enforceAdminMutationRateLimit`) bọc `consumeRateLimit()` + `rateLimitError()`, cô lập chuẩn AF-02.
- `[NEW]` `src/lib/features/admin/adminRateLimit.server.test.ts` — Co-located unit tests cho nhánh cho phép, nhánh 429 (`Retry-After`), và fallback in-memory khi Redis không sẵn có.
- `[NEW]` `src/app/admin/components/AddUserDialog.tsx` — Dialog "Thêm / Duyệt trước Email" dùng `@/components/ui/dialog`, gọi `POST /api/admin/users`.
- `[NEW]` `src/app/admin/components/TrendChartCard.tsx` — Biểu đồ xu hướng 7 ngày UTC bằng SVG thuần chuẩn token Vikini 3.0 (chuyển đổi Tin nhắn / Cuộc trò chuyện / Người dùng mới).
- `[NEW]` `src/app/admin/components/RankModelsModal.tsx` — Modal chọn Model gom nhóm theo `UI_GROUP_LABELS` có tìm kiếm và Chọn tất cả / Bỏ chọn tất cả mỗi nhóm.
- `[NEW]` `src/app/admin/components/StatisticsOverview.test.tsx` — Component tests cho KPI cards, nhảy lọc Chờ duyệt, biểu đồ SVG phân bố rank và biểu đồ 7 ngày.

#### Chỉnh sửa (`[MODIFY]`)

- `[MODIFY]` `src/types/next-auth.d.ts` — Bổ sung `removed?: boolean` vào `interface JWT`.
- `[MODIFY]` `src/lib/features/auth/auth.ts` — Tách nhánh `fresh.status === "not_found"` sang `{ removed: true }` và map `token.removed` sang `session.user.rank = "__removed__"` (xóa sạch `id/email/name/image`).
- `[MODIFY]` `src/lib/features/auth/auth.test.ts` — Cập nhật test `not_found` (Loại C) và thêm test `session()` cho `token.removed`.
- `[MODIFY]` `src/app/features/chat/components/hooks/useAuthGate.ts` — Xử lý `isRemoved = session?.user?.rank === "__removed__"` reset BYOK + `signOut({ callbackUrl: "/auth/signin" })` và chặn auto `signIn()` khi `isRemoved`.
- `[MODIFY]` `src/app/features/chat/components/hooks/useAuthGate.test.ts` — Thêm test cho `__removed__` (reset BYOK, gọi `signOut` tới `/auth/signin`, không gọi `signIn`).
- `[MODIFY]` `src/app/api/admin/users/route.ts` — Nâng cấp `GET` (filter/sort/search/pagination), thêm `POST` (duyệt trước email), nâng cấp `PATCH` (single + bulk + `DatabaseError` + `BULK_UPDATE_USERS`), thêm `DELETE` (single + bulk + `bumpAuthVersion` + `DELETE_USER` / `BULK_DELETE_USERS`), áp dụng rate limit cho `POST`/`PATCH`/`DELETE`.
- `[MODIFY]` `src/app/api/admin/users/route.test.ts` — Cập nhật và mở rộng test đầy đủ cho `GET`/`POST`/`PATCH`/`DELETE` và 429.
- `[MODIFY]` `src/app/api/admin/stats/route.ts` — Thêm `byokUsers`, `liveUsageToday`, `dailySeries` (global) và `defaultModel`, `byokProviders`, `todayMessages`, `todayLiveSeconds`, `recentAuditLogs` (`?userId=`).
- `[MODIFY]` `src/app/api/admin/stats/route.test.ts` — Đồng bộ mock và kiểm tra các trường mới, bảo đảm không bao giờ truy vấn `encrypted_key`/`key_hint`.
- `[MODIFY]` `src/app/api/admin/audit-log/route.ts` — Hỗ trợ `?limit=&offset=&action=&q=`, trả `pagination`, đổi `new Error()` sang `DatabaseError`.
- `[MODIFY]` `src/app/api/admin/audit-log/route.test.ts` — Đồng bộ mock `.range()` và test filter/search/pagination/400/injection/500 `DATABASE_ERROR`.
- `[MODIFY]` `src/app/api/admin/gems/route.ts` — Thêm rate limit cho `POST`/`PUT`/`DELETE`; sửa `DELETE` dùng `.select("id").maybeSingle()` + `NotFoundError("Gem")`.
- `[MODIFY]` `src/app/api/admin/gems/route.test.ts` — Đồng bộ mock `DELETE` + thêm test 404 và 429.
- `[MODIFY]` `src/app/api/admin/personas/route.ts` — Đổi `new Error()` ở `GET` sang `DatabaseError`; thêm rate limit cho `POST`/`PUT`/`DELETE`; sửa `DELETE` dùng `.select("id").maybeSingle()` + `NotFoundError("Persona")`.
- `[MODIFY]` `src/app/api/admin/personas/route.test.ts` — Đồng bộ mock `DELETE` + thêm test 404, `GET` `DatabaseError`, và 429.
- `[MODIFY]` `src/app/api/admin/rank-configs/route.ts` — Áp dụng `enforceAdminMutationRateLimit` cho `PATCH`.
- `[MODIFY]` `src/app/api/admin/rank-configs/route.test.ts` — Thêm test 429 cho `PATCH`.
- `[MODIFY]` `src/app/admin/components/AdminDashboard.tsx` — Bố cục 2 cột Admin Console, badge `Chưa duyệt`, đồng bộ `?tab=`, cảnh báo `confirm()` khi rời `limits` có thay đổi chưa lưu, liên kết nhanh song ngữ, chuyển tab từ KPI Chờ duyệt sang Users lọc `not_whitelisted`.
- `[MODIFY]` `src/app/admin/components/UserManager.tsx` — Banner chờ duyệt, nút Thêm Email (`AddUserDialog`), bộ lọc + sắp xếp + Làm mới, Bulk Action Bar (1 request bulk `PATCH`/`DELETE`, reset `Select`, tất cả có `confirm()`), phân trang thật nối `pagination`, `<EmptyState />`, xóa arbitrary widths & English fallbacks.
- `[MODIFY]` `src/app/admin/components/UserTableRow.tsx` — Avatar chữ cái đầu, badge rank 4 màu tách biệt, nút Duyệt nhanh Basic/Pro cho `not_whitelisted`, nút Khóa/Mở khóa (qua `confirm()`), nút Gỡ khỏi danh sách (`Trash2`, qua `confirm()`), xóa `w-[140px]`.
- `[MODIFY]` `src/app/admin/components/UserDetailModal.tsx` — Chuyển sang `Sheet` drawer bên phải (`@/components/ui/sheet`), hiển thị đầy đủ thống kê, `defaultModel`, `byokProviders`, dùng hôm nay, audit gần đây + nút thao tác nhanh (Đổi rank / Khóa / Gỡ).
- `[MODIFY]` `src/app/admin/components/StatisticsOverview.tsx` — 8 thẻ KPI + nút Làm mới, thẻ Chờ duyệt bấm nhảy sang tab Người dùng lọc `not_whitelisted`, biểu đồ phân bố rank bằng SVG (4 màu riêng, 0 `style={{}}`), tích hợp `<TrendChartCard />`.
- `[MODIFY]` `src/app/admin/components/RankConfigManager.tsx` — Sticky Save Bar (Lưu + Hủy thay đổi), báo trạng thái `onDirtyChange` lên `AdminDashboard`, dùng `<RankModelsModal />`, bổ sung `logger.error()` trong `catch`, xóa English fallbacks.
- `[MODIFY]` `src/app/admin/components/RankConfigCard.tsx` — Hiển thị tên rank đã dịch (`userNotWhitelisted`, `userBasic`, `userPro`, `userAdmin`) và badge màu đồng nhất.
- `[MODIFY]` `src/app/admin/components/GemsManager.tsx` — Chuyển sang `@/components/ui/dialog`, thêm ô Tìm kiếm + Làm mới, chấm màu SVG (0 `style={{}}`), `encodeURIComponent(id)` cho `DELETE`, `logger.error()`, `<EmptyState />`, xóa English fallbacks.
- `[MODIFY]` `src/app/admin/components/PersonasManager.tsx` — Chuyển sang `@/components/ui/dialog`, thêm ô Tìm kiếm + lọc Tone + Làm mới, chấm màu SVG (0 `style={{}}`), `encodeURIComponent(id)` cho `DELETE`, `logger.error()`, `<EmptyState />`, xóa English fallbacks.
- `[MODIFY]` `src/app/admin/components/AuditLogViewer.tsx` — Thêm tìm kiếm, lọc hành động (thêm `CREATE_USER`, `DELETE_USER`, `BULK_DELETE_USERS`), Làm mới, phân trang / Tải thêm, `<EmptyState />`, chip tóm tắt `details` + toggle xem raw JSON.
- `[MODIFY]` `src/app/admin/components/AdminDashboard.test.tsx` — Cập nhật & bổ sung test bố cục 2 cột, `?tab=`, cảnh báo `confirm()` khi rời `limits`, badge Chờ duyệt, AuditLogViewer lọc & phân trang.
- `[MODIFY]` `src/app/admin/components/UserManager.test.tsx` — Cập nhật & bổ sung test bulk 1 request + `confirm()`, `DELETE` 1/nhiều user, `AddUserDialog` `POST`, phân trang/sắp xếp, và `UserDetailModal`.
- `[MODIFY]` `src/app/admin/components/RankConfigManager.test.tsx` — Cập nhật & bổ sung test tên rank dịch, nút Hủy thay đổi, `onDirtyChange`, và `RankModelsModal`.
- `[MODIFY]` `src/lib/utils/translations/vi.ts` — Bổ sung toàn bộ khóa mới cho Admin Console + chuẩn hóa Glossary (`Cuộc trò chuyện`, `Gem`, `Persona`, `Gỡ khỏi danh sách`, `Hủy`).
- `[MODIFY]` `src/lib/utils/translations/en.ts` — Bổ sung khóa tiếng Anh đối xứng 1:1 với `vi.ts`.

---

### 6. Caller-First Design Sketch

#### 6.1 Auth Removal Contract (`src/types/next-auth.d.ts`, `src/lib/features/auth/auth.ts`, `src/app/features/chat/components/hooks/useAuthGate.ts`)

```ts
// src/types/next-auth.d.ts
declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    profileId?: string;
    rank?: string;
    rankVersion?: number;
    rankRefreshedAt?: number;
    blocked?: boolean;
    removed?: boolean;
  }
}

// src/lib/features/auth/auth.ts (trong callbacks.jwt)
if (fresh.status === "not_found") {
  authLogger.warn(`Profile not found during JWT refresh (removed): ${email}`);
  return { removed: true } as typeof token;
}

// src/lib/features/auth/auth.ts (trong callbacks.session)
if (token.blocked) {
  return {
    ...session,
    user: { id: "", rank: "__blocked__", email: undefined, name: undefined, image: undefined },
  };
}
if (token.removed) {
  return {
    ...session,
    user: { id: "", rank: "__removed__", email: undefined, name: undefined, image: undefined },
  };
}

// src/app/features/chat/components/hooks/useAuthGate.ts
const isBlocked = session?.user?.rank === "__blocked__";
const isRemoved = session?.user?.rank === "__removed__";
const isAuthed = status === "authenticated" && !!session?.user?.email;

useEffect(() => {
  if (isBlocked) {
    useByokStore.getState().reset();
    void signOut({ callbackUrl: "/auth/error?error=blocked" });
  } else if (isRemoved) {
    useByokStore.getState().reset();
    void signOut({ callbackUrl: "/auth/signin" });
  }
}, [isBlocked, isRemoved]);

useEffect(() => {
  if (!isAuthLoading && !isAuthed && !isBlocked && !isRemoved) void signIn();
}, [isAuthed, isAuthLoading, isBlocked, isRemoved]);
```

**Security Invariants**:

- Cả `__blocked__` lẫn `__removed__` đều xóa sạch `id`, `email`, `name`, `image` khỏi `session.user`. Vì `getUserId()` kiểm tra `if (!session?.user?.email) throw new UnauthorizedError()`, mọi API gọi từ phiên đã gỡ lập tức bị chặn 401 trên server.
- `isRemoved` chặn `signIn()` tự động chạy song song với `signOut()`, loại bỏ race condition vòng lặp đăng nhập.

#### 6.2 Shared Admin Validators (Pure) & Server-Only Rate Limiter

1. **`src/lib/features/admin/adminValidators.ts` (100% pure — không import `next/server`, `crypto`, hay `*.server`)**:

```ts
export const ADMIN_USER_RANKS = ["not_whitelisted", "basic", "pro", "admin"] as const;
export const PREAPPROVE_RANKS = ["basic", "pro", "admin"] as const;
export const USER_SORT_OPTIONS = ["newest", "oldest", "email_asc", "rank"] as const;
export const ADMIN_AUDIT_ACTIONS = [
  "CREATE_USER",
  "UPDATE_USER_RANK",
  "BLOCK_USER",
  "UNBLOCK_USER",
  "DELETE_USER",
  "BULK_UPDATE_USERS",
  "BULK_DELETE_USERS",
  "UPDATE_RANK_CONFIG",
  "CREATE_GEM",
  "UPDATE_GEM",
  "DELETE_GEM",
  "CREATE_PERSONA",
  "UPDATE_PERSONA",
  "DELETE_PERSONA",
] as const;

export const MAX_BULK_USER_IDS = 100;

export const createUserSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email("Invalid email address")),
    rank: z.enum(PREAPPROVE_RANKS).default("basic"),
  })
  .strict();

export const patchUsersSchema = z
  .union([
    z
      .object({
        userId: adminUserIdSchema,
        rank: z.enum(ADMIN_USER_RANKS).optional(),
        is_blocked: z.boolean().optional(),
      })
      .strict(),
    z
      .object({
        userIds: z.array(adminUserIdSchema).min(1).max(MAX_BULK_USER_IDS),
        rank: z.enum(ADMIN_USER_RANKS).optional(),
        is_blocked: z.boolean().optional(),
      })
      .strict(),
  ])
  .refine((v) => v.rank !== undefined || v.is_blocked !== undefined, {
    message: "No valid fields to update",
  });

export const deleteUsersSchema = z.union([
  z.object({ userId: adminUserIdSchema }).strict(),
  z.object({ userIds: z.array(adminUserIdSchema).min(1).max(MAX_BULK_USER_IDS) }).strict(),
]);

/** Strips PostgREST filter delimiters (comma, parens, quotes, asterisk, backslash) and escapes SQL LIKE wildcards. */
export function sanitizePostgrestSearch(raw: string): string {
  return raw
    .trim()
    .slice(0, 100)
    .replace(/[,()\\*"]/g, "")
    .replace(/[%_]/g, "\\$&");
}
```

2. **`src/lib/features/admin/adminRateLimit.server.ts` (Server-Only — bảo vệ bởi AF-02)**:

```ts
export type AdminRateLimitScope = "users" | "rank-configs" | "gems" | "personas";

export async function enforceAdminMutationRateLimit(
  adminUserId: string,
  scope: AdminRateLimitScope
): Promise<NextResponse | null>;
```

#### 6.3 Admin API Contracts

1. **`GET /api/admin/users`**:
   - Query: `?limit=1..1000` (default `1000`), `?offset=0..` (default `0`), `?q=` (tìm email bằng `.ilike("email", ...)`), `?rank=not_whitelisted|basic|pro|admin`, `?status=active|blocked`, `?sort=newest|oldest|email_asc|rank` (default `newest`; riêng `sort=rank` dùng `.order("rank", { ascending: true }).order("created_at", { ascending: false })` để phân trang xác định).
   - Response: `{ success: true, data: { users, pagination: { total, limit, offset, hasMore } } }` (tương thích ngược 100% khi gọi không tham số).
2. **`POST /api/admin/users`**:
   - Rate limit (`enforceAdminMutationRateLimit(admin.userId, "users")`, `60 req / 60s`), validate `createUserSchema` (`.strict()`).
   - Kiểm tra tồn tại qua `.eq("email", email).maybeSingle()` → trùng trả `409` (`new AppError("User with this email already exists", 409, "USER_ALREADY_EXISTS")`).
   - Insert `{ id: email, email, rank, is_blocked: false }` (xử lý race `23505` → `409 USER_ALREADY_EXISTS`).
   - Ghi audit `CREATE_USER` (`details: { rank }`), trả `201 Created` với `{ user }`.
3. **`PATCH /api/admin/users`**:
   - Rate limit (`users`), validate `patchUsersSchema` (`.strict()`, từ chối payload mơ hồ chứa đồng thời `userId` và `userIds`).
   - **Pre-lookup self-protection**: nếu bất kỳ ID đầu vào (lowercase) khớp `admin.userId` → ném `ForbiddenError("Cannot modify your own admin account")` (403, 0 truy vấn/ghi DB).
   - Giải mã toàn bộ `ids` (dedup) từ `profiles` (lookup theo `id` + fallback `email` lowercase), sau đó **deduplicate `matchedProfiles` theo `profile.id`** (tránh đếm trùng khi payload gửi cả UUID và email của cùng 1 user).
   - **Post-lookup self-protection trước khi ghi DB**: nếu bất kỳ `targetProfile` nào khớp `admin.userId` (`id.toLowerCase() === admin.userId || email.toLowerCase() === admin.userId`) → ném `ForbiddenError("Cannot modify your own admin account")` (403, 0 DB writes).
   - Nếu không tìm thấy user nào → ném `NotFoundError("User")` (404).
   - Cập nhật `.update(updates).in("id", matchedIds)`, lỗi DB ném `DatabaseError`.
   - Thu hồi phiên: `await Promise.all(canonicalEmails.map((e) => bumpAuthVersion(e)))`.
   - Ghi audit: single giữ nguyên `BLOCK_USER` / `UNBLOCK_USER` / `UPDATE_USER_RANK`; bulk ghi `BULK_UPDATE_USERS` với `details: { count, targetEmails, updates }`.
   - Trả `{ success: true, updatedCount, notFoundIds }`.
4. **`DELETE /api/admin/users`**:
   - Rate limit (`users`). Đọc `const rawBody = await req.text();`:
     - Nếu `rawBody.trim().length > 0`: parse bằng `JSON.parse(rawBody)` (JSON hỏng → `400 ValidationError("Invalid JSON body")`) và validate bằng `deleteUsersSchema` (`.strict()`).
     - Chỉ khi `rawBody.trim().length === 0`: fallback sang query param `?userId=` (validate bằng `adminUserIdSchema`; thiếu → `400 ValidationError("Missing userId or userIds")`).
   - **Pre-lookup & Post-lookup self-protection** + **dedup `matchedProfiles` theo `profile.id`** giống `PATCH` → nếu khớp `admin.userId` ném `ForbiddenError("Cannot remove your own admin account")` (403, 0 DB deletes).
   - Nếu 0 hồ sơ khớp → ném `NotFoundError("User")` (404).
   - Xóa duy nhất trên `profiles`: `.delete().in("id", matchedIds).select("id, email, rank, is_blocked")`; lỗi DB ném `DatabaseError`.
   - **Chống TOCTOU xóa đồng thời**: nếu `!deletedRows || deletedRows.length === 0` → ném `NotFoundError("User")` (404, không `bumpAuthVersion`, không ghi audit). Chỉ gọi `bumpAuthVersion(canonicalEmail)` và ghi audit `DELETE_USER` (single) / `BULK_DELETE_USERS` (bulk) cho đúng danh sách `deletedRows` thực sự bị xóa.
   - Trả `{ deleted: true, deletedCount: deletedRows.length, notFoundIds }`.
5. **`GET /api/admin/stats`**:
   - **Global**:
     - `byokUsers` (`user_byok_keys.select("user_id").order("user_id", { ascending: true })`) và `liveUsageToday` (`daily_live_usage.select("dictation_seconds, live_1_seconds, live_duplex_seconds").eq("date", todayDateStr).order("user_id", { ascending: true })`) dùng helper phân trang có trần an toàn `fetchBoundedPages` (`.range(offset, offset + 999)`, dừng sớm khi `< 1000`, tối đa `10` trang = `10.000` dòng; lỗi bất kỳ trang nào đều ném `DatabaseError`).
     ```ts
     {
       users: { total, active, blocked, byRank: { admin, pro, basic, not_whitelisted } },
       conversations: { total, today },
       messages: { today },
       byokUsers: number, // distinct user_id count từ user_byok_keys (chỉ select "user_id", phân trang .range())
       liveUsageToday: {
         dictationSeconds: number,
         live1Seconds: number,
         liveDuplexSeconds: number,
         totalSeconds: number,
         activeUsers: number,
       },
       dailySeries: Array<{ date: string; conversations: number; messages: number; newUsers: number }>, // 7 ngày UTC
     }
     ```
   - **User detail (`?userId=...`)**:
     - Validate `isValidAdminUserId(userIdParam)` → invalid trả 400 `ValidationError`.
     - Tra `profiles` (`id, email, default_model`) bằng `.eq("id", trimmed)` (nếu không phải email) hoặc `.eq("email", trimmed.toLowerCase())` để lấy `canonicalEmail`, `profileId` (`string | null`), và `defaultModel`.
     - Chạy song song: `conversations` count, `messages` inner-join count, `user_byok_keys` (`select("provider")`), `daily_message_counts` (`select("count")` cho hôm nay UTC), `daily_live_usage` (`select("dictation_seconds, live_1_seconds, live_duplex_seconds")` cho hôm nay UTC), và `admin_audit_logs`: luôn chạy `.eq("target_email", canonicalEmail)` và **chỉ chạy truy vấn thứ hai `.eq("target_id", profileId)` khi `profileId !== null && profileId !== canonicalEmail`** (tuyệt đối không truyền `null`, không nội suy `.or()`).
     - Với lỗi trên `admin_audit_logs`: chỉ fallback `[]` khi `code === "42P01"` hoặc thông báo chứa `"does not exist"`; mọi lỗi DB khác trên `admin_audit_logs` hoặc bất kỳ bảng nào khác đều fail-closed bằng `throw new DatabaseError(...)`. Gộp & deduplicate theo `id`, sắp xếp giảm dần theo `created_at`, cắt tối đa 10 mục.
     ```ts
     {
       conversations: number,
       messages: number,
       defaultModel: string | null,
       byokProviders: string[],
       todayMessages: number,
       todayLiveSeconds: { dictation: number; live1: number; liveDuplex: number; total: number },
       recentAuditLogs: AdminAuditLogEntry[],
     }
     ```
6. **`GET /api/admin/audit-log`**:
   - Chữ ký giữ tương thích ngược: `export async function GET(req?: NextRequest)`.
   - Query: `?limit=1..100` (default `50`), `?offset=0..` (default `0`), `?action=` (allowlist `ADMIN_AUDIT_ACTIONS`), `?q=` (đã đi qua `sanitizePostgrestSearch`, loại `,()\*` và `"`).
   - Trả `{ logs, tableExists, pagination: { total, limit, offset, hasMore } }`. Lỗi DB khác `42P01` ném `DatabaseError`.
7. **`DELETE /api/admin/gems` & `DELETE /api/admin/personas`**:
   - Chuỗi `.delete().eq("id", id).eq("is_premade", true).select("id").maybeSingle()`.
   - Nếu `!data` → ném `NotFoundError("Gem" | "Persona")` (404) trước khi xóa cache / ghi audit log.

#### 6.4 Admin Console UI Architecture (`src/app/admin/components/**`)

- **`AdminDashboard.tsx`**:
  - Layout 2 cột trên Desktop (`lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6`) nhưng chỉ render **DUY NHẤT 1 container `role="tablist"`** phản ứng theo breakpoint (`flex flex-row gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0`) chứa đúng 6 nút `role="tab"` (loại bỏ hoàn toàn trùng lặp DOM và đảm bảo `getByRole("tablist")` / `getByRole("tab")` hoạt động chuẩn).
  - 6 mục điều hướng theo thứ tự: `Tổng quan` (`stats`), `Người dùng` (`users` + badge `pendingCount`), `Giới hạn` (`limits`), `Global Gems` (`gems`), `Global Personas` (`personas`), `Nhật ký` (`audit`).
  - Default tab là `"stats"` (đồng bộ `?tab=` trên mount qua `useEffect` đọc `window.location.search`, ghi lại qua `window.history.replaceState` khi đổi tab).
  - **Không double-fetch `/api/admin/stats` lúc mount**: khi ở tab `"stats"`, `StatisticsOverview` báo `stats.users.byRank.not_whitelisted` lên qua callback `onPendingCountChange(count)`. Chỉ khi mở trực tiếp `?tab=` khác `"stats"` hoặc khi `onUsersMutated()` kích hoạt sau thao tác ở `UserManager`, `AdminDashboard` gọi 1 truy vấn nhẹ `GET /api/admin/users?rank=not_whitelisted&limit=1` và lấy `data.pagination.total` cho badge `Chưa duyệt`.
  - Khi rời tab `limits` mà `hasUnsavedLimits === true`, gọi `confirm()` (hỏi xác nhận hủy thay đổi chưa lưu) trước khi chuyển tab.
  - Khi bấm thẻ KPI **Chờ duyệt** trong `StatisticsOverview`, truyền `initialRankFilter="not_whitelisted"` và chuyển sang tab `users`.
- **`UserManager.tsx` + `UserTableRow.tsx` + `AddUserDialog.tsx` + `UserDetailModal.tsx`**:
  - Phân trang server-side với `PAGE_SIZE = 25` (`GET /api/admin/users?limit=25&offset=...&q=...&rank=...&status=...&sort=...`), debounce ô tìm kiếm `250ms`, tự reset về trang 1 (`offset = 0`) khi thay đổi bộ lọc/sắp xếp.
  - **Dọn `selectedIds` & chống kẹt trang cuối rỗng**: luôn reset `selectedIds` về `new Set()` mỗi khi đổi `offset`, `searchQuery`, `rankFilter`, `statusFilter`, `sort` hoặc sau mọi mutation (`POST`/`PATCH`/`DELETE`). Khi `fetchUsers()` trả `users.length === 0 && offset > 0`: nếu `pagination.total > 0`, tự lùi `offset` về trang hợp lệ gần nhất `Math.floor((pagination.total - 1) / PAGE_SIZE) * PAGE_SIZE` và tải lại; nếu `pagination.total === 0`, đặt `offset = 0`.
  - Banner cảnh báo chờ duyệt khi `pendingCount > 0` kèm nút lọc nhanh `Chưa duyệt`.
  - Bulk Action Bar: dùng controlled state `bulkRankValue = ""` và reset về `""` ngay sau `onValueChange` (sửa lỗi Select kẹt giá trị), nút `Khóa hàng loạt`, `Mở khóa hàng loạt`, `Gỡ khỏi danh sách hàng loạt` — tất cả gọi `confirm()` trước và gửi đúng **1 request bulk** (`PATCH` hoặc `DELETE`).
  - `UserTableRow.tsx`: Avatar chữ cái đầu (dùng token `bg-(--soft) text-(--accent)`), 4 màu rank tách biệt, nút **Duyệt nhanh `Basic` / `Pro`** cho `not_whitelisted` (gọi `handleRankChange` đi qua `confirm()` thống nhất với thao tác đổi rank), nút Khóa/Mở khóa (qua `confirm()`), nút Gỡ khỏi danh sách (`Trash2`, qua `confirm()`).
  - `UserDetailModal.tsx`: Nâng cấp lên `Sheet` drawer bên phải (`@/components/ui/sheet`) hiển thị tổng quan, `defaultModel`, `byokProviders`, dùng hôm nay (tin nhắn & phút Live), nhật ký gần đây, và thanh thao tác nhanh (Đổi rank / Khóa-Mở khóa / Gỡ khỏi danh sách — đều qua `confirm()`) gọi lại callback của `UserManager`.
- **`StatisticsOverview.tsx` + `TrendChartCard.tsx`**:
  - 8 thẻ KPI (Tổng user, Chờ duyệt có bấm nhảy lọc, Đang hoạt động, Bị khóa, Cuộc trò chuyện, Tin nhắn hôm nay, Phút Live hôm nay, Người dùng BYOK) + nút Làm mới; gọi `onPendingCountChange?.(data.users.byRank.not_whitelisted)` mỗi khi fetch thành công.
  - Thanh phân bố rank dùng `<svg viewBox="0 0 100 8" preserveAspectRatio="none">` với 4 token tách biệt (`fill-(--warning)`, `fill-(--accent)`, `fill-(--success)`, `fill-(--muted)`), 0 `style={{}}`.
  - `<TrendChartCard />` vẽ biểu đồ cột/đường 7 ngày UTC bằng SVG thuần + bảng `sr-only` cho trình đọc màn hình.
- **`RankConfigManager.tsx` + `RankConfigCard.tsx` + `RankModelsModal.tsx`**:
  - Sticky Save Bar dưới chân tab khi `hasChanges === true` có nút **Lưu thay đổi** và **Hủy thay đổi** (reset về `configs`).
  - Truyền `onDirtyChange?: (dirty: boolean) => void` lên `AdminDashboard`.
  - `RankConfigCard` hiển thị tên rank đã dịch (`userNotWhitelisted`, `userBasic`, `userPro`, `userAdmin`) kèm badge phân cấp.
  - `RankModelsModal` hiển thị tiêu đề bằng **tên rank đã dịch** (`t(RANK_LABEL_KEYS[rank])` thay cho chuỗi enum thô `{modelModalRank}`), có ô tìm kiếm model, gom nhóm theo `UI_GROUP_LABELS`, nút Chọn tất cả / Bỏ chọn tất cả cho từng nhóm.
- **`GemsManager.tsx` & `PersonasManager.tsx`**:
  - Thay raw `@radix-ui/react-dialog` bằng `@/components/ui/dialog`.
  - Thêm thanh Tìm kiếm (+ bộ lọc Tone ở `PersonasManager`) + nút Làm mới.
  - Hiển thị chấm màu accent bằng `<svg>` validated hex (0 `style={{}}`).
  - Dùng `encodeURIComponent(id)` cho `DELETE`, bổ sung `logger.error()` trong `catch`, `<EmptyState />` khi kết quả tìm kiếm rỗng.
- **`AuditLogViewer.tsx`**:
  - Thanh công cụ Tìm kiếm (`q`) + Chọn hành động (`action`, bổ sung `CREATE_USER`, `DELETE_USER`, `BULK_DELETE_USERS`) + nút Làm mới.
  - Phân trang / nút **Tải thêm** nối với `pagination.hasMore`.
  - Hiển thị `details` thành chip tóm tắt dễ đọc (rank, count, targetEmails, is_blocked, name) kèm nút bật/tắt xem JSON thô.

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

#### Giai đoạn 1 — Auth Revocation Fix & Shared Admin Validators (Tier 2 Core)

- [x] **Bước 1.1**: Cập nhật `src/types/next-auth.d.ts` thêm `removed?: boolean` vào `interface JWT`.
- [x] **Bước 1.2**: Cập nhật `src/lib/features/auth/auth.ts` đổi nhánh `fresh.status === "not_found"` sang `return { removed: true } as typeof token` và bổ sung nhánh `if (token.removed)` trong `callbacks.session` trả `rank: "__removed__"` với `id: ""`, `email: undefined`, `name: undefined`, `image: undefined`.
- [x] **Bước 1.3**: Cập nhật `src/app/features/chat/components/hooks/useAuthGate.ts` bổ sung `isRemoved = session?.user?.rank === "__removed__"`, reset `useByokStore` + gọi `signOut({ callbackUrl: "/auth/signin" })`, và chặn `signIn()` tự động khi `isBlocked || isRemoved`.
- [x] **Bước 1.4**: Cập nhật `src/lib/features/auth/auth.test.ts` (Loại C) và `src/app/features/chat/components/hooks/useAuthGate.test.ts` phủ đầy đủ nhánh `__blocked__` và `__removed__`.
- [x] **Bước 1.5**: Tạo `src/lib/features/admin/adminValidators.ts` (thuần 100%, Zod `.strict()` + `sanitizePostgrestSearch`) + `adminValidators.test.ts`, và tạo `src/lib/features/admin/adminRateLimit.server.ts` (`enforceAdminMutationRateLimit`) + `adminRateLimit.server.test.ts`.

#### Giai đoạn 2 — Nâng cấp toàn bộ Admin APIs (`src/app/api/admin/**`)

- [x] **Bước 2.1**: Nâng cấp `src/app/api/admin/users/route.ts` (mở rộng `GET`, thêm `POST`, nâng cấp `PATCH` single/bulk + `DatabaseError`, thêm `DELETE` single/bulk + `bumpAuthVersion` + audit log, áp dụng rate limit) và cập nhật `src/app/api/admin/users/route.test.ts`.
- [x] **Bước 2.2**: Nâng cấp `src/app/api/admin/stats/route.ts` (global thêm `byokUsers`, `liveUsageToday`, `dailySeries` 7 ngày UTC; `?userId=` thêm `defaultModel`, `byokProviders`, `todayMessages`, `todayLiveSeconds`, `recentAuditLogs`) và cập nhật `src/app/api/admin/stats/route.test.ts`.
- [x] **Bước 2.3**: Nâng cấp `src/app/api/admin/audit-log/route.ts` (hỗ trợ `?limit=&offset=&action=&q=`, `pagination`, `DatabaseError`) và cập nhật `src/app/api/admin/audit-log/route.test.ts`.
- [x] **Bước 2.4**: Cập nhật `src/app/api/admin/gems/route.ts`, `src/app/api/admin/personas/route.ts`, `src/app/api/admin/rank-configs/route.ts` (kiểm tra `NotFoundError` khi `DELETE`, đổi `new Error()` ở `personas GET` sang `DatabaseError`, áp dụng `enforceAdminMutationRateLimit` cho các mutation) và cập nhật 3 file `route.test.ts` tương ứng.

#### Giai đoạn 3 — Song ngữ VI/EN (`src/lib/utils/translations/`)

- [x] **Bước 3.1**: Cập nhật đồng thời `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`: chuẩn hóa các khóa Admin cũ theo Fixed Bilingual UI Glossary (`Cuộc trò chuyện`, `Gem`, `Persona`, `Hủy`) và thêm đầy đủ khóa mới (thêm user, gỡ khỏi danh sách, xác nhận khóa/gỡ, sắp xếp, phân trang, KPI mới, biểu đồ 7 ngày, Sticky Save Bar, lọc/tìm kiếm Gems/Personas/Audit, nhãn hành động audit `CREATE_USER`/`DELETE_USER`/`BULK_DELETE_USERS`).

#### Giai đoạn 4 — Thiết kế lại giao diện Admin Console (`src/app/admin/components/**`)

- [x] **Bước 4.1**: Tạo `src/app/admin/components/TrendChartCard.tsx` và nâng cấp `src/app/admin/components/StatisticsOverview.tsx` (8 KPI cards + nút Làm mới + bấm Chờ duyệt chuyển sang tab Users + biểu đồ SVG phân bố rank 4 màu tách biệt + biểu đồ 7 ngày).
- [x] **Bước 4.2**: Tạo `src/app/admin/components/AddUserDialog.tsx`; nâng cấp `src/app/admin/components/UserTableRow.tsx`, `src/app/admin/components/UserDetailModal.tsx` (Sheet drawer + quick actions), và `src/app/admin/components/UserManager.tsx` (banner chờ duyệt, tìm kiếm/lọc/sắp xếp, Bulk Action Bar 1 request + `confirm()`, phân trang thật, `<EmptyState />`).
- [x] **Bước 4.3**: Tạo `src/app/admin/components/RankModelsModal.tsx`; nâng cấp `src/app/admin/components/RankConfigCard.tsx` (tên rank đã dịch) và `src/app/admin/components/RankConfigManager.tsx` (Sticky Save Bar + Hủy thay đổi + `onDirtyChange` + `logger.error()`).
- [x] **Bước 4.4**: Nâng cấp `src/app/admin/components/GemsManager.tsx`, `src/app/admin/components/PersonasManager.tsx` (chuyển sang `@/components/ui/dialog`, tìm kiếm/lọc Tone, Làm mới, chấm màu SVG, `encodeURIComponent`, `logger.error()`), và `src/app/admin/components/AuditLogViewer.tsx` (tìm kiếm, lọc hành động, Làm mới, phân trang/Tải thêm, chip `details` + toggle raw JSON).
- [x] **Bước 4.5**: Nâng cấp `src/app/admin/components/AdminDashboard.tsx` (bố cục 2 cột Desktop + tab cuộn ngang Mobile, badge Chờ duyệt, đồng bộ `?tab=`, cảnh báo `confirm()` khi rời `limits` chưa lưu, liên kết nhanh song ngữ).

#### Giai đoạn 5 — Component Tests, Verification Gate & Visual QA

- [x] **Bước 5.1**: Cập nhật `src/app/admin/components/AdminDashboard.test.tsx`, `UserManager.test.tsx`, `RankConfigManager.test.tsx`, và tạo `StatisticsOverview.test.tsx`.
- [x] **Bước 5.2**: Chạy đầy đủ Verification Gate trên PowerShell 5.1: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
- [x] **Bước 5.3**: Chạy Visual QA Gate qua `node scripts/visual-qa-runner.mjs --script <path>` chụp 4 ảnh PNG ngoài git (Desktop `1440×900` & Mobile `375×812` × Dark & Light) cho `/admin`, kiểm tra `scrollWidth <= innerWidth` + `axe-core`, và mở từng ảnh bằng `read_file` để nghiệm thu.
- [x] **Bước 5.4**: Cập nhật `docs/CHANGELOG.md` (giữ `< 35,000` bytes).

---

### Test Contract

| ID    | Nhóm / Module                             | Đầu vào & Điều kiện                                                                                                                                                          | Đầu ra kỳ vọng & Invariant                                                                                                                                                                                                                                                                             |
| ----- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TC-01 | `auth.ts` (`jwt` + `session`)             | `refreshTokenFromDBDetailed` trả `{ status: "not_found" }`                                                                                                                   | `jwt()` trả `{ removed: true }` (không có `blocked`); `session()` trả `rank: "__removed__"` và xóa sạch `id/email/name/image`.                                                                                                                                                                         |
| TC-02 | `auth.ts` (`jwt` + `session`)             | `refreshTokenFromDBDetailed` trả `{ status: "ok", isBlocked: true }`                                                                                                         | `jwt()` trả `{ blocked: true }`; `session()` trả `rank: "__blocked__"` (bảo toàn hoàn toàn hành vi khóa tài khoản).                                                                                                                                                                                    |
| TC-03 | `useAuthGate.ts`                          | `session.user.rank === "__removed__"`                                                                                                                                        | Reset `useByokStore`, gọi `signOut({ callbackUrl: "/auth/signin" })`, KHÔNG gọi `signIn()`, `isAuthed === false`.                                                                                                                                                                                      |
| TC-04 | `POST /api/admin/users`                   | `{ email: "  New@Example.COM ", rank: "pro" }` / trùng email / email sai / rank `"not_whitelisted"`                                                                          | 201 tạo `{ id: "new@example.com", email: "new@example.com", rank: "pro", is_blocked: false }` + audit `CREATE_USER`; trùng trả 409 `USER_ALREADY_EXISTS`; sai định dạng/rank trả 400.                                                                                                                  |
| TC-05 | `PATCH /api/admin/users` (single & bulk)  | Single `{ userId, rank }`, Bulk `{ userIds: [u1, u2], is_blocked: true }`, payload mơ hồ `{ userId, userIds, rank }`, bulk chứa `admin.userId` hoặc UUID + email cùng 1 user | Payload mơ hồ trả 400 (`.strict()`); dedup `matchedProfiles` theo `profile.id`; chứa chính mình (trước hoặc sau lookup) trả 403 với 0 DB writes; bulk ghi `BULK_UPDATE_USERS` + gọi `bumpAuthVersion`; lỗi DB trả 500 `DATABASE_ERROR`.                                                                |
| TC-06 | `DELETE /api/admin/users` (single & bulk) | JSON `{ userId }` / `{ userIds }`, body rỗng + `?userId=`, JSON hỏng `{bad`, xóa chính mình, race TOCTOU xóa 0 dòng                                                          | JSON hỏng trả 400; chỉ fallback `?userId=` khi body rỗng; tự xóa trả 403 (0 deletes); TOCTOU 0 dòng bị xóa trả 404 (0 `bumpAuthVersion`, 0 audit); thành công chỉ `bumpAuthVersion` & ghi `DELETE_USER` / `BULK_DELETE_USERS` cho `deletedRows`.                                                       |
| TC-07 | `GET /api/admin/users`                    | Không tham số vs `?limit=25&offset=25&q=alice&rank=pro&status=active&sort=rank` / param lỗi                                                                                  | Không tham số giữ nguyên `limit=1000, offset=0`; `sort=rank` áp dụng secondary sort `created_at DESC`; param sai trả 400.                                                                                                                                                                              |
| TC-08 | `GET /api/admin/stats` (global & detail)  | Global (> 1.000 dòng `user_byok_keys` / `daily_live_usage`) + `?userId=<email\|UUID>` + `?userId=invalid-id` + lỗi DB trên `admin_audit_logs`                                | Global phân trang `.range()` có trần an toàn trả đủ `byokUsers`, `liveUsageToday`, `dailySeries` (7 UTC); detail không bao giờ select `encrypted_key`/`key_hint`, chỉ query `target_id` khi `profileId && profileId !== canonicalEmail`, lỗi DB khác `42P01` trả 500 `DATABASE_ERROR`, ID sai trả 400. |
| TC-09 | `GET /api/admin/audit-log`                | `GET()` không tham số, `?limit=20&offset=0&action=DELETE_USER&q=alice`, `?limit=101`, `?q=a",action.eq.BLOCK_USER`                                                           | Chữ ký `GET(req?: NextRequest)` tương thích ngược; trả `pagination`; `limit > 100` trả 400; chuỗi injection (kể cả `"`) bị làm sạch; lỗi DB khác `42P01` trả 500 `DATABASE_ERROR`.                                                                                                                     |
| TC-10 | `DELETE /api/admin/{gems,personas}` + 429 | Xóa ID không tồn tại; vượt quá rate limit trên `adminRateLimit.server.ts` & mutation routes                                                                                  | Không tồn tại trả 404 `NOT_FOUND` (không xóa cache, không ghi audit); vượt rate limit trả 429 với header `Retry-After`.                                                                                                                                                                                |
| TC-11 | `AdminDashboard` + `RankConfigManager` UI | 1 `role="tablist"` duy nhất (6 `role="tab"`), không double-fetch `/api/admin/stats` lúc mount, đổi tab `?tab=`, cảnh báo rời `limits`, tiêu đề `RankModelsModal` đã dịch     | `getByRole("tablist")` duy nhất; mount mặc định gọi `/api/admin/stats` đúng 1 lần; rời `limits` bẩn hỏi `confirm()`; Reset hoàn tác; `RankModelsModal` hiển thị tên rank đã dịch và gom nhóm `UI_GROUP_LABELS`.                                                                                        |
| TC-12 | `UserManager` + `StatisticsOverview` UI   | Duyệt nhanh Basic/Pro (`confirm`), Khóa/Gỡ (`confirm`), Bulk 1 request, đổi trang/filter dọn `selectedIds`, xóa hết trang cuối tự lùi `offset`, bấm KPI Chờ duyệt            | Đổi trang/filter/mutation luôn xóa `selectedIds`; xóa hết dòng trang cuối tự lùi `offset`; bulk chỉ gửi 1 request và reset `Select`; KPI Chờ duyệt chuyển sang tab `users` lọc `not_whitelisted`; 0 `style={{}}`.                                                                                      |

---

### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Wiring Probes (Chứng minh nối dây hoạt động thật)

1. **Auth Removal End-to-End Wiring**: `DELETE /api/admin/users` gọi `bumpAuthVersion(canonicalEmail)` → `auth.ts` `jwt()` phát hiện version mới và gọi `refreshTokenFromDBDetailed()` trả `not_found` → trả `{ removed: true }` → `session()` phát `rank: "__removed__"` → `useAuthGate()` reset `useByokStore` và gọi `signOut({ callbackUrl: "/auth/signin" })`.
2. **Bulk API Wiring**: `UserManager` bấm Khóa / Mở khóa / Đổi rank / Gỡ hàng loạt → hiển thị `confirm()` → gửi đúng 1 HTTP request (`PATCH` hoặc `DELETE` với `{ userIds }`) thay vì vòng lặp `N` request.
3. **Cross-Tab Pending Approval Wiring**: `StatisticsOverview` bấm thẻ KPI **Chờ duyệt** → `AdminDashboard` chuyển `activeTab` sang `"users"`, cập nhật `?tab=users`, và truyền filter `not_whitelisted` xuống `UserManager`.
4. **Unsaved Limits Guard Wiring**: Chỉnh sửa giá trị trong `RankConfigManager` → `onDirtyChange(true)` → bấm tab khác trên `AdminDashboard` → hộp thoại `confirm()` chặn chuyển tab cho đến khi Admin xác nhận.

#### Negative Probes (Chứng minh phòng thủ chặn lỗi & lạm dụng)

1. **NP-01 (Self-Modification / Self-Deletion Block)**: `PATCH` / `DELETE /api/admin/users` với payload bulk `userIds: ["other@example.com", "admin@test.com"]` (hoặc legacy UUID trùng email admin) phải trả `403 FORBIDDEN` và thực hiện **0 lệnh ghi/xóa DB**.
2. **NP-02 (BYOK Secret Non-Exposure)**: Assert danh sách `select` calls trong `src/app/api/admin/stats/route.test.ts` trên bảng `user_byok_keys` không bao giờ chứa `encrypted_key`, `key_hint`, hay `*`.
3. **NP-03 (PostgREST Filter Injection Neutralization)**: Unit test `sanitizePostgrestSearch('alice@a.com",action.eq.BLOCK_USER)')` phải loại bỏ toàn bộ ký tự `,`, `(`, `)`, `"`, `*`, `\` trước khi lắp filter `GET /api/admin/audit-log`.
4. **NP-04 (Auth Blocked vs Removed Separation)**: Test khẳng định `useAuthGate` KHÔNG chuyển hướng `/auth/error?error=blocked` khi `rank === "__removed__"`, và KHÔNG gọi `signIn()` trong lúc `signOut()` đang chạy.
5. **NP-05 (Design Token, AF-02 Boundary & Static Guard)**: `npm run lint` (5 rule `vikini-design/*`) + `npx vitest run tests/architecture/fitness.test.ts src/lib/config/theme-config.test.ts` + `git grep -n "style=\|w-\[\|min-w-\[\|t(\".*\") ||" src/app/admin/` trả 0 vi phạm.

#### Verification Commands (PowerShell 5.1)

```powershell
# 1. Co-located & targeted tests
npx vitest run src/lib/features/auth/auth.test.ts src/app/features/chat/components/hooks/useAuthGate.test.ts src/lib/features/admin/adminValidators.test.ts src/lib/features/admin/adminRateLimit.server.test.ts src/app/api/admin/ src/app/admin/ tests/architecture/fitness.test.ts src/lib/config/theme-config.test.ts --reporter=dot

# 2. Full repository verification gate
npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand

# 3. Static hygiene probe on admin UI
git grep -n "style=\|w-\[\|min-w-\[\|t(\".*\") ||" src/app/admin/

# 4. Visual QA Gate (Desktop 1440x900 & Mobile 375x812 x Dark & Light)
node scripts/visual-qa-runner.mjs --script <temp-admin-qa-script.mjs>
```

---

### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản đối kháng (Adversarial Timeline)                                                                                                                           | Mức độ | Biện pháp kiểm soát kỹ thuật                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1 — Race condition khi Admin gỡ user đang hoạt động rồi user đăng nhập lại ngay lập tức**: Redis còn lưu `auth:version` thời điểm xóa `T1`, user bấm Google Login ở `T2`. | Cao    | `jwt()` khi đăng nhập mới gán `token.rankVersion = Date.now()` (`T2 >= T1`). Nếu đồng hồ lệch khiến `T1 > T2`, nhánh refresh đọc DB thấy dòng `not_whitelisted` vừa tạo (`status: "ok"`) và cập nhật lại `rankVersion`, không bao giờ revoke sai.                                                                                                        |
| **R2 — User bị gỡ đang mở màn hình `/images` hoặc `/novelcrafter` không dùng `useAuthGate`**: Phiên JWT trả `rank: "__removed__"` với `email: undefined`.                    | Cao    | Mọi route API gọi `getUserId()` (`src/lib/features/auth/getUserId.ts:13`) ném `401 UnauthorizedError` ngay lập tức khi `email` rỗng; `AdminPage` redirect `/auth/signin`.                                                                                                                                                                                |
| **R3 — PostgREST 1.000-row cap làm sai lệch `dailySeries`, `byokUsers`, `liveUsageToday` và double-fetch `/api/admin/stats` tạo đột biến 60 DB query lúc mount**.            | Cao    | `dailySeries` dùng head-only `count: "exact"`; `byokUsers` & `liveUsageToday` phân trang `.range()` có trần an toàn (10 trang × 1.000 dòng); `AdminDashboard` nhận `pendingCount` qua callback từ `StatisticsOverview` (không double-fetch) và chỉ dùng `GET /api/admin/users?rank=not_whitelisted&limit=1` khi mở trực tiếp tab khác hoặc sau mutation. |
| **R4 — PostgREST `.or()` filter injection (kể cả `"`) qua tham số `q` ở `GET /api/admin/audit-log` hoặc `userId` ở `GET /api/admin/stats`**.                                 | Cao    | `stats?userId=` validate chặt qua `adminUserIdSchema` và dùng truy vấn `.eq()` có tham số (chỉ query `target_id` khi `profileId && profileId !== canonicalEmail`); `audit-log?q=` làm sạch bằng `sanitizePostgrestSearch()` chặn ký tự `,()\\*"`.                                                                                                        |
| **R5 — Bulk `PATCH`/`DELETE` gửi kèm ID của chính Admin (UUID cũ), trùng lặp UUID+email, payload mơ hồ `{ userId, userIds }`, hoặc TOCTOU xóa 0 dòng**.                      | Cao    | Dùng `.strict()` trên Zod union; kiểm tra self-protection cả trước & sau lookup; dedup `matchedProfiles` theo `profile.id`; sau `.delete().in(...).select(...)` kiểm tra `deletedRows.length === 0` → 404 và chỉ `bumpAuthVersion`/audit cho `deletedRows`.                                                                                              |
| **R6 — Rate limiter chia sẻ state in-memory giữa các test hoặc rò rỉ `redis.server` sang client bundle (AF-02)**.                                                            | Cao    | Cô lập `enforceAdminMutationRateLimit` trong `src/lib/features/admin/adminRateLimit.server.ts` (giữ `adminValidators.ts` thuần 100%); mọi `route.test.ts` mock `adminRateLimit.server` hoặc reset in-memory store trong `beforeEach`.                                                                                                                    |
| **R7 — Bố cục 2 cột Admin Console trùng `role="tablist"`, tràn ngang Mobile `375px`, hoặc `selectedIds` kẹt qua phân trang / trang cuối rỗng sau xóa**.                      | Trung  | Dùng duy nhất 1 `role="tablist"` responsive (`flex-row overflow-x-auto lg:flex-col lg:overflow-visible`); reset `selectedIds` khi đổi trang/filter/sort/mutation và tự lùi `offset` khi xóa hết trang cuối; chạy `npm run lint` + Visual QA Playwright kiểm tra `scrollWidth <= innerWidth` trên 4 viewport/theme.                                       |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Mode**: Primary Architecture Review (`CRITIC_REQUIRED: yes` — chạm `src/lib/features/auth/auth.ts`, `src/lib/features/auth/auth.test.ts`)
- **Pre-Flight Check**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-admin-dashboard-overhaul.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Prior Findings Status**: Không áp dụng (Lượt Audit đầu tiên — Run 1).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                                                                                                                         | Bằng chứng                                                                                                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ---------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/core/rateLimit.ts:5-6`; `src/app/api/AGENTS.md:8`; `tests/architecture/architectureRules.ts:12,148-168`                                                                    | `[SRC]` `rateLimit.ts` import `crypto` và `./redis.server`; `architectureRules.ts` AF-02 chỉ chặn specifier khớp `/\.server(?:\.[mc]?[jt]sx?)?$/i`; `plan:122,289-292` đặt `enforceAdminMutationRateLimit` trong `adminValidators.ts`. | `adminValidators.ts` vừa export hằng/schema dùng chung (`ADMIN_USER_RANKS`, `ADMIN_AUDIT_ACTIONS`, `USER_SORT_OPTIONS`) vừa import `consumeRateLimit` (`redis.server` + `crypto`) và `NextResponse` nhưng không có hậu tố `.server.ts`. Nếu client component import hằng từ đây, AF-02 không bắt được và client bundle sẽ vỡ, đồng thời vi phạm quy tắc cô lập thao tác admin/server trong `*.server.ts`. **Yêu cầu sửa**: giữ `src/lib/features/admin/adminValidators.ts` (+ `adminValidators.test.ts`) thuần 100% (chỉ Zod/constants/pure helpers), tách `enforceAdminMutationRateLimit` sang `src/lib/features/admin/adminRateLimit.server.ts` (+ `adminRateLimit.server.test.ts`) và khai báo đủ trong Mục 5.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2   | `DEFECT`         | `[MAJOR]` | `src/app/api/admin/stats/route.ts:65-116`; `supabase/migrations/20261218230000_user_byok_keys.sql:3-11`; `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-79` | `[SRC]` `plan:329-337,367-368,496`; `[CMD]` `git grep -n "CREATE INDEX" supabase/migrations/` xác nhận `messages`, `conversations`, `profiles` không có index riêng cho `created_at`.                                                  | (a) R3 chỉ chống giới hạn 1.000 dòng PostgREST cho `dailySeries`, bỏ sót `byokUsers` (`user_byok_keys.select("user_id")`) và `liveUsageToday` (`daily_live_usage.select(...)`) — vượt 1.000 dòng sẽ bị cắt cụt âm thầm. (b) Global `GET /api/admin/stats` chạy tới 30 query song song, nhưng `AdminDashboard` đặt default tab là `"stats"` (mount `StatisticsOverview` gọi `/api/admin/stats`) đồng thời tự gọi `/api/admin/stats` khi mount (`plan:368`) ➔ **60 DB query đồng thời** mỗi lần mở `/admin`. **Yêu cầu sửa**: phân trang có trần an toàn (`.range(offset, offset + 999)`, dừng khi `< 1000`, tối đa 10 trang) cho `user_byok_keys` và `daily_live_usage`; xóa double-fetch khi mount bằng callback `onPendingCountChange` từ `StatisticsOverview`, chỉ gọi query nhẹ `GET /api/admin/users?rank=not_whitelisted&limit=1` (1 query) khi mở trực tiếp `?tab=` khác `"stats"` hoặc sau `onUsersMutated`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 3   | `DEFECT`         | `[MAJOR]` | `src/app/admin/components/AdminDashboard.tsx:139-163`; `src/app/admin/components/AdminDashboard.test.tsx:57-58`                                                                     | `[SRC]` `plan:365,500` tạo 2 nhánh DOM song song (`hidden lg:flex` cho Desktop và `overflow-x-auto lg:hidden` cho Mobile); `[ADV]` JSDOM không áp dụng media-query CSS của Tailwind.                                                   | Đặt hai `role="tablist"` và 12 `role="tab"` cùng tồn tại trong DOM phá vỡ `screen.getByRole("tablist")` / `getByRole("tab")` trong Vitest và gây trùng lặp ngữ nghĩa A11y. **Yêu cầu sửa**: dùng duy nhất **1** container `role="tablist"` phản ứng theo breakpoint (`flex flex-row gap-1.5 overflow-x-auto lg:flex-col lg:overflow-visible`) chứa đúng 6 nút `role="tab"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 4   | `DEFECT`         | `[MAJOR]` | `src/app/api/admin/users/route.ts:156-223`; `src/app/api/admin/stats/route.ts:19-63`; `src/app/api/admin/audit-log/route.ts:11-31`                                                  | `[SRC]` `plan:108,253-287,307-321,341-343`; `[SRC]` `src/app/api/admin/stats/route.test.ts:244` (`legacy-uuid-1`); `[ADV]` Zod v4 mặc định strip unknown keys nếu thiếu `.strict()`.                                                   | (a) `createUserSchema`, `patchUsersSchema`, `deleteUsersSchema` thiếu `.strict()`, cho phép payload mơ hồ `{ userId, userIds, rank }` âm thầm bỏ qua `userIds` trái với mục 4 (`plan:108`). (b) `DELETE /api/admin/users` cần đọc `await req.text()` trước (nếu có nội dung thì `JSON.parse`, JSON hỏng trả 400 `Invalid JSON body`; chỉ fallback `?userId=` khi body rỗng). (c) Bulk `PATCH`/`DELETE` cần deduplicate `matchedProfiles` theo `profile.id` (tránh đếm trùng khi payload gửi cả UUID và email của cùng 1 user), kiểm tra self-protection cả trước và sau lookup, kiểm tra `deletedRows.length === 0` sau `.delete().in(...).select(...)` (chống TOCTOU xóa đồng thời ➔ 404) và chỉ `bumpAuthVersion`/ghi audit cho `deletedRows` thực sự bị xóa. (d) `sanitizePostgrestSearch` cần loại thêm dấu `"` (tránh lỗi cú pháp PostgREST `PGRST100` → 500 trong `.or()` của `audit-log`); `GET /api/admin/users?sort=rank` cần bổ sung `.order("created_at", { ascending: false })` để phân trang xác định; `GET /api/admin/audit-log` cần chữ ký `GET(req?: NextRequest)`. (e) `stats?userId=` chỉ chạy query `admin_audit_logs.eq("target_id", profileId)` khi `profileId && profileId !== canonicalEmail` (không bao giờ truyền `null`), nêu rõ fail-closed `DatabaseError` cho mọi lỗi DB khác `42P01`, và ghi nhận cập nhật `legacy-uuid-1` ở `stats/route.test.ts:244` sang UUID hợp lệ (Loại C). |
| 5   | `DEFECT`         | `[MAJOR]` | `src/app/admin/components/UserManager.tsx:64,127-130,229-265`                                                                                                                       | `[SRC]` `UserManager.tsx:127-130` (`isSelf` tìm trong mảng `users` hiện tại); `[ADV]` `plan:372-375` chuyển sang phân trang server `PAGE_SIZE = 25` nhưng chưa xử lý dọn `selectedIds` và lùi trang sau xóa.                           | Khi Admin chọn user ở trang 1 rồi chuyển trang/đổi bộ lọc/tìm kiếm, `selectedIds` cũ vẫn tồn tại ngoài màn hình — bấm Khóa/Gỡ hàng loạt sẽ tác động nhầm user không hiển thị và `isSelf` mất bản ghi `users.find()` cho legacy UUID; ngoài ra xóa hết dòng cuối của trang `N > 1` sẽ kẹt ở trang rỗng. **Yêu cầu sửa**: reset `selectedIds` về `new Set()` mỗi khi đổi `offset`/`searchQuery`/`rankFilter`/`statusFilter`/`sort` hoặc sau mutation; tự lùi `offset` về trang hợp lệ gần nhất khi `offset > 0 && offset >= nextTotal`; ghi rõ nút Duyệt nhanh Basic/Pro dùng thao tác trực tiếp hay qua `confirm()` (trong khi Khóa/Mở khóa/Gỡ luôn qua `confirm()`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 6   | `DEFECT`         | `[MINOR]` | `src/app/admin/components/RankConfigManager.tsx:191`                                                                                                                                | `[SRC]` `RankConfigManager.tsx:191` render `{modelModalRank} {t("models")}` thô (`not_whitelisted`).                                                                                                                                   | Nên hiển thị tên rank đã dịch (`userNotWhitelisted` / `userBasic` / `userPro` / `userAdmin`) trong tiêu đề `RankModelsModal` đồng nhất với `RankConfigCard`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 7   | `RISK_DISMISSED` | `N/A`     | `src/lib/features/auth/auth.ts:72-104,154-165,202-235`; `src/lib/features/auth/getUserId.ts:11-17`; `src/app/features/chat/components/hooks/useAuthGate.ts:24-38`                   | `[SRC]` `auth.ts`, `getUserId.ts`, `useAuthGate.ts`; `[CMD]` `git grep -n "references.*profiles" supabase/migrations/` (0 hits); `[CMD]` `git grep -n "token\.blocked\|__blocked__" src/` (4 files).                                   | Thiết kế tách `__removed__` khỏi `__blocked__` hợp lệ và fail-closed: `jwt()` trả `{ removed: true }` (xóa sạch `userId/email/name/picture`), `session()` phát `rank: "__removed__"` với `email: undefined` ➔ `getUserId()` ném `401 UnauthorizedError` ở mọi API route; `useAuthGate` reset `useByokStore`, gọi `signOut({ callbackUrl: "/auth/signin" })` và chặn race `signIn()`; đăng nhập lại qua Google tự tạo lại hồ sơ `not_whitelisted` (`is_blocked: false`) với `rankVersion = Date.now()` và không mất dữ liệu lịch sử.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Layer Fitness (AF-01..AF-04)**: **FAIL** — Finding #1 (`adminValidators.ts` kéo `rateLimit.ts` → `redis.server` + `next/server` mà không tách `.server.ts`) tạo khe hở AF-02. Các thành phần UI khác (`Sheet`, `Dialog`, SVG tokens, 0 `style={{}}`, `UserManager <= 800L`) đạt chuẩn sau khi sửa Finding #3.
- **S2 — Lifecycle & Auth Revocation**: **PASS** — Finding #7 đã kiểm chứng toàn bộ vòng đời `DELETE /api/admin/users` → `bumpAuthVersion` → `jwt()` `{ removed: true }` → `session()` `"__removed__"` (0 PII) → `useAuthGate` `signOut("/auth/signin")` → Google re-login `not_whitelisted`.
- **S3 — Database Schema & Query Scaling**: **FAIL** — Cột thực tế của `user_byok_keys`, `daily_live_usage`, `daily_message_counts`, `admin_audit_logs`, `profiles` đã khớp migrations, nhưng Finding #2 (1.000-row cap trên `byokUsers`/`liveUsageToday` + double-fetch 60 query lúc mount) và Finding #4 (`null` `profileId`, TOCTOU delete, thiếu secondary sort `rank`) cần khắc phục trước khi triển khai.
- **S4 — UI State & Accessibility**: **FAIL** — Finding #3 (trùng `role="tablist"`/`role="tab"`) và Finding #5 (`selectedIds` kẹt qua phân trang & trang rỗng sau xóa) sẽ gây lỗi test và thao tác nhầm.
- **S5 — Security & Injection Safety**: **FAIL** — Finding #4 (thiếu `.strict()` trên Zod union, thiếu lọc `"` gây `PGRST100` trong `.or()`, và phân biệt JSON hỏng vs body rỗng ở `DELETE`). Không phát hiện rò rỉ `encrypted_key`/`key_hint` hay lỗ hổng self-protection sau khi bổ sung dedup + pre-lookup guard.
- **S6 — Governance & File Size Caps**: **PASS** — Không chạm `.agents/**` hay `AGENTS.md`; tách `AddUserDialog`, `UserTableRow`, `UserDetailModal`, `TrendChartCard`, `RankModelsModal` giữ `UserManager.tsx <= 800L` (khớp `src/lib/config/theme-config.test.ts:612`) và các API route mỏng `<= 500L`.

[CHANGES_REQUESTED]

### Audit Run 2

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Mode**: Primary Architecture Review (`CRITIC_REQUIRED: yes` — chạm `src/lib/features/admin/adminRateLimit.server.ts`, `src/lib/features/auth/auth.ts`, `src/lib/features/auth/auth.test.ts`)
- **Pre-Flight Check**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-admin-dashboard-overhaul.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check (Audit Run 1 ➔ Revision 2)**:
  - Finding #1 (`[MAJOR]` — tách `adminRateLimit.server.ts` khỏi `adminValidators.ts`): **ĐÃ SỬA** (`plan:76,122-125,232-309,428`).
  - Finding #2 (`[MAJOR]` — chống 1.000-row cap trên `byokUsers`/`liveUsageToday` & bỏ double-fetch 60 queries lúc mount): **ĐÃ SỬA** (`plan:77-78,342,389,400,518`).
  - Finding #3 (`[MAJOR]` — 1 `role="tablist"` duy nhất ở `AdminDashboard.tsx`): **ĐÃ SỬA** (`plan:386,472,522`).
  - Finding #4 (`[MAJOR]` — Zod `.strict()`, `DELETE` `req.text()`, dedup + pre/post self-guard + TOCTOU, lọc `"` ở `sanitizePostgrestSearch`, secondary sort `rank`, `audit-log` `GET(req?)`, `stats?userId=` null `profileId` + fail-closed + `legacy-uuid-1` Loại C): **ĐÃ SỬA** (`plan:78,97,257-297,314,322-339,360-363,376,466-470`).
  - Finding #5 (`[MAJOR]` — reset `selectedIds` qua phân trang/filter, tự lùi `offset` trang cuối rỗng, làm rõ `confirm()` cho Duyệt nhanh Basic/Pro): **ĐÃ SỬA** (`plan:394,397-398,473,522`).
  - Finding #6 (`[MINOR]` — tiêu đề `RankModelsModal` hiển thị tên rank đã dịch): **ĐÃ SỬA** (`plan:407,472`).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                                                                                                                         | Bằng chứng                                                                                                                                                                                                    | Lý do                                                                                                                                                                                                                                                                                                               |
| --- | ---------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A`     | `tests/architecture/architectureRules.ts:12,148-168`; `src/lib/core/rateLimit.ts:5-6`; `src/app/api/AGENTS.md:8`                                                                    | `[SRC]` `architectureRules.ts` AF-02 chặn mọi specifier `*.server*` trong client; `plan:122-125,232-309` tách hoàn toàn `adminValidators.ts` (thuần 100%) và `adminRateLimit.server.ts` (+ co-located tests). | Khe hở ranh giới client/server đã đóng hoàn toàn: client components có thể tái sử dụng `ADMIN_AUDIT_ACTIONS` / `USER_SORT_OPTIONS` an toàn, còn `enforceAdminMutationRateLimit` được AF-02 bảo vệ tuyệt đối trên server.                                                                                            |
| 2   | `RISK_DISMISSED` | `N/A`     | `supabase/migrations/20261218230000_user_byok_keys.sql:3-11`; `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-79`; `src/app/api/admin/stats/route.ts:65-116` | `[SRC]` `daily_live_usage` có `PRIMARY KEY (user_id, date)` nên `.eq("date", todayDateStr).order("user_id")` xác định tuyệt đối; `user_byok_keys` chỉ `select("user_id")`; `plan:342,389,400`.                | `fetchBoundedPages` (`.range()`, tối đa 10 trang × 1.000 dòng, dừng sớm khi `< 1000`, fail-closed `DatabaseError`) xử lý giới hạn PostgREST 1.000 dòng mà không lộ secret; `onPendingCountChange` + query nhẹ `limit=1` loại bỏ double-fetch lúc mount.                                                             |
| 3   | `RISK_DISMISSED` | `N/A`     | `src/app/api/admin/users/route.ts:156-223`; `src/app/api/admin/audit-log/route.ts:11-31`; `src/app/admin/components/UserManager.tsx:64,127-130`                                     | `[SRC]` `plan:257-297,322-339,360-378,394-398`; kiểm chứng khớp toàn bộ hợp đồng lỗi `AppError`, PostgREST `.or()` và state phân trang.                                                                       | Zod `.strict()`, đọc `req.text()` ở `DELETE`, dedup `matchedProfiles`, pre/post self-guard, kiểm tra `deletedRows.length === 0` (TOCTOU), lọc `"` trong `sanitizePostgrestSearch`, guard `profileId !== null && profileId !== canonicalEmail`, và reset `selectedIds` + lùi `offset` đều nhất quán và khép kín.     |
| 4   | `DEFECT`         | `[MINOR]` | `src/app/admin/components/AdminDashboard.tsx:41-44`                                                                                                                                 | `[SRC]` `AdminDashboard.tsx:42` khởi tạo `useState<AdminTab>("users")`; `plan:388-389` đổi default tab sang `"stats"` và đọc `?tab=` trong `useEffect`.                                                       | Khi triển khai cần tránh race 1 nhịp render đầu giữa `useState("stats")` và `useEffect` đọc `?tab=users` (nếu mở thẳng `/admin?tab=users` mà `StatisticsOverview` kịp mount 1 frame sẽ phát request `/api/admin/stats` thừa); nên đọc `tab` an toàn hoặc chặn fetch trước khi tab đã resolve. Không chặn phê duyệt. |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Layer Fitness (AF-01..AF-04)**: **PASS** — `adminValidators.ts` thuần 100%, `adminRateLimit.server.ts` cô lập server-only theo AF-02, duy nhất 1 `role="tablist"` trong `AdminDashboard.tsx`, `UserManager.tsx` giữ dưới trần 800L, 0 `style={{}}`, 0 arbitrary px widths, 0 legacy/dead tokens.
- **S2 — Lifecycle & Auth Revocation**: **PASS** — Tách `__removed__` khỏi `__blocked__` fail-closed 401 ở mọi API qua `getUserId()`, 0 PII trong session, không race `signOut`/`signIn`, re-login Google tự tạo lại `not_whitelisted` và bảo toàn lịch sử.
- **S3 — Database Schema & Query Scaling**: **PASS** — 100% khớp cột thực tế trong migrations, `fetchBoundedPages` chống cắt 1.000 dòng PostgREST, loại bỏ double-fetch lúc mount, secondary sort `created_at DESC` cho `sort=rank`, không bao giờ truyền `null` vào `.eq("target_id", ...)`.
- **S4 — UI State & Accessibility**: **PASS** — 1 `role="tablist"` + 6 `role="tab"` duy nhất, reset `selectedIds` khi đổi trang/filter/sort/mutation, tự lùi `offset` khi xóa hết trang cuối, `confirm()` đầy đủ cho thao tác nguy hiểm & đổi rank, tiêu đề `RankModelsModal` đã dịch.
- **S5 — Security & Injection Safety**: **PASS** — Zod `.strict()`, phân biệt body rỗng vs JSON hỏng ở `DELETE`, pre/post self-protection + dedup + kiểm tra TOCTOU `deletedRows.length === 0`, lọc `"` chống `PGRST100`, 0 rò rỉ `encrypted_key`/`key_hint`.
- **S6 — Governance & File Size Caps**: **PASS** — Mọi file `[NEW]`/`[MODIFY]` đều khai báo đầy đủ trong Mục 5 (khớp Plan Scope Guard), không sửa `.agents/**` hay `supabase/migrations/**`, có đủ co-located tests cho mọi module trong `src/lib/features/**`.

[AWAITING_CRITIC]

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Mode**: Independent Critic Pass (fresh zero-history verification; `CRITIC_REQUIRED: yes` — chạm `src/lib/features/admin/adminRateLimit.server.ts`, `src/lib/features/auth/auth.ts`, `src/lib/features/auth/auth.test.ts`)
- **Pre-Flight Check**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-admin-dashboard-overhaul.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check (Independent Re-Verification of Run 1 & Run 2)**:
  - Run 1 Finding #1 (AF-02 tách `adminRateLimit.server.ts` khỏi `adminValidators.ts`): **ĐÃ SỬA**.
  - Run 1 Finding #2 (1,000-row cap trên `byokUsers`/`liveUsageToday` & bỏ double-fetch lúc mount): **ĐÃ SỬA**.
  - Run 1 Finding #3 (1 `role="tablist"` duy nhất ở `AdminDashboard.tsx`): **ĐÃ SỬA**.
  - Run 1 Finding #4 (Zod `.strict()`, `DELETE` `req.text()`, dedup + pre/post self-guard + TOCTOU `deletedRows.length === 0`, lọc `"` trong `sanitizePostgrestSearch`, secondary sort `rank`, `audit-log` `GET(req?)`, `stats?userId=` null `profileId` + fail-closed + `legacy-uuid-1` Loại C): **ĐÃ SỬA**.
  - Run 1 Finding #5 (reset `selectedIds` + tự lùi `offset` trang cuối rỗng + `confirm()` cho Duyệt nhanh): **ĐÃ SỬA**.
  - Run 1 Finding #6 (tiêu đề `RankModelsModal` hiển thị tên rank đã dịch): **ĐÃ SỬA**.

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                                                                                                                                                                         | Bằng chứng                                                                                                         | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ---------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A`     | `src/lib/features/auth/auth.ts:72-104,154-165,202-235`; `src/lib/features/auth/getUserId.ts:11-17`; `src/app/features/chat/components/hooks/useAuthGate.ts:24-38`                                                                   | `[SRC]` Kiểm tra trực tiếp mã nguồn + `[CMD]` `git grep -in "references.*profiles" supabase/migrations/` (0 hits). | Luồng tách `__removed__` vs `__blocked__` fail-closed hoàn toàn: `session()` xóa sạch `id/email/name/image` nên `getUserId()` ném `401 UnauthorizedError` ở mọi API; `useAuthGate` reset `useByokStore`, gọi `signOut({ callbackUrl: "/auth/signin" })` và chặn race `signIn()`; bảng `profiles` có 0 FK trỏ vào nên xóa dòng bảo toàn lịch sử và Google re-login tự tạo lại `not_whitelisted` (`is_blocked: false`). |
| 2   | `RISK_DISMISSED` | `N/A`     | `src/app/api/admin/users/route.ts:156-223`; `src/app/api/admin/stats/route.ts:19-116`; `src/app/api/admin/audit-log/route.ts:11-31`; `src/app/api/admin/gems/route.ts:270-296`; `src/app/api/admin/personas/route.ts:52-65,175-204` | `[SRC]` Đối chiếu trực tiếp 6 route handlers + schema migrations.                                                  | Zod v4 `.strict()`, `DELETE` `req.text()`, pre/post self-guard + dedup + TOCTOU `deletedRows.length === 0`, lọc `,()\\*"`, head-only `dailySeries` + `.range()` có trần cho `byokUsers`/`liveUsageToday`, không `select` `encrypted_key`/`key_hint`, `.select("id").maybeSingle()` ➔ `404 NotFoundError` và chuẩn hóa `DatabaseError`.                                                                                |
| 3   | `RISK_DISMISSED` | `N/A`     | `tests/architecture/architectureRules.ts:12,148-168`; `src/lib/core/rateLimit.ts:166-225`; `src/lib/utils/apiResponse.ts:98-122`                                                                                                    | `[SRC]` `SERVER_MODULE_SPECIFIER_RE` AF-02 + `consumeRateLimit` + `rateLimitError`.                                | `adminValidators.ts` thuần 100%, `adminRateLimit.server.ts` mang hậu tố `.server.ts` được AF-02 bảo vệ tuyệt đối, trả 429 kèm `Retry-After` và fallback in-memory khi Redis chưa cấu hình; cả hai đều có co-located `*.test.ts`.                                                                                                                                                                                      |
| 4   | `RISK_DISMISSED` | `N/A`     | `src/components/ui/sheet.tsx:8-73`; `src/lib/config/theme-config.test.ts:450-493,604-613`; `scripts/vikini-design-lint.mjs:12-28`                                                                                                   | `[SRC]` `Sheet`/`SheetContent` sẵn có; `MAX_USER_MANAGER_LINES = 800`; 5 rule `vikini-design/*`.                   | Duy nhất 1 `role="tablist"` (6 `role="tab"`), 0 `style={{}}` / arbitrary px / hardcoded English fallbacks, tách module giữ `UserManager.tsx <= 800L`, SVG thuần token semantic, song ngữ VI/EN 1:1 theo Glossary.                                                                                                                                                                                                     |
| 5   | `DEFECT`         | `[MINOR]` | `supabase/migrations/20261218230000_user_byok_keys.sql:3-11`                                                                                                                                                                        | `[SRC]` `user_byok_keys` có `PRIMARY KEY (user_id, provider)`.                                                     | Khi triển khai thêm `.order("provider", { ascending: true })` làm tie-breaker sau `.order("user_id", { ascending: true })` trên phân trang `.range()` của `user_byok_keys`. Không chặn phê duyệt.                                                                                                                                                                                                                     |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Layer Fitness (AF-01..AF-04)**: **PASS**
- **S2 — Lifecycle & Auth Revocation**: **PASS**
- **S3 — Database Schema & Query Scaling**: **PASS**
- **S4 — UI State & Accessibility**: **PASS**
- **S5 — Security & Injection Safety**: **PASS**
- **S6 — Governance & File Size Caps**: **PASS**

[PLAN_APPROVED]
