# Implementation Plan: Vikini P1 — Selective Mutation Testing (StrykerJS), Branded Types (`z.brand()`) & Atomic PostgreSQL Daily Message Quota RPC

- **Ngày tạo**: 2026-12-28
- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (DB migration SQL `supabase/migrations/*.sql`, `SECURITY DEFINER` RPCs, `src/app/api/chat-stream/route.ts`, và `*.server.ts` security/quota modules)
- **Author**: Subagent @planner (`[PLANNER_MODEL: Gemini 4 Neon (High)]`)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Triển khai trọn gói **Vikini P1 (Phương án 1 — Full P1 Package)** gồm 3 hạng mục bổ trợ nhau để nâng cấp chất lượng kiểm thử đột biến, an toàn kiểu biên dịch cho dữ liệu nhạy cảm, và tính nguyên tử của hạn mức tin nhắn hàng ngày trên PostgreSQL:

1. **P1.1 — Selective On-Demand Mutation Testing (`StrykerJS`) cho `src/lib/**`\*\*:
   - Cài đặt `@stryker-mutator/core@^10.3.0` và `@stryker-mutator/vitest-runner@^10.3.0` làm `devDependencies` (tương thích Vitest `^4.1.12` và Node `>= 22`).
   - Tạo `stryker.config.mjs` với `tempDirName: "stryker-tmp"` và `concurrency: 2` (tránh lỗi dot-directory `0 tests found` và `EBUSY` trên Windows NTFS), nhắm mặc định vào 6 module TS lõi bảo mật/quota trong `src/lib/**` (`brandedTypes.ts`, `batchGenQuota.ts`, `limits.ts`, `encryption.ts`, `ssrfGuard.server.ts`, `xssProtection.ts`) và hỗ trợ chạy chọn lọc qua `-m` cho mọi module khác trong `src/lib/**`.
   - Thêm script on-demand `"test:mutate": "stryker run"` vào `package.json` (**tuyệt đối không** đưa vào `npm run verify`).
   - Khóa chống ô nhiễm thư mục báo cáo/sandbox (`reports`, `stryker-tmp`, `.stryker-tmp`) đồng bộ trên `.gitignore`, `tsconfig.json`, `eslint.config.mjs`, và `vitest.config.ts` (dùng glob gốc tương đối `"stryker-tmp/**"`, `".stryker-tmp/**"`, `"reports/**"` trong `vitest.config.ts`).
   - Chạy kiểm chứng sống (live smoke mutation run) trên Windows với Vitest 4.1.12 cho `src/lib/utils/xssProtection.ts` và `src/lib/core/batchGenQuota.ts`, đạt điểm mutation score `>= 80%` trên cả hai tệp (bổ sung unit test cho các nhánh còn hở như `incrementBatchGenUsage` và `window === undefined`).

2. **P1.2 — Branded Types (`z.brand()` / Nominal Types) cho Dữ Liệu Lõi Nhạy Cảm**:
   - Tạo module thuần lá `src/lib/core/brandedTypes.ts` + `src/lib/core/brandedTypes.test.ts` (gồm unit tests, `fast-check@^5.0.1` property-based tests với `await fc.assert(fc.property(...))`, negative probes khẳng định type guard từ chối dữ liệu chưa canonical, và `@ts-expect-error` compile-time nominal probes) sử dụng `zod@^4.6.7`.
   - Định nghĩa 4 kiểu nominal + bộ parser/guard chuẩn: `CanonicalUserId`, `EncryptedText`, `ValidatedSafeUrl`, `PositiveInt`.
   - Tích hợp sạch vào các producer lõi (`encryption.ts` gồm `decryptEncryptedText` phòng thủ runtime + chặn client-side, `ssrfGuard.server.ts`, `batchGenQuota.ts` canonicalize đồng nhất trên cả `tryClaimBatchGenSlot` lẫn `incrementBatchGenUsage`, `limits.ts`, `getUserId.ts`) mà **không làm gãy > 30 caller chuỗi thô hiện có**, đồng thời giữ `src/lib/utils/xssProtection.ts` không phụ thuộc `zod` để không làm phình client bundle.

