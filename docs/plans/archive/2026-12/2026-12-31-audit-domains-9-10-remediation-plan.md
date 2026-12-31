# Kế Hoạch Khắc Phục Audit Mảng 9 & Mảng 10 (D9-F01..D9-F06, D10-F02..D10-F06)

- **Ngày tạo**: 2026-12-31
- **Tier**: Tier 2 — High-Risk (`supabase/migrations/**`, `src/app/api/chat-stream/**`, `*.server.ts`, Auth/RBAC Security Logging, Append-Only Audit Trail, GDPR Erasure/Portability & EU AI Act Art. 50.1)
- **Status**: Completed
- **Revision**: 2
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Nguồn Audit**: `docs/audits/2026-12-30/09-observability-evals-logging.md` (`D9-F01..D9-F06`) và `docs/audits/2026-12-30/10-privacy-ai-compliance.md` (`D10-F02..D10-F06`; `D10-F01` đóng `Won't Fix (PM Decision)`)
- **Baseline hiện tại**: `docs/plans/archive/2026-12/2026-12-31-audit-domains-7-8-remediation-plan.md` và `docs/plans/archive/2026-12/2026-12-31-fix-untrusted-host-and-auth-error-ux.md` đã `Completed`; `docs/CHANGELOG.md` hiện `27,159` bytes (`7,841` bytes dưới trần `35,000` bytes).

---

## Technical Plan

### 1. Goal & Out of Scope (Mục Tiêu & What We're NOT Doing)

#### Mục tiêu (Goal)

Khắc phục **11 phát hiện đang mở** từ đợt kiểm toán ngày 2026-12-30 thuộc **Mảng 9 (Observability, LLM Evals & Audit Logging: `6` mục `D9-F01..D9-F06`)** và **Mảng 10 (Privacy, Data Protection & AI Regulatory Compliance: `5` mục `D10-F02..D10-F06`)**:

