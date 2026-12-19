# Implementation Plan: Đợt 2 — Side-by-Side Dual-Model Compare Chat

- **Status**: Completed
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Revision**: 3
- **Date**: 2026-12-19
- **Risk Tier**: Tier 2 — High-Risk (touches `src/app/api/chat-stream/**`, `src/app/api/messages/route.ts`, auth/quota/allowlist surfaces)
- **CRITIC_REQUIRED**: yes (declares `src/app/api/chat-stream/**`)

---

## Technical Plan

### 1. Mục Tiêu (Goal)

Xây dựng tính năng **Side-by-Side Dual-Model Compare Chat (So sánh song song 2 Model)** cho phép người dùng gửi 1 prompt đồng thời tới 2 Model đã chọn, theo dõi 2 luồng SSE song song cạnh nhau (Desktop `grid-cols-2`, Mobile `375px` dạng tab `Model A | Model B`), và bấm chọn **1 câu trả lời thắng** để lưu vào lịch sử cuộc trò chuyện chính nhằm giữ ngữ cảnh đơn luồng sạch cho các lượt tiếp theo.

Sau khi hoàn tất triển khai, cập nhật nội dung `/features` Hero 1 Slide 2 (`vi.ts` và `en.ts`, không nhắc Strata Local) để mô tả đúng cả hai năng lực: **So sánh song song 2 Model** và **Bảng đối chiếu thông số/chi phí**.

### Out of Scope (What We're NOT Doing)

- **Không thêm bảng DB mới hoặc SQL migration**: Không tạo bảng `compare_candidates`; bản nháp 2 ứng viên chỉ sống trong client state cho đến khi người dùng chọn câu trả lời thắng.
- **Không sửa `src/app/api/chat-stream/route.ts`**: Giữ nguyên `export const maxDuration = 800;` tại `src/app/api/chat-stream/route.ts:6` để bảo toàn tham chiếu `TC-G5` và test hiện hữu.
- **Không sửa 4 stream engine `openai-stream.ts`, `anthropic-stream.ts`, `openuncensored-stream.ts`, `strata-stream.ts`**: Tắt persistence ứng viên bằng cách thay `upsertAssistantMessage` thành no-op ngay tại `src/app/api/chat-stream/chatStreamCore.ts`.
- **Không thay đổi `user_byok_keys` hay luồng BYOK vault**: Giữ nguyên cơ chế client factory hiện tại.
- **Không quảng cáo Strata Local trên `/features`**: Giữ nguyên invariant đã khóa tại `src/app/features/hub/components/FeaturesHubPage.test.tsx:114-115` và `src/lib/features/hub/featuresCatalog.test.ts:11-19`.
- **Không hỗ trợ so sánh > 2 Model (3-way/4-way) hoặc Compare trong chế độ Image Studio / Novelcrafter / Live Voice**: Ngoài phạm vi Đợt 2.
- **Không triển khai RPC SQL atomic reservation (`reserve_daily_message_count`) trong đợt này**: Ghi nhận giới hạn TOCTOU `remaining === 1` thành rủi ro có kiểm soát giảm thiểu ở client (xem mục 7).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Pre-Work Reading (`read_file` Completed)

- `src/app/api/AGENTS.md:1-21` — quy tắc route mỏng `<= 300L`, auth trước rate-limit, abort cleanup, các tier `maxDuration`.
- `src/components/AGENTS.md:1-25` — Vikini 3.0 tokens, cấm legacy tokens/dead Shadcn classes, 4 async states, A11y, bilingual copy, Visual QA Playwright.
- `src/lib/AGENTS.md:1-18` — ranh giới AF-01..AF-04, TS strict (cấm `any`), co-located tests, size caps.
- `.agents/rules/02-bilingual-writing.md:1-74` — Fixed Bilingual UI Glossary (`Model`, `Suy luận`, `Hủy`, `Tin nhắn`, `Cuộc trò chuyện`, `Thử lại`) và STE-lite.
- `docs/security.md:65-100` — fail-closed AES-256-GCM encryption, Upstash Lua sliding window, allowlist schema `/api/messages`, `requireApprovedUser()`.
- `docs/contracts.md:41-120` — schema `Message` và `MessageMeta` (bao gồm `autoRoute`, `thinkingStats`, `thoughtSignatures`).
- `docs/database-schema.md:72-95` — cấu trúc bảng `conversations` và `messages`.

#### Skills Loaded & Applied

- **`.agents/skills/api-patterns/SKILL.md`** — Áp dụng `AppError`, `success()`, `error()`, `errorFromAppError()`, `rateLimitError()`, Zod v4 validation không `.passthrough()`.
- **`.agents/skills/streaming-patterns/SKILL.md`** — Áp dụng định dạng SSE `event: <type>\ndata: <json>\n\n`, cleanup `AbortController` và tách biệt parser khỏi UI.
- **`.agents/skills/add-translation/SKILL.md`** — Áp dụng thêm khóa camelCase đồng thời vào `vi.ts` + `en.ts`, chỉ dùng `useLanguage()` + `t("key")`.
- **`.agents/skills/vikini-investigate/SKILL.md`** — Áp dụng kiểm tra blast-radius bằng `git grep` cho `handleChatStreamCore`, `buildMessageContext`, `/api/messages`, `isSelectableChatModelId`, `incrementDailyMessageCount`, `slideChatModels`.

---

### 3. Assumptions & Cross-Task Dependencies

| #   | Giả định / Ràng buộc kỹ thuật                                                                                                                                                                                            | Bằng chứng (`[SRC]` / `[CMD]` / `[URL]`)                                                                                                                                                                          | Hệ quả thiết kế                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Cả 5 stream engine nhận `upsertAssistantMessage` qua DI từ `chatStreamCore.ts` và không gọi trực tiếp `upsertMessage()` ở engine                                                                                         | `[CMD]` `git grep -n "upsertAssistantMessage\|appendToContext" src/app/api/chat-stream/streaming/`; `[SRC]` `src/app/api/chat-stream/chatStreamCore.ts:361-388`                                                   | Chỉ cần truyền no-op `upsertAssistantMessage` & `setConversationAutoTitle` khi `ephemeral: true` để chặn ghi DB.                                                            |
| A2  | `buildMessageContext()` giả định `public.messages` đã chứa tin nhắn `user` của lượt hiện tại khi `validRows.length > 0`                                                                                                  | `[SRC]` `src/app/api/chat-stream/contextBuilder.ts:70-71`                                                                                                                                                         | **Bắt buộc** lưu 1 tin nhắn `user` duy nhất TRƯỚC khi mở 2 luồng SSE song song để tránh race condition thiếu prompt.                                                        |
| A3  | `POST /api/messages` hiện chỉ cho phép `role: z.literal("assistant")`, thiếu `content-length` check, chưa gọi `requireApprovedUser()`/`consumeRateLimit()`, và chưa allowlist `thoughtSignatures`/token counts/`compare` | `[SRC]` `src/app/api/messages/route.ts:22-104`, `src/app/api/messages/route.ts:106-138`                                                                                                                           | Tách `validators.ts`, thêm bounded payload check, `requireApprovedUser()`, `consumeRateLimit()`, union `user \| assistant`.                                                 |
| A4  | `upsertMessage()` khớp `(conversation_id, meta->>clientMessageId)` không kiểm tra `existingRow.role === role`                                                                                                            | `[SRC]` `src/lib/features/chat/messages.ts:214-256,288-301,319-332`                                                                                                                                               | Kiểm tra `existingRow.role !== role` → throw `new AppError(..., 409, "CONFLICT")` (dùng class tại `src/lib/utils/errors.ts:7-22`).                                          |
| A5  | `linkFilesToMessage()` lọc theo `user_id`/`conversation_id`/`message_id IS NULL` nhưng trả `void`; `ChatBubble` và `attachmentProcessor` đọc `meta.fileIds`                                                              | `[SRC]` `src/lib/features/files/fileService.server.ts:129-152`, `src/app/features/chat/components/ChatBubble.tsx:326-335`, `src/app/api/chat-stream/attachmentProcessor.ts:356-364`                               | Thêm `resolveOwnedFileIdsForMessage()` xác minh quyền sở hữu trước khi ghi `meta.fileIds` trên `role: "user"`.                                                              |
| A6  | `gemini-stream.ts` return sớm ở nhánh abort trước `processPostStream` và `usageMetadata`; `openuncensored-stream` & `strata-stream` phát `event: meta` `{ type: "emptyAnswerNotice", reason }`                           | `[SRC]` `src/app/api/chat-stream/streaming/gemini-stream.ts:952-961,991-1010`, `src/app/api/chat-stream/streaming/openuncensored-stream.ts:349-352`, `src/app/api/chat-stream/streaming/strata-stream.ts:436-439` | Phát `event: meta` `{ type: "thoughtSignatures", thoughtSignatures }` khi hoàn tất; chấp nhận không phát khi abort sớm L952.                                                |
| A7  | `GET /api/features/limits` trả `{ currentUser: { rank, dailyMessagesUsed }, ranks: [{ rank, dailyMessageLimit }] }` (`-1` = unlimited, không có field `remaining`)                                                       | `[SRC]` `src/lib/features/hub/limitsPresenter.ts:58,78-91`, `src/app/api/features/limits/route.ts:48`                                                                                                             | Tự tính `dailyMessageLimit - dailyMessagesUsed`; bỏ qua khi `dailyMessageLimit === -1`; fail-open nếu fetch lỗi mạng.                                                       |
| A8  | `ensureStreamConversation()` tạo conversation mới khi `selectedConversationId === null` kèm guard `isExecutionAborted`                                                                                                   | `[SRC]` `src/app/features/chat/components/hooks/chatStreamConversationHelper.ts:21-67`                                                                                                                            | Tái sử dụng để tạo `conversationId` trước khi gọi `POST /api/messages` từ màn hình Landing / New Chat.                                                                      |
| A9  | `saveMessage`/`upsertMessage` không cập nhật `conversations.updated_at` / `last_message_preview`; `titleFromUserMessage()` (pure 0-LLM) chưa export; `generateOptimisticTitle()` gọi Gemini API                          | `[SRC]` `src/lib/features/chat/conversations.ts:146,451,485,1009,1082`, `src/lib/core/autoTitleEngine.ts:62,118-133`                                                                                              | Export `titleFromUserMessage()`; `touchConversationAfterCompareCommit()` cắt preview `.slice(0, 80)`, giữ guard title mặc định, gọi `invalidateConversationsCache(userId)`. |
| A10 | `StrataQueue` là hàng đợi FIFO 1 slot (`active: 0 \| 1`, `maxPending = STRATA_DEFAULTS.QUEUE_MAX_PENDING`)                                                                                                               | `[SRC]` `src/lib/core/strataQueue.ts:19-22,58-168,196-221`                                                                                                                                                        | Cấm trùng `strata-local`; chạy `getStrataAdmission()` trên `model` sau override (`effectiveModel`).                                                                         |
| A11 | `chat-stream/route.ts` chỉ kiểm tra quota, rate-limit, gọi `handleChatStreamCore`, và tăng `daily_message_counts` khi `response.ok`                                                                                      | `[SRC]` `src/app/api/chat-stream/route.ts:69-109`                                                                                                                                                                 | Không cần sửa `route.ts`; `maxDuration = 800` tại dòng 6 và `route.test.ts` giữ nguyên 100%.                                                                                |
| A12 | `useChatStreamController.ts` (337L), `useChatStreamExecution.ts` (344L), `useChatMessageActions.ts` (349L) gần trần 350L; `ChatApp.tsx` (467L) gần trần 500L                                                             | `[SRC]` `src/app/features/chat/components/hooks/useChatStreamController.ts:337`, `src/app/features/chat/components/ChatApp.tsx:467`                                                                               | Tách toàn bộ logic Dual Compare sang hook mới `useCompareChatController.ts` + `useCompareCandidateStream.ts`.                                                               |
| A13 | Hero 1 Slide 2 trên `/features` sử dụng khóa `slideChatModels*` và có test khóa cứng không chứa chữ `strata`                                                                                                             | `[SRC]` `src/lib/features/hub/featuresCatalog.ts:98-105`, `src/app/features/hub/components/FeaturesHubPage.test.tsx:114-115`                                                                                      | Chỉ cập nhật bản dịch `vi.ts`/`en.ts` và visual minh họa, tuyệt đối không nhắc Strata Local.                                                                                |
| A14 | Model picker và server validator dùng sẵn `isSelectableChatModelId()` (chặn `image-studio`, `novelcrafter`, alias cũ)                                                                                                    | `[SRC]` `src/lib/core/modelRegistry.ts:374`, `src/app/api/user/default-model/route.ts:53`                                                                                                                         | Tái sử dụng `isSelectableChatModelId()` cho cả `modelOverride` lẫn `meta.compare.partnerModel`.                                                                             |

#### Cross-Task Blast Radius

- `POST /api/messages` callers (`[CMD]` `git grep -n "api/messages" src/`):
  - `src/app/features/chat/components/hooks/useChatPartialPersistence.ts:51` — **Compatible** (gửi `role: "assistant"` với `clientMessageId`, khớp nhánh `assistant` của discriminated union).
  - `src/app/api/messages/route.test.ts:34-409` — **Requires mock sync (Loại C)** vì route bổ sung `requireApprovedUser()` và `consumeRateLimit()`.
- `handleChatStreamCore` callers:
  - `src/app/api/chat-stream/route.ts:100` — **Compatible** (signature không đổi).
  - `src/app/api/chat-stream/chatStreamCore.test.ts:140` — **Compatible** (các field mới đều optional).
