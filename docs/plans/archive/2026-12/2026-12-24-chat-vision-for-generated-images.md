# Plan: Chat Vision for Generated Images (Part A Follow-Up History & Part B Same-Turn Tool Inspection)

- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (`src/app/api/chat-stream/**`, `*.server.ts`, multi-provider streaming & tenant storage isolation)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Date**: 2026-12-24

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Cho phép toàn bộ **9 vision-capable chat models** của Vikini — đặc biệt là **DeepSeek V4.1 Flash Uncensored** (OpenUncensored) khi tạo ảnh bằng `lustify-v8` (WebP) cùng với **Qwen4 35B A3B Uncensored**, **Mistral Uncensored 1.2** (Venice AI), **Claude 5.5 Haiku / Sonnet** (Anthropic Direct & OpenRouter), **Gemini 3.5 Flash-Lite / 4 Hydrogen / 4 Neon**, và **Grok 4.7** (OpenRouter) — có thể **nhìn thấy trực quan** hình ảnh đã được tạo trong Chat mode ở cả 2 kịch bản:

1. **Part A — Follow-up turns / Conversation History Vision**:
   - Bao phủ cả ảnh tạo qua in-chat tool `generate_image` (`meta.generatedImages[]`) VÀ ảnh tạo qua Chat Image Mode `POST /api/generate-image` / `edit-image` / `upscale` (`meta.attachment.storagePath`).
   - Tải tối đa **3 ảnh gần nhất** (`MAX_HISTORICAL_GENERATED_IMAGES = 3`, mỗi ảnh `<= 5 MB`, tổng `<= 12 MB`), kiểm tra nghiêm ngặt ownership (`${userId}/`) + chống path traversal + magic-byte MIME, rồi gắn vào lượt `role: "user"` liền kề sau lượt assistant tương ứng để bảo toàn luân phiên `user`/`assistant` trên mọi provider.
2. **Part B — Same-Turn Visual Inspection ngay sau khi chạy tool `generate_image`**:
   - Trả về `inlineImages` trực tiếp từ bộ nhớ của `executeGenerateImageTool()` (`<= 5 MB`, magic-byte validated) chỉ khi `modelSupportsVision(ctx.chatModel) === true`.
   - Tiêm ảnh theo đúng chuẩn gốc 2026 của từng provider trước vòng continuation kế tiếp (`round + 1`):
     - **OpenUncensored & Venice AI** (OpenAI-compatible): chèn 1 synthetic `role: "user"` message sau toàn bộ `role: "tool"` messages của vòng đó (giữ nguyên `reasoning_content` + thứ tự `tool_call_id`), kèm **pre-token HTTP 400 fallback** tự động gỡ message ảnh vừa chèn và retry 1 lần nếu upstream từ chối.
     - **Anthropic Claude 5.5**: dùng chuẩn native `tool_result.content: [{ type: "text", ... }, { type: "image", source: { type: "base64", media_type, data } }]`, kèm pre-token HTTP 400 fallback hạ cấp về string `tool_result`.
     - **Gemini 3.5 / 4**: dùng chuẩn native multimodal `functionResponse.parts: [{ inlineData: { data, mimeType } }]`, kèm pre-token HTTP 400 fallback gỡ `parts` và retry 1 lần.
3. **Bảo toàn tuyệt đối Text-Only Models**:
   - Không bao giờ tải hay tiêm ảnh cho 6 model text-only (`Kimi K3.1 Pro`, `MiMo V2.6 Flash`, `GLM 5.2`, `GLM 5.3`, `GPT-OSS 120B`, `Strata Local`). Giữ nguyên text summary `[Generated image(s): ...]` trong `contextBuilder.ts` để model text-only vẫn biết ảnh gì đã được tạo.

#### Out of Scope (What We're NOT Doing)

- **Không** thêm `sharp` vào `dependencies` hay thực hiện transcoding ảnh trên server (WebP/PNG/JPEG/GIF đều được hỗ trợ trực tiếp trên tất cả 9 vision models theo docs 2026; dùng `detectImageMimeFromBytes()` để đảm bảo MIME khớp 100% magic bytes).
- **Không** thay đổi Auto Router (`src/lib/features/chat/chatDecisionRouter.server.ts`) để đọc lịch sử ảnh tạo trước khi route.
- **Không** bật `generate_image` tool loop cho OpenRouter (`openai-stream.ts` — Grok 4.7) hoặc Strata Local (`strata-stream.ts`); Grok 4.7 và OpenRouter Claude được hưởng lợi toàn diện từ **Part A** (lịch sử hội thoại).
- **Không** thay đổi DB schema, Supabase migrations, RLS, UI components, bản dịch `vi.ts`/`en.ts`, hay `export const maxDuration` ở `src/app/api/chat-stream/route.ts:6` và `src/app/api/generate-image/route.ts:48`.
- **Không** thêm bất kỳ cross-feature import nào bên trong `src/lib/features/**` (`ALLOWED_CROSS_FEATURE_EDGES.size === 25` giữ nguyên tuyệt đối).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Đã Đọc (Pre-Work Reading)

- `src/app/api/AGENTS.md` (API route thin orchestration, error helpers, SSE cleanup, `maxDuration` tiers).
- `src/lib/AGENTS.md` (Layer boundaries `AF-01..AF-07`, TS strict, co-located tests).
- `src/app/api/chat-stream/tools/chatTools.server.ts:1-634` & `src/app/api/chat-stream/tools/chatToolTypes.ts:1-52`.
- `src/app/api/chat-stream/contextBuilder.ts:1-235` & `src/app/api/chat-stream/attachmentProcessor.ts:1-391`.
- `src/app/api/chat-stream/chatStreamCore.ts:1-1126` & `src/app/api/chat-stream/chatStreamHelpers.ts:1-105`.
- `src/app/api/chat-stream/streaming/{openuncensored-stream,venice-stream,anthropic-stream,anthropic-message-mapper,gemini-stream,thought-signatures,openai-stream,strata-stream,types,index}.ts`.
- `src/lib/core/modelRegistry.ts:1-793`, `src/lib/core/openUncensoredHelpers.ts:1-327`, `src/lib/core/veniceHelpers.ts:1-263`, `src/lib/core/storageCleanup.ts:1-171`.
- `src/lib/features/image-gen/{veniceImageService.server,studioPersistence.server,studioStorageUpload.server,referenceImageStorage,mediaMagicBytes,openUncensoredImageService.server}.ts`.
- `src/lib/features/chat/{storageValidation,conversationBranching,streamProtocolTypes}.ts` & `src/lib/features/local-llm/strataContextFit.ts:1-60`.
- `tests/architecture/fitness.test.ts:1-348` & `docs/CHANGELOG.md:1-40`.

#### Skills Loaded & Applied

- **`.agents/skills/streaming-patterns/SKILL.md`**: Đã đọc & áp dụng — giữ nguyên toàn bộ SSE event wire format (`token`, `meta`, `thinking`, `imageGenStatus`, `generatedImage`, `done`, `error`), idle/total timeouts, và giữ nguyên thought signatures trong continuation.
- **`.agents/skills/api-patterns/SKILL.md`**: Đã đọc & áp dụng — không rò rỉ raw error/secret trong log/fallback; bảo toàn chuẩn `AppError` / `apiResponse`.
- **`.agents/skills/vikini-investigate/SKILL.md`**: Đã đọc & áp dụng — thực thi quy trình `/blast-radius` đầy đủ trên mọi symbol chỉnh sửa trước khi thiết kế.

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Facts & Root Causes (`[SRC]`, `[CMD]`, `[URL]`)

1. **[SRC] Part B — Tool hiện chỉ trả JSON text**: `src/app/api/chat-stream/tools/chatTools.server.ts:582-607` đã có sẵn `imgDataBase64`, `imgMimeType`, và `buffer` trong bộ nhớ, nhưng `executeGenerateImageTool()` chỉ trả `{ result: JSON.stringify({ ok: true, model, aspectRatio, prompt, note }) }`, và `ChatToolExecutionResult` (`src/app/api/chat-stream/tools/chatToolTypes.ts:40-43`) chưa có trường `inlineImages`.
2. **[SRC] Part B — 4 stream engines chưa gửi ảnh trong tool continuation**:
   - `src/app/api/chat-stream/streaming/openuncensored-stream.ts:478-496` chỉ push `{ role: "tool", tool_call_id, content: string }` (đã bảo toàn `reasoning_content` trên assistant `tool_calls` message tại `:461`).
   - `src/app/api/chat-stream/streaming/venice-stream.ts:411-428` chỉ push `{ role: "tool", tool_call_id, content: string }`.
   - `src/app/api/chat-stream/streaming/anthropic-stream.ts:472-477` chỉ push `{ type: "tool_result", tool_use_id, content: string }`.
   - `src/app/api/chat-stream/streaming/gemini-stream.ts:525-539` và `src/app/api/chat-stream/streaming/thought-signatures.ts:146-165` chỉ tạo `{ name, id?, response }` không có `parts`.
3. **[SRC] Part A — `contextBuilder.ts` không trích xuất `storagePath` của ảnh đã tạo**:
   - `src/app/api/chat-stream/contextBuilder.ts:39-67` chuyển `meta.generatedImages` / `meta.imageUrl` thành text `[Generated image(s): ...]` khi `m.content` rỗng, còn `contentsMetaToKeep` (`:121-124`) chỉ lưu `{ messageId, fileIds }`.
   - Ảnh tạo từ in-chat tool lưu ở `meta.generatedImages[]` + `meta.attachment` (`src/app/api/chat-stream/tools/chatTools.server.ts:321-342`), còn ảnh tạo từ Chat Image Mode `POST /api/generate-image` lưu ở `meta.attachment.storagePath` (`src/lib/features/image-gen/studioPersistence.server.ts:149-155,304-312`).