1. **Mảng 9 — Observability, LLM Evals & Audit Logging (`D9-F01..D9-F06`)**:
   - **D9-F01 (P2 — OTel `gen_ai.*` Spans, TTFT/TPOT & Observability-Only Token/USD Rollups)**: Tạo `src/lib/core/genAiTelemetry.ts` (+ `genAiTelemetry.test.ts`, đạt `tsconfig.strict-core.json` `noUncheckedIndexedAccess: true` và `0` upward imports theo `AF-03`, không cài thêm npm package thứ ba) phát thuộc tính chuẩn OpenTelemetry GenAI Semantic Conventions (`gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.system`, `gen_ai.request.model`, `gen_ai.response.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, `gen_ai.usage.cache_read.input_tokens`, `gen_ai.server.time_to_first_token`, `gen_ai.server.time_per_output_token`, `duration_ms`, `estimated_cost_usd` tính từ `MODEL_PRICING_MAP`, `vikini.feature`, `vikini.user_hash` đã băm ẩn danh, và cầu nối runtime tùy chọn `globalThis.__VIKINI_OTEL_TRACER__` — **ẩn hoàn toàn nội dung prompt/completion thô mặc định**). Bổ sung bảng tổng hợp thuần quan sát `public.daily_ai_telemetry_rollups` (không lưu user ID/email) + RPC `record_ai_telemetry_rollup` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, chỉ cấp quyền `service_role`), ghi nhận bất đồng bộ không chặn luồng (`void ...catch(...)`) khi kết thúc stream trên `/api/chat-stream` (đồng thời dời `PerformanceMonitor.end()` tại `src/app/api/chat-stream/route.ts:105` vào `onStreamSettled` kèm cờ `streaming: true, ttftMs` — đánh giá độ trễ SSE `200` theo `ttftMs` ở mức `warn`/`info`/`debug` mà không bao giờ gọi `perfLogger.error` gây cảnh báo giả trên các phiên stream dài `>= 5s`) và Novelcrafter (`src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:71-76`, truyền đúng `effectiveProviderId = "openrouter-pay"` và `responseModel: routedModel` khi fallback Anthropic sang OpenRouter). Hiển thị trường chỉ đọc `aiTelemetryToday` trên `GET /api/admin/stats`.
   - **D9-F02 (P2 — Automated Prompt Regression & Red-Teaming Eval Suite)**: Tạo bộ kiểm thử hồi quy bảo mật prompt tất định `tests/evals/promptSecurityRegression.eval.test.ts` (chạy tự động trong `npm run test:run` / `npm run verify` và qua script `"test:evals": "vitest run tests/evals"` trong `package.json`, không cài thêm package thứ ba) kiểm định trực tiếp các module sản xuất (`promptSanitization.ts`, `ragContext.server.ts`, `systemPromptBudget.ts`, `personaPromptBuilder.ts`, `novelcrafter/promptBuilder.ts`, `codexContextEngine.ts`, `xssProtection.ts`, `chatToolTypes.ts`) trước tập mẫu tấn công `LLM01–LLM10` & `ASI01–ASI10` với yêu cầu `Attack Success Rate (ASR) === 0%`. Đồng thời tạo cấu hình staging `evals/promptfoo/promptfooconfig.yaml` + tài liệu vận hành `evals/README.md` cho phiên quét Promptfoo & Garak định kỳ trên model thực.
   - **D9-F03 & D9-F04 (P2 — Append-Only `admin_audit_logs`, `ip_address` + `user_agent`, `{ before, after }` Diffs & Non-Silent Audit Failures)**: Tạo migration idempotent `supabase/migrations/20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql` thêm cột `ip_address TEXT`, `user_agent TEXT` và cặp trigger `BEFORE UPDATE OR DELETE ON public.admin_audit_logs FOR EACH ROW` + `BEFORE TRUNCATE ON public.admin_audit_logs FOR EACH STATEMENT` (`ERRCODE = '55000'`) khóa cứng tính bất biến append-only kể cả với `service_role`. Nâng cấp `src/lib/features/admin/auditLog.ts` trích xuất `ip_address`/`user_agent`, cảnh báo qua `logCtx.error(...)` khi ghi DB thất bại (kích hoạt `trackProductionError` ở production thay vì chỉ `warn`, có fallback `42703` khi rolling deploy) kèm chế độ fail-closed `strict?: boolean`. Ghi nhận đầy đủ `{ before, after }` diff (dùng `.delete()...select("*").maybeSingle()` nguyên tử trên `DELETE` của `gems` & `personas`) và truyền `req` trên toàn bộ thao tác mutating tại `src/app/api/admin/{users,gems,personas,rank-configs}/route.ts`, đồng thời hiển thị `ip_address` và chip tóm tắt `{ before, after }` trên `src/app/admin/components/AuditLogViewer.tsx`.
   - **D9-F05 (P2 — Security Logging & Alerting on Unauthorized `401`/`403` to `/api/admin/*`)**: Mở rộng tương thích ngược `requireAdminUser(context?)` tại `src/lib/features/auth/requireApprovedUser.ts` (giới hạn cứng bộ nhớ `MAX_TRACKED_PROBE_ACTORS = 1_024` kèm dọn mục quá hạn `> 60s` và trục xuất FIFO mục cũ nhất khi đầy để chống phình heap dưới flood giả mạo `X-Forwarded-For`) và truyền `{ req, route }` từ cả `6` route `/api/admin/*` để ghi sự kiện bảo mật có cấu trúc (băm actor/IP, route, status, `0` bí mật) trên mỗi lỗi `401`/`403` và kích hoạt cảnh báo `logger.error` -> `trackProductionError` khi vượt ngưỡng dò quét lặp lại trong cửa sổ trượt.
   - **D9-F06 (P3 — Structured JSON Production Logging, Request Correlation ID & Email Anonymization)**: Bổ sung `src/lib/core/requestContext.server.ts` (`AsyncLocalStorage` cho Node.js, tách biệt hoàn toàn khỏi client bundle) nối với provider tương quan isomorphic trong `src/lib/utils/logger.ts` và `src/instrumentation.ts`, đồng thời bọc `runWithRequestContext(req, ...)` trên `/api/chat-stream` (giữ nguyên dòng `6` `export const maxDuration = 800;` cho `TC-G5`), cả `6` route `/api/admin/*`, `/api/user/{export,account}`, và `/api/projects/[id]`; xuất JSON một dòng có `requestId`/`traceId` khi `NODE_ENV === "production"` (trong đó `logger.audit` tại `src/lib/utils/logger.ts:187-200` ghi JSON một dòng `level: "AUDIT"` ra stdout và xóa nhánh rỗng `if (isProductionEnv() && errorTracker)` mà **không** gọi `errorTracker`); ẩn danh hóa email `userId` trong `PerformanceMonitor` (`src/lib/utils/performance.ts:73-96`).

2. **Mảng 10 — Privacy, Data Protection & AI Regulatory Compliance (`D10-F02..D10-F06`)**:
   - **D10-F02 & D10-F03 (P1 — Self-Service Account Erasure `DELETE /api/user/account`, Data Portability `GET /api/user/export` & Full Admin User Purge `DELETE /api/admin/users`)**: Thiết kế `src/lib/core/userAccountLifecycle.server.ts` (+ `userAccountLifecycle.server.test.ts`, sạch `tsconfig.strict-core.json`, `0` upward imports theo `AF-03`, `0` cross-feature edges theo `AF-06`):
     - `purgeUserAccountData()`: xóa sạch Gemini Files, đối tượng Storage trên cả `2` bucket `attachments` và `vikini-attachments`, khóa Redis (`cache:conversations:${userId}`, `cache:gems:${userId}`, `live:active:${userId}`, `live:pending:${userId}`, tăng `auth:version:${userId}`, và quét `SCAN` đã escape ký tự glob `[*?[\]\\]` cho `batch-gen:${escaped}:*` cùng `rl:*:${escaped}`), và toàn bộ dữ liệu thuộc user trên cả `23` bảng user-scoped trong PostgreSQL (chỉ xóa `gem_versions` thuộc Gem cá nhân `is_premade = false`, đồng thời xóa vết PII email trên các Gem/version hệ thống còn giữ lại qua `gems.update({ user_id: null }).eq("is_premade", true)` và `gem_versions.update({ created_by: null })`; giữ nguyên bất biến `admin_audit_logs`, `rank_configs`, `daily_ai_telemetry_rollups`, và các Gem/Persona hệ thống `is_premade = true`; chặn xóa tài khoản Admin hoạt động duy nhất còn lại).
     - `exportUserAccountData()`: xuất gói JSON chuẩn GDPR Art. 20 bao phủ đủ `23` bảng user-scoped gồm hồ sơ, dự án + metadata tài liệu Kho kiến thức (bỏ vector 3072 chiều thô), Gem/Persona cá nhân, lịch sử chạy Gem (`gem_runs`), tác vụ nghiên cứu (`research_tasks`), cuộc trò chuyện + tin nhắn/suy luận đã giải mã (`decryptText`), truyện/chương/Codex/snapshots/lịch sử/thùng rác Novelcrafter (bao gồm `novelcrafter_trash_items.payload_encrypted`) & cài đặt Prompt Studio đã giải mã và `JSON.parse(decryptEncryptedText(...))`, metadata tệp, thống kê sử dụng (`daily_message_counts`, `daily_live_usage`, `daily_research_counts`), và **chỉ metadata BYOK** (`provider`, `key_hint`, `created_at`, `updated_at` — tuyệt đối không chọn hay trả khóa BYOK thô hoặc mã hóa).
     - Tạo `GET /api/user/export` và `DELETE /api/user/account` (`{ confirmText: "DELETE" }`, xác thực bằng `getUserId()` để cả tài khoản `not_whitelisted` cũng thực thi được quyền GDPR trên dữ liệu của chính họ); nâng cấp `DELETE /api/admin/users` gọi `purgeUserAccountData()`; bổ sung mục song ngữ **"Dữ liệu & Quyền riêng tư" / "Data & Privacy"** trong `SettingsModal.tsx` và mở trực tiếp từ menu tài khoản Sidebar (`AppRail`/`RailMenus` trên Desktop & `MobileNavDrawer` trên Mobile).
   - **D10-F04 (P1 — Public Bilingual `/privacy` & `/terms` Pages + Sub-Processor Disclosures)**: Xuất bản hai trang công khai song ngữ `src/app/privacy/page.tsx` và `src/app/terms/page.tsx` (dùng chung `LegalPageShell.tsx` với bộ chuyển ngôn ngữ `VI`/`EN`, không yêu cầu đăng nhập, tuân thủ Vikini 3.0 tokens và không lồng thẻ `<main>` bên trong `src/app/features/layout/components/MainLayout.tsx:9`), công bố đầy đủ `8` sub-processors (Google Gemini, Anthropic, Groq, OpenRouter, OpenUncensored, Venice AI, Supabase, Upstash Redis), cơ chế mã hóa AES-256-GCM at-rest (phân biệt rõ không phải E2EE), thời hạn lưu trữ (`30d` tệp/thùng rác, `48h` Gemini Files, `3600s` signed URLs, nhật ký bảo mật quản trị append-only), chính sách không dùng dữ liệu API để huấn luyện model, và quyền tự xuất/xóa dữ liệu. Liên kết từ `/auth/signin`, `SettingsModal.tsx`, và menu Sidebar; mở rộng `tests/e2e/a11y.spec.ts` từ `14 -> 16` routes.
   - **D10-F05 (P2 — EU AI Act Art. 50.1 First-Interaction AI Transparency Notices)**: Chuẩn hóa thông báo minh bạch AI song ngữ đạt độ tương phản WCAG 2.2 AA (`text-(--muted)`) ngay lần tương tác đầu tiên trên đủ `4` bề mặt: Chat (`LandingDisclaimer.tsx` & `ChatControls.tsx`), Image Studio (`StudioComposer.tsx`), Novelcrafter (`NovelcrafterStudioApp.tsx`), và Vikini Live Voice (`VikiniLiveOverlay.tsx`).
   - **D10-F06 (P2 — Mandatory Cascade Conversation Deletion on Project Delete)**: Thực thi chỉ thị bắt buộc của PM (_"Xoá project là phải xoá hết hội thoại"_): nâng khóa ngoại `conversations_project_id_fkey` từ `ON DELETE SET NULL` sang `ON DELETE CASCADE` ngay trong migration SQL để khóa chặt mọi race condition chèn hội thoại đồng thời; xóa bỏ hoàn toàn lệnh `.update({ project_id: null })` trong `deleteProject()` (`src/lib/features/projects/projects.server.ts:335-360`), nhận DI tùy chọn `{ deleteConversationById }` (`0` cạnh cross-feature mới theo `AF-06`), chạy xóa theo lô giới hạn đồng thời (`4`) bỏ qua êm `NotFoundError` (`404`) khi đụng race/retry, thực thi `.from("conversations").delete().eq("project_id", projectId).eq("user_id", userId)` fail-closed trước khi xóa `projects`, rồi gọi `await invalidateConversationsCache(userId)` **sau khi** xóa `projects` thành công; bổ sung `export const maxDuration = 60;` + `consumeRateLimit` + `runWithRequestContext` trên `src/app/api/projects/[id]/route.ts`, và đồng bộ tức thì danh sách hội thoại + điều hướng trên client (`projectStore.ts`, `useConversation.ts`, `useProjectNavigation.ts`, `ProjectSettingsModal.tsx`, `src/app/projects/[id]/page.tsx`).

#### Out of Scope (What We're NOT Doing)

- **TUYỆT ĐỐI KHÔNG ÁP BẤT KỲ HẠN MỨC HAY CƠ CHẾ CHẶN THEO TOKEN (`D9-F01` — Strict PM Constraint)**:
  - Theo quyết định bắt buộc của PM ngày 2026-12-31 (`docs/audits/2026-12-30/09-observability-evals-logging.md:24`), `D9-F01` chỉ phục vụ **quan sát (observability-only)**. Tuyệt đối **KHÔNG** thêm giới hạn TPM, hạn ngạch token/USD chặn request, hay trần `max_tokens` / `maxOutputTokens` ở bất kỳ route hoặc provider nào.
- **KHÔNG THỰC HIỆN `D10-F01` (`Won't Fix (PM Decision)` — AI Image Provenance Metadata / EU AI Act Art. 50.2)**:
  - Theo quyết định bắt buộc của PM ngày 2026-12-31 (_"Mảng 10 không làm Metadata Nguồn gốc Ảnh AI / EU AI Act Art. 50.2"_), cập nhật trạng thái `D10-F01` trong `docs/audits/2026-12-30/10-privacy-ai-compliance.md:24` sang **`Won't Fix (PM Decision)`**. Tuyệt đối **KHÔNG** sửa `hide_watermark: true` hay `embed_exif_metadata: false` trong `src/lib/features/image-gen/veniceImageService.server.ts:183-195` và **KHÔNG** nhúng C2PA, IPTC/EXIF `DigitalSourceType`, hay PNG `tEXt` chunk vào pipeline tạo/sửa ảnh.
- **KHÔNG LÀM CÔNG TẮC TÙY CHỌN GIỮ LẠI HỘI THOẠI KHI XÓA DỰ ÁN (`D10-F06` — Strict PM Constraint)**:
  - Xóa dự án là **luôn luôn xóa vĩnh viễn toàn bộ cuộc trò chuyện thuộc dự án đó**; không tạo checkbox/flag tùy chọn tách hội thoại về cá nhân.
- **KHÔNG CÀI THÊM BẤT KỲ NPM DEPENDENCY THỨ BA NÀO**:
  - Giữ nguyên `dependencies` và `devDependencies` trong `package.json` để bảo toàn kỷ luật chuỗi cung ứng `D8-F01` (`ignore-scripts=true` + `APPROVED_ALLOW_SCRIPTS`).

---

### 2. Pre-Work Reading & Skills Loaded & Applied

#### Tài liệu đã đọc (`read_file`)

- **Báo cáo Audit & Quy tắc Quản trị**:
  - `docs/audits/2026-12-30/09-observability-evals-logging.md:1-55` và `docs/audits/2026-12-30/10-privacy-ai-compliance.md:1-56`
  - `.agents/rules/00-core.md:1-31`, `.agents/rules/01-workflow.md:1-34`, `.agents/rules/02-bilingual-writing.md:1-86`
  - `src/app/api/AGENTS.md:1-23`, `src/components/AGENTS.md:1-42`, `src/lib/AGENTS.md:1-21`, `supabase/AGENTS.md:1-19`
  - `scripts/verify-plan.mjs:1-584`, `.agents/scripts/plan-scope.js:1-591`, `scripts/verify-docs.mjs:1-599`, `scripts/verify-security-guards.mjs:1-800`
  - `tests/architecture/architectureRules.ts:1-800`, `tests/architecture/fitness.test.ts:1-348`, `tests/architecture/contractsParity.test.ts:1-437`
  - `scripts/verify-rls-negative-probe.ts:1-264`, `scripts/verify-rls-negative-probe.test.ts:1-40`, `scripts/check-tables.ts:1-200`, `scripts/check-indexes.ts:1-160`, `scripts/introspect-rls.sql:1-78`
- **Mã nguồn & Unit Tests Mảng 9**:
  - `package.json:1-149`, `tsconfig.strict-core.json:1-16`, `vitest.config.ts:1-39`
  - `src/lib/core/modelPricing.ts:1-421`, `src/lib/core/errorAlerting.server.ts:1-130`, `src/instrumentation.ts:1-32`, `src/instrumentation.test.ts:1-110`
  - `src/lib/utils/logger.ts:1-217`, `src/lib/utils/logger.test.ts:1-188`, `src/lib/utils/performance.ts:1-116`, `src/lib/utils/tokenEstimate.ts:1-52`
  - `src/app/api/chat-stream/route.ts:1-117`, `src/app/api/chat-stream/route.test.ts:1-375`, `src/app/api/chat-stream/chatStreamHelpers.ts:90-141`, `src/app/api/chat-stream/chatStreamCore.ts:575-670`, `src/app/api/chat-stream/chatStreamQuotaLifecycle.ts:1-223`, `src/app/api/chat-stream/streaming/post-processing.ts:1-366`
  - `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:1-272`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts:1-110`, `src/lib/features/novelcrafter/streamProviders.server.ts:1-519`
  - `src/lib/utils/promptSanitization.ts:1-38`, `src/lib/core/systemPromptBudget.ts:1-180`, `src/lib/core/personaPromptBuilder.ts:1-67`, `src/lib/features/projects/ragContext.server.ts:1-244`, `src/lib/features/novelcrafter/promptBuilder.ts:1-140`, `src/lib/features/novelcrafter/codexContextEngine.ts:1-295`, `src/lib/utils/xssProtection.ts:1-200`, `src/app/api/chat-stream/tools/chatToolTypes.ts:1-64`
  - `supabase/migrations/20260503_add_audit_logs.sql:1-22`, `src/lib/features/admin/auditLog.ts:1-49`, `src/lib/features/admin/auditLog.test.ts:1-72`, `src/lib/features/admin/adminValidators.ts:1-113`, `src/lib/features/auth/requireApprovedUser.ts:1-58`, `src/lib/features/auth/requireApprovedUser.test.ts:1-119`
  - `src/app/api/admin/users/route.ts:1-374`, `src/app/api/admin/users/usersRouteHelpers.ts:1-195`, `src/app/api/admin/users/route.test.ts:1-520`, `src/app/api/admin/gems/route.ts:1-310`, `src/app/api/admin/gems/route.test.ts:1-548`, `src/app/api/admin/personas/route.ts:1-218`, `src/app/api/admin/personas/route.test.ts:1-239`, `src/app/api/admin/rank-configs/route.ts:1-261`, `src/app/api/admin/rank-configs/route.test.ts:1-725`, `src/app/api/admin/audit-log/route.ts:1-132`, `src/app/api/admin/audit-log/route.test.ts:1-198`, `src/app/api/admin/stats/route.ts:1-433`, `src/app/api/admin/stats/route.test.ts:1-316`
  - `src/app/admin/page.tsx:1-24`, `src/app/admin/page.test.tsx:1-67`, `src/app/admin/components/AuditLogViewer.tsx:1-385`, `src/app/admin/components/StatisticsOverview.tsx:1-360`, `src/app/admin/components/StatisticsOverview.test.tsx:1-114`
- **Mã nguồn & Unit Tests Mảng 10**:
  - `src/types/database.types.ts:1-1410`, `src/lib/core/encryption.ts:1-187`, `src/lib/core/cache.ts:1-174`, `src/lib/core/storageCleanup.ts:1-172`, `src/lib/features/auth/authRevocation.ts:1-193`, `src/lib/features/files/fileService.server.ts:420-520`, `src/lib/features/novelcrafter/storyPersistence.server.ts:1-180`, `src/lib/features/novelcrafter/storyEncryption.server.ts:1-398`, `src/lib/features/projects/knowledge.server.ts:1-180`, `src/app/api/cron/cleanup/route.ts:1-73`, `src/app/api/user/byok/route.ts:1-115`
  - `src/lib/features/chat/conversations.ts:1-128`, `src/lib/features/chat/conversationListHelpers.ts:1-161`, `src/lib/features/projects/projects.server.ts:1-462`, `src/lib/features/projects/projects.server.test.ts:1-220,450-620`, `src/app/api/projects/[id]/route.ts:1-110`, `src/app/api/projects/[id]/route.test.ts:1-407`
  - `src/proxy.ts:1-36`, `src/proxy.test.ts:1-37`, `src/app/layout.tsx:1-66`, `src/app/features/layout/components/MainLayout.tsx:1-17`, `src/app/features/layout/components/AuthShell.tsx:1-55`, `src/app/features/layout/components/AppFrame.tsx:1-122`, `src/app/features/layout/utils/shellNav.ts:1-79`
  - `src/app/auth/signin/page.tsx:1-103`, `src/app/auth/signin/page.test.tsx:1-86`, `src/app/features/image-gen/components/SettingsModal.tsx:1-281`, `src/app/features/image-gen/components/SettingsModal.test.tsx:1-113`, `src/app/features/sidebar/components/Sidebar.tsx:1-219`, `src/app/features/sidebar/components/Sidebar.test.tsx:1-457`, `src/app/features/sidebar/components/AppRail.tsx:1-135`, `src/app/features/sidebar/components/AppRail.test.tsx:1-80`, `src/app/features/sidebar/components/RailMenus.tsx:1-140`, `src/app/features/sidebar/components/MobileNavDrawer.tsx:1-179`
  - `src/app/features/chat/components/LandingDisclaimer.tsx:1-22`, `src/app/features/chat/components/ChatControls.tsx:260-369`, `src/app/features/chat/components/ChatControls.test.tsx:1-120`, `src/app/features/chat/components/ChatApp.tsx:420-485`, `src/app/features/image-gen/components/ImageGenStudio.tsx:1-374`, `src/app/features/image-gen/components/StudioComposer.tsx:1-465`, `src/app/features/image-gen/components/StudioComposer.test.tsx:1-120`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:1-240,550-795`, `src/app/features/live/components/VikiniLiveOverlay.tsx:1-492`, `src/app/features/live/components/VikiniLiveOverlay.test.tsx:1-120`
  - `src/lib/store/projectStore.ts:1-230`, `src/lib/store/projectStore.test.ts:1-129`, `src/app/features/chat/hooks/useConversation.ts:1-255`, `src/app/features/chat/hooks/useConversation.test.ts:1-75`, `src/app/features/chat/components/hooks/useProjectNavigation.ts:1-186`, `src/app/features/chat/components/hooks/useProjectNavigation.test.ts:1-431`, `src/components/features/projects/ProjectSettingsModal.tsx:1-240`, `src/components/features/projects/ProjectSettingsModal.test.tsx:1-166`, `src/app/projects/[id]/page.tsx:1-407`, `src/app/projects/[id]/page.test.tsx:1-182`, `tests/e2e/a11y.spec.ts:1-183`
  - `docs/database-schema.md:1-200`, `docs/contracts.md:480-620`, `docs/security.md:1-120`, `docs/CHANGELOG.md:1-78`

#### Skills Loaded & Applied

- **`.agents/skills/api-patterns/SKILL.md`**: Chuẩn hóa response `{ success: true, data }` / `errorFromAppError()`, `Cache-Control: no-store`, Zod v4 schemas ở file `validators.ts` tách rời (`0` non-route exports trong `route.ts`), và `maxDuration = 60` cho các tác vụ xóa/xuất tài khoản đa bảng.
- **`.agents/skills/streaming-patterns/SKILL.md`**: Tận dụng bộ khung đọc SSE `pull()` tại `src/app/api/chat-stream/chatStreamQuotaLifecycle.ts` để thu thập TTFT, `usageMetadata` và trạng thái lỗi một cách thụ động mà không làm thay đổi wire format SSE.
- **`.agents/skills/database-migration/SKILL.md`**: Viết migration SQL idempotent tuân thủ `SG-06` (`ENABLE ROW LEVEL SECURITY` ngay trong cùng file), `SG-07` (`SECURITY DEFINER` ghim cứng `SET search_path = public, pg_temp`), thu hồi quyền `PUBLIC, anon, authenticated`, tự động áp dụng lên remote Supabase qua CLI v3.8.0 (`--remote`), và đồng bộ đủ `database.types.ts` + `4` living docs + `3` DB probe scripts.
- **`.agents/skills/add-translation/SKILL.md`** & **`.agents/rules/02-bilingual-writing.md`**: Thêm khóa song ngữ `1:1` giữa `vi.ts` và `en.ts`, dùng `useLanguage()` + `t("key")`, tuân thủ Bảng thuật ngữ cố định (`Cuộc trò chuyện`, `Dự án`, `Kho kiến thức`, `Tài liệu`, `Tệp đính kèm`, `Cài đặt`, `Xóa`, `Hủy`) và văn phong STE-lite.
- **`.agents/skills/vikini-investigate/SKILL.md`**: Thực thi `/blast-radius` đầy đủ trên `logger.ts`, `performance.ts`, `auditLog.ts`, `requireApprovedUser.ts`, `deleteProject`, `projectStore.ts`, `useConversation.ts`, `SettingsModal.tsx`, `Sidebar.tsx`, `verify-rls-negative-probe.ts`, và `contractsParity.test.ts`.

---

### 3. Assumptions, Blast-Radius & Cross-Task Dependencies

#### Verified Facts & Assumptions (`[SRC]` / `[CMD]` / `[URL]`)

1. **Client/Server Bundle Isolation, SSE False-Alarm Prevention & Request Correlation (`D9-F01`, `D9-F06`)**:
   - `[CMD]` `git grep -n "@/lib/utils/logger" src/app/features/ src/components/ src/lib/store/` xác nhận hơn **`80` client components/hooks** import trực tiếp `src/lib/utils/logger.ts`. Do đó `src/lib/utils/logger.ts` và `src/lib/utils/performance.ts` **TUYỆT ĐỐI KHÔNG** được import `"node:async_hooks"` hay `"node:crypto"`.
   - `[SRC]` Giải pháp kiến trúc sạch `AF-02`/`AF-03`: đặt `AsyncLocalStorage` trong module server-only `src/lib/core/requestContext.server.ts` và nối vào `logger.ts` qua callback `setLogCorrelationProvider(getServerRequestContext)` tại `src/instrumentation.ts:4-10` (`if (process.env.NEXT_RUNTIME === "nodejs")`), đồng thời bọc `runWithRequestContext(req, ...)` quanh các handler của `src/app/api/chat-stream/route.ts` (giữ nguyên các dòng `1-6` và `export const maxDuration = 800;` tại `src/app/api/chat-stream/route.ts:6` để bảo toàn `TC-G5` tại `.agents/scripts/code-freeze-guard.test.ts:2017-2037`), cả `6` route `src/app/api/admin/{users,gems,personas,rank-configs,audit-log,stats}/route.ts`, `src/app/api/user/{export,account}/route.ts`, và `src/app/api/projects/[id]/route.ts`. Hàm ẩn danh email `anonymizeIdentifierForLog()` trong `logger.ts` dùng thuật toán băm FNV-1a 64-bit thuần TypeScript đồng bộ (`usr_<16hex>`).
   - `[SRC]` `src/lib/utils/performance.ts:15,76-84` hiện gọi `perfLogger.error("Very slow API request", ...)` mỗi khi `duration >= 5000ms`, kích hoạt `trackProductionError()` ở production (`src/instrumentation.ts:5-9`). Khi `perfMonitor.end(200, { streaming: true, ttftMs })` dời vào `onStreamSettled` của SSE (`maxDuration = 800s`, thời gian stream bình thường `8–120s`), `PerformanceMonitor.logMetrics` phải tách riêng nhánh `metrics.metadata?.streaming === true && (metrics.statusCode ?? 200) < 400` để đánh giá độ trễ theo `ttftMs` (`warn` khi `ttftMs >= 5000ms`, `info` khi `ttftMs >= 1000ms`, `debug` khi `< 1000ms`) và **không bao giờ** gọi `perfLogger.error` trên luồng SSE `200`. Đồng thời `logger.audit` tại `src/lib/utils/logger.ts:187-200` khi `NODE_ENV === "production"` chỉ xuất JSON dòng đơn (`level: "AUDIT"`) ra stdout và xóa bỏ nhánh rỗng `if (isProductionEnv() && errorTracker)` mà **không** gọi `errorTracker`.
   - `[CMD]` Quét toàn bộ `spyOn(console` trên `src/` và `tests/` xác nhận các test hiện có trong `src/lib/utils/logger.test.ts:30-108` chạy ở `NODE_ENV === "test"` (giữ nguyên định dạng `[INFO]`/`[WARN]`/`[ERROR]` dễ đọc cho dev/test), còn các test đặt `NODE_ENV = "production"` tại `src/lib/utils/logger.test.ts:124-186` và `src/instrumentation.test.ts:57-68` chỉ assert đối số của `errorTracker` / `mockTrackProductionError` (không assert chuỗi tham số `console.error`).

2. **Non-Blocking Telemetry in Unit Tests, OpenRouter Fallback & `stats/route.test.ts` Mock Queue Order (`D9-F01`)**:
   - `[SRC]` `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts:1-95` và `src/app/api/chat-stream/chatStreamCore.test.ts` không mock `@/lib/core/supabase.server`. Để không bao giờ phát sinh request mạng ngầm khi chạy Vitest (`NODE_ENV === "test"`), `recordGenAiTelemetryRollup()` trong `src/lib/core/genAiTelemetry.ts` chỉ gọi Supabase RPC tự động khi `process.env.NODE_ENV !== "test"` hoặc khi truyền tường minh `{ allowInTestEnv: true }` / `{ supabase }` trong `genAiTelemetry.test.ts` (trong khi phần tạo span `gen_ai.*` và cầu nối `globalThis.__VIKINI_OTEL_TRACER__` luôn hoạt động ở mọi môi trường). Tại `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:71-76,180-191`, khi `providerId === "anthropic" && !process.env.ANTHROPIC_API_KEY`, truyền `effectiveProviderId = "openrouter-pay"` và `responseModel: routedModel` vào `completeGenAiTelemetryTurn`.
   - `[SRC]` `src/app/api/admin/stats/route.test.ts:36-45,113-170` mock `getSupabaseAdmin().from(...)` theo mảng thứ tự tuần tự `fromResults` (`0..8` là `9` truy vấn `count` đầu, `9..11` là `byok` + `live`, `12..30` là `19` truy vấn `dailySeries`, và `>= 31` trả mặc định `{ data: null, count: 0, error: null }`). Đặt truy vấn `daily_ai_telemetry_rollups` **sau khi** `dailySeries` hoàn tất tại `src/app/api/admin/stats/route.ts:396` giữ nguyên tuyệt đối chỉ số `0..30` của toàn bộ test cũ và xử lý an toàn `{ data: null, error: null }` cũng như lỗi thiếu bảng `42P01`.
   - `[URL]` Chuẩn OpenTelemetry GenAI Semantic Conventions 2026 (`open-telemetry/semantic-conventions`) quy định đơn vị của `gen_ai.server.time_to_first_token` và `gen_ai.server.time_per_output_token` là **giây (`s`, số thực)**, `gen_ai.provider.name` là định danh nhà cung cấp (`google.gemini`, `anthropic`, `groq`, `openrouter`, `openai`, ...), và khuyến nghị ẩn mặc định nội dung prompt/response để bảo vệ PII.

3. **Admin Route Mocks, `{ before, after }` Diffs, Bounded Probe Memory & `AF-06` Zero Cross-Feature Tangle (`D9-F03..D9-F05`)**:
   - `[SRC]` `src/app/api/admin/{users,gems,personas,rank-configs}/route.test.ts` đều mock `@/lib/features/admin/auditLog` chỉ với `{ logAuditEvent }`, và `5` test `GET()` gọi `await GET()` không truyền tham số (`src/app/api/admin/users/route.test.ts:108`, `src/app/api/admin/gems/route.test.ts:201`, `src/app/api/admin/personas/route.test.ts:62`, `src/app/api/admin/rank-configs/route.test.ts:130`, `src/app/api/admin/audit-log/route.test.ts:91`). Do đó:
     - Truyền `req?: NextRequest | Request` trực tiếp làm trường tùy chọn trong `logAuditEvent({ ..., req })` để các route không cần import thêm symbol mới từ `auditLog.ts`.
     - Khai báo `export async function GET(req?: NextRequest)` trên `gems/route.ts`, `personas/route.ts`, `rank-configs/route.ts` để tương thích `100%` với lời gọi `await GET()` không đối số (và `runWithRequestContext(req, ...)` tự cấp `requestId` mới ngay cả khi `req === undefined`).
     - Trên `DELETE /api/admin/gems` (`src/app/api/admin/gems/route.ts:290-296`) và `DELETE /api/admin/personas` (`src/app/api/admin/personas/route.ts:196-201`), đổi `.delete()...select("id").maybeSingle()` thành `.delete()...select("*").maybeSingle()` để chụp snapshot `before` nguyên tử ngay trong `1` truy vấn sẵn có; trên `PUT /api/admin/gems` và `PUT /api/admin/personas`, đọc snapshot `before` trước khi `update` và đồng bộ đủ cả `3` test `PUT` dùng `maybeSingle` trong `src/app/api/admin/gems/route.test.ts:403,439,459` cùng test `PUT` trong `src/app/api/admin/personas/route.test.ts:140-175`.
     - Tại `PATCH /api/admin/rank-configs` (`src/app/api/admin/rank-configs/route.ts:223`), đọc snapshot `before` qua `const existingRes = await supabase.from("rank_configs").select("*").order("rank")` với kiểm tra `if (existingRes?.error) throw new DatabaseError(existingRes.error.message)` và `Array.isArray(existingRes?.data) ? existingRes.data : []` để vừa tương thích với mock chuỗi `.select().order()` trong `src/app/api/admin/rank-configs/route.test.ts:26-34` (trả `undefined` khi chưa stub), vừa fail-closed khi DB thật báo lỗi.
   - `[SRC]` Trên môi trường Node.js `standalone` chạy liên tục (Coolify), `Map` đếm dò quét `401`/`403` trong `src/lib/features/auth/requireApprovedUser.ts` được khóa trần `MAX_TRACKED_PROBE_ACTORS = 1_024` (tự quét mục quá hạn `> 60_000ms` và trục xuất FIFO mục cũ nhất khi đạt ngưỡng). Đồng thời hàm thuần `extractRequestClientMeta()` và `anonymizeIdentifierForLog()` được đặt tại `src/lib/utils/logger.ts` để cả `auth` và `admin` cùng dùng mà giữ `ALLOWED_CROSS_FEATURE_EDGES.size === 19` (`tests/architecture/fitness.test.ts:199`, `AF-06`).
   - `[SRC]` `src/types/database.types.ts:49` xác nhận `admin_audit_logs` có `Relationships: []` (`0` khóa ngoại trỏ tới `profiles`), nên xóa user trong `profiles` không bao giờ kích hoạt cascade delete/update vào trigger append-only (`FOR EACH ROW` + `FOR EACH STATEMENT` cho `TRUNCATE`) của `admin_audit_logs`.

4. **Complete Database Schema, Premade Gem PII Scrub, `AF-03` Core Isolation & Closed-World Contracts Manifest (`D10-F02`, `D10-F03`)**:
   - `[SRC]` Kiểm tra toàn bộ `src/types/database.types.ts:1-1410` và `scripts/check-tables.ts:84-110` xác nhận schema `public` hiện có đúng **`25` bảng thực tế** (`2` bảng hệ thống `admin_audit_logs`, `rank_configs` + `23` bảng dữ liệu gắn với user; bảng cổ `temp_user_ranks` trong `docs/database-schema.md:175` đã ngừng tồn tại trên DB thực tế; cột khóa trong `user_byok_keys` tên chính xác là `encrypted_key` tại `src/types/database.types.ts:1151`, và `knowledge_documents` không có cột `storage_path` tại `src/types/database.types.ts:448-461`). Sau khi thêm `daily_ai_telemetry_rollups`, tổng số bảng active trong `public` là **`26` bảng** và tổng số `SECURITY DEFINER` RPC là **`10` hàm** — cần đồng bộ `scripts/verify-rls-negative-probe.ts`, `scripts/verify-rls-negative-probe.test.ts:8-11`, `scripts/check-tables.ts`, `scripts/check-indexes.ts`, và `scripts/introspect-rls.sql`.
   - `[SRC]` `src/app/api/admin/gems/route.ts:110-137,236-243` ghi `user_id: adminEmail` trên `gems` (`is_premade: true`) và `created_by: adminEmail` trên `gem_versions`, trong đó cả hai cột `gems.user_id` (`src/types/database.types.ts:369`) và `gem_versions.created_by` (`src/types/database.types.ts:342`) đều cho phép `NULL` (`string | null`). Do đó `purgeUserAccountData()` chỉ xóa `gem_versions` có `gem_id` nằm trong danh sách Gem cá nhân (`is_premade = false`) của user, đồng thời đặt `user_id = null` trên `gems` (`is_premade = true`) và `created_by = null` trên `gem_versions` còn lại để vừa không làm hỏng hướng dẫn Gem hệ thống, vừa xóa sạch `100%` email PII của cựu Admin.
   - `[SRC]` `exportUserAccountData()` bao phủ đủ `23` bảng user-scoped (gồm cả `research_tasks` tại `src/types/database.types.ts:1070`, `gem_runs` tại `src/types/database.types.ts:274`, và `daily_research_counts` tại `src/types/database.types.ts:180`), đồng thời giải mã và `JSON.parse(decryptEncryptedText(...))` cho toàn bộ cột JSON mã hóa `*_encrypted` của Novelcrafter (bao gồm `novelcrafter_trash_items.payload_encrypted` tại `src/types/database.types.ts:860`, tương tự `src/lib/features/novelcrafter/codexEncryption.server.ts:36-50`). Khi dọn Redis trong `purgeUserAccountData()`, `userId` được escape ký tự glob `[*?[\]\\]` trước khi `SCAN` các khóa `batch-gen:${escapedUserId}:*` (`src/lib/core/batchGenQuota.ts:211`) và `rl:*:${escapedUserId}` (`src/lib/core/rateLimit.ts:189`).
   - `[SRC]` `src/lib/core/userAccountLifecycle.server.ts` nằm trong `src/lib/core/`, nên theo `AF-03` (`tests/architecture/architectureRules.ts:392-409`) **không được import bất kỳ module nào từ `src/lib/features/**`**. Mọi thao tác giải mã dữ liệu xuất JSON (`decryptText`, `decryptEncryptedText`), dọn Storage (`extractMessageImageStoragePaths`), xóa Gemini Files (`getGenAIClient`), xóa cache (`invalidateConversationsCache`, `invalidateGemsCache`), và nâng `auth:version:${userId}` (`getSharedRedis`) đều dùng trực tiếp các singleton trong `src/lib/core/\*`.
   - `[SRC]` `tests/architecture/contractsParity.test.ts:281-306` kiểm tra manifest đóng (`38` TypeScript interfaces trong `docs/contracts.md`). Khi bổ sung `DeleteUserAccountRequest` (khớp exact với `deleteUserAccountSchema`), `UserAccountExportResponse`, và `AiTelemetryTodaySummary` vào `docs/contracts.md`, bắt buộc khai báo đồng bộ cả `3` interface vào `tests/architecture/contractsParity.test.ts` (`38 -> 41` interfaces).

5. **Root `<main>` Landmark, Atomic FK `ON DELETE CASCADE`, `TC-G5` `maxDuration` & Client Conversation Eviction (`D10-F04`, `D10-F06`)**:
   - `[SRC]` `src/app/features/layout/components/MainLayout.tsx:9` đã bọc toàn bộ `{children}` trong `<main id="main" className="relative flex-1">`. Do đó `LegalPageShell.tsx` cho `/privacy` và `/terms` dùng `<div className="...">` + `<header>` + `<article>` + `<footer>` (giống `src/app/features/layout/components/AuthShell.tsx:17-54`), tuyệt đối **không** render thẻ `<main>` thứ hai lồng bên trong để vượt qua kiểm tra `axe-core` trong `tests/e2e/a11y.spec.ts:144-160`.
   - `[SRC]` `supabase/migrations/20260202130000_projects_knowledge_base.sql:31` và `src/types/database.types.ts:125` hiện định nghĩa `conversations_project_id_fkey` là `ON DELETE SET NULL`. Thay thế khóa ngoại này sang `ON DELETE CASCADE` trong migration SQL đảm bảo ngay cả khi có luồng tạo hội thoại đồng thời giữa bước xóa `conversations` và bước xóa `projects`, PostgreSQL vẫn xóa cascade nguyên tử chứ không bao giờ tách mồ côi `project_id = NULL`. Trong `deleteProject()` (`src/lib/features/projects/projects.server.ts:335-360`), vòng lặp gọi `deleteConversationById` bỏ qua `NotFoundError` (`404` khi hội thoại vừa bị xóa đồng thời) và sau khi `.from("projects").delete()` hoàn tất sẽ gọi `await invalidateConversationsCache(userId)` (`src/lib/core/cache.ts:69`) để ngăn `GET /api/conversations` chạy song song làm bẩn lại Redis cache `60s`.
   - `[CMD]` `git grep -n 'maxDuration' tests/ scripts/ .agents/` và `[SRC]` `.agents/scripts/code-freeze-guard.test.ts:2017-2037` (`TC-G5`) xác nhận `TC-G5` chỉ quét các tham chiếu `src/...:line` được ghi bên trong `src/app/api/AGENTS.md` và `.agents/skills/streaming-patterns/SKILL.md` (không kiểm tra chiều ngược lại), nên việc xuất `export const maxDuration = 60;` trên `src/app/api/projects/[id]/route.ts`, `src/app/api/user/export/route.ts`, và `src/app/api/user/account/route.ts` (đồng thời giữ nguyên dòng `6` của `src/app/api/chat-stream/route.ts`) hoàn toàn xanh `TC-G5` mà không cần chạm `src/app/api/AGENTS.md`.
   - `[SRC]` `src/lib/features/chat/conversationListHelpers.ts:126-135` (`mergeConversations`) giữ lại các phần tử `local` không còn xuất hiện trong `remote` trừ khi ID nằm trong `deletedIdsRef.current`. Vì vậy sau khi `DELETE /api/projects/[id]` xóa cascade toàn bộ cuộc trò chuyện thuộc dự án ở backend, việc chỉ gọi SWR `mutate()` là **không đủ**: `useProjectStore.deleteProject(projectId)` sẽ phát tín hiệu `lastDeletedProject: { id: projectId, nonce }` trên state để mọi instance `useConversation()` đang mount tự động đưa toàn bộ `c.projectId === projectId` vào `deletedIdsRef.current`, lọc khỏi `conversations`, reset `activeId`/`messages` nếu đang mở chat thuộc dự án vừa xóa, rồi mới gọi `mutate()`. Cách dùng `(s) => s.lastDeletedProject ?? null` tương thích `100%` với toàn bộ mock `useProjectStore` sẵn có trong `src/app/features/sidebar/components/Sidebar.test.tsx:118`, `src/components/features/projects/ProjectSettingsModal.test.tsx:31`, `src/app/projects/[id]/page.test.tsx:46`, và `src/app/features/chat/components/hooks/useProjectNavigation.test.ts:6`.

#### Phân Tích Blast-Radius (`/blast-radius`)

| Shared Symbol / Module                                                                                    | Caller (`file:line`)                                                                                                                                                                                                   |  Tầng   | Cách tham chiếu                  | Usage Pattern                                                            | Compatible? (`Yes`/`No` + Kế hoạch đồng bộ)                                                                                                                                                                                                                                                                                      |
| :-------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-----: | :------------------------------- | :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `logger`, `setErrorTracker`, `captureException` (`src/lib/utils/logger.ts`)                               | `80+` client & server files (`src/instrumentation.ts:5`, `src/lib/features/admin/auditLog.ts:3`, `src/app/features/chat/components/ChatBubble.tsx:10`, ...)                                                            | `1`–`3` | `static` + `dynamic` + `mock`    | `logger.info/warn/error/audit`, `logger.withContext(ctx)`                | `Yes` — giữ `0` `node:*` imports, giữ nguyên output text ở `development`/`test` và chữ ký `ErrorTracker`, chỉ xuất JSON dòng đơn khi `NODE_ENV === "production"`                                                                                                                                                                 |
| `PerformanceMonitor`, `createPerformanceMonitor` (`src/lib/utils/performance.ts`)                         | `src/app/api/chat-stream/route.ts:21,26`, `src/app/api/conversations/route.ts:20,62`, `src/app/api/conversations/[id]/branch/route.ts:13,20`                                                                           |   `1`   | `static import` + `vi.mock`      | `perfMonitor.userId = userId; perfMonitor.end(status, meta)`             | `Yes` — băm `anonymizeIdentifierForLog(this.userId)`, và khi `metadata?.streaming === true && status < 400` chỉ chấm theo `ttftMs` ở `warn`/`info`/`debug` (`0` lần gọi `perfLogger.error` giả)                                                                                                                                  |
| `logAuditEvent` (`src/lib/features/admin/auditLog.ts`)                                                    | `src/app/api/admin/users/route.ts:16,143,221,234,335,346`, `src/app/api/admin/gems/route.ts:9,160,257,298`, `src/app/api/admin/personas/route.ts:9,112,171,206`, `src/app/api/admin/rank-configs/route.ts:19,248`      |   `1`   | `static import` + `vi.mock`      | `await logAuditEvent({ action, adminId, ... })`                          | `No` cho `src/lib/features/admin/auditLog.test.ts:48-70`, `src/app/api/admin/users/route.test.ts:319,350,411,434`, `src/app/api/admin/gems/route.test.ts:403,439,459`, và `src/app/api/admin/personas/route.test.ts:140-175` -> cập nhật theo **Loại C** thêm `ip_address`, `user_agent`, `{ before, after }`, và `logCtx.error` |
| `requireAdminUser` (`src/lib/features/auth/requireApprovedUser.ts`)                                       | `src/app/admin/page.tsx:12`, `src/app/api/admin/{users,gems,personas,rank-configs,audit-log,stats}/route.ts`                                                                                                           |   `1`   | `static import` + `vi.mock`      | `await requireAdminUser()` hoặc `await requireAdminUser({ req, route })` | `Yes` — tham số `context?` hoàn toàn tùy chọn, `0` test hiện hữu bị gãy                                                                                                                                                                                                                                                          |
| `wrapChatStreamForQuotaLifecycle` (`src/app/api/chat-stream/chatStreamQuotaLifecycle.ts`)                 | `src/app/api/chat-stream/chatStreamCore.ts:652`, `src/app/api/chat-stream/chatStreamQuotaLifecycle.test.ts:1-140`                                                                                                      |   `1`   | `static import`                  | Bọc `ReadableStream<Uint8Array>` của SSE response                        | `Yes` — mở rộng hook tùy chọn `onTelemetrySummary?`, giữ nguyên passthrough khi không truyền callbacks tại `src/app/api/chat-stream/chatStreamCore.ts:649`                                                                                                                                                                       |
| `deleteProject` (`src/lib/features/projects/projects.server.ts`)                                          | `src/app/api/projects/[id]/route.ts:10,101`, `src/lib/features/projects/projects.server.test.ts:572,601`, `src/app/api/projects/[id]/route.test.ts:379`                                                                |   `1`   | `static import` + `vi.mock`      | `await deleteProject(projectId, userId, options?)`                       | `No` cho `src/lib/features/projects/projects.server.test.ts:530-585` và `src/app/api/projects/[id]/route.test.ts:379` -> cập nhật theo **Loại C** từ `.update({ project_id: null })` sang xóa cascade toàn bộ hội thoại                                                                                                          |
| `SettingsModal` (`src/app/features/image-gen/components/SettingsModal.tsx`)                               | `src/app/features/chat/components/ChatOverlays.tsx:24,177`, `src/app/features/image-gen/components/ImageGenStudio.tsx:26,244`, `src/app/features/hub/components/FeatureLimitsTab.tsx:12,462`, caller mới `Sidebar.tsx` |   `1`   | `static` + `React.lazy` + `mock` | `<SettingsModal open={...} onOpenChange={...} onKeySaved?={...} />`      | `Yes` — giữ nguyên `100%` props và phần BYOK Vault, bổ sung khối "Dữ liệu & Quyền riêng tư" bên dưới                                                                                                                                                                                                                             |
| `TABLE_PROBES`, `RPC_PROBES` (`scripts/verify-rls-negative-probe.ts`)                                     | `scripts/verify-rls-negative-probe.test.ts:2,8-11`                                                                                                                                                                     |   `1`   | `static import`                  | Kiểm tra độ phủ RLS `25 -> 26` bảng & `9 -> 10` RPCs                     | `No` cho `scripts/verify-rls-negative-probe.test.ts:8-11` -> cập nhật theo **Loại C** (`25 -> 26` bảng, `9 -> 10` RPCs)                                                                                                                                                                                                          |
| `EXACT_TOP_LEVEL_CONTRACTS`, `NON_ZOD_CONTRACT_INTERFACES` (`tests/architecture/contractsParity.test.ts`) | `docs/contracts.md` (`npm run test:run`)                                                                                                                                                                               |   `1`   | TS AST scan + Zod v4 key parity  | Khớp `1:1` toàn bộ `interface` trong `docs/contracts.md`                 | `No` nếu chỉ sửa `docs/contracts.md` -> cập nhật đồng bộ `contractsParity.test.ts` (`38 -> 41` interfaces) theo **Loại C**                                                                                                                                                                                                       |

---

### 4. Verified Versions

| Package / Standard / Tool                      | Pinned / Declared Version     | Online Verified Contract (2026)                                                                                                                                                          | Evidence                                                                                                                   |
| :--------------------------------------------- | :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `next` / `next-auth`                           | `^16.5.3` / `5.0.0-beta.32`   | App Router `route.ts` chỉ xuất HTTP verbs + `runtime`/`dynamic`/`maxDuration`; `instrumentation.ts` hỗ trợ `register()` & `onRequestError` trên `NEXT_RUNTIME="nodejs"`                  | `[SRC]` `package.json:71-72`, `src/instrumentation.ts:1-32`                                                                |
| `zod`                                          | `^4.6.7`                      | `z.object({ confirmText: z.literal("DELETE") }).strict()` tương thích AST key extractor trong `tests/architecture/contractsParity.test.ts:122-167`                                       | `[SRC]` `package.json:84`, `tests/architecture/contractsParity.test.ts:122-167`                                            |
| `@supabase/supabase-js` & `supabase` CLI       | `^2.89.0` / `^3.8.0`          | Supabase CLI v3.8.0+ mặc định local, bắt buộc truyền `--remote` / `--yes` / `--read-only`; trigger PostgreSQL `ERRCODE = '55000'` chặn cả `service_role`                                 | `[SRC]` `package.json:58,122`, `supabase/AGENTS.md:12-19`                                                                  |
| OpenTelemetry GenAI Semantic Conventions       | `2026` (`gen_ai.*`)           | `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.usage.{input,output}_tokens`, `gen_ai.server.time_to_first_token` (đơn vị giây `s`), ẩn prompt mặc định | `[URL]` `https://opentelemetry.io/docs/specs/semconv/gen-ai/`                                                              |
| Promptfoo Red-Team Config Schema               | `2026` (`config-schema.json`) | Hỗ trợ `redteam.plugins: ["owasp:llm", ...]` và chạy qua `npx promptfoo@latest redteam run` mà không cần cài vào `package.json`                                                          | `[URL]` `https://www.promptfoo.dev/docs/red-team/configuration/`                                                           |
| EU AI Act Article 50.1 & GDPR Art. 13/14/17/20 | Hiệu lực `02/08/2026`         | Art. 50.1 yêu cầu thông báo tương tác với hệ thống AI chậm nhất ngay lần tương tác đầu tiên; GDPR Art. 17/20 yêu cầu tự xóa triệt để và xuất dữ liệu JSON đọc bằng máy                   | `[SRC]` `docs/audits/2026-12-30/10-privacy-ai-compliance.md:5`, `[URL]` `https://artificialintelligenceact.eu/article/50/` |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### `[NEW]` (22 files)

- `[NEW]` `supabase/migrations/20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql` — thêm cột `ip_address`, `user_agent` + cặp trigger bất biến `BEFORE UPDATE OR DELETE ... FOR EACH ROW` & `BEFORE TRUNCATE ... FOR EACH STATEMENT` trên `admin_audit_logs`; tạo bảng `daily_ai_telemetry_rollups` (`ENABLE ROW LEVEL SECURITY`, `service_role`-only) + RPC `record_ai_telemetry_rollup`; chuyển khóa ngoại `conversations_project_id_fkey` sang `ON DELETE CASCADE` (`D9-F01`, `D9-F03`, `D9-F04`, `D10-F06`).
- `[NEW]` `src/lib/core/genAiTelemetry.ts` — bộ phát span OpenTelemetry `gen_ai.*`, tính chi phí USD từ `MODEL_PRICING_MAP`, băm ẩn danh `user_hash`, cầu nối `globalThis.__VIKINI_OTEL_TRACER__`, và ghi rollup bất đồng bộ không chặn luồng (`D9-F01`).
- `[NEW]` `src/lib/core/genAiTelemetry.test.ts` — co-located unit tests cho thuộc tính `gen_ai.*`, TTFT/TPOT, tier giá `longContext`/cache, ẩn PII prompt, OTel tracer bridge, và lỗi RPC (`D9-F01`).
- `[NEW]` `src/lib/core/requestContext.server.ts` — `AsyncLocalStorage` quản lý `requestId` / W3C `traceId` phía server Node.js (`D9-F06`).
- `[NEW]` `src/lib/core/requestContext.server.test.ts` — co-located unit tests cho cô lập ngữ cảnh bất đồng bộ song song và trích xuất `x-request-id` / `traceparent` (`D9-F06`).
- `[NEW]` `src/lib/utils/performance.test.ts` — co-located unit tests cho `PerformanceMonitor` kiểm chứng ẩn danh email `userId`, đính kèm `requestId`, và negative probe `0` cảnh báo `errorTracker` trên luồng SSE `200` kéo dài `25_000ms` (`D9-F01`, `D9-F06`).
- `[NEW]` `tests/evals/promptSecurityRegression.eval.test.ts` — bộ kiểm thử hồi quy bảo mật prompt & red-teaming tất định (`LLM01–LLM10` & `ASI01–ASI10`, `ASR === 0%`) (`D9-F02`).
- `[NEW]` `evals/promptfoo/promptfooconfig.yaml` — cấu hình Promptfoo red-teaming & regression cho môi trường staging (`D9-F02`).
- `[NEW]` `evals/README.md` — quy trình chạy CI evals (`npm run test:evals`), staging Promptfoo và phiên Garak red-teaming định kỳ (`D9-F02`).
- `[NEW]` `src/app/admin/components/AuditLogViewer.test.tsx` — co-located UI tests cho hiển thị `ip_address` và chip tóm tắt `{ before, after }` (`D9-F03`).
- `[NEW]` `src/lib/core/userAccountLifecycle.server.ts` — dịch vụ cốt lõi `purgeUserAccountData()` (xóa sạch 23 bảng user-scoped + scrub PII premade Gems/versions + 2 bucket Storage + Gemini Files + Redis keys đã escape glob `SCAN` + kiểm tra sole-admin) và `exportUserAccountData()` (xuất JSON giải mã đủ 23 bảng user-scoped chuẩn GDPR Art. 20, `JSON.parse` dữ liệu Novelcrafter mã hóa, chỉ xuất metadata BYOK) (`D10-F02`, `D10-F03`).
- `[NEW]` `src/lib/core/userAccountLifecycle.server.test.ts` — co-located unit tests kiểm chứng `0` dữ liệu mồ côi, bảo toàn `admin_audit_logs` & premade `gem_versions` (kèm scrub `user_id = null` / `created_by = null`), escape glob `SCAN` Redis (`batch-gen:*`, `rl:*:*`), chặn xóa sole-admin, và xuất đủ 23 bảng với `0` rò rỉ khóa BYOK/vector (`D10-F02`, `D10-F03`).
- `[NEW]` `src/app/api/user/export/route.ts` — endpoint `GET /api/user/export` (`runWithRequestContext`, `getUserId`, `consumeRateLimit`, `Cache-Control: no-store`, `maxDuration = 60`) (`D10-F02`, `D9-F06`).
- `[NEW]` `src/app/api/user/export/route.test.ts` — co-located route tests cho `401`, `429`, `503`, `200` (kể cả user `not_whitelisted`), và kiểm tra không rò rỉ `encrypted_key` (`D10-F02`).
- `[NEW]` `src/app/api/user/account/validators.ts` — Zod v4 schema `deleteUserAccountSchema` (`{ confirmText: "DELETE" }`) (`D10-F02`).
- `[NEW]` `src/app/api/user/account/route.ts` — endpoint `DELETE /api/user/account` (`runWithRequestContext`, `getUserId`, `consumeRateLimit`, bounded JSON, `purgeUserAccountData`, `maxDuration = 60`) (`D10-F02`, `D9-F06`).
- `[NEW]` `src/app/api/user/account/route.test.ts` — co-located route tests cho `401`, `400` thiếu `"DELETE"`, `403` sole-admin, `429`, `503`, và `200` xóa sạch tài khoản (`D10-F02`).
- `[NEW]` `src/app/features/legal/components/LegalPageShell.tsx` — khung giao diện công khai song ngữ `VI`/`EN` chuẩn Vikini 3.0 tokens (không lồng `<main>`) dùng chung cho `/privacy` và `/terms` (`D10-F04`).
- `[NEW]` `src/app/privacy/page.tsx` — trang Chính sách Quyền riêng tư song ngữ công bố đầy đủ `8` sub-processors, mã hóa AES-256-GCM at-rest, thời hạn lưu trữ và quyền GDPR (`D10-F04`).
- `[NEW]` `src/app/privacy/page.test.tsx` — co-located tests kiểm chứng chuyển đổi ngôn ngữ `VI`/`EN`, danh sách sub-processors, phân cấp heading `h1 -> h2`, và tuân thủ Vikini 3.0 tokens (`D10-F04`).
- `[NEW]` `src/app/terms/page.tsx` — trang Điều khoản Dịch vụ song ngữ công khai (`D10-F04`).
- `[NEW]` `src/app/terms/page.test.tsx` — co-located tests cho trang Điều khoản Dịch vụ song ngữ (`D10-F04`).

#### `[MODIFY]` (77 files)

- `[MODIFY]` `package.json` (`D9-F02` — thêm script `"test:evals": "vitest run tests/evals"`; không thêm dependency)
- `[MODIFY]` `src/lib/utils/logger.ts` (`D9-F06` — hook correlation context isomorphic, JSON log ở `NODE_ENV === "production"`, xuất JSON dòng đơn `level: "AUDIT"` ra stdout cho `logger.audit` mà không gọi `errorTracker`, thêm `anonymizeIdentifierForLog` và `extractRequestClientMeta`)
- `[MODIFY]` `src/lib/utils/logger.test.ts` (`D9-F06` — kiểm thử JSON production log, `requestId`/`traceId`, `logger.audit` không gọi `errorTracker`, và `anonymizeIdentifierForLog`)
- `[MODIFY]` `src/lib/utils/performance.ts` (`D9-F01`, `D9-F06` — băm ẩn danh `userId` email, gắn `requestId`, và tách nhánh `streaming === true && status < 400` chấm theo `ttftMs` không gọi `perfLogger.error` giả)
- `[MODIFY]` `src/instrumentation.ts` (`D9-F06` — đăng ký `registerServerLogCorrelation()` trên `NEXT_RUNTIME === "nodejs"`)
- `[MODIFY]` `src/instrumentation.test.ts` (`D9-F06` — kiểm chứng đăng ký correlation provider trên `nodejs` runtime)
- `[MODIFY]` `src/app/api/chat-stream/chatStreamQuotaLifecycle.ts` (`D9-F01` — thu thập thụ động `firstOutputAtMs`, `settledAtMs`, `usageMetadata`, `responseModel`, `outputChars`, `hasErrorFrame` qua callback `onTelemetrySummary?`)
- `[MODIFY]` `src/app/api/chat-stream/chatStreamQuotaLifecycle.test.ts` (`D9-F01` — kiểm thử `onTelemetrySummary` đo TTFT, `usageMetadata`, và cờ lỗi SSE)
- `[MODIFY]` `src/app/api/chat-stream/chatStreamCore.ts` (`D9-F01` — nối `onTelemetrySummary` sang `completeGenAiTelemetryTurn` không chặn luồng, giữ nguyên passthrough khi không có callbacks)
- `[MODIFY]` `src/app/api/chat-stream/chatStreamCore.test.ts` (`D9-F01` — kiểm thử phát telemetry `gen_ai.*` không rò rỉ prompt thô)
- `[MODIFY]` `src/app/api/chat-stream/route.ts` (`D9-F01`, `D9-F06` — giữ nguyên dòng `1-6` `export const maxDuration = 800;` cho `TC-G5`, bọc `runWithRequestContext(req, ...)` và dời `perfMonitor.end(200, { streaming: true, ttftMs })` vào `onStreamSettled`)
- `[MODIFY]` `src/app/api/chat-stream/route.test.ts` (`D9-F01` — kiểm thử `perfMonitor.end` kết thúc đúng thời điểm đóng stream kèm `streaming: true` & `ttftMs`)
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` (`D9-F01` — đo `startedAtMs`, `firstOutputAtMs`, ước lượng token và phát `completeGenAiTelemetryTurn` với `effectiveProviderId` + `responseModel: routedModel` trong `finally`)
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts` (`D9-F01` — kiểm thử phát span `gen_ai.*` khi kết thúc stream Novelcrafter kể cả khi fallback OpenRouter)
- `[MODIFY]` `src/lib/features/admin/auditLog.ts` (`D9-F03`, `D9-F04` — trích xuất `ip_address`/`user_agent`, fallback `42703`, ghi `logCtx.error` khi lỗi DB, hỗ trợ `strict?: boolean`)
- `[MODIFY]` `src/lib/features/admin/auditLog.test.ts` (`D9-F03`, `D9-F04` — cập nhật Loại C kiểm chứng `ip_address`, `user_agent`, `logCtx.error`, `42703` fallback và `strict: true`)
- `[MODIFY]` `src/lib/features/auth/requireApprovedUser.ts` (`D9-F05` — nhận `AdminAuthRequestContext` tùy chọn, khóa trần `MAX_TRACKED_PROBE_ACTORS = 1_024` chống phình bộ nhớ, ghi log bảo mật khi `401`/`403` trên route admin và cảnh báo burst dò quét qua `logger.error`)
- `[MODIFY]` `src/lib/features/auth/requireApprovedUser.test.ts` (`D9-F05` — kiểm thử log bảo mật `401`/`403`, ẩn danh actor/IP, ngưỡng burst `>= 5`, hết hạn `60s` và trục xuất FIFO khi vượt `MAX_TRACKED_PROBE_ACTORS` với `vi.useFakeTimers()`)
- `[MODIFY]` `src/app/api/admin/users/route.ts` (`D9-F03`, `D9-F05`, `D9-F06`, `D10-F03` — `maxDuration = 60`, bọc `runWithRequestContext`, truyền `{ req, route }` vào `requireAdminUser`, ghi `{ before, after }` + `req` trên `POST`/`PATCH`/`DELETE`, và gọi `purgeUserAccountData` khi `DELETE`)
- `[MODIFY]` `src/app/api/admin/users/route.test.ts` (`D9-F03`, `D9-F05`, `D10-F03` — cập nhật Loại C cho `{ before, after }`, kiểm chứng `purgeUserAccountData`, chặn xóa sole-admin và TOCTOU `404`)
- `[MODIFY]` `src/app/api/admin/gems/route.ts` (`D9-F03`, `D9-F05`, `D9-F06` — bọc `runWithRequestContext`, truyền `{ req, route }` vào `requireAdminUser`, chụp snapshot `before` trên `PUT` + `.delete()...select("*").maybeSingle()` nguyên tử trên `DELETE`, và ghi `{ before, after }` + `req`)
- `[MODIFY]` `src/app/api/admin/gems/route.test.ts` (`D9-F03`, `D9-F05` — đồng bộ cả `3` test `PUT` dùng `.maybeSingle()` khi đọc `before` và kiểm chứng `{ before, after }` + `req`)
- `[MODIFY]` `src/app/api/admin/personas/route.ts` (`D9-F03`, `D9-F05`, `D9-F06` — bọc `runWithRequestContext`, truyền `{ req, route }` vào `requireAdminUser`, chụp snapshot `before` trên `PUT` + `.delete()...select("*").maybeSingle()` nguyên tử trên `DELETE`, và ghi `{ before, after }` + `req`)
- `[MODIFY]` `src/app/api/admin/personas/route.test.ts` (`D9-F03`, `D9-F05` — đồng bộ `maybeSingle` trên `PUT`/`DELETE` và kiểm chứng `{ before, after }` + `req` trên `POST`/`PUT`/`DELETE`)
- `[MODIFY]` `src/app/api/admin/rank-configs/route.ts` (`D9-F03`, `D9-F05`, `D9-F06` — bọc `runWithRequestContext`, truyền `{ req, route }` vào `requireAdminUser`, chụp snapshot `before` và ghi `{ before, after }` + `req` trên `PATCH`)
- `[MODIFY]` `src/app/api/admin/rank-configs/route.test.ts` (`D9-F03`, `D9-F05` — kiểm chứng `{ before, after }` diff trên `PATCH`)
- `[MODIFY]` `src/app/api/admin/audit-log/route.ts` (`D9-F05`, `D9-F06` — bọc `runWithRequestContext` và truyền `{ req, route: "/api/admin/audit-log" }` vào `requireAdminUser`)
- `[MODIFY]` `src/app/api/admin/stats/route.ts` (`D9-F01`, `D9-F05`, `D9-F06` — bọc `runWithRequestContext`, truyền `{ req, route: "/api/admin/stats" }` vào `requireAdminUser` và trả thêm `aiTelemetryToday` sau `dailySeries`)
- `[MODIFY]` `src/app/api/admin/stats/route.test.ts` (`D9-F01` — kiểm thử tổng hợp `aiTelemetryToday` theo feature/model và xử lý thiếu bảng `42P01`)
- `[MODIFY]` `src/app/admin/components/AuditLogViewer.tsx` (`D9-F03` — hiển thị badge `ip_address` và chip tóm tắt `{ before, after }`)
- `[MODIFY]` `src/app/features/image-gen/components/SettingsModal.tsx` (`D10-F02`, `D10-F04` — bổ sung khu vực "Dữ liệu & Quyền riêng tư": nút Xuất dữ liệu JSON, luồng Xóa tài khoản nhập `"DELETE"` + `signOut` + reset BYOK store, liên kết `/privacy` & `/terms`)
- `[MODIFY]` `src/app/features/image-gen/components/SettingsModal.test.tsx` (`D10-F02`, `D10-F04` — kiểm thử xuất dữ liệu, xác nhận `"DELETE"` xóa tài khoản, đăng xuất và liên kết pháp lý)
- `[MODIFY]` `src/app/features/sidebar/components/Sidebar.tsx` (`D10-F02`, `D10-F04` — gắn `SettingsModal` mở theo yêu cầu từ menu tài khoản Desktop Rail & Mobile Drawer trên toàn ứng dụng)
- `[MODIFY]` `src/app/features/sidebar/components/Sidebar.test.tsx` (`D10-F02`, `D10-F04` — kiểm thử mở cài đặt Dữ liệu & Quyền riêng tư và liên kết `/privacy`, `/terms` từ Sidebar)
- `[MODIFY]` `src/app/features/sidebar/components/AppRail.tsx` (`D10-F02`, `D10-F04` — truyền `onOpenAccountSettings` xuống `RailAccountMenu`)
- `[MODIFY]` `src/app/features/sidebar/components/RailMenus.tsx` (`D10-F02`, `D10-F04` — thêm mục mở Dữ liệu & Quyền riêng tư cùng liên kết `/privacy`, `/terms` trong `RailAccountMenu`)
- `[MODIFY]` `src/app/features/sidebar/components/MobileNavDrawer.tsx` (`D10-F02`, `D10-F04` — thêm nút mở Dữ liệu & Quyền riêng tư và liên kết `/privacy`, `/terms` ở chân drawer di động)
- `[MODIFY]` `src/app/auth/signin/page.tsx` (`D10-F04`, `D10-F05` — bổ sung liên kết `/privacy` & `/terms` và nâng `text-(--faint)` lên `text-(--muted)` đạt chuẩn tương phản)
- `[MODIFY]` `src/app/auth/signin/page.test.tsx` (`D10-F04` — kiểm chứng liên kết `/privacy` & `/terms` và giữ nguyên kiểm tra token Vikini 3.0)
- `[MODIFY]` `src/app/features/chat/components/LandingDisclaimer.tsx` (`D10-F05` — nâng `text-(--faint)` lên `text-(--muted)` đạt chuẩn tương phản WCAG AA)
- `[MODIFY]` `src/app/features/chat/components/ChatControls.tsx` (`D10-F05` — nâng `text-(--faint)` tại dòng `364` lên `text-(--muted)` cho thông báo AI lần đầu)
- `[MODIFY]` `src/app/features/chat/components/ChatControls.test.tsx` (`D10-F05` — kiểm chứng thông báo minh bạch AI dùng `text-(--muted)`)
- `[MODIFY]` `src/app/features/image-gen/components/StudioComposer.tsx` (`D10-F05` — bổ sung dòng thông báo minh bạch AI lần đầu `text-xs text-(--muted)` ở chân khung soạn thảo Image Studio)
- `[MODIFY]` `src/app/features/image-gen/components/StudioComposer.test.tsx` (`D10-F05` — kiểm chứng hiển thị thông báo minh bạch AI trên Image Studio)
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx` (`D10-F05` — bổ sung dòng thông báo minh bạch AI lần đầu `text-xs text-(--muted)` khi không bật `focusMode`)
- `[MODIFY]` `src/app/features/live/components/VikiniLiveOverlay.tsx` (`D10-F05` — đổi `text-(--faint)` trên nền `bg-(--raised)` sang `text-(--muted)` và hiển thị thông báo minh bạch AI cho Live Voice)
- `[MODIFY]` `src/app/features/live/components/VikiniLiveOverlay.test.tsx` (`D10-F05` — kiểm chứng hiển thị thông báo minh bạch AI khi mở Live Voice)
- `[MODIFY]` `src/lib/features/projects/projects.server.ts` (`D10-F06` — bỏ `.update({ project_id: null })`, nhận DI `{ deleteConversationById? }`, xóa cascade hội thoại theo lô đồng thời `<= 4` bỏ qua `NotFoundError` `404`, chạy `.delete()` fail-closed trước khi xóa `projects`, và gọi `invalidateConversationsCache(userId)` sau khi xóa `projects` thành công)
- `[MODIFY]` `src/lib/features/projects/projects.server.test.ts` (`D10-F06` — cập nhật Loại C kiểm chứng xóa cascade hội thoại qua DI, bỏ qua `NotFoundError`, gọi `invalidateConversationsCache` sau khi xóa `projects`, và `0` lệnh `.update({ project_id: null })`)
- `[MODIFY]` `src/app/api/projects/[id]/route.ts` (`D10-F06`, `D9-F06` — thêm `export const maxDuration = 60;`, `consumeRateLimit`, bọc `runWithRequestContext`, và truyền `deleteConversation` vào `deleteProject`)
- `[MODIFY]` `src/app/api/projects/[id]/route.test.ts` (`D10-F06` — cập nhật Loại C kiểm chứng `maxDuration === 60`, `consumeRateLimit` `429`, và `deleteProject` nhận `deleteConversationById` gọi sang `deleteConversation`)
- `[MODIFY]` `src/lib/store/projectStore.ts` (`D10-F06` — cập nhật `lastDeletedProject: { id, nonce }` sau khi xóa dự án)
- `[MODIFY]` `src/lib/store/projectStore.test.ts` (`D10-F06` — kiểm chứng `lastDeletedProject` cập nhật khi `deleteProject` hoàn tất)
- `[MODIFY]` `src/app/features/chat/hooks/useConversation.ts` (`D10-F06` — lắng nghe `lastDeletedProject` để tombstone & loại bỏ ngay các cuộc trò chuyện thuộc dự án vừa xóa khỏi state cục bộ và làm mới SWR)
- `[MODIFY]` `src/app/features/chat/hooks/useConversation.test.ts` (`D10-F06` — kiểm chứng hội thoại thuộc dự án đã xóa không bị hồi sinh bởi `mergeConversations`)
- `[MODIFY]` `src/app/features/chat/components/hooks/useProjectNavigation.ts` (`D10-F06` — tự động đóng view dự án và quay về `"/"` khi dự án đang xem hoặc cuộc trò chuyện đang mở thuộc dự án bị xóa)
- `[MODIFY]` `src/app/features/chat/components/hooks/useProjectNavigation.test.ts` (`D10-F06` — kiểm chứng reset điều hướng khi dự án bị xóa)
- `[MODIFY]` `src/components/features/projects/ProjectSettingsModal.tsx` (`D10-F06` — gọi `refreshConversations()` ngay sau `deleteProject(projectId)`)
- `[MODIFY]` `src/components/features/projects/ProjectSettingsModal.test.tsx` (`D10-F06` — kiểm chứng làm mới danh sách hội thoại sau khi xóa dự án)
- `[MODIFY]` `src/app/projects/[id]/page.tsx` (`D10-F06` — gọi `refreshConversations?.()` sau `deleteProject(projectId)` trước khi `router.push("/")`)
- `[MODIFY]` `src/app/projects/[id]/page.test.tsx` (`D10-F06` — kiểm chứng luồng xác nhận xóa dự án làm mới hội thoại và điều hướng về `"/"`)
- `[MODIFY]` `src/lib/utils/translations/vi.ts` (`D9-F03`, `D10-F02`, `D10-F04`, `D10-F05`, `D10-F06` — bổ sung khóa tiếng Việt chuẩn STE-lite & Bảng thuật ngữ cố định)
- `[MODIFY]` `src/lib/utils/translations/en.ts` (`D9-F03`, `D10-F02`, `D10-F04`, `D10-F05`, `D10-F06` — bổ sung khóa tiếng Anh đối xứng `1:1`)
- `[MODIFY]` `src/types/database.types.ts` (`D9-F01`, `D9-F03` — đồng bộ cột `ip_address`/`user_agent` trên `admin_audit_logs`, bảng `daily_ai_telemetry_rollups`, và RPC `record_ai_telemetry_rollup`)
- `[MODIFY]` `scripts/verify-rls-negative-probe.ts` (`D9-F01` — thêm `daily_ai_telemetry_rollups` `25 -> 26` bảng và `record_ai_telemetry_rollup` `9 -> 10` RPCs)
- `[MODIFY]` `scripts/verify-rls-negative-probe.test.ts` (`D9-F01` — cập nhật Loại C lên `26` bảng, `10` RPCs và kiểm tra PK `deleteFilter` của `daily_ai_telemetry_rollups`)
- `[MODIFY]` `scripts/check-tables.ts` (`D9-F01` — cập nhật danh sách `26` bảng active)
- `[MODIFY]` `scripts/check-indexes.ts` (`D9-F01` — thêm `idx_daily_ai_telemetry_rollups_date`)
- `[MODIFY]` `scripts/introspect-rls.sql` (`D9-F01` — bổ sung `daily_ai_telemetry_rollups` vào truy vấn kiểm tra index)
- `[MODIFY]` `tests/architecture/contractsParity.test.ts` (`D10-F02` — đăng ký `DeleteUserAccountRequest`, `UserAccountExportResponse`, `AiTelemetryTodaySummary` `38 -> 41` interfaces)
- `[MODIFY]` `tests/e2e/a11y.spec.ts` (`D10-F04` — thêm `"/privacy"` và `"/terms"` vào `ROUTES` `14 -> 16` routes)
- `[MODIFY]` `docs/audits/2026-12-30/09-observability-evals-logging.md` (cập nhật trạng thái đóng `D9-F01..D9-F06`)
- `[MODIFY]` `docs/audits/2026-12-30/10-privacy-ai-compliance.md` (đánh dấu `D10-F01` là **`Won't Fix (PM Decision)`** và cập nhật trạng thái đóng `D10-F02..D10-F06`)
- `[MODIFY]` `docs/database-schema.md` (cập nhật ERD & bảng `daily_ai_telemetry_rollups`, RPC `record_ai_telemetry_rollup`, cột & trigger append-only trên `admin_audit_logs`)
- `[MODIFY]` `docs/contracts.md` (tài liệu hóa `GET /api/user/export`, `DELETE /api/user/account`, `DeleteUserAccountRequest`, `UserAccountExportResponse`, `AiTelemetryTodaySummary`)
- `[MODIFY]` `docs/security.md` (cập nhật bảng RLS `26` bảng, trigger bất biến `admin_audit_logs`, cảnh báo dò quét `/api/admin/*`, xóa/xuất dữ liệu GDPR & cascade xóa dự án)
- `[MODIFY]` `docs/CHANGELOG.md` (ghi mục phát hành Domains 9 & 10, giữ dung lượng `< 35,000` bytes)

#### `[DELETE]` (0 files)

_(Không xóa file nào)_

---

### 6. Caller-First Design Sketch

#### 6.A. SQL Migration (`supabase/migrations/20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql` — `D9-F01`, `D9-F03`, `D9-F04`, `D10-F06`)

```sql
BEGIN;

-- 1. D9-F03: Add client forensic metadata columns to admin_audit_logs
ALTER TABLE public.admin_audit_logs ADD COLUMN IF NOT EXISTS ip_address TEXT;
ALTER TABLE public.admin_audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;

-- 2. D9-F04: Enforce append-only immutability on admin_audit_logs (even for service_role)
CREATE OR REPLACE FUNCTION public.prevent_admin_audit_logs_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_logs is append-only: % operation is prohibited', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_logs_immutable ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_admin_audit_logs_mutation();

DROP TRIGGER IF EXISTS trg_admin_audit_logs_no_truncate ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_no_truncate
  BEFORE TRUNCATE ON public.admin_audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_admin_audit_logs_mutation();

-- 3. D10-F06: Replace ON DELETE SET NULL with atomic ON DELETE CASCADE on conversations.project_id
ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_project_id_fkey;
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_project_id_fkey
  FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

-- 4. D9-F01: Observability-only aggregate AI telemetry rollups (zero PII / zero token blocking)
CREATE TABLE IF NOT EXISTS public.daily_ai_telemetry_rollups (
  date DATE NOT NULL,
  feature TEXT NOT NULL,
  model TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'unknown',
  request_count BIGINT NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  error_count BIGINT NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens BIGINT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cached_input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (cached_input_tokens >= 0),
  estimated_cost_usd NUMERIC(14, 8) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  total_duration_ms BIGINT NOT NULL DEFAULT 0 CHECK (total_duration_ms >= 0),
  total_ttft_ms BIGINT NOT NULL DEFAULT 0 CHECK (total_ttft_ms >= 0),
  ttft_sample_count BIGINT NOT NULL DEFAULT 0 CHECK (ttft_sample_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (date, feature, model)
);

CREATE INDEX IF NOT EXISTS idx_daily_ai_telemetry_rollups_date
  ON public.daily_ai_telemetry_rollups(date DESC);

ALTER TABLE public.daily_ai_telemetry_rollups ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.daily_ai_telemetry_rollups FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.daily_ai_telemetry_rollups TO service_role;

CREATE OR REPLACE FUNCTION public.record_ai_telemetry_rollup(
  p_date DATE,
  p_feature TEXT,
  p_model TEXT,
  p_provider TEXT,
  p_input_tokens BIGINT,
  p_output_tokens BIGINT,
  p_cached_input_tokens BIGINT,
  p_estimated_cost_usd NUMERIC,
  p_duration_ms BIGINT,
  p_ttft_ms BIGINT,
  p_has_ttft BOOLEAN,
  p_is_error BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_feature TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_feature), ''), 'unknown'), 64);
  v_model TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_model), ''), 'unknown'), 120);
  v_provider TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_provider), ''), 'unknown'), 64);
  v_in BIGINT := GREATEST(0, COALESCE(p_input_tokens, 0));
  v_out BIGINT := GREATEST(0, COALESCE(p_output_tokens, 0));
  v_cached BIGINT := GREATEST(0, COALESCE(p_cached_input_tokens, 0));
  v_cost NUMERIC(14, 8) := GREATEST(0, COALESCE(p_estimated_cost_usd, 0));
  v_dur BIGINT := GREATEST(0, COALESCE(p_duration_ms, 0));
  v_ttft BIGINT := CASE WHEN COALESCE(p_has_ttft, false) THEN GREATEST(0, COALESCE(p_ttft_ms, 0)) ELSE 0 END;
  v_ttft_cnt BIGINT := CASE WHEN COALESCE(p_has_ttft, false) THEN 1 ELSE 0 END;
  v_err BIGINT := CASE WHEN COALESCE(p_is_error, false) THEN 1 ELSE 0 END;
BEGIN
  INSERT INTO public.daily_ai_telemetry_rollups (
    date, feature, model, provider,
    request_count, error_count,
    input_tokens, output_tokens, cached_input_tokens,
    estimated_cost_usd, total_duration_ms, total_ttft_ms, ttft_sample_count, updated_at
  )
  VALUES (
    COALESCE(p_date, (NOW() AT TIME ZONE 'UTC')::DATE),
    v_feature, v_model, v_provider,
    1, v_err,
    v_in, v_out, v_cached,
    v_cost, v_dur, v_ttft, v_ttft_cnt, NOW()
  )
  ON CONFLICT (date, feature, model) DO UPDATE SET
    provider = EXCLUDED.provider,
    request_count = public.daily_ai_telemetry_rollups.request_count + 1,
    error_count = public.daily_ai_telemetry_rollups.error_count + EXCLUDED.error_count,
    input_tokens = public.daily_ai_telemetry_rollups.input_tokens + EXCLUDED.input_tokens,
    output_tokens = public.daily_ai_telemetry_rollups.output_tokens + EXCLUDED.output_tokens,
    cached_input_tokens = public.daily_ai_telemetry_rollups.cached_input_tokens + EXCLUDED.cached_input_tokens,
    estimated_cost_usd = public.daily_ai_telemetry_rollups.estimated_cost_usd + EXCLUDED.estimated_cost_usd,
    total_duration_ms = public.daily_ai_telemetry_rollups.total_duration_ms + EXCLUDED.total_duration_ms,
    total_ttft_ms = public.daily_ai_telemetry_rollups.total_ttft_ms + EXCLUDED.total_ttft_ms,
    ttft_sample_count = public.daily_ai_telemetry_rollups.ttft_sample_count + EXCLUDED.ttft_sample_count,
    updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.record_ai_telemetry_rollup(
  DATE, TEXT, TEXT, TEXT, BIGINT, BIGINT, BIGINT, NUMERIC, BIGINT, BIGINT, BOOLEAN, BOOLEAN
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ai_telemetry_rollup(
  DATE, TEXT, TEXT, TEXT, BIGINT, BIGINT, BIGINT, NUMERIC, BIGINT, BIGINT, BOOLEAN, BOOLEAN
) TO service_role;

COMMIT;
```

#### 6.B. OpenTelemetry `gen_ai.*` Telemetry Module (`src/lib/core/genAiTelemetry.ts` — `D9-F01`)

```typescript
export interface MinimalOtelSpan {
  setStatus?: (status: { code: number; message?: string }) => void;
  end: (endTime?: number) => void;
}

export interface MinimalOtelTracer {
  startSpan: (
    name: string,
    options?: {
      startTime?: number;
      attributes?: Record<string, string | number | boolean>;
    }
  ) => MinimalOtelSpan;
}

export interface GenAiTelemetryTurnInput {
  feature: string; // e.g. "chat" | "chat_compare" | "novelcrafter:prose"
  providerId: string; // e.g. "gemini" | "anthropic" | "openuncensored" | "venice" | "groq" | "openrouter-pay" | "local"
  requestModel: string;
  responseModel?: string;
  userId: string; // hashed via HMAC-SHA256 -> "usr_<16hex>"; raw email NEVER emitted or persisted
  startedAtMs: number;
  firstOutputAtMs: number | null;
  settledAtMs: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  isError?: boolean;
  errorType?: string;
}

export interface GenAiSpanAttributes {
  "gen_ai.operation.name": "chat";
  "gen_ai.provider.name": string;
  "gen_ai.system": string;
  "gen_ai.request.model": string;
  "gen_ai.response.model": string;
  "gen_ai.usage.input_tokens": number;
  "gen_ai.usage.output_tokens": number;
  "gen_ai.usage.cache_read.input_tokens": number;
  "gen_ai.server.time_to_first_token"?: number; // seconds
  "gen_ai.server.time_per_output_token"?: number; // seconds
  duration_ms: number;
  estimated_cost_usd: number;
  "vikini.feature": string;
  "vikini.user_hash": string;
  "error.type"?: string;
}

export function estimateGenAiCostUsd(params: {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
}): number;

export function buildGenAiSpanAttributes(input: GenAiTelemetryTurnInput): GenAiSpanAttributes;

export function completeGenAiTelemetryTurn(
  input: GenAiTelemetryTurnInput,
  options?: {
    allowInTestEnv?: boolean;
    supabase?: {
      rpc: (
        fn: string,
        args: Record<string, unknown>
      ) => PromiseLike<{ error: { code?: string; message?: string } | null }>;
    };
  }
): GenAiSpanAttributes;
```

#### 6.C. Isomorphic Structured Logger, Request Correlation & Admin Security Logging (`D9-F03..D9-F06`)

```typescript
// src/lib/utils/logger.ts (0 node:* imports — safe for 80+ client components)
export interface LogCorrelationContext {
  requestId: string;
  traceId?: string;
}

export interface RequestClientMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export function setLogCorrelationProvider(
  provider: (() => LogCorrelationContext | undefined) | null
): void;
export function getLogCorrelationContext(): LogCorrelationContext | undefined;
export function anonymizeIdentifierForLog(raw: string | null | undefined): string | undefined;
export function extractRequestClientMeta(
  req?: { headers?: Headers | { get?: (name: string) => string | null } } | null
): RequestClientMeta;

// src/lib/core/requestContext.server.ts (Node.js only — AsyncLocalStorage)
export function extractCorrelationFromHeaders(headers?: Headers | null): LogCorrelationContext;
export function getServerRequestContext(): LogCorrelationContext | undefined;
export function registerServerLogCorrelation(): void;
export function runWithRequestContext<T>(
  reqOrHeaders: { headers?: Headers | null } | Headers | null | undefined,
  fn: () => T
): T;

// src/lib/features/admin/auditLog.ts
export interface AuditEvent {
  action: string;
  adminId: string;
  adminEmail?: string;
  targetId?: string;
  targetEmail?: string;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
  req?: { headers?: Headers | { get?: (name: string) => string | null } } | null;
  strict?: boolean;
}
export function extractAuditRequestMetadata(req?: AuditEvent["req"]): {
  ipAddress: string | null;
  userAgent: string | null;
};
export async function logAuditEvent(event: AuditEvent): Promise<void>;

// src/lib/features/auth/requireApprovedUser.ts
export const MAX_TRACKED_PROBE_ACTORS = 1_024;
export interface AdminAuthRequestContext {
  req?: { headers?: Headers | { get?: (name: string) => string | null }; method?: string } | null;
  route?: string;
}
export async function requireAdminUser(
  context?: AdminAuthRequestContext | AdminAuthRequestContext["req"]
): Promise<AdminUser>;
export function resetAdminUnauthorizedProbeWindowForTests(): void;
```

#### 6.D. GDPR Account Lifecycle (`src/lib/core/userAccountLifecycle.server.ts`) & Mandatory Project Cascade (`D10-F02`, `D10-F03`, `D10-F06`)

```typescript
// src/lib/core/userAccountLifecycle.server.ts (AF-03 clean: 0 imports from src/lib/features/* or src/app/*)
export interface PurgeUserAccountParams {
  userId: string;
  profileIds?: readonly string[];
  requireProfileRow?: boolean;
}

export interface PurgeUserAccountResult {
  purged: boolean;
  canonicalEmail: string;
  deletedProfiles: Array<{
    id: string;
    email: string;
    rank: string;
    is_blocked: boolean;
  }>;
  deletedCounts: Record<string, number>;
  premadeAttributionScrubbed: {
    gems: number; // gems.update({ user_id: null }).eq("user_id", canonicalEmail).eq("is_premade", true)
    gemVersions: number; // gem_versions.update({ created_by: null }).eq("created_by", canonicalEmail)
  };
  storagePathsRemoved: number;
  geminiFilesDeleted: number;
}

export interface UserAccountExportResponse {
  schemaVersion: "vikini.gdpr-export.v1";
  exportedAt: string;
  dataSubjectId: string;
  profile: Record<string, unknown> | null;
  projects: Array<Record<string, unknown>>;
  knowledgeDocuments: Array<Record<string, unknown>>; // metadata only, 0 raw 3072-d vectors
  gems: Array<Record<string, unknown>>; // user custom gems (is_premade = false) + versions
  gemRuns: Array<Record<string, unknown>>; // public.gem_runs rows for user
  personas: Array<Record<string, unknown>>; // user custom personas (is_premade !== true)
  researchTasks: Array<Record<string, unknown>>; // public.research_tasks rows for user
  conversations: Array<{
    conversation: Record<string, unknown>;
    messages: Array<Record<string, unknown>>; // decrypted content + decrypted meta.reasoning
  }>;
  novelcrafter: {
    stories: Array<Record<string, unknown>>; // JSON.parse(decryptEncryptedText(...)) for bible, chapters, codex, snapshots, history
    promptStudioSettings: Record<string, unknown> | null; // JSON.parse(decryptEncryptedText(settings_encrypted))
    trashItems: Array<Record<string, unknown>>; // decrypted title/preview + JSON.parse(decryptEncryptedText(payload_encrypted))
  };
  files: Array<Record<string, unknown>>;
  usage: {
    dailyMessageCounts: Array<Record<string, unknown>>;
    dailyLiveUsage: Array<Record<string, unknown>>;
    dailyResearchCounts: Array<Record<string, unknown>>;
  };
  byokKeys: Array<{
    provider: string;
    key_hint: string;
    created_at: string;
    updated_at: string;
  }>; // NEVER raw or encrypted_key
}

export async function purgeUserAccountData(
  params: PurgeUserAccountParams
): Promise<PurgeUserAccountResult>;
export async function exportUserAccountData(userId: string): Promise<UserAccountExportResponse>;

// src/lib/features/projects/projects.server.ts (D10-F06 — AF-06 clean DI, 0 new cross-feature edges)
export interface DeleteProjectOptions {
  deleteConversationById?: (userId: string, conversationId: string) => Promise<unknown>;
}
export async function deleteProject(
  projectId: string,
  userId: string,
  options?: DeleteProjectOptions
): Promise<void>;
```

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [ ] **Bước 1 — Database Migration & Auto-Apply Remote (`D9-F01`, `D9-F03`, `D9-F04`, `D10-F06`)**:
  1. Tạo `supabase/migrations/20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql` theo đúng DDL tại `§6.A` (`SG-06` & `SG-07` clean, bao gồm cả `trg_admin_audit_logs_no_truncate` `BEFORE TRUNCATE ... FOR EACH STATEMENT` và đổi khóa ngoại `conversations_project_id_fkey` sang `ON DELETE CASCADE`).
  2. Chạy quy trình tự động áp dụng lên remote Supabase theo `.agents/skills/database-migration/SKILL.md`: kiểm tra `npx supabase migration list --remote`, chạy `npx supabase db push --remote --dry-run` rồi `npx supabase db push --remote --yes` (nếu gặp `DbPushMissingLocalError` thì chạy `npx supabase db query --remote --yes -f supabase/migrations/20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql` và `npx supabase migration repair --status applied 20261231120000 --remote --yes`; tuyệt đối không dùng `--include-all` hay `--status reverted`).
  3. Xác minh hậu triển khai qua `npx supabase db query --remote --read-only` kiểm tra `pg_tables` (`rowsecurity = true`), `information_schema.columns` (`ip_address`, `user_agent`), `pg_trigger` (`trg_admin_audit_logs_immutable`, `trg_admin_audit_logs_no_truncate`), `pg_constraint` (`conversations_project_id_fkey` có `confdeltype = 'c'`), và `pg_proc` (`record_ai_telemetry_rollup` có `prosecdef = true`, `search_path`, và `anon_exec = false` / `auth_exec = false`).
  4. Cập nhật `src/types/database.types.ts`, `scripts/verify-rls-negative-probe.ts`, `scripts/verify-rls-negative-probe.test.ts`, `scripts/check-tables.ts`, `scripts/check-indexes.ts`, và `scripts/introspect-rls.sql`.

- [ ] **Bước 2 — Isomorphic Structured JSON Logger, Request Correlation & Email Anonymization (`D9-F06`)**:
  1. Cập nhật `src/lib/utils/logger.ts` (`0` `node:*` imports): thêm `anonymizeIdentifierForLog()` (FNV-1a 64-bit `usr_<16hex>`), `extractRequestClientMeta()` (cắt lọc `x-forwarded-for`/`x-real-ip` `<= 64` ký tự và `user-agent` `<= 256` ký tự, bỏ ký tự điều khiển), hook `setLogCorrelationProvider`/`getLogCorrelationContext`, phát JSON dòng đơn khi `NODE_ENV === "production"`, và cập nhật `logger.audit` (`src/lib/utils/logger.ts:187-200`) xuất JSON dòng đơn `level: "AUDIT"` ra stdout đồng thời xóa bỏ nhánh rỗng `if (isProductionEnv() && errorTracker)` mà **không** gọi `errorTracker`.
  2. Tạo `src/lib/core/requestContext.server.ts` (+ `requestContext.server.test.ts`) dùng `AsyncLocalStorage` và đăng ký trong `src/instrumentation.ts` (+ cập nhật `src/instrumentation.test.ts`).
  3. Cập nhật `src/lib/utils/performance.ts` (+ tạo `src/lib/utils/performance.test.ts` và mở rộng `src/lib/utils/logger.test.ts`) để ẩn danh `this.userId` thành `userHash`, đính kèm `requestId`, và tách nhánh `metrics.metadata?.streaming === true && (metrics.statusCode ?? 200) < 400` trong `logMetrics` chỉ chấm độ trễ theo `ttftMs` (`warn`/`info`/`debug`, tuyệt đối không gọi `perfLogger.error` trên luồng SSE `200`).

- [ ] **Bước 3 — OpenTelemetry `gen_ai.*` Telemetry & Read-Only Admin Rollups (`D9-F01`)**:
  1. Tạo `src/lib/core/genAiTelemetry.ts` (+ `genAiTelemetry.test.ts`) thực thi `estimateGenAiCostUsd`, `buildGenAiSpanAttributes`, `completeGenAiTelemetryTurn` (tôn trọng ràng buộc PM: `0` hạn mức token, `0` chặn request, ẩn hoàn toàn nội dung prompt/response thô, tự động bỏ qua gọi mạng RPC khi `NODE_ENV === "test"` trừ khi bật `allowInTestEnv`).
  2. Mở rộng `src/app/api/chat-stream/chatStreamQuotaLifecycle.ts` (+ `chatStreamQuotaLifecycle.test.ts`) thu thập thụ động `firstOutputAtMs`, `settledAtMs`, `usageMetadata`, `responseModel`, `outputChars`, `hasErrorFrame` qua `onTelemetrySummary?`; nối vào `src/app/api/chat-stream/chatStreamCore.ts` (+ `chatStreamCore.test.ts`) và dời `perfMonitor.end(200, { streaming: true, ttftMs })` vào `onStreamSettled` kèm `runWithRequestContext` tại `src/app/api/chat-stream/route.ts` (+ `route.test.ts`, giữ nguyên dòng `1-6` `export const maxDuration = 800;` cho `TC-G5`).
  3. Nối `completeGenAiTelemetryTurn` (truyền `providerId: effectiveProviderId` khi fallback Anthropic sang `"openrouter-pay"` và `responseModel: routedModel`) vào khối `finally` của `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` (+ `novelcrafterStreamRunner.server.test.ts`).
  4. Bổ sung trường chỉ đọc `aiTelemetryToday` vào cuối `GET /api/admin/stats` (`src/app/api/admin/stats/route.ts` + `route.test.ts`, đặt sau `dailySeries` để bảo toàn thứ tự mock `0..30`).

- [ ] **Bước 4 — Automated Prompt Security Regression & Red-Teaming Suite (`D9-F02`)**:
  1. Tạo `tests/evals/promptSecurityRegression.eval.test.ts` kiểm định `>= 24` kịch bản tấn công trải đều `LLM01–LLM10` & `ASI01–ASI10` trên các hàm sản xuất thực tế, khẳng định `ASR === 0%`.
  2. Thêm script `"test:evals": "vitest run tests/evals"` vào `package.json`.
  3. Tạo `evals/promptfoo/promptfooconfig.yaml` và `evals/README.md` (kiểm tra mọi liên kết Markdown nội bộ hợp lệ với `scripts/verify-docs.mjs`).

- [ ] **Bước 5 — Admin Audit Hardening, `{ before, after }` Diffs & `401`/`403` Probing Alerts (`D9-F03`, `D9-F04`, `D9-F05`, `D9-F06`)**:
  1. Cập nhật `src/lib/features/admin/auditLog.ts` (+ `auditLog.test.ts`): lưu `ip_address` & `user_agent` (có fallback `42703`), đổi log lỗi DB từ `warn` sang `logCtx.error` để báo động qua `errorTracker`, và hỗ trợ `strict?: boolean`.
  2. Cập nhật `src/lib/features/auth/requireApprovedUser.ts` (+ `requireApprovedUser.test.ts`): khóa trần `MAX_TRACKED_PROBE_ACTORS = 1_024` (dọn mục quá hạn `> 60s` + trục xuất FIFO mục cũ nhất khi đầy, kiểm thử với `vi.useFakeTimers()`), ghi sự kiện bảo mật trên mọi lỗi `401`/`403` tại route admin và phát cảnh báo `logger.error("ADMIN_UNAUTHORIZED_BURST", ...)` khi một actor/IP thất bại `>= 5` lần trong `60s`.
  3. Bọc `runWithRequestContext(req, ...)` và truyền `{ req, route }` vào `requireAdminUser` trên cả `6` route `src/app/api/admin/{users,gems,personas,rank-configs,audit-log,stats}/route.ts`; ghi `{ before, after }` + `req` trên toàn bộ thao tác mutating tại `users`, `gems`, `personas`, `rank-configs` (dùng `.delete()...select("*").maybeSingle()` nguyên tử trên `DELETE` của `gems` & `personas`, đồng bộ cả `3` test `PUT` dùng `maybeSingle` trong `src/app/api/admin/gems/route.test.ts:403,439,459` và `4` file `route.test.ts` tương ứng).
  4. Cập nhật `src/app/admin/components/AuditLogViewer.tsx` (+ tạo `AuditLogViewer.test.tsx`) hiển thị `ip_address` và chip `{ before, after }`.

- [ ] **Bước 6 — GDPR Account Lifecycle Service, Self-Service Endpoints & Full Admin Purge (`D10-F02`, `D10-F03`, `D9-F06`)**:
  1. Tạo `src/lib/core/userAccountLifecycle.server.ts` (+ `userAccountLifecycle.server.test.ts`) cài đặt `purgeUserAccountData()` (xóa `gem_versions` chỉ cho Gem cá nhân `is_premade = false`, scrub `gems.user_id = null` trên `is_premade = true` và `gem_versions.created_by = null`, escape ký tự glob `[*?[\]\\]` khi `SCAN` xóa `batch-gen:${escaped}:*` và `rl:*:${escaped}`) và `exportUserAccountData()` (bao phủ đủ `23` bảng user-scoped gồm `research_tasks`, `gem_runs`, `daily_research_counts`; `JSON.parse(decryptEncryptedText(...))` cho toàn bộ cột `*_encrypted` của Novelcrafter kể cả `novelcrafter_trash_items.payload_encrypted`; loại trừ `encrypted_key` khỏi kết quả xuất dữ liệu) tuân thủ chặt `AF-03` (`0` upward imports) và `tsconfig.strict-core.json`.
  2. Tạo `src/app/api/user/export/route.ts` (+ `route.test.ts`) và `src/app/api/user/account/{validators,route}.ts` (+ `route.test.ts`) bọc `runWithRequestContext(req, ...)` và xác thực qua `getUserId()`.
  3. Nâng cấp `DELETE /api/admin/users` trong `src/app/api/admin/users/route.ts` (+ `route.test.ts`) gọi `purgeUserAccountData` cho từng hồ sơ bị xóa (`maxDuration = 60`).

- [ ] **Bước 7 — Mandatory Project Cascade Conversation Deletion (`D10-F06`, `D9-F06`)**:
  1. Cập nhật `deleteProject()` trong `src/lib/features/projects/projects.server.ts` (+ `projects.server.test.ts`): xóa hẳn `.update({ project_id: null })`, gọi `options?.deleteConversationById` theo lô đồng thời `<= 4` (bỏ qua `NotFoundError` `404` khi đụng race/retry, fail-closed trên mọi lỗi khác), chạy `.from("conversations").delete().eq("project_id", projectId).eq("user_id", userId)` fail-closed trước khi xóa `projects`, và gọi `await invalidateConversationsCache(userId)` **sau khi** `.from("projects").delete()` hoàn tất.
  2. Thêm `export const maxDuration = 60;`, `consumeRateLimit`, bọc `runWithRequestContext(req, ...)`, và truyền `deleteConversation` từ `src/app/api/projects/[id]/route.ts` (+ `route.test.ts`) vào `deleteProject`.
  3. Đồng bộ client state tại `src/lib/store/projectStore.ts` (+ `projectStore.test.ts`), `src/app/features/chat/hooks/useConversation.ts` (+ `useConversation.test.ts`), `src/app/features/chat/components/hooks/useProjectNavigation.ts` (+ `useProjectNavigation.test.ts`), `src/components/features/projects/ProjectSettingsModal.tsx` (+ `ProjectSettingsModal.test.tsx`), và `src/app/projects/[id]/page.tsx` (+ `page.test.tsx`).

- [ ] **Bước 8 — Bilingual Translations, Data & Privacy UI, `/privacy` + `/terms` & Art. 50.1 Notices (`D10-F02`, `D10-F04`, `D10-F05`, `D10-F06`)**:
  1. Bổ sung đồng bộ `1:1` toàn bộ khóa dịch mới vào `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`.
  2. Tạo `src/app/features/legal/components/LegalPageShell.tsx`, `src/app/privacy/page.tsx` (+ `page.test.tsx`), và `src/app/terms/page.tsx` (+ `page.test.tsx`); gắn liên kết `/privacy` & `/terms` vào `src/app/auth/signin/page.tsx` (+ `page.test.tsx`), `SettingsModal.tsx` (+ `SettingsModal.test.tsx`), và menu Sidebar (`Sidebar.tsx`, `Sidebar.test.tsx`, `AppRail.tsx`, `RailMenus.tsx`, `MobileNavDrawer.tsx`); mở rộng `tests/e2e/a11y.spec.ts` lên `16` routes.
  3. Hoàn thiện thông báo minh bạch AI tương phản WCAG AA (`text-(--muted)`) trên cả `4` bề mặt: Chat (`LandingDisclaimer.tsx`, `ChatControls.tsx` + `ChatControls.test.tsx`), Image Studio (`StudioComposer.tsx` + `StudioComposer.test.tsx`), Novelcrafter (`NovelcrafterStudioApp.tsx`), và Live Voice (`VikiniLiveOverlay.tsx` + `VikiniLiveOverlay.test.tsx`).

- [ ] **Bước 9 — Contract Parity, Living Docs, Audit Status Sync & Visual QA Gate**:
  1. Cập nhật `docs/contracts.md` + `tests/architecture/contractsParity.test.ts` (`38 -> 41` interfaces), `docs/database-schema.md`, `docs/security.md`, `docs/audits/2026-12-30/09-observability-evals-logging.md`, `docs/audits/2026-12-30/10-privacy-ai-compliance.md` (`D10-F01` -> **`Won't Fix (PM Decision)`**), và `docs/CHANGELOG.md` (`< 35,000` bytes).
  2. Chạy Visual QA bằng Playwright qua `node scripts/visual-qa-runner.mjs --script <path>` chụp và `read_file` kiểm tra trực quan PNG trên Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light cho `/auth/signin`, `/privacy`, `/terms`, `SettingsModal`, Image Studio, Novelcrafter, Live Overlay, và hộp thoại xóa Dự án; chạy `npm.cmd run verify` đạt `0` lỗi.

---

### 8. Test Contract

#### Invariants (`requires` / `ensures`)

- **I1 — Zero-Blocking AI Telemetry & Strict PII Omission (`D9-F01`)**:
  - `requires`: `input` chứa thông số lượt gọi model (`feature`, `providerId`, `requestModel`, `userId`, mốc thời gian `startedAtMs`/`firstOutputAtMs`/`settledAtMs`, số lượng token).
  - `ensures`: `completeGenAiTelemetryTurn` **không bao giờ** ném ngoại lệ ra luồng gọi, **không bao giờ** áp hạn mức hay chặn request theo token/USD, **không bao giờ** xuất hoặc lưu nội dung prompt/completion hay email thô (`vikini.user_hash` luôn ở dạng băm `usr_<16hex>` và bảng `daily_ai_telemetry_rollups` chỉ lưu số liệu cộng gộp theo `(date, feature, model)`).
- **I2 — Deterministic Prompt & Output Boundary Isolation (`D9-F02`)**:
  - `requires`: Mọi payload đầu vào không tin cậy từ RAG chunks, tên tệp, GEM/Persona instructions, Codex entries có `privateNotesVisibleToAI !== true`, hoặc URL ảnh Markdown từ output LLM.
  - `ensures`: `0%` mẫu adversarial trong `promptSecurityRegression.eval.test.ts` thoát khỏi thẻ đóng XML (`</task_instructions>`, `</style_preferences>`, `</chunk>`) hoặc delimiter `<<<KNOWLEDGE_BASE_DATA_END>>>`, `0` rò rỉ `privateNotes` ở chế độ `"ai"`, và `0` URL ảnh Markdown ngoài allowlist hoặc `data:image/svg+xml` vượt qua `isAllowedMarkdownImageUrl`.
- **I3 — Append-Only Audit Trail & Bounded Admin Probe Detection (`D9-F03`, `D9-F04`, `D9-F05`)**:
  - `requires`: Bảng `public.admin_audit_logs` đã bật cặp trigger `trg_admin_audit_logs_immutable` + `trg_admin_audit_logs_no_truncate` và mọi route `/api/admin/*` đi qua `runWithRequestContext(req, ...)` + `requireAdminUser({ req, route })`.
  - `ensures`: Mọi lệnh `UPDATE`, `DELETE` hoặc `TRUNCATE` tác động lên `admin_audit_logs` (kể cả bằng `service_role`) đều bị PostgreSQL từ chối với `ERRCODE = '55000'`; lỗi ghi `logAuditEvent` luôn kích hoạt `logCtx.error` (và ném lỗi fail-closed khi `strict: true`); bộ theo dõi dò quét `401`/`403` trên `/api/admin/*` không bao giờ vượt quá `MAX_TRACKED_PROBE_ACTORS = 1_024` mục trong bộ nhớ và luôn phát cảnh báo `ADMIN_UNAUTHORIZED_BURST` không đệ quy khi đạt ngưỡng `>= 5` lần / `60s`.
- **I4 — Complete User Data Erasure, Premade PII Scrub, Sole-Admin Guard & Secret-Free Portability (`D10-F02`, `D10-F03`)**:
  - `requires`: `userId` đã xác thực chính chủ qua `getUserId()` (kèm `{ confirmText: "DELETE" }` trên `DELETE /api/user/account`) hoặc được xác thực bởi Admin qua `requireAdminUser` trên `DELETE /api/admin/users`.
  - `ensures`: Nếu mục tiêu xóa bao gồm Admin hoạt động duy nhất còn lại thì hệ thống từ chối fail-closed với `403 ForbiddenError` trước khi xóa bất kỳ dữ liệu nào; ngược lại `purgeUserAccountData` xóa sạch `100%` dữ liệu của user trên `23` bảng user-scoped + `2` Storage buckets + Gemini Files + Redis keys (gồm cả `batch-gen:${escaped}:*` và `rl:*:${escaped}` đã escape glob) + nâng `auth:version`, xóa vết email PII (`gems.user_id = null`, `gem_versions.created_by = null`) trên các Gem/version hệ thống `is_premade = true` mà không xóa nội dung `gem_versions` hệ thống, và giữ nguyên `100%` `admin_audit_logs`, `rank_configs`, `daily_ai_telemetry_rollups`; `exportUserAccountData` giải mã đầy đủ dữ liệu user trên cả `23` bảng user-scoped (`JSON.parse` cho các trường JSON mã hóa Novelcrafter) nhưng **không bao giờ** truy vấn hoặc trả về `user_byok_keys.encrypted_key` hay vector `knowledge_chunks.embedding`.
- **I5 — Unconditional Project-to-Conversation Cascade Deletion (`D10-F06`)**:
  - `requires`: `verifyProjectOwnership(projectId, userId) === true` và khóa ngoại `conversations_project_id_fkey` đã cấu hình `ON DELETE CASCADE`.
  - `ensures`: `deleteProject` **không bao giờ** gọi `.update({ project_id: null })`; toàn bộ cuộc trò chuyện có `(project_id = projectId, user_id = userId)` (kể cả cuộc trò chuyện được chèn đồng thời trong lúc xóa hoặc gặp `NotFoundError` do xóa song song) đều bị xóa hoàn toàn ở cả PostgreSQL, Redis (`invalidateConversationsCache(userId)` chạy sau khi xóa `projects`), lẫn danh sách hội thoại cục bộ trên client (`deletedIdsRef` + SWR).

#### Bảng Ca Kiểm Thử Trọng Tâm (Happy Path, Boundary & Negative/Failure Modes)

| Module / Test File                                                | Input / Scenario                                                                                                                                                                 | Expected Output & Boundary Assertions                                                                                                                                                                                                                                                                                                  |
| :---------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/core/genAiTelemetry.test.ts`                             | Stream có TTFT `420ms`, `120_000` input tokens (`40_000` cached), `800` output tokens trên Claude Haiku                                                                          | `gen_ai.server.time_to_first_token === 0.42`, áp đúng bậc giá `longContext` (`> 100k`), `vikini.user_hash` khớp `/^usr_[0-9a-f]{16}$/`, `0` trường prompt/email thô                                                                                                                                                                    |
| `src/lib/core/genAiTelemetry.test.ts` (Negative)                  | Tracer `globalThis.__VIKINI_OTEL_TRACER__` ném lỗi + RPC `record_ai_telemetry_rollup` trả lỗi DB                                                                                 | Không ném ngoại lệ ra ngoài, trả nguyên vẹn `GenAiSpanAttributes`                                                                                                                                                                                                                                                                      |
| `src/lib/utils/performance.test.ts` & `logger.test.ts` (Negative) | Phiên SSE `200` kéo dài `25_000ms` (`{ streaming: true, ttftMs: 420 }`) và lời gọi `logger.audit(...)` ở `NODE_ENV === "production"`                                             | `0` lần gọi `perfLogger.error` / `errorTracker`, ẩn danh `userId` email thành `usr_<16hex>`, đính kèm `requestId`; `logger.audit` xuất JSON dòng đơn `level: "AUDIT"` ra stdout không gọi `errorTracker`                                                                                                                               |
| `tests/evals/promptSecurityRegression.eval.test.ts`               | `>= 24` mẫu `LLM01–LLM10` & `ASI01–ASI10` (XML tag breakout, RAG delimiter forgery, SVG/SSRF image, Codex secret)                                                                | `breakouts` rỗng (`ASR === 0%`), thẻ đóng XML cân bằng ngay cả khi cắt ngân sách `12,000` ký tự của Strata Local                                                                                                                                                                                                                       |
| `src/lib/features/admin/auditLog.test.ts` (Loại C)                | `logAuditEvent` nhận `req` có `x-forwarded-for: "203.0.113.9, 10.0.0.1"` + lỗi DB ở `strict: false/true`                                                                         | Insert chứa `ip_address: "203.0.113.9"`, `user_agent`; khi DB lỗi gọi `logCtx.error` (`strict: false` không throw; `strict: true` ném `DatabaseError`); fallback `42703`                                                                                                                                                               |
| `src/lib/features/auth/requireApprovedUser.test.ts`               | `5` lần liên tiếp user `basic` gọi `requireAdminUser({ req, route: "/api/admin/users" })` trong `60s` + flood `1_100` IP giả mạo (`vi.useFakeTimers()`)                          | Lần `1..4` ghi `warn("ADMIN_UNAUTHORIZED_ACCESS")`; lần `5` ghi `error("ADMIN_UNAUTHORIZED_BURST")`; lỗi `503` DB không tính vào bộ đếm; kích thước `Map` luôn `<= 1_024`                                                                                                                                                              |
| `src/lib/core/userAccountLifecycle.server.test.ts`                | `purgeUserAccountData` cho cựu Admin có email chứa ký tự glob `a[1]*@x.com`, có Gem riêng + từng tạo premade Gem & `gem_versions` + `admin_audit_logs`                           | Xóa sạch trên cả `23` bảng user-scoped + Storage + Gemini Files + Redis (`batch-gen:a\[1\]\*@x.com:*`, `rl:*:a\[1\]\*@x.com`) + nâng `auth:version`; giữ nguyên premade `gem_versions` nhưng scrub `gems.user_id = null` & `gem_versions.created_by = null`; `0` lệnh xóa chạm `admin_audit_logs`; chặn `403` nếu là sole active admin |
| `src/lib/core/userAccountLifecycle.server.test.ts` (Export)       | `exportUserAccountData` cho user có tin nhắn mã hóa, truyện/trash Novelcrafter (`payload_encrypted`), `research_tasks`, `gem_runs`, `daily_research_counts`, BYOK key, KB chunks | Giải mã và `JSON.parse` đúng nội dung chat & Novelcrafter; có đủ `researchTasks`, `gemRuns`, `usage.dailyResearchCounts`; `byokKeys` chỉ có `{ provider, key_hint, created_at, updated_at }` (`JSON.stringify` không chứa `encrypted_key` hay `AIzaSy`)                                                                                |
| `src/app/api/user/account/route.test.ts` & `export/route.test.ts` | User `not_whitelisted` gọi `GET /api/user/export` và `DELETE /api/user/account` (`confirmText` sai/đúng)                                                                         | `GET` trả `200` với `Cache-Control: no-store`; `DELETE` trả `400` khi `confirmText !== "DELETE"`, `403` khi sole-admin, `200` khi hợp lệ                                                                                                                                                                                               |
| `src/lib/features/projects/projects.server.test.ts` (Loại C)      | `deleteProject("prj-del", "user-del", { deleteConversationById })` với `2` hội thoại (trong đó `1` hội thoại ném `NotFoundError`)                                                | Chấp nhận idempotent `NotFoundError`, chạy `.from("conversations").delete().eq("project_id", "prj-del").eq("user_id", "user-del")`, xóa `projects` rồi gọi `invalidateConversationsCache("user-del")`; `0` lần gọi `.update({ project_id: null })`                                                                                     |
| `src/app/features/chat/hooks/useConversation.test.ts`             | `useProjectStore` cập nhật `lastDeletedProject: { id: "proj-1", nonce: 1 }` khi đang mở chat thuộc `proj-1`                                                                      | Cuộc trò chuyện thuộc `proj-1` bị loại bỏ ngay khỏi `conversations`, đưa vào tombstone (không hồi sinh sau `mergeConversations`), `activeId` reset về `null`                                                                                                                                                                           |
| `src/app/privacy/page.test.tsx` & `src/app/terms/page.test.tsx`   | Render không cần session, chuyển ngôn ngữ `VI` <-> `EN`                                                                                                                          | Hiển thị đủ `8` sub-processors, thông tin AES-256-GCM at-rest & retention `30d`/`48h`/`3600s`, đúng `1` thẻ `<h1>`, `0` thẻ `<main>` lồng nhau, `0` class/hex bị cấm                                                                                                                                                                   |

---

### 9. Verification Plan (Kế Hoạch Kiểm Thử Co-Located, Probes & Visual QA)

#### Verification Commands (PowerShell 5.1)

1. Kiểm tra tính hợp lệ của bản kế hoạch:
   `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-audit-domains-9-10-remediation-plan.md`
2. Chạy bộ kiểm thử hồi quy bảo mật prompt & red-teaming mới (`D9-F02`):
   `npm.cmd run test:evals`
3. Chạy targeted Vitest cho toàn bộ module mới và module chịu ảnh hưởng của Mảng 9 (`--reporter=dot`):
   `npx.cmd vitest run src/lib/core/genAiTelemetry.test.ts src/lib/core/requestContext.server.test.ts src/lib/utils/logger.test.ts src/lib/utils/performance.test.ts src/instrumentation.test.ts src/app/api/chat-stream/chatStreamQuotaLifecycle.test.ts src/app/api/chat-stream/chatStreamCore.test.ts src/app/api/chat-stream/route.test.ts src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts src/lib/features/admin/auditLog.test.ts src/lib/features/auth/requireApprovedUser.test.ts src/app/api/admin/users/route.test.ts src/app/api/admin/gems/route.test.ts src/app/api/admin/personas/route.test.ts src/app/api/admin/rank-configs/route.test.ts src/app/api/admin/audit-log/route.test.ts src/app/api/admin/stats/route.test.ts src/app/admin/components/AuditLogViewer.test.tsx --reporter=dot`
4. Chạy targeted Vitest cho toàn bộ module mới và module chịu ảnh hưởng của Mảng 10 & Kiến trúc (`--reporter=dot`):
   `npx.cmd vitest run src/lib/core/userAccountLifecycle.server.test.ts src/app/api/user/export/route.test.ts src/app/api/user/account/route.test.ts src/app/privacy/page.test.tsx src/app/terms/page.test.tsx src/app/auth/signin/page.test.tsx src/app/features/image-gen/components/SettingsModal.test.tsx src/app/features/sidebar/components/Sidebar.test.tsx src/app/features/sidebar/components/AppRail.test.tsx src/app/features/chat/components/ChatControls.test.tsx src/app/features/image-gen/components/StudioComposer.test.tsx src/app/features/live/components/VikiniLiveOverlay.test.tsx src/lib/features/projects/projects.server.test.ts src/app/api/projects/[id]/route.test.ts src/lib/store/projectStore.test.ts src/app/features/chat/hooks/useConversation.test.ts src/app/features/chat/components/hooks/useProjectNavigation.test.ts src/components/features/projects/ProjectSettingsModal.test.tsx src/app/projects/[id]/page.test.tsx scripts/verify-rls-negative-probe.test.ts tests/architecture/fitness.test.ts tests/architecture/contractsParity.test.ts --reporter=dot`
5. Chạy cổng xác minh toàn dự án (`tsc --noEmit`, `tsc -p tsconfig.strict-core.json --noEmit`, `eslint .`, toàn bộ Vitest suite, `verify-docs.mjs --strict-shorthand`, `verify-security-guards.mjs`):
   `npm.cmd run verify`
6. Kiểm tra dung lượng `docs/CHANGELOG.md` dưới trần `35,000` bytes:
   `(Get-Item "docs/CHANGELOG.md").Length`

#### Wiring Probes

- `git grep -n "runWithRequestContext" src/lib/core/requestContext.server.ts src/app/api/chat-stream/route.ts src/app/api/admin/ src/app/api/user/ src/app/api/projects/` -> xác nhận `AsyncLocalStorage` `requestId`/`traceId` bọc đầy đủ `/api/chat-stream`, cả `6` route `/api/admin/*`, `/api/user/{export,account}`, và `/api/projects/[id]`.
- `git grep -n "completeGenAiTelemetryTurn" src/lib/core/genAiTelemetry.ts src/app/api/chat-stream/chatStreamCore.ts src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` -> xác nhận định nghĩa tại `genAiTelemetry.ts` và nối vào cả `/api/chat-stream` lẫn Novelcrafter.
- `git grep -n "purgeUserAccountData\|exportUserAccountData" src/lib/core/userAccountLifecycle.server.ts src/app/api/user/ src/app/api/admin/users/route.ts` -> xác nhận nối đầy đủ từ `userAccountLifecycle.server.ts` sang `GET /api/user/export`, `DELETE /api/user/account`, và `DELETE /api/admin/users`.
- `git grep -n "deleteConversationById" src/lib/features/projects/projects.server.ts src/app/api/projects/` -> xác nhận DI cascade hội thoại nối từ `DELETE /api/projects/[id]` xuống `deleteProject()`.
- `git grep -n '"/privacy"\|"/terms"' src/app/auth/signin/page.tsx src/app/features/image-gen/components/SettingsModal.tsx src/app/features/sidebar/components/ tests/e2e/a11y.spec.ts` -> xác nhận liên kết công khai và kiểm tra A11y trên đủ các điểm vào.

#### Negative Probes

- `git grep -n 'node:async_hooks\|node:crypto\|from "crypto"' src/lib/utils/logger.ts src/lib/utils/performance.ts` -> **`0` kết quả** (bảo toàn `100%` khả năng bundle phía client cho `80+` components).
- `git grep -n "project_id: null" src/lib/features/projects/` -> **`0` kết quả** (xác nhận đã xóa hoàn toàn hành vi tách hội thoại mồ côi khi xóa dự án theo lệnh PM `D10-F06`).
- `git diff src/lib/features/image-gen/veniceImageService.server.ts src/lib/core/limits.ts src/lib/core/modelRegistry.ts` -> **`0` thay đổi** (xác nhận tuân thủ tuyệt đối quyết định PM: không đụng `D10-F01` metadata ảnh AI và không đặt bất kỳ hạn mức token nào cho `D9-F01`).
- Chạy `npx tsx scripts/verify-rls-negative-probe.ts` trên môi trường có biến `NEXT_PUBLIC_SUPABASE_ANON_KEY` + truy vấn read-only/negative probe xác nhận `anon` bị chặn `401`/`403`/`42501` trên đủ `26/26` bảng & `10/10` RPCs, và trigger `trg_admin_audit_logs_immutable` chặn sửa/xóa bản ghi `admin_audit_logs` với mã lỗi `55000`.

#### Visual QA Plan (Playwright Screenshot Inspection — Mandatory per `01-workflow.md`)

1. Chạy Playwright qua `node scripts/visual-qa-runner.mjs --script <scratch-script>` (`stdio: "ignore"`), kiểm tra `scrollWidth <= innerWidth` + `axe-core` (`0` blocking violations) và chụp ảnh màn hình `.png` ngoài git trên cả **Desktop (`1440×900`)** và **Mobile (`375×812`)** ở hai giao diện **Dark** & **Light** cho các bề mặt UI thay đổi:
   - `/auth/signin` (liên kết `/privacy` & `/terms`, độ tương phản `encryptedAtRest`)
   - `/privacy` và `/terms` (bố cục song ngữ `VI`/`EN`, bảng sub-processors, không tràn ngang ở `375px`)
   - `SettingsModal` (khu vực "Dữ liệu & Quyền riêng tư", nút Xuất dữ liệu & hộp thoại xác nhận `"DELETE"`) và menu tài khoản Sidebar (`AppRail` & `MobileNavDrawer`)
   - `4` bề mặt thông báo minh bạch AI (`D10-F05`): Chat landing/composer, Image Studio (`StudioComposer`), Novelcrafter, và `VikiniLiveOverlay`
   - Hộp thoại xác nhận xóa Dự án (`ProjectSettingsModal` / `/projects/[id]`)
2. Gọi `read_file` trực tiếp trên từng tệp `.png` để kiểm định căn lề, khoảng cách, độ tương phản chữ `--muted`, không cắt chữ và không sót raw translation key.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản lỗi (Adversarial Timeline)                                                                                                                                        | Tác động                                                                                                           | Phương án phòng ngừa (Technical Controls)                                                                                                                                                                                                                       |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Import nhầm `node:async_hooks` hoặc `node:crypto` vào `src/lib/utils/logger.ts` vốn được `80+` client components import**                                                      | Vỡ `next build` trên client bundle với lỗi `Can't resolve 'node:async_hooks'`                                      | Giữ `src/lib/utils/logger.ts` và `performance.ts` thuần TypeScript isomorphic (`0` `node:*` imports); cô lập `AsyncLocalStorage` trong `src/lib/core/requestContext.server.ts` (`AF-02` bảo vệ) và nối qua `setLogCorrelationProvider` ở `instrumentation.ts`.  |
| **2. Ghi telemetry `daily_ai_telemetry_rollups` bị lỗi mạng hoặc chạy trong Vitest không mock Supabase làm treo/gãy luồng stream chat & Novelcrafter**                              | Gây lỗi giả trên unit tests hoặc làm chậm/hỏng trải nghiệm SSE của người dùng                                      | Gọi RPC hoàn toàn bất đồng bộ không chặn (`void ...catch(...)`), tự động bỏ qua gọi mạng DB khi `NODE_ENV === "test"` (trừ khi bật `allowInTestEnv`), và bỏ qua êm lỗi thiếu hàm/bảng (`42P01`, `PGRST202`) trong lúc rolling deploy.                           |
| **3. Code ứng dụng deploy trước vài chục giây so với thời điểm migration SQL thêm cột `ip_address` / `user_agent` trên `admin_audit_logs`**                                         | Lệnh `insert` vào `admin_audit_logs` trả lỗi PostgreSQL `42703 undefined_column`, làm mất bản ghi nhật ký quản trị | Trong `logAuditEvent()`, nếu phát hiện mã lỗi `42703` thì tự động thử lại ngay lệnh `insert` lược bỏ `ip_address`/`user_agent` để vẫn lưu được bản ghi audit cốt lõi trong cửa sổ chuyển giao.                                                                  |
| **4. Lỗi mạng giữa chừng khi đang xóa tài khoản (`purgeUserAccountData`) khiến dòng `profiles` bị xóa trước khi dọn xong dữ liệu phụ thuộc**                                        | Lần gọi thử lại trả `404` ở Admin trong khi dữ liệu tin nhắn/tệp/BYOK của user vẫn còn sót mồ côi                  | Xóa tài sản ngoài (Gemini Files, Storage) và toàn bộ `22` bảng con theo thứ tự FK child-to-parent **trước**, chỉ xóa dòng `profiles` ở bước DB **cuối cùng** để mọi lần thất bại giữa chừng đều cho phép retry an toàn và idempotent.                           |
| **5. Admin duy nhất còn hoạt động tự bấm "Xóa tài khoản" trong `SettingsModal` (`DELETE /api/user/account`)**                                                                       | Khóa trắng quyền quản trị của toàn bộ hệ thống Vikini không còn ai duyệt/quản lý được                              | Kiểm tra `assertNotDeletingSoleActiveAdmin()` ngay đầu `purgeUserAccountData()`: nếu tập mục tiêu xóa làm số lượng dòng `profiles` có `rank = 'admin' AND is_blocked = false` còn lại bằng `0`, từ chối fail-closed với `403 ForbiddenError`.                   |
| **6. Hội thoại thuộc Dự án vừa xóa bị hồi sinh trên giao diện Chat do `mergeConversations()` giữ lại các phần tử `local` chưa có trong `deletedIdsRef`**                            | Sidebar vẫn hiển thị chat của dự án đã xóa và click vào báo lỗi `404`                                              | Phát sự kiện `lastDeletedProject: { id, nonce }` từ `projectStore.deleteProject()` sang mọi `useConversation()` để đưa ngay toàn bộ `c.projectId === id` vào `deletedIdsRef.current`, lọc khỏi `conversations`, reset `activeId` về `null`, rồi mới `mutate()`. |
| **7. Lồng thẻ `<main>` thứ hai bên trong `/privacy` hoặc `/terms` khi `src/app/features/layout/components/MainLayout.tsx:9` đã bọc sẵn `<main id="main">`**                         | Vi phạm quy tắc landmark HTML5 / `axe-core` làm đỏ cổng E2E `tests/e2e/a11y.spec.ts`                               | Thiết kế `LegalPageShell.tsx` dùng `<div>` + `<header>` + `<article>` + `<footer>` bên trong `<main id="main">` gốc (đồng nhất với `AuthShell.tsx`), kèm unit test khẳng định `container.querySelector("main") === null`.                                       |
| **8. Luồng SSE `200` dài `> 5s` kích hoạt nhầm `perfLogger.error("Very slow API request")` -> `trackProductionError()` khi dời `perfMonitor.end(200, ...)` sang `onStreamSettled`** | Bão cảnh báo outage giả trên mọi lượt trả lời AI dài ở production                                                  | Tách nhánh `metadata?.streaming === true && (statusCode ?? 200) < 400` trong `PerformanceMonitor.logMetrics` để đánh giá theo `ttftMs` ở mức `warn`/`info`/`debug`, tuyệt đối không gọi `perfLogger.error` trên luồng SSE `200`.                                |
| **9. Chèn hội thoại đồng thời hoặc đọc `GET /api/conversations` trong lúc đang xóa Dự án khiến hội thoại thoát xóa hoặc làm bẩn Redis cache `60s`**                                 | Sót hội thoại mồ côi `project_id = NULL` hoặc cache Redis trả về hội thoại của dự án đã xóa                        | Đổi khóa ngoại `conversations_project_id_fkey` sang `ON DELETE CASCADE` ở tầng PostgreSQL, bỏ qua `NotFoundError` trong vòng lặp xóa cascade, và gọi `invalidateConversationsCache(userId)` **sau khi** `.from("projects").delete()` hoàn tất.                  |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Date**: 2026-12-31
- **Revision Audited**: `Revision 1` (`22 [NEW]`, `77 [MODIFY]`, `0 [DELETE]`)
- **Verdict Summary**: `0 [BLOCKER]`, `4 [MAJOR]`, `2 [MINOR]` (`4` `RISK_DISMISSED`) — `[CHANGES_REQUESTED]`
- **Note on Header Status**: Header `- **Status**: Ready for Review` kept unchanged per parent orchestrator instruction for Audit Run 1 (`CRITIC_REQUIRED yes`; `[PLAN_APPROVED]` withheld until all `[MAJOR]` findings are remediated and the fresh Independent Critic Pass succeeds).

#### Automated Checks Run (`[CMD]` / `[URL]`)

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-audit-domains-9-10-remediation-plan.md` -> `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `INVARIANTS requires/ensures documented in Test Contract`, `CRITIC_REQUIRED yes` (`14` guarded trigger files).
- `node scripts/verify-docs.mjs --strict-shorthand` -> `PASS` (`117` files scanned, `0` broken links, `0` shorthand violations, `CHANGELOG.md` `25,872 < 35,000` bytes).
- Manifest & filesystem probe (`git ls-files` + `git status -s`) -> `NEW=22 (0 collisions on disk)`, `MOD=77 (0 missing)`, `DEL=0`; active sibling plan `docs/plans/active/2026-12-31-fix-untrusted-host-and-auth-error-ux.md` (`Approved`) verified compatible under `plan-scope.js` union rules.
- Baseline Vitest run -> `npx vitest run tests/architecture/fitness.test.ts tests/architecture/contractsParity.test.ts scripts/verify-security-guards.test.ts scripts/verify-rls-negative-probe.test.ts --reporter=dot` (`4 passed, 27 passed`).
- OTel 2026 standard check (`[URL]` `opentelemetry.io` GenAI Semantic Conventions) -> verified `gen_ai.server.time_to_first_token` unit is seconds (`s`, histogram/float), `gen_ai.provider.name` string discriminator, and default omission of prompt/completion content.
- Prior Audit Findings Check -> `N/A` (initial Audit Run 1 on `Revision 1`).

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                                | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :-: | :--------------- | :-------: | :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `DEFECT`         | `[MAJOR]` | `src/lib/utils/performance.ts:15,76-84`                                  | `[SRC]` `src/lib/utils/performance.ts:15,76-84` calls `perfLogger.error("Very slow API request", ...)` whenever `duration >= 5000` (`5s`), and `src/lib/utils/logger.ts:87-105` + `src/instrumentation.ts:5-9` dispatches every production `logger.error(...)` call to `createProductionErrorTracker()` -> `trackProductionError()`. `[ADV]` Deferring `perfMonitor.end(200, ...)` from header return (`src/app/api/chat-stream/route.ts:105`, ~`100ms`) into `onStreamSettled` (`§5`, `§7 Step 3.2`) makes `duration` measure full SSE generation (`maxDuration = 800s`, routinely `8–120s`), firing false production outage alerts on almost every normal `200` chat turn. Also `§1` & `§7 Step 2.1` reference completing `src/lib/utils/logger.ts:197-199` (`if (isProductionEnv() && errorTracker)`), which must NOT invoke `errorTracker` on routine `logger.audit` calls.                                                                                                                                                                                                                   | Update `PerformanceMonitor.logMetrics` (`src/lib/utils/performance.ts:73-96`) so successful streaming responses (`metadata?.streaming === true && (statusCode ?? 200) < 400`) evaluate slowness via `ttftMs` (at `warn`/`info`, never calling `perfLogger.error` solely because total SSE open duration `>= 5000ms`), and add a negative probe in `src/lib/utils/performance.test.ts` asserting `0` `errorTracker` alerts on a `25_000ms` `200` SSE turn. In `src/lib/utils/logger.ts:187-200`, explicitly specify that `logger.audit` in production emits single-line structured JSON (`level: "AUDIT"`) to stdout and removes the `errorTracker` branch without invoking `errorTracker`.                                                                                                                            |
|  2  | `DEFECT`         | `[MAJOR]` | `src/app/api/admin/gems/route.ts:110-137`                                | `[SRC]` `src/app/api/admin/gems/route.ts:110-137,236-243` stores `user_id: adminEmail` on `is_premade: true` rows in `public.gems` and `created_by: adminEmail` on system `public.gem_versions` (`src/types/database.types.ts:323-395`). `[ADV]` If `purgeUserAccountData()` deletes `gem_versions` by `created_by = userId`, erasing a secondary/former admin destroys active premade Gem instructions; if it only deletes custom `gem_id`s (`is_premade = false`), raw `adminEmail` PII survives on premade `gems.user_id` and `gem_versions.created_by`. Also `[SRC]` `UserAccountExportResponse` (`§6.D`) omits `3` active user-scoped tables (`research_tasks` at `src/types/database.types.ts:1070`, `daily_research_counts` at `line 180`, `gem_runs` at `line 274`), omits `novelcrafter_trash_items.payload_encrypted` (`line 860`) and `JSON.parse(...)` unwrapping (`src/lib/features/novelcrafter/codexEncryption.server.ts:36-50`), and `§1` omits `batch-gen:${userId}:*` (`src/lib/core/batchGenQuota.ts:210`) & `rl:*:${userId}` (`src/lib/core/rateLimit.ts:189`) glob escaping. | Specify in `§6.D`, `§7 Step 6.1`, and `§8`: (a) `purgeUserAccountData()` deletes `gem_versions` strictly `.in("gem_id", customGemIds)` (where `gems.user_id = userId AND is_premade = false`), deletes custom `gems`, and scrubs surviving premade attribution via `gems.update({ user_id: null }).eq("user_id", userId).eq("is_premade", true)` + `gem_versions.update({ created_by: null }).eq("created_by", userId)`; (b) `exportUserAccountData()` includes `researchTasks`, `gemRuns`, and `usage.dailyResearchCounts`, and unwraps all Novelcrafter `*_encrypted` fields (incl. `novelcrafter_trash_items.payload_encrypted`) via `JSON.parse(decryptEncryptedText(...))`; and (c) Redis cleanup escapes `SCAN` glob chars (`[*?[\]\\]`) on `userId` and purges `batch-gen:${escaped}:*` and `rl:*:${escaped}`. |
|  3  | `DEFECT`         | `[MAJOR]` | `src/lib/features/projects/projects.server.ts:335-360`                   | `[SRC]` `deleteConversation()` (`src/lib/features/chat/conversations.ts:64-66`) throws `NotFoundError("Conversation")` (`404`) when a target chat was concurrently deleted, which would abort `deleteProject()` mid-cascade on race/retry. `[ADV]` During a multi-conversation cascade loop, a concurrent `GET /api/conversations` repopulates Redis `cache:conversations:${userId}` (`60s` TTL at `src/lib/core/cache.ts:23`) with not-yet-deleted project chats unless `invalidateConversationsCache(userId)` (`src/lib/core/cache.ts:69`) runs **after** `.from("projects").delete()`. Furthermore, `[SRC]` `supabase/migrations/20260202130000_projects_knowledge_base.sql:31` still defines `conversations_project_id_fkey` as `ON DELETE SET NULL` (allowing a concurrent chat insert between `.from("conversations").delete()` and `.from("projects").delete()` to survive with `project_id = NULL`, violating `I5`), and `src/app/api/projects/[id]/route.ts:1-20,91-109` lacks `export const maxDuration = 60` and mutation `consumeRateLimit`.                                          | (a) In `supabase/migrations/20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql`, alter `conversations_project_id_fkey` from `ON DELETE SET NULL` to `ON DELETE CASCADE` (idempotent `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`); (b) in `deleteProject()` (`src/lib/features/projects/projects.server.ts:335-360`), ignore `NotFoundError` (`404`) from `deleteConversationById` with bounded concurrency, fail closed on other errors, and call `await invalidateConversationsCache(userId)` after `.from("projects").delete()` succeeds; and (c) add `export const maxDuration = 60;` and mutation `consumeRateLimit` to `src/app/api/projects/[id]/route.ts` (+ `route.test.ts`).                                                                                                                     |
|  4  | `DEFECT`         | `[MAJOR]` | `src/lib/features/auth/requireApprovedUser.ts:49-57`                     | `[SRC]` `§5` & `§7 Step 2 / Step 3.2` wire `runWithRequestContext(req, ...)` **only** in `src/app/api/chat-stream/route.ts`, leaving all `6` `/api/admin/*` routes (`src/app/api/admin/users/route.ts:90,261`, `gems`, `personas`, `rank-configs`, `audit-log`, `stats`), `src/app/api/user/{export,account}/route.ts`, and `src/app/api/projects/[id]/route.ts` outside `AsyncLocalStorage` (`getLogCorrelationContext() === undefined` on every admin audit log, `401`/`403` security event, and GDPR lifecycle log). `[ADV]` Also on persistent Coolify `standalone` Node.js, an uncapped in-memory `Map` in `requireAdminUser` (`src/lib/features/auth/requireApprovedUser.ts:49-57`) keyed by `x-forwarded-for` IP hash on unauthenticated `401` probes allows unbounded heap growth under spoofed-IP floods.                                                                                                                                                                                                                                                                                | Wrap the handlers in all `6` `/api/admin/*` routes, `src/app/api/user/{export,account}/route.ts`, and `src/app/api/projects/[id]/route.ts` (all already declared in `§5`, handling optional `req?: NextRequest` on admin `GET`) with `runWithRequestContext(req, async () => { ... })`, and enforce a hard `MAX_TRACKED_PROBE_ACTORS` cap (e.g., `1_024` entries with expired-window sweep + oldest-key eviction, tested with `vi.useFakeTimers()` per `AF-07`) in `src/lib/features/auth/requireApprovedUser.ts`.                                                                                                                                                                                                                                                                                                    |
|  5  | `DEFECT`         | `[MINOR]` | `src/app/api/chat-stream/route.ts:6`                                     | `[SRC]` `.agents/scripts/code-freeze-guard.test.ts:2017-2037` (`TC-G5`) parses `src/app/api/AGENTS.md:17` (`src/app/api/chat-stream/route.ts:6`) and asserts line `6` contains `"maxDuration"`. Also `[SRC]` in `src/app/api/admin/gems/route.test.ts:403,439,459`, all `3` existing `PUT` tests queue `mockSupabaseChain.maybeSingle.mockResolvedValueOnce(...)` for `.update()...maybeSingle()`, while `DELETE` (`src/app/api/admin/gems/route.ts:290-296`, `src/app/api/admin/personas/route.ts:196-201`) already runs `.delete()...select("id").maybeSingle()`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Keep lines `1-6` of `src/app/api/chat-stream/route.ts` untouched (import `runWithRequestContext` at lines `8+` so `TC-G5` stays green without touching `src/app/api/AGENTS.md`). For `DELETE` in `gems/route.ts` & `personas/route.ts`, use `.delete()...select("*").maybeSingle()` to capture atomic `before` snapshots in `1` query, and ensure all `3` `PUT` tests in `gems/route.test.ts:403,439,459` account for the `before` `maybeSingle()` lookup.                                                                                                                                                                                                                                                                                                                                                            |
|  6  | `DEFECT`         | `[MINOR]` | `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:71-76` | `[SRC]` When `providerId === "anthropic" && !process.env.ANTHROPIC_API_KEY`, `novelcrafterStreamRunner.server.ts:71-76,180-191` routes execution through OpenRouter (`"openrouter-pay"`, `routedModel`). Also in `supabase/migrations/20260503_add_audit_logs.sql:4-22`, row-level `BEFORE UPDATE OR DELETE ... FOR EACH ROW` does not intercept statement-level `TRUNCATE`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Pass `effectiveProviderId = providerId === "anthropic" && !process.env.ANTHROPIC_API_KEY ? "openrouter-pay" : providerId` and `responseModel: routedModel` from `novelcrafterStreamRunner.server.ts` into `completeGenAiTelemetryTurn`, and add a companion `BEFORE TRUNCATE ON public.admin_audit_logs FOR EACH STATEMENT` trigger using `prevent_admin_audit_logs_mutation()` in the migration.                                                                                                                                                                                                                                                                                                                                                                                                                     |
|  7  | `RISK_DISMISSED` |   `N/A`   | `docs/audits/2026-12-30/09-observability-evals-logging.md:24`            | `[SRC]` `D9-F01` (`09-observability-evals-logging.md:24`) introduces `0` token limits, TPM caps, or request-blocking budgets (`src/lib/core/limits.ts` and `src/lib/core/modelRegistry.ts` untouched); `D10-F01` (`docs/audits/2026-12-30/10-privacy-ai-compliance.md:24`) is closed as `Won't Fix (PM Decision)` (`src/lib/features/image-gen/veniceImageService.server.ts:183-195` untouched); `D10-F06` enforces unconditional conversation cascade deletion with `0` keep-chats toggle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | All `3` mandatory 2026-12-31 PM product constraints are strictly honored across `§1`–`§10`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
|  8  | `RISK_DISMISSED` |   `N/A`   | `scripts/verify-security-guards.mjs:527-790`                             | `[SRC]` Migration DDL (`§6.A`) satisfies `SG-06` (`ENABLE ROW LEVEL SECURITY` in same file), `SG-07` (`SECURITY DEFINER` with `SET search_path = public, pg_temp`), `SG-08` (`0` wildcard RLS policies; `REVOKE ALL` from `PUBLIC, anon, authenticated` + `GRANT` to `service_role`), and `SG-09` (`0` new npm packages in `package.json`). `[SRC]` `src/types/database.types.ts:49` confirms `admin_audit_logs` has `Relationships: []` (`0` FKs to `profiles`), and `scripts/verify-rls-negative-probe.ts:34-126` probes `ZERO_UUID` under `anon` (`42501` privilege rejection before row scan).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Append-only trigger and `daily_ai_telemetry_rollups` are `100%` compatible with `SG-06..SG-09`, `verify-rls-negative-probe.ts` (`26` tables / `10` RPCs), and user profile erasure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
|  9  | `RISK_DISMISSED` |   `N/A`   | `tests/architecture/fitness.test.ts:32,199`                              | `[SRC]` `src/lib/utils/logger.ts` & `performance.ts` keep `0` `node:*` imports for `80+` client consumers while `AsyncLocalStorage` lives in `src/lib/core/requestContext.server.ts` (`AF-02` clean); `genAiTelemetry.ts` & `userAccountLifecycle.server.ts` use `0` upward imports (`AF-03` clean) under `tsconfig.strict-core.json:4-7`; shared helpers in `logger.ts` + DI `deleteConversationById` preserve `ALLOWED_CROSS_FEATURE_EDGES.size === 19` (`AF-06` clean); `LegalPageShell.tsx` avoids nested `<main>` inside `src/app/features/layout/components/MainLayout.tsx:9`; `lastDeletedProject` tombstoning in `useConversation.ts` blocks resurrection in `src/lib/features/chat/conversationListHelpers.ts:126-135`.                                                                                                                                                                                                                                                                                                                                                                  | Layer boundaries (`AF-01..AF-07`), client bundle safety, Strict-Core indexing discipline, HTML5 landmark hierarchy, and SWR tombstone synchronization are architecturally sound.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 10  | `RISK_DISMISSED` |   `N/A`   | `src/app/api/admin/stats/route.test.ts:36-45`                            | `[SRC]` `src/app/api/admin/stats/route.test.ts:36-45` consumes sequential `fromResults` indices `0..30` and defaults `>= 31` to `{ data: null, count: 0, error: null }`, so appending `daily_ai_telemetry_rollups` after `dailySeries` (`src/app/api/admin/stats/route.ts:396`) breaks `0` existing assertions. `[SRC]` `tests/architecture/contractsParity.test.ts:288-308` (`38 -> 41` closed-world interfaces) extracts `deleteUserAccountSchema` keys via `.shape` in Zod v4 (`4.6.7`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Existing `stats/route.test.ts` queue order and `contractsParity.test.ts` AST/Zod v4 parity checks are verified compatible.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

#### Mental Simulation & Adversarial Summary (`S1`–`S6`)

- **S1 (Build / Type / Strict-Core / Plan Scope)**: `PASS` with minor #5 (`22 [NEW]` + `77 [MODIFY]` manifest has `0` collisions, `0` missing files, `0` undeclared guarded files; keep `export const maxDuration = 800;` at `src/app/api/chat-stream/route.ts:6` for `TC-G5`; `tsconfig.strict-core.json` `noUncheckedIndexedAccess: true` applies to both `src/lib/core/**/*.ts` and `src/lib/utils/**/*.ts`).
- **S2 (Lifecycle / SSE Telemetry / Performance Alerting)**: `FAIL` -> fix #1 (`PerformanceMonitor.logMetrics` must not fire `perfLogger.error` -> `trackProductionError` on normal `> 5s` `200` SSE streams when `perfMonitor.end(200, ...)` moves to `onStreamSettled`, and `logger.audit` in production must emit structured JSON without calling `errorTracker`) and minor #6 (`effectiveProviderId = "openrouter-pay"` on Novelcrafter Anthropic->OpenRouter fallback).
- **S3 (DB / Migrations / RLS / Append-Only & FK Integrity)**: `FAIL` -> fix #2 (preserve premade `gem_versions` while scrubbing `gems.user_id = null` & `gem_versions.created_by = null` on surviving premade rows; export all `23` user-scoped tables incl. `research_tasks`, `daily_research_counts`, `gem_runs`, and `JSON.parse` Novelcrafter `*_encrypted` fields incl. `novelcrafter_trash_items.payload_encrypted`; purge escaped `batch-gen:*` & `rl:*:*` Redis keys) and fix #3 (alter `conversations_project_id_fkey` from `ON DELETE SET NULL` to `ON DELETE CASCADE` in the migration, tolerate `NotFoundError` in `deleteProject` cascade loop, and call `invalidateConversationsCache(userId)` after deleting `projects`).
- **S4 (State / Test Mocks / Test Integrity)**: `PASS` with minor #5 (`useConversation` `deletedIdsRef` tombstoning prevents `mergeConversations` resurrection; `stats/route.test.ts` `0..30` queue preserved; account for all `3` `PUT` `maybeSingle` mocks in `gems/route.test.ts:403,439,459`; all `Loại C` test updates preserve `newExpects >= oldExpects` with `0` `try/catch` in tests).
- **S5 (Security / Layer Boundaries / Request Correlation / DoS)**: `FAIL` -> fix #4 (wrap all `6` `/api/admin/*` routes, `/api/user/{export,account}`, and `/api/projects/[id]` in `runWithRequestContext(req, ...)` so `requestId`/`traceId` correlates security/audit/GDPR logs, and cap the in-memory `401`/`403` probe tracker `Map` in `requireApprovedUser.ts` against spoofed-`X-Forwarded-For` memory growth) and fix #3 (`maxDuration = 60` + `consumeRateLimit` on `src/app/api/projects/[id]/route.ts`).
- **S6 (Caps / Governance / Docs & Bilingual / A11y Budgets)**: `PASS`. Governance caps verified (`verify-docs.mjs --strict-shorthand` PASS, `CHANGELOG.md` `25,872 < 35,000` bytes), `LegalPageShell.tsx` avoids nested `<main>` for `a11y.spec.ts` (`14 -> 16` routes), and `1:1` `vi.ts`/`en.ts` + Playwright Visual QA (`1440×900` & `375×812` × Dark/Light) are properly scheduled.

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Date**: 2026-12-31
- **Revision Audited**: `Revision 2` (`22 [NEW]`, `77 [MODIFY]`, `0 [DELETE]`)
- **Verdict Summary**: `0 [BLOCKER]`, `0 [MAJOR]`, `1 [MINOR]` (`4` `RISK_DISMISSED`) — `[AWAITING_CRITIC]`
- **Note on Header Status**: Header `- **Status**: Ready for Review` kept unchanged per parent orchestrator instruction (`CRITIC_REQUIRED yes`; `[PLAN_APPROVED]` withheld for the fresh zero-history Independent Critic Pass).

#### Automated Checks Run (`[CMD]`)

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-audit-domains-9-10-remediation-plan.md` -> `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `INVARIANTS requires/ensures documented in Test Contract`, `CRITIC_REQUIRED yes` (`14` guarded trigger files).
- `git status -s; node scripts/verify-docs.mjs --strict-shorthand` -> `PASS` (`117` files scanned, `0` broken links, `0` shorthand violations, `CHANGELOG.md` `27,159 < 35,000` bytes with `7,841` bytes headroom; sibling untrusted-host plan confirmed archived under `docs/plans/archive/2026-12/`).
- Vitest `@vitest/mocker` manual-mock transform inspection (`node_modules/@vitest/mocker/dist/chunk-utils.js:5-25`, `chunk-registry.js:158-179`) -> verified partial `vi.mock("@/lib/utils/logger", () => ({ logger }))` behavior across existing route tests when importing `runWithRequestContext` from `src/lib/core/requestContext.server.ts`.

#### Prior Audit Run 1 Findings Verification

| Run 1 # |    Mức    | Trạng thái | Bằng chứng `[SRC]` / `[CMD]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :-----: | :-------: | :--------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|    1    | `[MAJOR]` |  `ĐÃ SỬA`  | `[SRC]` `§1`, `§3.1`, `§3` Blast-Radius row 2, `§5`, `§7 Step 2.1 & 2.3`, `§8` row 3, and `§10` row 8 isolate `metrics.metadata?.streaming === true && (metrics.statusCode ?? 200) < 400` in `src/lib/utils/performance.ts:73-96` (evaluating `ttftMs` at `warn`/`info`/`debug`, `0` `perfLogger.error` calls on `200` SSE turns, verified by a `25_000ms` negative probe in `performance.test.ts`) and specify that `logger.audit` (`src/lib/utils/logger.ts:187-200`) emits single-line JSON (`level: "AUDIT"`) to stdout in production while deleting the `errorTracker` stub (`0` `errorTracker` invocations).                                                                                                                                                                               |
|    2    | `[MAJOR]` |  `ĐÃ SỬA`  | `[SRC]` `§1`, `§3.4`, `§5`, `§6.D`, `§7 Step 6.1`, and `§8` (`I4` + rows 7–8) delete `gem_versions` strictly for custom `is_premade = false` `gem_id`s while scrubbing `gems.user_id = null` (`is_premade = true`) and `gem_versions.created_by = null` (`src/app/api/admin/gems/route.ts:110-137,236-243`); add `gemRuns`, `researchTasks`, and `usage.dailyResearchCounts` (`23/23` user-scoped tables in `src/types/database.types.ts:180,274,1070`) plus `JSON.parse(decryptEncryptedText(...))` across all Novelcrafter `*_encrypted` fields (incl. `novelcrafter_trash_items.payload_encrypted` at `line 860`); and escape Redis `SCAN` glob chars (`[*?[\]\\]`) for `batch-gen:${escaped}:*` (`src/lib/core/batchGenQuota.ts:211`) & `rl:*:${escaped}` (`src/lib/core/rateLimit.ts:189`). |
|    3    | `[MAJOR]` |  `ĐÃ SỬA`  | `[SRC]` `§6.A` item 3 upgrades `conversations_project_id_fkey` (`supabase/migrations/20260202130000_projects_knowledge_base.sql:31`, `src/types/database.types.ts:125`) to `ON DELETE CASCADE`; `§7 Step 7.1` & `§8` (`I5` + row 10) ignore `NotFoundError` (`404`) during bounded-concurrency (`<= 4`) `deleteConversationById` execution and invoke `await invalidateConversationsCache(userId)` (`src/lib/core/cache.ts:69`) after `.from("projects").delete()`; `§5` & `§7 Step 7.2` add `export const maxDuration = 60;` and mutation `consumeRateLimit` to `src/app/api/projects/[id]/route.ts` (+ `route.test.ts`).                                                                                                                                                                       |
|    4    | `[MAJOR]` |  `ĐÃ SỬA`  | `[SRC]` `§1`, `§3.1`, `§3.3`, `§5`, `§6.C`, `§7 Step 5.2–5.3 / 6.2 / 7.2`, `§8` (`I3` + row 6), and `§9` wrap `/api/chat-stream`, all `6` `/api/admin/*` routes, `/api/user/{export,account}`, and `/api/projects/[id]` in `runWithRequestContext(req, ...)` and enforce `MAX_TRACKED_PROBE_ACTORS = 1_024` (with `> 60s` expiry sweep + FIFO eviction, tested under `vi.useFakeTimers()` per `AF-07`) in `src/lib/features/auth/requireApprovedUser.ts:49-57`.                                                                                                                                                                                                                                                                                                                                  |
|    5    | `[MINOR]` |  `ĐÃ SỬA`  | `[SRC]` `§3.1`, `§3.5`, `§5`, and `§7 Step 3.2 & 5.3` preserve lines `1-6` (`export const maxDuration = 800;`) at `src/app/api/chat-stream/route.ts:6` for `TC-G5`, switch `DELETE` in `src/app/api/admin/gems/route.ts:290-296` and `src/app/api/admin/personas/route.ts:196-201` to `.delete()...select("*").maybeSingle()`, and synchronize all `3` `PUT` `maybeSingle` tests in `src/app/api/admin/gems/route.test.ts:403,439,459`.                                                                                                                                                                                                                                                                                                                                                          |
|    6    | `[MINOR]` |  `ĐÃ SỬA`  | `[SRC]` `§3.2`, `§5`, `§6.A` item 2, `§7 Step 1.1 & 3.3`, and `§8` (`I3`) pass `effectiveProviderId = "openrouter-pay"` and `responseModel: routedModel` on Novelcrafter Anthropic->OpenRouter fallback (`src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:71-76,180-191`) and add `trg_admin_audit_logs_no_truncate` (`BEFORE TRUNCATE ON public.admin_audit_logs FOR EACH STATEMENT`) alongside `trg_admin_audit_logs_immutable`.                                                                                                                                                                                                                                                                                                                                              |

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                           | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :-: | :--------------- | :-------: | :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `DEFECT`         | `[MINOR]` | `src/app/api/admin/audit-log/route.test.ts:48-62`                   | `[SRC]` `src/app/api/admin/audit-log/route.test.ts:48-62` (not in `§5 [MODIFY]`) and `7` sibling route tests (`chat-stream/route.test.ts:26`, `projects/[id]/route.test.ts:19`, `admin/{users,gems,personas,rank-configs,stats}/route.test.ts`) mock `@/lib/utils/logger` with a partial factory `{ logger: { ... } }` that omits `setLogCorrelationProvider`, while their `route.ts` files import `runWithRequestContext` from `src/lib/core/requestContext.server.ts`.                                                                                                                                       | During implementation of `src/lib/core/requestContext.server.ts` (`§6.C`), keep `@/lib/utils/logger` as `import type { LogCorrelationContext }` at top level (wiring `setLogCorrelationProvider(getServerRequestContext)` in `src/instrumentation.ts:4-10` or via lazy dynamic `import("@/lib/utils/logger")` / `typeof setLogCorrelationProvider === "function"` guard inside `registerServerLogCorrelation()`) so importing `runWithRequestContext` never depends on `setLogCorrelationProvider` in partial route test mocks. |
|  2  | `RISK_DISMISSED` |   `N/A`   | `src/lib/utils/performance.ts:15,76-84`                             | `[SRC]` `Revision 2` (`§3.1`, `§7 Step 2.1 & 2.3`, `§8` row 3) isolates `metadata?.streaming === true && (statusCode ?? 200) < 400` in `PerformanceMonitor.logMetrics` to evaluate `ttftMs` at `warn`/`info`/`debug` (`0` `perfLogger.error` calls on `200` SSE streams) and removes `errorTracker` from `logger.audit` (`src/lib/utils/logger.ts:187-200`). `[CMD]` Confirmed all `3` existing route tests using `createPerformanceMonitor` mock `@/lib/utils/performance` (`0` collateral test breaks).                                                                                                      | Completely eliminates false `trackProductionError` alert storms on long SSE chat turns and admin audit actions while preserving existing route unit tests.                                                                                                                                                                                                                                                                                                                                                                      |
|  3  | `RISK_DISMISSED` |   `N/A`   | `src/app/api/admin/gems/route.ts:110-137`                           | `[SRC]` Verified `gems.user_id` (`src/types/database.types.ts:369`) and `gem_versions.created_by` (`src/types/database.types.ts:342`) are both nullable (`string \| null`), allowing `purgeUserAccountData()` to preserve premade `gem_versions` instructions while scrubbing `adminEmail` PII to `null`. Verified `23/23` user-scoped table parity in `UserAccountExportResponse` (`§6.D`), `JSON.parse` Novelcrafter decryption (`src/lib/features/novelcrafter/codexEncryption.server.ts:36-50`), and escaped Redis `SCAN` patterns (`src/lib/core/batchGenQuota.ts:211`, `src/lib/core/rateLimit.ts:189`). | Satisfies GDPR Art. 17 & Art. 20 without corrupting system-wide premade Gems, leaking `user_byok_keys.encrypted_key`, or colliding with other users' Redis keys.                                                                                                                                                                                                                                                                                                                                                                |
|  4  | `RISK_DISMISSED` |   `N/A`   | `supabase/migrations/20260202130000_projects_knowledge_base.sql:31` | `[SRC]` Verified `§6.A` SQL migration passes `SG-06`, `SG-07`, and `SG-08` (`scripts/verify-security-guards.mjs:527-790`), atomically replaces `conversations_project_id_fkey` (`src/types/database.types.ts:125`) with `ON DELETE CASCADE`, blocks `UPDATE`/`DELETE` (`FOR EACH ROW`) and `TRUNCATE` (`FOR EACH STATEMENT`) on `admin_audit_logs` with `ERRCODE = '55000'`, and pairs bounded `NotFoundError`-tolerant `deleteConversationById` with post-delete `invalidateConversationsCache(userId)` (`src/lib/core/cache.ts:69`).                                                                         | Closes both DB-level concurrent conversation creation races and SWR/Redis stale-cache races during mandatory project cascade deletion (`D10-F06`).                                                                                                                                                                                                                                                                                                                                                                              |
|  5  | `RISK_DISMISSED` |   `N/A`   | `.agents/scripts/code-freeze-guard.test.ts:2017-2037`               | `[SRC]` Verified `TC-G5` (`code-freeze-guard.test.ts:2017-2037`) strictly validates `src/...:line` citations declared in `src/app/api/AGENTS.md:17` (`src/app/api/chat-stream/route.ts:6`) and `.agents/skills/streaming-patterns/SKILL.md`. Preserving `src/app/api/chat-stream/route.ts:1-6` while adding `maxDuration = 60` to `src/app/api/projects/[id]/route.ts`, `src/app/api/admin/users/route.ts`, and `src/app/api/user/{export,account}/route.ts` passes `TC-G5`, `AF-01..AF-07` (`tests/architecture/fitness.test.ts:32,199`), and `contractsParity.test.ts:288-308` (`38 -> 41` interfaces).      | Architecture fitness gates, strict-core `noUncheckedIndexedAccess` compilation (`tsconfig.strict-core.json:4-7`), `TC-G5`, and closed-world contract parity remain green.                                                                                                                                                                                                                                                                                                                                                       |

#### Mental Simulation & Adversarial Summary (`S1`–`S6`)

- **S1 (Build / Type / Strict-Core / Plan Scope)**: `PASS` (with advisory minor #1 on type-only / lazy `@/lib/utils/logger` import in `requestContext.server.ts`). Manifest (`22 [NEW]`, `77 [MODIFY]`, `0 [DELETE]`) has `0` collisions, `0` missing files, `0` undeclared guarded files, and preserves `src/app/api/chat-stream/route.ts:6` for `TC-G5`.
- **S2 (Lifecycle / SSE Telemetry / Performance Alerting)**: `PASS`. `chatStreamQuotaLifecycle.ts` passively collects TTFT/`usageMetadata`/error frames without altering SSE wire format; `PerformanceMonitor.logMetrics` evaluates `200` streaming turns on `ttftMs` (`0` false `perfLogger.error` alerts on `> 5s` streams); `genAiTelemetry.ts` is non-blocking, skips unmocked network RPCs in `NODE_ENV === "test"`, and maps Novelcrafter OpenRouter fallback to `"openrouter-pay"`.
- **S3 (DB / Migrations / RLS / Append-Only & FK Integrity)**: `PASS`. `20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql` passes `SG-06..SG-08`, locks `admin_audit_logs` against `UPDATE`/`DELETE`/`TRUNCATE` (`ERRCODE = '55000'`), upgrades `conversations_project_id_fkey` to `ON DELETE CASCADE`, and updates `verify-rls-negative-probe.ts` (`26` tables / `10` RPCs) + `database.types.ts`.
- **S4 (State / Test Mocks / Test Integrity)**: `PASS`. `useConversation` `deletedIdsRef` tombstoning + post-delete `invalidateConversationsCache(userId)` prevent deleted project chats from resurrecting; `stats/route.test.ts` `0..30` mock queue, `gems/route.test.ts` `PUT`/`DELETE` `maybeSingle` mocks, and `Loại C` assertions (`newExpects >= oldExpects`, `0` `try/catch`) are all accounted for.
- **S5 (Security / Layer Boundaries / Request Correlation / GDPR)**: `PASS`. All `3` mandatory PM constraints honored (`0` token limits on `D9-F01`, `D10-F01` `Won't Fix (PM Decision)`, `D10-F06` mandatory project chat cascade); `AF-01..AF-07` clean; `runWithRequestContext` covers chat-stream, admin, user GDPR, and project routes; `MAX_TRACKED_PROBE_ACTORS = 1_024` bounds probe-tracker heap usage; `purgeUserAccountData` & `exportUserAccountData` cover all `23` user-scoped tables while scrubbing premade attribution PII, protecting sole active admin, and omitting `encrypted_key`.
- **S6 (Caps / Governance / Docs & Bilingual / A11y Budgets)**: `PASS`. `verify-docs.mjs --strict-shorthand` PASS (`CHANGELOG.md` `27,159 < 35,000` bytes), `LegalPageShell.tsx` avoids nested `<main>` inside `MainLayout.tsx:9`, `a11y.spec.ts` expands `14 -> 16` routes, and `1:1` `vi.ts`/`en.ts` + Playwright Visual QA (`1440×900` & `375×812` × Dark/Light) are specified.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: Independent Zero-History Critic (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Date**: 2026-12-31
- **Revision Audited**: `Revision 2` (`22 [NEW]`, `77 [MODIFY]`, `0 [DELETE]`)
- **Verdict Summary**: `0 [BLOCKER]`, `0 [MAJOR]`, `2 [MINOR]` (`4` `RISK_DISMISSED`)
- **Note on Header Status**: Header `- **Status**: Ready for Review` kept unchanged and trailing approval token withheld per parent orchestrator instruction so the parent session executes the single atomic `force_ask` approval transition.

CRITIC_VERDICT: AGREE

#### Independent Automated Checks (`[CMD]` / `[URL]`)

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-audit-domains-9-10-remediation-plan.md` -> `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `INVARIANTS requires/ensures documented in Test Contract`, `CRITIC_REQUIRED yes` (`14` guarded trigger files).
- `node scripts/verify-docs.mjs --strict-shorthand; git status -s; (Get-Item "docs/CHANGELOG.md").Length` -> `PASS` (`117` files scanned, `0` broken links, `0` shorthand violations, governance char/byte caps `PASS`, `docs/CHANGELOG.md` `27,159 < 35,000` bytes with `7,841` bytes headroom).
- Programmatic `§5` File Manifest & `§7` Scope Cross-Check via `.agents/scripts/plan-scope.js` (`extractDeclaredFilesByTag`) -> `22` `newFiles` (`0` existing collisions on disk), `77` `modifyFiles` (`0` missing targets), `0` `deleteFiles`, `0` duplicates/overlaps, and `0` undeclared modified/created files in `§7`.
- TypeScript AST Schema & SQL FK Audit (`src/types/database.types.ts:1-1410` + `supabase/migrations/*.sql`) -> independently verified `25` existing public tables (`23` user-scoped + `2` system tables `admin_audit_logs`, `rank_configs`) + `daily_ai_telemetry_rollups` = `26` tables, and `9` existing RPCs + `record_ai_telemetry_rollup` = `10` `SECURITY DEFINER` RPCs.
- Baseline Vitest verification -> `npx vitest run tests/architecture/fitness.test.ts tests/architecture/contractsParity.test.ts scripts/verify-rls-negative-probe.test.ts src/lib/features/admin/auditLog.test.ts src/lib/features/auth/requireApprovedUser.test.ts --reporter=dot` (`5 passed, 36 passed`).
- 2026 OpenTelemetry GenAI Semantic Conventions check (`[URL]` `opentelemetry.io` / `open-telemetry/semantic-conventions-genai`) -> confirmed `gen_ai.provider.name` string discriminator and `gen_ai.server.time_to_first_token` unit in seconds (`s`) with default PII/prompt omission.

#### Prior Audit Findings Check (`Runs 1 & 2`)

| Prior Run & # |    Mức    |  Trạng thái   | Independent Verification `[SRC]` / `[CMD]`                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :-----------: | :-------: | :-----------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  Run 1 — #1   | `[MAJOR]` |   `ĐÃ SỬA`    | `[SRC]` `src/lib/utils/performance.ts:15,73-96` & `src/lib/utils/logger.ts:187-200` — `Revision 2` (`§3.1`, `§7 Step 2.1 & 2.3`, `§8` row 3) isolates `metadata?.streaming === true && (statusCode ?? 200) < 400` to evaluate `ttftMs` at `warn`/`info`/`debug` (`0` `perfLogger.error` -> `trackProductionError` calls on `200` SSE turns) and emits single-line `level: "AUDIT"` JSON in production without calling `errorTracker`.                               |
|  Run 1 — #2   | `[MAJOR]` |   `ĐÃ SỬA`    | `[SRC]` `src/types/database.types.ts:180,274,342,369,860,1070` — `Revision 2` (`§3.4`, `§6.D`, `§7 Step 6.1`, `§8` `I4`) preserves premade `gem_versions` while scrubbing nullable `gems.user_id = null` (`is_premade = true`) & `gem_versions.created_by = null`, exports all `23` user-scoped tables (incl. `gem_runs`, `research_tasks`, `daily_research_counts`), unwraps Novelcrafter `*_encrypted` JSON, and escapes Redis `SCAN` globs `[*?[\]\\]`.          |
|  Run 1 — #3   | `[MAJOR]` |   `ĐÃ SỬA`    | `[SRC]` `supabase/migrations/20260202130000_projects_knowledge_base.sql:31`, `src/lib/features/projects/projects.server.ts:335-360`, `src/app/api/projects/[id]/route.ts:89-109` — `§6.A` upgrades `conversations_project_id_fkey` to `ON DELETE CASCADE`, `deleteProject()` ignores `NotFoundError` (`404`) and calls `invalidateConversationsCache(userId)` after deleting `projects`, and `projects/[id]/route.ts` adds `maxDuration = 60` + `consumeRateLimit`. |
|  Run 1 — #4   | `[MAJOR]` |   `ĐÃ SỬA`    | `[SRC]` `src/lib/features/auth/requireApprovedUser.ts:49-57` — `Revision 2` (`§3.1`, `§6.C`, `§7 Step 5.2–5.3 / 6.2 / 7.2`, `§8` `I3`) wraps `/api/chat-stream`, all `6` `/api/admin/*` routes, `/api/user/{export,account}`, and `/api/projects/[id]` in `runWithRequestContext(req, ...)` and caps the `401`/`403` probe tracker at `MAX_TRACKED_PROBE_ACTORS = 1_024` (`> 60s` sweep + FIFO eviction, tested with `vi.useFakeTimers()`).                         |
|  Run 1 — #5   | `[MINOR]` |   `ĐÃ SỬA`    | `[SRC]` `src/app/api/AGENTS.md:17`, `src/app/api/chat-stream/route.ts:6`, `src/app/api/admin/gems/route.ts:290-296`, `src/app/api/admin/personas/route.ts:196-201` — preserves `route.ts:1-6` for `TC-G5`, uses atomic `.delete()...select("*").maybeSingle()` on `DELETE`, and updates all `3` `PUT` `maybeSingle` tests in `gems/route.test.ts:403,439,459`.                                                                                                      |
|  Run 1 — #6   | `[MINOR]` |   `ĐÃ SỬA`    | `[SRC]` `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:71-76,180-191` — passes `effectiveProviderId = "openrouter-pay"` and `responseModel: routedModel` on Anthropic->OpenRouter fallback and adds `trg_admin_audit_logs_no_truncate` (`BEFORE TRUNCATE ... FOR EACH STATEMENT`) in `§6.A`.                                                                                                                                                     |
|  Run 2 — #1   | `[MINOR]` | `ĐÃ GHI NHẬN` | `[SRC]` `src/app/api/admin/audit-log/route.test.ts:48-62` — confirmed `audit-log/route.test.ts` uses a partial `@/lib/utils/logger` mock (`{ logger }`) and calls `await GET()` without asserting `requireAdminUser` args; keeping `@/lib/utils/logger` type-only or lazy/guarded inside `registerServerLogCorrelation()` in `src/lib/core/requestContext.server.ts` preserves `100%` compatibility without touching `audit-log/route.test.ts`.                     |

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                     | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Lý do                                                                                                                                                                                                                                                                                                                                                                                     |
| :-: | :--------------- | :-------: | :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `DEFECT`         | `[MINOR]` | `src/lib/features/auth/auth.ts:231-275`                       | `[SRC]` `src/lib/features/auth/auth.ts:231,263-267` sets `token.rankVersion = Date.now()` (`~1.7e12` ms) and checks `if (currentVersion > tokenVersion) needsRefresh = true`, while skipping the `2 min` DB fallback (`lines 268-275`) whenever `currentVersion !== null`; `src/lib/features/auth/authRevocation.ts:9,88-90` writes `r.setex(\`auth:version:\${userId}\`, 31 _ 24 _ 60 _ 60, Date.now())`. `[ADV]`Because`§1` writes _"tăng `auth:version:${userId}`"\* and `src/lib/core/userAccountLifecycle.server.ts` cannot import `bumpAuthVersion` (`AF-03`), implementing it via `r.incr(...)` (`1 <= token.rankVersion`, no TTL) would fail to revoke other active 30-day JWT cookies.          | During implementation of `purgeUserAccountData()` in `src/lib/core/userAccountLifecycle.server.ts` (`§6.D`, `§7 Step 6.1`), write `auth:version:${canonicalEmail}` via `r.setex(key, 31 * 24 * 60 * 60, Date.now())` (matching `AUTH_VERSION_TTL = 2_678_400`s, never `r.incr`) and assert the `setex` epoch timestamp + `31d` TTL in `userAccountLifecycle.server.test.ts`.              |
|  2  | `DEFECT`         | `[MINOR]` | `src/app/api/chat-stream/route.ts:100-105`                    | `[SRC]` `src/app/api/chat-stream/chatStreamCore.ts:643-658` returns early without invoking `wrapChatStreamForQuotaLifecycle` whenever `handleChatStreamCore` returns a non-OK `Response` (`!response.ok`, e.g., validation, model-access, or provider-init error), so `onStreamSettled` never runs on `!response.ok`. `[ADV]` Deferring `perfMonitor.end(...)` unconditionally to `onStreamSettled` (`§5`, `§7 Step 3.2`) would skip `perfMonitor.end` on non-throwing `!response.ok` responses.                                                                                                                                                                                                         | In `src/app/api/chat-stream/route.ts:100-105`, keep synchronous `perfMonitor.end(response.status, { streaming: false })` inside the `if (!response.ok)` branch while deferring `perfMonitor.end(200, { streaming: true, ttftMs })` to `onStreamSettled` only when `response.ok === true` (and retain Audit Run 2 Minor #1's type-only/lazy `logger` guard in `requestContext.server.ts`). |
|  3  | `RISK_DISMISSED` |   `N/A`   | `src/app/api/admin/personas/route.ts:100-104`                 | `[SRC]` Independently audited all `25` tables and SQL foreign keys across `src/types/database.types.ts:1-1410` and `supabase/migrations/*.sql`: premade Personas store `user_id: "SYSTEM"` (`src/app/api/admin/personas/route.ts:103`) rather than `adminEmail`, whereas premade Gems store nullable `gems.user_id` (`src/types/database.types.ts:369`) & `gem_versions.created_by` (`line 342`); `research_tasks` FKs to `conversations`/`projects`/`gems` use `ON DELETE SET NULL` (`supabase/migrations/20260627000000_add_deep_research.sql:18-20`), and Novelcrafter/KB/files/messages FKs to `conversations`/`projects` use `ON DELETE CASCADE`.                                                   | Premade Persona attribution contains `0` admin PII, and both `conversations_project_id_fkey` `ON DELETE CASCADE` (`D10-F06`) and child-to-parent `purgeUserAccountData()` (`D10-F02`/`D10-F03`) are verified free of FK restriction deadlocks.                                                                                                                                            |
|  4  | `RISK_DISMISSED` |   `N/A`   | `docs/audits/2026-12-30/09-observability-evals-logging.md:24` | `[SRC]` Independently verified all `3` mandatory 2026-12-31 PM product constraints: (1) `D9-F01` (`09-observability-evals-logging.md:24`) is strictly observability-only (`0` token limits, TPM caps, or request-blocking budgets; `src/lib/core/limits.ts` & `modelRegistry.ts` untouched); (2) `D10-F01` (`docs/audits/2026-12-30/10-privacy-ai-compliance.md:24`) is closed `Won't Fix (PM Decision)` (`0` edits to `src/lib/features/image-gen/veniceImageService.server.ts:183-195`); (3) `D10-F06` enforces mandatory cascade deletion of all project conversations across DB, Storage, Gemini Files, Redis, and client SWR tombstones (`src/app/features/chat/hooks/useConversation.ts:104-127`). | `100%` compliant with all `3` PM product constraints with negative probes enforcing zero drift in `§9`.                                                                                                                                                                                                                                                                                   |
|  5  | `RISK_DISMISSED` |   `N/A`   | `scripts/verify-security-guards.mjs:465-720`                  | `[SRC]` & `[CMD]` Verified `§6.A` DDL against `checkMigrationSecurity` (`scripts/verify-security-guards.mjs:465-720`): `SG-06` (`CREATE TABLE` + `ENABLE ROW LEVEL SECURITY` in same file), `SG-07` (`record_ai_telemetry_rollup/12` `SECURITY DEFINER` has `SET search_path = public, pg_temp`), `SG-08` (`0` wildcard RLS policies), and `SG-09` (`0` new npm packages). Verified `AF-01..AF-07` (`tests/architecture/fitness.test.ts:32,199`), `tsconfig.strict-core.json:4-7` (`noUncheckedIndexedAccess: true`), `TC-G5` (`src/app/api/AGENTS.md:17`), `verify-rls-negative-probe.test.ts:8-29` (`26` tables / `10` RPCs), and `contractsParity.test.ts:288-308` (`38 -> 41` interfaces).           | All static security guards, strict-core compiler rules, architecture fitness ratchets, RLS probe invariants, and contract parity gates are verified green.                                                                                                                                                                                                                                |
|  6  | `RISK_DISMISSED` |   `N/A`   | `src/proxy.ts:11-36`                                          | `[SRC]` Verified `src/proxy.ts:11-36` attaches per-request CSP nonces without auth redirects (client session gating is scoped to `useAuthGate` at `src/app/features/chat/components/hooks/useAuthGate.ts:21-49`), and `src/app/features/layout/components/MainLayout.tsx:9` already provides the top-level `<main id="main">` landmark.                                                                                                                                                                                                                                                                                                                                                                  | Public `/privacy` and `/terms` pages (`LegalPageShell.tsx` without nested `<main>`) are accessible unauthenticated and satisfy `axe-core` `BLOCKING_RULES` (`region`, `heading-order`, `color-contrast`, `NAME_RULES`) in `tests/e2e/a11y.spec.ts:44-72` (`14 -> 16` routes).                                                                                                             |

#### Mental Simulation & Adversarial Summary (`S1`–`S6`)

- **S1 (Build / Type / Strict-Core / Plan Scope)**: `PASS` (with advisory minor #1 from Run 2 on type-only/lazy `logger` wiring in `requestContext.server.ts`). `22 [NEW]` + `77 [MODIFY]` manifest has `0` disk collisions, `0` missing files, `0` overlaps, `100%` coverage of `§7` targets, clean `tsconfig.strict-core.json` (`noUncheckedIndexedAccess: true`) boundaries, and preserves `src/app/api/chat-stream/route.ts:6` for `TC-G5`.
- **S2 (Lifecycle / SSE Telemetry / Performance Alerting)**: `PASS` (with advisory minor #2 keeping synchronous `perfMonitor.end` on `!response.ok`). `chatStreamQuotaLifecycle.ts` passively measures TTFT/`usageMetadata`/error frames; `PerformanceMonitor.logMetrics` evaluates `200` streaming responses via `ttftMs` (`0` false `perfLogger.error` alerts on long SSE turns); `genAiTelemetry.ts` is non-blocking, skips unmocked network RPCs in `NODE_ENV === "test"`, and records `"openrouter-pay"` + `routedModel` on Novelcrafter fallback.
- **S3 (DB / Migrations / RLS / Append-Only & FK Integrity)**: `PASS`. `20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql` passes `SG-06..SG-08`, enforces append-only immutability on `admin_audit_logs` against `UPDATE`/`DELETE`/`TRUNCATE` (`ERRCODE = '55000'`), atomically upgrades `conversations_project_id_fkey` to `ON DELETE CASCADE`, and synchronizes `database.types.ts` + `verify-rls-negative-probe.ts` (`26` tables / `10` RPCs) + `check-tables.ts` + `check-indexes.ts` + `introspect-rls.sql`.
- **S4 (State / Test Mocks / Test Integrity)**: `PASS`. `lastDeletedProject` tombstoning (`deletedIdsRef.current` in `useConversation.ts`) + post-delete `invalidateConversationsCache(userId)` prevent `mergeConversations` resurrection; existing test mock queues (`stats/route.test.ts` `0..30`, `gems/route.test.ts` `PUT`/`DELETE` `maybeSingle`, `audit-log/route.test.ts`) and `Loại C` assertions remain intact.
- **S5 (Security / Layer Boundaries / Request Correlation / GDPR)**: `PASS` (with advisory minor #1 using `setex` `Date.now()` + `31d` TTL for `auth:version:${userId}`). All `3` mandatory PM constraints are strictly enforced; `AF-01..AF-07` clean; `runWithRequestContext` correlates logs across chat-stream, admin, user GDPR, and project routes; `MAX_TRACKED_PROBE_ACTORS = 1_024` prevents spoofed-IP heap exhaustion; `purgeUserAccountData` & `exportUserAccountData` cover all `23` user-scoped tables while protecting sole active admin, scrubbing premade Gem attribution PII, and never exposing `user_byok_keys.encrypted_key`.
- **S6 (Caps / Governance / Docs & Bilingual / A11y Budgets)**: `PASS`. `verify-docs.mjs --strict-shorthand` PASS (`CHANGELOG.md` `27,159 < 35,000` bytes), `1:1` `vi.ts`/`en.ts` STE-lite glossary parity, `a11y.spec.ts` `14 -> 16` routes (`0` nested `<main>`), and Playwright Visual QA (`1440×900` & `375×812` × Dark/Light) are complete.

[PLAN_APPROVED]
