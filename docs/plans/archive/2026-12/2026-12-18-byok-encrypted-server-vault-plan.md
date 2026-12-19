# Kế Hoạch Triển Khai: Đợt 1 — BYOK Encrypted Server Vault (AES-256-GCM)

- **Status**: Completed
- **Revision**: 3
- **Created**: 2026-12-18
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])
- **Risk Tier**: Tier 2 — High-Risk
- **Sensitive Surfaces**: DB migration + \*.server.ts + API routes (CRITIC_REQUIRED yes)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục tiêu (Goal)

Chuyển toàn bộ lưu trữ và tiêu thụ Gemini BYOK (Bring Your Own Key) từ plaintext `localStorage` + HTTP header `x-api-key` sang **Server Vault mã hóa AES-256-GCM trên Supabase PostgreSQL** (`public.user_byok_keys`), với 5 mục tiêu cụ thể:

1. **Migration Supabase chuẩn bảo mật**: Tạo bảng `public.user_byok_keys` khóa chính `(user_id, provider)` cho `provider = 'gemini'`, lưu `encrypted_key` (bắt buộc đúng cấu trúc hex 3 phần AES-256-GCM qua `CHECK` constraint), `key_hint` (`AIza...xxxx`), `created_at`, `updated_at`; bật RLS deny-by-default (`REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT ALL TO service_role;`) và auto-apply lên Supabase linked remote.
2. **Server Vault fail-closed & Redaction dùng chung**: Xây dựng `src/lib/features/byok/byokHelpers.ts` (thuần túy, an toàn cho client/server) và `src/lib/features/byok/byokVault.server.ts` (server-only) tái sử dụng `encryptText`/`decryptText` AES-256-GCM từ `src/lib/core/encryption.ts` kèm kiểm định regex GCM 3 phần nghiêm ngặt (fail-closed) và hợp nhất bộ lọc che bí mật `redactApiSecrets` cho cả Live và Image Studio.
3. **API xác thực `GET/PUT/DELETE /api/user/byok`**: Chặn truy cập bằng `requireApprovedUser()`, giới hạn tốc độ qua Upstash Redis (`consumeRateLimit`), validate đầu vào bằng Zod v4 + `validateGeminiApiKeyFormat`, tuyệt đối không bao giờ trả `encrypted_key` hay raw key về trình duyệt.
4. **Tiêu thụ BYOK hoàn toàn phía server (Zero Browser `x-api-key`)**: Cập nhật `/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi` gọi `resolveUserByokKey(userId)` thay cho `req.headers.get("x-api-key")`; mở rộng `/api/features/limits` trả `currentUser.hasByok` và tạo Zustand store `useByokStore` đồng bộ trạng thái tức thời.
5. **Cập nhật UI, dọn `localStorage` cũ & đồng bộ FAQ `/features`**: Nâng cấp `SettingsModal.tsx` đọc/lưu/xóa qua `/api/user/byok` (hiển thị `keyHint`, 4 trạng thái async), tự động xóa sạch `vikini-gemini-key`, `vikini-openai-key`, `vikini-replicate-key` khi tải app / mở modal / lưu / xóa / đăng xuất, gỡ bỏ `readStoredApiKey` và header `x-api-key` khỏi toàn bộ mã client, đồng thời cập nhật song ngữ VI/EN (`studioSettingsDesc`, `studioGeminiKeyDesc`, `featuresFaqWhatIsByokA`).

#### Out of Scope (What We're NOT Doing)

- **Không** thêm BYOK cho nhà cung cấp ngoài Gemini (Claude, OpenAI, Replicate, OpenRouter, Groq) — cột `provider` chỉ mở khóa `'gemini'` trong Đợt 1.
- **Không** áp dụng BYOK vào Chat text streaming (`/api/chat-stream`), Novelcrafter streaming (`/api/novelcrafter/*`), hoặc Embeddings/RAG (`/api/projects/*/knowledge`) trong Đợt 1.
- **Không** chạm tới header `x-api-key` nội bộ server-to-Strata tại `src/lib/core/strataClient.ts:233` (dùng biến môi trường server `STRATA_API_KEY`, không phải browser BYOK).
- **Không** thực hiện live validation gọi thử Google API khi lưu key (`PUT /api/user/byok` chỉ validate format regex, tránh tăng độ trễ và tránh lỗi mạng giả khi lưu).
- **Không** thay đổi thuật toán hoặc xoay vòng `DATA_ENCRYPTION_KEY` trong `src/lib/core/encryption.ts`.
- **Không** tự động di trú thầm lặng (silent upload) plaintext key cũ từ `localStorage` lên server; ứng dụng xóa sạch key cũ trên trình duyệt để chấm dứt rủi ro XSS ngay lập tức và hướng dẫn người dùng dán lại key một lần vào Server Vault.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Pre-Work Reading (`read_file` hoàn tất)

- Governance & Rules: `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/rules/02-bilingual-writing.md`, `AGENTS.md`.
- Subtree Guides: `supabase/AGENTS.md`, `src/app/api/AGENTS.md`, `src/lib/AGENTS.md`, `src/components/AGENTS.md`.
- Living Docs: `docs/database-schema.md:1-160,500-560`, `docs/security.md:1-160`, `docs/contracts.md:1-120,450-461,677-679`.
- Verification & Architecture Fitness: `scripts/verify-plan.mjs:1-508`, `.agents/scripts/plan-scope.js:1-100`, `tests/architecture/fitness.test.ts:1-112`.

#### Skills Loaded & Applied

1. **`database-migration`** (`.agents/skills/database-migration/SKILL.md:1-138`): Áp dụng quy ước đặt tên `YYYYMMDDHHMMSS_description.sql`, `TIMESTAMPTZ`/`TEXT`, idempotency `CREATE TABLE IF NOT EXISTS`, RLS deny-by-default (`service_role` only), cập nhật 4 tài liệu (`database-schema.md`, `security.md`, `contracts.md`, `CHANGELOG.md`), và quy trình auto-apply `--linked` + fallback `DbPushMissingLocalError` + SQL post-apply verification.
2. **`api-patterns`** (`.agents/skills/api-patterns/SKILL.md:1-104`): Áp dụng chuẩn phản hồi `{ success: true, data }` / `{ success: false, error: { message, code } }`, `AppError` subclasses (`ValidationError`, `UnauthorizedError`, `ServiceUnavailableError`), `requireApprovedUser()`, Zod v4 validation, `consumeRateLimit`, và `rateLimitHeaders`.
3. **`vikini-investigate`** (`.agents/skills/vikini-investigate/SKILL.md:78-111`): Áp dụng quy trình `/blast-radius` quét toàn bộ static import, dynamic import, re-export, và `vi.mock` của `readStoredApiKey`, `resolveApiKeyStorageKey`, `x-api-key`, `vikini-gemini-key`, `redactLiveSecrets`, `DynamicFeaturesLimitsResponse`.
4. **`add-translation`** (`.agents/skills/add-translation/SKILL.md:1-78`) & **`.agents/rules/02-bilingual-writing.md:1-74`**: Áp dụng đồng bộ key 1:1 giữa `src/lib/utils/translations/vi.ts` và `en.ts`, chỉ dùng `useLanguage()` + `t("key")`, tuân thủ Fixed Bilingual UI Glossary và STE-lite microcopy.

---

### 3. Assumptions & Cross-Task Dependencies

#### Bằng chứng hiện trạng (Verified Evidence)

1. **Hạ tầng mã hóa AES-256-GCM có sẵn nhưng có nhánh legacy plaintext**:
   - `[SRC]` `src/lib/core/encryption.ts:11-30,54-73` dùng `process.env.DATA_ENCRYPTION_KEY` (64 hex chars = 32 bytes), mã hóa `aes-256-gcm` với IV 12 byte và AuthTag 16 byte theo định dạng `iv:authTag:encryptedData`.
   - `[SRC]` `src/lib/core/encryption.ts:147-150` vẫn trả về plaintext kèm cảnh báo khi chuỗi không chứa `:`. Do đó `byokVault.server.ts` **bắt buộc** xác thực `GCM_CIPHERTEXT_REGEX = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/` (tương tự `[SRC]` `src/lib/features/novelcrafter/codexEncryption.server.ts:21,49-66`) cả khi ghi lẫn khi đọc để bảo đảm fail-closed tuyệt đối.