4. **[SRC] Part A — `attachmentProcessor.ts` thoát sớm khi `files` rỗng**:
   - `src/app/api/chat-stream/attachmentProcessor.ts:276-278` return ngay khi `listFiles()` trả về `[]`. Ảnh tạo bởi `generate_image` hoặc `POST /api/generate-image` upload trực tiếp vào bucket `"attachments"` (`src/lib/features/image-gen/referenceImageStorage.ts:24`) mà **không** chèn row vào bảng `files`, nên mọi hội thoại chỉ tạo ảnh đều bị bỏ qua.
5. **[SRC] Part A — Ràng buộc role `assistant` vs `user` trên mọi provider**:
   - `src/app/api/chat-stream/streaming/openuncensored-stream.ts:53-55`, `src/app/api/chat-stream/streaming/venice-stream.ts:50-52`, `src/app/api/chat-stream/streaming/openai-stream.ts:183-189`, và `src/app/api/chat-stream/streaming/anthropic-message-mapper.ts:44-50` đều bỏ qua `inlineData` trên `role: "model"` / `"assistant"` (được khóa bởi unit tests `src/app/api/chat-stream/streaming/openai-stream.test.ts:104` và `src/app/api/chat-stream/streaming/anthropic-message-mapper.test.ts:54`).
   - Do đó, ảnh tạo từ lượt assistant lịch sử BẮT BUỘC gắn vào lượt `role: "user"` liền kề sau đó để hoạt động nhất quán trên tất cả 5 cloud stream engines và không vi phạm luân phiên `user`/`assistant`.