- `loadOrCreateConversation` callers:
  - `src/app/api/chat-stream/chatStreamCore.ts:139` — truyền thêm tham số optional `modelOverride`.
  - `src/app/api/chat-stream/conversationLoader.test.ts` — thêm test case cho `modelOverride`.
- `slideChatModels*` consumers:
  - `src/lib/features/hub/featuresCatalog.ts:101-104`, `src/app/features/hub/components/FeatureHeroVisuals.tsx:83-84`.

---

### 4. Bảng Verified Versions

| Package / Platform | Version trong `package.json` | Ghi chú xác minh 2026                                                                                                                                                          |
| ------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `next`             | `^16.5.1`                    | App Router Route Handlers hỗ trợ `ReadableStream` SSE + `req.signal` abort propagation (`[URL]` https://nextjs.org/docs/app/building-your-application/routing/route-handlers). |
| `react`            | `^19.2.3`                    | Effect cleanup + `AbortController` cho parallel client `fetch` SSE (`[SRC]` `package.json:73`).                                                                                |
| `zod`              | `^4.6.7`                     | `.safeParse()` + `z.discriminatedUnion()` kiểm tra body nghiêm ngặt không `.passthrough()` (`[URL]` https://zod.dev/).                                                         |
| `@upstash/redis`   | `^1.41.1`                    | Sliding-window Lua rate limit an toàn CVE `GHSA-47w4-pcfr-c689` & `GHSA-4mjg-j935-75w4` (`[SRC]` `package.json:59`, `docs/security.md:77`).                                    |
| `@google/genai`    | `^3.11.1`                    | Phát `usageMetadata` + `thoughtSignatures` cho Gemini 3.5 / 4 (`[SRC]` `package.json:43`).                                                                                     |
| `tailwindcss`      | `^4.1.18`                    | Vikini 3.0 tokens `bg-(--surface)`, `border-(--line)`, `bg-(--accent)` (`[SRC]` `package.json:113`).                                                                           |
| `framer-motion`    | `^12.23.26`                  | Dùng `DURATION`, `EASE` từ `src/lib/utils/motion.ts` (`[SRC]` `package.json:64`).                                                                                              |
| `vitest`           | `^4.1.12`                    | Co-located `*.test.ts(x)` unit tests (`[SRC]` `package.json:116`).                                                                                                             |
| `@playwright/test` | `^1.62.1`                    | Visual QA runner Desktop `1440×900` & Mobile `375×812` (`[SRC]` `package.json:89`).                                                                                            |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

| Tag        | File Path                                                                 | Ước lượng dòng   | Vai trò                                                                                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[NEW]`    | `src/app/api/chat-stream/compareOverrides.ts`                             | `~70L`           | Validate `modelOverride` bằng `isSelectableChatModelId()`, chuẩn hóa `model`/`modelLimitTokens`, bỏ qua Auto Router.                                                                                                                                                        |
| `[NEW]`    | `src/app/api/chat-stream/compareOverrides.test.ts`                        | `~95L`           | Co-located test cho `compareOverrides.ts`.                                                                                                                                                                                                                                  |
| `[MODIFY]` | `src/app/api/chat-stream/validators.ts`                                   | `28L → ~38L`     | Thêm optional `modelOverride`, `ephemeral`, `skipTitleGeneration` vào `chatStreamRequestSchema`.                                                                                                                                                                            |
| `[MODIFY]` | `src/app/api/chat-stream/validators.test.ts`                              | `51L → ~85L`     | Test validation cho 3 trường mới + chặn chuỗi rỗng/quá dài.                                                                                                                                                                                                                 |
| `[MODIFY]` | `src/app/api/chat-stream/conversationLoader.ts`                           | `114L → ~142L`   | Nhận optional `modelOverride` và `requireExisting` (khi `requireExisting: true` chỉ trả `404` khi null/sai owner; rethrow lỗi DB non-`AppError` thành `500`).                                                                                                               |
| `[MODIFY]` | `src/app/api/chat-stream/conversationLoader.test.ts`                      | `~+55L`          | Test `modelOverride` không ghi đè cột `conversations.model`, `requireExisting: true` ném `404` khi null và rethrow lỗi DB.                                                                                                                                                  |
| `[MODIFY]` | `src/app/api/chat-stream/chatStreamCore.ts`                               | `930L → ~966L`   | Tích hợp `resolveCompareStreamOverrides()`, tự khóa DB side-effects khi `ephemeral: true` (yêu cầu `conversationId`, skip truncation, force `skipSaveUserMessage = true`, `finalShouldGenerateTitle = false`, no-op `upsertAssistantMessage` & `setConversationAutoTitle`). |
| `[MODIFY]` | `src/app/api/chat-stream/chatStreamCore.test.ts`                          | `1223L → ~1330L` | Test `ephemeral: true` tự chặn create/truncate/insertUser/title/upsert, `modelOverride` allowed/forbidden/virtual/strata-busy.                                                                                                                                              |
| `[MODIFY]` | `src/app/api/chat-stream/streaming/gemini-stream.ts`                      | `1030L → ~1038L` | Phát `event: meta` `{ type: "thoughtSignatures", thoughtSignatures }` khi `signatures.length > 0` (sau nhánh abort L952).                                                                                                                                                   |
| `[NEW]`    | `src/app/api/messages/validators.ts`                                      | `~138L`          | Tách strict Zod v4 discriminated union `user \| assistant`, `thoughtSignatures`/token caps, `compareMetaSchema` (`isSelectableChatModelId`), và streaming `readBoundedJsonBody()` dùng `req.body.getReader()` (`reader.cancel()` ngay khi > 1MB → `413`).                   |
| `[MODIFY]` | `src/app/api/messages/route.ts`                                           | `151L → ~182L`   | Thêm `content-length` + `readBoundedJsonBody()`, `requireApprovedUser()`, `consumeRateLimit()`, lookup `existingMessageId` + guard `role` trước `resolveOwnedFileIdsForMessage()`, overwrite `meta.clientMessageId`, gọi `touchConversationAfterCompareCommit()`.           |
| `[MODIFY]` | `src/app/api/messages/route.test.ts`                                      | `409L → ~580L`   | Cập nhật mock Loại C (`requireApprovedUser`, `consumeRateLimit`, `fileService.server`, `conversations`) + test `role: "user"`, `meta.fileIds`, `meta.compare`, `thoughtSignatures`, 409 role mismatch trước khi chạm `files`, chunked payload > 1MB (`413`).                |
| `[MODIFY]` | `src/lib/features/chat/messages.ts`                                       | `627L → ~642L`   | Trong `applyExistingUpsertUpdate()` (gọi cả ở nhánh `23505`), kiểm tra `existingRow.role !== role` → throw `new AppError(..., 409, "CONFLICT")`.                                                                                                                            |
| `[MODIFY]` | `src/lib/features/chat/messages.test.ts`                                  | `813L → ~855L`   | Co-located test chặn ghi đè khi trùng `clientMessageId` khác `role` (cả đường thường và nhánh `23505`).                                                                                                                                                                     |
| `[MODIFY]` | `src/lib/features/files/fileService.server.ts`                            | `673L → ~708L`   | Thêm `resolveOwnedFileIdsForMessage(userId, conversationId, fileIds, existingMessageId?)` xác minh sở hữu file trước khi ghi `meta.fileIds` (giữ nguyên `linkFilesToMessage()` backward-compatible).                                                                        |
| `[MODIFY]` | `src/lib/features/files/fileService.server.test.ts`                       | `455L → ~505L`   | Co-located test lọc bỏ `fileId` của user/conversation khác hoặc đã gắn message khác.                                                                                                                                                                                        |
| `[MODIFY]` | `src/lib/core/autoTitleEngine.ts`                                         | `169L → ~170L`   | Export hàm pure 0-LLM `titleFromUserMessage()` tại dòng 62 (không đụng `generateOptimisticTitle()`).                                                                                                                                                                        |
| `[MODIFY]` | `src/lib/core/autoTitleEngine.test.ts`                                    | `145L → ~168L`   | Co-located test cho `titleFromUserMessage()` (trim, 6 từ, fallback default title).                                                                                                                                                                                          |
| `[MODIFY]` | `src/lib/features/chat/conversations.ts`                                  | `1112L → ~1152L` | Thêm `touchConversationAfterCompareCommit()` cập nhật `updated_at`, `last_message_preview` (`.slice(0, 80)`), set title bằng `titleFromUserMessage()` chỉ khi title DB còn là mặc định (không ghi đè rename đồng thời), và gọi `invalidateConversationsCache(userId)`.      |
| `[MODIFY]` | `src/lib/features/chat/conversations.test.ts`                             | `803L → ~862L`   | Co-located test cho `touchConversationAfterCompareCommit()` (preview 80 chars, cache invalidation, giữ nguyên custom title / rename đồng thời).                                                                                                                             |
| `[NEW]`    | `src/lib/features/chat/compareChat.ts`                                    | `~170L`          | Pure types (`CompareCandidateState`, `CompareTurnState`, `CompareMeta`), `pickDefaultCompareModelB()`, `validateComparePair()`, `buildWinnerMessagePayload()`, `buildUserPromptPayload()`.                                                                                  |
| `[NEW]`    | `src/lib/features/chat/compareChat.test.ts`                               | `~140L`          | Co-located unit test cho toàn bộ pure helpers trong `compareChat.ts`.                                                                                                                                                                                                       |
| `[MODIFY]` | `src/lib/features/chat/streamProtocolTypes.ts`                            | `140L → ~158L`   | Thêm optional `modelOverride`, `ephemeral`, `skipTitleGeneration` và `thoughtSignatures` trong `ParsedSSEEvent`.                                                                                                                                                            |
| `[MODIFY]` | `src/lib/features/chat/streamProtocol.ts`                                 | `325L → ~342L`   | Chuyển tiếp 3 optional compare fields trong `buildChatStreamPayload()`.                                                                                                                                                                                                     |
| `[NEW]`    | `src/app/features/chat/components/hooks/useCompareCandidateStream.ts`     | `~165L`          | Hàm chạy 1 luồng SSE compare độc lập (parse `token`, `thinking`, `meta`, `error`, đo `latencyMs`, abort-safe).                                                                                                                                                              |
| `[NEW]`    | `src/app/features/chat/components/hooks/useCompareChatController.ts`      | `~295L`          | Quản lý state `compareMode`, `modelB` (`localStorage`), `compareTurn`, `sendCompare`, `stopCandidate`, `stopAll`, `chooseWinner`, `dismissCompare`, cleanup unmount/switch conversation.                                                                                    |
| `[NEW]`    | `src/app/features/chat/components/hooks/useCompareChatController.test.ts` | `~210L`          | Test luồng song song, lỗi cô lập (B lỗi A thắng), abort B khi chọn A, switch conversation cleanup, pre-check quota.                                                                                                                                                         |
| `[NEW]`    | `src/app/features/chat/components/CompareCandidateCard.tsx`               | `~225L`          | Card hiển thị 1 ứng viên (reusing `AssistantBubbleHeader`, `ThinkingBlock`, `BubbleMarkdown`, `TypingDots`, `TokenBadge`, nút Stop, latency badge, CTA `Chọn câu trả lời này`).                                                                                             |
| `[NEW]`    | `src/app/features/chat/components/CompareTurnPanel.tsx`                   | `~215L`          | Layout Desktop `grid-cols-2` + Mobile `375px` tabbed toggle (`role="tablist"`), header `Dừng tất cả` / `Hủy`.                                                                                                                                                               |
| `[NEW]`    | `src/app/features/chat/components/CompareTurnPanel.test.tsx`              | `~130L`          | Test render 2 cột, mobile tabs, CTA disabled/enabled, error card, stop button, zero missing translation keys.                                                                                                                                                               |
| `[MODIFY]` | `src/app/features/chat/components/ChatMessagesArea.tsx`                   | `347L → ~385L`   | Nhận optional `compareTurn` slot; mở rộng khung sang `max-w-6xl` khi có `compareTurn` đang hiển thị.                                                                                                                                                                        |
| `[MODIFY]` | `src/app/features/chat/components/ChatConversationView.tsx`               | `79L → ~108L`    | Chuyển tiếp props `compare` vào `ChatMessagesArea`.                                                                                                                                                                                                                         |
| `[MODIFY]` | `src/app/features/chat/components/ComposerToolsPopover.tsx`               | `273L → ~308L`   | Thêm switch `So sánh 2 Model` + vô hiệu hóa Auto Router hint khi bật Compare Mode.                                                                                                                                                                                          |
| `[MODIFY]` | `src/app/features/chat/components/ComposerOptionsSheet.tsx`               | `311L → ~348L`   | Thêm `SwitchRow` `So sánh 2 Model` cho Mobile sheet (dùng chung `ComposerOptionsState`).                                                                                                                                                                                    |
| `[MODIFY]` | `src/app/features/chat/components/ComposerActiveStrip.tsx`                | `308L → ~368L`   | Hiển thị pill Compare `Model A vs Model B` kèm chọn nhanh `Model B` (tái dùng `ModelSelector` inline) và nút `×`.                                                                                                                                                           |
| `[MODIFY]` | `src/app/features/chat/components/ComposerLeadingControls.tsx`            | `166L → ~172L`   | Cập nhật `countActiveDesktopTools` & `countActiveComposerOptions` để tính Compare Mode.                                                                                                                                                                                     |
| `[MODIFY]` | `src/app/features/chat/components/ChatControls.tsx`                       | `248L → ~268L`   | Truyền optional props `compareMode`, `compareModelB`, `onSelectCompareModelB`, `toggleCompareMode`, `isComparing`.                                                                                                                                                          |
| `[MODIFY]` | `src/app/features/chat/components/chatControlsProps.ts`                   | `87L → ~105L`    | Chuyển tiếp compare props từ `ChatApp` vào `ChatControls` và đổi `handleSend` khi `compareMode` đang bật.                                                                                                                                                                   |
| `[MODIFY]` | `src/app/features/chat/components/ChatApp.tsx`                            | `467L → ~484L`   | Khởi tạo `useCompareChatController()` và kết nối vào `buildChatControlsProps()` + `ChatConversationView`.                                                                                                                                                                   |
| `[MODIFY]` | `src/app/features/hub/components/FeatureHeroVisuals.tsx`                  | `432L → ~448L`   | Cập nhật `MultiModelVisual` hiển thị khung so sánh 2 cột + nút `Chọn câu trả lời` (không nhắc Strata Local).                                                                                                                                                                |
| `[MODIFY]` | `src/app/features/hub/components/FeaturesHubPage.test.tsx`                | `162L → ~170L`   | Xác nhận Slide 2 hiển thị nội dung so sánh song song mới và vẫn không có chuỗi `/strata/i`.                                                                                                                                                                                 |
| `[MODIFY]` | `src/lib/utils/translations/vi.ts`                                        | `~+35L`          | Thêm key `compareChat*` và cập nhật `slideChatModels*` tiếng Việt (theo bảng thuật ngữ chuẩn).                                                                                                                                                                              |
| `[MODIFY]` | `src/lib/utils/translations/en.ts`                                        | `~+35L`          | Thêm key `compareChat*` và cập nhật `slideChatModels*` tiếng Anh (1:1 parity với `vi.ts`).                                                                                                                                                                                  |
| `[MODIFY]` | `docs/contracts.md`                                                       | `~+35L`          | Ghi nhận `MessageMeta.compare`, `ChatStreamRequest` optional compare fields, SSE `thoughtSignatures`.                                                                                                                                                                       |

> **Ghi chú**: `src/app/api/chat-stream/route.ts` **không sửa** (giữ nguyên `125L` và `maxDuration = 800` tại dòng 6). `src/app/features/chat/components/hooks/useChatStreamController.ts` **không sửa** (giữ nguyên `337L`). `src/app/features/chat/components/ModelSelector.tsx` **không sửa** (giữ nguyên `200L`; xung đột trùng `Model A === Model B` được xử lý tự động bằng auto-swap trong `useCompareChatController.ts`).

---

### 6. Caller-First Design Sketch

#### 6.1. Server Compare Flow & Contracts

```ts
// src/app/api/chat-stream/validators.ts
export const chatStreamRequestSchema = z.object({
  // ...existing fields unchanged
  modelOverride: z.string().min(1).max(120).optional(),
  ephemeral: z.boolean().optional(),
  skipTitleGeneration: z.boolean().optional(),
});

// src/app/api/chat-stream/compareOverrides.ts
export function validateCompareModelOverride(raw: string | undefined):
  | {
      ok: true;
      overrideModel?: string;
    }
  | {
      ok: false;
      message: string;
      code: "VALIDATION_ERROR";
      status: 400;
    };
```

Luồng xử lý trong `chatStreamCore.ts`:

1. Kiểm tra `validateCompareModelOverride(body.modelOverride)`: nếu sai (`image-studio`, `novelcrafter`, alias không hợp lệ) → trả `400 VALIDATION_ERROR` trước khi tạo/tải conversation.
2. **Tự khóa `ephemeral: true` ở server (zero trust vào client flags)**: nếu `body.ephemeral === true`:
   - Bắt buộc `conversationIdRaw` là UUID hợp lệ (`400 VALIDATION_ERROR` nếu `null`/`undefined`).
   - Truyền `requireExisting: true` vào `loadOrCreateConversation(userId, conversationIdRaw, effectiveDefaultModel, overrideModel, true)` → ném `404 NotFoundError("Conversation")` chỉ khi `getConversation()` trả `null` hoặc sai `userId`; nếu `getConversation()` ném lỗi DB non-`AppError`, **rethrow** (`500`) thay vì nuốt thành `404` như catch block mặc định tại `src/app/api/chat-stream/conversationLoader.ts:22-38`.
   - Bỏ qua hoàn toàn `handleMessageTruncation()` (dù client gửi `truncateMessageId`, `truncateClientMessageId`, hay `regenerate: true`).
   - Ép `effectiveSkipSaveUserMessage = true` và `finalShouldGenerateTitle = false` (dù client không gửi `skipSaveUserMessage` hoặc `skipTitleGeneration`).
   - Ép `upsertAssistantMessage = async () => null` và `setConversationAutoTitle = async () => {}` (no-op cả hai để chặn ghi assistant/partial/title).
3. Với non-ephemeral + `overrideModel`, truyền `overrideModel` vào `loadOrCreateConversation(...)` để đặt `model = normalizeModelForApi(overrideModel)` và `modelLimitTokens = getModelTokenLimit(overrideModel)` mà **không mutate** `conversations.model` trong DB.
4. Gọi `assertModelAllowedForUser(userId, model, userLimits)` và `getStrataAdmission()` trên đúng `model` sau override.
5. Nếu `body.ephemeral === true` hoặc `Boolean(overrideModel)` → ép `autoRouteEnabled = false` khi gọi `resolveChatTurnDecisions()` để đảm bảo so sánh đúng 2 Model người dùng chọn.

#### 6.2. Persistence Trade-off, `messages.ts` Role Guard & `POST /api/messages` Security Contract

- **Lựa chọn kiến trúc**: **Ephemeral Compare Streaming + Explicit Winner Commit** (so sánh với bảng `compare_candidates` mới hoặc lưu 2 assistant rows rồi xóa loser):
  - **Ưu điểm**: 0 DB migration, 0 RLS policy mới, 0 dòng mồ côi `assistant` khi refresh/đóng tab, không làm ô nhiễm `getRecentMessages()`, không tốn gấp đôi mã hóa AES-256-GCM cho câu trả lời bị loại.
  - **Đánh đổi**: Refresh trang trước khi bấm chọn thắng sẽ mất 2 ứng viên nháp (prompt `user` đã gửi vẫn lưu sạch trong lịch sử để người dùng gửi lại nếu cần).

```ts
// src/lib/features/chat/messages.ts (applyExistingUpsertUpdate — invoked in both normal and PG 23505 paths)
if (existingRow.role !== role) {
  throw new AppError(
    "clientMessageId is already associated with a different message role",
    409,
    "CONFLICT"
  );
}

// src/app/api/messages/validators.ts (strict allowlist, no .passthrough())
export const MAX_MESSAGES_PAYLOAD_BYTES = 1 * 1024 * 1024; // 1MB, mirrors src/app/api/chat-stream/route.ts:24-35

export const compareMetaSchema = z.object({
  mode: z.literal("dual"),
  partnerModel: z
    .string()
    .min(1)
    .max(120)
    .refine(isSelectableChatModelId, { message: "Invalid partner model" }),
  side: z.enum(["a", "b"]),
  latencyMs: z.number().finite().min(0).max(3_600_000).optional(),
});

const tokenCountSchema = z.number().int().finite().min(0).max(10_000_000);

export const assistantMetaSchema = z.object({
  // ...existing allowlisted fields (isPartial, aborted, status, model, emptyAnswerReason, reasoning, thinkingStats, sources, urlContext, ragSources, autoRoute)
  // NOTE: clientMessageId is NOT accepted from meta; server always sets meta.clientMessageId = top-level clientMessageId
  thoughtSignatures: z.array(z.string().min(1).max(8_192)).max(20).optional(),
  promptTokenCount: tokenCountSchema.optional(),
  candidatesTokenCount: tokenCountSchema.optional(),
  thoughtsTokenCount: tokenCountSchema.optional(),
  cachedContentTokenCount: tokenCountSchema.optional(),
  totalTokenCount: tokenCountSchema.optional(),
  compare: compareMetaSchema.optional(),
});

export const postMessageSchema = z.discriminatedUnion("role", [
  z.object({
    conversationId: z.string().uuid(),
    role: z.literal("user"),
    content: z
      .string()
      .min(1)
      .max(100_000)
      .refine((s) => s.trim().length > 0),
    clientMessageId: z.string().min(1).max(128),
    fileIds: z.array(z.string().uuid()).max(20).optional(),
  }),
  z
    .object({
      conversationId: z.string().uuid(),
      role: z.literal("assistant"),
      content: z.string().max(500_000),
      clientMessageId: z.string().min(1).max(128),
      meta: assistantMetaSchema.optional(),
    })
    .refine(/* content non-empty OR meta.reasoning non-empty */),
]);
```

Thứ tự bảo mật trong `src/app/api/messages/route.ts`:

1. Kiểm tra `content-length` (`> 1MB` → `413 PAYLOAD_TOO_LARGE`).
2. `const { userId } = await requireApprovedUser();` (DB-backed, chặn unapproved `403`, blocked `403`, DB outage `503`).
3. `const rl = await consumeRateLimit(\`messages:${userId}\`);` (Upstash Lua sliding window).
4. **Streaming bounded JSON reader (`readBoundedJsonBody(req, MAX_MESSAGES_PAYLOAD_BYTES)`) trong `src/app/api/messages/validators.ts`**: đọc `req.body.getReader()` theo từng chunk và cộng dồn `byteLength`; ngay khi vượt `1MB`, gọi `await reader.cancel()` và ném `new AppError("Payload too large", 413, "PAYLOAD_TOO_LARGE")` (chống request chunked không gửi `content-length`, không buffer toàn bộ body vào RAM). Sau đó decode UTF-8, `JSON.parse()`, và `postMessageSchema.safeParse(body)`.
5. `await assertConversationOwner(conversationId, userId);` (chống IDOR chéo tenant).
6. **Lookup `existingMessageId` + kiểm tra role + xác minh sở hữu `fileIds` cho `role: "user"`**:
   - Trước khi chạm `files`, truy vấn `messages` bằng `.eq("conversation_id", conversationId).eq("meta->>clientMessageId", clientMessageId).maybeSingle()` (parameterized, **không** nội suy chuỗi vào `.or()`).
   - Nếu tồn tại row với `existing.role !== "user"` → trả ngay `409 CONFLICT` (`new AppError(..., 409, "CONFLICT")`) trước khi gọi `resolveOwnedFileIdsForMessage()`.
   - Gọi `resolveOwnedFileIdsForMessage(userId, conversationId, fileIds, existing?.id)` truy vấn `files` bằng `.eq("user_id", userId).eq("conversation_id", conversationId).in("id", fileIds)` và lọc JS cho `row.message_id === null || (existing?.id !== undefined && row.message_id === existing.id)`.
   - Chỉ ghi `verifiedFileIds` vào `meta.fileIds` (giữ nguyên chip file tại `src/app/features/chat/components/ChatBubble.tsx:326-335` và ngữ cảnh file tại `src/app/api/chat-stream/attachmentProcessor.ts:356-364`), rồi gọi `linkFilesToMessage(userId, conversationId, verifiedFileIds, savedMsg.id)`.
7. **Always overwrite `meta.clientMessageId`**: Truyền `{ ...cleanMeta, clientMessageId }` vào `upsertMessage(...)` để ngăn lệch ID giữa top-level và `meta`.
8. **Turn 1 title, `updated_at`, `last_message_preview` & cache invalidation**: Khi lưu `role === "assistant"` có `meta?.compare?.mode === "dual"`, gọi best-effort `touchConversationAfterCompareCommit(userId, conversationId, content)`:
   - Cập nhật `updated_at = new Date().toISOString()` và `last_message_preview = content.slice(0, 80)` (khớp quy ước tại `src/lib/features/chat/conversations.ts:1009`).
   - Sinh tiêu đề Turn 1 bằng hàm pure **0-LLM** `titleFromUserMessage()` đã export từ `src/lib/core/autoTitleEngine.ts:62` (đọc tin nhắn `user` gần nhất; **không** gọi `generateOptimisticTitle()` vì hàm đó gọi Gemini API tại `src/lib/core/autoTitleEngine.ts:118-133`).
   - Chỉ cập nhật `title` bằng DB conditional update (`.in("title", [CONVERSATION_DEFAULTS.TITLE, CONVERSATION_DEFAULTS.TITLE.toLowerCase(), "Cuộc trò chuyện mới", ""])`) để **không** bao giờ ghi đè title user vừa rename đồng thời.
   - Bắt buộc gọi `await invalidateConversationsCache(userId)` (khớp `src/lib/features/chat/conversations.ts:485,1082`) để sidebar cập nhật ngay sau `refreshConversations()`.

#### 6.3. Quota, `GET /api/features/limits` Contract & Rate Limiting Policy

- Mỗi lượt Dual Compare gọi 2 `POST /api/chat-stream` độc lập:
  - **Tiêu thụ**: 2 slot `daily_message_counts` + 2 token Upstash rate-limit (`chat-stream:${userId}`).
  - **Lỗi pre-stream (`403`, `429`, `503`, `500`)**: `src/app/api/chat-stream/route.ts:103` kiểm tra `if (response.ok)` trước khi gọi `incrementDailyMessageCount(userId)` → **không trừ quota** cho ứng viên bị từ chối trước khi stream.
  - **Abort/lỗi giữa stream**: Vẫn giữ 1 slot đã trừ khi stream mở thành công (upstream LLM đã tốn token, chống abuse loop abort-free).
  - **Client pre-check (đúng schema `src/lib/features/hub/limitsPresenter.ts:58,78-91`)**:
    - Đọc `GET /api/features/limits` → `{ success: true, data: { currentUser: { rank, dailyMessagesUsed }, ranks: [{ rank, dailyMessageLimit }] } }`.
    - Tìm `rankEntry = data.ranks.find((r) => r.rank === data.currentUser.rank)`.
    - Nếu `rankEntry?.dailyMessageLimit === -1` (unlimited) → bỏ qua pre-check, tiếp tục.
    - Nếu `dailyMessageLimit >= 0` và `Math.max(0, dailyMessageLimit - dailyMessagesUsed) < 2` → hiện `toast.error(t("compareChatInsufficientQuota"))` và **dừng ngay** (không tạo conversation, không gửi `/api/messages` hay `/api/chat-stream`).
    - **Lỗi mạng / 429 / 500 khi gọi `GET /api/features/limits`**: **fail-open** (ghi `logger.warn()`, tiếp tục gửi vì server `POST /api/chat-stream` vẫn là cổng kiểm tra quota bắt buộc).

#### 6.4. Exact SSE Contract Parsed by `useCompareCandidateStream.ts`

- `event: token` → `{ t: string }` (append `content`).
- `event: thinking` → `{ thinking: string }` (append `reasoning`).
- `event: meta` →
  - `data.type === "model"` → cập nhật `resolvedModel` (`data.model` hoặc `data.apiModel`).
  - `data.type === "sources"` → `data.sources: unknown[]`.
  - `data.type === "ragSources"` → `data.sources: unknown[]`.
  - `data.type === "urlContext"` → `data.urls: unknown[]`.
  - `data.type === "usageMetadata"` → `{ promptTokenCount, candidatesTokenCount, thoughtsTokenCount, cachedContentTokenCount, totalTokenCount }` (tất cả 5 provider).
  - `data.type === "emptyAnswerNotice"` → `data.reason: "length" | "no_content"` (khớp `src/app/api/chat-stream/streaming/openuncensored-stream.ts:349-352`, `src/app/api/chat-stream/streaming/strata-stream.ts:436-439`, và `src/app/features/chat/components/hooks/useChatStreamReader.ts:114-116`).
  - `data.type === "thoughtSignatures"` → `data.thoughtSignatures: string[]` (mới trong `gemini-stream.ts`, phát cạnh `usageMetadata` tại dòng 999–1010 chỉ khi `streamResult.thoughtSignatures.length > 0`).
  - `data.type === "localQueue"` / `"localPromptProgress"` → trạng thái hàng đợi/tiến độ Strata Local.
- `event: error` → `{ message, code?, status? }`.
- `event: done` → `{ ok: boolean }`.
- **Hành vi abort của `src/app/api/chat-stream/streaming/gemini-stream.ts:952-961`**: Nhánh abort sớm return trước `processPostStream` (`:977`) và trước `usageMetadata` (`:999`), nên `thoughtSignatures` và `usageMetadata` **không** được phát nếu người dùng dừng sớm ứng viên Gemini. Khi người dùng vẫn chọn bản partial đó làm thắng, message được lưu `isPartial: true, aborted: true, status: "aborted"` không có `thoughtSignatures`.

#### 6.5. New Chat Flow & Client State Schema (`src/lib/features/chat/compareChat.ts`)

- **Khi gửi Compare từ Landing / New Chat (`selectedConversationId === null`)**:
  - `useCompareChatController.sendCompare()` tái sử dụng `ensureStreamConversation()` (`src/app/features/chat/components/hooks/chatStreamConversationHelper.ts:21-67`) **trước** khi gọi `POST /api/messages` (`role: "user"`).
  - Truyền `createConversation`, `onBeforeActivate` (gọi `markConversationCreated`), `activeConvIdRef`, `prevConversationIdRef`, `isUnmountedRef`, và `setSelectedConversationId` (`setSelectedConversationIdAndUrl`).
  - Nếu `createConversation` thất bại / bị abort / trả `null` → dừng sạch, **không** gọi `POST /api/messages` hay `/api/chat-stream`, giữ nguyên draft `input`.
- **Sau khi lưu `user` prompt thành công (`200 OK`)**: chèn user message vào `messages` (khiến `showLanding` chuyển `false` ngay lập tức), rồi mở `Promise.allSettled([streamA, streamB])`.

```ts
export type CompareCandidateSide = "a" | "b";
export type CompareCandidateStatus = "streaming" | "complete" | "aborted" | "error";

export interface CompareCandidateState {
  side: CompareCandidateSide;
  requestedModel: string;
  resolvedModel: string;
  clientMessageId: string;
  status: CompareCandidateStatus;
  content: string;
  reasoning: string;
  sources: unknown[];
  ragSources: unknown[];
  urlContext: unknown[];
  thoughtSignatures: string[];
  usage?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
    totalTokenCount?: number;
  };
  emptyAnswerReason?: "length" | "no_content";
  error?: { message: string; code?: string; status?: number };
  startedAt: number;
  latencyMs?: number;
}

export interface CompareTurnState {
  epoch: number;
  conversationId: string;
  prompt: string;
  userClientMessageId: string;
  candidates: { a: CompareCandidateState; b: CompareCandidateState };
  committingSide: CompareCandidateSide | null;
}
```

#### 6.6. Security & Lifecycle Invariants

- **Cấm trùng model, auto-swap & khóa model khi đang stream Compare**:
  - Theo dõi `prevModelARef` trong `useCompareChatController.ts`. Nếu user đổi **Model A** thành đúng `compareModelB` khi Compare Mode đang bật (và `isComparing === false`) → **auto-swap** `compareModelB = prevModelARef.current` (nếu hợp lệ & khác Model A mới; ngược lại gọi `pickDefaultCompareModelB()`).
  - Trong `ChatControls.tsx`, truyền `isBusy = isStreaming || regenerating || isComparing` vào `ModelSelector` / `localSamplingDisabled` (không sửa `ModelSelector.tsx`).
  - Trong `sendCompare()`, snapshot `const snapshotModelA = currentModel; const snapshotModelB = compareModelB;` ngay tại lúc gửi để mọi state update trên `compareTurn.candidates` không thể lệch nếu model thay đổi ngoài ý muốn.
  - Nếu user chọn Model B trùng Model A → hiển thị cảnh báo ngắn và bỏ qua.
- **Epoch & Conversation Guard**: Mọi cập nhật chunk từ Stream A/B kiểm tra `compareEpochRef.current === myEpoch && activeConvIdRef.current === convId && !isUnmountedRef.current`.
- **Winner Selection**: Chọn A sẽ gọi `abortBRef.current?.abort()` trước khi `POST /api/messages` lưu A; nếu lỗi lưu DB thì giữ nguyên `compareTurn` để người dùng bấm `Thử lại`.
- **Không xóa nháp input**: Khi lưu winner xong, chèn `savedMessage` vào `messages` qua `setMessages((prev) => [...prev, normalizedWinner])` và gọi `refreshConversations?.()` — tuyệt đối không gọi `handleSelectConversation()` (vì hàm đó gọi `setInput("")`).
- **Strata Local Guard**: Nếu 1 bên là `strata-local` và bên kia là cloud model, 2 stream chạy độc lập; nếu hàng đợi Strata bận, bên Strata trả `429 LOCAL_LLM_BUSY`, bên cloud vẫn hoàn tất và chọn thắng được.
- **Bilingual Glossary Parity (`.agents/rules/02-bilingual-writing.md`)**: Toàn bộ khóa mới `compareChat*` và bản cập nhật `slideChatModels*` dùng thuật ngữ cố định (`Model` verbatim, `Suy luận`, `Hủy`, `Tin nhắn`, `Cuộc trò chuyện`, `Thử lại`), không dùng từ thừa cấm.

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [ ] **Bước 1 (Server Compare Overrides & Validators)**: Tạo `src/app/api/chat-stream/compareOverrides.ts` và co-located test `src/app/api/chat-stream/compareOverrides.test.ts`; mở rộng `src/app/api/chat-stream/validators.ts` (+ `validators.test.ts`) với `modelOverride`, `ephemeral`, `skipTitleGeneration`.
- [ ] **Bước 2 (Server Core Integration & Thought Signatures)**: Sửa `src/app/api/chat-stream/conversationLoader.ts` (+ `.test.ts`, thêm `requireExisting`), `src/app/api/chat-stream/chatStreamCore.ts` (+ `.test.ts`, tự khóa `ephemeral: true` ở server), và `src/app/api/chat-stream/streaming/gemini-stream.ts` (emit `thoughtSignatures` meta event sau L952). Xác nhận `src/app/api/chat-stream/route.ts` không bị chỉnh sửa (`maxDuration = 800` giữ ở dòng 6).
- [ ] **Bước 3 (DB Role Guard, Pure Title Helper, Owned Files & Conversation Metadata)**: Export `titleFromUserMessage()` trong `src/lib/core/autoTitleEngine.ts` (+ `.test.ts`); sửa `src/lib/features/chat/messages.ts` (+ `.test.ts`, 409 khi trùng `clientMessageId` khác `role`), `src/lib/features/files/fileService.server.ts` (+ `.test.ts`, thêm `resolveOwnedFileIdsForMessage()` không dùng `.or()` nội suy), và `src/lib/features/chat/conversations.ts` (+ `.test.ts`, thêm `touchConversationAfterCompareCommit()` với preview `.slice(0, 80)`, conditional default-title update bằng `titleFromUserMessage()`, và `invalidateConversationsCache(userId)`).
- [ ] **Bước 4 (Messages Commit Endpoint Hardening)**: Tạo `src/app/api/messages/validators.ts` (streaming `readBoundedJsonBody()` hủy `reader.cancel()` ngay khi > 1MB → `413`, strict Zod union `user | assistant`, caps `thoughtSignatures`/token counts, `compareMetaSchema` dùng `isSelectableChatModelId`); sửa `src/app/api/messages/route.ts` (+ cập nhật `src/app/api/messages/route.test.ts` Loại C) thêm `content-length`, `requireApprovedUser()`, `consumeRateLimit()`, lookup `existingMessageId` + guard `role === "user"` trước `resolveOwnedFileIdsForMessage()`, overwrite `meta.clientMessageId`, và gọi `touchConversationAfterCompareCommit()`.
- [ ] **Bước 5 (Shared Domain Helpers & Protocol)**: Tạo `src/lib/features/chat/compareChat.ts` (+ `.test.ts`); cập nhật `src/lib/features/chat/streamProtocolTypes.ts` và `src/lib/features/chat/streamProtocol.ts`.
- [ ] **Bước 6 (Bilingual Copy & `/features` Slide 2)**: Thêm khóa `compareChat*` và cập nhật `slideChatModels*` trong `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts` (1:1 parity theo glossary, không nhắc Strata Local trên `/features`); cập nhật `docs/contracts.md` (`MessageMeta.compare`, `ChatStreamRequest`, SSE `thoughtSignatures` & `emptyAnswerNotice`, `meta.clientMessageId` override rule).
- [ ] **Bước 7 (Compare Streaming Hooks)**: Tạo `src/app/features/chat/components/hooks/useCompareCandidateStream.ts` và `src/app/features/chat/components/hooks/useCompareChatController.ts` (+ `.test.ts`, gồm Landing `ensureStreamConversation()`, pre-check `GET /api/features/limits` đúng schema fail-open, và auto-swap Model A/B).
- [ ] **Bước 8 (UI Components)**: Tạo `src/app/features/chat/components/CompareCandidateCard.tsx` và `src/app/features/chat/components/CompareTurnPanel.tsx` (+ `.test.tsx`) dùng Vikini 3.0 tokens, Desktop 2-col grid & Mobile `375px` tab toggle.
- [ ] **Bước 9 (Composer & ChatApp Wiring)**: Nối Compare Mode toggle/pill và `compareTurn` slot vào `ComposerToolsPopover.tsx`, `ComposerOptionsSheet.tsx`, `ComposerLeadingControls.tsx`, `ComposerActiveStrip.tsx`, `ChatControls.tsx`, `chatControlsProps.ts`, `ChatMessagesArea.tsx`, `ChatConversationView.tsx`, và `ChatApp.tsx`.
- [ ] **Bước 10 (`/features` Visual Polish & Verification)**: Cập nhật nhẹ `MultiModelVisual` trong `src/app/features/hub/components/FeatureHeroVisuals.tsx` và `FeaturesHubPage.test.tsx`; chạy full `npm run verify` và Playwright Visual QA (`Desktop 1440×900` & `Mobile 375×812` × Dark/Light).

---

### Test Contract

| Input / Scenario                                                                       | Expected Output / State                                                                                                                                                                                      | Boundary / Failure Mode                                                                                                       |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `validateCompareModelOverride("claude-sonnet-4-5")` (hoặc ID hợp lệ)                   | `{ ok: true, overrideModel: "claude-sonnet-4-5" }`                                                                                                                                                           | `image-studio`, `novelcrafter`, alias cũ → `{ ok: false, status: 400 }`                                                       |
| `handleChatStreamCore` với `ephemeral: true` + `modelOverride` hợp lệ                  | Stream chạy trên `overrideModel`, `upsertAssistantMessage` là no-op (`0` DB writes), `autoRoute` bị bỏ qua                                                                                                   | `modelOverride` không thuộc `allowed_models` → `403 FORBIDDEN`, `0` DB write                                                  |
| `handleChatStreamCore` với `modelOverride: "strata-local"` khi queue đầy               | `429 LOCAL_LLM_BUSY` pre-DB, không ảnh hưởng stream cloud song song                                                                                                                                          | `STRATA_ENABLED=false` → `503 LOCAL_LLM_DISABLED`                                                                             |
| `POST /api/messages` với `role: "user"` + `fileIds`                                    | `200`, `requireApprovedUser` + `consumeRateLimit` + `assertConversationOwner` + lookup `existingMessageId` (409 nếu khác `role`) + `resolveOwnedFileIdsForMessage` lưu `meta.fileIds` + `linkFilesToMessage` | User unapproved → `403`; chunked payload `> 1MB` → `413` (`reader.cancel()`); `fileId` tenant khác bị loại                    |
| `POST /api/messages` trùng `clientMessageId` khác `role`                               | `409 CONFLICT` cả ở pre-lookup trước `files` lẫn `upsertMessage` (`AppError`, bao gồm nhánh `23505`)                                                                                                         | Không ghi đè `content`/`meta` hoặc chạm `files`                                                                               |
| `handleChatStreamCore` với `ephemeral: true` thiếu `conversationId` hoặc lỗi DB        | Thiếu `conversationId` → `400`; không tồn tại/sai owner → `404`; lỗi DB non-`AppError` → rethrow `500`; tồn tại → skip truncation, force skip user/title/upsert                                              | Caller giả mạo không tạo conversation mồ côi hoặc che lỗi DB thành `404`                                                      |
| `POST /api/messages` với `role: "assistant"` + `meta.compare` + `thoughtSignatures`    | `200`, lưu `compare`, `thoughtSignatures` (max 20 × 8KB), token counts, overwrite `meta.clientMessageId`, gọi `touchConversationAfterCompareCommit()`                                                        | `partnerModel` không hợp lệ / `side: "c"` / `thoughtSignatures` > 20 / `javascript:` URL → `400`                              |
| `useCompareChatController.sendCompare` từ New Chat (`selectedConversationId === null`) | Pre-check `GET /api/features/limits` (`dailyMessageLimit - dailyMessagesUsed`), gọi `ensureStreamConversation()`, rồi mới lưu user prompt & bắn 2 stream                                                     | `dailyMessageLimit === -1` → bỏ qua pre-check; fetch lỗi → fail-open; `remaining === 1` → toast lỗi, `0` conversation tạo mới |
| User đổi Model A trùng Model B khi Compare Mode đang bật                               | Auto-swap `compareModelB = prevModelARef.current` (hoặc fallback từ `pickDefaultCompareModelB()`)                                                                                                            | Không gửi được cặp trùng model (`modelA === modelB`)                                                                          |
| `chooseWinner("a")` trong khi B đang stream                                            | Abort B ngay lập tức (không toast `AbortError`); commit A qua `POST /api/messages`; giữ nguyên draft `input`                                                                                                 | `POST /api/messages` lỗi 500 → giữ `compareTurn`, hiện `toast.error()`, retry được                                            |
| Đổi conversation / unmount giữa lúc cả A và B đang stream                              | Abort cả A và B; xóa `compareTurn`; không rò chunk muộn vào conversation mới                                                                                                                                 | Late SSE frame sau đổi conv bị chặn bởi `compareEpochRef`                                                                     |

---

### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Co-Located Unit Tests

- `src/app/api/chat-stream/compareOverrides.test.ts` `[NEW]`
- `src/app/api/chat-stream/validators.test.ts` `[MODIFY]`
- `src/app/api/chat-stream/conversationLoader.test.ts` `[MODIFY]`
- `src/app/api/chat-stream/chatStreamCore.test.ts` `[MODIFY]`
- `src/app/api/messages/route.test.ts` `[MODIFY]`
- `src/lib/core/autoTitleEngine.test.ts` `[MODIFY]`
- `src/lib/features/chat/messages.test.ts` `[MODIFY]`
- `src/lib/features/files/fileService.server.test.ts` `[MODIFY]`
- `src/lib/features/chat/conversations.test.ts` `[MODIFY]`
- `src/lib/features/chat/compareChat.test.ts` `[NEW]`
- `src/app/features/chat/components/hooks/useCompareChatController.test.ts` `[NEW]`
- `src/app/features/chat/components/CompareTurnPanel.test.tsx` `[NEW]`
- `src/app/features/hub/components/FeaturesHubPage.test.tsx` `[MODIFY]`

#### Wiring Probes (`TC-*`)

- **`TC-CMP-CHAT-01`**: `handleChatStreamCore` với `ephemeral: true` tự khóa server-side (chặn null `conversationId` `400`, non-existent `404`, skip truncation, force `skipSaveUserMessage = true`, `finalShouldGenerateTitle = false`, no-op `upsertAssistantMessage` & `setConversationAutoTitle`).
- **`TC-CMP-CHAT-02`**: `gemini-stream.ts` phát `event: meta` `{ type: "thoughtSignatures", thoughtSignatures }` khi chunk hoàn tất có chữ ký (và không phát trên nhánh abort sớm L952); winner lưu lại đúng `thoughtSignatures` cùng `emptyAnswerReason` từ `emptyAnswerNotice`.
- **`TC-CMP-CHAT-03`**: `POST /api/messages` xác minh sở hữu `meta.fileIds` cho `role: "user"`, lưu 1 winning `assistant` kèm `meta.compare` + overwrite `meta.clientMessageId`, và cập nhật `updated_at`/`last_message_preview`/Turn 1 title qua `touchConversationAfterCompareCommit()`.
- **`TC-CMP-CHAT-04`**: Desktop `1440×900` render `grid-cols-2` cạnh nhau; Mobile `375×812` render `role="tablist"` chuyển `Model A | Model B` với `scrollWidth <= innerWidth`.
- **`TC-CMP-CHAT-05`**: `FeaturesHubPage.test.tsx` pass với bản dịch Hero 1 Slide 2 mới mô tả Dual Compare + Spec Compare và không chứa `/strata/i`.

#### Negative Probes (`NP-*`)

- **`NP-CMP-CHAT-01`**: `modelOverride` là `image-studio`, `novelcrafter`, hoặc model ngoài `allowed_models` → bị từ chối `400`/`403`, không tạo message, không trừ quota.
- **`NP-CMP-CHAT-02`**: Chọn trùng `modelA === modelB` (kể cả `strata-local` × 2) → auto-swap khi đổi Model A, chặn ở `validateComparePair()`.
- **`NP-CMP-CHAT-03`**: `POST /api/messages` không có session / unapproved / vượt rate-limit / khác `user_id` conversation / chunked payload `> 1MB` (`reader.cancel()`) / trùng `clientMessageId` khác `role` → trả `401`/`403`/`429`/`413`/`409`.
- **`NP-CMP-CHAT-04`**: `POST /api/messages` gửi `meta.imageUrl`, `meta.attachment`, `meta.compare.side: "c"`, `partnerModel: "image-studio"`, `thoughtSignatures` > 20 phần tử, hoặc `javascript:` URL → bị chặn/strip đúng contract; `fileId` của tenant khác bị loại khỏi `meta.fileIds`.
- **`NP-CMP-CHAT-05`**: `src/app/api/chat-stream/route.ts:6` vẫn giữ nguyên `export const maxDuration = 800;` (`git diff src/app/api/chat-stream/route.ts` rỗng).

#### Verification Commands (PowerShell 5.1)

```powershell
npm run type-check; npm run lint; npm run test:run -- --reporter=dot; node scripts/verify-docs.mjs --strict-shorthand
```

#### Playwright Visual QA Plan

- Chạy qua `node scripts/visual-qa-runner.mjs --script <path>` (đảm bảo `stdio: "ignore"`, `server.unref()`, hard watchdog).
- Chụp ảnh PNG ngoài git và mở kiểm tra từng ảnh bằng `read_file`:
  - Desktop `1440×900` × Dark & Light: trạng thái đang stream 2 cột, lỗi cô lập 1 bên, hoàn tất sẵn sàng chọn thắng, và `/features` Hero 1 Slide 2.
  - Mobile `375×812` × Dark & Light: tab toggle `Model A | Model B`, kiểm tra `scrollWidth <= innerWidth`, không tràn nút CTA `Chọn câu trả lời này`, kiểm tra `axe-core` contrast & ARIA.

---

### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Adversarial Timeline                                                                                       | Mức độ | Kiểm soát kỹ thuật                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Quota TOCTOU burst (`remaining === 1`)**: User gọi thẳng 2 `POST /api/chat-stream` cùng mili-giây → vượt quota +1 | Medium | UI pre-check `GET /api/features/limits` (`dailyMessageLimit - dailyMessagesUsed < 2`, fail-open khi fetch lỗi, bỏ qua khi `-1`) chặn trước; mỗi stream đều chạy `checkDailyMessageLimit` + `consumeRateLimit` + `incrementDailyMessageCount` (= 2 slot/cặp). Theo dõi migration SQL RPC atomic `reserve_daily_message_count` ở đợt sau nếu cần khóa cứng 100%. |
| **Ghi đè sai vai trò hoặc rò `fileId` qua `POST /api/messages`**                                                    | High   | Guard `existingRow.role !== role` → `409 CONFLICT` trong `messages.ts` (cả nhánh `23505`); `resolveOwnedFileIdsForMessage()` lọc sở hữu trước khi ghi `meta.fileIds`; overwrite `meta.clientMessageId` bằng top-level ID.                                                                                                                                      |
| **Caller lạm dụng `ephemeral: true` để tạo conv mồ côi / truncate / đổi title**                                     | High   | Server tự khóa cứng khi `body.ephemeral === true`: yêu cầu `conversationId` tồn tại (`400`/`404`), bỏ qua `handleMessageTruncation()`, ép `skipSaveUserMessage = true`, `finalShouldGenerateTitle = false`, no-op cả `upsertAssistantMessage` lẫn `setConversationAutoTitle`.                                                                                  |
| **Payload DoS / bơm `thoughtSignatures` khổng lồ vào Gemini API**                                                   | High   | `content-length` + streaming `readBoundedJsonBody()` hủy `reader.cancel()` ngay khi vượt `1MB` (`413`, không buffer chunked body); Zod cap `thoughtSignatures` (`<= 20` phần tử × `<= 8,192` chars) và token counts (`int`, `min(0)`, `max(10_000_000)`).                                                                                                      |
| **Chat mới bị kẹt `"New Chat"`, ghi đè rename, hoặc cache sidebar cũ**                                              | Medium | `touchConversationAfterCompareCommit()` dùng pure 0-LLM `titleFromUserMessage()`, conditional DB update chỉ khi title còn mặc định, cắt `last_message_preview` `.slice(0, 80)`, và gọi `invalidateConversationsCache(userId)`.                                                                                                                                 |
| **Race condition thiếu user prompt trong context Model B**                                                          | High   | Lưu 1 `user` prompt qua `POST /api/messages` hoàn tất `200 OK` **trước** khi bắn `Promise.allSettled([streamA, streamB])`.                                                                                                                                                                                                                                     |
| **Deadlock hoặc queue full khi chọn `strata-local`**                                                                | High   | Cấm `strata-local === strata-local` ở picker & validator; chạy `getStrataAdmission()` trên `effectiveModel` sau override; nếu busy trả `429 LOCAL_LLM_BUSY` cô lập để cloud sibling vẫn chạy.                                                                                                                                                                  |
| **Chunk muộn rò sang conversation khác hoặc ghi đè sau khi chọn thắng**                                             | High   | Monotonic `compareEpochRef` + `activeConvIdRef` + `isUnmountedRef` kiểm tra trước mọi state update; abort đối thủ ngay khi bấm chọn thắng.                                                                                                                                                                                                                     |
| **Vượt trần số dòng file (`ChatApp.tsx` 467L, `useChatStreamController.ts` 337L)**                                  | Medium | Không sửa `useChatStreamController.ts`/`useChatStreamExecution.ts`; tách 2 hook mới và 2 component UI mới; giữ `ChatApp.tsx <= 485L`.                                                                                                                                                                                                                          |
| **Phát hiện thiếu `thoughtSignatures` làm giảm chất lượng lượt sau Gemini 3/4**                                     | Medium | Bổ sung `event: meta` `{ type: "thoughtSignatures" }` trong `gemini-stream.ts` và allowlist có giới hạn kích thước tại `POST /api/messages`.                                                                                                                                                                                                                   |

---

## Audit History

### Audit Run 1

- **Reviewer**: `@reviewer` — `[REVIEWER_MODEL: Gemini 4 Neon (High)]`
- **Date**: 2026-12-19
- **Verdict**: `NEEDS_REVISION` (`0` `[BLOCKER]`, `6` `[MAJOR]`, `2` `[MINOR]`)
- **CRITIC_REQUIRED**: `yes` (touches `src/app/api/chat-stream/**`)
- **Verification Output**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-dual-model-compare-chat-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check**: N/A (Audit Run 1).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                                               | Bằng chứng                                                                                                                                                                                                                                                                                                                                      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ---------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/features/chat/messages.ts:214-256,288-301`                                                                                                                                                     | `[SRC]` `applyExistingUpsertUpdate` khớp `(conversation_id, meta->>clientMessageId)` không kiểm tra `existingRow.role === role`.                                                                                                                                                                                                                | Khi `POST /api/messages` mở union `user \| assistant`, client gửi `role: "user"` trùng `clientMessageId` của `assistant` (hoặc ngược lại) có thể ghi đè `content`/`meta` của row sai vai trò. Cần kiểm tra `existingRow.role !== role` → throw `ValidationError`/`ConflictError` (409/400), đồng thời bổ sung `src/lib/features/chat/messages.test.ts` vào mục 5.                                                                                                                                                                                                                                                                                               |
| 2   | `DEFECT`         | `[MAJOR]` | `src/app/api/messages/route.ts:106-138`                                                                                                                                                                 | `[SRC]` `await req.json()` không có `content-length` check (khác `src/app/api/chat-stream/route.ts:41-47`); `[SRC]` `src/app/api/chat-stream/contextBuilder.ts:24-25` chuyển tiếp `meta.thoughtSignatures` vào Gemini API; `[SRC]` `src/app/api/chat-stream/attachmentProcessor.ts:360`, `src/app/features/chat/components/ChatBubble.tsx:328`. | (a) Thiếu giới hạn kích thước payload (`content-length`, vd 1MB) ở `POST /api/messages`. (b) Plan chưa định nghĩa schema/giới hạn Zod cho `thoughtSignatures` (max phần tử, max độ dài mỗi chuỗi) và 5 trường token count (`int`/`finite`, `min(0)`). (c) Nhánh `role: "user"` đặt `fileIds` ở top-level nhưng không đưa vào `meta.fileIds` khi gọi `upsertMessage` → mất chip file trên `ChatBubble` và mất lịch sử file ở lượt sau; đồng thời `linkFilesToMessage` (`src/lib/features/files/fileService.server.ts:129-152`) trả `void`, nên nếu ghi thẳng `fileIds` từ client vào `meta.fileIds` cần lọc lại chỉ các `fileId` thuộc sở hữu user/conversation. |
| 3   | `DEFECT`         | `[MAJOR]` | `src/app/api/chat-stream/chatStreamCore.ts:139,224-253,361-388,421`                                                                                                                                     | `[SRC]` `handleMessageTruncation` (L227), `insertUserMessage` (L239), `loadOrCreateConversation` (L139), `setConversationAutoTitle` (L421) vẫn chạy nếu client chỉ gửi `ephemeral: true`.                                                                                                                                                       | `ephemeral: true` chưa tự khóa side-effect DB ở server: caller gửi `ephemeral: true` mà bỏ `skipSaveUserMessage`/`skipTitleGeneration` hoặc kèm `truncateMessageId`/`regenerate`/`conversationId: null` vẫn tạo conversation mồ côi, xóa tin nhắn, chèn user prompt hoặc ghi tiêu đề. Cần bắt buộc ở server khi `body.ephemeral === true`: yêu cầu `conversationId` tồn tại (400 nếu null), bỏ qua `handleMessageTruncation`, ép `skipSaveUserMessage = true`, ép `finalShouldGenerateTitle = false`, no-op cả `upsertAssistantMessage` lẫn `setConversationAutoTitle`.                                                                                         |
| 4   | `DEFECT`         | `[MAJOR]` | `src/app/features/chat/components/hooks/chatStreamConversationHelper.ts:21-67`, `src/lib/features/hub/limitsPresenter.ts:78-91`                                                                         | `[SRC]` `ensureStreamConversation` tạo conversation mới khi `selectedConversationId === null`; `[SRC]` `limitsPresenter.ts:78-91` trả `{ currentUser: { rank, dailyMessagesUsed }, ranks: [{ rank, dailyMessageLimit }] }` (không có field `remaining`, `-1` = unlimited).                                                                      | (a) `POST /api/messages` yêu cầu `conversationId: z.string().uuid()`, nhưng plan chưa mô tả luồng tạo conversation khi người dùng gửi Compare từ màn hình New Chat (`selectedConversationId === null`, gọi `ensureStreamConversation` / `createConversation` + `markConversationCreated` + `setSelectedConversationIdAndUrl` + guard race/unmount). (b) Mục 6.3 giả định `GET /api/features/limits` có `remaining === 1` — thực tế phải tự tính `dailyMessageLimit - dailyMessagesUsed` và bỏ qua khi `dailyMessageLimit === -1` (unlimited); đồng thời nêu rõ fail-open/fail-closed nếu fetch `limits` lỗi mạng/429.                                           |
| 5   | `DEFECT`         | `[MAJOR]` | `src/lib/features/chat/conversations.ts:146,451,1027`, `src/app/features/chat/components/ModelSelector.tsx:18-33`                                                                                       | `[SRC]` `saveMessage`/`upsertMessage` không cập nhật `conversations.updated_at` hay `last_message_preview` và `supabase/` không có trigger cho `messages`; `[SRC]` `ModelSelector.tsx` không có prop riêng phân biệt lý do disable model.                                                                                                       | (a) Khi Turn 1 gửi trong Compare Mode, cả 2 stream đặt `skipTitleGeneration: true` và `POST /api/messages` không tạo title / không touch `conversations.updated_at` → chat mới bị kẹt vĩnh viễn ở `"New Chat"` và không nổi lên đầu sidebar. Cần chỉ rõ cơ chế sinh title sau khi lưu winner (hoặc ghi rõ Out of Scope + touch `updated_at`). (b) Chưa nêu cách chặn trùng `modelA === modelB` khi user đổi **Model A** sau khi đã bật Compare Mode (auto-swap hay chặn?). (c) Nếu cần UX hiển thị riêng lý do "đang dùng ở bên đối diện" trong `ModelSelector`, cần bổ sung `ModelSelector.tsx` vào mục 5.                                                     |
| 6   | `DEFECT`         | `[MAJOR]` | `src/app/api/chat-stream/streaming/gemini-stream.ts:952,991-1010`, `src/app/api/chat-stream/streaming/openuncensored-stream.ts:351`, `src/app/api/chat-stream/streaming/strata-stream.ts:438`           | `[SRC]` `openuncensored-stream.ts:351` và `strata-stream.ts:438` phát `event: meta` `{ reason: emptyAnswerReason }`; `[SRC]` `gemini-stream.ts:952` return sớm khi abort trước dòng 991.                                                                                                                                                        | Plan chưa ghi rõ tên SSE event/type khi parse `emptyAnswerReason` ở `useCompareCandidateStream.ts` và chưa cập nhật `docs/contracts.md` cho `thoughtSignatures` meta event + `emptyAnswerReason` + `meta.clientMessageId` contract. Cũng cần ghi nhận behavior khi `gemini-stream.ts` abort giữa chừng (`thoughtSignatures` không phát ở nhánh L952, chấp nhận được cho ephemeral compare nhưng cần nêu rõ).                                                                                                                                                                                                                                                    |
| 7   | `DEFECT`         | `[MINOR]` | `src/app/api/messages/route.ts:132-136`                                                                                                                                                                 | `[SRC]` `route.ts` hiện ghi `{ ...(meta                                                                                                                                                                                                                                                                                                         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | {}), clientMessageId }`. | Ghi rõ luôn overwrite `meta.clientMessageId` bằng top-level `clientMessageId` (hoặc loại `clientMessageId` khỏi `assistantMetaSchema`) và chốt quy tắc validation `meta.compare.partnerModel` (ghi rõ là metadata hiển thị client-reported hay kiểm tra `isSelectableChatModelId`). Đảm bảo copy `vi.ts`/`en.ts` Slide 2 tuân thủ glossary `02-bilingual-writing.md`. |
| 8   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/route.ts:6,69-109`, `supabase/migrations/20261217000000_messages_client_message_id_unique_index.sql:25-28`, `src/app/features/hub/components/FeaturesHubPage.test.tsx:114-115` | `[SRC]` `maxDuration = 800` tại L6; `incrementDailyMessageCount` chạy sau `if (response.ok)` tại L103; unique index `idx_messages_conv_client_msg_id_unique` tồn tại; test `/strata/i` khóa cứng tại L114-115; 5 UI components tái sử dụng đều tồn tại.                                                                                         | Ranh giới `chat-stream/route.ts`, index chống trùng `clientMessageId`, invariant cấm Strata Local trên `/features`, và các component UI tái sử dụng đều khớp live source.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 9   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/chatStreamCore.ts:1-930`, `src/app/api/chat-stream/streaming/gemini-stream.ts:1-1030`                                                                                          | `[CMD]` `Get-Content \| Measure-Object -Line` (non-empty: `chatStreamCore.ts` 857L, `gemini-stream.ts` 954L, `ChatApp.tsx` 419L/467 total).                                                                                                                                                                                                     | `chatStreamCore.ts` (+~28L) và `gemini-stream.ts` (+~8L) là file legacy đã > 400L; các file mới và `route.ts` đều nằm trong cap (`API <= 300`, `hooks <= 350`, `src/lib/ <= 400`, `UI <= 500`). Khuyến nghị không mở rộng logic inline trong `chatStreamCore.ts` ngoài gọi helper `compareOverrides.ts`.                                                                                                                                                                                                                                                                                                                                                        |

#### Mental Simulation & Adversarial Summary

- **S1 Build**: `PASS` — Toàn bộ helper/component được tham chiếu (`isSelectableChatModelId`, `getModelTokenLimit`, `requireApprovedUser`, `consumeRateLimit`, `linkFilesToMessage`, `AssistantBubbleHeader`, `ThinkingBlock`, `BubbleMarkdown`, `TypingDots`, `TokenBadge`) đều tồn tại. Không dùng `any`. Line caps của file mới và `route.ts` hợp lệ.
- **S2 Lifecycle**: `FAIL` (`[MAJOR]`) — Thiếu luồng khởi tạo conversation khi `selectedConversationId === null` trước `POST /api/messages`; Turn 1 trong Compare Mode kẹt tiêu đề `"New Chat"`; chưa xử lý trường hợp user đổi Model A trùng Model B sau khi bật Compare Mode; `ephemeral: true` chưa tự chặn mọi side-effect DB ở server.
- **S3 DB**: `FAIL` (`[MAJOR]`) — `upsertMessage` (`messages.ts:214-256`) thiếu guard `existingRow.role === role`; nhánh `role: "user"` làm rơi `meta.fileIds`; `conversations.updated_at` / `last_message_preview` không được cập nhật khi lưu qua `POST /api/messages`. Đã xác nhận `idx_messages_conv_client_msg_id_unique` tồn tại.
- **S4 State**: `FAIL` (`[MAJOR]`) — Sai contract `GET /api/features/limits` (`remaining === 1` không tồn tại, `-1` = unlimited); chưa chốt hành vi khi fetch `limits` thất bại; chưa nêu tên SSE event mapping cho `emptyAnswerReason`.
- **S5 Security**: `FAIL` (`[MAJOR]`) — `POST /api/messages` thiếu check `content-length`, thiếu Zod cap cho `thoughtSignatures` (được đưa ngược vào Gemini API qua `contextBuilder.ts:24-25`), chưa lọc ownership cho `meta.fileIds` trước khi lưu DB, và `ephemeral: true` không tự ép `skipSaveUserMessage`/`skipTitleGeneration`/skip-truncate ở server. Thứ tự auth (`requireApprovedUser` → `consumeRateLimit` → `safeParse` → `assertConversationOwner`) đúng chuẩn.
- **S6 Cap**: `PASS` (kèm lưu ý) — Mọi file mới và route/UI đều trong giới hạn (`route.ts` 125L giữ nguyên, `messages/route.ts` ~245L, `ChatApp.tsx` ~484L total, hooks `<= 350L`, `compareChat.ts` ~170L). File legacy `chatStreamCore.ts` và `gemini-stream.ts` chỉ tăng nhẹ (+28L / +8L).

[CHANGES_REQUESTED]

### Audit Run 2

- **Reviewer**: `@reviewer` — `[REVIEWER_MODEL: Gemini 4 Neon (High)]`
- **Date**: 2026-12-19
- **Verdict**: `NEEDS_REVISION` (`0` `[BLOCKER]`, `2` `[MAJOR]`, `2` `[MINOR]`)
- **CRITIC_REQUIRED**: `yes` (touches `src/app/api/chat-stream/**`, `src/lib/features/files/fileService.server.ts`)
- **Verification Output**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-dual-model-compare-chat-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_FLOOR 9 findings with valid file:line`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check (Audit Run 1 → Revision 2)**:
  - #1 (`messages.ts` role-collision guard + `messages.test.ts`): **`ĐÃ SỬA`** — `AppError(..., 409, "CONFLICT")` verified at `src/lib/utils/errors.ts:7-22`; covers both normal and PG `23505` paths.
  - #2 (`POST /api/messages` hardening + `thoughtSignatures` caps + `meta.fileIds`): **`SỬA MỘT PHẦN`** — `validators.ts`, `content-length`, Zod caps (`<= 20 × 8,192`), token count caps, and `resolveOwnedFileIdsForMessage()` added; còn thiếu nguồn `existingMessageId` + streaming byte cap cho chunked body (xem #1 bên dưới).
  - #3 (Server-side self-enforced `ephemeral: true` lock): **`ĐÃ SỬA`** — bắt buộc UUID `conversationId` (`400`), `requireExisting: true` (`404`), skip `handleMessageTruncation`, force `skipSaveUserMessage = true`, `finalShouldGenerateTitle = false`, no-op cả `upsertAssistantMessage` lẫn `setConversationAutoTitle`, bypass Auto Router.
  - #4 (New Chat `ensureStreamConversation` + `GET /api/features/limits` contract): **`ĐÃ SỬA`** — verified `chatStreamConversationHelper.ts:21-67` và `limitsPresenter.ts:58,78-91` (`-1` = unlimited, fail-open).
  - #5 (Turn 1 title / `updated_at` / `last_message_preview` + auto-swap Model A/B): **`SỬA MỘT PHẦN`** — auto-swap Model A/B đã chốt; còn mâu thuẫn `generateOptimisticTitle()` vs `0 gọi LLM thừa` và thiếu `invalidateConversationsCache(userId)` (xem #2 bên dưới).
  - #6 (SSE `emptyAnswerNotice` contract & `gemini-stream.ts:952` abort behavior + `docs/contracts.md`): **`ĐÃ SỬA`** — verified `openuncensored-stream.ts:349-352`, `strata-stream.ts:436-439`, `useChatStreamReader.ts:114-116`, `gemini-stream.ts:952-961,991-1010`.
  - #7 (`[MINOR]` `meta.clientMessageId` overwrite, `partnerModel` via `isSelectableChatModelId`, `02-bilingual-writing.md`): **`ĐÃ SỬA`**.
  - #8 (`RISK_DISMISSED` `route.ts`, unique index, `/features`, UI reuse): **`RISK_DISMISSED`**.
  - #9 (`RISK_DISMISSED` line caps): **`RISK_DISMISSED`**.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                 | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ---------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/lib/core/autoTitleEngine.ts:62,118-133`, `src/lib/features/chat/conversations.ts:485,1009,1082`                                                                      | `[SRC]` `generateOptimisticTitle()` (L118-133) gọi `generateTitleWithModel()` (LLM call tới Gemini utility model), trái với khẳng định ở plan L262 `"(0 gọi LLM thừa)"`; `[SRC]` `titleFromUserMessage()` (L62) mới là hàm pure 0-LLM (chưa export); `[SRC]` mọi hàm mutation trong `conversations.ts` (L485..1082) đều gọi `invalidateConversationsCache(userId)` và cắt preview `.slice(0, 80)` (L1009). | (a) Chọn rõ 1 hướng: **export `titleFromUserMessage()`** từ `autoTitleEngine.ts` (và thêm `autoTitleEngine.ts` + `.test.ts` vào mục 5) để thật sự `0 gọi LLM thừa`, HOẶC giữ `generateOptimisticTitle()` và sửa lại tài liệu + mock `@/lib/core/autoTitleEngine` + timeout/fallback non-blocking. (b) `touchConversationAfterCompareCommit()` bắt buộc gọi `invalidateConversationsCache(userId)` để sidebar không bị cache cũ sau `refreshConversations()`, cắt `last_message_preview` tối đa 80 ký tự (giống L1009), và dùng điều kiện kiểm tra title mặc định để không ghi đè rename đồng thời. |
| 2   | `DEFECT`         | `[MAJOR]` | `src/app/api/messages/route.ts:106-138`, `src/lib/features/files/fileService.server.ts:129-152`                                                                           | `[SRC]` Plan L258 ghi `Buffer.byteLength(rawText, "utf8") > MAX_MESSAGES_PAYLOAD_BYTES` (nếu dùng `req.text()` cho request chunked không có `content-length`, toàn bộ body lớn vẫn được buffer vào RAM trước khi kiểm tra); plan L260 truyền `existingMessageId` vào `resolveOwnedFileIdsForMessage()` nhưng chưa nêu nguồn lấy `existingMessageId` trước `upsertMessage()`.                               | (a) Trong `src/app/api/messages/validators.ts`, đọc body qua `req.body.getReader()` với bộ đếm byte cộng dồn (`reader.cancel()` ngay khi vượt `1MB`). (b) Ghi rõ cách lấy `existingMessageId` (truy vấn `(conversation_id, meta->>clientMessageId)` trước, kiểm tra nếu `existing.role !== "user"` → trả `409 CONFLICT` ngay trước khi chạm `files`; không nội suy chuỗi vào `.or()` — chỉ truyền UUID đã xác minh).                                                                                                                                                                               |
| 3   | `DEFECT`         | `[MINOR]` | `src/app/api/chat-stream/conversationLoader.ts:22-38`                                                                                                                     | `[SRC]` Khi `getConversation()` ném lỗi DB không phải `AppError`, catch block đặt `convo = null`.                                                                                                                                                                                                                                                                                                          | Khi `requireExisting: true` (`ephemeral: true`), chỉ trả `404` khi `getConversation()` trả `null` hoặc sai `userId`; nếu lỗi DB non-AppError nên rethrow (500) thay vì nuốt thành `404`.                                                                                                                                                                                                                                                                                                                                                                                                           |
| 4   | `DEFECT`         | `[MINOR]` | `src/app/features/chat/components/hooks/useCompareChatController.ts` (plan L344)                                                                                          | `[SRC]` `ModelSelector` bị khóa bởi `disabled={isStreaming}` trong `ChatControls`; plan L344 auto-swap `Model A/B` chưa nêu khóa đổi model khi `isComparing === true`.                                                                                                                                                                                                                                     | Đảm bảo `disabled={isStreaming                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |     | isComparing}`(hoặc snapshot`modelA`/`modelB`tại lúc gọi`sendCompare`) để tránh đổi model giữa lúc 2 stream đang chạy làm lệch state `compareTurn.candidates`. |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/route.ts:6,69-109`, `src/lib/features/chat/messages.ts:214-256,319-332`, `src/app/features/chat/components/hooks/useChatStreamReader.ts:114-116` | `[SRC]` `maxDuration = 800` giữ nguyên tại L6; role-collision guard bao phủ cả nhánh thường và `23505`; `emptyAnswerNotice` khớp live SSE reader; `messages.test.ts`, `fileService.server.test.ts`, `conversations.test.ts` đều tồn tại (`[CMD]` `git ls-files`).                                                                                                                                          | Tất cả fix còn lại của Revision 2 khớp chính xác với live codebase và giữ nguyên ranh giới file caps (`messages/route.ts` ~172L, `messages/validators.ts` ~125L, `ChatApp.tsx` ~484L total).                                                                                                                                                                                                                                                                                                                                                                                                       |

#### Mental Simulation & Adversarial Summary

- **S1 Build**: `PASS` — Toàn bộ file test co-located và helper mới/sửa đều tồn tại hoặc nằm đúng tầng kiến trúc (`messages/validators.ts` ~125L, `messages/route.ts` ~172L). Không có circular import giữa `conversations.ts` và `autoTitleEngine.ts`.
- **S2 Lifecycle**: `FAIL` (`[MAJOR]`) — `touchConversationAfterCompareCommit()` thiếu `invalidateConversationsCache(userId)` (sidebar bị stale) và `generateOptimisticTitle()` thực tế gọi LLM chứ không phải 0-LLM như plan mô tả; `isComparing` cần khóa/snapshot model selector khi đang stream (`[MINOR]`).
- **S3 DB**: `PASS` (kèm lưu ý) — Role-collision guard trong `messages.ts` (`409 CONFLICT` cả đường thường và `23505`) và `requireExisting: true` trong `conversationLoader.ts` đều chuẩn; cần ghi rõ bước truy vấn `existingMessageId` + kiểm tra role trước `resolveOwnedFileIdsForMessage()`, và cắt `last_message_preview` 80 ký tự.
- **S4 State**: `PASS` — `GET /api/features/limits` contract (`dailyMessageLimit - dailyMessagesUsed`, `-1` unlimited, fail-open), `ensureStreamConversation()`, `emptyAnswerNotice`, và `gemini-stream.ts:952` abort behavior đều khớp live source.
- **S5 Security**: `FAIL` (`[MAJOR]`) — Chunked body đọc bằng `req.text()` vẫn buffer RAM không giới hạn trước khi kiểm tra `Buffer.byteLength` (cần streaming `getReader()` byte cap `<= 1MB`), và nguồn `existingMessageId` truyền vào `resolveOwnedFileIdsForMessage()` chưa được khóa thứ tự kiểm tra role. Self-enforced `ephemeral: true`, `thoughtSignatures` Zod cap (`<= 20 × 8,192`), `meta.clientMessageId` overwrite, và `isSelectableChatModelId` trên `partnerModel` đều đạt.
- **S6 Cap**: `PASS` — Tách `src/app/api/messages/validators.ts` (~125L) giúp `messages/route.ts` giảm xuống ~172L (`<= 300L`); `chat-stream/route.ts` không đổi (125L); các file mới đều trong trần.

[CHANGES_REQUESTED]

### Audit Run 3

- **Reviewer**: `@reviewer` — `[REVIEWER_MODEL: Gemini 4 Neon (High)]`
- **Date**: 2026-12-19
- **Verdict**: `READY_FOR_CRITIC` (`0` `[BLOCKER]`, `0` `[MAJOR]`, `2` `[MINOR]`)
- **CRITIC_REQUIRED**: `yes` (touches `src/app/api/chat-stream/**`, `src/lib/features/files/fileService.server.ts`)
- **Verification Output**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-dual-model-compare-chat-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_FLOOR 4 findings with valid file:line`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check (Audit Run 2 → Revision 3)**:
  - #1 (`autoTitleEngine.ts:62` pure 0-LLM title + `conversations.ts` cache invalidation/preview cap/conditional title guard): **`ĐÃ SỬA`** — `titleFromUserMessage()` verified at `src/lib/core/autoTitleEngine.ts:62` (`autoTitleEngine.test.ts` exists); `conversations.title` is `NOT NULL` (`src/types/database.types.ts:61`), `CONVERSATION_DEFAULTS.TITLE` is `"New Chat"` (`src/lib/utils/constants.ts:115`); conditional `.in("title", ...)` + `.slice(0, 80)` + `invalidateConversationsCache(userId)` verified.
  - #2 (`POST /api/messages` streaming `readBoundedJsonBody()` + parameterized `existingMessageId` lookup & role check before `files`): **`ĐÃ SỬA`** — `req.body.getReader()` byte cap with `await reader.cancel()` (`413`), parameterized `.eq()` query (zero `.or()` interpolation), `409 CONFLICT` before `resolveOwnedFileIdsForMessage()`, JS filtering on `message_id`.
  - #3 (`conversationLoader.ts` DB error rethrow when `requireExisting: true`): **`ĐÃ SỬA`**.
  - #4 (`isBusy` lock + `modelA`/`modelB` snapshot in `sendCompare()`): **`ĐÃ SỬA`**.
  - #5 (`RISK_DISMISSED` `route.ts`, role guard, SSE `emptyAnswerNotice`, line caps): **`RISK_DISMISSED`**.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                      | Bằng chứng                                                                                                                                                                                        | Lý do                                                                                                                                                                              |
| --- | ---------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MINOR]` | `src/app/api/messages/validators.ts` (plan L260)                                                                                                               | `[SRC]` Plan mô tả `readBoundedJsonBody(req, MAX_MESSAGES_PAYLOAD_BYTES)` đọc `req.body.getReader()`.                                                                                             | Khi triển khai, nhớ xử lý trường hợp `req.body === null` (request rỗng/mock) trả `400 INVALID_JSON` sạch thay vì throw `TypeError`.                                                |
| 2   | `DEFECT`         | `[MINOR]` | `src/lib/features/chat/conversations.ts:1009`, `src/types/database.types.ts:61`                                                                                | `[SRC]` `conversations.title` là `NOT NULL` (`string`); `last_message_preview` lấy `content.slice(0, 80)`.                                                                                        | Với winner reasoning-only (`content === ""`), `content.slice(0, 80)` trả chuỗi rỗng — chấp nhận được hoặc có thể bỏ qua update `last_message_preview` nếu rỗng (không chặn duyệt). |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/autoTitleEngine.ts:62`, `src/lib/utils/constants.ts:115`, `src/app/api/chat-stream/route.ts:6`                                                   | `[SRC]` `titleFromUserMessage()` pure 0-LLM (L62), `autoTitleEngine.test.ts` tồn tại (`[CMD]` `git ls-files`), `maxDuration = 800` giữ nguyên (L6), `CONVERSATION_DEFAULTS.TITLE === "New Chat"`. | Toàn bộ invariant quan trọng và hợp đồng bảo mật đều khớp live codebase.                                                                                                           |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/messages/route.ts:1-151`, `src/lib/features/chat/messages.ts:214-256,319-332`, `src/app/features/hub/components/FeaturesHubPage.test.tsx:114-115` | `[SRC]` Route mỏng (`messages/route.ts` ~182L `<= 300L`, `validators.ts` ~138L), role-collision guard phủ cả đường thường & `23505`, `/features` test khóa cứng `/strata/i`.                      | Không còn `[BLOCKER]` hay `[MAJOR]`; sẵn sàng chuyển sang fresh zero-history Independent Critic Pass.                                                                              |

#### Mental Simulation & Adversarial Summary

- **S1 Build**: `PASS` — Toàn bộ file sửa/test tồn tại và nằm đúng tầng kiến trúc (`autoTitleEngine.test.ts`, `messages.test.ts`, `fileService.server.test.ts`, `conversations.test.ts`, `route.test.ts`, `conversationLoader.test.ts`). Không có `any`, không có circular import.
- **S2 Lifecycle**: `PASS` — New Chat (`ensureStreamConversation()`), Turn 1 pure 0-LLM title (`titleFromUserMessage()` + conditional `.in(...)` + `invalidateConversationsCache(userId)`), `isBusy` locking + model snapshot, auto-swap Model A/B, epoch/unmount abort guard, và giữ nguyên draft `input` đều khép kín.
- **S3 DB**: `PASS` — `conversations.title` `NOT NULL` verified; `idx_messages_conv_client_msg_id_unique` verified; role-collision guard `409 CONFLICT` ở cả pre-lookup, normal upsert, và `23505`; `requireExisting: true` phân biệt rõ `404` vs `500`.
- **S4 State**: `PASS` — `GET /api/features/limits` contract (`dailyMessageLimit - dailyMessagesUsed`, `-1` unlimited, fail-open), SSE `emptyAnswerNotice` + `thoughtSignatures` (bao gồm abort sớm `gemini-stream.ts:952`) khớp live code.
- **S5 Security**: `PASS` — `content-length` + streaming `getReader()` byte cap (`413`, `reader.cancel()`), `requireApprovedUser()` → `consumeRateLimit()` → Zod strict union → `assertConversationOwner()`, parameterized `existingMessageId` lookup + role check trước `resolveOwnedFileIdsForMessage()`, self-enforced `ephemeral: true`, `thoughtSignatures` Zod cap (`<= 20 × 8,192`), `meta.clientMessageId` overwrite, `isSelectableChatModelId` cho cả `modelOverride` và `partnerModel`.
- **S6 Cap**: `PASS` — `chat-stream/route.ts` untouched (`125L`), `messages/route.ts` ~182L (`<= 300L`), `messages/validators.ts` ~138L, `ChatApp.tsx` ~484L total (`<= 500L`), hooks `<= 350L`, `compareChat.ts` ~170L (`<= 400L`). Legacy files (`chatStreamCore.ts`, `gemini-stream.ts`, `messages.ts`, `fileService.server.ts`, `conversations.ts`) chỉ tăng tối thiểu.

[AWAITING_CRITIC]

### Audit Run 4 (Independent Critic Pass)

- **Reviewer**: `@reviewer` — `[REVIEWER_MODEL: Gemini 4 Neon (High)] (critic)`
- **Mode**: Fresh zero-history Independent Critic Pass
- **Date**: 2026-12-19
- **Verdict**: `0` `[BLOCKER]`, `0` `[MAJOR]`, `4` `[MINOR]` (non-blocking implementation guardrails)
- **CRITIC_REQUIRED**: `yes` (touches `src/app/api/chat-stream/**`, `src/lib/features/files/fileService.server.ts`)
- **Verification Output**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-dual-model-compare-chat-plan.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes`.
- **Approval Gate**: Per orchestrator instruction, `- **Status**: Approved` is preserved and `[PLAN_APPROVED]` is intentionally omitted pending user 1-click confirmation.

CRITIC_VERDICT: AGREE

#### Prior Findings Verification (Independent Live-Source Check)

- **Security / Auth / IDOR / DoS (`POST /api/messages`)**: **`ĐÃ SỬA` / Verified** — `requireApprovedUser()` (`src/lib/features/auth/requireApprovedUser.ts:31-40`) executes DB-backed checks before `consumeRateLimit()` (`src/lib/core/rateLimit.ts:46-72`); `assertConversationOwner()` (`src/lib/features/chat/conversations.ts:1095-1112`) enforces owner check; Zod v4 `z.object()` strips unrecognized `meta.clientMessageId` cleanly (compatible with `useChatPartialPersistence.ts:48-75`) before server overwrite; `isSelectableChatModelId()` (`src/lib/core/modelRegistry.ts:374-377`) guards `modelOverride` and `meta.compare.partnerModel`; `messages.ts:74-93,237-238,304-305` keeps fail-closed AES-256-GCM encryption.
- **`ephemeral: true` Lock & Zero Direct Engine Writes**: **`ĐÃ SỬA` / Verified** — `[CMD]` `git grep -n "saveMessage\|upsertMessage\|setConversationAutoTitle\|deleteLastAssistant\|deleteMessages" src/app/api/chat-stream/` confirms all 5 stream engines mutate DB strictly through DI callbacks (`upsertAssistantMessage`, `setConversationAutoTitle`); `processPostStream()` (`src/app/api/chat-stream/streaming/post-processing.ts:285-347`) never dereferences the return value of `upsertAssistantMessage`, so returning `null` is safe; `resolveChatTurnDecisions()` (`src/lib/features/chat/chatDecisionRouter.server.ts:366-379`) preserves `effectiveModel`/`effectiveModelLimitTokens`/`effectiveThinkingLevel` when `autoRouteEnabled === false`.
- **Quota, Concurrency & `strata-local`**: **`ĐÃ SỬA` / Verified** — `chat-stream/route.ts:103` increments `daily_message_counts` only when `response.ok`; `limitsPresenter.ts:58,78-91` and `api/features/limits/route.ts:21-58` match plan math (`dailyMessageLimit - dailyMessagesUsed`, `-1` = unlimited, fail-open); `getStrataAdmission()` (`src/lib/core/strataQueue.ts:196-221`) runs on effective overridden model and returns `503`/`429` pre-DB.
- **SSE Contracts, Caps & Public `/features`**: **`ĐÃ SỬA` / Verified** — `openuncensored-stream.ts:349-352`, `strata-stream.ts:436-439`, and `useChatStreamReader.ts:114-116` match `emptyAnswerNotice`; `gemini-stream.ts:952-961,999-1010` abort caveat verified; `chat-stream/route.ts:6` (`maxDuration = 800`, 125L) untouched; `FeaturesHubPage.test.tsx:114-115` and `featuresCatalog.test.ts:11-19` lock out Strata Local and enforce VI/EN parity.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                    | Bằng chứng                                                                                                                                                                                                                                                                                                               | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | --- | ------------ | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MINOR]` | `src/lib/features/chat/conversations.ts:1009,1095-1112`                                                                                                                      | `[SRC]` Plan yêu cầu `touchConversationAfterCompareCommit()` cập nhật `updated_at`, `last_message_preview` (`.slice(0, 80)`), và chỉ cập nhật `title` bằng `.in("title", ...)` để không ghi đè rename đồng thời.                                                                                                         | Khi triển khai, **phải tách thành 2 lệnh `.update()` riêng** (lệnh 1 luôn cập nhật `updated_at` + `last_message_preview` theo `(id, user_id)`; lệnh 2 chỉ cập nhật `title` với `.in("title", ...)`). Nếu gộp chung 1 câu lệnh `.in("title", ...)`, các lượt Turn 2+ có custom title sẽ khớp 0 dòng và không cập nhật `updated_at`/`last_message_preview`. (Lưu plaintext preview khớp quy ước hiện có tại `conversations.ts:1009`.)                     |
| 2   | `DEFECT`         | `[MINOR]` | `src/app/api/messages/route.ts:106-111`                                                                                                                                      | `[SRC]` `readBoundedJsonBody(req, MAX_MESSAGES_PAYLOAD_BYTES)` đọc `req.body.getReader()` để chặn chunked payload `> 1MB` (`413`).                                                                                                                                                                                       | Khi triển khai, xử lý (a) `req.body === null` → trả `400 INVALID_JSON` thay vì `TypeError`, và (b) gom `Uint8Array[]` (<= 1MB) rồi decode 1 lần bằng `Buffer.concat(chunks).toString("utf8")` hoặc `new TextDecoder("utf-8", { fatal: true })` với `{ stream: true }` để không cắt đôi ký tự tiếng Việt multi-byte giữa 2 chunk. Lưu ý `chat-stream/route.ts:46` trả `400` cho `PAYLOAD_TOO_LARGE` còn `messages/route.ts` trả `413` (đúng chuẩn REST). |
| 3   | `DEFECT`         | `[MINOR]` | `src/lib/features/chat/messages.ts:214-219,299,331`                                                                                                                          | `[SRC]` Chữ ký live của `applyExistingUpsertUpdate(supabase, existingRow, balancedContent, enrichedMeta)` chưa nhận tham số `role`.                                                                                                                                                                                      | Cần truyền thêm `role: string` vào `applyExistingUpsertUpdate()` ở cả nhánh thường (`L299`) và nhánh `23505` (`L331`) để thực thi kiểm tra `existingRow.role !== role` → `409 CONFLICT`.                                                                                                                                                                                                                                                                |
| 4   | `DEFECT`         | `[MINOR]` | `src/app/api/chat-stream/conversationLoader.ts:22-38`, `src/app/features/chat/components/ChatControls.tsx:120,218,233`                                                       | `[SRC]` `ChatControls.tsx:120` đang định nghĩa `isBusy = isStreaming                                                                                                                                                                                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                         | regenerating`; `InputModelControls`nhận`disabled={isBusy}`; `conversationLoader.ts:34-37` nuốt lỗi DB non-`AppError`thành`convo = null`. | Xác nhận khi triển khai: cập nhật `isBusy = isStreaming |     | regenerating |     | isComparing`để khóa đổi model trong lúc stream Compare, và đảm bảo nhánh`requireExisting: true`chỉ ném`404`khi`convo === null`hoặc sai`userId`, còn lỗi DB non-`AppError` phải rethrow (`500`). |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/streaming/post-processing.ts:285-347`, `src/app/api/chat-stream/attachmentProcessor.ts:325-332`                                                     | `[SRC]` `processPostStream()` không truy cập property trên kết quả trả về của `upsertAssistantMessage`; `processAttachments()` tra `fileMap.get(fid)` từ `listFiles({ userId, conversationId })` (`if (!fileRow) continue;`).                                                                                            | An toàn khi `ephemeral: true` trả no-op `null` từ `upsertAssistantMessage`, và an toàn trước IDOR `fileIds` khi Stream A/B chạy song song.                                                                                                                                                                                                                                                                                                              |
| 6   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/route.ts:6,103`, `src/lib/core/strataQueue.ts:196-221`, `src/app/features/chat/components/hooks/useChatPartialPersistence.ts:48-75`                 | `[SRC]` `maxDuration = 800` giữ nguyên (125L); quota chỉ tăng khi `response.ok`; `getStrataAdmission()` trả `503`/`429` pre-DB; `useChatPartialPersistence.ts` gửi `role: "assistant"` tương thích union mới.                                                                                                            | Không phá vỡ `TC-G5`, không ảnh hưởng partial persistence hiện hữu; TOCTOU `remaining === 1` là kiến trúc sẵn có của `chat-stream/route.ts` đã được giảm thiểu hợp lý ở client và ghi nhận rõ trong Out of Scope.                                                                                                                                                                                                                                       |
| 7   | `RISK_DISMISSED` | `[MINOR]` | `src/app/features/chat/components/ChatApp.tsx:467`, `src/app/features/hub/components/FeaturesHubPage.test.tsx:114-115`, `src/lib/features/hub/featuresCatalog.test.ts:11-19` | `[CMD]` PowerShell line count xác nhận `ChatApp.tsx` 467L (`→ ~484L <= 500L`), `messages/route.ts` 151L (`→ ~182L <= 300L`), `ChatMessagesArea.tsx` 347L (`→ ~385L <= 500L`), `ComposerActiveStrip.tsx` 308L (`→ ~368L <= 500L`), `streamProtocol.ts` 325L (`→ ~342L <= 400L`); `/features` tests khóa cứng `/strata/i`. | Đạt toàn bộ giới hạn file caps và quy tắc `/features` public không nhắc Strata Local.                                                                                                                                                                                                                                                                                                                                                                   |

#### Mental Simulation & Adversarial Summary

- **S1 Build**: `PASS` — Toàn bộ symbol/helper/test đối chiếu khớp live source (`requireApprovedUser`, `consumeRateLimit`, `assertConversationOwner`, `isSelectableChatModelId`, `titleFromUserMessage`, `invalidateConversationsCache`, `getStrataAdmission`, `ensureStreamConversation`). Không dùng `any`.
- **S2 Lifecycle**: `PASS` — Landing New Chat (`ensureStreamConversation()`), Turn 1 pure 0-LLM title + Turn 2+ touch (giữ tách 2 query như `[MINOR]` #1), `isBusy` lock + model snapshot, auto-swap Model A/B, abort/epoch/unmount cleanup, và giữ draft `input` đều khép kín.
- **S3 DB**: `PASS` — `applyExistingUpsertUpdate()` role guard (`409 CONFLICT` cả đường thường và `23505`, nhớ thêm param `role` như `[MINOR]` #3), `requireExisting: true` phân biệt `404`/`500`, `resolveOwnedFileIdsForMessage()` chống IDOR cross-user/conv/message, không tạo orphan assistant rows.
- **S4 State**: `PASS` — `GET /api/features/limits` (`dailyMessageLimit - dailyMessagesUsed`, `-1` unlimited, fail-open), SSE `emptyAnswerNotice` + `thoughtSignatures` (bao gồm caveat abort `gemini-stream.ts:952`) khớp live source.
- **S5 Security**: `PASS` — `requireApprovedUser()` → `consumeRateLimit()` → streaming `readBoundedJsonBody()` (1MB hard cap, `reader.cancel()`, `[MINOR]` #2) → strict Zod union → `assertConversationOwner()` → parameterized `existingMessageId` lookup + `409` role check trước `files` → `meta.clientMessageId` overwrite → fail-closed AES-256-GCM; server self-locks `ephemeral: true`; 0 direct DB writes từ 5 stream engines.
- **S6 Cap**: `PASS` — Mọi route, hook, lib, và UI component đều nằm trong giới hạn Vikini (`chat-stream/route.ts` 125L untouched, `messages/route.ts` ~182L `<= 300L`, `ChatApp.tsx` ~484L `<= 500L`, hooks `<= 350L`, `compareChat.ts` ~170L `<= 400L`).

[PLAN_APPROVED]