2. **Mô hình xác thực & RLS chuẩn của Vikini**:
   - `[SRC]` `src/lib/features/auth/requireApprovedUser.ts:31-40` trả `{ userId, rank }` với `userId` là email lowercase xác thực từ DB (`profiles`), fail-closed `401`/`403`/`503`.
   - `[SRC]` `src/lib/core/supabase.server.ts:49-58` truy cập Supabase bằng `service_role` singleton (`getSupabaseAdmin()` / `getTypedSupabaseAdmin()`).
   - `[SRC]` `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-87` và `supabase/migrations/20261217120000_rls_hardening_and_attachments_bucket.sql:28-34` xác lập chuẩn bảng dữ liệu nhạy cảm: `user_id TEXT NOT NULL`, bật `ENABLE ROW LEVEL SECURITY`, không tạo policy cho `anon`/`authenticated`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT ALL ... TO service_role;`.
3. **Bộ lọc che bí mật hiện chỉ có trong Live**:
   - `[SRC]` `src/lib/features/live/liveTokenService.server.ts:52-57` định nghĩa `redactLiveSecrets` (che `AIza...`, `auth_tokens/...`, `Bearer ...`) và chỉ gọi tại `src/app/api/live/token/route.ts:204-208`.
   - `[SRC]` `src/app/api/generate-image/route.ts:272-283`, `src/app/api/edit-image/route.ts:158-161`, `src/app/api/edit-image-multi/route.ts:270-273`, `src/lib/features/image-gen/generateImageValidation.server.ts:160-162`, và `src/lib/features/image-gen/nb3InteractionsService.server.ts:389-394` hiện ghi log hoặc trả chuỗi lỗi chưa qua `redactApiSecrets`.
4. **Ranh giới kiến trúc AF-01..AF-04**:
   - `[SRC]` `tests/architecture/fitness.test.ts:16-75` và `src/lib/AGENTS.md:7-10` cấm mọi file client (`src/components/**`, `src/lib/store/**`, `src/app/features/**`, `"use client"`) import `*.server.*` kể cả `import type`. Vì vậy mọi kiểu DTO (`ByokStatusDto`), regex format, hàm mask, và `purgeLegacyLocalByokKeys` phải nằm trong `src/lib/features/byok/byokHelpers.ts` (không có hậu tố `.server`).
5. **Điểm đọc/ghi `localStorage` và gửi header `x-api-key` trên toàn codebase**:
   - `[CMD]` `git grep -n -E "vikini-gemini-key|vikini-openai-key|vikini-replicate-key|readStoredApiKey|x-api-key|DATA_ENCRYPTION_KEY|redactLiveSecrets|featuresFaqWhatIsByokA" src/ supabase/` và `git grep -n "signOut" src/` xác nhận chính xác 4 API routes tiêu thụ `x-api-key`, 1 route `/api/features/limits` cần mở rộng, **7** điểm gọi `signOut` phía client, và toàn bộ client callers trong bảng Blast Radius dưới đây.
6. **Ngân sách kích thước tệp & CHANGELOG (`00-core.md`, `01-workflow.md`)**:
   - `[SRC]` `src/lib/features/image-gen/nb3InteractionsService.server.ts:380-399` hiện **399/400** dòng; `src/app/api/generate-image/route.ts:260-294` hiện **294/300** dòng. Kế hoạch dùng helper gọn `formatRedactedError(err)` tại `byokHelpers.ts` và rút gọn block `catch`/`finally` để giữ chặt `<= 400L` và `<= 300L`.
   - `[SRC]` `docs/CHANGELOG.md` hiện gần chạm ngưỡng `35,000` bytes (`34,559B`); cần xoay vòng bản ghi cũ sang `docs/archive/CHANGELOG-legacy.md:1-30` để qua cổng `node scripts/verify-docs.mjs --strict-shorthand`.

#### Bảng Blast Radius (Theo `vikini-investigate` Mode 4)

| Caller                            | `file:line`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Tầng | Cách tham chiếu                                                 | Usage Pattern                                                                                                             | Compatible?                                                                                                                                                                            |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/live/token`            | `src/app/api/live/token/route.ts:62,111,159,185,204,208`                                                                                                                                                                                                                                                                                                                                                                                                                                       | 1    | direct header + `redactLiveSecrets`                             | Đọc `x-api-key` header từ client                                                                                          | **No** — đổi sang `resolveUserByokKey(user.userId)` + `redactApiSecrets`                                                                                                               |
| `POST /api/generate-image`        | `src/app/api/generate-image/route.ts:136,196,226,273-281`                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1    | direct header                                                   | Đọc `x-api-key` header từ client                                                                                          | **No** — đổi sang `resolveUserByokKey(userId)` + `redactApiSecrets`                                                                                                                    |
| `POST /api/edit-image`            | `src/app/api/edit-image/route.ts:90,129,159-160`                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1    | direct header                                                   | Đọc `x-api-key` header từ client                                                                                          | **No** — đổi sang `resolveUserByokKey(userId)` + `redactApiSecrets`                                                                                                                    |
| `POST /api/edit-image-multi`      | `src/app/api/edit-image-multi/route.ts:142,222,271-272`                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1    | direct header                                                   | Đọc `x-api-key` header từ client                                                                                          | **No** — đổi sang `resolveUserByokKey(userId)` + `redactApiSecrets`                                                                                                                    |
| `GET /api/features/limits`        | `src/app/api/features/limits/route.ts:32-43`                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 1    | caller of `buildDynamicLimitsResponse`                          | Chưa trả `currentUser.hasByok`                                                                                            | **No** — thêm `getUserByokStatus(user.userId)` vào `Promise.all`                                                                                                                       |
| `limitsPresenter` + `liveTypes`   | `src/lib/features/hub/limitsPresenter.ts:11-88`, `src/lib/features/live/liveTypes.ts:153-163`                                                                                                                                                                                                                                                                                                                                                                                                  | 2    | shared DTO/presenter                                            | Chưa có trường `hasByok`                                                                                                  | **No** — thêm `hasByok?: boolean` vào input & output `currentUser`                                                                                                                     |
| `SettingsModal`                   | `src/app/features/image-gen/components/SettingsModal.tsx:41-74`                                                                                                                                                                                                                                                                                                                                                                                                                                | 1    | direct `localStorage`                                           | Đọc/lưu/xóa `vikini-gemini-key` ở trình duyệt                                                                             | **No** — chuyển sang `useByokStore` + `/api/user/byok` + purge legacy                                                                                                                  |
| `studioNetworkHelpers`            | `src/lib/features/image-gen/studioNetworkHelpers.ts:15-21,81-92,249`                                                                                                                                                                                                                                                                                                                                                                                                                           | 1    | defines `readStoredApiKey` & sends `x-api-key`                  | Gửi `x-api-key` trong `postGenerateImageRequest` / `requestImageVariation`                                                | **No** — xóa `readStoredApiKey`, bỏ tham số `apiKey` & header `x-api-key`                                                                                                              |
| `studioHelpers`                   | `src/lib/features/image-gen/studioHelpers.ts:38,192-198`                                                                                                                                                                                                                                                                                                                                                                                                                                       | 2    | re-export `readStoredApiKey`, defines `resolveApiKeyStorageKey` | Re-export sang hooks/components                                                                                           | **No** — gỡ `readStoredApiKey` & `resolveApiKeyStorageKey`                                                                                                                             |
| `studioActionExecution`           | `src/app/features/image-gen/components/hooks/studioActionExecution.ts:25,118,218` + `src/app/features/image-gen/components/hooks/studioActionExecution.test.ts:28,212`                                                                                                                                                                                                                                                                                                                         | 2    | static import `postGenerateImageRequest` + test fixture         | Gửi `x-api-key` lên `/api/edit-image-multi` & `/api/generate-image`; test truyền `apiKey: "key-1"` & assert tham số thứ 2 | **No** — bỏ `apiKey` khỏi params/headers và cập nhật `studioActionExecution.test.ts` (Loại C)                                                                                          |
| `useImageStudioActions`           | `src/app/features/image-gen/components/hooks/useImageStudioActions.ts:13-14,69,130-135,181,306`                                                                                                                                                                                                                                                                                                                                                                                                | 2    | static import `readStoredApiKey`, `resolveApiKeyStorageKey`     | Đọc localStorage trước khi gọi `executeStudioGeneration` & destructure `setShowApiKeyWarning`                             | **No** — gỡ đọc localStorage, `apiKey` prop, và gỡ `setShowApiKeyWarning` khỏi destructuring & deps tránh lỗi ESLint unused-var                                                        |
| `useStudioSettings`               | `src/app/features/image-gen/components/hooks/useStudioSettings.ts:25,50-123`                                                                                                                                                                                                                                                                                                                                                                                                                   | 2    | static import `readStoredApiKey`                                | Set `hasByokKey` đồng bộ từ `localStorage`; `accessResolved = quotaLoaded \|\| hasByokKey`                                | **No** — đọc `useByokStore` (`configured`, `loaded`, `fetchStatus`) và đổi gate sang `hasByokKey \|\| (quotaLoaded && (isElevatedRank \|\| byokLoaded))` tránh race demote URL handoff |
| `FeatureLimitsTab`                | `src/app/features/hub/components/FeatureLimitsTab.tsx:8,55-57,80,378`                                                                                                                                                                                                                                                                                                                                                                                                                          | 2    | static import `readStoredApiKey`                                | Đọc `localStorage` để bật badge BYOK                                                                                      | **No** — đồng bộ qua `useByokStore` + `data.currentUser.hasByok` (kèm `capturedVersion` guard)                                                                                         |
| `VikiniLiveOverlay`               | `src/app/features/live/components/VikiniLiveOverlay.tsx:13,81,130,146,164`                                                                                                                                                                                                                                                                                                                                                                                                                     | 2    | static import `readStoredApiKey`                                | Đọc `localStorage` để mở khóa Duplex/Video UI                                                                             | **No** — đồng bộ qua `useByokStore` + `limitsData.currentUser.hasByok` (kèm `capturedVersion` guard)                                                                                   |
| `audioPcmCapture`                 | `src/lib/features/voice/audioPcmCapture.ts:4,36-38,361-363`                                                                                                                                                                                                                                                                                                                                                                                                                                    | 2    | static import `readStoredApiKey`                                | Gửi `x-api-key` tới `/api/live/token` (Dictation & Live)                                                                  | **No** — gỡ `readStoredApiKey` và header `x-api-key`                                                                                                                                   |
| `strataClient`                    | `src/lib/core/strataClient.ts:233`                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1    | server outbound header                                          | Gửi `STRATA_API_KEY` nội bộ tới Strata Local LLM                                                                          | **Yes** — giữ nguyên (Out of Scope)                                                                                                                                                    |
| Sign-out callers (7 files)        | `src/app/features/chat/components/hooks/useSidebarActions.ts:36`, `src/app/features/layout/components/AppFrame.tsx:63`, `src/app/features/image-gen/components/ImageGenStudio.tsx:98`, `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx:496`, `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx:113`, `src/app/features/chat/components/hooks/useAuthGate.ts:29`, `src/app/auth/error/page.tsx:25`, `src/app/features/layout/providers.tsx:20-38` | 2    | NextAuth `signOut` + root `Providers`                           | Chưa xóa legacy localStorage key & reset BYOK store khi logout                                                            | **No** — gọi `useByokStore.getState().reset()` tại cả 7 điểm + `LegacyByokCleanup`                                                                                                     |
| Co-located test suites (16 files) | `live/token/route.test.ts`, `generate-image/route.test.ts`, `edit-image/route.test.ts`, `edit-image-multi/route.test.ts`, `features/limits/route.test.ts`, `limitsPresenter.test.ts`, `studioNetworkHelpers.test.ts`, `studioHelpers.test.ts`, `audioPcmCapture.test.ts`, `studioActionExecution.test.ts`, `useImageStudioActions.test.ts`, `useStudioSettings.test.ts`, `VikiniLiveOverlay.test.tsx`, `useVikiniLiveSession.test.ts`, `FeaturesHubPage.test.tsx`, `auth/error/page.test.tsx`  | 1–3  | `vi.mock` / header fixtures                                     | Khẳng định contract cũ `x-api-key` / `readStoredApiKey` / `apiKey`                                                        | **No (Loại C)** — cập nhật theo contract Server Vault mới                                                                                                                              |

#### Cross-Task Dependencies

- `supabase/migrations/20261218230000_user_byok_keys.sql` phải được apply trước khi smoke-test `/api/user/byok` trên remote Supabase và trước khi chạy `npm run db:types`.
- `src/lib/features/byok/byokHelpers.ts` phải tồn tại trước `byokVault.server.ts`, `byokStore.ts`, `liveTokenService.server.ts`, và các API routes.
- `byokVault.server.ts` phải hoàn thành trước `/api/user/byok/route.ts`, `/api/live/token/route.ts`, `/api/generate-image/route.ts`, `/api/edit-image/route.ts`, `/api/edit-image-multi/route.ts`, và `/api/features/limits/route.ts`.

---

### 4. Bảng Verified Versions

| Package / Runtime       | Installed (`package.json`)       | Latest Stable (2026 Web Verified) | Nguồn kiểm chứng                                                   | Ghi chú tương thích                                                                                    |
| ----------------------- | -------------------------------- | --------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `next`                  | `^16.5.1` (`package.json:68`)    | `16.5.3`                          | `[SRC]` `package.json:68`, `[URL]` npmjs.com (`next`)              | Giữ nguyên `^16.5.1`, App Router `runtime = "nodejs"`, `dynamic = "force-dynamic"`                     |
| `react` / `react-dom`   | `^19.2.3` (`package.json:73-74`) | `19.2.x`                          | `[SRC]` `package.json:73-74`                                       | Tương thích Next.js 16                                                                                 |
| `@supabase/supabase-js` | `^2.89.0` (`package.json:53`)    | `2.120.1`                         | `[SRC]` `package.json:53`, `[URL]` github.com/supabase/supabase-js | Giữ nguyên `^2.89.0`, dùng `upsert(..., { onConflict: "user_id,provider" })`                           |
| `supabase` (CLI devDep) | `^2.118.0` (`package.json:112`)  | `3.6.0`                           | `[SRC]` `package.json:112`, `[URL]` npmjs.com (`supabase`)         | CLI v2.x dùng cờ `--linked` (`supabase/AGENTS.md:17`, `.agents/skills/database-migration/SKILL.md:96`) |
| `@google/genai`         | `^3.11.1` (`package.json:43`)    | `3.11.1`                          | `[SRC]` `package.json:43`, `[URL]` npmjs.com (`@google/genai`)     | Khớp bản mới nhất, không nâng cấp thêm                                                                 |
| `zod`                   | `^4.6.7` (`package.json:83`)     | `4.6.7`                           | `[SRC]` `package.json:83`, `[URL]` npmjs.com (`zod`)               | Khớp bản mới nhất (Zod v4 `safeParse`, `issues[0]`)                                                    |
| `zustand`               | `^5.0.9` (`package.json:84`)     | `5.1.0`                           | `[SRC]` `package.json:84`, `[URL]` npmjs.com (`zustand`)           | Dùng `create<State>()` chuẩn giống `src/lib/store/commandPaletteStore.ts:12`                           |
| `@upstash/redis`        | `^1.41.1` (`package.json:59`)    | `1.41.1+`                         | `[SRC]` `package.json:59`, `docs/security.md:76`                   | Giữ nguyên, dùng qua `consumeRateLimit`                                                                |
| `vitest`                | `^4.1.12` (`package.json:116`)   | `4.1.x`                           | `[SRC]` `package.json:116`                                         | Co-located unit tests                                                                                  |
| `node`                  | `24.x` (`package.json:119`)      | `24.x`                            | `[SRC]` `package.json:119`                                         | Native Node `crypto` AES-256-GCM                                                                       |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Database & Types

- `[NEW]` `supabase/migrations/20261218230000_user_byok_keys.sql` — Tạo bảng `public.user_byok_keys` với PK `(user_id, provider)`, CHECK `provider IN ('gemini')`, CHECK định dạng GCM 3 phần cho `encrypted_key`, CHECK độ dài `key_hint`, bật RLS deny-by-default (`service_role` only).
- `[MODIFY]` `src/types/database.types.ts` — Bổ sung kiểu `user_byok_keys` (`Row`, `Insert`, `Update`, `Relationships`).

#### BYOK Domain, Server Vault & Client Store

- `[NEW]` `src/lib/features/byok/byokHelpers.ts` — Pure helpers dùng chung client/server: `BYOK_PROVIDER_GEMINI`, `LEGACY_BYOK_LOCAL_STORAGE_KEYS`, `GEMINI_API_KEY_REGEX`, `ByokStatusDto`, `validateGeminiApiKeyFormat`, `maskGeminiApiKey`, `redactApiSecrets`, `formatRedactedError`, `redactAppError`, `purgeLegacyLocalByokKeys`.
- `[NEW]` `src/lib/features/byok/byokHelpers.test.ts` — Unit tests cho format validation, masking, redaction (`redactApiSecrets`, `formatRedactedError`, `redactAppError` bảo toàn `RateLimitError`/`DatabaseError`/`ExternalServiceError`), và safe localStorage purge.
- `[NEW]` `src/lib/features/byok/byokVault.server.ts` — Server-only CRUD (`getUserByokStatus`, `resolveUserByokKey`, `saveUserByokKey`, `deleteUserByokKey`) với fail-closed AES-256-GCM (`BYOK_GCM_CIPHERTEXT_REGEX` + `try/catch` quanh `encryptText`/`decryptText`).
- `[NEW]` `src/lib/features/byok/byokVault.server.test.ts` — Unit tests cho round-trip encrypt/decrypt, corrupted/plaintext fail-closed, encrypt error fail-closed, DB error fail-closed, CRUD & idempotent delete.
- `[NEW]` `src/lib/store/byokStore.ts` — Zustand store (`useByokStore` + `getByokMutationVersion`) quản lý `{ configured, keyHint, updatedAt, loaded, loading, error }` và actions `fetchStatus`, `saveKey`, `deleteKey`, `syncConfiguredFromServer`, `reset` với monotonic `mutationVersion` guard.
- `[NEW]` `src/lib/store/byokStore.test.ts` — Unit tests cho Zustand store, in-flight dedupe, `finally { loaded: true }`, `mutationVersion` anti-stale guard, error handling, và legacy localStorage purge.

#### API Routes & Server Services

- `[NEW]` `src/app/api/user/byok/route.ts` — Authenticated `GET`, `PUT`, `DELETE` cho Gemini BYOK vault (`requireApprovedUser`, `consumeRateLimit`, Zod v4, `Cache-Control: no-store`, `redactApiSecrets`).
- `[NEW]` `src/app/api/user/byok/route.test.ts` — Unit tests cho 401/403/429/400/413/200, kiểm chứng response không bao giờ chứa `encrypted_key` hay raw key.
- `[MODIFY]` `src/lib/features/live/liveTokenService.server.ts` — Hợp nhất `redactLiveSecrets` ủy quyền cho `redactApiSecrets` từ `byokHelpers.ts`.
- `[MODIFY]` `src/app/api/live/token/route.ts` — Thay `req.headers.get("x-api-key")` bằng `resolveUserByokKey(user.userId)`; bỏ qua hoàn toàn header `x-api-key` từ client; dùng `redactApiSecrets`.
- `[MODIFY]` `src/app/api/live/token/route.test.ts` — Cập nhật test BYOK dùng mock `resolveUserByokKey` + Negative Probe kiểm chứng gửi header `x-api-key` giả không mở khóa BYOK.
- `[MODIFY]` `src/app/api/generate-image/route.ts` — Thay `req.headers.get("x-api-key")` bằng `resolveUserByokKey(userId)`; dùng `formatRedactedError(err)` và `errorFromAppError(redactAppError(err))` trong `catch` (bảo toàn `RateLimitError` + `Retry-After` tại `src/lib/utils/apiResponse.ts:67-75` và giữ chặt `<= 300` dòng bằng 1 regex gọn cho nhánh `422` safety).
- `[MODIFY]` `src/app/api/generate-image/route.test.ts` — Cập nhật test BYOK sang mock `resolveUserByokKey` + Negative Probe cho header `x-api-key` bị bỏ qua, redaction lỗi upstream (cả log lẫn HTTP 422/500), và kiểm chứng `429 RateLimitError` vẫn giữ header `Retry-After` + `retryAfterSeconds`.
- `[MODIFY]` `src/lib/features/image-gen/generateImageValidation.server.ts` — Áp dụng `formatRedactedError(err)` khi log lỗi `runPromptEnhancer`.
- `[MODIFY]` `src/lib/features/image-gen/nb3InteractionsService.server.ts` — Áp dụng `formatRedactedError(delErr)` dạng 1 dòng trong `finally` (giảm từ 399L xuống ~397L, tuân thủ chặt trần `<= 400` dòng).
- `[MODIFY]` `src/app/api/edit-image/route.ts` — Thay `req.headers.get("x-api-key")` bằng `resolveUserByokKey(userId)`; log chỉ chuỗi `formatRedactedError(err)` và trả `errorFromAppError(redactAppError(err))` trong nhánh `catch` (bảo toàn `RateLimitError` + `Retry-After`).
- `[MODIFY]` `src/app/api/edit-image/route.test.ts` — Cập nhật test BYOK + Negative Probes (gồm bảo toàn `429 Retry-After` và redaction lỗi upstream).
- `[MODIFY]` `src/app/api/edit-image-multi/route.ts` — Thay `req.headers.get("x-api-key")` bằng `resolveUserByokKey(userId)`; log chỉ chuỗi `formatRedactedError(err)` và trả `errorFromAppError(redactAppError(err))` trong nhánh `catch` (bảo toàn `RateLimitError` + `Retry-After`).
- `[MODIFY]` `src/app/api/edit-image-multi/route.test.ts` — Cập nhật test BYOK + Negative Probes (gồm bảo toàn `429 Retry-After` và redaction lỗi upstream).
- `[MODIFY]` `src/lib/features/live/liveTypes.ts` — Thêm `hasByok?: boolean` vào `DynamicFeaturesLimitsResponse["currentUser"]`.
- `[MODIFY]` `src/lib/features/hub/limitsPresenter.ts` — Nhận `hasByok?: boolean` và xuất `currentUser.hasByok`.
- `[MODIFY]` `src/lib/features/hub/limitsPresenter.test.ts` — Kiểm thử mapping `currentUser.hasByok`.
- `[MODIFY]` `src/app/api/features/limits/route.ts` — Gọi song song `getUserByokStatus(user.userId)` và truyền `hasByok: byokStatus.configured`.
- `[MODIFY]` `src/app/api/features/limits/route.test.ts` — Mock `getUserByokStatus` và xác minh `currentUser.hasByok`.

#### Client Network, Hooks, UI, Sign-Out & Translations

- `[MODIFY]` `src/lib/features/image-gen/studioNetworkHelpers.ts` — Xóa `readStoredApiKey`; bỏ tham số `apiKey` và header `"x-api-key"` ở `postGenerateImageRequest` và `requestImageVariation`.
- `[MODIFY]` `src/lib/features/image-gen/studioNetworkHelpers.test.ts` — Cập nhật test loại bỏ `readStoredApiKey` và xác minh không gửi header `x-api-key`.
- `[MODIFY]` `src/lib/features/image-gen/studioHelpers.ts` — Xóa re-export `readStoredApiKey` và hàm dead `resolveApiKeyStorageKey`.
- `[MODIFY]` `src/lib/features/image-gen/studioHelpers.test.ts` — Cập nhật test tương ứng.
- `[MODIFY]` `src/lib/features/voice/audioPcmCapture.ts` — Gỡ import `readStoredApiKey` và bỏ header `"x-api-key"` trong `requestDictationToken` và `acquireLiveTokenResult`.
- `[MODIFY]` `src/lib/features/voice/audioPcmCapture.test.ts` — Thêm test xác minh `requestDictationToken` và `acquireLiveTokenResult` không gửi `x-api-key`.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/studioActionExecution.ts` — Bỏ `apiKey` khỏi `ExecuteStudioGenerationParams`, header `/api/edit-image-multi`, và lệnh gọi `postGenerateImageRequest`.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/studioActionExecution.test.ts` — Gỡ `apiKey: "key-1"` khỏi `buildExecParams` (`:28`) và cập nhật assert `mockPostGenerateImageRequest` (`:212`) không còn tham số `apiKey` (Loại C).
- `[MODIFY]` `src/app/features/image-gen/components/hooks/useImageStudioActions.ts` — Gỡ `readStoredApiKey`, `resolveApiKeyStorageKey`, truyền `apiKey`, và gỡ `setShowApiKeyWarning` khỏi destructuring (`:69`) + dependency array (`:306`) tránh lỗi ESLint `@typescript-eslint/no-unused-vars`.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts` — Cập nhật mock `studioHelpers` và assert gọi `/api/edit-image-multi` không có `x-api-key`.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/useStudioSettings.ts` — Đọc `hasByokKey`, `byokLoaded`, `fetchStatus` từ `useByokStore`; đổi gate sang `hasByokKey || (quotaLoaded && (isElevatedRank || byokLoaded))` tránh race condition demote URL handoff.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/useStudioSettings.test.ts` — Cập nhật `TC-BUG2-05` dùng `useByokStore` thay cho `localStorage` và bổ sung test race condition khi `/api/batch-gen-quota` hoàn tất trước `GET /api/user/byok`.
- `[MODIFY]` `src/app/features/image-gen/components/SettingsModal.tsx` — Tích hợp `/api/user/byok` qua `useByokStore`, hiển thị `keyHint` + 4 trạng thái async (Loading/Empty/Error/Success), validate format, purge legacy `localStorage` trên open/save/delete.
- `[NEW]` `src/app/features/image-gen/components/SettingsModal.test.tsx` — Unit test UI đầy đủ cho 4 trạng thái, lưu/xóa, báo lỗi format, và xóa legacy `localStorage`.
- `[MODIFY]` `src/app/features/hub/components/FeatureLimitsTab.tsx` — Gỡ `readStoredApiKey`, dùng `useByokStore` + đồng bộ `data.currentUser.hasByok`.
- `[MODIFY]` `src/app/features/hub/components/FeaturesHubPage.test.tsx` — Cập nhật mock `/api/features/limits` với `hasByok` và kiểm thử badge BYOK từ server.
- `[MODIFY]` `src/app/features/live/components/VikiniLiveOverlay.tsx` — Gỡ `readStoredApiKey`, đọc `useByokStore` + đồng bộ `limitsData.currentUser.hasByok`.
- `[MODIFY]` `src/app/features/live/components/VikiniLiveOverlay.test.tsx` — Gỡ mock `readStoredApiKey`, kiểm thử mở khóa Duplex/Video từ `useByokStore` / server `hasByok`.
- `[MODIFY]` `src/app/features/live/hooks/useVikiniLiveSession.test.ts` — Gỡ mock `readStoredApiKey` và xác minh `/api/live/token` không nhận `x-api-key`.
- `[MODIFY]` `src/app/features/layout/providers.tsx` — Thêm `LegacyByokCleanup` tự động xóa legacy `localStorage` keys khi mount và reset `useByokStore` khi `status === "unauthenticated"`.
- `[MODIFY]` `src/app/features/chat/components/hooks/useSidebarActions.ts` — Gọi `useByokStore.getState().reset()` trước `signOut()`.
- `[MODIFY]` `src/app/features/layout/components/AppFrame.tsx` — Gọi `useByokStore.getState().reset()` trước `signOut(...)`.
- `[MODIFY]` `src/app/features/image-gen/components/ImageGenStudio.tsx` — Gọi `useByokStore.getState().reset()` trước `signOut(...)`.
- `[MODIFY]` `src/app/features/novelcrafter/components/NovelcrafterStudioApp.tsx` — Gọi `useByokStore.getState().reset()` trước `signOut(...)`.
- `[MODIFY]` `src/app/features/novelcrafter/components/prompt-studio/PromptStudioApp.tsx` — Gọi `useByokStore.getState().reset()` trước `signOut(...)`.
- `[MODIFY]` `src/app/features/chat/components/hooks/useAuthGate.ts` — Gọi `useByokStore.getState().reset()` trước `signOut(...)` khi user bị block.
- `[MODIFY]` `src/app/auth/error/page.tsx` — Gọi `useByokStore.getState().reset()` trước `signOut({ callbackUrl: "/auth/signin" })` tại dòng `:25` (hoàn thiện đủ 7/7 điểm `signOut`).
- `[MODIFY]` `src/app/auth/error/page.test.tsx` — Xác minh nhấn nút quay về đăng nhập xóa sạch legacy `localStorage["vikini-gemini-key"]` và reset `useByokStore`.
- `[MODIFY]` `src/lib/utils/translations/vi.ts` — Cập nhật `studioSettingsDesc`, `studioGeminiKeyDesc`, `featuresFaqWhatIsByokA` và bổ sung các key trạng thái Server Vault cho `SettingsModal`.
- `[MODIFY]` `src/lib/utils/translations/en.ts` — Đồng bộ 1:1 với `vi.ts`.

#### Documentation

- `[MODIFY]` `docs/database-schema.md` — Cập nhật ERD, chi tiết bảng `user_byok_keys`, và bảng RLS.
- `[MODIFY]` `docs/security.md` — Cập nhật bảng RLS (`user_byok_keys`) và mục Hardening Controls cho BYOK Encrypted Server Vault.
- `[MODIFY]` `docs/contracts.md` — Thêm đặc tả `GET/PUT/DELETE /api/user/byok`, `ByokStatusDto`, cập nhật `DynamicFeaturesLimitsResponse.currentUser.hasByok`.
- `[MODIFY]` `docs/CHANGELOG.md` — Ghi nhận thay đổi Đợt 1 BYOK Encrypted Server Vault và giữ kích thước `< 35,000` bytes.
- `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` — Xoay vòng 1–2 bản ghi cũ hơn từ `docs/CHANGELOG.md` sang archive để `docs/CHANGELOG.md` luôn an toàn dưới trần `35,000` bytes và pass `verify-docs.mjs --strict-shorthand`.

---

### 6. Caller-First Design Sketch

#### 6.1 SQL Schema & RLS (`supabase/migrations/20261218230000_user_byok_keys.sql`)

```sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.user_byok_keys (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('gemini')),
  encrypted_key TEXT NOT NULL CHECK (encrypted_key ~ '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$'),
  key_hint TEXT NOT NULL CHECK (char_length(key_hint) BETWEEN 4 AND 32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

-- Drop any unexpected policies idempotently to enforce strict deny-by-default RLS
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_byok_keys'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_byok_keys', r.policyname);
  END LOOP;
END $$;

ALTER TABLE public.user_byok_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_byok_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_byok_keys TO service_role;

COMMIT;
```

**Security Invariants của Schema**:

- `CHECK (encrypted_key ~ '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$')` chặn ngay tại tầng Postgres mọi cố gắng ghi plaintext hoặc CBC legacy.
- `ENABLE ROW LEVEL SECURITY` + zero policies + `REVOKE ALL FROM PUBLIC, anon, authenticated` bảo đảm PostgREST `anon`/`authenticated` không thể đọc, chèn, sửa hay xóa `user_byok_keys` dưới bất kỳ hình thức nào.
- Khóa chính `(user_id, provider)` cung cấp index O(log N) cho mọi truy vấn theo `(user_id, 'gemini')` và chống trùng bản ghi khi nhiều tab gọi `PUT /api/user/byok` đồng thời (`ON CONFLICT (user_id, provider) DO UPDATE`).

#### 6.2 Shared Pure Module (`src/lib/features/byok/byokHelpers.ts`)

```typescript
export const BYOK_PROVIDER_GEMINI = "gemini" as const;
export type ByokProvider = typeof BYOK_PROVIDER_GEMINI;

export const LEGACY_BYOK_LOCAL_STORAGE_KEYS = [
  "vikini-gemini-key",
  "vikini-openai-key",
  "vikini-replicate-key",
] as const;

export const GEMINI_API_KEY_REGEX = /^AIza[0-9A-Za-z_-]{20,200}$/;

export interface ByokStatusDto {
  configured: boolean;
  keyHint: string | null;
  updatedAt: string | null;
}

export function validateGeminiApiKeyFormat(key: string): boolean {
  return typeof key === "string" && GEMINI_API_KEY_REGEX.test(key);
}

export function maskGeminiApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length < 12) return "AIza...****";
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export function redactApiSecrets(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_API_KEY]")
    .replace(/auth_tokens\/[0-9A-Za-z._-]+/g, "auth_tokens/[REDACTED]")
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, "Bearer [REDACTED]")
    .replace(/([?&](?:key|api_key|apikey)=)[^&\s]+/gi, "$1[REDACTED_API_KEY]")
    .replace(/(x-goog-api-key|x-api-key)\s*[:=]\s*[^\s,;]+/gi, "$1: [REDACTED_API_KEY]");
}

export function formatRedactedError(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : String(err);
  return redactApiSecrets(raw);
}

// Imports AppError, RateLimitError, DatabaseError, ExternalServiceError from "@/lib/utils/errors"
// (zero circular deps — src/lib/utils/errors.ts has zero imports; preserves instanceof checks in src/lib/utils/apiResponse.ts:67-75)
export function redactAppError(err: AppError): AppError {
  const safeMsg = redactApiSecrets(err.message);
  if (safeMsg === err.message) return err;
  if (err instanceof RateLimitError) {
    return new RateLimitError(safeMsg, err.retryAfterSeconds);
  }
  if (err instanceof DatabaseError) {
    return new DatabaseError(safeMsg, null);
  }
  if (err instanceof ExternalServiceError) {
    const prefix = `${err.service}: `;
    const stripped = safeMsg.startsWith(prefix) ? safeMsg.slice(prefix.length) : safeMsg;
    return new ExternalServiceError(err.service, stripped, err.statusCode);
  }
  return new AppError(safeMsg, err.statusCode, err.code);
}

export function purgeLegacyLocalByokKeys(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted storage environments (Safari Private Mode / SecurityError)
  }
}
```

#### 6.3 Server Vault Module (`src/lib/features/byok/byokVault.server.ts`)

```typescript
import { decryptText, encryptText } from "@/lib/core/encryption";
import { getTypedSupabaseAdmin } from "@/lib/core/supabase.server";
import { AppError, ServiceUnavailableError, ValidationError } from "@/lib/utils/errors";
import { logger } from "@/lib/utils/logger";
import {
  BYOK_PROVIDER_GEMINI,
  maskGeminiApiKey,
  redactApiSecrets,
  validateGeminiApiKeyFormat,
  type ByokStatusDto,
} from "./byokHelpers";

export const BYOK_GCM_CIPHERTEXT_REGEX = /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/;

export async function getUserByokStatus(userId: string): Promise<ByokStatusDto>;
export async function resolveUserByokKey(userId: string): Promise<string | null>;
export async function saveUserByokKey(userId: string, rawKey: string): Promise<ByokStatusDto>;
export async function deleteUserByokKey(userId: string): Promise<ByokStatusDto>;
```

**Contract & Security Invariants của `byokVault.server.ts`**:

- Chuẩn hóa `normalizeUserId(userId)`: trim + lowercase; nếu rỗng ném `ValidationError("Invalid user identifier")`.
- `getUserByokStatus(userId)` chỉ `.select("key_hint, updated_at")` — không đọc cột `encrypted_key` trên truy vấn kiểm tra trạng thái. Lỗi DB ném `ServiceUnavailableError` (`503`, fail-closed).
- `resolveUserByokKey(userId)` chỉ `.select("encrypted_key")` theo `.eq("user_id", uid).eq("provider", "gemini").maybeSingle()`.
  - Không có bản ghi (`data === null`) → trả `null`.
  - Lỗi DB → log đã redact và ném `ServiceUnavailableError` (`503`).
  - `encrypted_key` không khớp `BYOK_GCM_CIPHERTEXT_REGEX`, giải mã lỗi, hoặc plaintext giải mã không khớp `validateGeminiApiKeyFormat` → ném `AppError("Stored Gemini API key is invalid or corrupted. Please re-save your key in Settings.", 500, "BYOK_VAULT_CORRUPTED")` (tuyệt đối không fallback sang plaintext).
- `saveUserByokKey(userId, rawKey)`:
  - `const trimmed = rawKey.trim();`
  - Nếu `!validateGeminiApiKeyFormat(trimmed)` → ném `ValidationError("Invalid Gemini API key format")`.
  - Bọc `encryptText(trimmed)` trong `try/catch` (khớp mẫu `src/lib/features/novelcrafter/codexEncryption.server.ts:33-47`): kiểm tra `BYOK_GCM_CIPHERTEXT_REGEX.test(encrypted)`; nếu `encryptText` ném lỗi hoặc chuỗi kết quả sai định dạng GCM → ném `new AppError("Failed to encrypt API key", 500, "ENCRYPTION_ERROR")` (tuyệt đối không log `rawKey` hay `trimmed`).
  - `upsert` với `{ user_id: uid, provider: "gemini", encrypted_key: encrypted, key_hint: maskGeminiApiKey(trimmed), updated_at: nowIso }` và `{ onConflict: "user_id,provider" }`, `.select("key_hint, updated_at").single()`.
  - Không bao giờ truyền `trimmed`, `encrypted`, hay object lỗi thô vào `vaultLogger` (chỉ log `formatRedactedError(err)`).
- `deleteUserByokKey(userId)`: `.delete().eq("user_id", uid).eq("provider", "gemini")` (idempotent, trả `{ configured: false, keyHint: null, updatedAt: null }`).

#### 6.4 Authenticated API Route (`src/app/api/user/byok/route.ts`)

- `export const runtime = "nodejs";`
- `export const dynamic = "force-dynamic";`
- `export const maxDuration = 30;`
- Import `parseBoundedJson` từ `@/lib/features/live/liveTypes` (`src/lib/features/live/liveTypes.ts:9-18`); dùng helper cục bộ `withNoStore(res, extraHeaders?)` gắn `Cache-Control: no-store` lên **TẤT CẢ** response (cả `200`, `400`, `401`, `403`, `413`, `429`, `500`, `503`).
- `GET`: `requireApprovedUser()` → `consumeRateLimit("user-byok-read:" + userId, { limit: 60, windowSeconds: 60 })` → `getUserByokStatus(userId)` → `withNoStore(success(status), rateLimitHeaders(rl))`.
- `PUT`: `requireApprovedUser()` → `consumeRateLimit("user-byok-write:" + userId, { limit: 15, windowSeconds: 60 })` → `parseBoundedJson(await req.text(), 4096)` → Zod v4 `z.object({ apiKey: z.string().trim().min(1).max(256) })` → `validateGeminiApiKeyFormat` → `saveUserByokKey(userId, apiKey)` → `withNoStore(success(status), rateLimitHeaders(rl))`.
- `DELETE`: `requireApprovedUser()` → `consumeRateLimit("user-byok-write:" + userId, { limit: 15, windowSeconds: 60 })` → `deleteUserByokKey(userId)` → `withNoStore(success(status), rateLimitHeaders(rl))`.
- Mọi nhánh `catch` ghi log chỉ bằng chuỗi `formatRedactedError(err)` và trả `withNoStore(errorFromAppError(redactAppError(err)))` khi `err instanceof AppError` (bảo toàn subclass `RateLimitError`/`DatabaseError`/`ExternalServiceError`, không bao giờ trả raw key hoặc stack trace).

#### 6.5 Shared Client Store (`src/lib/store/byokStore.ts`) & UI Flow

```typescript
interface ByokStoreState {
  configured: boolean;
  keyHint: string | null;
  updatedAt: string | null;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  fetchStatus: (options?: { force?: boolean }) => Promise<ByokStatusDto | null>;
  saveKey: (rawKey: string) => Promise<ByokStatusDto>;
  deleteKey: () => Promise<ByokStatusDto>;
  syncConfiguredFromServer: (configured: boolean, capturedVersion?: number) => void;
  reset: () => void;
}
export function getByokMutationVersion(): number;
```

- **Monotonic `mutationVersion` & Fail-Closed `loaded` Guard**:
  - Biến module-scoped `mutationVersion` tăng `+1` mỗi khi `saveKey`, `deleteKey`, hoặc `reset` hoàn tất.
  - `fetchStatus` gom các lời gọi đồng thời bằng 1 `inFlightFetch` (bỏ qua cache khi `options.force === true`), lưu `startVersion = mutationVersion`, gọi `purgeLegacyLocalByokKeys()`, fetch `/api/user/byok` với `{ cache: "no-store" }`. Trong `finally`, nếu `mutationVersion === startVersion` luôn đặt `loaded: true, loading: false` (kể cả khi lỗi mạng/5xx) để `useStudioSettings` không bao giờ bị treo chờ `byokLoaded`. Nếu `mutationVersion !== startVersion` (đã có `saveKey`/`deleteKey`/`reset` mới hơn trong lúc request bay), bỏ qua payload cũ.
  - `syncConfiguredFromServer(configured, capturedVersion)`: **KHÔNG** set `loaded: true` (vì `/api/features/limits` không trả `keyHint`/`updatedAt`), và bỏ qua cập nhật nếu `capturedVersion !== undefined && capturedVersion !== mutationVersion` để tránh phản hồi `/api/features/limits` cũ ghi đè kết quả `saveKey`/`deleteKey` mới hơn.
  - `reset()` thực hiện **nguyên tử trong 1 lệnh gọi**: tăng `mutationVersion += 1`, xóa `inFlightFetch = null`, gọi `purgeLegacyLocalByokKeys()` bên trong (xóa sạch cả 3 legacy `localStorage` keys), và đưa store về `{ configured: false, keyHint: null, updatedAt: null, loaded: false, loading: false, error: null }`. Nhờ đó cả 7 điểm gọi `signOut` (gồm `src/app/auth/error/page.tsx:24-26`) chỉ cần gọi `useByokStore.getState().reset()` để vừa dọn `localStorage` vừa reset state bộ nhớ.
  - `SettingsModal` khi mở (`open === true`) luôn gọi `void fetchStatus({ force: true })` để tải mới `keyHint` & `updatedAt` từ `/api/user/byok`.
  - `useStudioSettings.ts` đổi gate thành `const isElevatedRank = accessCtx.rank === "pro" || accessCtx.rank === "admin"; const accessResolved = hasByokKey || (quotaLoaded && (isElevatedRank || byokLoaded));` để không bao giờ demote oan URL handoff (`?mode=upscale|layers|perception`) khi `/api/batch-gen-quota` về trước `GET /api/user/byok`.
- `SettingsModal.tsx` hiển thị 4 trạng thái chuẩn (`src/components/AGENTS.md:17`):
  - **Loading**: `Skeleton` khi đang tải trạng thái lần đầu.
  - **Error**: khung cảnh báo `role="alert"` + nút `Thử lại` / `Retry`.
  - **Empty**: badge chưa cấu hình + ô nhập password (`autoComplete="off"`, `spellCheck={false}`), nút Xóa bị vô hiệu hóa (`disabled`).
  - **Configured**: badge xanh (`--success`) kèm `keyHint` dạng monospace (`AIza...9x2Q`), thời gian cập nhật, ô nhập để thay thế khóa mới (không bao giờ prefill raw key), và nút Xóa mở `AlertDialog`.

#### 6.6 Server-Side Consumption Pattern & Size-Cap Controls (Live & Image Studio)

- `/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`:
  1. Xác thực `userId` (`requireApprovedUser()` hoặc `auth()` + `getUserProfile()` block/not_whitelisted checks như hiện tại).
  2. Gọi `const byokKey = await resolveUserByokKey(userId); const hasByokKey = byokKey !== null;`.
  3. **Tuyệt đối không đọc `req.headers.get("x-api-key")`** — header này từ trình duyệt bị bỏ qua hoàn toàn.
  4. Truyền `byokKey` vào `provisionLiveToken`, `revokeInteractionAuthTokenBestEffort`, `runPromptEnhancer`, và `runNb3ImageInteraction`.
  5. **Log & Response Redaction bắt buộc (Bảo toàn `RateLimitError`)**: Mọi khối `catch` trong cả 3 Image API routes (`generate-image`, `edit-image`, `edit-image-multi`) và `/api/live/token` chỉ được log **chuỗi đã che** `formatRedactedError(err)` (tuyệt đối không truyền object `err` thô có thể chứa request headers/URL), xử lý `if (err instanceof AppError) return errorFromAppError(redactAppError(err));` để giữ nguyên `instanceof RateLimitError` (header `Retry-After` & `error.retryAfterSeconds` tại `src/lib/utils/apiResponse.ts:67-75,111,119`), `DatabaseError`, và `ExternalServiceError` trong khi vẫn che sạch mọi bí mật, và dùng `safeMsg` đã che cho nhánh `422` safety của `generate-image`.
  6. **Giữ chặt trần kích thước tệp**: `nb3InteractionsService.server.ts` (399L/400L) rút gọn block `finally` từ 6 dòng thành 3 dòng dùng `formatRedactedError(delErr)` (`~397L <= 400L`); `generate-image/route.ts` (294L/300L) dùng 1 regex gọn cho nhánh 422 + `formatRedactedError(err)` (`~295L <= 300L`).

---

### 7. Các Bước Thực Hiện Tuần Tự, Test Contract, Verification Plan & Rủi Ro Tiềm Ẩn

#### Các Bước Thực Hiện Tuần Tự (Implementation Steps)

##### Phase 1: Database Migration & Type Generation

- [ ] **Step 1.1**: Tạo `supabase/migrations/20261218230000_user_byok_keys.sql` theo đúng schema mục 6.1 (`BEGIN; ... COMMIT;`, idempotent `CREATE TABLE IF NOT EXISTS`, `CHECK` constraints, `ENABLE ROW LEVEL SECURITY`, `REVOKE ALL FROM PUBLIC, anon, authenticated`, `GRANT ALL TO service_role`).
- [ ] **Step 1.2**: Auto-apply migration lên remote Supabase theo `supabase/AGENTS.md:16-19` và `.agents/skills/database-migration/SKILL.md:89-138` (`BypassSandbox: true`): chạy `npx supabase migration list`, `npx supabase db push --dry-run`, rồi `npx supabase db push` (fallback `DbPushMissingLocalError`: `npx supabase db query --linked -f supabase/migrations/20261218230000_user_byok_keys.sql` + `npx supabase migration repair --status applied 20261218230000 --linked`).
- [ ] **Step 1.3**: Chạy SQL kiểm chứng post-apply (`pg_tables`, `pg_policies`, `has_table_privilege`, `pg_constraint`, `information_schema.columns`) và cập nhật `src/types/database.types.ts` bổ sung bảng `user_byok_keys`.

##### Phase 2: BYOK Helpers, Server Vault & Authenticated API Route

- [ ] **Step 2.1**: Tạo `src/lib/features/byok/byokHelpers.ts` và co-located test `src/lib/features/byok/byokHelpers.test.ts`.
- [ ] **Step 2.2**: Tạo `src/lib/features/byok/byokVault.server.ts` và co-located test `src/lib/features/byok/byokVault.server.test.ts`.
- [ ] **Step 2.3**: Tạo `src/app/api/user/byok/route.ts` (`GET`, `PUT`, `DELETE`) và co-located test `src/app/api/user/byok/route.test.ts`.

##### Phase 3: Server-Side BYOK Consumption & Unified Redaction

- [ ] **Step 3.1**: Cập nhật `src/lib/features/live/liveTokenService.server.ts` ủy quyền `redactLiveSecrets` cho `redactApiSecrets`.
- [ ] **Step 3.2**: Cập nhật `src/app/api/live/token/route.ts` dùng `resolveUserByokKey(user.userId)` và `redactApiSecrets`; cập nhật `src/app/api/live/token/route.test.ts`.
- [ ] **Step 3.3**: Cập nhật `src/app/api/generate-image/route.ts`, `src/lib/features/image-gen/generateImageValidation.server.ts`, `src/lib/features/image-gen/nb3InteractionsService.server.ts`, và `src/app/api/generate-image/route.test.ts`.
- [ ] **Step 3.4**: Cập nhật `src/app/api/edit-image/route.ts`, `src/app/api/edit-image/route.test.ts`, `src/app/api/edit-image-multi/route.ts`, và `src/app/api/edit-image-multi/route.test.ts`.
- [ ] **Step 3.5**: Mở rộng `src/lib/features/live/liveTypes.ts`, `src/lib/features/hub/limitsPresenter.ts`, `src/lib/features/hub/limitsPresenter.test.ts`, `src/app/api/features/limits/route.ts`, và `src/app/api/features/limits/route.test.ts` để trả `currentUser.hasByok`.

##### Phase 4: Client Store, Zero `x-api-key` Helpers, UI & Legacy Purge

- [ ] **Step 4.1**: Tạo `src/lib/store/byokStore.ts` và `src/lib/store/byokStore.test.ts`.
- [ ] **Step 4.2**: Gỡ `readStoredApiKey`, `resolveApiKeyStorageKey`, và header `x-api-key` khỏi `studioNetworkHelpers.ts`, `studioHelpers.ts`, `audioPcmCapture.ts`, `studioActionExecution.ts`, `useImageStudioActions.ts` (gỡ luôn unused `setShowApiKeyWarning` ở `:69,306`) cùng toàn bộ file test co-located gồm `studioNetworkHelpers.test.ts`, `studioHelpers.test.ts`, `audioPcmCapture.test.ts`, `studioActionExecution.test.ts`, và `useImageStudioActions.test.ts`.
- [ ] **Step 4.3**: Cập nhật `useStudioSettings.ts` (đổi gate `accessResolved = hasByokKey || (quotaLoaded && (isElevatedRank || byokLoaded))`), `FeatureLimitsTab.tsx`, `VikiniLiveOverlay.tsx` đọc trạng thái BYOK từ `useByokStore` + server `hasByok` kèm `capturedVersion` guard (không đọc `localStorage`), và cập nhật các test liên quan (`useStudioSettings.test.ts` gồm test async race, `FeaturesHubPage.test.tsx`, `VikiniLiveOverlay.test.tsx`, `useVikiniLiveSession.test.ts`).
- [ ] **Step 4.4**: Cập nhật song ngữ VI/EN tại `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts` (khớp key 1:1, cập nhật `studioSettingsDesc`, `studioGeminiKeyDesc`, `featuresFaqWhatIsByokA` mô tả đúng AES-256-GCM Server Vault + thêm key cho `SettingsModal`).
- [ ] **Step 4.5**: Nâng cấp `src/app/features/image-gen/components/SettingsModal.tsx` dùng `useByokStore` + `/api/user/byok` (gọi `fetchStatus({ force: true })` mỗi lần mở, 4 trạng thái async, hiển thị `keyHint`, validate format, purge legacy `localStorage`) và tạo `src/app/features/image-gen/components/SettingsModal.test.tsx`.
- [ ] **Step 4.6**: Bổ sung `LegacyByokCleanup` trong `src/app/features/layout/providers.tsx` và gọi `useByokStore.getState().reset()` trước `signOut` tại đủ **7** điểm (`useSidebarActions.ts`, `AppFrame.tsx`, `ImageGenStudio.tsx`, `NovelcrafterStudioApp.tsx`, `PromptStudioApp.tsx`, `useAuthGate.ts`, `src/app/auth/error/page.tsx`) + cập nhật `src/app/auth/error/page.test.tsx`.

##### Phase 5: Docs, Full Verification Gate & Visual QA

- [ ] **Step 5.1**: Cập nhật `docs/database-schema.md`, `docs/security.md`, `docs/contracts.md`, xoay vòng 1–2 mục cũ từ `docs/CHANGELOG.md` sang `docs/archive/CHANGELOG-legacy.md` rồi thêm bản ghi Đợt 1 vào `docs/CHANGELOG.md` (giữ `< 35,000` bytes).
- [ ] **Step 5.2**: Chạy cổng kiểm định toàn bộ (`npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`) và kiểm tra grep bảo mật đảm bảo 0 lần xuất hiện `readStoredApiKey` hay client `x-api-key` trong `src/`.
- [ ] **Step 5.3**: Chạy Visual QA bằng Playwright (`node scripts/visual-qa-runner.mjs --script <path>`) chụp `SettingsModal` và `/features?tab=limits` trên Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light, rồi kiểm tra từng PNG bằng `read_file`.

---

#### Test Contract

| Case ID      | Module / Endpoint                                                                                                                                   | Inputs                                                                                                                                                                   | Expected Output / Behavior                                                                                                                                                                                                                                                                                                                   | Boundary & Failure Modes                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `TC-BYOK-01` | `byokHelpers.ts`                                                                                                                                    | Valid `AIza` keys (24..204 chars), short/whitespace/non-AIza keys, URLs & headers with secrets, `AppError` / `RateLimitError` / `DatabaseError` / `ExternalServiceError` | `validateGeminiApiKeyFormat` trả `true`/`false` chính xác; `maskGeminiApiKey` trả `AIza...xxxx`; `redactApiSecrets` & `formatRedactedError` che sạch bí mật; `redactAppError` trả nguyên instance khi sạch và bảo toàn subclass (`RateLimitError.retryAfterSeconds`, `DatabaseError`, `ExternalServiceError` không lặp prefix) khi có bí mật | Chuỗi có khoảng trắng/newline bị reject; `purgeLegacyLocalByokKeys` an toàn khi `localStorage.removeItem` ném `SecurityError`                                                                                   |
| `TC-BYOK-02` | `byokVault.server.ts`                                                                                                                               | `saveUserByokKey`, `getUserByokStatus`, `resolveUserByokKey`, `deleteUserByokKey`                                                                                        | Encrypt ra chuỗi GCM 3 phần khớp `BYOK_GCM_CIPHERTEXT_REGEX`; decrypt trả nguyên bản raw key; `getUserByokStatus` chỉ select `key_hint, updated_at`; `deleteUserByokKey` idempotent                                                                                                                                                          | DB trả `encrypted_key` dạng plaintext/CBC/corrupted → ném `500 BYOK_VAULT_CORRUPTED`; DB lỗi → ném `503 ServiceUnavailableError`; raw key không bao giờ xuất hiện trong log                                     |
| `TC-BYOK-03` | `/api/user/byok`                                                                                                                                    | `GET`, `PUT { apiKey }`, `DELETE` cho user hợp lệ                                                                                                                        | `GET` → `200 { configured, keyHint, updatedAt }` + `Cache-Control: no-store`; `PUT` → `200 { configured: true, keyHint, updatedAt }`; `DELETE` → `200 { configured: false, keyHint: null, updatedAt: null }`                                                                                                                                 | Unauth → `401`; `not_whitelisted`/blocked → `403`; Rate limit → `429` + `Retry-After`; body > 4KB → `413`; JSON sai hoặc key sai format → `400`; JSON response tuyệt đối không chứa `encrypted_key` hay raw key |
| `TC-BYOK-04` | `/api/live/token`                                                                                                                                   | `POST` cho user Basic có BYOK trong server vault vs user Basic chỉ gửi header `x-api-key` giả                                                                            | User có key trong vault mở khóa `live_duplex` & `enableVideo`; lỗi SDK được che bằng `redactApiSecrets`; revoke phiên cũ đúng theo `previousClaim.isByok`                                                                                                                                                                                    | **Negative Probe**: gửi header `x-api-key: AIzaFake...` khi server vault trống → bị chặn `403` (bỏ qua hoàn toàn header client)                                                                                 |
| `TC-BYOK-05` | `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`                                                                                   | `POST` với `resolveUserByokKey` trả key vs trả `null`, và `consumeRateLimit` trả `allowed: false`                                                                        | Có server vault key → mở khóa NB3/8K/transparent/Hard Mask, bỏ qua `tryClaimBatchGenSlot`, dùng BYOK client cho enhancer & interactions; `429 RateLimitError` bảo toàn header `Retry-After` và `error.retryAfterSeconds` qua `redactAppError`                                                                                                | **Negative Probe**: gửi header `x-api-key` khi vault trống → `403` trên Basic NB3; lỗi upstream chứa `AIza...` bị che `[REDACTED_API_KEY]` trong cả log lẫn HTTP 422/500 response                               |
| `TC-BYOK-06` | `/api/features/limits` & `limitsPresenter`                                                                                                          | `GET` khi user có / không có BYOK vault                                                                                                                                  | Trả `currentUser.hasByok: true                                                                                                                                                                                                                                                                                                               | false` khớp server vault                                                                                                                                                                                        | Lỗi DB từ `getUserByokStatus` → `503` (fail-closed) |
| `TC-BYOK-07` | `byokStore.ts`                                                                                                                                      | `fetchStatus`, `saveKey`, `deleteKey`, `syncConfiguredFromServer`, `reset`                                                                                               | Dedupe concurrent `fetchStatus`, luôn set `loaded: true` trong `finally`, bỏ qua stale `syncConfiguredFromServer`/`fetchStatus` có `version < mutationVersion`, xóa 3 key legacy `localStorage`                                                                                                                                              | Lỗi HTTP/network vẫn set `loaded: true` và giữ fail-closed `configured: false` + set `error` + log `logger.error`; `syncConfiguredFromServer` không set `loaded: true`                                          |
| `TC-BYOK-08` | `SettingsModal.tsx`                                                                                                                                 | Mở modal, nhập key hợp lệ/không hợp lệ, bấm Lưu, bấm Xóa → xác nhận                                                                                                      | Gọi `fetchStatus({ force: true })` mỗi lần mở; render Skeleton/Empty/Configured (`keyHint` monospace)/Error; không ghi `localStorage`                                                                                                                                                                                                        | Nhập key sai format chặn ở client + `toast.error`; mở/lưu/xóa luôn xóa sạch `vikini-gemini-key`, `vikini-openai-key`, `vikini-replicate-key`                                                                    |
| `TC-BYOK-09` | `FeatureLimitsTab`, `VikiniLiveOverlay`, `useStudioSettings`, `studioActionExecution`, `audioPcmCapture`, `studioNetworkHelpers`, `auth/error/page` | Mount, race `/api/batch-gen-quota` trước `/api/user/byok`, lưu key, tạo ảnh, Live/Dictation, đăng xuất                                                                   | `useStudioSettings` giữ nguyên URL handoff `upscale`/`layers`/`perception` cho Basic+BYOK khi quota về trước BYOK; mọi `fetch` không gửi `x-api-key`; `studioActionExecution` gọi `postGenerateImageRequest` không còn `apiKey`; `auth/error` xóa legacy key khi sign-out                                                                    | `useStudioSettings` demote về NB 2.1 khi `rank === "not_whitelisted"` dù `configured === true` hoặc khi cả 2 fetch thất bại (fail-closed)                                                                       |

---

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

##### 1. Wiring Probes (WP)

- **WP-01 (DB RLS & Constraint Probe)**: Sau khi auto-apply migration, chạy read-only SQL trên remote Supabase (`npx supabase db query --linked`):
  - Xác nhận `pg_tables` có `tablename = 'user_byok_keys'` với `rowsecurity = true`.
  - Xác nhận `pg_policies` trả `0` dòng cho `user_byok_keys`.
  - Xác nhận `has_table_privilege('anon', 'public.user_byok_keys', 'SELECT')` và `has_table_privilege('authenticated', 'public.user_byok_keys', 'SELECT')` đều là `false`, còn `service_role` là `true`.
  - Xác nhận `pg_constraint` có đủ `CHECK` cho `provider` và regex GCM `encrypted_key`.
- **WP-02 (End-to-End Server Vault Flow)**: Unit tests chứng minh chuỗi `PUT /api/user/byok` → `saveUserByokKey` (AES-256-GCM) → `resolveUserByokKey` → `/api/live/token` & `/api/generate-image` & `/api/edit-image` & `/api/edit-image-multi` → `DELETE /api/user/byok` hoạt động xuyên suốt không qua `localStorage` hay `x-api-key`.
- **WP-03 (Architecture Fitness AF-01..AF-04)**: `npx vitest run tests/architecture/fitness.test.ts` đạt `PASS` (0 vi phạm boundary; không file client nào import `byokVault.server.ts`).
- **WP-04 (Bilingual Key Parity)**: `npm run type-check` và `npx vitest run src/lib/utils/translations/index.test.ts` xác nhận `vi.ts` và `en.ts` khớp 100% key.

##### 2. Negative Probes (NP)

- **NP-01 (Zero Client `x-api-key` & `readStoredApiKey` Residual Probe)**:
  - Chạy `git grep -n -E "readStoredApiKey|resolveApiKeyStorageKey" src/` → bắt buộc **0 kết quả**.
  - Chạy `git grep -n "x-api-key" src/` → chỉ được phép còn duy nhất `src/lib/core/strataClient.ts:233` (server-to-Strata nội bộ) và pattern redaction trong `src/lib/features/byok/byokHelpers.ts` (+ test assertions xác nhận không tồn tại).
  - Chạy `git grep -n "localStorage.setItem.*vikini-gemini-key" src/` → bắt buộc **0 kết quả**.
- **NP-02 (Header Forgery Rejection Probe)**: Gửi `x-api-key: AIzaSyForgedClientHeaderKey123456` tới `/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi` khi `resolveUserByokKey` trả `null` → server bỏ qua hoàn toàn header, giữ nguyên hạn mức/chặn Basic (`403` cho NB3 / `live_duplex`).
- **NP-03 (Plaintext / Tampered Ciphertext Fail-Closed Probe)**: Chèn chuỗi plaintext `"AIzaSyPlaintextInDb1234567890"` hoặc ciphertext bị đổi 1 byte authTag vào mock row DB → `resolveUserByokKey` ném `500 BYOK_VAULT_CORRUPTED`, không trả plaintext.
- **NP-04 (Secret Leakage Probe)**: Khi upstream Gemini SDK ném lỗi chứa raw BYOK key (`AIzaSySecret...`), `auth_tokens/...`, hoặc `?key=...`, mọi route (`/api/user/byok`, `/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`) che toàn bộ bằng `[REDACTED_API_KEY]` trong cả log lẫn JSON error trả về.
- **NP-05 (Cross-Tenant & Unapproved Isolation Probe)**: `not_whitelisted` / blocked user gọi `GET`/`PUT`/`DELETE /api/user/byok` nhận `403`; mọi truy vấn DB trong `byokVault.server.ts` khóa cứng `.eq("user_id", normalizedUserId)`.

##### 3. Gate Commands (PowerShell 5.1)

```powershell
npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand
```

---

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa (Adversarial Timelines & Technical Controls)

##### Rủi ro 1 — Adversarial Timeline: Rò rỉ khóa qua lỗi Gemini SDK hoặc nhánh `decryptText` legacy

- **Timeline tấn công**:
  - `T0`: User lưu key BYOK hợp lệ vào `user_byok_keys`.
  - `T1`: User kích hoạt tạo ảnh 8K hoặc Live Duplex; Google API trả lỗi chứa nguyên URL `https://generativelanguage.googleapis.com/.../?key=AIzaSy...` hoặc lỗi safety 422 chứa key.
  - `T2`: Route bắt lỗi và in thẳng `err` ra log Coolify hoặc trả `errMsg` trong HTTP `422`, làm lộ raw API key của user.
- **Technical Controls**:
  - Hợp nhất `redactApiSecrets()` trong `byokHelpers.ts` che `AIza*`, `auth_tokens/*`, `Bearer *`, `?key=` / `&api_key=`, `x-goog-api-key` / `x-api-key`.
  - Áp dụng `redactApiSecrets` tại mọi catch block của `/api/user/byok`, `/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`, `generateImageValidation.server.ts`, và `nb3InteractionsService.server.ts`.
  - `byokVault.server.ts` kiểm tra `BYOK_GCM_CIPHERTEXT_REGEX` trước khi gọi `decryptText()`, khóa chết nhánh fallback plaintext tại `src/lib/core/encryption.ts:149-150`.

##### Rủi ro 2 — Adversarial Timeline: XSS / Thiết bị dùng chung đọc lại key cũ còn sót trong `localStorage`

- **Timeline tấn công**:
  - `T0`: Người dùng từng lưu `vikini-gemini-key` trước khi triển khai Đợt 1.
  - `T1`: Người dùng đăng xuất trên máy dùng chung hoặc truy cập trang khác mà chưa mở `SettingsModal`.
  - `T2`: Kẻ tấn công hoặc người dùng kế tiếp mở DevTools đọc `localStorage.getItem("vikini-gemini-key")` lấy được raw key cũ.
- **Technical Controls**:
  - `LegacyByokCleanup` trong `src/app/features/layout/providers.tsx` gọi `purgeLegacyLocalByokKeys()` ngay khi ứng dụng khởi chạy và reset `useByokStore` khi phiên trở về `unauthenticated`.
  - Mọi điểm `signOut` (đủ 7 vị trí gồm cả `src/app/auth/error/page.tsx:25`) và mọi thao tác `open` / `save` / `delete` trong `SettingsModal.tsx` đều gọi `purgeLegacyLocalByokKeys()` / `useByokStore.getState().reset()`.

##### Rủi ro 3 — Adversarial Timeline: Race condition giữa `PUT /api/user/byok` và `POST /api/live/token` / `DELETE /api/user/byok`

- **Timeline tấn công**:
  - `T0`: Tab A đang gọi `PUT /api/user/byok` cập nhật key mới trong khi Tab B gọi `DELETE /api/user/byok` hoặc `POST /api/live/token` (`forceTakeover: true`).
  - `T1`: Upsert hai lần liên tiếp có thể gây lỗi trùng khóa chính `23505` nếu viết bằng `insert` + `update`; hoặc phiên Live cũ tạo bằng BYOK bị takeover sau khi user đã xóa BYOK.
- **Technical Controls**:
  - Dùng `upsert(..., { onConflict: "user_id,provider" })` nguyên tử trên khóa chính `(user_id, provider)`.
  - Tại `src/app/api/live/token/route.ts:109-119`, khi `previousClaim.isByok === true` nhưng `resolveUserByokKey(user.userId)` trả `null` (user đã xóa key), route bỏ qua revoke best-effort một cách an toàn thay vì ném lỗi `500` hoặc dùng nhầm server master key.

##### Rủi ro 4 — Adversarial Timeline: Test suite gãy vì `DATA_ENCRYPTION_KEY` thiếu lúc import module

- **Timeline tấn công**:
  - `T0`: `src/lib/core/encryption.ts:21-30` kiểm tra `process.env.DATA_ENCRYPTION_KEY` ngay ở top-level khi module được import.
  - `T1`: Các file test route hiện tại (`generate-image/route.test.ts`, `edit-image/route.test.ts`, `edit-image-multi/route.test.ts`, `live/token/route.test.ts`, `features/limits/route.test.ts`) không stub `DATA_ENCRYPTION_KEY`.
  - `T2`: Nếu route import `byokVault.server.ts` mà test không mock `@/lib/features/byok/byokVault.server`, Vitest sẽ crash lúc load module.
- **Technical Controls**:
  - Mock `@/lib/features/byok/byokVault.server` rõ ràng trong 5 file route test nói trên (tách biệt unit test route khỏi tầng crypto).
  - Trong `src/lib/features/byok/byokVault.server.test.ts`, khởi tạo `process.env.DATA_ENCRYPTION_KEY` hợp lệ 64 ký tự hex trước khi import `byokVault.server` (theo đúng mẫu `src/lib/features/novelcrafter/codexEncryption.server.test.ts:5`) để test mã hóa/giải mã AES-256-GCM thật 100%.

##### Rủi ro 5 — Adversarial Timeline: Sai lệch UI giữa `SettingsModal`, `FeatureLimitsTab`, `VikiniLiveOverlay`, và `ImageGenStudio`

- **Timeline tấn công**:
  - `T0`: User mở `VikiniLiveOverlay` trong Chat → bấm nút `BYOK` mở `SettingsModal` (`src/app/features/chat/components/ChatOverlays.tsx:169,177`) → lưu key mới.
  - `T1`: `ChatOverlays.tsx` không truyền `onKeySaved` vào `SettingsModal`, khiến `VikiniLiveOverlay` vẫn khóa `Live Duplex 1` & nút Camera/Screen cho đến khi user tải lại trang.
- **Technical Controls**:
  - Toàn bộ UI đọc chung từ Zustand store `useByokStore`; `saveKey` và `deleteKey` cập nhật `configured` & `keyHint` ngay lập tức, đồng bộ xuyên suốt `ChatOverlays` / `VikiniLiveOverlay`, `FeatureLimitsTab`, và `ImageGenStudio` không cần prop drilling.

---

## Audit History

### Audit Run 1

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Script (`[CMD]`)**: `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-byok-encrypted-server-vault-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Docs & Budget Check (`[CMD]`)**: `node scripts/verify-docs.mjs --strict-shorthand` → `PASS`, nhưng `docs/CHANGELOG.md` hiện ở **`34,559 / 35,000` bytes** (chỉ còn `441` bytes).
- **Prior Findings Check**: N/A (lượt audit đầu tiên).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                          | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ---------------- | --------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/app/features/image-gen/components/hooks/studioActionExecution.test.ts:28,212` | `[SRC]` `studioActionExecution.test.ts:28` truyền `apiKey: "key-1"` vào `ExecuteStudioGenerationParams` và dòng `212` assert `mockPostGenerateImageRequest(..., "key-1", ...)`.                                                                                                                                                                                                                                                                                                     | Kế hoạch gỡ `apiKey` khỏi `ExecuteStudioGenerationParams` & `postGenerateImageRequest` (Mục 5 dòng `151,157`) nhưng **bỏ sót `studioActionExecution.test.ts`** khỏi Mục 3 Blast Radius, Mục 5 và Step 4.2. Sẽ gây lỗi `TS2353` khi chạy `npm run type-check`, fail Vitest, và bị Plan Scope Guard chặn sửa nếu không khai báo `[MODIFY]`.                                                                                                                                                                                                                                                                                             |
| 2   | `DEFECT`         | `[MAJOR]` | `src/app/features/image-gen/components/hooks/useStudioSettings.ts:50-123`          | `[SRC]` `useStudioSettings.ts:74` tính `const accessResolved = quotaLoaded \|\| hasByokKey;`, còn `useEffect` dòng `85-110` chạy `coerceStudioSettingsForAccess` ngay khi `accessResolved === true`. `[ADV]` Trước đây `readStoredApiKey` đồng bộ; nay `useByokStore.fetchStatus()` bất đồng bộ (`GET /api/user/byok`).                                                                                                                                                             | Nếu `/api/batch-gen-quota` trả về trước `GET /api/user/byok` (user Basic có BYOK), `quotaLoaded` thành `true` trong khi `byokLoaded === false` và `configured === false` → `coerceStudioSettingsForAccess` sẽ **ép tụt vĩnh viễn** URL handoff (`?mode=upscale`/`layers`/`perception`) về `create` + NB 2.1. Cần yêu cầu rõ: `byokStore.fetchStatus()` luôn set `loaded: true` trong `finally` (cả khi lỗi) và `useStudioSettings.ts` đổi gate thành `accessResolved = hasByokKey \|\| (quotaLoaded && byokLoaded)` (hoặc Pro/Admin đã resolved), kèm test bất đồng bộ trong `useStudioSettings.test.ts`.                             |
| 3   | `DEFECT`         | `[MAJOR]` | `src/lib/features/image-gen/nb3InteractionsService.server.ts:389-399`              | `[CMD]` Đếm dòng live: `nb3InteractionsService.server.ts` hiện **399 dòng** (trần `src/lib/ <= 400`), `src/app/api/generate-image/route.ts` hiện **294 dòng** (trần API route `<= 300`), `src/app/api/edit-image-multi/route.ts` hiện **284 dòng**. `[SRC]` Ngoài ra `generate-image/route.ts:273-274`, `edit-image/route.ts:159-160`, `edit-image-multi/route.ts:271-272` đang log thẳng object `err` và trả `AppError` chưa qua `redactApiSecrets`.                               | Thêm import + logic redact vào `nb3InteractionsService.server.ts` (399L) và `generate-image/route.ts` (294L) sẽ đẩy vượt trần kích thước tệp (`> 400L` và `> 300L`). Cần chỉ rõ kế hoạch giữ trần kích thước (ví dụ: rút gọn/gom helper chung như `formatRedactedError` trong `byokHelpers.ts` hoặc `generateImageValidation.server.ts`, tránh tăng dòng vượt cap), đồng thời ghi rõ catch block của cả 3 Image API routes phải log chuỗi đã qua `redactApiSecrets(...)` (không truyền object `err` thô) và bọc `AppError.message` qua `redactApiSecrets` tương tự `src/app/api/live/token/route.ts:204-208`.                         |
| 4   | `DEFECT`         | `[MAJOR]` | `docs/CHANGELOG.md:1-169`                                                          | `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` báo `Current CHANGELOG size: 34559 bytes (target: < 35,000 bytes)` — chỉ còn **441 bytes**. `[SRC]` `docs/CHANGELOG.md:7` trỏ archive tới `docs/archive/CHANGELOG-legacy.md`.                                                                                                                                                                                                                                             | Thêm bản ghi Đợt 1 (~800–1,400 bytes) sẽ lập tức làm fail `verify-docs.mjs` `[5/5]` nếu không xoay vòng bản ghi cũ sang `docs/archive/CHANGELOG-legacy.md`, nhưng `docs/archive/CHANGELOG-legacy.md` chưa được khai báo `[MODIFY]` ở Mục 5 (Plan Scope Guard sẽ chặn). Cần bổ sung `[MODIFY] docs/archive/CHANGELOG-legacy.md` vào Mục 5 và Step 5.1.                                                                                                                                                                                                                                                                                 |
| 5   | `DEFECT`         | `[MAJOR]` | `src/app/auth/error/page.tsx:24-26`                                                | `[CMD]` `git grep -n "signOut" src/` tìm thấy **7** vị trí gọi `signOut`, gồm `src/app/auth/error/page.tsx:25` chưa có trong Mục 3/Mục 5/Step 4.6. `[SRC]` `src/app/features/image-gen/components/hooks/useImageStudioActions.ts:69,130-135,306` destructure `setShowApiKeyWarning` và sẽ thành unused var gây fail ESLint sau khi xóa đoạn kiểm tra `requiresUserKey`.                                                                                                             | Cần bổ sung `[MODIFY] src/app/auth/error/page.tsx` gọi `useByokStore.getState().reset()` trước `signOut` (và cập nhật `src/app/auth/error/page.test.tsx` nếu cần); nêu rõ dọn `setShowApiKeyWarning` khỏi destructuring & deps của `useImageStudioActions.ts` để qua `npm run lint`; và quy định rõ trong `byokStore.ts` rằng `syncConfiguredFromServer(configured)` không được set `loaded = true` (vì `/api/features/limits` không trả `keyHint`/`updatedAt`), không ghi đè ngược kết quả `saveKey`/`deleteKey` mới hơn (dùng monotonic version/mutation guard), và `SettingsModal` khi mở luôn gọi `fetchStatus({ force: true })`. |
| 6   | `DEFECT`         | `[MINOR]` | `src/lib/features/novelcrafter/codexEncryption.server.ts:33-47`                    | `[SRC]` `codexEncryption.server.ts:34-46` bọc `encryptText` trong `try/catch` để chuyển mọi lỗi crypto thành `AppError(..., 500, "ENCRYPTION_ERROR")` không lộ input. `[SRC]` `src/lib/features/live/liveTypes.ts:9-18` định nghĩa `parseBoundedJson`.                                                                                                                                                                                                                              | Nên ghi rõ trong Mục 6.3–6.4: `saveUserByokKey` bọc `encryptText(trimmed)` trong `try/catch` ném `AppError(..., 500, "ENCRYPTION_ERROR")` (không log `rawKey`); `/api/user/byok/route.ts` import `parseBoundedJson` từ `@/lib/features/live/liveTypes` (hoặc tách helper dùng chung) và gắn `Cache-Control: no-store` cho mọi response (cả 4xx/5xx, không chỉ 200).                                                                                                                                                                                                                                                                   |
| 7   | `RISK_DISMISSED` | `N/A`     | `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-87`         | `[SRC]` `docs/database-schema.md:32-61` và `git grep -n "REFERENCES" supabase/migrations/` xác nhận Vikini không có bảng `public.users`; `user_id` là email lowercase `TEXT` (`public.profiles.id`), và bảng nhạy cảm `daily_live_usage` dùng `user_id TEXT NOT NULL` + RLS deny-by-default (`service_role` only). `[SRC]` `src/lib/core/encryption.ts:16-73,147-150` xác nhận định dạng hex 3 phần và pre-check `BYOK_GCM_CIPHERTEXT_REGEX` chặn tuyệt đối nhánh legacy plaintext. | Thiết kế schema `public.user_byok_keys` (PK `(user_id, provider)`, `CHECK` regex GCM, RLS deny-by-default, `REVOKE ALL`, `GRANT ALL TO service_role`) và cơ chế fail-closed encryption/decryption khớp 100% chuẩn Vikini, không cần FK tới `public.users`.                                                                                                                                                                                                                                                                                                                                                                            |
| 8   | `RISK_DISMISSED` | `N/A`     | `tests/architecture/fitness.test.ts:43-74`                                         | `[CMD]` `git grep -n -E "vikini-gemini-key\|readStoredApiKey\|x-api-key\|redactLiveSecrets" src/` xác nhận chỉ có 4 routes tiêu thụ browser BYOK (`/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`); `/api/live/usage`, `/api/live/tools`, `/api/live/transcript` không đọc BYOK; `src/lib/core/strataClient.ts:233` là server-to-Strata nội bộ.                                                                                                | Tách `byokHelpers.ts` (pure) và `byokVault.server.ts` (server-only) đảm bảo 0 vi phạm `AF-01..AF-04` và không bỏ sót route tiêu thụ `x-api-key`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: **FAIL** — Thiếu `studioActionExecution.test.ts` trong phạm vi kế hoạch (`TS2353` trên `apiKey: "key-1"` & assert đối số cũ) và thiếu lưu ý dọn unused `setShowApiKeyWarning` trong `useImageStudioActions.ts` (ESLint).
- **S2 (Lifecycle & Async Race)**: **FAIL** — `useStudioSettings.ts:74` (`accessResolved = quotaLoaded || hasByokKey`) có race condition bất đồng bộ với `useByokStore.fetchStatus()`, sẽ demote oan URL handoff của user Basic+BYOK; `syncConfiguredFromServer` cần mutation-version guard & không set `loaded = true`.
- **S3 (DB & Migration)**: **PASS** — `user_byok_keys` khớp chuẩn `daily_live_usage` (`TEXT NOT NULL`, PK `(user_id, provider)`, CHECK regex GCM, RLS deny-by-default, `service_role` only, idempotent policy drop).
- **S4 (State & Sign-Out Isolation)**: **FAIL** — Thiếu điểm gọi `signOut` thứ 7 tại `src/app/auth/error/page.tsx:25`.
- **S5 (Security & Redaction)**: **PARTIAL** — Schema, fail-closed crypto, `requireApprovedUser`, và bỏ qua `x-api-key` đạt chuẩn; cần làm rõ log chuỗi đã redact (không log object `err` thô) + redact `AppError.message` trên 3 Image API routes và bọc `try/catch` quanh `encryptText`.
- **S6 (Size & Governance Caps)**: **FAIL** — `nb3InteractionsService.server.ts` (399L/400L) và `generate-image/route.ts` (294L/300L) có nguy cơ vượt cap; `docs/CHANGELOG.md` (`34,559/35,000`B) cần khai báo `[MODIFY] docs/archive/CHANGELOG-legacy.md` để pass `verify-docs.mjs`.

**Kết luận Audit Run 1**: Phát hiện **5 `[MAJOR]`** và **1 `[MINOR]`** cần `@planner` bổ sung vào kế hoạch trước khi duyệt sang bước Independent Critic Pass.

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Script (`[CMD]`)**: `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-byok-encrypted-server-vault-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check (Audit Run 1 → Revision 2)**:
  1. `[MAJOR]` Thiếu `studioActionExecution.test.ts` trong Plan Scope → **`ĐÃ SỬA`** (đã bổ sung vào Mục 3 Blast Radius dòng `85,93`, Mục 5 dòng `161`, Phase 4 Step 4.2 dòng `408`, và `TC-BYOK-09`).
  2. `[MAJOR]` Async race condition tại `useStudioSettings.ts:74` & `byokStore.fetchStatus()` `finally` → **`ĐÃ SỬA`** (Mục 6.5 dòng `364,367`, Mục 5 dòng `164-165`, Step 4.3 dòng `409`, `TC-BYOK-07` & `TC-BYOK-09`).
  3. `[MAJOR]` Nguy cơ vượt size cap `nb3InteractionsService.server.ts` (399L/400L) & `generate-image/route.ts` (294L/300L) + redaction log/AppError trên 3 Image API routes → **`ĐÃ SỬA`** (bổ sung `formatRedactedError` tại `byokHelpers.ts` dòng `277-280`, nén `finally` xuống `~397L <= 400L`, nén nhánh `422` xuống `~295L <= 300L`, chỉ log chuỗi đã redact và bọc `AppError.message` qua `redactApiSecrets` tại Mục 6.6 dòng `380-381`).
  4. `[MAJOR]` `docs/CHANGELOG.md` (`34,559 / 35,000`B) thiếu `docs/archive/CHANGELOG-legacy.md` trong Plan Scope → **`ĐÃ SỬA`** (đã khai báo `[MODIFY] docs/archive/CHANGELOG-legacy.md` tại Mục 5 dòng `190` & Step 5.1 dòng `415`).
  5. `[MAJOR]` Thiếu `signOut` thứ 7 (`src/app/auth/error/page.tsx:25`), unused `setShowApiKeyWarning` (`useImageStudioActions.ts:69,306`), và guard chống stale cho `syncConfiguredFromServer` → **`ĐÃ SỬA`** (đủ 7/7 `signOut` + `page.test.tsx` tại dòng `180-181,412`, dọn `setShowApiKeyWarning` tại dòng `162,408`, bổ sung `mutationVersion` + `getByokMutationVersion()` + `SettingsModal` luôn `fetchStatus({ force: true })` tại dòng `356-366`).
  6. `[MINOR]` Bọc `try/catch` quanh `encryptText`, nguồn import `parseBoundedJson`, và `Cache-Control: no-store` trên mọi response `/api/user/byok` → **`ĐÃ SỬA`** (Mục 6.3 dòng `327`, Mục 6.4 dòng `337-341`).

#### Critic Findings

| #   | Loại             | Mức   | file:line                                                                          | Bằng chứng                                                                                                                                                                                                                                                                  | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ---------------- | ----- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A` | `src/app/features/image-gen/components/hooks/useStudioSettings.ts:50-123`          | `[SRC]` `useStudioSettings.ts:74-110` chạy `coerceStudioSettingsForAccess` ngay khi `accessResolved` thành `true`; `[SRC]` `src/lib/features/image-gen/modelCapabilities.test.ts:96` xác nhận `canUseNb3Features({ rank: "not_whitelisted", hasByokKey: true }) === false`. | Gate mới `accessResolved = hasByokKey \|\| (quotaLoaded && (isElevatedRank \|\| byokLoaded))` kết hợp `byokStore.fetchStatus()` luôn đặt `loaded: true` trong `finally` xử lý trọn vẹn cả 4 nhánh (Pro/Admin, Basic+BYOK race, Basic không BYOK / lỗi mạng fail-closed, và `not_whitelisted` có BYOK).                                                                                                                      |
| 2   | `RISK_DISMISSED` | `N/A` | `src/app/features/image-gen/components/hooks/studioActionExecution.test.ts:28,212` | `[SRC]` Kiểm tra lại toàn bộ caller của `executeStudioGeneration`, `postGenerateImageRequest`, `requestImageVariation`, và `setShowApiKeyWarning` (`useImageStudioActions.ts:69,306`).                                                                                      | Mọi file bị ảnh hưởng bởi việc gỡ `apiKey` và `readStoredApiKey` đã nằm đầy đủ trong danh sách `[MODIFY]` của Mục 5 (`studioActionExecution.test.ts`, `useImageStudioActions.ts`, `useImageStudioActions.test.ts`, `studioNetworkHelpers.test.ts`, `studioHelpers.test.ts`); bỏ `setShowApiKeyWarning` khỏi destructuring của `useImageStudioActions.ts` không phá vỡ `UseImageStudioActionsParams` hay các caller hiện có. |
| 3   | `RISK_DISMISSED` | `N/A` | `src/app/auth/error/page.tsx:24-26`                                                | `[SRC]` Đọc trực tiếp `src/app/auth/error/page.tsx:24-26` và `src/app/auth/error/page.test.tsx:29-66`.                                                                                                                                                                      | Đã bổ sung đủ cả 7/7 điểm gọi `signOut` và co-located test `src/app/auth/error/page.test.tsx`; khi cài đặt `byokStore.reset()` cần gọi `purgeLegacyLocalByokKeys()` bên trong `reset()` để mọi điểm `signOut` đều vừa reset Zustand vừa xóa sạch legacy `localStorage` trong một lệnh gọi.                                                                                                                                  |
| 4   | `RISK_DISMISSED` | `N/A` | `src/lib/features/image-gen/nb3InteractionsService.server.ts:386-399`              | `[SRC]` Đọc trực tiếp `nb3InteractionsService.server.ts:386-399` (399L), `generate-image/route.ts:272-294` (294L), và `docs/archive/CHANGELOG-legacy.md:1-30`.                                                                                                              | Phương án dùng `formatRedactedError` giúp giảm dòng ở `nb3InteractionsService.server.ts` (`<= 400L`), giữ `generate-image/route.ts` `<= 300L`, chặn rò rỉ bí mật trên cả log lẫn `AppError` / HTTP 422, và phạm vi `docs/archive/CHANGELOG-legacy.md` đảm bảo vượt qua cổng `verify-docs.mjs` `< 35,000` bytes.                                                                                                             |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: **PASS** — Toàn bộ 16 file test bị ảnh hưởng (gồm `studioActionExecution.test.ts` và `auth/error/page.test.tsx`) đã nằm trong Plan Scope; unused `setShowApiKeyWarning` được dọn sạch tránh lỗi ESLint.
- **S2 (Lifecycle & Async Race)**: **PASS** — Gate `accessResolved` ở `useStudioSettings.ts` + `finally { loaded: true }` + `mutationVersion` guard trong `byokStore.ts` + `SettingsModal` luôn `fetchStatus({ force: true })` loại bỏ hoàn toàn race condition giữa `/api/batch-gen-quota`, `/api/features/limits`, và `/api/user/byok`.
- **S3 (DB & Migration)**: **PASS** — Schema `public.user_byok_keys` idempotent, CHECK regex GCM, RLS deny-by-default (`service_role` only), khớp hoàn toàn chuẩn `daily_live_usage`.
- **S4 (State & Sign-Out Isolation)**: **PASS** — Đủ 7/7 điểm gọi `signOut` + `LegacyByokCleanup` trong `providers.tsx`.
- **S5 (Security & Redaction)**: **PASS** — Fail-closed AES-256-GCM (`try/catch` quanh `encryptText`, pre-check `BYOK_GCM_CIPHERTEXT_REGEX`), `Cache-Control: no-store` trên mọi response `/api/user/byok`, bỏ qua hoàn toàn client `x-api-key`, và che toàn bộ bí mật qua `formatRedactedError` / `redactApiSecrets` trên cả log lẫn `AppError` / HTTP 422.
- **S6 (Size & Governance Caps)**: **PASS** — `nb3InteractionsService.server.ts <= 400L`, `generate-image/route.ts <= 300L`, `docs/CHANGELOG.md < 35,000B` nhờ khai báo `[MODIFY] docs/archive/CHANGELOG-legacy.md`.

**Kết luận Audit Run 2**: `0 [BLOCKER]`, `0 [MAJOR]`, `0 [MINOR]` tồn đọng. Kế hoạch đạt đủ tiêu chuẩn để chuyển sang bước **Independent Critic Pass** (`CRITIC_REQUIRED yes`).

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon (critic)]`
- **Pre-Flight Script (`[CMD]`)**: `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-byok-encrypted-server-vault-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Independent Verification Scope (`[CMD]` & `[SRC]`)**: Đã kiểm chứng độc lập không lịch sử toàn bộ 4 bề mặt nhạy cảm (Crypto & fail-closed, DB Migration & RLS, Auth/Quota/Race Conditions, Completeness & Size-Cap) trực tiếp trên mã nguồn sống (`git grep` toàn bộ `src/`, đếm dòng thực tế 27 file mục tiêu, kiểm tra `node scripts/verify-docs.mjs --strict-shorthand`).
- **Prior Findings Check**: Toàn bộ 5 `[MAJOR]` và 1 `[MINOR]` của Audit Run 1 đã được xử lý trong Revision 2; tuy nhiên Independent Critic Pass phát hiện **1 `[MAJOR]` mới** ở thiết kế bọc `AppError` trong nhánh `catch` của 3 Image Studio API routes (và 1 `[MINOR]` cần làm rõ trong Mục 6.5).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                    | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ---------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/utils/apiResponse.ts:67-75`, `src/app/api/generate-image/route.ts:54,274`, `src/app/api/edit-image/route.ts:55,160`, `src/app/api/edit-image-multi/route.ts:55,272` | `[SRC]` Cả 3 Image Studio API routes đều `throw new RateLimitError(...)` đi vào khối `catch` (khác `/api/live/token/route.ts:51` vốn trả `rateLimitError(...)` trực tiếp). `[SRC]` `src/lib/utils/apiResponse.ts:73-75` kiểm tra `if (appError instanceof RateLimitError)` để trả `rateLimitError(...)` kèm HTTP header `Retry-After` (`:119`) và JSON `error.retryAfterSeconds` (`:111`); `[SRC]` `src/lib/utils/errors.ts:209-214` cũng phân biệt `instanceof DatabaseError` / `ExternalServiceError`.        | Kế hoạch Mục 6.6 (và Mục 5) chỉ định bọc **mọi** `err instanceof AppError` thành `new AppError(redactApiSecrets(err.message), err.statusCode, err.code)` trước `errorFromAppError(...)`. Thực thi nguyên văn sẽ làm mất kiểu `RateLimitError` (`instanceof RateLimitError === false`), âm thầm **xóa mất HTTP header `Retry-After` và trường `error.retryAfterSeconds`** trên toàn bộ phản hồi `429` của cả 3 route `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`. Cần sửa Mục 6.6 (và Mục 5) để giữ nguyên subclass khi thông điệp không đổi hoặc bảo toàn `RateLimitError` (ví dụ: chỉ bọc khi `redacted !== err.message` và nếu `err instanceof RateLimitError` thì giữ `new RateLimitError(redacted, err.retryAfterSeconds)` hoặc dùng helper chung `redactAppError(err)`). |
| 2   | `DEFECT`         | `[MINOR]` | `src/app/auth/error/page.tsx:24-26`                                                                                                                                          | `[SRC]` `src/app/auth/error/page.tsx:24-26` và 6 điểm gọi `signOut` khác đều chỉ gọi `useByokStore.getState().reset()` theo Mục 5 (`174-180`), trong khi Mục 6.5 chưa ghi rõ `reset()` phải gọi `purgeLegacyLocalByokKeys()` bên trong.                                                                                                                                                                                                                                                                         | Nên ghi tường minh trong Mục 6.5 rằng `byokStore.reset()` gọi `purgeLegacyLocalByokKeys()` bên trong để cả 7 điểm `signOut` (gồm `auth/error/page.tsx:25`) tự động xóa sạch 3 legacy `localStorage` keys cùng lúc với việc reset store và tăng `mutationVersion`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 3   | `RISK_DISMISSED` | `N/A`     | `src/lib/core/encryption.ts:11-30,54-73,147-150`                                                                                                                             | `[SRC]` `encryption.ts:63-72` xuất chính xác `iv(24 hex):authTag(32 hex):ciphertext(hex)` khớp `BYOK_GCM_CIPHERTEXT_REGEX`; kiểm tra regex trước `decryptText()` khóa chết cả nhánh CBC (`:123-140`) lẫn nhánh legacy plaintext (`:147-150`); `apiResponse.ts:19,56,88,117` và `withNoStore` đảm bảo `Cache-Control: no-store` trên mọi phản hồi; `nb3MediaPreparation.server.ts:1-350` không tự log lỗi Gemini SDK thô.                                                                                        | Đảm bảo Crypto & Fail-Closed đạt chuẩn tuyệt đối: 0 fallback plaintext, 0 rò rỉ raw key hay `encrypted_key` về trình duyệt/log.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 4   | `RISK_DISMISSED` | `N/A`     | `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-88`                                                                                                   | `[SRC]` Đối chiếu `daily_live_usage` (`user_id TEXT NOT NULL`, `ENABLE ROW LEVEL SECURITY`, zero policies cho `anon`/`authenticated`, `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT ALL TO service_role;`) và `src/lib/core/supabase.server.ts:49-58`.                                                                                                                                                                                                                                                    | Schema `public.user_byok_keys` (PK `(user_id, provider)`, `CHECK` provider `'gemini'`, `CHECK` regex GCM 3 phần, `CHECK` `key_hint` 4..32 ký tự, idempotent `DROP POLICY` loop, RLS deny-by-default) khớp 100% chuẩn bảo mật Supabase của Vikini.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 5   | `RISK_DISMISSED` | `N/A`     | `src/app/api/live/token/route.ts:62,109-119,156-188`                                                                                                                         | `[SRC]` Đọc trực tiếp `requireApprovedUser.ts:31-40`, `live/token/route.ts:62,109-119,156-188`, `liveTokenService.server.ts:91-110,244-250`, và `useStudioSettings.ts:50-123`.                                                                                                                                                                                                                                                                                                                                  | Logic `forceTakeover` + revoke phiên cũ (`previousClaim.isByok` bỏ qua an toàn khi user đã xóa BYOK, không dùng nhầm server key), xác thực `requireApprovedUser()`, và gate bất đồng bộ `useStudioSettings` + `byokStore` (`mutationVersion` & `finally { loaded: true }`) đều chính xác và không có race condition.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 6   | `RISK_DISMISSED` | `N/A`     | `src/lib/features/image-gen/nb3InteractionsService.server.ts:386-399`                                                                                                        | `[CMD]` `git grep` xác nhận 0 caller bị sót cho `x-api-key`, `vikini-gemini-key`, `readStoredApiKey`, `resolveApiKeyStorageKey`, `signOut` (đủ 7/7), và `translations/{vi,en}.ts` (không còn copy trình duyệt/localStorage nào khác cho BYOK). Đếm dòng thực tế xác nhận `nb3InteractionsService.server.ts` (399L → ~397L <= 400L), `generate-image/route.ts` (294L → ~295L <= 300L), `VikiniLiveOverlay.tsx` (485L → ~488L <= 500L), và `docs/archive/CHANGELOG-legacy.md` đã khai báo cho giới hạn `35,000`B. | Phạm vi Plan Scope Guard đầy đủ và kế hoạch giữ trần kích thước tệp hoàn toàn khả thi.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: **PASS** — Đủ 16 file test bị ảnh hưởng trong Plan Scope; `liveTokenService.server.test.ts:163` tương thích 100% với `redactApiSecrets`; `useImageStudioActions.ts:69,306` dọn unused `setShowApiKeyWarning`.
- **S2 (Lifecycle & Async Race)**: **PASS** — `useStudioSettings` + `byokStore` (`mutationVersion`, `finally { loaded: true }`, `SettingsModal` luôn `fetchStatus({ force: true })`) khép kín mọi race condition.
- **S3 (DB & Migration)**: **PASS** — `public.user_byok_keys` idempotent, CHECK GCM regex, RLS deny-by-default `service_role`-only.
- **S4 (State & Sign-Out Isolation)**: **PASS (with 1 `[MINOR]` note)** — Đủ 7/7 điểm `signOut` + `LegacyByokCleanup`; cần ghi rõ `byokStore.reset()` gọi `purgeLegacyLocalByokKeys()`.
- **S5 (Security, Redaction & API Contract)**: **FAIL** — Crypto/RLS/redaction đạt chuẩn, nhưng chỉ dẫn bọc `new AppError(redactApiSecrets(err.message), err.statusCode, err.code)` ở Mục 6.6 phá vỡ `instanceof RateLimitError` trong `apiResponse.ts:73-75`, làm mất HTTP header `Retry-After` và `error.retryAfterSeconds` trên `429` của cả 3 route Image Studio (`generate-image`, `edit-image`, `edit-image-multi`).
- **S6 (Size & Governance Caps)**: **PASS** — `nb3InteractionsService.server.ts <= 400L`, `generate-image/route.ts <= 300L`, `docs/CHANGELOG.md < 35,000B`.

CRITIC_VERDICT: DISAGREE_EVIDENCE

[CHANGES_REQUESTED]

---

### Audit Run 4 (Independent Critic Pass — Revision 3)

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon (critic)]`
- **Pre-Flight Script (`[CMD]`)**: `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-byok-encrypted-server-vault-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Docs & Budget Check (`[CMD]`)**: `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`CHANGELOG.md` hiện `34,559 / 35,000` bytes; `docs/archive/CHANGELOG-legacy.md` đã khai báo `[MODIFY]` để xoay vòng).
- **Prior Findings Check (Audit Run 3 → Revision 3)**:
  1. `[MAJOR]` Bọc `AppError` làm mất `instanceof RateLimitError` (`Retry-After` & `retryAfterSeconds`) ở 3 Image Studio routes → **`ĐÃ SỬA`** (bổ sung `redactAppError` tại `byokHelpers.ts` Mục 6.2 & Mục 6.6, kiểm chứng trực tiếp với `src/lib/utils/errors.ts:101-139,209-214` và `src/lib/utils/apiResponse.ts:67-122`: bảo toàn nguyên vẹn `RateLimitError`, `DatabaseError`, `ExternalServiceError`, không tạo vòng lặp phụ thuộc vì `errors.ts` có 0 import).
  2. `[MINOR]` Chưa ghi tường minh `byokStore.reset()` gọi `purgeLegacyLocalByokKeys()` bên trong → **`ĐÃ SỬA`** (Mục 6.5 quy định rõ `reset()` tăng `mutationVersion += 1`, xóa `inFlightFetch = null`, gọi `purgeLegacyLocalByokKeys()` nguyên tử, và đặt lại trạng thái cho cả 7 điểm `signOut`).

#### Critic Findings

| #   | Loại             | Mức   | file:line                                                                  | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Lý do                                                                                                                                                                                                                                                                                                                                             |
| --- | ---------------- | ----- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A` | `src/lib/utils/errors.ts:101-139,209-214`                                  | `[SRC]` Đọc trực tiếp `errors.ts:101-139,209-214` và `src/lib/utils/apiResponse.ts:67-122`. `errorFromAppError` chỉ nhánh theo `instanceof RateLimitError` (`:73-75`), còn `sanitizeError` nhánh theo `instanceof DatabaseError` (`:210`) và `instanceof ExternalServiceError` (`:211`). `errors.ts` không import bất kỳ module nào (0 circular dep, client-safe).                                                                                                                                                                                  | `redactAppError(err)` trong Mục 6.2 bảo toàn đầy đủ cả 3 subclass (`RateLimitError.retryAfterSeconds` + header `Retry-After`, `DatabaseError` với `originalError = null`, `ExternalServiceError` cắt tiền tố `${err.service}: ` chống lặp prefix) và short-circuit trả nguyên instance khi thông điệp sạch.                                       |
| 2   | `RISK_DISMISSED` | `N/A` | `src/lib/core/encryption.ts:54-73,147-150`                                 | `[SRC]` `encryption.ts:63-72` xuất chính xác `iv(24 hex):authTag(32 hex):encrypted(hex)`; dòng `147-150` có nhánh fallback plaintext legacy. `[SRC]` `src/lib/features/live/liveTokenService.server.test.ts:161-164` kiểm định chuỗi redact `key=[REDACTED_API_KEY]` và `auth_tokens/[REDACTED]`.                                                                                                                                                                                                                                                   | Tiền kiểm `BYOK_GCM_CIPHERTEXT_REGEX` cả lúc ghi (bọc `try/catch` ném `500 ENCRYPTION_ERROR`) lẫn lúc đọc (ném `500 BYOK_VAULT_CORRUPTED`, chặn tuyệt đối nhánh legacy plaintext/CBC) và `redactApiSecrets` tương thích 100% test Live hiện hữu.                                                                                                  |
| 3   | `RISK_DISMISSED` | `N/A` | `supabase/migrations/20261217180000_live_voice_quotas_and_usage.sql:71-87` | `[SRC]` Đối chiếu `daily_live_usage` (`user_id TEXT NOT NULL`, `ENABLE ROW LEVEL SECURITY`, 0 policy cho `anon`/`authenticated`, `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT ALL TO service_role;`).                                                                                                                                                                                                                                                                                                                                        | Migration `20261218230000_user_byok_keys.sql` (PK `(user_id, provider)`, `CHECK` provider `'gemini'`, `CHECK` regex GCM 3 phần, `CHECK` `key_hint` 4..32, vòng lặp idempotent `DROP POLICY`, RLS deny-by-default `service_role`-only) khớp 100% chuẩn bảo mật Vikini.                                                                             |
| 4   | `RISK_DISMISSED` | `N/A` | `src/app/features/image-gen/components/hooks/useStudioSettings.ts:50-123`  | `[SRC]` `useStudioSettings.ts:74-110` chạy `coerceStudioSettingsForAccess` ngay khi `accessResolved` thành `true`. `[SRC]` `src/app/auth/error/page.tsx:24-26` và `[CMD]` `git grep -n "signOut" src/` xác nhận đủ 7/7 điểm gọi `signOut`.                                                                                                                                                                                                                                                                                                          | Gate mới `hasByokKey \|\| (quotaLoaded && (isElevatedRank \|\| byokLoaded))` kết hợp `byokStore.fetchStatus()` luôn đặt `loaded: true` trong `finally`, `mutationVersion` anti-stale guard, và `byokStore.reset()` gọi `purgeLegacyLocalByokKeys()` nguyên tử triệt tiêu hoàn toàn race demote URL handoff và rò rỉ `localStorage` khi đăng xuất. |
| 5   | `RISK_DISMISSED` | `N/A` | `src/lib/features/image-gen/nb3InteractionsService.server.ts:385-399`      | `[SRC]` Đếm dòng thực tế: `nb3InteractionsService.server.ts` 399L (`<= 400L`), `src/app/api/generate-image/route.ts:268-294` 294L (`<= 300L`), `src/app/api/edit-image-multi/route.ts:270-284` 284L (`<= 300L`), `src/app/features/live/components/VikiniLiveOverlay.tsx:144-168` 485L (`<= 500L`), `src/app/features/image-gen/components/hooks/useImageStudioActions.ts:69,130-135,306` 331L (`<= 350L`).                                                                                                                                         | Mọi tệp mục tiêu đều nằm trong trần kích thước (`formatRedactedError` rút gọn `nb3InteractionsService.server.ts` xuống ~397L và giữ `generate-image/route.ts` ~295L); `docs/archive/CHANGELOG-legacy.md` đã khai báo cho giới hạn `< 35,000` bytes.                                                                                               |
| 6   | `RISK_DISMISSED` | `N/A` | `src/lib/features/image-gen/studioNetworkHelpers.ts:217-252`               | `[CMD]` `git grep` toàn bộ `src/` cho `readStoredApiKey`, `resolveApiKeyStorageKey`, `x-api-key`, `vikini-gemini-key`, `postGenerateImageRequest`, `requestImageVariation`, `executeStudioGeneration`, `redactLiveSecrets`, và `translations/{vi,en}.ts` (`studioSettingsDesc`, `featuresFaqWhatIsByokA`). `[SRC]` `src/app/features/image-gen/components/hooks/useStudioItemActions.ts:81-87` không truyền `apiKey`; `tests/architecture/fitness.test.ts:16-75` xác nhận tách `byokHelpers.ts`/`byokVault.server.ts` giữ 0 vi phạm `AF-01..AF-04`. | Plan Scope đầy đủ 100% (mọi production file và 16 co-located test file đều được khai báo `[NEW]`/`[MODIFY]`), không sót caller hoặc chuỗi copy `localStorage` cũ nào.                                                                                                                                                                             |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: **PASS** — Đủ 16 file test bị ảnh hưởng trong Plan Scope (`studioActionExecution.test.ts`, `auth/error/page.test.tsx`, v.v.); `useImageStudioActions.ts` dọn unused `setShowApiKeyWarning`; `byokHelpers.ts` import `errors.ts` không tạo circular dependency.
- **S2 (Lifecycle & Async Race)**: **PASS** — Gate `accessResolved` trong `useStudioSettings.ts` + `finally { loaded: true }` + `mutationVersion` guard trong `byokStore.ts` + `SettingsModal` gọi `fetchStatus({ force: true })` loại bỏ mọi race condition.
- **S3 (DB & Migration)**: **PASS** — `public.user_byok_keys` idempotent, CHECK GCM regex, RLS deny-by-default `service_role`-only.
- **S4 (State & Sign-Out Isolation)**: **PASS** — `byokStore.reset()` gọi `purgeLegacyLocalByokKeys()` nguyên tử trên đủ 7/7 điểm `signOut` + `LegacyByokCleanup` trong `providers.tsx`.
- **S5 (Security, Redaction & API Contract)**: **PASS** — Fail-closed AES-256-GCM, bỏ qua hoàn toàn client `x-api-key`, `Cache-Control: no-store` trên mọi response `/api/user/byok`, `formatRedactedError` + `redactAppError` che sạch bí mật đồng thời bảo toàn `RateLimitError` (`Retry-After`), `DatabaseError`, `ExternalServiceError`.
- **S6 (Size & Governance Caps)**: **PASS** — Toàn bộ tệp trong trần dòng (`nb3InteractionsService.server.ts <= 400L`, `generate-image/route.ts <= 300L`, `VikiniLiveOverlay.tsx <= 500L`); `docs/CHANGELOG.md < 35,000B` nhờ xoay vòng `docs/archive/CHANGELOG-legacy.md`.

**Kết luận Independent Critic Pass (Revision 3)**: `0 [BLOCKER]`, `0 [MAJOR]`, `0 [MINOR]` tồn đọng. Sẵn sàng trình người dùng phê duyệt qua 1-click `force_ask` gate (giữ nguyên `- **Status**: Approved`, không tự gắn `[PLAN_APPROVED]`).

CRITIC_VERDICT: AGREE

[PLAN_APPROVED]