3. **P1.3 — Atomic PostgreSQL Daily Message Quota RPC + Supabase Migration (Tier 2)**:
   - Tạo migration nguyên tử và lũy đẳng `supabase/migrations/20261228150000_atomic_daily_message_quota.sql`:
     - Chữa lành không phá hủy các dòng `NULL` hoặc âm bất thường (`UPDATE public.daily_message_counts SET count = 0 WHERE count IS NULL OR count < 0`) trước khi thêm ràng buộc `CHECK (count IS NOT NULL AND count >= 0)` (`daily_message_counts_count_non_negative_check`, kiểm tra tồn tại khóa phạm vi `conrelid = 'public.daily_message_counts'::regclass`).
     - Tạo 2 hàm `SECURITY DEFINER` (`SET search_path = public, pg_temp`, chỉ cấp `EXECUTE` cho `service_role`):
       1. `public.try_consume_daily_message_quota(p_user_id TEXT, p_date DATE, p_limit INTEGER)` trả `TABLE(allowed BOOLEAN, new_count INTEGER, remaining INTEGER)` bằng `INSERT ... ON CONFLICT (user_id, date) DO UPDATE ... WHERE COALESCE(count, 0) < p_limit RETURNING count`.
       2. `public.release_daily_message_quota(p_user_id TEXT, p_date DATE)` trả `INTEGER` giảm nguyên tử có sàn `0` (`GREATEST(0, COALESCE(count, 0) - 1)` với `WHERE COALESCE(count, 0) > 0`) để hoàn trả lượt khi luồng thất bại trước khi phát dữ liệu.
   - Bổ sung `tryConsumeDailyMessageQuota` (chặn `> MAX_INT4`, single-flight `releasePromise` cache trên `quota.release()`) và `releaseDailyMessageQuota` (validate `CanonicalUserId` + lịch `YYYY-MM-DD`, fail-closed `ServiceUnavailableError` trên lỗi DB/payload) vào `src/lib/core/limits.ts` (giữ nguyên export `checkDailyMessageLimit` và `incrementDailyMessageCount` cho tương thích ngược).
   - Nâng cấp `src/app/api/chat-stream/route.ts` và `src/lib/features/novelcrafter/streamQuotaGuard.server.ts` (single-flight `releasePromise` cache trên `releaseReservation()`) sang mô hình **Atomic PostgreSQL Reserve-Then-Refund** nhằm loại bỏ hoàn toàn lỗ hổng TOCTOU đồng thời (cả trong cùng endpoint lẫn chéo giữa `/api/chat-stream` và `/api/novelcrafter/*`).
   - Tự động áp dụng migration lên remote Supabase (`--linked`), xác minh hệ thống `pg_proc`/`pg_constraint`/`has_function_privilege`, cập nhật `src/types/database.types.ts` và toàn bộ tài liệu sống (`database-schema.md`, `security.md`, `contracts.md`, `CHANGELOG.md` kèm xoay vòng 5 mục `2026-12-23` sang `CHANGELOG-legacy.md` để giữ `< 35,000` bytes).

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** cài `@stryker-mutator/typescript-checker` vì `tsconfig.json:24-34` bao gồm `.next/types/**/*.ts` và toàn bộ ứng dụng Next.js 16, gây chậm khởi động và lỗi phân giải đường dẫn sandbox trên Windows; `@stryker-mutator/vitest-runner` đã biên dịch TS qua Vite/esbuild và bắt lỗi đột biến nhanh, tin cậy cho `src/lib/**`.
- **KHÔNG** đưa `.agents/scripts/**` (như `.agents/scripts/code-freeze-guard.js`) vào phạm vi đột biến StrykerJS trong P1.1: `vitest.config.ts:6-12` không khai báo `test.include` và Vitest 4 (`tinyglobby`) bỏ qua thư mục bắt đầu bằng dấu chấm (`.agents/`) theo mặc định, khiến `vitest.related: true` không phát hiện test trong `.agents/scripts/` (`0 tests found` / `NoCoverage`). Phạm vi P1.1 cố định rõ ràng vào `src/lib/**` (muốn đột biến `.agents/scripts/**` sau này sẽ tách cấu hình Vitest riêng).
- **KHÔNG** thêm `npm run test:mutate` vào `npm run verify` (`package.json:24`), **KHÔNG** mở rộng `.agents/scripts/command-policy.js`, và **KHÔNG** chỉnh sửa `.agents/agents/qa/agent.md` (vì `@qa` bị giới hạn bởi allowlist chỉ-đọc, không tự chạy Stryker).
- **KHÔNG** thay đổi `ApprovedUser.userId` / `AdminUser.userId` (`src/lib/features/auth/requireApprovedUser.ts:8-17`) hay chữ ký `decryptText(text: string | null | undefined)` (`src/lib/core/encryption.ts:79`) thành tham số branded bắt buộc để tránh sửa 15+ route tests và 15+ DB readers đang truyền `string` thô.
- **KHÔNG** nhập `zod` vào `src/lib/utils/xssProtection.ts` vì 8 client components (`src/app/features/chat/components/SourceLinks.tsx:6`, `src/app/features/chat/components/ImageGenPreview.tsx:6`, `src/app/features/gallery/components/GalleryDetailDialog.tsx:24`, v.v.) nhập `xssProtection.ts`; chiều phụ thuộc đúng là `brandedTypes.ts` → `xssProtection.ts` (0 KB tăng cho client bundle).
- **KHÔNG** sửa `src/app/api/chat-stream/chatStreamCore.ts`, 3 route handler Novelcrafter (`src/app/api/novelcrafter/stream/route.ts`, `src/app/api/novelcrafter/codex-extract/route.ts`, `src/app/api/novelcrafter/workshop-chat/route.ts` — chữ ký `reserveNovelcrafterStreamQuota` giữ nguyên 100%), hay `src/app/api/novelcrafter/quick-check/route.ts` (chính sách miễn daily quota theo `src/app/api/novelcrafter/quick-check/route.ts:3`).
- **KHÔNG** xóa RPC cũ `increment_daily_message_count` hay hàm `checkDailyMessageLimit`/`incrementDailyMessageCount` trong `limits.ts` (giữ tương thích ngược cho kiểm thử/bảo trì).
- **KHÔNG** thay đổi giao diện người dùng (UI `.tsx`), CSS hay chuỗi dịch song ngữ (`vi.ts` / `en.ts`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Governance & Kiến Trúc Đã Đọc (`read_file`)

- `.agents/rules/00-core.md` — Quy chuẩn TS strict (cấm `any`), cấm `console.log`, cấm lệnh git đột biến, yêu cầu co-located tests.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 (`@planner` ↔ `@reviewer` + Independent Critic Pass), triage test `Loại A/B/C`, ngân sách tài liệu.
- `.agents/rules/02-bilingual-writing.md` — Chuẩn viết STE-lite song ngữ cho tài liệu kế hoạch và `docs/CHANGELOG.md`.
- `supabase/AGENTS.md` — Chuẩn viết SQL idempotent, `SECURITY DEFINER` + `SET search_path`, và quy trình Auto-Apply `--linked` (kèm fallback `DbPushMissingLocalError`).
- `src/app/api/AGENTS.md` — Quy chuẩn thin route, `AppError`, rate limiting, `maxDuration` tiers.
- `src/lib/AGENTS.md` — Ranh giới tự động `AF-01..AF-07` (`tests/architecture/fitness.test.ts`), bắt buộc `/blast-radius` và co-located `*.test.ts`.
- `docs/database-schema.md:368-630`, `docs/security.md:1-100`, `docs/contracts.md:1-120,655-736`, `docs/CHANGELOG.md:1-118`, `docs/archive/CHANGELOG-legacy.md:1-40`.
- `supabase/migrations/20261012000000_rls_security_audit_cycle_2.sql:1-43` và `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:1-140` (`supabase/migrations/20260109083435_remote_schema.sql` là tệp trống 0 byte trong repo — bảng `daily_message_counts` và RPC `increment_daily_message_count` tồn tại sẵn trên remote Supabase từ trước).

#### Skills Loaded & Applied

- **`.agents/skills/database-migration/SKILL.md`**: Áp dụng đầy đủ 6 bước thiết kế schema, idempotency, RLS `service_role`-only, cập nhật 4 tài liệu bắt buộc (`database-schema.md`, `security.md`, `contracts.md`, `CHANGELOG.md`), Auto-Apply `--linked` (và fallback `db query --linked -f` + `migration repair --status applied`), và truy vấn hậu kiểm `pg_proc`/`pg_constraint`/`has_function_privilege`.
- **`.agents/skills/api-patterns/SKILL.md`**: Áp dụng chuẩn phản hồi `error()`/`errorFromAppError()`/`rateLimitError()` và thứ tự xác thực → phân quyền → rate limit → quota trong `src/app/api/chat-stream/route.ts`.
- **`.agents/skills/streaming-patterns/SKILL.md`**: Kiểm chứng luồng mở `ReadableStream` trong `src/app/api/chat-stream/chatStreamCore.ts:628-638` và bảo đảm không ảnh hưởng wire format SSE hay `req.signal` abort.
- **`.agents/skills/vikini-investigate/SKILL.md` (Mode 4: `/blast-radius`)**: Thực thi truy vết đầy đủ static imports, dynamic imports, mocked tests và co-located tests cho `limits.ts`, `encryption.ts`, `ssrfGuard.server.ts`, `batchGenQuota.ts`, `xssProtection.ts`, `getUserId.ts`, và `streamQuotaGuard.server.ts`.

---

### 3. Assumptions & Cross-Task Dependencies

#### Bằng Chứng Khảo Sát Mã Nguồn, Hạ Tầng & Nghiên Cứu 2026 (`[SRC]` / `[CMD]` / `[URL]`)

1. **StrykerJS v10 + Vitest 4.1.12 + Tooling Isolation trên Windows**:
   - `[CMD]` `npm.cmd view @stryker-mutator/core version` → `10.3.0`; `npm.cmd view @stryker-mutator/core engines` → `{ node: ">=22.0.0" }` (Node cục bộ `v26.15.1`, `package.json:116` khai báo `engines.node: "24.x"`).
   - `[CMD]` `npm.cmd view @stryker-mutator/vitest-runner version` → `10.3.0`; `peerDependencies` → `{ vitest: ">=2.0.0", "@stryker-mutator/core": "10.3.0" }`, tương thích hoàn toàn với `vitest: "^4.1.12"` (`package.json:113`).
   - `[URL]` `https://stryker-mutator.io/docs/stryker-js/vitest-runner/`: `vitest: { configFile: "vitest.config.ts", related: true }` chỉ chạy các bài test liên quan đến tệp bị đột biến, kết hợp `coverageAnalysis: "perTest"`.
   - `[SRC]` `tsconfig.json:24-35`, `eslint.config.mjs:154-168`, `vitest.config.ts:6-12`, `.gitignore:1-70`: Hiện tại `tsconfig.json` quét `**/*.js`, `eslint.config.mjs` không ignore `reports/**`/`stryker-tmp/**`/`.stryker-tmp/**`, và `vitest.config.ts` không loại trừ chúng. Ngoài ra trên Windows, thư mục ẩn `.stryker-tmp` có thể bị glob của Vitest 4 (`tinyglobby`) bỏ qua gây `0 tests found`, còn việc bỏ giới hạn `concurrency` dễ gặp tranh chấp khóa tệp NTFS (`EBUSY`). Do đó cấu hình `tempDirName: "stryker-tmp"` + `concurrency: 2` ngay từ đầu và loại trừ đồng bộ `reports`, `stryker-tmp`, `.stryker-tmp` (dạng root-relative `"stryker-tmp/**"`, `".stryker-tmp/**"`, `"reports/**"` trong `vitest.config.ts`, không dùng `"**/stryker-tmp/**"`) ở cả 4 tệp.
   - `[SRC]` `vitest.config.ts:6-12` & `[URL]` tài liệu Vitest 4 (`tinyglobby`): Không khai báo `test.include` cho thư mục chấm `.agents/`, nên `.agents/scripts/**` nằm ngoài phạm vi chạy đột biến `vitest.related: true` của P1.1 (P1.1 tập trung 100% vào `src/lib/**`).
   - `[SRC]` `src/lib/core/batchGenQuota.ts:268-286` và `src/lib/utils/xssProtection.ts:74`: `incrementBatchGenUsage` chưa có test nào trong `batchGenQuota.test.ts` và nhánh `typeof window === "undefined"` trong `openSafeExternalUrl` chưa được kích hoạt trong `xssProtection.test.ts` — bổ sung 2 nhóm test nhỏ này đảm bảo live smoke mutation score vượt xa ngưỡng `80%`.

2. **Zod v4 `.brand<>()` & Kiến Trúc Branded Types Không Gãy Caller**:
   - `[CMD]` Kiểm chứng sống trên `node_modules/zod` v`4.6.7`: `z.string().trim().toLowerCase().min(1).brand("CanonicalUserId").parse("  Alice@Example.COM  ")` trả `"alice@example.com"`, còn `safeParse("   ").success === false`.
   - `[URL]` `https://zod.dev/api`: Zod v4 `.brand<"Tag">()` tạo kiểu giao `T & z.$brand<"Tag">` hoàn toàn ở compile-time (0 overhead runtime), gán được ngược về `T` (ví dụ `CanonicalUserId` gán vào `string`, `EncryptedText` gán vào `string`, `PositiveInt` gán vào `number`) nhưng **cấm** truyền raw `string`/`number` vào nơi yêu cầu kiểu branded.
   - `[SRC]` `src/lib/core/encryption.ts:32-35,90-140`: Định dạng ciphertext chính thức của Vikini gồm AES-256-GCM (`24` hex IV `:` `32` hex authTag `:` chẵn hex ciphertext) và AES-256-CBC legacy (`32` hex IV `:` `>= 2` chẵn hex ciphertext). `EncryptedTextSchema` khớp 1:1 hai định dạng này và từ chối chuỗi thường, chuỗi rỗng, hex lẻ, authTag ngắn.
   - `[SRC]` `src/lib/utils/errors.ts:1-308` & `src/lib/utils/xssProtection.ts:1-80`: Cả hai đều là module lá 0 import. `src/lib/core/brandedTypes.ts` nhập `zod`, `@/lib/utils/errors`, `@/lib/utils/xssProtection` → tuân thủ 100% `AF-01..AF-06` (`tests/architecture/fitness.test.ts:32-348`), **0** chu trình giá trị/type (`AF-05`), **0** cạnh cross-feature mới (`AF-06` giữ nguyên `ALLOWED_CROSS_FEATURE_EDGES.size === 25`), và **0 KB** `zod` rò sang 8 client components dùng `xssProtection.ts`.
   - `[SRC]` `src/lib/features/auth/requireApprovedUser.test.ts:27,75`: Đây là **tệp test duy nhất** trên toàn repo gọi `vi.mocked(getUserId).mockResolvedValue("a@b.com")` — khi `getUserId()` đổi kiểu trả về thành `Promise<CanonicalUserId>`, cần đồng bộ 2 dòng mock này (Loại B) sang `parseCanonicalUserId(...)`.

3. **Lỗ Hổng TOCTOU Hiện Tại & Ngữ Nghĩa Đồng Thời PostgreSQL (`READ COMMITTED`)**:
   - `[SRC]` `src/app/api/chat-stream/route.ts:68-107`: Đọc `checkDailyMessageLimit(userId)` ở dòng 68 rồi mới gọi `incrementDailyMessageCount(userId)` ở dòng 102 sau khi `handleChatStreamCore` trả `200 OK` → cửa sổ TOCTOU kéo dài hàng giây cho phép $N$ yêu cầu song song tại `count = limit - 1` cùng vượt qua kiểm tra và đẩy `count` vượt xa `limit`.
   - `[SRC]` `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:45-193`: Kết hợp bộ đếm Redis `nc-stream-inflight` với `checkDailyMessageLimit` + `incrementDailyMessageCount` không nguyên tử → vẫn tồn tại race chéo bề mặt giữa `/api/chat-stream` (không đọc key Redis `nc-stream-inflight`) và `/api/novelcrafter/{stream,codex-extract,workshop-chat}`, cộng thêm rủi ro fail 503 khi Redis gián đoạn dù PostgreSQL đang khỏe.
   - `[URL]` `https://www.postgresql.org/docs/current/sql-insert.html` & `https://www.postgresql.org/docs/current/transaction-iso.html`: Trong mức cô lập `READ COMMITTED` mặc định của PostgreSQL:
     - `INSERT ... VALUES (v_user_id, p_date, 1) ON CONFLICT (user_id, date) DO UPDATE SET count = COALESCE(daily_message_counts.count, 0) + 1 WHERE COALESCE(daily_message_counts.count, 0) < p_limit RETURNING count`:
       - **Trường hợp hàng chưa tồn tại (`p_limit >= 1`, 2 giao dịch T1/T2 chạy song song)**: PostgreSQL thực thi speculative insertion trên khóa chính `(user_id, date)`. T1 thắng và chèn `count = 1`; T2 gặp conflict, hủy chèn suy đoán, chờ T1 commit rồi chuyển sang nhánh `DO UPDATE` và đánh giá lại mệnh đề `WHERE count < p_limit` trên tuple mới nhất (`1 < 1` sai nếu `p_limit = 1` → không cập nhật, `FOUND = FALSE`).
       - **Trường hợp hàng đã tồn tại (`count = limit - 1`, 2 giao dịch T1/T2)**: T1 khóa hàng, cập nhật `count = limit` và commit; T2 chờ khóa hàng, đánh giá lại `WHERE count < p_limit` (`limit < limit` sai → không cập nhật, `FOUND = FALSE`).
       - **Trường hợp `p_limit <= 0` hoặc `NULL`**: BẮT BUỘC kiểm tra và rẽ nhánh `RETURN QUERY SELECT FALSE, COALESCE(v_current, 0), 0` **TRƯỚC** câu `INSERT`, vì nếu chạy `INSERT ... VALUES (..., 1)` trên hàng rỗng sẽ chèn sai `count = 1` dù `p_limit = 0`.
   - `[SRC]` `src/app/api/admin/rank-configs/route.ts:92,114-123`: `daily_message_limit` luôn là số nguyên trong `[0, 2147483647]` (`MAX_INT4`) — `tryConsumeDailyMessageQuota` cưỡng chế chặn fail-closed ngoài khoảng `[0, MAX_INT4]` để không bao giờ đẩy số vượt INT4 xuống PostgreSQL gây lỗi `22003`, đồng thời điều kiện `COALESCE(count, 0) < p_limit` đảm bảo `count + 1 <= p_limit <= 2147483647`.
   - `[SRC]` `src/types/database.types.ts:158-173,860-895`: `daily_message_counts` có khóa chính tổng hợp `(user_id, date)` và cột `count: number`; `Functions` hiện chưa có `try_consume_daily_message_quota` và `release_daily_message_quota`.
   - `[SRC]` `docs/CHANGELOG.md` hiện dài `32,493` bytes (`19` tiêu đề `## `) và `docs/archive/CHANGELOG-legacy.md` có `240` tiêu đề `## ` (tổng `259`, ngưỡng cứng `< 35,000` bytes tại `scripts/verify-docs.mjs:556-560`). Kế hoạch bao gồm xoay vòng 5 mục `2026-12-23` cuối `docs/CHANGELOG.md` (`docs/CHANGELOG.md:92-118`) lên đầu `docs/archive/CHANGELOG-legacy.md` và thêm 1 mục `2026-12-28` mới (`15 + 245 = 260` tiêu đề, kích thước còn `~25,400` bytes).

#### Blast-Radius Analysis (`/blast-radius`)

| Caller                                                                                                                                   | `file:line`                                                                                                                                                                                                | Tầng (1/2/3) | Cách tham chiếu           | Usage Pattern                                                                                                                        | Compatible? (`Yes` / `No` + Reason)                                                                        |
| :--------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------- | :------------------------ | :----------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| `src/lib/features/auth/requireApprovedUser.ts`                                                                                           | `src/lib/features/auth/requireApprovedUser.ts:4,31,50`                                                                                                                                                     | `1`          | `static import`           | Gọi `await getUserId()`, trả `{ userId: string, rank }`.                                                                             | `Yes` — `CanonicalUserId` gán trực tiếp vào `string`.                                                      |
| `src/lib/features/auth/requireApprovedUser.test.ts`                                                                                      | `src/lib/features/auth/requireApprovedUser.test.ts:3,14,27,75`                                                                                                                                             | `1`          | `mock`                    | `vi.mocked(getUserId).mockResolvedValue("a@b.com")` & `"admin@b.com"`.                                                               | `No (Loại B)` — cần đổi mock sang `parseCanonicalUserId(...)`.                                             |
| `src/lib/features/byok/byokVault.server.ts` & `.test.ts`                                                                                 | `src/lib/features/byok/byokVault.server.ts:4,91,125`; `src/lib/features/byok/byokVault.server.test.ts:67,164`                                                                                              | `1`          | `static import` + `spyOn` | Gọi `encryptText(trimmed)` / `decryptText(storedCipher)`; test `spyOn` ném `Error`.                                                  | `Yes` — `EncryptedText \| ""` gán vào `string`; callback ném lỗi trả `never`.                              |
| `src/lib/features/chat/messages.ts` & `.test.ts`                                                                                         | `src/lib/features/chat/messages.ts:3,93,114,137`; `src/lib/features/chat/messages.test.ts:40-41`                                                                                                           | `1`          | `static import` + `mock`  | Gọi `encryptText`/`decryptText`; mock dùng wrapper function.                                                                         | `Yes` — chữ ký đầu vào không đổi, đầu ra tương thích `string`.                                             |
| `src/lib/features/novelcrafter/{codexEncryption,promptStudioPersistence,trashPersistence,storyPersistence,legacyStoryStorage}.server.ts` | `src/lib/features/novelcrafter/codexEncryption.server.ts:4,38,61`; `src/lib/features/novelcrafter/promptStudioPersistence.server.ts:9,62`; `src/lib/features/novelcrafter/trashPersistence.server.ts:5,42` | `1`          | `static import` + `mock`  | Gọi `encryptText`/`decryptText` trên JSON string.                                                                                    | `Yes` — tương thích hoàn toàn.                                                                             |
| `src/lib/features/chat/googleDocsResolver.server.ts` & `.test.ts`                                                                        | `src/lib/features/chat/googleDocsResolver.server.ts:10,244`; `src/lib/features/chat/googleDocsResolver.server.test.ts:18`                                                                                  | `1`          | `static import` + `mock`  | Chỉ gọi `validateSafeUrl(currentUrl)` (trả `Promise<URL>`).                                                                          | `Yes` — `validateSafeUrl` giữ nguyên chữ ký; `ResolvedSafeUrl` chỉ thêm trường `safeUrl`.                  |
| `src/app/api/generate-image/route.ts` & `src/app/api/batch-gen-quota/route.ts`                                                           | `src/app/api/generate-image/route.ts:15,197`; `src/app/api/batch-gen-quota/route.ts:14,49`                                                                                                                 | `1`          | `static import`           | Truyền `userId` từ `requireApprovedUser()` (`CanonicalUserId` hợp lệ) và `batchSize` nguyên `1..4`.                                  | `Yes` — hoàn toàn tương thích với `isPositiveInt` & `parseCanonicalUserId`.                                |
| `src/app/api/features/limits/route.ts` & `.test.ts`                                                                                      | `src/app/api/features/limits/route.ts:10,33`                                                                                                                                                               | `1`          | `static import` + `mock`  | Chỉ gọi `getAllRankConfigs`, `getDailyMessageCount` (chỉ đọc).                                                                       | `Yes` — không thay đổi chữ ký `getDailyMessageCount`.                                                      |
| `src/app/api/chat-stream/route.ts` & `route.test.ts`                                                                                     | `src/app/api/chat-stream/route.ts:11,68,102`; `src/app/api/chat-stream/route.test.ts:17-20,52`                                                                                                             | `1`          | `static import` + `mock`  | Chuyển sang `getUserLimits` + `tryConsumeDailyMessageQuota` + `quota.release()`.                                                     | `No (Loại C)` — cập nhật `route.ts` và đồng bộ `route.test.ts`.                                            |
| `src/lib/features/novelcrafter/streamQuotaGuard.server.ts` & `.test.ts`                                                                  | `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:4-8,67,100,131,172`; `src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts:8-18`                                                        | `1`          | `static import` + `mock`  | Chuyển từ Redis in-flight + `checkDailyMessageLimit`/`incrementDailyMessageCount` sang `tryConsumeDailyMessageQuota` + `release`.    | `No (Loại C)` — cập nhật `streamQuotaGuard.server.ts` và `.test.ts`.                                       |
| `src/app/api/novelcrafter/{stream,codex-extract,workshop-chat}/route.ts`                                                                 | `src/app/api/novelcrafter/stream/route.ts:15,82`; `src/app/api/novelcrafter/codex-extract/route.ts:20,86`; `src/app/api/novelcrafter/workshop-chat/route.ts:18,86`                                         | `2`          | `static import`           | Chỉ gọi `reserveNovelcrafterStreamQuota(userId, userLimits)` và dùng `onFirstModelOutput`/`releaseReservation`.                      | `Yes` — giao diện `StreamQuotaReservationResult` không đổi; không cần sửa 3 tệp route.                     |
| `src/app/api/novelcrafter/{stream,codex-extract,workshop-chat}/route.test.ts`                                                            | `src/app/api/novelcrafter/stream/route.test.ts:24-29,47`; `src/app/api/novelcrafter/codex-extract/route.test.ts:23-28,45`; `src/app/api/novelcrafter/workshop-chat/route.test.ts:23-28,45`                 | `2`          | `mock`                    | Chạy thật `reserveNovelcrafterStreamQuota()` nhưng mock `@/lib/core/limits` (`checkDailyMessageLimit`/`incrementDailyMessageCount`). | `No (Loại C)` — cần đổi mock `@/lib/core/limits` sang `tryConsumeDailyMessageQuota` ở cả 3 tệp test route. |
| `src/app/api/chat-stream/chatStreamCore.ts` & `.test.ts`                                                                                 | `src/app/api/chat-stream/chatStreamCore.ts:31,152,184`; `src/app/api/chat-stream/chatStreamCore.test.ts:88`                                                                                                | `1`          | `static import` + `mock`  | Chỉ dùng `getUserLimits`, `assertModelAllowedForUser`.                                                                               | `Yes` — không thay đổi hành vi/chữ ký.                                                                     |

---

### 4. Bảng Verified Versions

| Thư viện / Runtime               | Phiên bản Verified (2026) | Nguồn kiểm chứng                                                                                                                                     | Ghi chú tương thích                                                                                            |
| :------------------------------- | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| `@stryker-mutator/core`          | `^10.3.0` (`10.3.0`)      | `[CMD]` `npm.cmd view @stryker-mutator/core version` & `[URL]` `https://www.npmjs.com/package/@stryker-mutator/core`                                 | `engines.node: >=22.0.0`; cài vào `devDependencies` (mới).                                                     |
| `@stryker-mutator/vitest-runner` | `^10.3.0` (`10.3.0`)      | `[CMD]` `npm.cmd view @stryker-mutator/vitest-runner version peerDependencies` & `[URL]` `https://stryker-mutator.io/docs/stryker-js/vitest-runner/` | `peerDependencies: { vitest: ">=2.0.0", "@stryker-mutator/core": "10.3.0" }`; cài vào `devDependencies` (mới). |
| `vitest`                         | `^4.1.12`                 | `[SRC]` `package.json:113`                                                                                                                           | Đã cài sẵn; hỗ trợ `coverageAnalysis: "perTest"` và `vitest.related: true`.                                    |
| `zod`                            | `^4.6.7` (`4.6.7`)        | `[SRC]` `package.json:77` & `[CMD]` live `node -e` & `[URL]` `https://zod.dev/api`                                                                   | Đã cài sẵn; hỗ trợ `.brand<"Tag">()` compile-time nominal types.                                               |
| `fast-check`                     | `^5.0.1`                  | `[SRC]` `package.json:99`                                                                                                                            | Đã cài sẵn; bắt buộc `import * as fc from "fast-check"` và `await fc.assert(fc.property(...))`.                |
| `typescript`                     | `^5.9.3`                  | `[SRC]` `package.json:112`                                                                                                                           | Đã cài sẵn; strict mode, hỗ trợ Zod v4 `$brand`.                                                               |
| `@supabase/supabase-js`          | `^2.89.0`                 | `[SRC]` `package.json:53`                                                                                                                            | Đã cài sẵn; hỗ trợ RPC trả bảng `RETURNS TABLE(...)` và scalar `RETURNS INTEGER`.                              |
| `supabase` CLI                   | `^2.118.0`                | `[SRC]` `package.json:109`                                                                                                                           | Đã cài sẵn (`v2.x` dùng cờ `--linked` cho `db query` / `migration repair`).                                    |
| `node`                           | `24.x` (local `v26.15.1`) | `[SRC]` `package.json:116` & `[CMD]` `node -v`                                                                                                       | Thỏa mãn yêu cầu `>= 22.0.0` của StrykerJS v10.                                                                |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### P1.1 — Selective On-Demand Mutation Testing (`StrykerJS` cho `src/lib/**`)

- `[NEW]` `stryker.config.mjs` — Cấu hình StrykerJS v10 với `@stryker-mutator/vitest-runner`, `tempDirName: "stryker-tmp"`, `concurrency: 2`, 6 module TS lõi bảo mật/quota mặc định trong `src/lib/**`, `coverageAnalysis: "perTest"`, `vitest.related: true`, và `ignorePatterns` loại trừ `.next`/`reports`/`stryker-tmp`/`.stryker-tmp`/`docs`/`public`/`tests/e2e`/`.agents`.
- `[MODIFY]` `package.json` — Thêm `"test:mutate": "stryker run"` trong `scripts` (không đụng `verify`) và `@stryker-mutator/core@^10.3.0`, `@stryker-mutator/vitest-runner@^10.3.0` trong `devDependencies`.
- `[MODIFY]` `package-lock.json` — Cập nhật lockfile chuẩn qua `npm install --save-dev`.
- `[MODIFY]` `.gitignore` — Thêm `/reports/`, `/stryker-tmp/`, và `/.stryker-tmp/`.
- `[MODIFY]` `tsconfig.json` — Thêm `"stryker-tmp"`, `".stryker-tmp"`, và `"reports"` vào `exclude`.
- `[MODIFY]` `eslint.config.mjs` — Thêm `"stryker-tmp/**"`, `".stryker-tmp/**"`, và `"reports/**"` vào `ignores`.
- `[MODIFY]` `vitest.config.ts` — Thêm `"stryker-tmp/**"`, `".stryker-tmp/**"`, và `"reports/**"` (glob gốc tương đối) vào `test.exclude`.
- `[MODIFY]` `docs/README.md` — Bổ sung ghi chú ngắn gọn về lệnh kiểm thử đột biến on-demand `npm run test:mutate` và cờ chọn lọc `-m` cho `src/lib/**`.

#### P1.2 — Branded Types (`z.brand()` / Nominal Types)

- `[NEW]` `src/lib/core/brandedTypes.ts` — Định nghĩa `CanonicalUserId`, `EncryptedText`, `ValidatedSafeUrl`, `PositiveInt` cùng Zod schemas, type guards (`is*`, `isGcmEncryptedText`) và parsers (`parse*`, `safeParse*`).
- `[NEW]` `src/lib/core/brandedTypes.test.ts` — Unit tests, `fast-check` property-based tests (`await fc.assert(fc.property(...))`), negative probes cho type guard với dữ liệu chưa canonical (`"Alice@X.com"`, `" alice@x.com "`, `" https://example.com "`), và `@ts-expect-error` compile-time nominal type tests.
- `[MODIFY]` `src/lib/core/encryption.ts` — Đổi kiểu trả về `encryptText()` sang `EncryptedText | ""` (xác thực qua `parseEncryptedText`) và bổ sung `decryptEncryptedText(ciphertext: EncryptedText): string` (chặn `typeof window !== "undefined"` + kiểm tra runtime `parseEncryptedText(ciphertext)` trước khi gọi `decryptText`, không bao giờ rơi vào plaintext fallback).
- `[MODIFY]` `src/lib/core/encryption.test.ts` — Kiểm thử đầu ra `isEncryptedText` của `encryptText()` và phòng thủ runtime/client-side của `decryptEncryptedText()` (kể cả khi ép kiểu `"plaintext" as EncryptedText`).
- `[MODIFY]` `src/lib/core/ssrfGuard.server.ts` — Bổ sung trường `safeUrl: ValidatedSafeUrl` vào `ResolvedSafeUrl` (gán qua `parseSafeUrl(parsedUrl.toString())`).
- `[MODIFY]` `src/lib/core/ssrfGuard.server.test.ts` — Kiểm thử `resolveSafeUrl()` trả `safeUrl` thỏa `isValidatedSafeUrl` và khớp `url.toString()`.
- `[MODIFY]` `src/lib/core/batchGenQuota.ts` — Dùng `isPositiveInt` cho `batchSize`/`quota`; đặt `parseCanonicalUserId(userId)` cố định sau kiểm tra `isPositiveInt(batchSize)` và **trước** nhánh `batchSize === 1` trong `tryClaimBatchGenSlot`; đồng thời canonicalize `userId` (`parseCanonicalUserId`) và validate `batchSize` (`parsePositiveInt`) trong `incrementBatchGenUsage`.
- `[MODIFY]` `src/lib/core/batchGenQuota.test.ts` — Kiểm thử chuẩn hóa `CanonicalUserId` (gộp cùng bucket cho hoa/thường/khoảng trắng, ném `ValidationError` cho `"   "` ngay cả khi `batchSize === 1`), `PositiveInt` boundary, và bổ sung test cho `incrementBatchGenUsage` (happy path, canonical key, lỗi `ValidationError`, Redis null/error) để đạt mutation score `>= 80%`.
- `[MODIFY]` `src/lib/features/auth/getUserId.ts` — Trả về `Promise<CanonicalUserId>` / `Promise<{ userId: CanonicalUserId; session }>` qua `safeParseCanonicalUserId` (ném `UnauthorizedError` nếu email rỗng/chỉ khoảng trắng/chứa ký tự điều khiển).
- `[MODIFY]` `src/lib/features/auth/getUserId.test.ts` — Kiểm thử chuẩn hóa trim/lowercase, từ chối email chỉ khoảng trắng hoặc chứa ký tự điều khiển.
- `[MODIFY]` `src/lib/features/auth/requireApprovedUser.test.ts` — Đồng bộ 2 dòng mock `vi.mocked(getUserId).mockResolvedValue(parseCanonicalUserId(...))` (Loại B).
- `[MODIFY]` `src/lib/utils/xssProtection.test.ts` — Bổ sung test nhánh `typeof window === "undefined"`, `data:image/avif;base64,...`, khoảng trắng đầu/cuối trên `sanitizeUrl`/`openSafeExternalUrl` để đạt mutation score `>= 80%` trong live smoke run (giữ `xssProtection.ts` zero-dep).

#### P1.3 — Atomic PostgreSQL Daily Message Quota RPC + Supabase Migration (Tier 2)

- `[NEW]` `supabase/migrations/20261228150000_atomic_daily_message_quota.sql` — Migration giao dịch idempotent chữa lành `count IS NULL OR count < 0`, thêm `CHECK (count IS NOT NULL AND count >= 0)` (lọc `conrelid`), `public.try_consume_daily_message_quota(TEXT, DATE, INTEGER)`, và `public.release_daily_message_quota(TEXT, DATE)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, chỉ `service_role`).
- `[MODIFY]` `src/types/database.types.ts` — Khai báo chữ ký 2 RPC `release_daily_message_quota` và `try_consume_daily_message_quota` trong `Database.public.Functions`.
- `[MODIFY]` `src/lib/core/limits.ts` — Bổ sung `DailyMessageQuotaConsumeResult`, `tryConsumeDailyMessageQuota(userId, preloadedLimits?)` (chặn `> MAX_INT4`, atomic RPC + single-flight cached `releasePromise` khóa theo `consumedDate` UTC), và `releaseDailyMessageQuota(userId, utcDate?)` (chuẩn hóa `CanonicalUserId`, validate ngày lịch `YYYY-MM-DD`, fail-closed `ServiceUnavailableError` trên lỗi DB/payload); giữ nguyên legacy `checkDailyMessageLimit` và `incrementDailyMessageCount`.
- `[MODIFY]` `src/lib/core/limits.test.ts` — Kiểm thử đầy đủ unit + `fast-check` PBT cho `tryConsumeDailyMessageQuota` & `releaseDailyMessageQuota` (allow/deny, `not_whitelisted`, `limit === 0`, `limit > MAX_INT4`, fail-closed 503 trên lỗi DB / payload dị dạng, single-flight đồng thời `Promise.all([release(), release()])` đợi cùng 1 RPC và giữ nguyên `consumedDate` qua mốc nửa đêm UTC, validate `utcDate` sai lịch như `"2026-02-31"`).
- `[MODIFY]` `src/app/api/chat-stream/route.ts` — Thay thế chuỗi `checkDailyMessageLimit` → `incrementDailyMessageCount` bằng `safeParseCanonicalUserId` → `getUserLimits` (`403 ACCESS_PENDING`) → `consumeRateLimit` (`429 RATE_LIMIT_EXCEEDED`) → `tryConsumeDailyMessageQuota` (`429 DAILY_LIMIT_EXCEEDED`) → `handleChatStreamCore` kèm `await quota.release()` khi ném lỗi hoặc `!response.ok`.
- `[MODIFY]` `src/app/api/chat-stream/route.test.ts` — Cập nhật hợp đồng test (Loại C, bảo toàn/tăng số `expect()`) kiểm chứng đặt chỗ nguyên tử, hoàn trả khi `handleChatStreamCore` ném `AppError`/`Error` hoặc trả `!response.ok`, không hoàn trả khi `200 OK`, không chạm DB quota khi `ACCESS_PENDING`/`RATE_LIMIT_EXCEEDED`, và fail-closed `503`.
- `[MODIFY]` `src/lib/features/novelcrafter/streamQuotaGuard.server.ts` — Nâng cấp sang đặt chỗ PostgreSQL nguyên tử qua `tryConsumeDailyMessageQuota`, dùng single-flight cached `releasePromise` trên `releaseReservation()`, giữ nguyên giao diện `StreamQuotaReservationResult` (`onFirstModelOutput` chốt giao dịch; `releaseReservation` hoàn trả 1 lần nếu chưa phát dữ liệu) và giữ export no-op `resetLocalInFlightQuotaForTests`.
- `[MODIFY]` `src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts` — Cập nhật test (Loại C, bảo toàn/tăng số `expect()`) kiểm chứng tranh chấp đồng thời nguyên tử, single-flight `Promise.all([releaseReservation(), releaseReservation()])`, commit/release idempotence, thứ tự đảo ngược an toàn, `AccessPendingError`, fail-closed `503`, và chuyển tiếp `preloadedLimits`.
- `[MODIFY]` `src/app/api/novelcrafter/stream/route.test.ts` — Cập nhật mock `@/lib/core/limits` sang `tryConsumeDailyMessageQuota` (Loại C), kiểm chứng hoàn trả quota khi stream lỗi trước token đầu và bỏ qua quota khi dùng Gemini BYOK.
- `[MODIFY]` `src/app/api/novelcrafter/codex-extract/route.test.ts` — Cập nhật mock `@/lib/core/limits` sang `tryConsumeDailyMessageQuota` (Loại C), kiểm chứng hoàn trả khi `analyzedChars === 0` hoặc lỗi và bỏ qua khi BYOK.
- `[MODIFY]` `src/app/api/novelcrafter/workshop-chat/route.test.ts` — Cập nhật mock `@/lib/core/limits` sang `tryConsumeDailyMessageQuota` (Loại C), kiểm chứng BYOK bypass và commit/release luồng Workshop Chat.

#### Tài Liệu Sống & Đóng Kế Hoạch

- `[MODIFY]` `docs/database-schema.md` — Cập nhật ràng buộc `CHECK (count IS NOT NULL AND count >= 0)` của `daily_message_counts` (mục 2.8) và bổ sung RPC #8, #9 vào mục 3.1.
- `[MODIFY]` `docs/security.md` — Cập nhật trạng thái khóa RPC `SECURITY DEFINER`, `CHECK (count IS NOT NULL AND count >= 0)`, branded types core boundaries, và mục on-demand mutation testing cho `src/lib/**`.
- `[MODIFY]` `docs/contracts.md` — Bổ sung hợp đồng `DailyMessageQuotaConsumeResult` và hành vi Atomic Reserve-Then-Refund cho `/api/chat-stream` & `/api/novelcrafter/*`.
- `[MODIFY]` `docs/CHANGELOG.md` — Thêm mục `2026-12-28` cho Vikini P1 và xoay vòng 5 mục `2026-12-23` cuối sang `CHANGELOG-legacy.md` (giữ `< 35,000` bytes).
- `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` — Tiếp nhận nguyên vẹn 5 mục `2026-12-23` từ `docs/CHANGELOG.md` và cập nhật dòng chú thích ngày lưu trữ.
- `[MODIFY]` `docs/plans/INDEX.md` — Tự động đồng bộ lại bằng `node scripts/sync-plans-index.mjs` khi đóng kế hoạch.

---

### 6. Caller-First Design Sketch

#### 6.1 `stryker.config.mjs` (P1.1)

```javascript
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
const config = {
  packageManager: "npm",
  testRunner: "vitest",
  plugins: ["@stryker-mutator/vitest-runner"],
  coverageAnalysis: "perTest",
  tempDirName: "stryker-tmp",
  cleanTempDir: "always",
  concurrency: 2,
  reporters: ["clear-text", "progress", "html"],
  htmlReporter: {
    fileName: "reports/mutation/mutation.html",
  },
  thresholds: {
    high: 85,
    low: 75,
    break: null, // On-demand advisory; targeted CI/smoke checks verify score >= 80%
  },
  vitest: {
    configFile: "vitest.config.ts",
    related: true,
  },
  mutate: [
    "src/lib/core/brandedTypes.ts",
    "src/lib/core/batchGenQuota.ts",
    "src/lib/core/limits.ts",
    "src/lib/core/encryption.ts",
    "src/lib/core/ssrfGuard.server.ts",
    "src/lib/utils/xssProtection.ts",
  ],
  ignorePatterns: [
    ".next",
    "out",
    "coverage",
    "reports",
    "stryker-tmp",
    ".stryker-tmp",
    "playwright-report",
    "test-results",
    "docs",
    "public",
    "supabase",
    "tests/e2e",
    ".claude",
    ".agents",
    ".git",
  ],
};

export default config;
```

> **Phạm vi & An toàn Windows**: Dùng `tempDirName: "stryker-tmp"` (tránh thư mục ẩn `.stryker-tmp` bị Vitest 4 `tinyglobby` bỏ qua trên Windows) và `concurrency: 2` (tránh tranh chấp khóa tệp NTFS `EBUSY`). Phạm vi P1.1 nhắm chuẩn vào `src/lib/**` (mặc định 6 tệp TS lõi bảo mật/quota và hỗ trợ `-m src/lib/...`); `.agents/scripts/**` nằm ngoài phạm vi P1.1.

#### 6.2 `src/lib/core/brandedTypes.ts` & Core Wiring (P1.2)

```typescript
import { z } from "zod";
import { ValidationError } from "@/lib/utils/errors";
import { isValidUrl } from "@/lib/utils/xssProtection";

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const GCM_CIPHERTEXT_RE = /^[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:(?:[0-9a-fA-F]{2})*$/;
const LEGACY_CBC_CIPHERTEXT_RE = /^[0-9a-fA-F]{32}:(?:[0-9a-fA-F]{2})+$/;

export const CanonicalUserIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "CanonicalUserId must be a non-empty string")
  .refine((v) => !CONTROL_CHAR_RE.test(v), "CanonicalUserId must not contain control characters")
  .brand<"CanonicalUserId">();
export type CanonicalUserId = z.infer<typeof CanonicalUserIdSchema>;

export const EncryptedTextSchema = z
  .string()
  .refine(
    (v) => GCM_CIPHERTEXT_RE.test(v) || LEGACY_CBC_CIPHERTEXT_RE.test(v),
    "EncryptedText must be valid AES-256-GCM (iv:authTag:ciphertext) or legacy AES-256-CBC (iv:ciphertext) hex"
  )
  .brand<"EncryptedText">();
export type EncryptedText = z.infer<typeof EncryptedTextSchema>;

/**
 * Protocol-safe HTTP(S) URL string (XSS link safety).
 * NOTE: Does NOT perform DNS/IP SSRF validation; server fetches MUST pass through `resolveSafeUrl()`.
 */
export const ValidatedSafeUrlSchema = z
  .string()
  .trim()
  .refine(
    (v) => !CONTROL_CHAR_RE.test(v) && isValidUrl(v),
    "ValidatedSafeUrl must be a valid http(s) URL"
  )
  .brand<"ValidatedSafeUrl">();
export type ValidatedSafeUrl = z.infer<typeof ValidatedSafeUrlSchema>;

export const PositiveIntSchema = z
  .number()
  .int("PositiveInt must be an integer")
  .min(1, "PositiveInt must be >= 1")
  .refine((n) => Number.isSafeInteger(n), "PositiveInt must be a safe integer")
  .brand<"PositiveInt">();
export type PositiveInt = z.infer<typeof PositiveIntSchema>;

// Type guards (strictly verify already-canonical/valid runtime representation — never mutate input)
export function isCanonicalUserId(value: unknown): value is CanonicalUserId;
export function isEncryptedText(value: unknown): value is EncryptedText;
export function isGcmEncryptedText(value: unknown): value is EncryptedText;
export function isValidatedSafeUrl(value: unknown): value is ValidatedSafeUrl;
export function isPositiveInt(value: unknown): value is PositiveInt;

// Smart parsers (throw ValidationError with code VALIDATION_ERROR on invalid input)
export function parseCanonicalUserId(value: unknown): CanonicalUserId;
export function safeParseCanonicalUserId(value: unknown): z.ZodSafeParseResult<CanonicalUserId>;
export function parseEncryptedText(value: unknown): EncryptedText;
export function safeParseEncryptedText(value: unknown): z.ZodSafeParseResult<EncryptedText>;
export function parseSafeUrl(value: unknown): ValidatedSafeUrl;
export function safeParseSafeUrl(value: unknown): z.ZodSafeParseResult<ValidatedSafeUrl>;
export function parsePositiveInt(value: unknown): PositiveInt;
export function safeParsePositiveInt(value: unknown): z.ZodSafeParseResult<PositiveInt>;
```

- **Wiring lõi không phá caller**:
  - `src/lib/core/encryption.ts`:
    - `encryptText(text: string | null | undefined): EncryptedText | ""` trả `parseEncryptedText(...)`.
    - `decryptEncryptedText(ciphertext: EncryptedText): string`: bắt buộc kiểm tra `if (typeof window !== "undefined") throw new Error("decryptEncryptedText must only be called on server-side");` và xác thực runtime `const validated = parseEncryptedText(ciphertext);` **TRƯỚC** khi gọi `return decryptText(validated);` — đảm bảo kể cả lời gọi ép kiểu bất hợp lệ ở runtime (`"plain" as EncryptedText`, `"" as EncryptedText`) cũng ném `ValidationError` và tuyệt đối không bao giờ chạm nhánh legacy plaintext fallback (`src/lib/core/encryption.ts:146-149`).
  - `src/lib/core/ssrfGuard.server.ts`: `ResolvedSafeUrl` mở rộng thêm `safeUrl: ValidatedSafeUrl` (gán bằng `parseSafeUrl(parsedUrl.toString())` tại cả nhánh IP trực tiếp và nhánh DNS).
  - `src/lib/features/auth/getUserId.ts`: `getUserId(): Promise<CanonicalUserId>` và `getUserSession()` dùng `safeParseCanonicalUserId(session?.user?.email)` (ném `UnauthorizedError` nếu thất bại).
  - `src/lib/core/batchGenQuota.ts`:
    - Trong `tryClaimBatchGenSlot(userId, rank, batchSize, limitConfigOverride?)`: thứ tự cố định: (1) kiểm tra `if (!isPositiveInt(batchSize))` → trả `{ claimed: false, code: "INVALID_BATCH_SIZE", ... }`; (2) gọi `const canonicalUserId = parseCanonicalUserId(userId);` **SAU** `isPositiveInt(batchSize)` và **TRƯỚC** nhánh `if (batchSize === 1)` (bảo đảm `userId` rỗng/whitespace luôn bị từ chối nhất quán bằng `ValidationError`, kể cả khi `batchSize === 1`); (3) kiểm tra `if (batchSize === 1)`; (4) xác thực `quota` bằng `isPositiveInt(quota)`; (5) dựng khóa `batch-gen:${canonicalUserId}:${today}:${batchSize}`.
    - Trong `incrementBatchGenUsage(userId, batchSize)`: gọi `const canonicalUserId = parseCanonicalUserId(userId);` và `const validBatchSize = parsePositiveInt(batchSize);` trước khi dựng khóa `batch-gen:${canonicalUserId}:${today}:${validBatchSize}` để khóa Redis không bao giờ lệch với `tryClaimBatchGenSlot`.

#### 6.3 Atomic PostgreSQL Daily Message Quota RPC & Unified Reserve-Then-Refund (P1.3)

##### SQL Migration (`supabase/migrations/20261228150000_atomic_daily_message_quota.sql`)

- Bọc toàn bộ trong `BEGIN; ... COMMIT;`.
- Bước 1: `UPDATE public.daily_message_counts SET count = 0 WHERE count IS NULL OR count < 0;` (chữa lành không phá hủy cả dòng `NULL` lẫn dòng âm trước khi siết ràng buộc).
- Bước 2: Khối `DO $$ ... END $$;` kiểm tra `pg_constraint` có lọc rõ `WHERE conname = 'daily_message_counts_count_non_negative_check' AND conrelid = 'public.daily_message_counts'::regclass` rồi thêm ràng buộc `CHECK (count IS NOT NULL AND count >= 0)` trên `public.daily_message_counts`.
- Bước 3: `CREATE OR REPLACE FUNCTION public.try_consume_daily_message_quota(p_user_id TEXT, p_date DATE, p_limit INTEGER) RETURNS TABLE(allowed BOOLEAN, new_count INTEGER, remaining INTEGER) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp`:
  - Kiểm tra `p_user_id IS NULL OR length(trim(p_user_id)) = 0` và `p_date IS NULL` → `RAISE EXCEPTION`.
  - Chuẩn hóa `v_user_id := lower(trim(p_user_id))`.
  - **Chặn sớm `p_limit IS NULL OR p_limit <= 0`**: Đọc `COALESCE(d.count, 0)` rồi `RETURN QUERY SELECT FALSE, COALESCE(v_current, 0), 0; RETURN;` (tuyệt đối không `INSERT`).
  - Thực thi `INSERT INTO public.daily_message_counts (user_id, date, count) VALUES (v_user_id, p_date, 1) ON CONFLICT (user_id, date) DO UPDATE SET count = COALESCE(public.daily_message_counts.count, 0) + 1 WHERE COALESCE(public.daily_message_counts.count, 0) < p_limit RETURNING public.daily_message_counts.count INTO v_new_count;`.
  - Nếu `FOUND`: `RETURN QUERY SELECT TRUE, v_new_count, GREATEST(0, p_limit - v_new_count); RETURN;`.
  - Nếu `NOT FOUND`: Đọc `v_current` từ `public.daily_message_counts` rồi `RETURN QUERY SELECT FALSE, COALESCE(v_current, p_limit), 0;`.
  - `REVOKE ALL ON FUNCTION public.try_consume_daily_message_quota(TEXT, DATE, INTEGER) FROM PUBLIC, anon, authenticated;` và `GRANT EXECUTE ... TO service_role;`.
- Bước 4: `CREATE OR REPLACE FUNCTION public.release_daily_message_quota(p_user_id TEXT, p_date DATE) RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp`:
  - Kiểm tra `p_user_id` & `p_date` không rỗng/NULL; chuẩn hóa `v_user_id := lower(trim(p_user_id))`.
  - `UPDATE public.daily_message_counts SET count = GREATEST(0, COALESCE(count, 0) - 1) WHERE user_id = v_user_id AND date = p_date AND COALESCE(count, 0) > 0 RETURNING count INTO v_new_count;`.
  - Trả `COALESCE(v_new_count, 0)` (không tạo hàng ảo, không bao giờ vi phạm `CHECK (count IS NOT NULL AND count >= 0)`).
  - `REVOKE ALL ... FROM PUBLIC, anon, authenticated;` và `GRANT EXECUTE ... TO service_role;`.

##### TypeScript Contract (`src/lib/core/limits.ts`)

```typescript
const MAX_INT4 = 2_147_483_647;

export type DailyMessageQuotaConsumeResult =
  | {
      allowed: true;
      count: number;
      limit: number;
      remaining: number;
      rank: UserRank;
      /** Single-flight idempotent rollback refunding the exact UTC date bucket captured at consume time (never throws). */
      release: () => Promise<void>;
    }
  | {
      allowed: false;
      count: number;
      limit: number;
      remaining: number;
      rank: UserRank;
    };

export async function tryConsumeDailyMessageQuota(
  userId: string,
  preloadedLimits?: UserLimits
): Promise<DailyMessageQuotaConsumeResult>;

/**
 * Direct atomic rollback helper:
 * - validates `userId` via `parseCanonicalUserId` & optional `utcDate` as strict real calendar `YYYY-MM-DD` (throws `ValidationError`)
 * - verifies non-negative integer return from RPC (throws `ServiceUnavailableError` on DB error or malformed payload)
 */
export async function releaseDailyMessageQuota(userId: string, utcDate?: string): Promise<number>;
```

- **Xử lý fail-closed, `MAX_INT4`, single-flight `releasePromise` & UTC midnight safety**:
  1. Chuẩn hóa `const canonicalUserId = parseCanonicalUserId(userId)` (ném `ValidationError` nếu sai định dạng trước khi gọi DB).
  2. Lấy `limits = preloadedLimits ?? await getUserLimits(canonicalUserId)`.
  3. Nếu `limits.rank === "not_whitelisted"`: trả ngay `{ allowed: false, count: 0, limit: 0, remaining: 0, rank: "not_whitelisted" }` (không gọi RPC).
  4. Kiểm tra khoảng INT4 chặt chẽ: nếu `!Number.isInteger(limits.daily_message_limit) || limits.daily_message_limit < 0 || limits.daily_message_limit > MAX_INT4`: ghi log `limitsLogger.error(...)` và fail-closed `{ allowed: false, count: 0, limit: 0, remaining: 0, rank: limits.rank }` (không gọi RPC — chống lỗi Postgres `22003` integer out of range).
  5. Chốt `const consumedDate = new Date().toISOString().split("T")[0]` (UTC `YYYY-MM-DD`), gọi `supabase.rpc("try_consume_daily_message_quota", { p_user_id: canonicalUserId, p_date: consumedDate, p_limit: limits.daily_message_limit })`.
  6. Nếu có `error` hoặc payload không hợp lệ (`!row || typeof row.allowed !== "boolean" || !Number.isInteger(row.new_count) || row.new_count < 0 || !Number.isInteger(row.remaining) || row.remaining < 0`): ghi log `limitsLogger.error(...)` và ném `new ServiceUnavailableError("Unable to verify daily message quota")` (**fail-closed 503**).
  7. Khi `row.allowed === true`, tạo hàm `release()` dùng **single-flight promise cache** (`let releasePromise: Promise<void> | null = null`):
     ```typescript
     let releasePromise: Promise<void> | null = null;
     const release = (): Promise<void> => {
       if (!releasePromise) {
         releasePromise = releaseDailyMessageQuota(canonicalUserId, consumedDate)
           .then(() => undefined)
           .catch((err: unknown) => {
             limitsLogger.error("Failed to release daily message quota:", err);
           });
       }
       return releasePromise;
     };
     ```

     - Mọi lời gọi đồng thời `Promise.all([quota.release(), quota.release()])` đều **đợi chung đúng 1 lệnh RPC Postgres** hoàn tất trước khi resolve; không reset `releasePromise` khi lỗi (đơn điệu, chống trừ kép khi retry); và nuốt lỗi có log để không che lấp lỗi gốc của route.
  8. Trong `releaseDailyMessageQuota(userId, utcDate?)`:
     - Chuẩn hóa `const canonicalUserId = parseCanonicalUserId(userId)` (ném `ValidationError`).
     - Xác thực `targetDate`: nếu có `utcDate`, bắt buộc khớp `/^\d{4}-\d{2}-\d{2}$/` **và** vượt kiểm tra lịch UTC thật (`const parsed = new Date(\`${utcDate}T00:00:00.000Z\`); !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === utcDate`) — từ chối `"2026-02-31"`/`"2026-99-99"`bằng`ValidationError`.
     - Gọi `supabase.rpc("release_daily_message_quota", { p_user_id: canonicalUserId, p_date: targetDate })`; nếu `error` hoặc `typeof data !== "number" || !Number.isInteger(data) || data < 0`: log `limitsLogger.error(...)` và ném `ServiceUnavailableError` (fail-closed cho caller trực tiếp).

##### Unified Caller Flows

- **`src/app/api/chat-stream/route.ts`**:
  1. Payload size guard (`content-length > MAX_PAYLOAD_SIZE` → `400 PAYLOAD_TOO_LARGE`).
  2. Auth + `safeParseCanonicalUserId(session?.user?.email)` → `401 UNAUTHORIZED`.
  3. `const userLimits = await getUserLimits(userId)`: nếu `rank === "not_whitelisted"` → `403 ACCESS_PENDING` (không tiêu thụ rate limit hay DB quota; tài khoản bị chặn tự ném `UserBlockedError` `403`, lỗi DB ném `ServiceUnavailableError` `503`).
  4. `const rl = await consumeRateLimit(\`chat-stream:${userId}\`)`: nếu `!rl.allowed`→`429 RATE_LIMIT_EXCEEDED` (chống spam ghi DB quota khi bị burst rate-limit).
  5. `const quota = await tryConsumeDailyMessageQuota(userId, userLimits)`: nếu `!quota.allowed` → `429 DAILY_LIMIT_EXCEEDED` (giữ nguyên payload `{ count: quota.count, limit: quota.limit }`).
  6. Chạy `handleChatStreamCore({ req, userId })` trong `try { ... } catch (coreErr) { await quota.release(); throw coreErr; }`; nếu `!response.ok` (ví dụ `400`, `403`, `429` Strata busy, `499` abort sớm, `500` lỗi cấu hình provider) → gọi `await quota.release()`.
- **`src/lib/features/novelcrafter/streamQuotaGuard.server.ts`**:
  - Gọi `const quota = await tryConsumeDailyMessageQuota(userId, preloadedLimits)`.
  - Nếu `quota.rank === "not_whitelisted"` → `throw new AccessPendingError()`.
  - Nếu `!quota.allowed` → trả `{ allowed: false, count: quota.count, limit: quota.limit }`.
  - Nếu `quota.allowed`: dùng `let committed = false; let releasePromise: Promise<void> | null = null;`:
    - `onFirstModelOutput()`: `if (!releasePromise) { committed = true; }` (đồng bộ, lũy đẳng, 0 thêm DB RTT).
    - `releaseReservation()`:
      ```typescript
      if (committed) return Promise.resolve();
      if (!releasePromise) {
        releasePromise = quota.release();
      }
      return releasePromise;
      ```
      (Mọi lời gọi đồng thời đều đợi chung `releasePromise` hoàn tất, và chỉ hoàn trả khi stream dừng/lỗi trước khi sinh token đầu tiên hoặc `codex-extract` có `analyzedChars === 0`).
  - Xóa hoàn toàn sự phụ thuộc Redis `nc-stream-inflight` và `localInFlightCounts` khỏi `streamQuotaGuard.server.ts`, giữ nguyên hàm rỗng `resetLocalInFlightQuotaForTests(): void {}` cho tương thích harness test.

---

### 7. Các Bước Thực Hiện Tuần Tự

- [x] **Bước 1 (P1.1 — Cài đặt & Cấu hình StrykerJS On-Demand cho `src/lib/**`)\*\*:
  - Cài `@stryker-mutator/core@^10.3.0` và `@stryker-mutator/vitest-runner@^10.3.0` vào `devDependencies` (`npm install --save-dev @stryker-mutator/core@^10.3.0 @stryker-mutator/vitest-runner@^10.3.0`).
  - Thêm `"test:mutate": "stryker run"` vào `package.json` (giữ nguyên `verify`).
  - Tạo `stryker.config.mjs` (`tempDirName: "stryker-tmp"`, `concurrency: 2`, 6 module lõi `src/lib/**`) theo Design Sketch mục 6.1.
  - Cập nhật `.gitignore` (`/reports/`, `/stryker-tmp/`, `/.stryker-tmp/`), `tsconfig.json` (`exclude`), `eslint.config.mjs` (`ignores`), `vitest.config.ts` (`test.exclude` dạng root-relative `"stryker-tmp/**"`, `".stryker-tmp/**"`, `"reports/**"`), và ghi chú ngắn cho `src/lib/**` trong `docs/README.md`.

- [x] **Bước 2 (P1.2 — Branded Types Core Module & Wiring)**:
  - Tạo `src/lib/core/brandedTypes.ts` định nghĩa 4 kiểu nominal (`CanonicalUserId`, `EncryptedText`, `ValidatedSafeUrl`, `PositiveInt`), schemas, type guards (kiểm tra chặt giá trị đã canonical, không tự mutate) và smart parsers.
  - Tạo `src/lib/core/brandedTypes.test.ts` với unit tests, `fast-check` property-based tests (`await fc.assert(fc.property(...), { numRuns: 50 })`), negative probes (`isCanonicalUserId("Alice@X.com") === false`, `isCanonicalUserId(" alice@x.com ") === false`, `isValidatedSafeUrl(" https://example.com ") === false`), và `@ts-expect-error` compile-time nominal checks.
  - Cập nhật `src/lib/core/encryption.ts` (`encryptText(): EncryptedText | ""` + `decryptEncryptedText(ciphertext: EncryptedText)` chặn client-side và gọi `parseEncryptedText(ciphertext)` trước `decryptText`), `src/lib/core/ssrfGuard.server.ts` (`ResolvedSafeUrl.safeUrl: ValidatedSafeUrl`), `src/lib/core/batchGenQuota.ts` (`isPositiveInt` + `parseCanonicalUserId` đặt sau `isPositiveInt(batchSize)` và trước `batchSize === 1` trong `tryClaimBatchGenSlot`, đồng thời áp dụng `parseCanonicalUserId` + `parsePositiveInt` trong `incrementBatchGenUsage`), và `src/lib/features/auth/getUserId.ts` (`Promise<CanonicalUserId>`).
  - Cập nhật các tệp test tương ứng: `encryption.test.ts`, `ssrfGuard.server.test.ts`, `batchGenQuota.test.ts` (thêm test `incrementBatchGenUsage` + `CanonicalUserId` cả `batchSize === 1`), `getUserId.test.ts`, `requireApprovedUser.test.ts` (Loại B mock sync), và `xssProtection.test.ts` (thêm nhánh `window === undefined` + `avif`).

- [x] **Bước 3 (P1.3 — SQL Migration & Remote Auto-Apply `--remote` CLI v3.8.0)**:
  - Tạo `supabase/migrations/20261228150000_atomic_daily_message_quota.sql` (transactional, idempotent, chữa lành `count IS NULL OR count < 0`, `CHECK (count IS NOT NULL AND count >= 0)` kiểm tra `conrelid`, `try_consume_daily_message_quota`, `release_daily_message_quota`, `REVOKE ALL` / `GRANT EXECUTE TO service_role`).
  - Thực thi Auto-Apply lên remote Supabase (`BypassSandbox: true`, tuân thủ `.agents/skills/database-migration/SKILL.md` §6):
    1. Chạy `npx supabase migration list`.
    2. Chạy `npx supabase db push --dry-run` rồi `npx supabase db push`.
    3. Nếu gặp `DbPushMissingLocalError`: chạy `npx supabase db query --linked -f supabase/migrations/20261228150000_atomic_daily_message_quota.sql` rồi `npx supabase migration repair --status applied 20261228150000 --linked` (**cấm** `--include-all` và **cấm** `--status reverted`).
  - Thực thi Post-Apply SQL Verification (mục 9) xác minh `pg_constraint`, `pg_proc` (`prosecdef = true`, `proconfig` chứa `search_path=public, pg_temp`), `has_function_privilege` (`service_role = true`, `anon = false`, `authenticated = false`, `PUBLIC = false`), và `npx supabase migration list` khớp `local` + `remote`.

- [x] **Bước 4 (P1.3 — TypeScript Atomic Quota Helpers, Route & Guard Upgrade)**:
  - Cập nhật `src/types/database.types.ts` khai báo `release_daily_message_quota` và `try_consume_daily_message_quota`.
  - Cập nhật `src/lib/core/limits.ts` thêm `tryConsumeDailyMessageQuota` (chặn `> MAX_INT4`, single-flight `releasePromise`) & `releaseDailyMessageQuota` (validate `CanonicalUserId` + lịch `YYYY-MM-DD`, fail-closed `ServiceUnavailableError`); giữ nguyên legacy `checkDailyMessageLimit` & `incrementDailyMessageCount`.
  - Cập nhật `src/lib/core/limits.test.ts` bổ sung unit + `fast-check` PBT cho 2 hàm mới (bao gồm `MAX_INT4`, `utcDate` sai lịch, đồng thời `Promise.all([release(), release()])` đợi chung RPC, ranh giới nửa đêm UTC và fail-closed 503).
  - Cập nhật `src/app/api/chat-stream/route.ts` và `src/app/api/chat-stream/route.test.ts` (Loại C — bảo toàn/tăng số `expect()`).
  - Cập nhật `src/lib/features/novelcrafter/streamQuotaGuard.server.ts` (single-flight `releasePromise`), `streamQuotaGuard.server.test.ts`, và 3 route tests Novelcrafter (`stream/route.test.ts`, `codex-extract/route.test.ts`, `workshop-chat/route.test.ts` — Loại C, bảo toàn/tăng số `expect()`).

- [x] **Bước 5 (P1.1 Live Smoke Mutation Run trên Windows)**:
  - Chạy `npx stryker run -m src/lib/utils/xssProtection.ts,src/lib/core/batchGenQuota.ts` trên Windows + Vitest 4.1.12.
  - Xác nhận cả hai module đạt mutation score `>= 80%` và 0 mutant sống sót mang rủi ro bảo mật/quota (nếu có mutant sống sót thực tế, gia cố test trong các tệp đã khai báo ở mục 5 và chạy lại).
  - Xác nhận `stryker-tmp/` được dọn sạch (`cleanTempDir: "always"`) và `git status` không bị ô nhiễm bởi `reports/`, `stryker-tmp/`, hay `.stryker-tmp/`.

- [x] **Bước 6 (Cập Nhật Living Docs, Xoay Vòng CHANGELOG & Full Verification Gate)**:
  - Cập nhật `docs/database-schema.md`, `docs/security.md`, `docs/contracts.md`.
  - Xoay vòng 5 mục `2026-12-23` cuối từ `docs/CHANGELOG.md` sang đầu `docs/archive/CHANGELOG-legacy.md` (cập nhật ghi chú mốc ngày), sau đó thêm mục `2026-12-28` cho Vikini P1 vào đầu `docs/CHANGELOG.md` (`< 35,000` bytes, tổng tiêu đề `260`).
  - Chạy toàn bộ Verification Gate (`npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=260`) và xác nhận `AF-01..AF-07` pass `100%`.
  - Đóng kế hoạch `Status: Completed`, di chuyển sang `docs/plans/archive/2026-12/`, chạy `node scripts/sync-plans-index.mjs` cập nhật `docs/plans/INDEX.md`.

---

### 8. Test Contract

#### 8.1 Invariants (`requires` / `ensures`)

1. **Branded Types (`src/lib/core/brandedTypes.ts`)**:
   - `CanonicalUserId`:
     - `requires`: đầu vào là `string` có `value.trim().length >= 1` và không chứa ký tự điều khiển ASCII (`[\u0000-\u001f\u007f]`).
     - `ensures`: `parseCanonicalUserId` trả giá trị thỏa `id === id.trim().toLowerCase()`, `id.length >= 1`, lũy đẳng (`parseCanonicalUserId(parseCanonicalUserId(x)) === parseCanonicalUserId(x)`), ném `ValidationError` (`400 VALIDATION_ERROR`) khi sai; type guard `isCanonicalUserId(v)` trả `false` cho mọi chuỗi chưa canonical (`"Alice@X.com"`, `" alice@x.com "`).
   - `EncryptedText`:
     - `requires`: đầu vào là `string` khớp chính xác AES-256-GCM (`24` hex `:` `32` hex `:` chẵn hex) hoặc legacy AES-256-CBC (`32` hex `:` `>= 2` chẵn hex).
     - `ensures`: mọi chuỗi plaintext, chuỗi rỗng `""`, authTag bị cắt (`< 16` bytes), hoặc hex lẻ/không hợp lệ đều bị từ chối; mọi đầu ra khác rỗng của `encryptText(plaintext)` luôn thỏa `isGcmEncryptedText(out) === true` và `decryptEncryptedText(out) === plaintext`; `decryptEncryptedText` chặn `typeof window !== "undefined"` và chạy `parseEncryptedText(ciphertext)` ở runtime nên tuyệt đối không rơi vào plaintext fallback.
   - `ValidatedSafeUrl`:
     - `requires`: đầu vào là `string` sau `.trim()` không chứa ký tự điều khiển và `new URL(trimmed).protocol` thuộc `{"http:", "https:"}`.
     - `ensures`: mọi giao thức nguy hiểm (`javascript:`, `vbscript:`, `data:`, `file:`) đều bị từ chối; `isValidatedSafeUrl(v)` trả `false` cho chuỗi chưa trim (`" https://example.com "`); mọi kết quả trả về từ `resolveSafeUrl()` luôn có `safeUrl` thỏa `isValidatedSafeUrl(resolved.safeUrl) === true`.
   - `PositiveInt`:
     - `requires`: đầu vào là `number` thỏa `Number.isSafeInteger(n) && n >= 1`.
     - `ensures`: mọi `0`, số âm, số thực (`1.5`), `NaN`, `±Infinity`, `> Number.MAX_SAFE_INTEGER`, và chuỗi `"1"` đều bị từ chối; cả `tryClaimBatchGenSlot` (đặt `parseCanonicalUserId` sau `isPositiveInt(batchSize)` và trước `batchSize === 1`) lẫn `incrementBatchGenUsage` đều canonical hóa khóa Redis đồng nhất.

2. **Atomic Daily Message Quota (`supabase/migrations/20261228150000_atomic_daily_message_quota.sql`, `src/lib/core/limits.ts`)**:
   - `requires`:
     - `p_user_id` là chuỗi không rỗng sau trim/lowercase (`CanonicalUserId`), `p_date` là ngày lịch UTC thật (`YYYY-MM-DD`, hợp lệ qua round-trip `Date.toISOString().slice(0, 10)`), `p_limit` là số nguyên trong `[0, 2147483647]` (`MAX_INT4`).
     - Mọi thao tác RPC chỉ thực thi bằng quyền `service_role` (`anon`/`authenticated`/`PUBLIC` bị `REVOKE ALL`).
   - `ensures`:
     - **An toàn trần & sàn (`0 <= count <= limit` trong tranh chấp đồng thời)**: Với $N$ yêu cầu đồng thời xuất phát từ `count = c0` và `limit = L >= 1` (`c0 <= L`), số giao dịch nhận `allowed = true` bằng chính xác `L - c0`, tổng `count` cuối không bao giờ vượt `L`, và `remaining === Math.max(0, L - new_count)`.
     - **Fail-closed với `limit <= 0`, `limit > MAX_INT4` & `not_whitelisted`**: Khi `rank === "not_whitelisted"` hoặc `daily_message_limit` âm/không nguyên/`> MAX_INT4`, trả ngay `allowed = false, remaining = 0` không gọi RPC; khi `limit === 0`, SQL trả `allowed = false, remaining = 0` và tuyệt đối không chèn bản ghi `count = 1`.
     - **Fail-closed trên lỗi hạ tầng**: Lỗi DB hoặc payload RPC dị dạng ở cả `tryConsumeDailyMessageQuota` lẫn `releaseDailyMessageQuota` đều ném `ServiceUnavailableError` (`503 SERVICE_UNAVAILABLE`), không bao giờ cấp quyền ngầm.
     - **Hợp đồng trực tiếp `releaseDailyMessageQuota(userId, utcDate?)`**: Chuẩn hóa `userId` (`parseCanonicalUserId`), kiểm tra ngày lịch thật `YYYY-MM-DD` (ném `ValidationError` nếu sai như `"2026-02-31"`), và trả số nguyên không âm sau khi giảm (ném `ServiceUnavailableError` khi DB/payload lỗi).
     - **Single-flight `quota.release()` & sàn 0**: Gọi `quota.release()` $k \ge 1$ lần (tuần tự hoặc đồng thời qua `Promise.all`) chia sẻ cùng 1 `releasePromise`, tất cả caller cùng đợi 1 lệnh RPC Postgres duy nhất hoàn tất trên đúng `consumedDate` (UTC cố định lúc claim), không reset promise khi lỗi (không trừ kép), không ném lỗi ra ngoài (bắt & log), và không bao giờ làm `count < 0` (cưỡng chế bởi `WHERE COALESCE(count, 0) > 0` và `CHECK (count IS NOT NULL AND count >= 0)`).

3. **Route & Stream Quota Guard (`src/app/api/chat-stream/route.ts`, `src/lib/features/novelcrafter/streamQuotaGuard.server.ts`)**:
   - `requires`: Người dùng đã xác thực (`CanonicalUserId`), không bị chặn (`!is_blocked`), thuộc hạng được duyệt (`APPROVED_RANKS`), và không thuộc diện bỏ qua quota (Gemini BYOK ở Novelcrafter).
   - `ensures`:
     - `/api/chat-stream`: Tài khoản `not_whitelisted` (`403 ACCESS_PENDING`) và yêu cầu bị chặn rate-limit (`429 RATE_LIMIT_EXCEEDED`) **không** gọi `tryConsumeDailyMessageQuota`; nếu `handleChatStreamCore` ném lỗi hoặc trả `!response.ok`, `quota.release()` luôn được gọi và `await` xong đúng 1 lần trước khi trả phản hồi lỗi; nếu trả `200 OK`, không hoàn trả.
     - `streamQuotaGuard.server.ts`: Gọi `onFirstModelOutput()` $k \ge 1$ lần trước khi release sẽ khóa cố định lượt đã đặt chỗ (không gọi `quota.release()` khi `releaseReservation()` chạy sau đó); nếu stream kết thúc/hủy/lỗi mà `onFirstModelOutput()` chưa từng chạy, mọi lời gọi đồng thời `Promise.all([releaseReservation(), releaseReservation()])` cùng đợi chung 1 `releasePromise` hoàn tất `quota.release()` đúng 1 lần.

4. **On-Demand Mutation Testing (`stryker.config.mjs`)**:
   - `requires`: Node `>= 22`, Vitest `^4.1.12`, chỉ kích hoạt thủ công cho `src/lib/**` khi người dùng chạy `npm run test:mutate` hoặc `npx stryker run -m src/lib/...`.
   - `ensures`: Không làm tăng thời gian chạy của `npm run verify`; dùng `tempDirName: "stryker-tmp"` và `concurrency: 2` tránh lỗi dot-directory/`EBUSY` trên Windows; thư mục báo cáo (`reports/`) và sandbox (`stryker-tmp/`, `.stryker-tmp/`) bị bỏ qua hoàn toàn bởi Git, TypeScript (`tsc --noEmit`), ESLint (`eslint .`), và Vitest (`vitest run`); đạt mutation score `>= 80%` trên live smoke run cho `xssProtection.ts` và `batchGenQuota.ts`.

#### 8.2 Boundary & Failure Modes Matrix

| Trường hợp kiểm thử                                                                          | Đầu vào / Điều kiện biên                                                                                                                                                                                     | Đầu ra kỳ vọng                                                                                                                                                                                     | Loại thay đổi test |
| :------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------- |
| `TC-BT-01` Nominal separation                                                                | Truyền raw `string` vào hàm nhận `CanonicalUserId` / `EncryptedText` / `ValidatedSafeUrl`; truyền raw `number` vào `PositiveInt`                                                                             | Lỗi biên dịch TypeScript (`@ts-expect-error` pass trong `tsc --noEmit`)                                                                                                                            | Mới                |
| `TC-BT-02` CanonicalUserId PBT & Guard Negative Probes                                       | Chuỗi ngẫu nhiên có khoảng trắng/chữ hoa vs rỗng/control char; gọi `isCanonicalUserId("Alice@X.com")` và `isCanonicalUserId(" alice@x.com ")`                                                                | Parser → trimmed + lowercased + lũy đẳng; rỗng/control char → `ValidationError`; cả hai negative probe của `isCanonicalUserId` trả `false`                                                         | Mới                |
| `TC-BT-03` EncryptedText & `decryptEncryptedText`                                            | Ciphertext từ `encryptText(s)` vs plaintext `"hello"`, `"a:b:c"`, authTag 15 bytes, ép kiểu `"plain" as EncryptedText`, giả lập `window` trên client                                                         | `encryptText(s)` thỏa `isGcmEncryptedText` và round-trip qua `decryptEncryptedText`; ép kiểu plaintext ném `ValidationError` (không fallback plaintext); client-side ném `Error`                   | Mới                |
| `TC-BT-04` ValidatedSafeUrl, Guard Negative Probes & `resolveSafeUrl`                        | `https://example.com` (public IP) vs `javascript:alert(1)`, `data:text/html,...`, `\r\n`, và `isValidatedSafeUrl(" https://example.com ")`                                                                   | `resolveSafeUrl` trả `safeUrl` thỏa `isValidatedSafeUrl`; scheme nguy hiểm bị từ chối; `isValidatedSafeUrl(" https://example.com ")` trả `false`                                                   | Mới                |
| `TC-BT-05` PositiveInt & `batchGenQuota` (`tryClaimBatchGenSlot` + `incrementBatchGenUsage`) | `batchSize` ∈ `{0, -1, 1.5, NaN, Infinity, MAX_SAFE_INTEGER + 1}`; `userId` = `"  Alice@X.COM "` vs `"alice@x.com"`; `tryClaimBatchGenSlot("   ", "basic", 1)`; `incrementBatchGenUsage(" Alice@X.COM ", 2)` | `batchSize` sai → `INVALID_BATCH_SIZE`; `userId = "   "` kể cả `batchSize === 1` → `ValidationError`; `tryClaimBatchGenSlot` & `incrementBatchGenUsage` sinh cùng khóa `batch-gen:alice@x.com:...` | Mới                |
| `TC-AQ-01` Atomic consume happy/limit path                                                   | `tryConsumeDailyMessageQuota` khi DB trả `[{ allowed: true, new_count: 1, remaining: 99 }]` và `[{ allowed: false, new_count: 100, remaining: 0 }]`                                                          | Trả đúng `{ allowed: true, count: 1, remaining: 99, release }` và `{ allowed: false, count: 100, remaining: 0 }`                                                                                   | Mới                |
| `TC-AQ-02` `not_whitelisted`, `limit <= 0`, `limit > MAX_INT4`                               | `rank === "not_whitelisted"` hoặc `daily_message_limit` ∈ `{0, -5, 2147483648, Infinity, NaN}`                                                                                                               | `not_whitelisted`, âm, non-int, `> 2147483647` fail-closed không gọi RPC; `limit === 0` gọi RPC trả `allowed: false, remaining: 0`                                                                 | Mới                |
| `TC-AQ-03` Fail-closed 503 & Calendar Date Validation                                        | `try_consume`/`release` RPC lỗi DB hoặc payload dị dạng (`[]`, `[{ allowed: "yes" }]`, `-1`); `releaseDailyMessageQuota("u@x.com", "2026-02-31")`                                                            | Lỗi DB/payload ném `ServiceUnavailableError` (`503`); ngày sai lịch (`"2026-02-31"`, `"2026-99-99"`) ném `ValidationError` (`400`)                                                                 | Mới                |
| `TC-AQ-04` Single-flight `release()` & UTC midnight safety                                   | Claim lúc `2026-12-28T23:59:59Z`, đẩy fake timer sang `2026-12-29T00:00:05Z`, mock RPC deferred promise rồi gọi `Promise.all([release(), release(), release()])`                                             | `release_daily_message_quota` chỉ gọi **đúng 1 lần** với `p_date: "2026-12-28"`; **không** lời gọi nào resolve trước khi RPC deferred hoàn tất; lỗi RPC được bắt + log mà không reset promise      | Mới                |
| `TC-AQ-05` Concurrency PBT (`fast-check`)                                                    | Chuỗi ngẫu nhiên `consume` / `commit` / `release` lặp $k$ lần với `limit ∈ [1..8]` trên mô hình SQL atomic                                                                                                   | Mọi bước thỏa `0 <= count <= limit`, không vượt trần và không âm                                                                                                                                   | Mới                |
| `TC-CS-01` `POST /api/chat-stream` reserve & refund                                          | `handleChatStreamCore` trả `200` vs `400`/`499`/`500` vs ném `AppError`/`Error`; `ACCESS_PENDING`; `RATE_LIMIT_EXCEEDED`                                                                                     | `200` không gọi `release()`; `!ok` hoặc throw gọi `release()` đúng 1 lần; `403`/`429` rate-limit không gọi `tryConsumeDailyMessageQuota`                                                           | Loại C             |
| `TC-NC-01` `streamQuotaGuard.server.ts` & 3 Novelcrafter routes                              | Luồng có `onFirstModelOutput` vs lỗi trước token đầu vs `Promise.all([releaseReservation(), releaseReservation()])` với deferred `release()` vs Gemini BYOK                                                  | Có output → không gọi `release()`; không output → mọi lời gọi đồng thời đợi cùng 1 `release()` hoàn tất đúng 1 lần; BYOK → không gọi `tryConsumeDailyMessageQuota`                                 | Loại C             |
| `TC-MU-01` Stryker live smoke run                                                            | `npx stryker run -m src/lib/utils/xssProtection.ts,src/lib/core/batchGenQuota.ts`                                                                                                                            | Hoàn tất không lỗi sandbox Windows (`stryker-tmp`), cả 2 tệp đạt mutation score `>= 80%`, `git status` sạch                                                                                        | Mới                |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Wiring Probes (Chứng minh kết nối thật)

1. **Branded Types & Core Producers**:
   - `npx vitest run src/lib/core/brandedTypes.test.ts src/lib/core/encryption.test.ts src/lib/core/encryption.property.test.ts src/lib/core/ssrfGuard.server.test.ts src/lib/core/ssrfGuard.server.property.test.ts src/lib/core/batchGenQuota.test.ts src/lib/features/auth/getUserId.test.ts src/lib/features/auth/requireApprovedUser.test.ts src/lib/utils/xssProtection.test.ts src/lib/utils/xssProtection.property.test.ts --reporter=dot`
2. **Atomic Daily Quota & All Affected Routes**:
   - `npx vitest run src/lib/core/limits.test.ts src/app/api/chat-stream/route.test.ts src/lib/features/novelcrafter/streamQuotaGuard.server.test.ts src/app/api/novelcrafter/stream/route.test.ts src/app/api/novelcrafter/codex-extract/route.test.ts src/app/api/novelcrafter/workshop-chat/route.test.ts --reporter=dot`
3. **Architecture Fitness (`AF-01..AF-07`)**:
   - `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` (khẳng định `ALLOWED_LIB_VALUE_CYCLES.size === 0`, `ALLOWED_CROSS_FEATURE_EDGES.size === 25`, `TIME_IN_TEST_BASELINE.size === 0`).
4. **Live Stryker Smoke Run (Windows + Vitest 4.1.12)**:
   - `npx stryker run -m src/lib/utils/xssProtection.ts,src/lib/core/batchGenQuota.ts` (xác nhận score `>= 80%` trên cả 2 tệp).
5. **Post-Apply Remote Supabase SQL Verification (`BypassSandbox: true`)**:
   - `npx supabase migration list` (khẳng định `20261228150000` xuất hiện ở cả cột `Local` và `Remote`).
   - `npx supabase db query --linked "SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.daily_message_counts'::regclass;"` (xác nhận tồn tại `PRIMARY KEY (user_id, date)` và `daily_message_counts_count_non_negative_check CHECK (((count IS NOT NULL) AND (count >= 0)))`).
   - `npx supabase db query --linked "SELECT proname, prosecdef, proconfig, has_function_privilege('service_role', oid, 'EXECUTE') AS sr_exec, has_function_privilege('authenticated', oid, 'EXECUTE') AS auth_exec, has_function_privilege('anon', oid, 'EXECUTE') AS anon_exec, has_function_privilege('PUBLIC', oid, 'EXECUTE') AS pub_exec FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('try_consume_daily_message_quota', 'release_daily_message_quota');"` (xác nhận `prosecdef = true`, `proconfig = {search_path=public, pg_temp}`, `sr_exec = true`, `auth_exec = false`, `anon_exec = false`, `pub_exec = false`).
   - Kiểm tra ngữ nghĩa SQL sống không để lại rác trong giao dịch `ROLLBACK`:
     `npx supabase db query --linked "BEGIN; SELECT * FROM public.try_consume_daily_message_quota('__probe_p1__@vikini.invalid', DATE '2099-01-01', 0); SELECT * FROM public.try_consume_daily_message_quota('__probe_p1__@vikini.invalid', DATE '2099-01-01', 1); SELECT * FROM public.try_consume_daily_message_quota('__probe_p1__@vikini.invalid', DATE '2099-01-01', 1); SELECT public.release_daily_message_quota('__probe_p1__@vikini.invalid', DATE '2099-01-01'); SELECT public.release_daily_message_quota('__probe_p1__@vikini.invalid', DATE '2099-01-01'); ROLLBACK;"`
     (Kỳ vọng lần lượt: `(f,0,0)` → `(t,1,0)` → `(f,1,0)` → `0` → `0`, và `ROLLBACK` không để lại bất kỳ hàng nào trên DB production!).

#### 9.2 Negative Probes (Chứng minh chống vượt rào & không hồi quy)

- **NP-01 (Compile-Time Brand Bypass)**: Trong `brandedTypes.test.ts`, các lệnh gọi có chú thích `@ts-expect-error` truyền `string` thô vào hàm yêu cầu `CanonicalUserId`/`EncryptedText`/`ValidatedSafeUrl` và `number` thô vào `PositiveInt` phải bị `tsc --noEmit` bắt lỗi (nếu brand bị gãy, `@ts-expect-error` tự báo unused directive fail build).
- **NP-02 (Zero-Limit, `MAX_INT4` & Negative-Count Guard)**: Probe SQL `p_limit = 0` trên hàng rỗng trả `(false, 0, 0)` và không chèn hàng; `release_daily_message_quota` gọi lặp trên hàng `count = 0` trả `0` và không vi phạm `CHECK (count IS NOT NULL AND count >= 0)`; `tryConsumeDailyMessageQuota` từ chối fail-closed khi `daily_message_limit > 2147483647` và `releaseDailyMessageQuota` ném `ValidationError` cho ngày không có thật (`"2026-02-31"`).
- **NP-03 (Pre-Stream Failure Refund & Single-Flight Concurrency)**: Trong `chat-stream/route.test.ts` và `streamQuotaGuard.server.test.ts`, khi `handleChatStreamCore` ném lỗi hoặc trả `400`/`499`/`500`, hoặc khi Novelcrafter stream lỗi trước `onFirstModelOutput`, hàm `release()` bắt buộc được gọi đúng 1 lần và mọi lời gọi đồng thời `Promise.all([release(), release()])` cùng đợi RPC hoàn tất trước khi resolve.
- **NP-04 (Stryker Report Cleanliness)**: Sau khi chạy `npx stryker run -m src/lib/utils/xssProtection.ts,src/lib/core/batchGenQuota.ts` (khi `reports/mutation/mutation.html` vẫn tồn tại trên đĩa), chạy full verification gate:
  `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=260`
  phải pass `0` lỗi và `git status --short` không liệt kê `reports/`, `stryker-tmp/`, hay `.stryker-tmp/`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản đối kháng (Adversarial Timeline)                                                                                                                                                                                                                                                                                          | Mức độ     | Biện pháp kiểm soát kỹ thuật (Technical Controls)                                                                                                                                                                                                                                                                                                                                                 |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **R1 — Đua chèn đồng thời trên hàng rỗng khi `p_limit = 1` hoặc `p_limit = 0`**: Hai request song song cho user mới đầu ngày đều cố `INSERT` cùng lúc.                                                                                                                                                                                      | Cao        | Kiểm tra `IF p_limit IS NULL OR p_limit <= 0` trước câu `INSERT` (tuyệt đối không tạo hàng khi `limit <= 0`). Khi `p_limit >= 1`, PostgreSQL speculative insertion trên `PRIMARY KEY (user_id, date)` buộc giao dịch thứ 2 chuyển sang `ON CONFLICT DO UPDATE ... WHERE count < p_limit` và đánh giá lại trên tuple đã commit (`1 < 1` sai → từ chối).                                            |
| **R2 — Lệch ngày qua mốc nửa đêm UTC (`23:59:59Z` → `00:00:01Z`) khi hoàn trả slot**: Request đặt chỗ lúc `23:59:59Z` rồi thất bại lúc `00:00:01Z` ngày hôm sau; nếu `release()` tính lại `new Date()` sẽ trừ nhầm vào ngày mới.                                                                                                            | Trung bình | `tryConsumeDailyMessageQuota` đóng gói (closure) đúng chuỗi `consumedDate` tại thời điểm đặt chỗ và truyền vào `releaseDailyMessageQuota(canonicalUserId, consumedDate)`. Kiểm chứng bằng fake timers trong `TC-AQ-04`.                                                                                                                                                                           |
| **R3 — Tiến trình server crash đột ngột (`SIGKILL`/OOM) trước khi `release()` chạy**: Lượt đã trừ trước khi phát token đầu không được hoàn trả.                                                                                                                                                                                             | Thấp       | Chủ đích thiết kế **fail-safe bảo vệ hạn mức** (tối đa mất 1 lượt của ngày hôm đó thay vì mở lỗ hổng bypass vô hạn). Mọi lỗi JS/AppError/abort thông thường đều gọi `release()` trong `catch`/`finally`.                                                                                                                                                                                          |
| **R4 — Lỗi `DbPushMissingLocalError` khi đẩy migration lên Supabase remote**: Lịch sử migration cũ trên remote có phiên bản không còn tệp cục bộ.                                                                                                                                                                                           | Trung bình | Tuân thủ đúng `.agents/skills/database-migration/SKILL.md` §6.3: áp dụng duy nhất tệp mới bằng `npx supabase db query --linked -f supabase/migrations/20261228150000_atomic_daily_message_quota.sql` rồi `npx supabase migration repair --status applied 20261228150000 --linked` (cấm `--include-all` và `--status reverted`).                                                                   |
| **R5 — Thư mục tạm `stryker-tmp` / `.stryker-tmp` hoặc `reports/` gây lỗi Windows globbing / `EBUSY` / fail `tsc` & `eslint`**: Thư mục ẩn `.stryker-tmp` có thể bị Vitest 4 `tinyglobby` bỏ qua trên Windows, concurrency cao dễ gặp NTFS `EBUSY`, và báo cáo HTML/JS ở `reports/` sẽ bị `tsconfig.json` (`**/*.js`) hoặc `eslint .` quét. | Trung bình | Cấu hình sẵn `tempDirName: "stryker-tmp"`, `concurrency: 2`, `cleanTempDir: "always"` trong `stryker.config.mjs`; loại trừ đồng bộ `reports`, `stryker-tmp`, và `.stryker-tmp` ở cả 4 tệp `.gitignore`, `tsconfig.json`, `eslint.config.mjs`, và `vitest.config.ts` (dạng root-relative `"stryker-tmp/**"`, `".stryker-tmp/**"`, `"reports/**"`). Giới hạn phạm vi P1.1 rõ ràng vào `src/lib/**`. |
| **R6 — Rò rỉ `zod` vào client bundle hoặc gãy mock test khi thêm Branded Types**: Nhập `brandedTypes.ts` từ `xssProtection.ts` sẽ kéo `zod` vào 8 client components; đổi kiểu trả về `getUserId()` làm gãy mock `string` ở `requireApprovedUser.test.ts`.                                                                                   | Trung bình | Giữ chiều phụ thuộc `brandedTypes.ts` → `xssProtection.ts` (0 KB tăng cho client); giữ `ApprovedUser.userId: string` và `decryptText(string)`; cập nhật chính xác 2 dòng mock ở `requireApprovedUser.test.ts` (Loại B) và chạy full `npm run type-check; npm run test:run`.                                                                                                                       |
| **R7 — `docs/CHANGELOG.md` vượt trần `35,000` bytes**: File hiện đạt `32,493` bytes; thêm mục P1 sẽ tiệm cận trần và có nguy cơ fail `verify-docs.mjs`.                                                                                                                                                                                     | Thấp       | Xoay vòng 5 mục `2026-12-23` cuối (`docs/CHANGELOG.md:92-118`) sang `docs/archive/CHANGELOG-legacy.md` trước khi thêm mục `2026-12-28`, xác minh tổng `260` tiêu đề qua `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=260`.                                                                                                                                                |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: Gemini 4 Neon (High)]