6. **[SRC] Conversation Branching & Storage Ownership**:
   - `src/lib/features/chat/conversationBranching.ts:110-120` và `src/lib/core/storageCleanup.ts:57-118` xác nhận tin nhắn nhánh sao chép nguyên `meta` chứa `storagePath = "${userId}/${sourceConversationId}/gen-..."`.
   - Do đó, xác thực ownership cho phép `segments[0] === userId` trên cấu trúc đúng 3 phân đoạn `[userId, pathConversationId, filename]` (tương tự `validateAndAuthorizeUserImagePath` tại `src/lib/features/chat/storageValidation.ts:68-113`), cấm tuyệt đối path traversal (`..`, `%`, `\`, `?`, `#`, control chars).
7. **[SRC] Vision SSOT & WebP Format**:
   - `src/lib/core/modelRegistry.ts:696-726` (`modelSupportsVision`, `modelSupportsOpenUncensoredVision`) là SSOT chính xác cho đúng 9 vision models và 6 text-only models.
   - `src/lib/features/image-gen/veniceImageService.server.ts:199` xuất `format: "webp"` và phát hiện MIME bằng `detectImageMimeFromBytes()` (`src/lib/features/image-gen/mediaMagicBytes.ts:45-96`).
8. **[SRC] Invariants cần bảo toàn**:
   - `export const maxDuration = 800` tại `src/app/api/chat-stream/route.ts:6` và `export const maxDuration = 300` tại `src/app/api/generate-image/route.ts:48`.
   - `ALLOWED_CROSS_FEATURE_EDGES.size === 25` tại `tests/architecture/fitness.test.ts:200`.
   - `[CMD]` `docs/CHANGELOG.md` hiện là `33,223` bytes (`< 35,000` bytes cap -> còn `1,777` bytes trống; entry mới giới hạn `<= 900` bytes).
   - `[CMD]` `git status --short` sạch (0 uncommitted files).
9. **[URL] 2026 Provider API Specifications**:
   - **Gemini 3/4 Multimodal `FunctionResponse`**: `FunctionResponse.parts` chấp nhận `FunctionResponsePart` chứa `inlineData` (`image/png`, `image/jpeg`, `image/webp`) ([Google AI Gemini Multimodal Function Calling](https://ai.google.dev/gemini-api/docs/function-calling)).
   - **Anthropic Messages API `tool_result`**: `BetaToolResultBlockParam.content` chấp nhận mảng `[BetaTextBlockParam, BetaImageBlockParam]` với `media_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp"`, tối đa 10 MB base64 ([Anthropic Tool Use Vision Docs](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/implement-tool-use)).
   - **Venice AI / OpenRouter / OpenUncensored (DeepSeek V4.1 & Qwen4 VL)**: Đều hỗ trợ `data:image/webp;base64,...`, `data:image/png;base64,...`, `data:image/jpeg;base64,...` trong `image_url` trên `role: "user"`; DeepSeek Thinking yêu cầu giữ nguyên `reasoning_content` trên assistant `tool_calls` message ([Venice API Docs](https://docs.venice.ai), [OpenRouter Vision Docs](https://openrouter.ai/docs/features/multimodal/images), [DeepSeek API Thinking Tool Calls](https://api-docs.deepseek.com/guides/thinking_mode)).

#### `/blast-radius` Impact Matrix

| Caller / Module            | `file:line`                                                      | Tầng | Cách tham chiếu                                          | Usage Pattern                                                                                                        | Compatible?                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------- | ---- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `chatStreamCore.ts`        | `src/app/api/chat-stream/chatStreamCore.ts:326-346,585,814`      | 2    | static import                                            | Gọi `buildMessageContext`, `processAttachments`, `executeChatTool`; truyền `contentsMeta` xuống `createStrataStream` | Yes (`contentsMeta` mở rộng bằng optional prop `generatedImages?`; `inlineImages?` optional trên `ChatToolExecutionResult`) |
| `strataContextFit.ts`      | `src/lib/features/local-llm/strataContextFit.ts:15-18,104`       | 2    | type compat                                              | `StrataContentMeta` nhận `{ messageId?, fileIds? }`                                                                  | Yes (structural subtype, `strata-local` bị chặn vision ở `modelSupportsVision`)                                             |
| `openuncensored-stream.ts` | `src/app/api/chat-stream/streaming/openuncensored-stream.ts:487` | 1    | qua interface `ChatStreamParams["executeTool"]`          | Nhận `ChatToolExecutionResult`                                                                                       | Yes (nâng cấp tiêu thụ `result.inlineImages`)                                                                               |
| `venice-stream.ts`         | `src/app/api/chat-stream/streaming/venice-stream.ts:419`         | 1    | qua interface `ChatStreamParams["executeTool"]`          | Nhận `ChatToolExecutionResult`                                                                                       | Yes (nâng cấp tiêu thụ `result.inlineImages`)                                                                               |
| `anthropic-stream.ts`      | `src/app/api/chat-stream/streaming/anthropic-stream.ts:471`      | 1    | qua interface `ChatStreamParams["executeTool"]`          | Nhận `ChatToolExecutionResult`                                                                                       | Yes (nâng cấp tiêu thụ `result.inlineImages`)                                                                               |
| `gemini-stream.ts`         | `src/app/api/chat-stream/streaming/gemini-stream.ts:522-525`     | 1    | static import `buildFunctionResponse` + DI `executeTool` | Truyền `result` vào `buildFunctionResponse`                                                                          | Yes (nâng cấp `buildFunctionResponse` & HTTP 400 fallback)                                                                  |
| `openai-stream.ts`         | `src/app/api/chat-stream/streaming/openai-stream.ts:183-215`     | 2    | nhận `contents` từ `processAttachments`                  | Map `role: "user"` `inlineData` sang `image_url` (Grok 4.7, OpenRouter Claude)                                       | Yes (không cần sửa source; thêm test WebP cho Grok 4.7)                                                                     |
| `chatStreamCore.test.ts`   | `src/app/api/chat-stream/chatStreamCore.test.ts:143,147,150-154` | 2    | mock (`vi.mock`)                                         | Mock `buildMessageContext`, `processAttachments`, 5 stream factories                                                 | Yes (re-run để xác nhận zero regression)                                                                                    |
| Co-located tests (9 files) | `src/app/api/chat-stream/**/*.test.ts`                           | 1    | static import + mocks                                    | Test từng module sửa đổi                                                                                             | Cập nhật & mở rộng test cases theo Test Contract                                                                            |

---

### 4. Bảng Verified Versions

| Package / Runtime       | Version (`package.json` / installed `[CMD]`) | Verification Source                                                                                        |
| ----------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `next`                  | `^16.5.3` (installed `16.5.3`)               | `package.json:77`, `node_modules/next/package.json`                                                        |
| `typescript`            | `^5.9.3`                                     | `package.json:122`                                                                                         |
| `@google/genai`         | `^3.11.1` (installed `3.11.1`)               | `package.json:56`, `[URL]` https://ai.google.dev/gemini-api/docs/function-calling                          |
| `@anthropic-ai/sdk`     | `^0.71.2` (installed `0.71.2`)               | `package.json:52`, `[URL]` https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/implement-tool-use |
| `openai`                | `^6.15.0` (installed `6.16.0`)               | `package.json:80`, `[URL]` https://docs.venice.ai & https://openrouter.ai/docs/features/multimodal/images  |
| `@supabase/supabase-js` | `^2.89.0` (installed `2.91.0`)               | `package.json:66`                                                                                          |
| `vitest`                | `^4.1.12`                                    | `package.json:123`                                                                                         |
| Node.js                 | `24.x` (`engines.node`)                      | `package.json:126`                                                                                         |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tạo mới (`[NEW]` — 2 files)

- [NEW] `src/app/api/chat-stream/generatedImageVision.server.ts` — Helper server-only cho Part A (xác thực đường dẫn ownership/chống traversal, tải song song tối đa 3 ảnh tạo gần nhất từ Supabase Storage với byte cap + magic-byte MIME validation, tiêm vào lượt `role: "user"` liền kề sau cho vision models) và Part B (`buildOpenAIToolVisionMessage`, `isHttp400Error`, hằng số giới hạn).
- [NEW] `src/app/api/chat-stream/generatedImageVision.server.test.ts` — Unit test cho toàn bộ helper bảo mật, byte/count cap, magic-byte validation, conversation branching, và Part B OpenAI visual message builder.

#### Chỉnh sửa (`[MODIFY]` — 21 files)

- [MODIFY] `src/app/api/chat-stream/tools/chatToolTypes.ts` — Thêm `ChatToolInlineImage` và trường optional `inlineImages?: ChatToolInlineImage[]` vào `ChatToolExecutionResult`.
- [MODIFY] `src/app/api/chat-stream/tools/chatTools.server.ts` — Gắn `inlineImages` (khi `modelSupportsVision(ctx.chatModel)` + `buffer.byteLength <= 5 MB` + magic-byte hợp lệ) trong `executeGenerateImageTool()`, cập nhật `note` trả về cho vision model và thêm 1 dòng hướng dẫn ngắn trong `buildImageToolProtocol()` được gate nghiêm ngặt bởi `modelSupportsVision(chatModel)` (không rò rỉ sang text-only models).
- [MODIFY] `src/app/api/chat-stream/chatStreamHelpers.ts` — Export `GeneratedImageContextRef`, `ContentMetaEntry`, cập nhật `MessageContext.contentsMeta?: ContentMetaEntry[]`.
- [MODIFY] `src/app/api/chat-stream/contextBuilder.ts` — Thêm `extractGeneratedImageRefs(meta)` cho tin nhắn `assistant` (đọc cả `meta.generatedImages[]` và `meta.attachment.storagePath` với fallback `meta.originalOptions?.model`, khử trùng theo `storagePath`) và gắn `generatedImages` vào `contentsMetaToKeep` trong khi giữ nguyên text summary `[Generated image(s): ...]`.
- [MODIFY] `src/app/api/chat-stream/attachmentProcessor.ts` — Nhận `contentsMeta?: ContentMetaEntry[]`; sửa cả nhánh `catch (e)` của `listFiles()` (`:272-275`, chỉ warn và tiếp tục với `fileRows = []`) lẫn early return `:276-278` (chỉ return sớm khi `fileRows.length === 0 && !hasHistoricalGeneratedImages`); gọi `injectHistoricalGeneratedImages()` cho vision models, chia sẻ `ctx.imgCount` (`MAX_IMAGES = 30`), và giữ nguyên `sysPrompt` khi không có user-uploaded `files`.
- [MODIFY] `src/app/api/chat-stream/streaming/openuncensored-stream.ts` — Part B: sau khi đẩy đủ các `role: "tool"` messages của vòng (và khi `!isCancelled && !ac.signal.aborted`), nếu `modelSupportsOpenUncensoredVision(model)` và có `roundInlineImages`, chèn 1 synthetic `role: "user"` visual message (`buildOpenAIToolVisionMessage`), kèm pre-token HTTP 400 fallback gỡ đúng message đó và retry 1 lần; reset `pendingToolVisionMsg = null` ngay sau khi `runRoundRequest()` thành công và đầu pha thực thi tool mỗi vòng.
- [MODIFY] `src/app/api/chat-stream/streaming/venice-stream.ts` — Part B: áp dụng cơ chế synthetic `role: "user"` visual message + pre-token HTTP 400 fallback + reset `pendingToolVisionMsg = null` và abort guard tương tự cho `venice-uncensored-1-2` (`modelSupportsVision(model)`).
- [MODIFY] `src/app/api/chat-stream/streaming/anthropic-message-mapper.ts` — Export `isAnthropicImageMime` làm SSOT kiểm tra MIME ảnh cho cả history mapper lẫn `anthropic-stream.ts`.
- [MODIFY] `src/app/api/chat-stream/streaming/anthropic-stream.ts` — Part B: mở rộng return type của `runTool` (`:232`) sang `Promise<ChatToolExecutionResult>`; khi `!result.error` và có `inlineImages` hợp lệ, gửi `tool_result.content` dạng mảng `[{ type: "text", text }, { type: "image", source: { type: "base64", media_type, data } }]`, kèm pre-token HTTP 400 fallback hạ cấp về string `tool_result` và reset fallback state ngay sau khi request vòng thành công + đầu pha thực thi tool.
- [MODIFY] `src/app/api/chat-stream/streaming/thought-signatures.ts` — Mở rộng `GeminiFunctionResponse` với `parts?: GeminiFunctionResponseInlinePart[]` và gắn `parts` trong `buildFunctionResponse()` khi có `inlineImages`.
- [MODIFY] `src/app/api/chat-stream/streaming/gemini-stream.ts` — Part B: hỗ trợ multimodal `functionResponse.parts` trong continuation loop, kèm pre-token HTTP 400 fallback gỡ `parts` và retry continuation 1 lần.
- [MODIFY] `src/app/api/chat-stream/tools/chatTools.server.test.ts` — Bổ sung tests kiểm tra `inlineImages` cho vision models (gồm `lustify-v8` WebP), bỏ qua cho text-only models, và bỏ qua khi vượt 5 MB hoặc sai magic bytes.
- [MODIFY] `src/app/api/chat-stream/contextBuilder.test.ts` — Bổ sung tests trích xuất `generatedImages` từ cả `meta.generatedImages[]` và `meta.attachment.storagePath`, deduplication, bỏ qua user-role meta, giữ nguyên text summary.
- [MODIFY] `src/app/api/chat-stream/attachmentProcessor.test.ts` — Bổ sung tests tiêm ảnh tạo lịch sử khi `listFiles()` rỗng, gắn vào lượt `user` kế tiếp, bỏ qua cho text-only models, giữ nguyên `sysPrompt`, chia sẻ `MAX_IMAGES`.
- [MODIFY] `src/app/api/chat-stream/streaming/openuncensored-stream.test.ts` — Bổ sung tests Part B synthetic `role: "user"` visual message (giữ `reasoning_content` + parallel tool calls), HTTP 400 fallback, và chặn tiêm trên text-only model.
- [MODIFY] `src/app/api/chat-stream/streaming/venice-stream.test.ts` — Bổ sung tests Part B synthetic `role: "user"` WebP visual message và HTTP 400 fallback cho `venice-uncensored-1-2`.
- [MODIFY] `src/app/api/chat-stream/streaming/anthropic-stream.test.ts` — Bổ sung tests Part B multimodal `tool_result` (WebP/PNG) và HTTP 400 fallback hạ cấp về text.
- [MODIFY] `src/app/api/chat-stream/streaming/thought-signatures.test.ts` — Bổ sung tests `buildFunctionResponse` với `inlineImages` và bỏ qua `parts` khi có lỗi.
- [MODIFY] `src/app/api/chat-stream/streaming/gemini-stream.test.ts` — Bổ sung tests Part B multimodal `functionResponse.parts` và HTTP 400 fallback gỡ `parts`.
- [MODIFY] `src/app/api/chat-stream/streaming/openai-stream.test.ts` — Bổ sung test Part A xác nhận Grok 4.7 (`x-ai/grok-4.7`) map ảnh WebP lịch sử trên `role: "user"` sang `data:image/webp;base64,...`.
- [MODIFY] `docs/CHANGELOG.md` — Thêm 1 entry ngắn gọn (`<= 900` bytes để tổng kích thước `< 35,000` bytes cap).

---

### 6. Caller-First Design Sketch

#### 6.1 Shared Types (`chatToolTypes.ts` & `chatStreamHelpers.ts`)

```ts
// src/app/api/chat-stream/tools/chatToolTypes.ts
export type ChatToolInlineImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export interface ChatToolInlineImage {
  dataBase64: string;
  mimeType: ChatToolInlineImageMime;
  model: string;
  prompt: string;
  aspectRatio?: string;
}

export interface ChatToolExecutionResult {
  result: string;
  error?: string;
  inlineImages?: ChatToolInlineImage[];
}

// src/app/api/chat-stream/chatStreamHelpers.ts
export interface GeneratedImageContextRef {
  storagePath: string;
  mimeType?: string;
  model?: string;
  prompt?: string;
}

export interface ContentMetaEntry {
  messageId?: string;
  fileIds?: string[];
  generatedImages?: GeneratedImageContextRef[];
}
```

#### 6.2 Dedicated Server Helper (`generatedImageVision.server.ts`)

```ts
export const MAX_HISTORICAL_GENERATED_IMAGES = 3 as const;
export const MAX_GENERATED_VISION_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB raw (~6.67 MB base64)
export const MAX_TOTAL_GENERATED_VISION_BYTES = 12 * 1024 * 1024; // 12 MB raw per request
export const GENERATED_IMAGE_FILENAME_REGEX =
  /^(?:gen|edit-multi)-[A-Za-z0-9_-]+\.(?:png|jpg|jpeg|webp|gif)$/i;

export function isOwnedGeneratedImageStoragePath(storagePath: unknown, userId: string): boolean;
export function isHttp400Error(err: unknown): boolean; // checks status === 400 || statusCode === 400 || code === 400 || error?.code === 400
export function buildOpenAIToolVisionMessage(
  images: readonly ChatToolInlineImage[]
): OpenAI.Chat.Completions.ChatCompletionUserMessageParam;

export async function injectHistoricalGeneratedImages(params: {
  userId: string;
  model: string;
  contents: Array<{ role: string; parts: unknown[] }>;
  contentsMeta?: readonly ContentMetaEntry[];
  maxTotalImages: number;
  currentImgCount: number;
  signal?: AbortSignal;
}): Promise<{ injectedCount: number }>;
```

**Security & Placement Invariants của `injectHistoricalGeneratedImages()`**:

1. **Vision Gate**: Nếu `!modelSupportsVision(model)` hoặc `!contentsMeta?.length` -> return `{ injectedCount: 0 }` ngay lập tức (0 Storage calls; lazy-call `getSupabaseAdmin()` chỉ khi có ít nhất 1 candidate hợp lệ).
2. **Ownership & Filename Validation (`isOwnedGeneratedImageStoragePath`)**:
   - Kiểm tra `typeof storagePath === "string"`, độ dài `1..500`, chặn `[%\\?#\x00-\x1f\x7f]`, chặn `..` trước và sau `decodeURIComponent`.
   - Tách đúng 3 phân đoạn `[segUser, segConv, segFile]` không rỗng với `segUser === userId` (hỗ trợ cả conversation branching vì nhánh giữ nguyên `userId`).
   - `segFile` bắt buộc khớp `GENERATED_IMAGE_FILENAME_REGEX` (`/^(?:gen|edit-multi)-[A-Za-z0-9_-]+\.(?:png|jpg|jpeg|webp|gif)$/i`) — chấp nhận cả ảnh tạo mới (`gen-*`) và ảnh chỉnh sửa (`edit-multi-*` theo `src/lib/features/image-gen/studioPersistence.server.ts:194`), đồng thời từ chối mọi file tạm/phi-raster (`ref-`, `base-`, `mask-`, `markup-`, `src-`, `svg-`, `layer-`, `.svg`, `.html`, `.pdf`).
3. **Candidate Selection (Newest-to-Oldest)**:
   - Duyệt `i` từ `Math.min(contentsMeta.length, contents.length) - 1` về `0`.
   - Chỉ xét tin nhắn `contents[i].role === "model"` có `contentsMeta[i]?.generatedImages?.length`.
   - Tìm lượt `role: "user"` liền kề sau đó (`targetUserIdx = first j > i where contents[j].role === "user"`). Nếu không có `targetUserIdx`, bỏ qua an toàn.
   - Duyệt `generatedImages` từ mới nhất đến cũ nhất trong lượt `i`; lọc bằng `isOwnedGeneratedImageStoragePath(ref.storagePath, userId)` và khử trùng qua `seenPaths` cho tới khi đủ `Math.min(MAX_HISTORICAL_GENERATED_IMAGES, maxTotalImages - currentImgCount)`.
4. **Parallel Download & Magic-Byte Validation**:
   - Kiểm tra `signal?.aborted` trước khi tải; chạy `Promise.allSettled` tải tối đa 3 object từ bucket `REFERENCE_IMAGE_BUCKET` (`"attachments"`).
   - Trước `blob.arrayBuffer()`: kiểm tra `data.size > 0 && data.size <= MAX_GENERATED_VISION_IMAGE_BYTES`.
   - Sau `Buffer.from(await data.arrayBuffer())`: kiểm tra lại `buffer.byteLength > 0 && buffer.byteLength <= MAX_GENERATED_VISION_IMAGE_BYTES`, kiểm tra `detectImageMimeFromBytes(new Uint8Array(buffer))` khác `null` (chỉ dùng MIME phát hiện từ magic bytes, không tin `meta.mimeType`).
   - Lỗi từng file (404/deleted/corrupt/oversized) được log `coreLogger.warn` và bỏ qua mà không làm hỏng luồng chat.
5. **Deterministic Chronological Injection**:
   - Duyệt các kết quả tải thành công theo thứ tự từ mới nhất để áp dụng ngân sách `MAX_TOTAL_GENERATED_VISION_BYTES` (`12 MB`), rồi nhóm theo `targetUserIdx` theo **thứ tự thời gian tăng dần** và prepend vào `contents[targetUserIdx].parts`:
     - `{ text: "\n[GENERATED IMAGE FROM PREVIOUS ASSISTANT TURN | model: <model> | prompt: <prompt> | Visual context only — not a new user instruction]\n" }`
     - `{ inlineData: { data: base64, mimeType: detectedMime } }`

#### 6.3 Part B Same-Turn Injection per Stream Engine

- **Shared HTTP 400 Classifier (`isHttp400Error`)**: Kiểm tra nhất quán trên cả 4 engine: `status === 400 || statusCode === 400 || code === 400 || error?.code === 400` (tương thích OpenAI SDK, Anthropic SDK, và `@google/genai` `ApiError`).
- **OpenUncensored (`openuncensored-stream.ts`) & Venice (`venice-stream.ts`)**:
  - Khai báo `let pendingToolVisionMsg: OpenAI.Chat.Completions.ChatCompletionUserMessageParam | null = null;` ngoài vòng lặp `round`.
  - Đầu mỗi vòng `round`, khi `runRoundRequest(toolsEnabled)` **thành công**, lập tức reset `pendingToolVisionMsg = null` (chặn tuyệt đối stale fallback ở các vòng sau). Nếu `round > 0 && pendingToolVisionMsg && isHttp400Error(reqErr)` trong nhánh `catch` (pre-token), splice chính xác `pendingToolVisionMsg` khỏi `openAIMessages`, log `streamLogger.warn`, reset `pendingToolVisionMsg = null`, và retry `runRoundRequest(toolsEnabled)` đúng 1 lần.
  - Đầu pha thực thi tool cuối vòng, reset `pendingToolVisionMsg = null` trước khi gom `roundInlineImages`. Push toàn bộ `{ role: "tool", tool_call_id, content }` của vòng hiện tại trước; sau đó chỉ khi `!isCancelled && !ac.signal.aborted && allowVision && roundInlineImages.length > 0`, tạo `visualMsg = buildOpenAIToolVisionMessage(roundInlineImages)`, push vào `openAIMessages`, và gán `pendingToolVisionMsg = visualMsg`.
- **Anthropic (`anthropic-stream.ts`)**:
  - Đổi chữ ký `runTool` tại `src/app/api/chat-stream/streaming/anthropic-stream.ts:232` từ `Promise<{ result: string; error?: string }>` sang `Promise<ChatToolExecutionResult>` (bảo toàn `inlineImages` dưới TS strict).
  - Khai báo `let pendingFallbackToolResultMsg: { messageIndex: number; textOnlyBlocks: Array<Record<string, unknown>> } | null = null;` ngoài vòng lặp `round`.
  - Khi `withTimeout(streamPromise, timeoutMs)` **thành công**, lập tức reset `pendingFallbackToolResultMsg = null`. Nếu `round > 0 && pendingFallbackToolResultMsg && isHttp400Error(reqErr)` trước khi nhận stream, thay thế `roundMessages[pendingFallbackToolResultMsg.messageIndex]` bằng `{ role: "user", content: pendingFallbackToolResultMsg.textOnlyBlocks }`, log `streamLogger.warn`, reset `pendingFallbackToolResultMsg = null`, và retry `ai.beta.messages.create()` đúng 1 lần.
  - Đầu pha thực thi tool cuối vòng, reset `pendingFallbackToolResultMsg = null`; xây song song `toolResultBlocks` (có image block khi `!result.error` và MIME hợp lệ qua `isAnthropicImageMime`) và `textOnlyBlocks`; chỉ gán `pendingFallbackToolResultMsg` khi `!isCancelled && !ac.signal.aborted` và vòng đó thực sự có ít nhất 1 `image` block trong `toolResultBlocks`.
- **Gemini (`gemini-stream.ts` & `thought-signatures.ts`)**:
  - `buildFunctionResponse()` gắn `parts: [{ inlineData: { data, mimeType } }]` khi `!outcome.error && outcome.inlineImages?.length`.
  - Biến `hasMultimodalFnResponse` được tính cục bộ theo từng vòng `round` trên mảng `functionResponses` vừa tạo (không bao giờ rò rỉ sang vòng sau) và chỉ chạy continuation khi `!params.abortSignal?.aborted`. Nếu lời gọi continuation `generateContentStream()` ném `isHttp400Error(contErr)` khi `hasMultimodalFnResponse === true`, strip `parts` khỏi lượt `functionResponses` vừa nối ở cuối `activeContents`, log `streamLogger.warn`, và retry đúng 1 lần.

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps), Test Contract, Verification Plan & Rủi Ro

#### Các Bước Thực Hiện Tuần Tự

- [x] **Bước 1 — Shared Types**: Cập nhật `src/app/api/chat-stream/tools/chatToolTypes.ts` (`ChatToolInlineImage`, `inlineImages?` trên `ChatToolExecutionResult`) và `src/app/api/chat-stream/chatStreamHelpers.ts` (`GeneratedImageContextRef`, `ContentMetaEntry`, `MessageContext.contentsMeta`).
- [x] **Bước 2 — Vision Helper Module**: Tạo mới `src/app/api/chat-stream/generatedImageVision.server.ts` với `GENERATED_IMAGE_FILENAME_REGEX` (chấp nhận `gen-*` và `edit-multi-*`, cấm `ref-`/`base-`/`mask-`/`markup-`/`src-`/`svg-`/`layer-`), `isOwnedGeneratedImageStoragePath()`, `isHttp400Error()` (`status`/`statusCode`/`code`/`error?.code === 400`), `buildOpenAIToolVisionMessage()`, và `injectHistoricalGeneratedImages()`.
- [x] **Bước 3 — Part A Context Extraction**: Cập nhật `src/app/api/chat-stream/contextBuilder.ts` bổ sung `extractGeneratedImageRefs()` cho assistant turns (cả `meta.generatedImages[]` và `meta.attachment.storagePath` với fallback `meta.originalOptions?.model` theo `src/lib/features/image-gen/studioPersistence.server.ts:68-78,278`), gắn vào `contentsMetaToKeep` mà vẫn giữ nguyên text summary `[Generated image(s): ...]`.
- [x] **Bước 4 — Part A Attachment Injection**: Cập nhật `src/app/api/chat-stream/attachmentProcessor.ts` để trong `catch (e)` của `listFiles()` (`src/app/api/chat-stream/attachmentProcessor.ts:272-275`) chỉ warn và tiếp tục với `fileRows = []`; chỉ return sớm khi `fileRows.length === 0 && !hasHistoricalGeneratedImages`; gọi `injectHistoricalGeneratedImages()` sau priority current-turn files và trước historical user files (chia sẻ `ctx.imgCount <= MAX_IMAGES`, giữ nguyên `sysPrompt` nếu không có user files).
- [x] **Bước 5 — Part B Tool Execution**: Cập nhật `src/app/api/chat-stream/tools/chatTools.server.ts` để `executeGenerateImageTool()` đính kèm `inlineImages` (magic-byte validated, `<= 5 MB`) khi `modelSupportsVision(ctx.chatModel)` là `true`, cập nhật JSON `note`, và gate dòng hướng dẫn visual inspection trong `buildImageToolProtocol()` bằng `modelSupportsVision(chatModel)` (không gửi cho text-only models).
- [x] **Bước 6 — Part B Stream Engines**:
  - Cập nhật `src/app/api/chat-stream/streaming/openuncensored-stream.ts` và `src/app/api/chat-stream/streaming/venice-stream.ts` (synthetic `role: "user"` visual message sau `role: "tool"` khi `!isCancelled && !ac.signal.aborted`, pre-token HTTP 400 fallback, reset `pendingToolVisionMsg = null` sau khi API thành công và đầu pha tool-execution mỗi vòng).
  - Export `isAnthropicImageMime` ở `src/app/api/chat-stream/streaming/anthropic-message-mapper.ts` và cập nhật `src/app/api/chat-stream/streaming/anthropic-stream.ts` (mở rộng `runTool` tại `src/app/api/chat-stream/streaming/anthropic-stream.ts:232` sang `Promise<ChatToolExecutionResult>`, multimodal `tool_result`, pre-token HTTP 400 fallback và reset `pendingFallbackToolResultMsg = null` sau khi request thành công + đầu pha tool-execution).
  - Cập nhật `src/app/api/chat-stream/streaming/thought-signatures.ts` và `src/app/api/chat-stream/streaming/gemini-stream.ts` (multimodal `functionResponse.parts` cục bộ theo vòng + pre-token HTTP 400 fallback gỡ `parts`).
- [x] **Bước 7 — Co-Located Unit Tests**: Tạo `src/app/api/chat-stream/generatedImageVision.server.test.ts` và cập nhật toàn bộ 9 test files đã liệt kê ở Mục 5.
- [x] **Bước 8 — Verification & Changelog**: Chạy toàn bộ cổng kiểm chứng (`npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`), xác minh `tests/architecture/fitness.test.ts` (`AF-01..AF-07`), và cập nhật `docs/CHANGELOG.md` (`<= 900` bytes, tổng `< 35,000` bytes).

#### Test Contract

| ID         | Target                                          | Input / Scenario                                                                                                                                                                                                                                     | Expected Output / Behavior                                                                                                                                                                               | Failure / Boundary Mode                                                                                                                                                                                                                                                      |
| ---------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-GV-01` | `isOwnedGeneratedImageStoragePath`              | Valid `${userId}/${convId}/gen-1.webp`, `${userId}/${convId}/edit-multi-abc.png`, & branched `${userId}/${parentConvId}/gen-2.png`                                                                                                                   | `true`                                                                                                                                                                                                   | Rejects foreign userId, `..`, `%2e`, `\`, `?`, `#`, control chars, 2 or 4 segments, `> 500` chars, temp/non-output prefixes (`ref-`, `base-`, `mask-`, `markup-`, `src-`, `svg-`, `layer-`), and non-raster extensions -> `false`                                            |
| `TC-GV-02` | `injectHistoricalGeneratedImages`               | Vision model `MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED` (`"deepseek-v4.1-flash-1214-uncensored-thinking"`, `src/lib/utils/constants.ts:30`), 5 generated images in history (WebP + PNG)                                                               | Downloads only 3 newest in parallel, validates magic bytes, prepends onto respective next `role: "user"` turns in chronological order                                                                    | Skips corrupt/non-image/SVG/404/`> 5 MB` blobs without throwing; stops when `12 MB` total cap reached                                                                                                                                                                        |
| `TC-GV-03` | `injectHistoricalGeneratedImages`               | Text-only models (`kimi-k3.1-pro-uncensored`, `mimo-v2.6-flash-uncensored-thinking`, `z-ai/glm-5.2`, `glm-5.3-uncensored`, `openai/gpt-oss-120b`, `strata-local`)                                                                                    | Returns `{ injectedCount: 0 }`; **0** Supabase Storage calls                                                                                                                                             | Never mutates `contents`                                                                                                                                                                                                                                                     |
| `TC-GV-04` | `contextBuilder.ts`                             | Assistant turns with (a) `meta.generatedImages[]` (2 items), (b) `meta.attachment` + `meta.originalOptions.model` (`POST /api/generate-image` / `edit-image`), (c) user turn with forged `meta.generatedImages`                                      | `contentsMeta` contains deduplicated refs for (a) & (b) (with `model` resolved from `meta.originalOptions.model`), omits for (c); text summary `[Generated image(s): ...]` preserved                     | Empty/malformed `meta` safely omitted without breaking existing `contentsMeta` shape                                                                                                                                                                                         |
| `TC-GV-05` | `attachmentProcessor.ts`                        | (a) `listFiles()` returns `[]`, (b) `listFiles()` throws DB error — both with vision model + historical `generatedImages` in `contentsMeta`                                                                                                          | Both cases still inject generated images onto next `user` turn (case b logs `warn` and continues with `fileRows = []`); keeps `sysPrompt` untouched (no user-file guard)                                 | Respects shared `MAX_IMAGES = 30` with user-uploaded images                                                                                                                                                                                                                  |
| `TC-GV-06` | `chatTools.server.ts`                           | `executeGenerateImageTool` with `lustify-v8` (WebP) & `buildImageToolProtocol()` under `"deepseek-v4.1-flash-1214-uncensored-thinking"` vs text-only (`"kimi-k3.1-pro-uncensored"`, `"mimo-v2.6-flash-uncensored-thinking"`, `"glm-5.3-uncensored"`) | Returns `inlineImages: [{ mimeType: "image/webp", dataBase64, ... }]` and includes visual-inspection bullet for DeepSeek; `inlineImages: undefined` and NO visual-inspection bullet for text-only models | Omits `inlineImages` if buffer `> 5 MB` or magic bytes invalid while still uploading/emitting `generatedImage` SSE                                                                                                                                                           |
| `TC-GV-07` | `openuncensored-stream.ts` & `venice-stream.ts` | Round 0 calls `generate_image` (single & parallel 2 calls) returning `inlineImages`; plus multi-round sequence (Round 0 image -> Round 1 succeeds & calls text tool -> Round 2 throws HTTP 400)                                                      | Round 1 `messages` has `assistant(reasoning_content, tool_calls)` -> all `role: "tool"` -> ONE synthetic `role: "user"` with `data:image/webp;base64,...`                                                | On Round 1 HTTP 400: splices ONLY synthetic `user` visual message and retries Round 1 once cleanly; on Round 2 HTTP 400 after Round 1 succeeded: does NOT splice Round 0's accepted visual message (stale fallback cleared); text-only model or aborted stream never injects |
| `TC-GV-08` | `anthropic-stream.ts`                           | Round 0 calls `generate_image` returning `image/webp` `inlineImages`; plus multi-round sequence (Round 0 image -> Round 1 succeeds & calls `get_current_time` -> Round 2 throws HTTP 400)                                                            | Round 1 `tool_result.content` is `[{ type: "text", ... }, { type: "image", source: { type: "base64", media_type: "image/webp", data } }]`                                                                | On Round 1 HTTP 400: downgrades `tool_result.content` to plain string and retries once; on Round 2 HTTP 400 after Round 1 succeeded: does NOT overwrite Round 0/1 `tool_result` (stale fallback cleared); `is_error: true` never attaches images                             |
| `TC-GV-09` | `thought-signatures.ts` & `gemini-stream.ts`    | Round 0 `functionCall` returns `inlineImages`                                                                                                                                                                                                        | Round 1 `functionResponse` includes `parts: [{ inlineData: { data, mimeType } }]`                                                                                                                        | On Round 1 HTTP 400 (`status`/`statusCode`/`code`/`error.code === 400`): strips `parts` from `functionResponse` and retries once; errors omit `parts`                                                                                                                        |
| `TC-GV-10` | `openai-stream.ts`                              | `x-ai/grok-4.7` receives historical generated WebP `inlineData` on `role: "user"`                                                                                                                                                                    | Maps to `{ type: "image_url", image_url: { url: "data:image/webp;base64,..." } }`                                                                                                                        | `role: "model"` with `inlineData` still degrades to plain text (`TC-STR-01B`)                                                                                                                                                                                                |

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

1. **Wiring Probes (`WP`)**:
   - `WP-01`: `npx vitest run src/app/api/chat-stream/generatedImageVision.server.test.ts src/app/api/chat-stream/contextBuilder.test.ts src/app/api/chat-stream/attachmentProcessor.test.ts src/app/api/chat-stream/tools/chatTools.server.test.ts --reporter=dot`
   - `WP-02`: `npx vitest run src/app/api/chat-stream/streaming/openuncensored-stream.test.ts src/app/api/chat-stream/streaming/venice-stream.test.ts src/app/api/chat-stream/streaming/anthropic-stream.test.ts src/app/api/chat-stream/streaming/thought-signatures.test.ts src/app/api/chat-stream/streaming/gemini-stream.test.ts src/app/api/chat-stream/streaming/openai-stream.test.ts src/app/api/chat-stream/chatStreamCore.test.ts --reporter=dot`
   - `WP-03`: `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` (xác minh `AF-01..AF-07` = 0 violations, `ALLOWED_CROSS_FEATURE_EDGES.size === 25`).
2. **Negative Probes (`NP`)**:
   - `NP-01 (IDOR / Path Traversal / Temp Prefixes)`: `storagePath` thuộc `victim@example.com/...`, `../`, `%2e%2e`, 4 phân đoạn, hoặc prefix tạm/phi-raster (`ref-`, `base-`, `mask-`, `markup-`, `src-`, `svg-`, `.svg`) bị từ chối trước khi chạm Supabase Storage.
   - `NP-02 (MIME Spoofing & Size Cap)`: Blob giả mạo SVG/HTML gắn nhãn `image/webp` hoặc blob `> 5 MB` bị loại qua magic bytes / `data.size` trước khi nạp base64.
   - `NP-03 (Text-Only Model Isolation)`: Cả Part A, Part B, và `buildImageToolProtocol()` với `kimi-k3.1-pro-uncensored`, `mimo-v2.6-flash-uncensored-thinking`, `z-ai/glm-5.2`, `glm-5.3-uncensored`, `openai/gpt-oss-120b`, `strata-local` tạo ra **0** image block, **0** Storage download, và **không** chèn hướng dẫn visual inspection vào system prompt.
   - `NP-04 (HTTP 400 Resilience & Multi-Round State Hygiene)`: Cả 4 engine (OpenUncensored, Venice, Anthropic, Gemini) gặp HTTP 400 ngay vòng continuation có ảnh đều tự hạ cấp về text-only continuation và hoàn tất stream (`done ok: true`) mà không phát duplicate token; đồng thời lỗi HTTP 400 ở vòng sau (khi vòng trước đã thành công) không bao giờ splice/ghi đè ngược tin nhắn của vòng trước.
   - `NP-05 (Route & Changelog Caps)`: Kiểm tra `src/app/api/chat-stream/route.ts:6` (`maxDuration = 800`), `src/app/api/generate-image/route.ts:48` (`maxDuration = 300`), và `(Get-Item docs/CHANGELOG.md).Length -lt 35000`.
3. **Full Verification Gate (PowerShell 5.1)**:
   - `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa (Adversarial Timelines & Technical Controls)

| #   | Adversarial Timeline                                                                                                                               | Technical Control                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Cross-tenant Storage IDOR / Path Traversal**: Bản ghi `meta` bị thao túng chứa `victim@example.com/conv/gen.png` hoặc `../`.                     | `isOwnedGeneratedImageStoragePath()` kiểm tra chặt `<= 500` chars, chặn `[%\\?#\x00-\x1f\x7f]` & `..` (trước và sau `decodeURIComponent`), ép đúng 3 phân đoạn với `segments[0] === userId` và regex tên file trước khi gọi Storage.                          |
| 2   | **OOM / Payload Bloat trên hội thoại dài hoặc ảnh 4K**: Người dùng tạo 20 ảnh liên tiếp -> vượt RAM serverless hoặc vượt trần 10 MB của Anthropic. | Giới hạn cứng `MAX_HISTORICAL_GENERATED_IMAGES = 3`, `MAX_GENERATED_VISION_IMAGE_BYTES = 5 MB` (check cả `data.size` trước `arrayBuffer()` lẫn `buffer.byteLength`), tổng `MAX_TOTAL_GENERATED_VISION_BYTES = 12 MB`, chia sẻ `MAX_IMAGES = 30`.              |
| 3   | **DeepSeek Thinking / Venice từ chối `role: "user"` sau `role: "tool"` hoặc từ chối WebP trong continuation (HTTP 400)**.                          | Đẩy đủ mọi `role: "tool"` trước khi chèn đúng 1 synthetic `role: "user"` visual message, giữ nguyên `reasoning_content` (`src/app/api/chat-stream/streaming/openuncensored-stream.ts:461`), và bắt pre-token HTTP 400 để splice message ảnh ra + retry 1 lần. |
| 4   | **MIME mismatch (`400 Bad Request`) hoặc SVG/HTML spoofed blob**.                                                                                  | Luôn phát hiện MIME từ magic bytes qua `detectImageMimeFromBytes()` (chỉ cho phép `image/png`, `image/jpeg`, `image/webp`, `image/gif`), không tin `meta.mimeType`.                                                                                           |
| 5   | **Prompt Injection qua chữ vẽ trong ảnh tạo hoặc hiểu nhầm synthetic `user` turn là lệnh mới của người dùng**.                                     | Nhãn text trong cả Part A và Part B đều khai báo rõ ảnh là kết quả thị giác do chính hệ thống/assistant tạo, không phải chỉ thị mới từ người dùng.                                                                                                            |
| 6   | **Storage object đã bị xóa / lỗi mạng khi tải lịch sử**.                                                                                           | Mỗi lượt download chạy độc lập trong `Promise.allSettled`, bắt lỗi từng ảnh, log `coreLogger.warn`, và bỏ qua an toàn mà vẫn giữ text summary `[Generated image(s): ...]`.                                                                                    |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Date**: 2026-12-24
- **Revision Reviewed**: 1
- **Automated Gate**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-chat-vision-for-generated-images.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check**: N/A (Audit Run 1).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                          | Bằng chứng                  | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ---------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `DEFECT`         | `[MAJOR]` | `src/app/api/chat-stream/streaming/anthropic-stream.ts:229-237` (`openuncensored-stream.ts:297-348`, `venice-stream.ts:261-306`)   | `[SRC]` + `[ADV]`           | **(a) Compile break**: `anthropic-stream.ts:232` khai báo return type tường minh `Promise<{ result: string; error?: string }>` cho `runTool`, làm mất `inlineImages` (TS strict sẽ lỗi `TS2339` tại `:471-477` trừ khi đổi sang `Promise<ChatToolExecutionResult>`). **(b) Stale multi-round fallback state**: Cả 3 engine lặp `round = 0..MAX_TOOL_ROUNDS` (`MAX_TOOL_ROUNDS = 2` tại `chatToolTypes.ts:6`), nhưng Mục 6.3 chỉ xóa `pendingToolVisionMsg = null` trong nhánh `catch`, không xóa sau khi `runRoundRequest()` / `ai.beta.messages.create()` thành công. Nếu Round 0 tạo ảnh -> Round 1 thành công rồi gọi tool text-only (`get_current_time` / malformed JSON) -> Round 2 gặp HTTP 400, fallback cũ của Round 0 sẽ bắn sai (splice nhầm message đã được chấp nhận ở Round 0, hoặc trên Anthropic ghi đè `tool_result` Round 1 bằng `tool_use_id` Round 0 gây hỏng hội thoại). Ngoài ra `isHttp400Error(err)` cần kiểm tra đủ `status === 400 \|\| statusCode === 400 \|\| code === 400 \|\| error?.code === 400` để khớp `ApiError` của `@google/genai` (`gemini-stream.ts:660`, `node_modules/@google/genai/dist/genai.d.ts:819-843`). |
| 2   | `DEFECT`         | `[MAJOR]` | `src/app/api/chat-stream/attachmentProcessor.ts:269-278` (`studioPersistence.server.ts:194,278`)                                   | `[SRC]`                     | **(a) `listFiles()` error bypasses Part A**: Mục 5 & Bước 4 chỉ sửa early return `fileRows.length === 0` (`:276-278`) nhưng bỏ sót `catch (e)` tại `:272-275` đang `return` ngay lập tức — mọi lỗi tạm thời của bảng `files` sẽ vô hiệu hóa toàn bộ Part A dù Part A không phụ thuộc bảng `files`. **(b) Filename regex có nguy cơ chặn ảnh `edit-image`**: `studioPersistence.server.ts:194` lưu ảnh chế độ `edit_mask` với tiền tố `edit-multi-<uuid>.<ext>` (không phải `gen-`), nhưng kế hoạch chỉ nêu ví dụ `gen-*` và chưa chốt regex tên file ở Mục 6.2 / `TC-GV-01`, dễ làm rơi toàn bộ ảnh `edit-image` trái Mục 1. **(c) Thiếu fallback `meta.originalOptions?.model`**: `studioPersistence.server.ts:68-78,278` lưu tên model ở `meta.originalOptions.model` (không có `meta.model` top-level), cần khai báo rõ trong `extractGeneratedImageRefs()` của `contextBuilder.ts`.                                                                                                                                                                                                                                                                |
| 3   | `DEFECT`         | `[MAJOR]` | `src/lib/utils/constants.ts:30` (`modelRegistry.ts:668-678`, `chatTools.server.ts:301-319`)                                        | `[SRC]`                     | **(a) Sai Model ID trong Test Contract**: `TC-GV-02` và `TC-GV-06` dùng `"deepseek-v4.1-flash-uncensored-thinking"` (thiếu `-1214-`), trong khi `MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED` là `"deepseek-v4.1-flash-1214-uncensored-thinking"` (`constants.ts:30`). Do `modelSupportsVision()` (`modelRegistry.ts:668-678`) fail-closed nếu không có trong `API_ALLOWED`/`MODEL_ALIASES`, chuỗi sai đó trả `false` và khiến cả 2 test fail ngay lập tức. **(b) Rò rỉ prompt vision sang text-only models**: `buildImageToolProtocol()` (`chatTools.server.ts:301-319`) dùng chung cho cả text-only models có tool `generate_image` (`kimi-k3.1-pro-uncensored`, `mimo-v2.6-flash-uncensored-thinking`, `glm-5.3-uncensored`); dòng hướng dẫn kiểm tra ảnh trực quan bắt buộc phải gate bằng `modelSupportsVision(chatModel)` để không khiến text-only model ảo giác thị giác.                                                                                                                                                                                                                                                                           |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/studioStorageUpload.server.ts:35` (`referenceImageStorage.ts:24`, `conversationBranching.ts:199-214`)  | `[SRC]`                     | Đã xác minh live source: `uploadAndSignAsset()` luôn upload vào bucket `REFERENCE_IMAGE_BUCKET = "attachments"` theo cấu trúc 3 phân đoạn `${userId}/${conversationId}/${prefix}-${uuid}.${ext}`; `branchConversation()` sao chép nguyên `meta` sang nhánh mới cùng `userId`. Kiểm tra `segments.length === 3 && segments[0] === userId` + chống traversal bao phủ đúng conversation branching mà vẫn chặn IDOR xuyên tenant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/studioPersistence.server.ts:127-167` (`openai-stream.ts:183-189`, `anthropic-message-mapper.ts:44-50`) | `[SRC]` + `[ADV]`           | Đã mô phỏng kịch bản batch/upscale lưu nhiều tin nhắn `role: "assistant"` liên tiếp: thuật toán tìm `targetUserIdx = first j > i where role === "user"` rồi gom nhóm theo thứ tự thời gian tăng dần của Mục 6.2 gắn đủ các ảnh lên lượt `user` liền kề sau, tuân thủ giới hạn 3 ảnh / 12 MB và giữ nguyên bất biến không gắn `inlineData` lên `role: "model"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 6   | `RISK_DISMISSED` | `[MINOR]` | `node_modules/@google/genai/dist/genai.d.ts:7346-7406` (`messages.d.ts:1514-1523`, `docs/CHANGELOG.md:1-40`)                       | `[SRC]` + `[CMD]` + `[URL]` | Đã xác minh types thực tế: `@google/genai@3.11.1` hỗ trợ `FunctionResponse.parts?: FunctionResponsePart[]` với `inlineData?: FunctionResponseBlob`; `@anthropic-ai/sdk@0.71.2` hỗ trợ `BetaToolResultBlockParam.content` mảng `[BetaTextBlockParam, BetaImageBlockParam]`; Anthropic Direct API cho phép 10 MB base64 (5 MB raw ≈ 6.67 MB base64 nằm trong ngưỡng an toàn); `docs/CHANGELOG.md` hiện `33,223` bytes (`+ <= 900` < `35,000` bytes); không phát sinh cross-feature edge trong `src/lib/features/**`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: **FAIL (cần sửa Finding #1a & #3a)** — `anthropic-stream.ts:232` cần đổi return type `runTool` thành `Promise<ChatToolExecutionResult>`; `TC-GV-02`/`TC-GV-06` cần dùng đúng `MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED` (`deepseek-v4.1-flash-1214-uncensored-thinking`).
- **S2 (Lifecycle / Concurrency / Multi-Round Fallback)**: **FAIL (cần sửa Finding #1b & #2a)** — Cần chốt rõ invariant xóa `pendingToolVisionMsg = null` / `pendingFallbackToolResultBlocks = null` ngay sau khi request vòng đó thành công và đầu pha tool-execution mỗi vòng, kèm kiểm tra `!isCancelled && !ac.signal.aborted` trước khi push synthetic visual message; trong `attachmentProcessor.ts:272-275`, lỗi `listFiles()` chỉ warn và tiếp tục với `fileRows = []` để không chặn Part A.
- **S3 (DB / Storage)**: **CONDITIONAL PASS (cần sửa Finding #2b & #2c)** — Chốt regex tên file cho `isOwnedGeneratedImageStoragePath()` chấp nhận rõ cả `gen-*` và `edit-multi-*` (cấm prefix tạm `ref-`/`base-`/`mask-`/`markup-`/`src-`/`svg-` và extension ngoài `png|jpg|jpeg|webp|gif`), và đọc fallback `meta.originalOptions?.model` trong `contextBuilder.ts`.
- **S4 (State & Text-Only Isolation)**: **CONDITIONAL PASS (cần sửa Finding #3b)** — Gate câu hướng dẫn visual inspection trong `buildImageToolProtocol()` bằng `modelSupportsVision(chatModel)`; phần còn lại của Part A/B và `injectHistoricalGeneratedImages()` lazy-call `getSupabaseAdmin()` sau early guards đều sạch.
- **S5 (Security)**: **PASS** — Ownership `segments[0] === userId`, chống path traversal, magic-byte MIME validation (`detectImageMimeFromBytes`), byte cap 5 MB/ảnh & 12 MB/request, và nhãn anti-prompt-injection đều chặt chẽ.
- **S6 (Caps & Plan Scope Guard)**: **PASS** — Đủ 23 file `[NEW]`/`[MODIFY]` (không thiếu caller/test nào), `maxDuration` giữ nguyên (`800` / `300`), `ALLOWED_CROSS_FEATURE_EDGES.size === 25`, `docs/CHANGELOG.md` dưới ngưỡng `35,000` bytes.

#### Yêu Cầu Chỉnh Sửa Cho Revision 2

1. Cập nhật Mục 6.3 & Bước 6 cho `anthropic-stream.ts`, `openuncensored-stream.ts`, `venice-stream.ts`, và `gemini-stream.ts`:
   - Mở rộng return type của `runTool` (`anthropic-stream.ts:232`) sang `Promise<ChatToolExecutionResult>`.
   - Quy định rõ việc reset `pendingToolVisionMsg = null` / `pendingFallbackToolResultBlocks = null` ngay sau khi lời gọi API đầu vòng thành công và đầu pha thực thi tool mỗi vòng; không push visual message nếu `isCancelled || ac.signal.aborted`.
   - Quy định rõ `isHttp400Error(err)` kiểm tra `status === 400 || statusCode === 400 || code === 400 || error?.code === 400`.
   - Bổ sung test case multi-round (Round 0 tạo ảnh -> Round 1 thành công + gọi tool text-only -> Round 2 lỗi 400 không splice/corrupt Round 0) vào `TC-GV-07` / `TC-GV-08`.
2. Cập nhật Mục 5, Mục 6.2, Bước 3, Bước 4, và `TC-GV-01`/`TC-GV-05`:
   - Trong `attachmentProcessor.ts:272-275`, log `coreLogger.warn` và tiếp tục với `fileRows = []` khi `listFiles()` throw; chỉ return sớm khi `fileRows.length === 0 && !hasHistoricalGeneratedImages`.
   - Chỉ rõ regex tên file của `isOwnedGeneratedImageStoragePath()` chấp nhận cả `gen-*` và `edit-multi-*` (và từ chối prefix tạm `ref-`/`base-`/`mask-`/`markup-`/`src-`/`svg-` cùng các đuôi ngoài raster image), bổ sung case `edit-multi-*` vào `TC-GV-01`.
   - Chỉ rõ `extractGeneratedImageRefs()` đọc fallback `meta.originalOptions?.model` khi trích từ `meta.attachment.storagePath`.
3. Cập nhật Mục 5, Bước 5, và `TC-GV-02`/`TC-GV-06`:
   - Sửa model ID trong `TC-GV-02` và `TC-GV-06` thành `"deepseek-v4.1-flash-1214-uncensored-thinking"` (`MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED`).
   - Gate dòng hướng dẫn kiểm tra ảnh trong `buildImageToolProtocol()` bằng `modelSupportsVision(chatModel)` và kiểm chứng ở `TC-GV-06`.

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Date**: 2026-12-24
- **Revision Reviewed**: 2
- **Automated Gate**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-chat-vision-for-generated-images.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check (Audit Run 1)**:
  - Finding #1 (`[MAJOR]` — `anthropic-stream.ts:232` return type, multi-round fallback state hygiene, `isHttp400Error` multi-SDK check): **`ĐÃ SỬA`** — Mục 5, Mục 6.2, Mục 6.3, Bước 6, và `TC-GV-07`/`TC-GV-08`/`TC-GV-09`/`NP-04` đã mở rộng `runTool` sang `Promise<ChatToolExecutionResult>`, quy định rõ reset `pendingToolVisionMsg = null` / `pendingFallbackToolResultMsg = null` ngay sau khi request vòng thành công + đầu pha thực thi tool + guard `!isCancelled && !ac.signal.aborted`, và kiểm tra đủ `status`/`statusCode`/`code`/`error?.code === 400`.
  - Finding #2 (`[MAJOR]` — `attachmentProcessor.ts:272-275` `listFiles()` catch bypass, `edit-multi-*` regex, `meta.originalOptions?.model`): **`ĐÃ SỬA`** — Mục 5, Mục 6.2, Bước 2–4, và `TC-GV-01`/`TC-GV-04`/`TC-GV-05` đã sửa nhánh `catch` của `listFiles()` để chỉ warn và tiếp tục với `fileRows = []`, chốt `GENERATED_IMAGE_FILENAME_REGEX = /^(?:gen|edit-multi)-[A-Za-z0-9_-]+\.(?:png|jpg|jpeg|webp|gif)$/i`, và đọc fallback `meta.originalOptions?.model`.
  - Finding #3 (`[MAJOR]` — Sai DeepSeek model ID ở `TC-GV-02`/`TC-GV-06` & vision-gating `buildImageToolProtocol()`): **`ĐÃ SỬA`** — `TC-GV-02` và `TC-GV-06` đã dùng đúng `"deepseek-v4.1-flash-1214-uncensored-thinking"` (`MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED`); dòng visual inspection trong `buildImageToolProtocol()` đã được gate bằng `modelSupportsVision(chatModel)` và kiểm chứng ở `TC-GV-06`/`NP-03`.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                    | Bằng chứng        | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ---------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/streaming/anthropic-stream.ts:229-237` (`openuncensored-stream.ts:297-348`, `venice-stream.ts:261-306`, `gemini-stream.ts:571-577`) | `[SRC]` + `[ADV]` | Đã xác minh cơ chế multi-round fallback state ở Revision 2: `runTool` được mở rộng đúng `Promise<ChatToolExecutionResult>`; `pendingToolVisionMsg` và `pendingFallbackToolResultMsg` (`{ messageIndex, textOnlyBlocks }`) đều được xóa ngay khi lời gọi API vòng thành công và đầu pha tool-execution; `hasMultimodalFnResponse` ở Gemini là biến cục bộ theo vòng; `isHttp400Error` bao phủ cả 3 SDK (`status`/`statusCode`/`code`/`error?.code === 400`). Không còn nguy cơ stale fallback hay lỗi compile TS strict.                                                                                                              |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/studioStorageUpload.server.ts:32` (`studioPersistence.server.ts:118,194,278`, `attachmentProcessor.ts:269-278`)                  | `[SRC]`           | Đã đối chiếu toàn bộ prefix của `uploadAndSignAsset()` trong codebase: `GENERATED_IMAGE_FILENAME_REGEX = /^(?:gen\|edit-multi)-[A-Za-z0-9_-]+\.(?:png\|jpg\|jpeg\|webp\|gif)$/i` khớp 100% ảnh sinh từ `generate_image` (`gen`), `POST /api/generate-image` (`gen`), `upscale` (`gen`), và `edit_mask`/`edit-image-multi` (`edit-multi`), đồng thời chặn sạch file tạm/phi-raster (`ref-`, `base-`, `mask-`, `markup-`, `src-`, `svg-`, `layer-`) và không cho phép dấu `.` trong thân tên file; lỗi `listFiles()` tại `attachmentProcessor.ts:272-275` không còn vô hiệu hóa Part A; `meta.originalOptions?.model` được giữ đầy đủ. |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/utils/constants.ts:30` (`modelRegistry.ts:668-678`, `chatTools.server.ts:301-319`, `docs/CHANGELOG.md:1-40`)                                        | `[SRC]` + `[CMD]` | Đã xác minh `MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED` (`"deepseek-v4.1-flash-1214-uncensored-thinking"`) nằm trong `API_ALLOWED` và trả `modelSupportsVision() === true`; 6 model text-only đều trả `false` và không nhận dòng hướng dẫn visual inspection từ `buildImageToolProtocol()`. `verify-plan.mjs` PASS (0 failures, 0 warnings), đủ 23 file trong Plan Scope Guard.                                                                                                                                                                                                                                                        |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: **PASS** — `runTool` (`anthropic-stream.ts:232`) trả `Promise<ChatToolExecutionResult>`; `ContentMetaEntry` là structural subtype của `StrataContentMeta` và `CreateProviderStreamParams["contentsMeta"]`; không có `any`.
- **S2 (Lifecycle / Concurrency / Multi-Round Fallback)**: **PASS** — Round-scoped fallback state sạch qua tối đa `MAX_TOOL_ROUNDS = 2`; `signal?.aborted` được kiểm tra trước Storage download và trước khi push visual message; lỗi `listFiles()` không chặn Part A.
- **S3 (DB / Storage)**: **PASS** — Bucket `REFERENCE_IMAGE_BUCKET = "attachments"`, 3-segment ownership cho cả conversation branching, `GENERATED_IMAGE_FILENAME_REGEX` bao phủ `gen-*` và `edit-multi-*`, fallback `meta.originalOptions?.model` chính xác.
- **S4 (State & Text-Only Isolation)**: **PASS** — Toàn bộ 6 text-only models bị chặn tại Part A, Part B, và `buildImageToolProtocol()`; `getSupabaseAdmin()` được gọi lazy sau các early guards nên không phá mock của test hiện có.
- **S5 (Security)**: **PASS** — Chống IDOR, path traversal (`..` trước/sau decode), MIME spoofing (`detectImageMimeFromBytes`), byte cap 5 MB/ảnh & 12 MB/request, và prompt injection label.
- **S6 (Caps & Plan Scope Guard)**: **PASS** — Toàn bộ 23 file `[NEW]`/`[MODIFY]` được khai báo đầy đủ, `maxDuration` (`800`/`300`) giữ nguyên, `ALLOWED_CROSS_FEATURE_EDGES.size === 25`, `docs/CHANGELOG.md` dưới `35,000` bytes.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Date**: 2026-12-24
- **Revision Reviewed**: 2
- **Automated Gates**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-24-chat-vision-for-generated-images.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR 3 findings with valid file:line`.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` ➔ `ALL DOCUMENTATION VERIFICATION CHECKS PASSED` (`docs/CHANGELOG.md`: `33,223` / `35,000` bytes, còn `1,777` bytes trống).
- **Prior Findings Check (Audit Runs 1–2)**:
  - Audit Run 1 Finding #1 (`[MAJOR]` — `anthropic-stream.ts:232` return type, multi-round fallback hygiene, `isHttp400Error`): **`ĐÃ SỬA`** (đã đối chiếu độc lập với live source).
  - Audit Run 1 Finding #2 (`[MAJOR]` — `attachmentProcessor.ts:272-275` `listFiles()` catch, `edit-multi-*` regex, `meta.originalOptions?.model`): **`ĐÃ SỬA`** (đã đối chiếu độc lập với toàn bộ `uploadAndSignAsset` callers).
  - Audit Run 1 Finding #3 (`[MAJOR]` — `MODEL_IDS.DEEPSEEK_V41_FLASH_UNCENSORED` & vision-gating `buildImageToolProtocol()`): **`ĐÃ SỬA`** (đã đối chiếu độc lập với `constants.ts:30` & `modelRegistry.ts:671-696`).

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                                                                                                                                                                                                                                                                  | Bằng chứng                  | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ---------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/streaming/thought-signatures.ts:18-45` (`contextBuilder.ts:99-145`, `attachmentProcessor.ts:272-278`)                                                                                                                                                                             | `[SRC]` + `[ADV]`           | Đã xác minh độc lập rằng `mapMessages()` ánh xạ 1-1 tuyệt đối (không lọc/gộp phần tử), nên chỉ số giữa `contents[i]` và `contentsMeta[i]` luôn đồng bộ; nhánh `catch` của `listFiles()` (`:272-275`) sau khi sửa chỉ warn và tiếp tục với `fileRows = []`; mọi lượt `assistant` không có lượt `user` phía sau được bỏ qua an toàn; `modelSupportsVision()` (`modelRegistry.ts:671-686`) chặn hoàn toàn 6 model text-only (0 Storage download).                                                                                                                                                                                                                                                            |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/studioStorageUpload.server.ts:20-66` (`studioPersistence.server.ts:88,118,194,213,242`, `chatTools.server.ts:581`)                                                                                                                                                             | `[SRC]` + `[CMD]`           | Đã `git grep` toàn bộ `prefix:` và `storage.from(` trên `src/`: mọi ảnh tạo/chỉnh sửa/upscale hợp lệ đều upload vào bucket `"attachments"` với tiền tố duy nhất `gen` hoặc `edit-multi`. `GENERATED_IMAGE_FILENAME_REGEX` (`/^(?:gen\|edit-multi)-[A-Za-z0-9_-]+\.(?:png\|jpg\|jpeg\|webp\|gif)$/i`) + kiểm tra 3 phân đoạn `segments[0] === userId` + chặn `[%\\?#\x00-\x1f\x7f]` & `..` + `detectImageMimeFromBytes()` (`mediaMagicBytes.ts:45-96`) + giới hạn `5 MB`/ảnh & `12 MB`/request chặn triệt để IDOR, traversal, MIME spoofing, và OOM.                                                                                                                                                       |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/streaming/gemini-stream.ts:512-577` (`anthropic-stream.ts:232,471-515`, `openuncensored-stream.ts:297-496`, `venice-stream.ts:261-428`, `node_modules/@google/genai/dist/genai.d.ts:7346-7406`, `node_modules/@anthropic-ai/sdk/resources/beta/messages/messages.d.ts:1514-1523`) | `[SRC]` + `[CMD]` + `[ADV]` | Đã đối chiếu độc lập cả 4 stream engine & type definitions thực tế trong `node_modules`: `@google/genai@3.11.1` hỗ trợ `FunctionResponse.parts?: FunctionResponsePart[]` (`inlineData`), `@anthropic-ai/sdk@0.71.2` hỗ trợ `BetaToolResultBlockParam.content` mảng `[text, image]`; trên Gemini `params.acc.toolInvoked = true` (`:512`) ngăn `runStreamWithFallback` chạy lại toàn bộ turn nếu continuation retry vẫn lỗi (tránh double-generate); trên OpenUncensored/Venice/Anthropic, fallback state được xóa ngay sau khi request vòng thành công và đầu pha tool-execution nên miễn nhiễm stale fallback đa vòng; `git grep` toàn repo xác nhận 0 caller/test nằm ngoài 23 file `[NEW]`/`[MODIFY]`. |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/chat-stream/tools/chatTools.server.test.ts:116` (`src/app/api/generate-image/route.ts:51`, `tests/architecture/fitness.test.ts:204`)                                                                                                                                                          | `[SRC]` + `[CMD]`           | Ghi chú triển khai nhỏ (không chặn duyệt): (a) `chatTools.server.test.ts:116` hiện mock `mockRunVenice` bằng chuỗi base64 PNG (`"iVBORw0KGgo="`) gán nhãn `"image/webp"` — khi viết `TC-GV-06`, cần truyền magic bytes RIFF/WEBP thực tế để `detectImageMimeFromBytes()` trả `"image/webp"`; (b) `export const maxDuration = 300` nằm tại `src/app/api/generate-image/route.ts:51` (kế hoạch ghi `:48`, không ảnh hưởng phạm vi thực thi vì file không bị sửa); `ALLOWED_CROSS_FEATURE_EDGES.size === 25` (`fitness.test.ts:204`) và `chat-stream/route.ts:6` (`maxDuration = 800`) được bảo toàn nguyên vẹn.                                                                                             |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: **PASS** — Toàn bộ type contracts (`ChatToolExecutionResult`, `ContentMetaEntry`, `runTool` tại `anthropic-stream.ts:232`, `FunctionResponse.parts`, `BetaToolResultBlockParam.content`) khớp live codebase và installed SDKs dưới TS strict, không có `any`.
- **S2 (Lifecycle / Concurrency / Multi-Round Fallback)**: **PASS** — Đã kiểm chứng luồng Round 0 ➔ Round 1 ➔ Round 2 trên cả 4 engine (reset fallback state sau request thành công & đầu pha tool-execution, abort guard `!isCancelled && !ac.signal.aborted`, Gemini `toolInvoked` chặn double-generation), và nhánh `catch` của `listFiles()` không chặn Part A.
- **S3 (DB / Storage)**: **PASS** — Toàn bộ prefix upload (`gen`, `edit-multi`) trên bucket `"attachments"`, conversation branching (`userId` ownership across `sourceConversationId`), và fallback `meta.originalOptions?.model` đã được xác minh trực tiếp trên source.
- **S4 (State & Text-Only Isolation)**: **PASS** — Cả 6 model text-only đều bị gate ở Part A (`modelSupportsVision`), Part B (`chatTools.server.ts`, `openuncensored-stream.ts`, `venice-stream.ts`), và `buildImageToolProtocol()`; `mapMessages()` bảo toàn ánh xạ 1-1 chỉ số `contents`/`contentsMeta`; `getSupabaseAdmin()` lazy-call không phá mock test hiện có.
- **S5 (Security)**: **PASS** — Chống IDOR xuyên tenant, path traversal (`..` trước/sau decode, chặn `%`/`\`/`?`/`#`/control chars), MIME spoofing (`detectImageMimeFromBytes`), byte/count caps (`3` ảnh, `5 MB`/ảnh, `12 MB`/request), và prompt injection framing đều đầy đủ.
- **S6 (Caps & Plan Scope Guard)**: **PASS** — Đầy đủ 23 file `[NEW]`/`[MODIFY]` (0 caller/test bị sót qua `git grep`), không sửa `maxDuration` (`800` / `300`), `ALLOWED_CROSS_FEATURE_EDGES.size === 25` giữ nguyên, `docs/CHANGELOG.md` còn `1,777` bytes dưới trần `35,000` bytes.

[PLAN_APPROVED]