- **Verification Command**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-28-p1-stryker-branded-types-and-atomic-daily-quota-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes`, `INVARIANTS PASS`.
- **Docs & Test Spot-Checks**: `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`CHANGELOG.md`: `32,493` bytes, `19` headings; `CHANGELOG-legacy.md`: `240` headings; total `259`); `[CMD]` `npx.cmd vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot` → `149/149 passed`; `[CMD]` `git grep` xác minh toàn bộ caller của `getUserId`, `encryptText`, `decryptText`, `resolveSafeUrl`, `daily_message_limit`, `checkDailyMessageLimit`, `incrementDailyMessageCount`, và `reserveNovelcrafterStreamQuota`.
- **Prior Findings Check**: Audit Run 1 — chưa có findings trước đó.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                                                                                          | Bằng chứng                  | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| :-- | :--------------- | :-------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/core/limits.ts:144-177`; `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:152-182`; `src/app/api/admin/rank-configs/route.ts:92-123`                                                                                             | `[SRC]` + `[ADV]`           | **Lỗ hổng đồng thời `release()` + thiếu hợp đồng `releaseDailyMessageQuota()` + thiếu chặn trần `MAX_INT4`**: (a) Mã hiện tại `streamQuotaGuard.server.ts:152-165` cache `releasePromise` để mọi lời gọi đồng thời đều đợi chung 1 promise hoàn trả, nhưng Plan §6.3 đổi sang cờ boolean `let released = false` ở cả `quota.release()` (`limits.ts`) lẫn `releaseReservation()` (`streamQuotaGuard.server.ts`). Khi gọi đồng thời `Promise.all([quota.release(), quota.release()])` (đúng kịch bản `TC-AQ-04`!), lời gọi #2/#3 thấy `released === true` và resolve **trước** khi RPC Postgres hoàn tất → retry ngay lập tức có thể nhận `429` giả. **Khắc phục**: Dùng single-flight `let releasePromise: Promise<void>                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | null = null`ở cả hai nơi. (b) Hàm export`releaseDailyMessageQuota(userId, utcDate?)`chưa quy định`requires`/`ensures`trực tiếp: cần nêu rõ`parseCanonicalUserId(userId)`, kiểm tra `utcDate`đúng ngày lịch`YYYY-MM-DD`(ném`ValidationError`nếu sai như`"2026-99-99"`), xác thực kết quả nguyên không âm từ RPC, và hành vi lỗi (ném `ServiceUnavailableError`khi DB/payload lỗi để caller trực tiếp fail-closed, còn`quota.release()`bọc`catch`+`limitsLogger.error`). (c) `tryConsumeDailyMessageQuota`bước 4 mới chặn`daily_message_limit < 0`mà chưa chặn`> 2147483647` (`MAX_INT4`tại`rank-configs/route.ts:92,119`), khiến giá trị hỏng vượt INT4 bị đẩy xuống Postgres gây lỗi `22003`. |
| 2   | `DEFECT`         | `[MAJOR]` | `vitest.config.ts:6-12`; `tsconfig.json:24-35`; `eslint.config.mjs:154-168`; `.gitignore:1-70`                                                                                                                                                     | `[SRC]` + `[CMD]` + `[URL]` | **Lỗi dot-directory StrykerJS + Vitest 4 trên Windows & lời hứa sai về `.agents/scripts/**`**: (a) Theo tài liệu StrykerJS (`stryker-mutator.io` `tempDirName`/`vitest-runner`) trên Windows, `tempDirName: ".stryker-tmp"` tạo thư mục ẩn bắt đầu bằng dấu chấm khiến glob của Vitest/Vite thường bỏ qua sandbox (`0 tests found`); Plan §10 R5 tự nhận rủi ro này nhưng §5/§6.1 vẫn cấu hình `.stryker-tmp`, thiếu `stryker-tmp`trong 4 tệp exclude, và thiếu giới hạn`concurrency`cho Windows NTFS (dễ gặp`EBUSY`). **Khắc phục**: Đặt sẵn `tempDirName: "stryker-tmp"`và`concurrency: 2`(hoặc chặn tối đa 4) trong`stryker.config.mjs`, đồng thời loại trừ cả `stryker-tmp`lẫn`.stryker-tmp`và`reports`(dạng root-relative`"stryker-tmp/**"`trong`vitest.config.ts`, không dùng `"**/stryker-tmp/**"`) ở cả 4 tệp. (b) `vitest.config.ts:6-12`không khai báo`test.include`và`[URL]` Vitest 4 (`tinyglobby`) bỏ qua mọi thư mục chấm như `.agents/` theo mặc định (`[CMD]` `git grep`xác nhận không có cấu hình`.agents`trong`vitest.config.ts`/`package.json`). Do đó cam kết ở §1/§3/§6.1 rằng `npx stryker run -m .agents/scripts/code-freeze-guard.js`chạy được với`vitest: { configFile: "vitest.config.ts", related: true }` sẽ tìm thấy **0 test** (`NoCoverage` 0%). **Khắc phục**: Giới hạn phạm vi P1.1 & `docs/README.md` rõ ràng vào `src/lib/**`(đưa`.agents/scripts/**`vào Out of Scope), hoặc cung cấp cấu hình Vitest riêng có`include: [".agents/scripts/**/\*.test.ts"]` đã kiểm chứng. |
| 3   | `DEFECT`         | `[MAJOR]` | `src/lib/core/encryption.ts:79-149`; `src/lib/core/batchGenQuota.ts:154-286`                                                                                                                                                                       | `[SRC]` + `[ADV]`           | **Lỗ hổng phòng thủ runtime ở `decryptEncryptedText`, vị trí mơ hồ của `parseCanonicalUserId` ở `batchGenQuota.ts` & thiếu negative probe cho non-canonical guard**: (a) `encryption.ts:144-149` vẫn giữ nhánh tương thích trả plaintext nguyên vẹn (kèm `warn`) khi chuỗi không có `:` và trả `""` nếu `typeof window !== "undefined"` hoặc rỗng. Nếu `decryptEncryptedText(ciphertext: EncryptedText)` chỉ uỷ quyền thẳng sang `decryptText(ciphertext)` mà không gọi `parseEncryptedText(ciphertext)` (và chặn client-side), lời gọi bị ép kiểu ở runtime (`"plain" as EncryptedText`) vẫn rò plaintext, trái với hợp đồng chặt ở `TC-BT-03`. (b) Plan §6.2 để mở vị trí `parseCanonicalUserId(userId)` trong `batchGenQuota.ts` ("trước `batchSize === 1` **hoặc** trước khi lập key"): nếu đặt sau nhánh `batchSize === 1`, `tryClaimBatchGenSlot("   ", "basic", 1)` sẽ trả `{ claimed: true }` thay vì ném `ValidationError` (`TC-BT-05`). Ngoài ra `incrementBatchGenUsage(userId, batchSize)` (`batchGenQuota.ts:268-286`) dùng chung khóa `batch-gen:${userId}:${today}:${batchSize}` nhưng chưa được yêu cầu canonicalize `userId` (và chặn `isPositiveInt(batchSize)`), gây nguy cơ lệch khóa giữa hai hàm. (c) `TC-BT-02`/`TC-BT-04` chưa có negative probe khẳng định `isCanonicalUserId("Alice@X.com") === false`, `isCanonicalUserId(" alice@x.com ") === false`, `isValidatedSafeUrl(" https://example.com ") === false` để bắt lỗi triển khai ngây thơ bằng `Schema.safeParse(v).success`. |
| 4   | `DEFECT`         | `[MINOR]` | `docs/database-schema.md:368-375`; `src/types/database.types.ts:158-173`                                                                                                                                                                           | `[SRC]` + `[ADV]`           | **Chữa lành `NULL` & khóa phạm vi bảng cho `pg_constraint` trong SQL migration**: Trong PostgreSQL, `CHECK (count >= 0)` vẫn cho qua giá trị `NULL` (`UNKNOWN`), và `UPDATE ... SET count = 0 WHERE count < 0` sẽ bỏ sót dòng `count IS NULL` nếu tồn tại dữ liệu cũ. Nên dùng `WHERE count IS NULL OR count < 0`, đổi kiểm tra `IF NOT EXISTS` sang lọc thêm `conrelid = 'public.daily_message_counts'::regclass`, và đặt `CHECK (count IS NOT NULL AND count >= 0)` (hoặc xác nhận `attnotnull` trong probe hậu kiểm).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/route.ts:68-107`; `src/app/api/chat-stream/chatStreamCore.ts:107-155,628-643`; `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:242-263`; `src/lib/features/novelcrafter/workshopChat.server.ts:218-235` | `[SRC]` + `[URL]`           | **Xác nhận an toàn `READ COMMITTED` SQL, thứ tự guard `/api/chat-stream` & bỏ Redis `nc-stream-inflight`**: (a) Trong PostgreSQL `READ COMMITTED`, `INSERT ... ON CONFLICT (user_id, date) DO UPDATE ... WHERE COALESCE(count, 0) < p_limit RETURNING count` dùng speculative insertion trên PK `(user_id, date)` nên chặn sạch race đồng thời ngay cả khi hàng rỗng + `p_limit = 1`; rẽ nhánh sớm khi `p_limit <= 0` ngăn chèn `count = 1`. Không có hạng nào dùng `-1` cho `daily_message_limit` (`rank-configs/route.ts:114-123` + `git grep daily_message_limit`). (b) Cả `novelcrafterStreamRunner.server.ts:242-263`, `workshopChat.server.ts:218-235`, lẫn `codex-extract/route.ts:95-107` đều gọi `await onStreamComplete` / `releaseReservation()` trong `finally`, và `streamQuotaGuard` cũ chỉ dùng Redis để bù cửa sổ in-flight (không có trần concurrency riêng), nên chuyển sang Atomic PostgreSQL Reserve-Then-Refund khóa sạch race chéo bề mặt mà không vỡ 3 route Novelcrafter hay BYOK bypass. (c) `/api/chat-stream` không có BYOK bypass cho text chat (`chatStreamCore.ts:276-288`) và trước đây cũng tính lượt ngay khi `response.ok`, nên Reserve trước + `release()` khi throw hoặc `!response.ok` giữ nguyên ngữ nghĩa tính lượt đồng thời đóng lỗ hổng TOCTOU.                                                                                                                                                                                                                    |
| 6   | `RISK_DISMISSED` | `[MINOR]` | `tests/architecture/fitness.test.ts:32-348`; `src/lib/utils/xssProtection.ts:1-80`; `src/lib/features/auth/requireApprovedUser.test.ts:27,75`; `docs/CHANGELOG.md:92-118`                                                                          | `[SRC]` + `[CMD]`           | **Xác nhận ranh giới `AF-01..AF-07`, bundle client, blast-radius caller & toán xoay vòng CHANGELOG**: (a) `errors.ts` và `xssProtection.ts` là module lá 0 import; `brandedTypes.ts` chỉ phụ thuộc 1 chiều xuống chúng nên giữ `0` chu trình (`AF-05`), `25` cạnh cross-feature (`AF-06`), `0` rò `.server` (`AF-02`), và `0 KB` `zod` vào 8 client components. (b) `git grep` toàn bộ `src/` xác nhận chỉ `requireApprovedUser.test.ts:27,75` cần đồng bộ mock cho `getUserId(): Promise<CanonicalUserId>` (đã khai báo tại §5); toàn bộ caller của `encryptText`/`decryptText`/`resolveSafeUrl` tương thích. (c) `docs/CHANGELOG.md:92-118` chứa chính xác 5 mục `2026-12-23` (`19 - 5 + 1 = 15`, `240 + 5 = 245`, tổng `260`, `< 35,000` bytes).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: **PASS WITH FIXES (`F-03`)** — Sau khi chốt vị trí `parseCanonicalUserId` trong `batchGenQuota.ts` và thêm phòng thủ runtime ở `decryptEncryptedText`, `tsc --noEmit` và `requireApprovedUser.test.ts` biên dịch sạch; `@stryker-mutator/*@10.3.0` tương thích Vitest `4.1.12` + Node `24/26`, nhưng phải sửa `F-02` (`tempDirName: "stryker-tmp"` + bỏ/sửa cam kết `.agents/scripts/**`) để không fail dry-run Windows.
- **S2 (Lifecycle & Concurrency)**: **FAIL (`F-01`)** — Cờ boolean `let released = false` trong `quota.release()` và `releaseReservation()` gây premature resolution khi gọi đồng thời (`Promise.all`); phải chuyển sang single-flight `releasePromise` cache trước khi phê duyệt.
- **S3 (Database & Migration)**: **PASS WITH MINOR (`F-04`)** — `INSERT ... ON CONFLICT DO UPDATE ... WHERE count < p_limit` an toàn dưới `READ COMMITTED`, `SECURITY DEFINER` + `SET search_path = public, pg_temp` + `REVOKE ALL` / `GRANT EXECUTE TO service_role` chuẩn `database-migration/SKILL.md`, chỉ cần bổ sung chữa lành `count IS NULL` và bảng-scoped `conrelid` trong `pg_constraint`.
- **S4 (State & Cache)**: **PASS (`F-05`)** — Closure `consumedDate` khóa đúng ngày UTC qua mốc nửa đêm `23:59:59Z → 00:00:01Z`; xóa Redis `nc-stream-inflight` loại bỏ drift giữa `/api/chat-stream` và `/api/novelcrafter/*`.
- **S5 (Security & Boundaries)**: **PASS WITH FIXES (`F-01`, `F-03`)** — `AF-01..AF-07` an toàn, RLS `service_role`-only giữ nguyên, nhưng cần chốt phòng thủ runtime `parseEncryptedText` trong `decryptEncryptedText`, chặn `MAX_INT4` trong `tryConsumeDailyMessageQuota`, và quy định hợp đồng validation/lỗi của `releaseDailyMessageQuota`.
- **S6 (Caps & Governance)**: **PASS** — Không sửa `.agents/**` hay `AGENTS.md`; kế hoạch khai báo đầy đủ guarded files cho V3.1 Plan Scope Guard (cần nhớ giữ nguyên/tăng số `expect()` ở các test Loại C để qua `assessTestIntegrity`); `docs/CHANGELOG.md` xoay vòng giữ `< 35,000` bytes và tổng `260` tiêu đề.

**Kết luận Audit Run 1**: Phát hiện **0 `[BLOCKER]`**, **3 `[MAJOR]`** (`F-01`, `F-02`, `F-03`), và **1 `[MINOR]`** (`F-04`). Yêu cầu `@planner` cập nhật `## Technical Plan` (Revision 2) để xử lý dứt điểm `F-01..F-03` (và khuyến nghị áp dụng `F-04`) trước khi gửi lại cho Audit Run 2 (và sau đó qua **Independent Critic Pass** vì `CRITIC_REQUIRED yes`).

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: Gemini 4 Neon (High)]

- **Verification Command**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-28-p1-stryker-branded-types-and-atomic-daily-quota-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes`, `INVARIANTS PASS`, `CRITIC_FLOOR 6 findings`.
- **Additional Live Source Checks**: `[CMD]` `git grep -n "tryClaimBatchGenSlot\|incrementBatchGenUsage" src/` xác nhận 100% caller hiện hữu (`src/app/api/generate-image/route.ts:197`, `src/app/api/generate-image/route.test.ts:137-2463`, `src/lib/core/batchGenQuota.test.ts:48-441`) tương thích với `parseCanonicalUserId` + `parsePositiveInt`; `[CMD]` `git grep -n "\.agents" src/ tests/` xác nhận 0 import `.agents` từ mã nguồn hay test `src/`/`tests/`; `[SRC]` `tests/setup.ts:1-86` không bị ảnh hưởng bởi `stryker.config.mjs` `ignorePatterns`.
- **Prior Findings Check**:
  - `F-01 [MAJOR]` (single-flight `releasePromise`, hợp đồng `releaseDailyMessageQuota`, trần `MAX_INT4`): **`ĐÃ SỬA`** — Plan §6.3, §8.1, `TC-AQ-02..04`, `TC-NC-01` đã áp dụng single-flight `let releasePromise: Promise<void> | null = null` ở cả `limits.ts` lẫn `streamQuotaGuard.server.ts`, quy định rõ validation `CanonicalUserId` + lịch UTC thật `YYYY-MM-DD` (chặn `"2026-02-31"`) + fail-closed `ServiceUnavailableError` cho `releaseDailyMessageQuota`, và chặn `limits.daily_message_limit > MAX_INT4` (`2_147_483_647`).
  - `F-02 [MAJOR]` (Windows `tempDirName` / `concurrency` & phạm vi `.agents/scripts/**`): **`ĐÃ SỬA`** — Plan §1, §3, §5, §6.1, §7, §8.1, §10 R5 đã chuyển sang `tempDirName: "stryker-tmp"`, `concurrency: 2`, loại trừ đồng bộ `stryker-tmp` + `.stryker-tmp` + `reports` dạng root-relative trên cả 4 tệp (`.gitignore`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`), và đưa `.agents/scripts/**` rõ ràng vào Out of Scope.
  - `F-03 [MAJOR]` (`decryptEncryptedText` runtime defense, vị trí `parseCanonicalUserId` ở `batchGenQuota.ts`, non-canonical guard negative probes): **`ĐÃ SỬA`** — Plan §5, §6.2, §7 Step 2, §8.1, `TC-BT-02..05` đã chặn client-side + gọi `parseEncryptedText(ciphertext)` trước `decryptText`, chốt vị trí duy nhất `isPositiveInt(batchSize)` → `parseCanonicalUserId(userId)` → `batchSize === 1` kèm canonicalize `incrementBatchGenUsage`, và thêm negative probes cho `isCanonicalUserId`/`isValidatedSafeUrl`.
  - `F-04 [MINOR]` (SQL `count IS NULL` healing & table-scoped `pg_constraint`): **`ĐÃ SỬA`** — Plan §1, §5, §6.3, §7 Step 3, §9.1 đã chữa lành `WHERE count IS NULL OR count < 0`, khóa phạm vi `conrelid = 'public.daily_message_counts'::regclass`, và đặt `CHECK (count IS NOT NULL AND count >= 0)`.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                            | Bằng chứng        | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :-- | :--------------- | :-------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/batchGenQuota.ts:152-286`; `src/lib/core/batchGenQuota.test.ts:48-441`; `src/app/api/generate-image/route.ts:197`; `src/app/api/generate-image/route.test.ts:137-2463` | `[SRC]` + `[CMD]` | **Không phát sinh hồi quy caller khi siết `parseCanonicalUserId` & `parsePositiveInt` trong `batchGenQuota.ts`**: `git grep` xác nhận toàn bộ bài test trong `batchGenQuota.test.ts:48-441` đều truyền `userId` không rỗng hợp lệ (`"user-1"`, `"u-prop"`, v.v.), `generate-image/route.ts:197` nhận `userId` từ `requireApprovedUser()`, `generate-image/route.test.ts:137,144` mock cả hai hàm, và `incrementBatchGenUsage` không có production caller nào truyền input không hợp lệ. Thứ tự `isPositiveInt(batchSize)` → `parseCanonicalUserId(userId)` → `batchSize === 1` giữ nguyên mã `INVALID_BATCH_SIZE` cho mọi test PBT hiện có đồng thời chặn `userId` rỗng nhất quán ở `TC-BT-05`. |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/limits.ts:144-177`; `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:152-182`; `src/app/api/admin/rank-configs/route.ts:92,114-123`                           | `[SRC]` + `[ADV]` | **Xác minh single-flight `releasePromise`, kiểm tra ngày lịch UTC & ngưỡng `MAX_INT4`**: Mô phỏng các kịch bản xen kẽ trên `streamQuotaGuard.server.ts` (`onFirstModelOutput` → `releaseReservation`; `Promise.all([releaseReservation(), releaseReservation()])`; `releaseReservation` đang chạy rồi `onFirstModelOutput` kích hoạt muộn) đều nhất quán 100%, không premature-resolve và không double-decrement. Kiểm tra round-trip `new Date(\`${utcDate}T00:00:00.000Z\`).toISOString().slice(0, 10) === utcDate` chặn đúng ngày ảo (`"2026-02-31"`, `"2026-02-29"`) và chấp nhận năm nhuận (`"2024-02-29"`). Chặn `> 2_147_483_647`khớp chặt`MAX_INT4`tại`rank-configs/route.ts:92,119`.   |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `vitest.config.ts:6-12`; `tests/setup.ts:1-86`; `tsconfig.json:24-35`; `eslint.config.mjs:154-168`; `.gitignore:1-70`                                                                | `[SRC]` + `[CMD]` | **Xác minh an toàn sandbox `stryker-tmp` & `ignorePatterns` trên Windows**: `git grep "\.agents" src/ tests/` xác nhận 0 file code/test nào dưới `src/` hay `tests/` import `.agents/`, và `tests/setup.ts` không phụ thuộc thư mục nào trong `ignorePatterns`. Dùng glob gốc tương đối `"stryker-tmp/**"`, `".stryker-tmp/**"`, `"reports/**"` trong `vitest.config.ts` giúp `npm run test:run` ở gốc bỏ qua sandbox/report mà Vitest chạy bên trong `stryker-tmp/sandbox-*` không tự loại trừ bài test của chính mình.                                                                                                                                                                        |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/encryption.ts:54-149`; `docs/database-schema.md:368-375`; `src/types/database.types.ts:158-173`                                                                        | `[SRC]` + `[ADV]` | **Xác minh phòng thủ runtime `decryptEncryptedText` & idempotency SQL migration**: `decryptEncryptedText` chặn `typeof window !== "undefined"` và xác thực `parseEncryptedText(ciphertext)` trước `decryptText`, triệt tiêu nguy cơ rơi vào nhánh fallback plaintext ở `encryption.ts:146-149` ngay cả khi ép kiểu. Migration chữa lành `count IS NULL OR count < 0` trước khi gắn `CHECK (count IS NOT NULL AND count >= 0)` khóa theo `conrelid`, an toàn tuyệt đối khi chạy lại nhiều lần.                                                                                                                                                                                                   |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: **PASS** — Toàn bộ nominal types, `requireApprovedUser.test.ts` (Loại B), `batchGenQuota.ts`, và `stryker.config.mjs` (`stryker-tmp`, `concurrency: 2`, phạm vi `src/lib/**`) nhất quán, biên dịch và chạy sạch trên Windows + Vitest 4.1.12.
- **S2 (Lifecycle & Concurrency)**: **PASS** — Cả `quota.release()` lẫn `releaseReservation()` dùng single-flight `releasePromise` cache; mọi lời gọi đồng thời đều chờ chung 1 RPC duy nhất hoàn tất mà không reset khi lỗi.
- **S3 (Database & Migration)**: **PASS** — Chữa lành `NULL`/âm, `CHECK (count IS NOT NULL AND count >= 0)` khóa theo `conrelid`, `READ COMMITTED` atomic `INSERT ... ON CONFLICT DO UPDATE ... WHERE COALESCE(count, 0) < p_limit`, `SECURITY DEFINER` + `SET search_path = public, pg_temp` + chỉ `service_role`, và tuân thủ `database-migration/SKILL.md` §6 (`--linked`, không `--include-all`/`--status reverted`).
- **S4 (State & Cache)**: **PASS** — `consumedDate` khóa chặt mốc ngày UTC qua nửa đêm; bỏ Redis `nc-stream-inflight` loại bỏ race chéo giữa `/api/chat-stream` và `/api/novelcrafter/*`.
- **S5 (Security & Boundaries)**: **PASS** — `AF-01..AF-07` an toàn, 0 KB `zod` rò client, `decryptEncryptedText` chặn plaintext fallback ở runtime, `MAX_INT4` và calendar date validation khép kín.
- **S6 (Caps & Governance)**: **PASS** — Không sửa `.agents/**` hay `AGENTS.md`; toàn bộ guarded files khai báo đủ cho V3.1 Plan Scope Guard; các test Loại C giữ nguyên/tăng `expect()`; `docs/CHANGELOG.md` xoay vòng đúng `260` tiêu đề và `< 35,000` bytes.

**Kết luận Audit Run 2 (Primary Review)**: Toàn bộ `F-01..F-04` từ Audit Run 1 đã được sửa dứt điểm (`0 [BLOCKER]`, `0 [MAJOR]`, `0 [MINOR]` tồn đọng). Do kế hoạch là Tier 2 (`CRITIC_REQUIRED yes`), chuyển trạng thái sang `Awaiting Critic` để thực hiện **Independent Critic Pass** trên phiên fresh zero-history.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

[REVIEWER_MODEL: Gemini 4 Neon (High)] (critic)

CRITIC_VERDICT: AGREE

- **Verification Command**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-28-p1-stryker-branded-types-and-atomic-daily-quota-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes`, `[PASS] INVARIANTS`, `[PASS] CRITIC_FLOOR`.
- **Independent Live Checks**:
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`docs/CHANGELOG.md`: `32,493` bytes, `19` headings; `docs/archive/CHANGELOG-legacy.md`: `240` headings; total `259`, xác nhận xoay vòng 5 mục `2026-12-23` + thêm 1 mục `2026-12-28` cho tổng chính xác `260` và `< 35,000` bytes).
  - `[CMD]` `git grep` độc lập toàn bộ caller của `getUserId`, `getUserSession`, `checkDailyMessageLimit`, `incrementDailyMessageCount`, `getDailyMessageCount`, `encryptText`, `decryptText`, `resolveSafeUrl`, `reserveNovelcrafterStreamQuota`, `resetLocalInFlightQuotaForTests`, `nc-stream-inflight`, `daily_message_counts`, và `daily_message_limit` trên `src/` & `tests/`.
  - `[CMD]` Kiểm chứng trực tiếp `extractDeclaredFiles()` (`37` tệp) & `extractGuardedDeclaredFiles()` (`22` tệp guarded: `test_infra`, `protected_infra`, `test_file`, `sensitive_server`, `auth_proxy`, `migration`) khớp `100%` phạm vi V3.1 Plan Scope Guard.
  - `[CMD]` + `[SRC]` Kiểm chứng sống `zod@4.6.7` (`node_modules/zod/v4/classic/{schemas,parse}.d.ts`), `vitest@4.1.12`, `supabase@2.118.0`, và `[URL]` StrykerJS v10 `@stryker-mutator/vitest-runner` hỗ trợ Vitest v4/v4.1 (`#5360`, `#5928`) + `tempDirName: "stryker-tmp"` trên Windows.
- **Prior Findings Check**: Xác minh độc lập toàn bộ `F-01..F-04` từ Audit Run 1 đã **`ĐÃ SỬA`** đầy đủ trong `## Technical Plan` (Revision 2). Không phát hiện `[BLOCKER]` hay `[MAJOR]` mới; ghi nhận 2 lưu ý `[MINOR]` phi-chặn cho bước triển khai.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                                                                                                                                                                                                | Bằng chứng                  | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| :-- | :--------------- | :-------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MINOR]` | `eslint.config.mjs:8`                                                                                                                                                                                                                                                                                                                                    | `[SRC]` + `[ADV]`           | **Cảnh báo ESLint `no-control-regex` cho hằng `CONTROL_CHAR_RE` trong bản phác thảo `brandedTypes.ts`**: `eslint.config.mjs:8` kích hoạt `js.configs.recommended`, bật mặc định rule `"no-control-regex": "error"`. Nếu triển khai y nguyên regex `/[\u0000-\u001f\u007f]/` ở mục 6.2, `npm run lint` sẽ báo lỗi. **Khuyến nghị phi-chặn**: thay regex bằng hàm thuần `hasControlChar(s)` duyệt `charCodeAt(i)` (`code <= 0x1f \|\| code === 0x7f`) — nhanh hơn và sạch ESLint không cần disable comment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2   | `DEFECT`         | `[MINOR]` | `src/lib/core/limits.ts:145-177`; `src/lib/core/batchGenQuota.ts:268-286`                                                                                                                                                                                                                                                                                | `[SRC]` + `[ADV]`           | **Hai chi tiết biên nhỏ ở `releaseDailyMessageQuota` và `incrementBatchGenUsage`**: (a) Trong `releaseDailyMessageQuota(userId, utcDate?)`, kiểm tra điều kiện `utcDate !== undefined` (thay vì truthy `if (utcDate)`) để chuỗi rỗng `""` ném `ValidationError` thay vì âm thầm hoàn trả ngày hiện tại. (b) Trong `incrementBatchGenUsage(userId, batchSize)` (`batchGenQuota.ts:268-275`), gọi `parseCanonicalUserId(userId)` và `parsePositiveInt(batchSize)` trước `const r = getRedis()` để đầu vào sai luôn ném `ValidationError` nhất quán kể cả khi Redis `null`.                                                                                                                                                                                                                                                                                                                                                                                                            |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/types/database.types.ts:158-173,860-895`; `supabase/migrations/20261012000000_rls_security_audit_cycle_2.sql:1-43`; `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:88-140`                                                                                                                                                     | `[SRC]` + `[ADV]`           | **Xác minh độc lập tính đúng đắn SQL `READ COMMITTED`, `NULL`/`MAX_INT4` & tuân thủ `database-migration/SKILL.md`**: `daily_message_counts` không có FK (`Relationships: []`) và cột `count` không trùng tên output `allowed`/`new_count`/`remaining` của `RETURNS TABLE` (0 lỗi mơ hồ PL/pgSQL). Rẽ nhánh sớm `p_limit <= 0` trước `INSERT`, speculative insert trên PK `(user_id, date)` kèm `WHERE COALESCE(count, 0) < p_limit` (chống tràn `INT4` vì `p_limit <= 2147483647`), chữa lành `count IS NULL OR count < 0` trước `CHECK (count IS NOT NULL AND count >= 0)` khóa theo `conrelid`, `SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ALL`/`GRANT EXECUTE TO service_role`, cờ `--linked` cho CLI `2.118.0` (cấm `--include-all`/`--status reverted`), và probe `BEGIN; ... ROLLBACK;` đều chặt chẽ.                                                                                                                                                      |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/route.ts:37-125`; `src/app/api/chat-stream/chatStreamCore.ts:103-160,241-243,598-643`; `src/lib/features/novelcrafter/streamQuotaGuard.server.ts:28-193`; `src/app/api/novelcrafter/stream/route.ts:75-115`; `src/app/api/novelcrafter/codex-extract/route.ts:79-111`; `src/app/api/novelcrafter/workshop-chat/route.ts:79-118` | `[SRC]` + `[ADV]`           | **Xác minh độc lập thứ tự guard `/api/chat-stream` & hợp nhất `streamQuotaGuard.server.ts`**: (a) `/api/chat-stream`: chuyển `consumeRateLimit` trước `tryConsumeDailyMessageQuota` bảo vệ Postgres khỏi burst writes và đồng bộ với 3 route Novelcrafter; mọi nhánh lỗi trong `chatStreamCore.ts` (JSON sai `400`, Zod `400`, `ephemeral` thiếu `conversationId` `400`, `assertModelAllowedForUser` throw `403`, Strata `429`/`503`, abort sớm `499`, lỗi provider `500`) đều trả `!response.ok` hoặc throw nên được `await quota.release()` hoàn trả đúng 1 lần; `regenerate`/`ephemeral` thành công `200 OK` giữ nguyên chính sách tính lượt hiện hành. (b) `streamQuotaGuard.server.ts`: giao diện `StreamQuotaReservationResult` và `resetLocalInFlightQuotaForTests` giữ nguyên `100%`, không phải sửa 3 route Novelcrafter; single-flight `releasePromise` chặn sạch premature resolve & double decrement, đồng thời bỏ Redis `nc-stream-inflight` loại bỏ race chéo bề mặt. |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/encryption.ts:54-155`; `src/lib/utils/xssProtection.ts:1-80`; `src/lib/features/auth/requireApprovedUser.test.ts:27,75`; `tests/architecture/architectureRules.ts:88-115,976-1002`                                                                                                                                                         | `[SRC]` + `[CMD]` + `[URL]` | **Xác minh độc lập Branded Types Zod v4, ranh giới `AF-01..AF-07`, bundle client & blast-radius**: `zod@4.6.7` cung cấp `.brand<"Tag">()` và `z.ZodSafeParseResult<T>` (`0` runtime overhead). Chiều phụ thuộc `brandedTypes.ts` → `utils/{errors,xssProtection}` (0-import leaves) giữ `0 KB` `zod` vào client components, `0` chu trình (`AF-05`), `25` cạnh cross-feature (`AF-06`), và `0` timer thật (`AF-07`). Regex `GCM_CIPHERTEXT_RE`/`LEGACY_CBC_CIPHERTEXT_RE` khớp `1:1` với `encryption.ts:94-137`; `decryptEncryptedText` chặn client-side + gọi `parseEncryptedText` trước `decryptText`; `requireApprovedUser.test.ts:27,75` là tệp test duy nhất trên toàn repo cần đồng bộ mock `getUserId` (đã khai báo `[MODIFY]`).                                                                                                                                                                                                                                             |
| 6   | `RISK_DISMISSED` | `[MINOR]` | `vitest.config.ts:1-31`; `tsconfig.json:24-36`; `eslint.config.mjs:154-168`; `package.json:77,109,113`; `docs/CHANGELOG.md:92-118`; `scripts/verify-docs.mjs:530-585`                                                                                                                                                                                    | `[SRC]` + `[CMD]` + `[URL]` | **Xác minh độc lập cấu hình StrykerJS Windows, exclusions, Plan Scope Guard & xoay vòng CHANGELOG**: `@stryker-mutator/*@10.3.0` hỗ trợ Vitest `4.1.12` + Node `>= 22`; `tempDirName: "stryker-tmp"`, `concurrency: 2`, `cleanTempDir: "always"`, và root-relative exclude trên 4 tệp (`.gitignore`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`; `stryker.config.mjs` đã được ignore sẵn bởi `"*.config.{js,mjs,ts}"` ở `eslint.config.mjs:164`) tránh lỗi glob/lint/EBUSY. Toàn bộ `37` tệp (`22` guarded files) khai báo đầy đủ cho V3.1 Plan Scope Guard; `docs/CHANGELOG.md:92-118` có đúng `5` mục `2026-12-23` (`19 - 5 + 1 = 15`, `240 + 5 = 245`, tổng `260`, `< 35,000` bytes).                                                                                                                                                                                                                                                                              |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Types)**: **PASS** — `zod@4.6.7` `.brand<"Tag">()` + `z.ZodSafeParseResult<T>` khớp chữ ký biên dịch; 100% caller trên toàn repo (gồm `requireApprovedUser.test.ts:27,75` Loại B) đã được đối soát; lưu ý `[MINOR]` #1 dùng `charCodeAt` thay control-char regex để qua `eslint` ngay lần đầu.
- **S2 (Lifecycle & Concurrency)**: **PASS** — Single-flight `releasePromise` trong cả `limits.ts` và `streamQuotaGuard.server.ts` đảm bảo mọi lời gọi đồng thời `Promise.all([release(), release()])` cùng đợi chung 1 RPC duy nhất, không premature resolve và không reset khi lỗi; `onFirstModelOutput()` khóa cam kết đồng bộ an toàn với mọi thứ tự xen kẽ.
- **S3 (Database & Migration)**: **PASS** — Migration transactional + idempotent, chữa lành `count IS NULL OR count < 0` trước `CHECK (count IS NOT NULL AND count >= 0)` khóa `conrelid`, `READ COMMITTED` speculative insert + `WHERE COALESCE(count, 0) < p_limit` an toàn với `p_limit = 0`, `p_limit = 1`, `MAX_INT4`, và `release` sàn `0`; tuân thủ chặt `database-migration/SKILL.md` §6 (`--linked`, `ROLLBACK` live probe).
- **S4 (State & Cache)**: **PASS** — `consumedDate` đóng gói theo UTC lúc claim chống lệch ngày qua nửa đêm; loại bỏ Redis `nc-stream-inflight` hợp nhất nguồn sự thật quota duy nhất trên PostgreSQL giữa `/api/chat-stream` và `/api/novelcrafter/*`.
- **S5 (Security & Boundaries)**: **PASS** — `SECURITY DEFINER` + `SET search_path = public, pg_temp` + chỉ `service_role`; fail-closed `503` trên lỗi DB/payload và `MAX_INT4`; `decryptEncryptedText` chặn plaintext fallback ở runtime & client-side; `AF-01..AF-07` và `0 KB` client bundle bloat được bảo toàn.
- **S6 (Caps & Governance)**: **PASS** — 0 thay đổi `.agents/**` hoặc `AGENTS.md`; `37/37` tệp (`22/22` guarded) khai báo đủ trong `## 5` cho V3.1 Plan Scope Guard; các test Loại C giữ nguyên/tăng `expect()`; xoay vòng `CHANGELOG.md` đúng toán `260` tiêu đề và `< 35,000` bytes.

**Kết luận Audit Run 3 (Independent Critic Pass)**: Đồng thuận phê duyệt (`CRITIC_VERDICT: AGREE`, **0 `[BLOCKER]`**, **0 `[MAJOR]`**, **2 `[MINOR]`** phi-chặn). Kế hoạch đạt đầy đủ điều kiện Tier 2 để chuyển `Status: Approved` và trình người dùng xác nhận thực thi.

[PLAN_APPROVED]
