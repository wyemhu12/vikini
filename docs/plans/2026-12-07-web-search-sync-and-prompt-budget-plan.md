# Implementation Plan: System Prompt Budget (50K Cloud / 12K Strata Local), XML-Safe Truncation & Bidirectional Web Search / Always Search Sync

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini-4-argon])
- **Date**: 2026-12-07
- **Revision**: 1
- **Status**: Completed
- **CRITIC_REQUIRED**: no (chỉ chạm ứng dụng `src/lib/features/chat/`, `src/lib/utils/constants.ts`, `src/app/api/chat-stream/`, `src/app/features/chat/components/`, và tài liệu `docs/`; không chạm `*.server.ts`, auth, `proxy.ts`/`middleware.ts`, `next.config.ts`, `.agents/**`, `.husky/**`, hay SQL migrations theo `scripts/verify-plan.mjs:206-232`)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Triển khai đồng bộ 2 yêu cầu đã được Product Manager phê duyệt cho hệ thống Chat thường (`/api/chat-stream` & Composer UI):

1. **Nâng ngân sách System Prompt (GEM + Persona) theo tầng mô hình & sửa lỗi cắt gọt XML**:
   - Nâng trần ngân sách System Prompt lên **50,000 ký tự cho toàn bộ model cloud** (khớp trần lưu trữ `50,000` ký tự của GEM/Persona tại `src/app/api/gems/validators.ts:8-9` và `src/app/api/personas/validators.ts:23`) và áp **giới hạn an toàn riêng `12,000` ký tự cho Strata Local** (`MODEL_IDS.STRATA_LOCAL` / `strata-local`) nhằm bảo vệ cửa sổ ngữ cảnh 32K (`promptBudgetTokens = 15,864` ở mức `thinkingLevel = "high"`) và giữ ổn định tiền tố KV-cache.
   - Tách pure domain module `src/lib/features/chat/systemPromptBudget.ts` xử lý cắt gọt an toàn XML cho đủ 3 trường hợp (GEM + Persona, chỉ GEM, chỉ Persona) mà **không bao giờ** cắt đứt thẻ đóng `</task_instructions>` hoặc `</style_preferences>`, không cắt đôi cặp UTF-16 surrogate, đảm bảo chặt bất biến `sysPrompt.length <= maxChars`, và ghi log `[PROMPT BUDGET]` chính xác tầng (`cloud` / `local`) cùng phần bị cắt (`persona` / `gem` / `both`).
2. **Đồng bộ 2 chiều "Tìm web" (`webSearchEnabled`) ↔ "Luôn tìm kiếm" (`alwaysSearch`), hiển thị có điều kiện trên UI & thực thi thật ở Backend Gemini**:
   - **UI Desktop & Mobile**: Chỉ hiển thị chip/dòng `"Luôn tìm kiếm"` khi `canAlwaysSearch(currentModel) && webSearchEnabled === true` trên cả `ComposerLeadingControls.tsx` và `ComposerOptionsSheet.tsx`; cập nhật `countActiveComposerOptions()` không đếm `alwaysSearch` khi `webSearchEnabled === false`.
   - **Client Hook (`useWebSearchPreference.ts`)**: Đồng bộ 2 chiều thuần React 19 StrictMode (loại bỏ hoàn toàn side effect và `setState` chéo bên trong updater callback): tắt `webSearchEnabled` tự tắt `alwaysSearch` (`state`, `localStorage["vikini.alwaysSearch"] = "0"`, cookie `alwaysSearch=0`); bật `alwaysSearch` tự bật `webSearchEnabled`; khi mount, tự chuẩn hóa trạng thái lưu trữ mâu thuẫn (`webSearchEnabled === false` nhưng `alwaysSearch === true`) về `false` và ghi đè sạch storage/cookie.
   - **Backend (`contextBuilder.ts` & `chatStreamCore.ts`)**:
     - Sửa `getWebSearchConfig()` trả về `{ enableWebSearch, alwaysSearch, WEB_SEARCH_AVAILABLE }` với bất biến chặt: `cookieWeb === "0"` hoặc `!webSearchAllowed` hoặc `!WEB_SEARCH_AVAILABLE` khóa cả `enableWebSearch = false` lẫn `alwaysSearch = false` (chặn cookie cũ `alwaysSearch=1` đè bật ngược lại tìm web).
     - Thực thi thật `alwaysSearch` cho riêng **Gemini Native** (`createGeminiStream`) bằng cách nối chỉ dẫn hệ thống bắt buộc `[ALWAYS SEARCH PROTOCOL]` vào `effectiveSysPrompt` sau bước ngân sách (không bị trần `50,000` cắt mất, không rò rỉ sang Claude/DeepSeek/Grok/GLM/Groq/Strata Local, không làm sai lệch `gemMeta.systemInstructionChars`, và tách biệt hoàn toàn khóa `getOrCreateCompositeCache`).

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** thay đổi cơ chế không cắt giới hạn của Novelcrafter Studio (`src/lib/features/novelcrafter/promptBuilder.ts:88-117`) — chỉ cập nhật dòng comment lỗi thời tại dòng `:86`.
- **KHÔNG** sửa đổi `googleSearchRetrieval` / `dynamicRetrievalConfig` (API cũ Gemini 1.5 gây lỗi HTTP 400 trên Gemini 3/4) và **KHÔNG** bật `alwaysSearch` cho các provider ngoài Gemini (`Claude`, `DeepSeek`, `Grok`, `GLM`, `Groq`, `Strata Local`).
- **KHÔNG** thay đổi chữ ký SSE wire protocol `event: meta` (`type: "webSearch"`) hay các bảng/schema Supabase, không chạy SQL migration.
- **KHÔNG** thêm/đổi text song ngữ trong `src/lib/utils/translations/{vi,en}.ts` (toàn bộ khóa `webSearchToggle`, `webSearchDesc`, `alwaysSearch`, `alwaysSearchDesc`, `alwaysSearchTooltip` đã khớp ngữ nghĩa thực tế tại `src/lib/utils/translations/vi.ts:144-145,171-173` và `src/lib/utils/translations/en.ts:137-138,164-166`).
- **KHÔNG** tái cấu trúc các hàm không liên quan trong `chatStreamCore.ts` ngoài `buildSystemPrompt`, luồng `getWebSearchConfig`, và nhánh `createGeminiStream`.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Skill đã đọc (`read_file`)        | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                                                                                                 |
| :------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/rules/02-quality.md`                | Áp dụng Pre-Work Protocol, Post-Change Checklist (Tier 1/2 + Visual QA Gate vì sửa `.tsx`), Test Failure Triage Loại A/B/C, lệnh PowerShell 5.1 dùng `;`, và quy trình `/post-fix` ghi `docs/lessons-learned.md` + `docs/CHANGELOG.md`.                                                                                            |
| `.agents/rules/01-coding.md`                 | Cấm tuyệt đối `any` (dùng `unknown` narrowing), cấm `console.log`, đặt business logic vào `src/lib/features/chat/` với co-located test `*.test.ts`, tập trung hằng số `MAX_SYSTEM_PROMPT_CHARS` tại `src/lib/utils/constants.ts`, giữ hook `<= 350` dòng (`useWebSearchPreference.ts` ~165 dòng) và giảm dòng `chatStreamCore.ts`. |
| `.agents/rules/03-ui.md`                     | Không đổi design token, giữ nguyên `aria-pressed` / `Switch` Radix ARIA semantics cho `ComposerLeadingControls.tsx` và `ComposerOptionsSheet.tsx`, và áp dụng bắt buộc Visual QA Gate qua `node scripts/visual-qa-runner.mjs --script <path>` ở Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light.                            |
| `.agents/skills/streaming-patterns/SKILL.md` | Bảo toàn wire format SSE và vòng đời `ReadableStream` / `AbortSignal` / `onStreamFinally` trong `chatStreamCore.ts` & `gemini-stream.ts`; không sửa format `sendEvent`.                                                                                                                                                            |
| `.agents/skills/api-patterns/SKILL.md`       | Giữ nguyên cấu trúc mỏng Validate → Execute → Respond trong `src/app/api/chat-stream/` và không làm rò rỉ dữ liệu nhạy cảm hay làm hỏng `error()` / `AppError`.                                                                                                                                                                    |
| `.agents/skills/vikini-debug/SKILL.md`       | Chẩn đoán tận gốc 3 lỗi cốt lõi (cắt XML bằng `.slice()` + magic offset `80`, side effect trong React 19 state updater + lệch cookie `web=0&always=1`, và cờ `alwaysSearch` không được backend gửi sang Gemini) trước khi thiết kế giải pháp; áp dụng `/post-fix` ghi bài học vào `docs/lessons-learned.md` & `docs/CHANGELOG.md`. |
| `.agents/skills/vikini-investigate/SKILL.md` | Thực hiện phân tích Blast Radius 3 tầng cho mọi symbol sửa đổi (`STRATA_DEFAULTS`, `getWebSearchConfig`, `useWebSearchPreference`, `countActiveComposerOptions`, `ComposerLeadingControls`, `ComposerOptionsSheet`) kèm dẫn chứng `[SRC]` trực tiếp.                                                                               |
| `docs/contracts.md`                          | Đối chiếu hợp đồng `ChatStreamRequest`, `MetaEventPayload` (`type: "webSearch"` và `type: "gem"`), xác nhận không phá vỡ schema SSE hiện hữu và đồng bộ mô tả hợp đồng prompt budget + web search cookies.                                                                                                                         |
| `docs/lessons-learned.md`                    | Tránh lặp lại lỗi race/sync trong hook đồng bộ (`useUrlSync` lesson), tránh tạo component inline, tránh dùng `any`, và kiểm tra chặt luật `theme-config.test.ts` `TC-13`.                                                                                                                                                          |

---

### 3. Assumptions & Cross-Task Dependencies

#### Giả Định & Dẫn Chứng Mã Nguồn (`[SRC]`)

1. **Giới hạn lưu trữ GEM & Persona hiện hành đã là `50,000` ký tự**:
   - `src/app/api/gems/validators.ts:8-9,20-21` đặt `instruction` / `instructions: z.string().max(50000)`.
   - `src/app/api/personas/validators.ts:22-23,37-38` đặt `userContext: z.string().max(10000)` và `customInstructions: z.string().max(50000)`.
   - Toàn bộ 11 model cloud trong `SELECTABLE_MODELS` (`src/lib/core/modelRegistry.ts:41-198`) có `tokenLimit >= 128,000` (`DeepSeek V3.2 = 128K`, `GPT-OSS 120B = 131K`, `Grok 4.7 = 500K`, `Gemini / Claude / DeepSeek V4 / GLM = 1M–1.05M`), đủ chứa `50,000` ký tự (~14K–20K token tiếng Anh/Việt theo `src/lib/utils/tokenEstimate.ts:18-43`) và vẫn còn tối thiểu `> 100K` token cho lịch sử hội thoại trong `buildMessageContext` (`src/app/api/chat-stream/contextBuilder.ts:54-85`).
2. **Ngân sách an toàn riêng cho Strata Local là `12,000` ký tự cố định theo tầng mô hình**:
   - `STRATA_DEFAULTS.CONTEXT_WINDOW = 32768`, `CTX_SLACK = 8`, `PROMPT_SAFETY_TOKENS = 512` (`src/lib/utils/constants.ts:162-164`).
   - Tại `src/lib/features/local-llm/strataThinking.ts:150-162,223-227`, mức tệ nhất (`thinkingLevel = "high"`, `maxTokens = 16384`) cho `promptBudgetTokens = 15,864` token. Khi `fitStrataPrompt` (`src/lib/features/local-llm/strataContextFit.ts:243,270-295`) rơi vào heuristic fallback `1.25x`, trần an toàn là `floor(15864 / 1.25) = 12,691` token.
   - Với `12,000` ký tự: tiếng Anh ~`3,300` token (×1.25 = `4,125`), tiếng Việt phổ thông ~`4,600` token (×1.25 = `5,750`), thậm chí trường hợp cực biên 100% chữ CJK ~`8,800` token (×1.25 = `11,000 < 15,864`) vẫn không gây `StrataContextOverflowError` (`LOCAL_CONTEXT_OVERFLOW`) ở lượt đầu và chừa ngân sách cho `chartProtocol` + tin nhắn user + lịch sử.
   - Giữ cố định `12,000` ký tự cho `strata-local` (không đổi theo `thinkingLevel`) giúp bảo toàn 100% tiền tố `system` message cho tái sử dụng KV-cache > 90% của Strata (`docs/features.md:374`).
3. **Thứ tự thực thi trong `handleChatStreamCore` đã xác định xong `model` trước `buildSystemPrompt`**:
   - `convContext = await loadOrCreateConversation(...)` (`src/app/api/chat-stream/chatStreamCore.ts:117`) trả `model = normalizeModelForApi(requestedModel)` (`src/app/api/chat-stream/conversationLoader.ts:67`).
   - `const isLocalModel = isStrataLocalModel(model)` chạy tại `src/app/api/chat-stream/chatStreamCore.ts:142`, trước khi `buildSystemPrompt` chạy tại `src/app/api/chat-stream/chatStreamCore.ts:183-192`.
4. **SDK `@google/genai@2.10.0` KHÔNG có trường API ép buộc tìm kiếm cho `googleSearch` trên Gemini 3.5 / 4**:
   - Kiểm chứng trực tiếp tại `node_modules/@google/genai/dist/genai.d.ts:5960-5969`: `interface GoogleSearch` chỉ có `searchTypes`, `blockingConfidence` (Vertex-only), `excludeDomains` (Vertex-only), `timeRangeFilter` — không có `mode` hay `force`.
   - `GoogleSearchRetrieval` (`node_modules/@google/genai/dist/genai.d.ts:6102-6105`) chỉ dùng cho `dynamicRetrievalConfig` đời cũ Gemini 1.5, không tương thích Gemini 3/4.
   - `ToolConfig` (`node_modules/@google/genai/dist/genai.d.ts:12456-12463`) chỉ có `retrievalConfig` (`latLng`, `languageCode` tại `:10950-10955`), `functionCallingConfig` (chỉ áp dụng cho `FunctionDeclaration.name` tại `:4363-4394`), và `includeServerSideToolInvocations?: boolean`.
   - Do đó, phương án chính tắc và an toàn không gây lỗi HTTP 400 cho Gemini 3.5 / 4 là kết hợp tool `{ googleSearch: {} }` + `toolConfig: { includeServerSideToolInvocations: true }` với chỉ dẫn hệ thống `[ALWAYS SEARCH PROTOCOL]` chèn riêng tại `createGeminiStream` (`src/app/api/chat-stream/chatStreamCore.ts:791-855`).
5. **Cô lập Composite Cache tự động khi `alwaysSearch` đổi trạng thái**:
   - `buildCompositeCacheKey()` (`src/lib/core/contextCache.ts:114-120`) băm SHA-256 `config.systemInstruction`. Khi `createGeminiStream` truyền `effectiveSysPrompt` (có hoặc không có `ALWAYS_SEARCH_PROTOCOL`) vào cả `getOrCreateCompositeCache` lẫn `createChatReadableStream`, hai chế độ tự sinh khóa cache khác nhau và không bao giờ dính cache chéo.
6. **Quy tắc kiểm định tĩnh toàn repo (`theme-config.test.ts` `TC-13`)**:
   - `src/lib/config/theme-config.test.ts:453-460,547` bắt buộc mọi hook `use*.ts(x)` trong `src/app/` có số dòng `<= 350`. `useWebSearchPreference.ts` hiện `147` dòng và sau khi cập nhật đạt ~`165` dòng (`<= 350`).

#### Phân Tích Blast Radius (`.agents/skills/vikini-investigate/SKILL.md` §Mode 4)

| Caller                             | `file:line`                                                                                                                                                                                                                                     | Tầng | Cách tham chiếu        | Usage Pattern                                                                           | Compatible?                                                                                                                                   |
| :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--: | :--------------------- | :-------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| `STRATA_DEFAULTS` consumers        | `src/lib/core/strataConfig.ts:84-109`, `src/lib/features/local-llm/strataThinking.ts:209-227`, `src/lib/core/modelRegistry.ts:205-208`, `src/app/api/chat-stream/contextBuilder.ts:75`, `src/app/api/chat-stream/chatStreamCore.ts:210,416-430` |  1   | `static import`        | Đọc các field riêng lẻ của `STRATA_DEFAULTS`                                            | **Yes** (chỉ thêm hằng số `MAX_SYSTEM_PROMPT_CHARS: 12000`, `src/lib/core/strataConfig.test.ts:6-25` không assert keys của `STRATA_DEFAULTS`) |
| `handleChatStreamCore`             | `src/app/api/chat-stream/chatStreamCore.ts:276`                                                                                                                                                                                                 |  1   | `static import`        | Gọi `getWebSearchConfig(cookies, userLimits.features.web_search === true)`              | **Yes** (cập nhật destructure nhận thêm `alwaysSearch`)                                                                                       |
| `POST /api/chat-stream`            | `src/app/api/chat-stream/route.ts:100`                                                                                                                                                                                                          |  2   | `static import`        | Gọi `handleChatStreamCore({ req, userId })`                                             | **Yes** (chữ ký `handleChatStreamCore` không đổi)                                                                                             |
| `contextBuilder.test.ts`           | `src/app/api/chat-stream/contextBuilder.test.ts:2,215,218`                                                                                                                                                                                      |  1   | `static import`        | Kiểm tra `getWebSearchConfig(cookies, false/true).enableWebSearch`                      | **Yes** (thêm assertions cho `alwaysSearch` và ma trận cookie mâu thuẫn)                                                                      |
| `chatStreamCore.test.ts`           | `src/app/api/chat-stream/chatStreamCore.test.ts:101-107,260-291`                                                                                                                                                                                |  1   | `vi.importOriginal`    | Chạy `getWebSearchConfig` thật qua `handleChatStreamCore`                               | **Yes** (mở rộng test cho prompt budget 50K/12K & `ALWAYS_SEARCH_PROTOCOL`)                                                                   |
| `route.test.ts`                    | `src/app/api/chat-stream/route.test.ts:22-24`                                                                                                                                                                                                   |  2   | `mock`                 | Mock `handleChatStreamCore`                                                             | **Yes** (chữ ký giữ nguyên; vẫn chạy lại khi verify)                                                                                          |
| `ChatApp.tsx`                      | `src/app/features/chat/components/ChatApp.tsx:26,84,97,220`                                                                                                                                                                                     |  1   | `static import`        | Gọi `useWebSearchPreference()`, chuyển tiếp `webSearch` vào `buildChatControlsProps`    | **Yes** (return shape giữ nguyên 100%)                                                                                                        |
| `chatControlsProps.ts`             | `src/app/features/chat/components/chatControlsProps.ts:5,14,49-52`                                                                                                                                                                              |  2   | `static import` (type) | Chuyển tiếp `webSearchEnabled`, `toggleWebSearch`, `alwaysSearch`, `toggleAlwaysSearch` | **Yes** (không đổi props interface)                                                                                                           |
| `ChatControls.tsx`                 | `src/app/features/chat/components/ChatControls.tsx:147-152`                                                                                                                                                                                     |  3   | `static import`        | Truyền props xuống `ComposerLeadingControls`                                            | **Yes**                                                                                                                                       |
| `ComposerLeadingControls.test.tsx` | `src/app/features/chat/components/ComposerLeadingControls.test.tsx:5,64,89-172`                                                                                                                                                                 |  1   | `static import`        | `makeProps()` mặc định `webSearchEnabled: true`; test `TC-05..07`                       | **Yes** (bổ sung test ẩn `"Luôn tìm kiếm"` khi `webSearchEnabled: false` và `countActiveComposerOptions` trả `0`)                             |
| `ComposerOptionsSheet.test.tsx`    | `src/app/features/chat/components/ComposerOptionsSheet.test.tsx:5,65,88-133`                                                                                                                                                                    |  1   | `static import`        | `makeProps()` mặc định `webSearchEnabled: true`; test `TC-09..11`                       | **Yes** (bổ sung test ẩn dòng `"Luôn tìm kiếm"` khi `webSearchEnabled: false`)                                                                |
| `tests/e2e/a11y.spec.ts`           | `tests/e2e/a11y.spec.ts:116-127`                                                                                                                                                                                                                |  3   | Playwright E2E         | Mở Mobile Options Sheet trên `/` và chạy axe-core accessible-name                       | **Yes** (không thay đổi ARIA roles/names của các control đang hiển thị)                                                                       |

---

### 4. Bảng Verified Versions

| Thư viện / Công cụ       | Phiên bản trong Repo (`package.json`)                                      | Nguồn xác minh (2026)                                                                                                                   | Ghi chú tương thích                                                                                                                                                                                                                          |
| :----------------------- | :------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next`                   | `^16.4.0` (`package.json:64`)                                              | `[SRC]` `package.json:64`, `[URL]` https://nextjs.org/docs/app/building-your-application/routing/route-handlers                         | App Router `ReadableStream` SSE & đọc cookie từ `req.headers.get("cookie")` tương thích hoàn toàn.                                                                                                                                           |
| `react` / `react-dom`    | `^19.2.3` (`package.json:69-70`)                                           | `[SRC]` `package.json:69`, `[URL]` https://react.dev/reference/react/useState#updating-state-based-on-the-previous-state                | React 19 StrictMode gọi đôi state updater function; nghiêm cấm gọi `setState` khác hoặc `localStorage`/`document.cookie` bên trong updater callback.                                                                                         |
| `@google/genai`          | `^2.10.0` (`package.json:40`, `node_modules/@google/genai/package.json:3`) | `[SRC]` `node_modules/@google/genai/dist/genai.d.ts:5960-5969,12456-12463`, `[URL]` https://ai.google.dev/gemini-api/docs/google-search | `GoogleSearch` & `ToolConfig` không có cờ `force` native; `includeServerSideToolInvocations: true` giữ nguyên cho Gemini 3/4 khi phối hợp `googleSearch` + `functionDeclarations`; ép buộc luôn tìm qua directive trong `systemInstruction`. |
| `vitest`                 | `^4.1.12` (`package.json:118`)                                             | `[SRC]` `vitest.config.ts:8-11`                                                                                                         | Chạy mặc định trên `happy-dom` (`document.cookie` & `localStorage` khả dụng sẵn cho hook tests).                                                                                                                                             |
| `@testing-library/react` | `^16.3.1` (`package.json:89`)                                              | `[SRC]` `package.json:89`, `[URL]` https://testing-library.com/docs/react-testing-library/api/#renderhook                               | Hỗ trợ built-in `renderHook` + `act` cho React 19 (đã dùng chuẩn tại `src/app/features/chat/components/hooks/useChatAttachments.test.ts:2`).                                                                                                 |
| `typescript`             | `^5.9.3` (`package.json:116`)                                              | `[SRC]` `package.json:116`                                                                                                              | `strict: true`, `noEmit: true` (`npm run type-check`).                                                                                                                                                                                       |
| `zod`                    | `^4.2.1` (`package.json:80`)                                               | `[SRC]` `package.json:80`                                                                                                               | Giữ nguyên `.issues[0]` trong `src/app/api/chat-stream/chatStreamCore.ts:87` và `max(50000)` trong GEM/Persona validators.                                                                                                                   |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

- [NEW] `src/lib/features/chat/systemPromptBudget.ts` — Pure domain module định nghĩa `MAX_CLOUD_SYSTEM_PROMPT_CHARS = 50_000`, `MAX_LOCAL_SYSTEM_PROMPT_CHARS = STRATA_DEFAULTS.MAX_SYSTEM_PROMPT_CHARS`, `resolveSystemPromptBudget(model)`, và `composeSystemPromptWithBudget({ gemPrompt, personaPrompt, maxChars })` với thuật toán cắt gọt XML-safe + UTF-16 surrogate-safe + `truncatedTarget`.
- [NEW] `src/lib/features/chat/systemPromptBudget.test.ts` — Unit tests co-located kiểm chứng toàn bộ biên cloud 50K vs Strata Local 12K, cả 3 tổ hợp GEM/Persona, bảo toàn thẻ đóng XML, bảo toàn surrogate pair, và bất biến độ dài.
- [MODIFY] `src/lib/utils/constants.ts` — Bổ sung `MAX_SYSTEM_PROMPT_CHARS: 12000` vào `STRATA_DEFAULTS` (SSOT hằng số cho Strata Local).
- [MODIFY] `src/app/api/chat-stream/contextBuilder.ts` — Export `ALWAYS_SEARCH_PROTOCOL` và `WebSearchConfig`; cập nhật `getWebSearchConfig()` trả `{ enableWebSearch, alwaysSearch, WEB_SEARCH_AVAILABLE }` với bất biến `cookieWeb === "0"` / `!webSearchAllowed` / `!WEB_SEARCH_AVAILABLE` khóa chặt cả hai cờ về `false`.
- [MODIFY] `src/app/api/chat-stream/contextBuilder.test.ts` — Bổ sung test ma trận đầy đủ cho `getWebSearchConfig()` (bao gồm Negative Probe `webSearchEnabled=0; alwaysSearch=1`, `WEB_SEARCH_ENABLED=false`, rank denied, và các tổ hợp hợp lệ).
- [MODIFY] `src/app/api/chat-stream/chatStreamCore.ts` — Bỏ `MAX_SYSTEM_PROMPT_CHARS = 12000` cũ và `.slice()` thô; gọi `resolveSystemPromptBudget(model)` + `composeSystemPromptWithBudget()` trong `buildSystemPrompt()` kèm log `[PROMPT BUDGET]` chính xác; truyền `alwaysSearch` từ `getWebSearchConfig()` vào `createProviderStream` → `createGeminiStream` để chèn `ALWAYS_SEARCH_PROTOCOL` riêng cho Gemini Native (trước cả `getOrCreateCompositeCache` lẫn `createChatReadableStream`).
- [MODIFY] `src/app/api/chat-stream/chatStreamCore.test.ts` — Bổ sung integration tests cho ngân sách 50K cloud vs 12K Strata Local, bảo toàn XML & log `[PROMPT BUDGET]`, chèn `ALWAYS_SEARCH_PROTOCOL` riêng cho Gemini Native + cache key isolation, và Negative Probes (stale cookie `web=0&always=1`, non-Gemini providers, rank gate denied).
- [MODIFY] `src/app/features/chat/components/hooks/useWebSearchPreference.ts` — Tái viết luồng đồng bộ 2 chiều thuần React 19 StrictMode bằng ref đồng bộ + value setter (không còn side effect / `setState` chéo trong updater), tự chuẩn hóa trạng thái lưu trữ mâu thuẫn khi mount (`web=false && always=true` → xóa `always=0` trên state, `localStorage`, và cookie).
- [NEW] `src/app/features/chat/components/hooks/useWebSearchPreference.test.ts` — Unit tests co-located với `renderHook` + `act` + `<React.StrictMode>` kiểm chứng mount normalization, fallback cookie, đồng bộ 2 chiều, toggle liên tiếp cùng tick, lỗi `localStorage`, và `applyServerMeta`/`serverHint`.
- [MODIFY] `src/app/features/chat/components/ComposerLeadingControls.tsx` — Chỉ hiển thị chip `"Luôn tìm kiếm"` khi `canAlwaysSearch(currentModel) && props.webSearchEnabled`; cập nhật `countActiveComposerOptions()` để `always` phụ thuộc `web`.
- [MODIFY] `src/app/features/chat/components/ComposerLeadingControls.test.tsx` — Bổ sung test ẩn chip `"Luôn tìm kiếm"` khi `webSearchEnabled: false` trên Gemini và `countActiveComposerOptions` trả `0` khi `webSearchEnabled: false && alwaysSearch: true`.
- [MODIFY] `src/app/features/chat/components/ComposerOptionsSheet.tsx` — Chỉ hiển thị dòng `SwitchRow` `"Luôn tìm kiếm"` khi `canAlwaysSearch(currentModel) && props.webSearchEnabled`.
- [MODIFY] `src/app/features/chat/components/ComposerOptionsSheet.test.tsx` — Bổ sung test ẩn dòng `"Luôn tìm kiếm"` khi `webSearchEnabled: false` trên Gemini và hiển thị lại khi `webSearchEnabled: true`.
- [MODIFY] `src/lib/features/novelcrafter/promptBuilder.ts` — Đồng bộ comment dòng `:86` từ `12,000-character chat truncation limit` sang `50,000-char cloud / 12,000-char local Strata chat truncation limit`.
- [MODIFY] `docs/contracts.md` — Cập nhật đặc tả System Prompt Budget (cloud 50K / local 12K, XML-safe) và hợp đồng đồng bộ Web Search / Always Search (`webSearchEnabled`, `alwaysSearch`, `ALWAYS_SEARCH_PROTOCOL`).
- [MODIFY] `docs/CHANGELOG.md` — Ghi mục phát hành mới nhất cho 2 thay đổi trên.
- [MODIFY] `docs/lessons-learned.md` — Ghi bài học `/post-fix` về XML-safe prompt budget truncation, React 19 pure state updaters, và kiểm tra nối dây end-to-end cho UI toggle tới backend provider request.
- [MODIFY] `docs/plans/README.md` — Đăng ký kế hoạch này vào bảng Ma Trận Kế Hoạch Triển Khai.

---

### 6. Caller-First Design Sketch

#### 6.1 Domain Module `src/lib/features/chat/systemPromptBudget.ts`

```ts
// Caller-facing API (imported by chatStreamCore.ts and systemPromptBudget.test.ts)
export const MAX_CLOUD_SYSTEM_PROMPT_CHARS = 50_000;
export const MAX_LOCAL_SYSTEM_PROMPT_CHARS = STRATA_DEFAULTS.MAX_SYSTEM_PROMPT_CHARS; // 12_000

export type SystemPromptBudgetTier = "cloud" | "local";
export type TruncatedPromptTarget = "none" | "persona" | "gem" | "both";

export interface SystemPromptBudget {
  maxChars: number;
  tier: SystemPromptBudgetTier;
}

export interface ComposeSystemPromptResult {
  sysPrompt: string;
  truncated: boolean;
  truncatedTarget: TruncatedPromptTarget;
  personaDropped: boolean;
  originalChars: number;
  finalChars: number;
  maxChars: number;
}

export function resolveSystemPromptBudget(model: string): SystemPromptBudget;

export function composeSystemPromptWithBudget(params: {
  gemPrompt: string;
  personaPrompt: string;
  maxChars: number;
}): ComposeSystemPromptResult;
```

**Thuật toán chính xác tính toán overhead XML (loại bỏ magic number `80` bị thiếu 19 ký tự)**:

- `TASK_OPEN = "<task_instructions>\n"` (20), `TASK_CLOSE = "\n</task_instructions>"` (21) ➔ wrapper = `41`.
- `STYLE_OPEN = "<style_preferences>\n"` (20), `STYLE_CLOSE = "\n</style_preferences>"` (21) ➔ wrapper = `41`.
- `BLOCK_SEPARATOR = "\n\n"` (2), `TRUNCATION_MARKER = "\n[...truncated]"` (15), `MIN_PERSONA_BODY_CHARS = 100`.
- `safeSlice(text, maxLen)`: cắt tối đa `maxLen` ký tự và lùi thêm `1` nếu ký tự cuối là UTF-16 high surrogate (`0xD800..0xDBFF`) để không tạo lone surrogate hỏng.
- `truncateXmlBlock(open, body, close, maxBlockChars)`:
  - Nếu `open.length + body.length + close.length <= maxBlockChars`: trả nguyên khối `${open}${body}${close}`.
  - Nếu `maxBlockChars <= open.length + close.length`: trả `""` (không bao giờ xuất XML mở mà thiếu thẻ đóng).
  - Nếu `maxBlockChars > open.length + close.length + TRUNCATION_MARKER.length`: lấy `allowedBody = maxBlockChars - open.length - close.length - TRUNCATION_MARKER.length`, trả `${open}${safeSlice(body, allowedBody)}${TRUNCATION_MARKER}${close}`.
  - Ngược lại (`open+close < maxBlockChars <= open+close+marker`): trả `${open}${safeSlice(body, maxBlockChars - open.length - close.length)}${close}`.
- Phân nhánh khi `fullPrompt.length > maxChars`:
  1. **Có cả GEM và Persona**:
     - Nếu `taskBlock.length <= maxChars`: giữ nguyên `taskBlock`; tính `remainingForStyleBlock = maxChars - taskBlock.length - BLOCK_SEPARATOR.length`; tính `styleBodyCapacity = remainingForStyleBlock - STYLE_OPEN.length - STYLE_CLOSE.length - TRUNCATION_MARKER.length`.
       - Nếu `styleBodyCapacity >= MIN_PERSONA_BODY_CHARS`: nối `${taskBlock}${BLOCK_SEPARATOR}${truncateXmlBlock(STYLE_OPEN, personaPrompt, STYLE_CLOSE, remainingForStyleBlock)}`, đặt `truncatedTarget = "persona"`, `personaDropped = false`.
       - Ngược lại: bỏ Persona, giữ nguyên `taskBlock`, đặt `truncatedTarget = "persona"`, `personaDropped = true`.
     - Nếu `taskBlock.length > maxChars` (riêng GEM đã vượt trần): bỏ Persona và cắt sạch GEM trong cặp thẻ XML bằng `truncateXmlBlock(TASK_OPEN, gemPrompt, TASK_CLOSE, maxChars)`, đặt `truncatedTarget = "both"`, `personaDropped = true`.
  2. **Chỉ có GEM**: `truncateXmlBlock(TASK_OPEN, gemPrompt, TASK_CLOSE, maxChars)`, `truncatedTarget = "gem"`, `personaDropped = false`.
  3. **Chỉ có Persona**: `truncateXmlBlock(STYLE_OPEN, personaPrompt, STYLE_CLOSE, maxChars)`, `truncatedTarget = "persona"`, `personaDropped = false`.

#### 6.2 Call Site tại `chatStreamCore.ts` & `contextBuilder.ts`

```ts
// src/app/api/chat-stream/contextBuilder.ts
export interface WebSearchConfig {
  enableWebSearch: boolean;
  alwaysSearch: boolean;
  WEB_SEARCH_AVAILABLE: boolean;
}

export const ALWAYS_SEARCH_PROTOCOL = `

[ALWAYS SEARCH PROTOCOL]
The user has enabled Always Search mode. When the Google Search tool is available, you MUST invoke Google Search to verify and ground your response with live web information BEFORE answering EVERY user message—do not skip searching based on internal knowledge alone, even for seemingly evergreen or conversational topics. Base your answer on up-to-date search results and cite relevant findings naturally.
`;

export function getWebSearchConfig(
  cookies: Record<string, string>,
  webSearchAllowed: boolean = true
): WebSearchConfig {
  const WEB_SEARCH_AVAILABLE = envFlag(process.env.WEB_SEARCH_ENABLED, false);
  if (!webSearchAllowed || !WEB_SEARCH_AVAILABLE) {
    return { enableWebSearch: false, alwaysSearch: false, WEB_SEARCH_AVAILABLE };
  }
  const cookieWeb = cookies?.webSearchEnabled ?? cookies?.webSearch ?? "";
  const cookieAlways = cookies?.alwaysSearch ?? "";

  // Explicit webSearchEnabled=0 ALWAYS disables both web search and alwaysSearch
  const enableWebSearch = cookieWeb === "0" ? false : true;
  const alwaysSearch = enableWebSearch && cookieAlways === "1";

  return { enableWebSearch, alwaysSearch, WEB_SEARCH_AVAILABLE };
}
```

```ts
// src/app/api/chat-stream/chatStreamCore.ts (call sites)
// 1. Pass effective `model` into buildSystemPrompt:
const { sysPrompt, gemLoadError, ragSources } = await buildSystemPrompt(
  userId,
  conversationId,
  content,
  {
    gemId: conversation?.gemId,
    personaId: conversation?.personaId,
    projectId: conversation?.projectId,
    model,
  }
);

// 2. Read alwaysSearch from getWebSearchConfig and log accurately:
const { enableWebSearch, alwaysSearch, WEB_SEARCH_AVAILABLE } = getWebSearchConfig(
  cookies,
  userLimits.features.web_search === true
);
const cookieAlways = cookies?.alwaysSearch ?? "";
coreLogger.info(
  `[WEB SEARCH] env.WEB_SEARCH_ENABLED=${JSON.stringify(process.env.WEB_SEARCH_ENABLED)} | available=${WEB_SEARCH_AVAILABLE} | enabled=${enableWebSearch} | alwaysSearch=${alwaysSearch} | cookieWeb=${cookieWeb} | cookieAlways=${cookieAlways} | tools=${tools.map((t) => Object.keys(t).join(",")).join("; ")}`
);

// 3. Inside createGeminiStream ONLY (Gemini Native branch):
const enforceAlwaysSearch = Boolean(
  alwaysSearch && model.startsWith("gemini-") && tools.some((t) => "googleSearch" in t)
);
const effectiveSysPrompt = enforceAlwaysSearch
  ? finalSysPromptWithCharts + ALWAYS_SEARCH_PROTOCOL
  : finalSysPromptWithCharts;
// Forward `effectiveSysPrompt` to BOTH getOrCreateCompositeCache AND createChatReadableStream.
```

#### 6.3 Client Hook `useWebSearchPreference.ts` & Conditional UI

```ts
// src/app/features/chat/components/hooks/useWebSearchPreference.ts (StrictMode-pure pattern)
const webSearchRef = useRef(false);
const alwaysSearchRef = useRef(false);

const persistWebSearch = useCallback(
  (enabled: boolean) => {
    try {
      localStorage.setItem("vikini.webSearch", enabled ? "1" : "0");
    } catch {
      // Ignore storage quota / private mode errors
    }
    setCookie("webSearchEnabled", enabled ? "1" : "0");
  },
  [setCookie]
);

const persistAlwaysSearch = useCallback(
  (enabled: boolean) => {
    try {
      localStorage.setItem("vikini.alwaysSearch", enabled ? "1" : "0");
    } catch {
      // Ignore storage quota / private mode errors
    }
    setCookie("alwaysSearch", enabled ? "1" : "0");
  },
  [setCookie]
);

// Mount effect: load webSearch (localStorage -> cookie -> false) and alwaysSearch (localStorage -> cookie -> false).
// Enforce invariant: if (!initialWeb && rawAlways) -> normalize alwaysSearch=false AND persistAlwaysSearch(false).
// Sync refs (webSearchRef.current, alwaysSearchRef.current) alongside state setters.

const toggleWebSearch = useCallback(() => {
  const next = !webSearchRef.current;
  webSearchRef.current = next;
  setWebSearchEnabled(next);
  persistWebSearch(next);

  if (!next) {
    alwaysSearchRef.current = false;
    setAlwaysSearch(false);
    persistAlwaysSearch(false);
  }
}, [persistWebSearch, persistAlwaysSearch]);

const toggleAlwaysSearch = useCallback(() => {
  const next = !alwaysSearchRef.current;
  alwaysSearchRef.current = next;
  setAlwaysSearch(next);
  persistAlwaysSearch(next);

  if (next && !webSearchRef.current) {
    webSearchRef.current = true;
    setWebSearchEnabled(true);
    persistWebSearch(true);
  }
}, [persistWebSearch, persistAlwaysSearch]);
```

```tsx
// ComposerLeadingControls.tsx:
const always = web && canAlwaysSearch(o.currentModel) && o.alwaysSearch; // in countActiveComposerOptions
const showAlwaysSearch = canAlwaysSearch(currentModel) && props.webSearchEnabled;

// ComposerOptionsSheet.tsx:
{
  canAlwaysSearch(currentModel) && props.webSearchEnabled && (
    <SwitchRow
      icon={Search}
      title={t("alwaysSearch")}
      description={t("alwaysSearchDesc")}
      checked={props.alwaysSearch}
      onToggle={props.toggleAlwaysSearch}
    />
  );
}
```

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 — Hằng số & Pure Prompt Budget Engine**:
  - Thêm `MAX_SYSTEM_PROMPT_CHARS: 12000` vào `STRATA_DEFAULTS` trong `src/lib/utils/constants.ts`.
  - Tạo `src/lib/features/chat/systemPromptBudget.ts` với `MAX_CLOUD_SYSTEM_PROMPT_CHARS = 50_000`, `MAX_LOCAL_SYSTEM_PROMPT_CHARS = STRATA_DEFAULTS.MAX_SYSTEM_PROMPT_CHARS`, `resolveSystemPromptBudget(model)`, và `composeSystemPromptWithBudget()`.
  - Tạo co-located test `src/lib/features/chat/systemPromptBudget.test.ts` phủ toàn bộ `TC-PB-01..TC-PB-07` và chạy `npx vitest run src/lib/features/chat/systemPromptBudget.test.ts`.
- [x] **Bước 2 — Backend Web Search Config & Always Search Directive**:
  - Cập nhật `src/app/api/chat-stream/contextBuilder.ts`: export `WebSearchConfig`, `ALWAYS_SEARCH_PROTOCOL`, và nâng cấp `getWebSearchConfig()` theo bảng chân trị mới (khóa `webSearchEnabled=0` đè sạch stale `alwaysSearch=1`).
  - Cập nhật `src/app/api/chat-stream/contextBuilder.test.ts` phủ `TC-WS-01..TC-WS-04` và chạy `npx vitest run src/app/api/chat-stream/contextBuilder.test.ts`.
- [x] **Bước 3 — Tích hợp vào `chatStreamCore.ts` & Integration Tests**:
  - Cập nhật `src/app/api/chat-stream/chatStreamCore.ts`:
    - Xóa `MAX_SYSTEM_PROMPT_CHARS = 12000` cục bộ và đoạn `.slice()` cũ (`src/app/api/chat-stream/chatStreamCore.ts:408,534-563`).
    - Truyền `model` vào `buildSystemPrompt()`, dùng `resolveSystemPromptBudget` + `composeSystemPromptWithBudget`, ghi log `[PROMPT BUDGET]` chính xác tầng & phần bị cắt.
    - Nhận `alwaysSearch` từ `getWebSearchConfig()`, log rõ `alwaysSearch` + `cookieAlways`, truyền `alwaysSearch` qua `createProviderStream` vào riêng `createGeminiStream` để chèn `ALWAYS_SEARCH_PROTOCOL` vào `effectiveSysPrompt` (cả `getOrCreateCompositeCache` lẫn `createChatReadableStream`).
  - Cập nhật `src/app/api/chat-stream/chatStreamCore.test.ts` phủ `TC-CORE-01..TC-CORE-06` và chạy `npx vitest run src/app/api/chat-stream/chatStreamCore.test.ts`.
- [x] **Bước 4 — Sửa Đồng Bộ 2 Chiều Hook `useWebSearchPreference.ts`**:
  - Cập nhật `src/app/features/chat/components/hooks/useWebSearchPreference.ts` với ref đồng bộ + pure value setters (StrictMode-safe), đồng bộ 2 chiều và chuẩn hóa trạng thái mâu thuẫn khi mount.
  - Tạo co-located test `src/app/features/chat/components/hooks/useWebSearchPreference.test.ts` phủ `TC-HOOK-01..TC-HOOK-07` và chạy `npx vitest run src/app/features/chat/components/hooks/useWebSearchPreference.test.ts`.
- [x] **Bước 5 — Ẩn/Hiện Có Điều Kiện "Luôn tìm kiếm" trên Desktop & Mobile UI**:
  - Cập nhật `src/app/features/chat/components/ComposerLeadingControls.tsx` (`countActiveComposerOptions` và `showAlwaysSearch`) và `src/app/features/chat/components/ComposerOptionsSheet.tsx` (dòng `SwitchRow` `"Luôn tìm kiếm"`).
  - Cập nhật `src/app/features/chat/components/ComposerLeadingControls.test.tsx` và `src/app/features/chat/components/ComposerOptionsSheet.test.tsx` phủ `TC-UI-01..TC-UI-03`.
- [x] **Bước 6 — Đồng Bộ Comment & Living Docs (`/post-fix`)**:
  - Cập nhật comment lỗi thời `12,000` tại `src/lib/features/novelcrafter/promptBuilder.ts:86`.
  - Cập nhật `docs/contracts.md`, `docs/CHANGELOG.md`, `docs/lessons-learned.md`, và `docs/plans/README.md`.
- [x] **Bước 7 — Nghiệm Thu Toàn Diện & Visual QA Gate**:
  - Chạy `npm run type-check; npm run lint; npm run test:run` (bao gồm kiểm tra `src/lib/config/theme-config.test.ts` `TC-13` đảm bảo `useWebSearchPreference.ts <= 350` dòng).
  - Thực thi Playwright Visual QA qua `node scripts/visual-qa-runner.mjs --script <scratch-script>` chụp `.png` Desktop (`1440×900`) & Mobile (`375×812`) × Dark/Light ở 3 trạng thái (Web Search OFF → ẩn "Luôn tìm kiếm"; Web Search ON → hiện "Luôn tìm kiếm"; bật cả hai rồi tắt Web Search → ẩn "Luôn tìm kiếm", bật lại Web Search → "Luôn tìm kiếm" ở trạng thái OFF), đọc từng ảnh bằng `read_file` kiểm chứng trực quan không tràn/lệch/lỗi tương phản.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

Mọi test case dưới đây là điều kiện bắt buộc để `@qa` nghiệm thu chống specification gaming. Mọi test hiện có bị lỗi phải được phân loại theo Test Failure Triage Loại A/B/C (cấm xóa/nới lỏng `expect()`).

| ID                  | Thành phần / File test             | Đầu vào (Input)                                                                                                                                                                                                                             | Hành vi & Đầu ra bắt buộc (Expected Output / Invariant)                                                                                                                                                                                                                                        |
| :------------------ | :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-PB-01`          | `systemPromptBudget.test.ts`       | `resolveSystemPromptBudget` với 11 model cloud (`gemini-3.5-flash-lite`, `gemini-4-neon`, `claude-sonnet-5-5`, `deepseek/deepseek-v4.1-flash`, `openai/gpt-oss-120b`, ...) vs `strata-local` (kèm khoảng trắng `" strata-local "`)          | Cloud trả `{ maxChars: 50_000, tier: "cloud" }`; `strata-local` trả `{ maxChars: 12_000, tier: "local" }`.                                                                                                                                                                                     |
| `TC-PB-02`          | `systemPromptBudget.test.ts`       | `gemPrompt = "G".repeat(30_000)`, `personaPrompt = "P".repeat(10_000)`, `maxChars = 50_000`                                                                                                                                                 | `truncated === false`, `truncatedTarget === "none"`, `personaDropped === false`, giữ nguyên 100% cả `<task_instructions>` và `<style_preferences>`, `finalChars === 40_084`.                                                                                                                   |
| `TC-PB-03`          | `systemPromptBudget.test.ts`       | `gemPrompt = "G".repeat(30_000)`, `personaPrompt = "P".repeat(25_000)`, `maxChars = 50_000`                                                                                                                                                 | `truncated === true`, `truncatedTarget === "persona"`, `personaDropped === false`; giữ nguyên 100% `<task_instructions>\n${gemPrompt}\n</task_instructions>`; `<style_preferences>` chứa `\n[...truncated]` và kết thúc chính xác bằng `\n</style_preferences>`; `sysPrompt.length <= 50_000`. |
| `TC-PB-04`          | `systemPromptBudget.test.ts`       | `gemPrompt = "G".repeat(49_850)`, `personaPrompt = "P".repeat(500)`, `maxChars = 50_000` (còn `< 100` ký tự cho thân Persona)                                                                                                               | `truncated === true`, `truncatedTarget === "persona"`, `personaDropped === true`; chỉ giữ `<task_instructions>` nguyên vẹn, KHÔNG có `<style_preferences>`, `sysPrompt.length <= 50_000`.                                                                                                      |
| `TC-PB-05`          | `systemPromptBudget.test.ts`       | `gemPrompt = "G".repeat(15_000)`, `personaPrompt = "P".repeat(1_000)`, `maxChars = 12_000` (Strata Local, riêng GEM đã vượt trần)                                                                                                           | `truncated === true`, `truncatedTarget === "both"`, `personaDropped === true`; bỏ `<style_preferences>`; cắt GEM bên trong `<task_instructions>\n...\n[...truncated]\n</task_instructions>`; `sysPrompt.endsWith("\n</task_instructions>") === true`; `sysPrompt.length <= 12_000`.            |
| `TC-PB-06`          | `systemPromptBudget.test.ts`       | (a) Chỉ GEM `55_000` ký tự (`maxChars = 50_000`); (b) Chỉ Persona `55_000` ký tự (`maxChars = 50_000`)                                                                                                                                      | (a) `truncatedTarget === "gem"`, mở bằng `<task_instructions>\n`, kết bằng `\n[...truncated]\n</task_instructions>`, `length <= 50_000`; (b) `truncatedTarget === "persona"`, mở bằng `<style_preferences>\n`, kết bằng `\n[...truncated]\n</style_preferences>`, `length <= 50_000`.          |
| `TC-PB-07`          | `systemPromptBudget.test.ts`       | Biên chính xác (`taskBlock.length === 50_000` và `50_001`), rỗng (`""`, `""`), ký tự emoji UTF-16 surrogate pair (`"🚀"`) nằm đúng vị trí cắt, và `maxChars = 30` (nhỏ hơn độ dài cặp thẻ XML `41`)                                         | Không cắt khi `=== 50_000`; không tạo lone surrogate (`!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(sysPrompt)`); trả `""` khi `maxChars <= 41` (không bao giờ phát XML mở thiếu thẻ đóng).                                                                                                      |
| `TC-WS-01`          | `contextBuilder.test.ts`           | `WEB_SEARCH_ENABLED="true"`, `webSearchAllowed=true`, `{ webSearchEnabled: "1", alwaysSearch: "1" }` và `{ webSearchEnabled: "1", alwaysSearch: "0" }`                                                                                      | Trả `{ enableWebSearch: true, alwaysSearch: true, WEB_SEARCH_AVAILABLE: true }` và `{ enableWebSearch: true, alwaysSearch: false, WEB_SEARCH_AVAILABLE: true }`.                                                                                                                               |
| `TC-WS-02` (NP-1)   | `contextBuilder.test.ts`           | **Stale cookie mâu thuẫn**: `WEB_SEARCH_ENABLED="true"`, `webSearchAllowed=true`, `{ webSearchEnabled: "0", alwaysSearch: "1" }` (và legacy `{ webSearch: "0", alwaysSearch: "1" }`)                                                        | PHẢI trả `{ enableWebSearch: false, alwaysSearch: false, WEB_SEARCH_AVAILABLE: true }` — `alwaysSearch=1` tuyệt đối KHÔNG được đè bật ngược lại `enableWebSearch`.                                                                                                                             |
| `TC-WS-03` (NP-2)   | `contextBuilder.test.ts`           | (a) `WEB_SEARCH_ENABLED="false"` với `{ webSearchEnabled: "1", alwaysSearch: "1" }`; (b) `WEB_SEARCH_ENABLED="true"`, `webSearchAllowed=false` với `{ webSearchEnabled: "1", alwaysSearch: "1" }`                                           | Cả hai trường hợp PHẢI trả `enableWebSearch: false` và `alwaysSearch: false`.                                                                                                                                                                                                                  |
| `TC-WS-04`          | `contextBuilder.test.ts`           | Cookie chưa đặt `{}` hoặc chỉ `{ alwaysSearch: "1" }` khi `WEB_SEARCH_ENABLED="true"`, `webSearchAllowed=true`                                                                                                                              | `{}` → `{ enableWebSearch: true, alwaysSearch: false, WEB_SEARCH_AVAILABLE: true }`; `{ alwaysSearch: "1" }` → `{ enableWebSearch: true, alwaysSearch: true, WEB_SEARCH_AVAILABLE: true }`.                                                                                                    |
| `TC-CORE-01`        | `chatStreamCore.test.ts`           | Gemini cloud với GEM `35_000` ký tự + Persona `10_000` ký tự                                                                                                                                                                                | Không bị cắt (`coreLogger.warn` không gọi `[PROMPT BUDGET]`), `sysPrompt` truyền xuống `createChatReadableStream` chứa nguyên vẹn cả 2 khối và `gemMeta.systemInstructionChars === 45_084`.                                                                                                    |
| `TC-CORE-02`        | `chatStreamCore.test.ts`           | Strata Local (`strata-local`) với GEM `20_000` ký tự (không có Persona)                                                                                                                                                                     | Cắt tại `12,000` ký tự với thẻ đóng `</task_instructions>` nguyên vẹn, log `[PROMPT BUDGET]` chứa `12000`, `local`, `strata-local`, `truncated GEM` (KHÔNG chứa `"Truncating persona"`).                                                                                                       |
| `TC-CORE-03`        | `chatStreamCore.test.ts`           | Gemini cloud (`gemini-3.5-flash-lite`) với GEM `49_950` ký tự + `cookie: "webSearchEnabled=1; alwaysSearch=1"`                                                                                                                              | `tools` chứa `{ googleSearch: {} }`; cả `getOrCreateCompositeCache.systemInstruction` lẫn `createChatReadableStream.sysPrompt` đều chứa `ALWAYS_SEARCH_PROTOCOL` (không bị trần 50K cắt mất); `gemMeta.systemInstructionChars` KHÔNG cộng độ dài `ALWAYS_SEARCH_PROTOCOL`.                     |
| `TC-CORE-04` (NP-3) | `chatStreamCore.test.ts`           | Gemini cloud với `cookie: "webSearchEnabled=1; alwaysSearch=0"` và `cookie: "webSearchEnabled=0; alwaysSearch=1"`                                                                                                                           | (a) `web=1, always=0`: `tools` có `googleSearch`, `sysPrompt` KHÔNG chứa `ALWAYS_SEARCH_PROTOCOL`; (b) `web=0, always=1`: `enableWebSearch === false`, `tools` KHÔNG có `googleSearch`, `sysPrompt` KHÔNG chứa `ALWAYS_SEARCH_PROTOCOL`.                                                       |
| `TC-CORE-05` (NP-4) | `chatStreamCore.test.ts`           | Non-Gemini models (`claude-sonnet-5-5` Direct Anthropic, `openai/gpt-oss-120b` Groq, `strata-local`) với `cookie: "webSearchEnabled=1; alwaysSearch=1"`                                                                                     | KHÔNG bất kỳ stream nào (`createAnthropicStream`, `createOpenAICompatibleStream`, `createStrataStream`) nhận `ALWAYS_SEARCH_PROTOCOL` trong `sysPrompt`.                                                                                                                                       |
| `TC-CORE-06` (NP-5) | `chatStreamCore.test.ts`           | Gemini cloud với `userLimits.features.web_search = false` và `cookie: "webSearchEnabled=1; alwaysSearch=1"`                                                                                                                                 | `enableWebSearch === false`, `tools` không có `googleSearch`, và `sysPrompt` KHÔNG chứa `ALWAYS_SEARCH_PROTOCOL`.                                                                                                                                                                              |
| `TC-HOOK-01`        | `useWebSearchPreference.test.ts`   | Khởi tạo sạch (không `localStorage`, không cookie)                                                                                                                                                                                          | `webSearchEnabled === false`, `alwaysSearch === false`, không tự ghi đè cookie/localStorage khi user chưa thao tác.                                                                                                                                                                            |
| `TC-HOOK-02`        | `useWebSearchPreference.test.ts`   | Bật `toggleWebSearch()` → bật `toggleAlwaysSearch()` → tắt `toggleWebSearch()`                                                                                                                                                              | Bước 3 chuyển đồng thời `webSearchEnabled === false`, `alwaysSearch === false`, `localStorage["vikini.webSearch"] === "0"`, `localStorage["vikini.alwaysSearch"] === "0"`, `document.cookie` chứa `webSearchEnabled=0` và `alwaysSearch=0`.                                                    |
| `TC-HOOK-03`        | `useWebSearchPreference.test.ts`   | Khi cả hai OFF, gọi `toggleAlwaysSearch()` → gọi lại `toggleAlwaysSearch()`                                                                                                                                                                 | Lần 1 bật đồng thời `alwaysSearch === true` VÀ `webSearchEnabled === true` + ghi đủ `localStorage` & cookie `"1"`; lần 2 chỉ tắt `alwaysSearch === false` và giữ nguyên `webSearchEnabled === true`.                                                                                           |
| `TC-HOOK-04` (NP-6) | `useWebSearchPreference.test.ts`   | Mount với trạng thái mâu thuẫn: (a) `localStorage["vikini.webSearch"] = "0"` & `vikini.alwaysSearch = "1"`; (b) `localStorage` rỗng & cookie `webSearchEnabled=0; alwaysSearch=1`; (c) `localStorage` rỗng & chỉ có cookie `alwaysSearch=1` | Cả 3 trường hợp sau mount đều chuẩn hóa `webSearchEnabled === false`, `alwaysSearch === false`, ghi đè `localStorage["vikini.alwaysSearch"] === "0"` và cookie `alwaysSearch=0`.                                                                                                               |
| `TC-HOOK-05`        | `useWebSearchPreference.test.ts`   | Mount với `localStorage` rỗng & cookie `webSearchEnabled=1; alwaysSearch=1`                                                                                                                                                                 | Khôi phục từ cookie: `webSearchEnabled === true` và `alwaysSearch === true`.                                                                                                                                                                                                                   |
| `TC-HOOK-06` (NP-7) | `useWebSearchPreference.test.ts`   | Bọc hook trong `<React.StrictMode>` và gọi 2 lần toggle liên tiếp trong cùng 1 `act()` block                                                                                                                                                | Không cảnh báo React console error (`Cannot update a component while rendering...`), không ghi thừa/lệch state, trạng thái cuối khớp chính xác số lần toggle.                                                                                                                                  |
| `TC-HOOK-07`        | `useWebSearchPreference.test.ts`   | Giả lập `localStorage.getItem` / `setItem` ném `DOMException("SecurityError")` + kiểm tra `applyServerMeta` / `serverHint`                                                                                                                  | Hook không crash, vẫn cập nhật state in-memory & `document.cookie`, `serverHint` trả `" (server: feature OFF)"` / `" (server: OFF)"` / `""` đúng kỳ vọng.                                                                                                                                      |
| `TC-UI-01`          | `ComposerLeadingControls.test.tsx` | `currentModel = "gemini-3.5-flash-lite"`, `webSearchEnabled = false`, `alwaysSearch = false` (và `alwaysSearch = true` phòng thủ)                                                                                                           | Chip `"Tìm web"` hiển thị với `aria-pressed="false"`; chip `"Luôn tìm kiếm"` KHÔNG tồn tại trong DOM (`queryByRole("button", { name: "Luôn tìm kiếm" }) === null`). Khi rerender với `webSearchEnabled = true`, chip `"Luôn tìm kiếm"` xuất hiện trở lại.                                      |
| `TC-UI-02`          | `ComposerLeadingControls.test.tsx` | `countActiveComposerOptions` với `gemini-3.5-flash-lite`, `webSearchEnabled: false`, `alwaysSearch: true`                                                                                                                                   | Trả về `0` (không đếm `alwaysSearch` mồ côi khi `webSearchEnabled` đang tắt).                                                                                                                                                                                                                  |
| `TC-UI-03`          | `ComposerOptionsSheet.test.tsx`    | `currentModel = "gemini-3.5-flash-lite"`, `webSearchEnabled = false` vs `webSearchEnabled = true`                                                                                                                                           | Khi `webSearchEnabled = false`: switch `"Tìm web"` hiển thị (`aria-checked="false"`), switch `"Luôn tìm kiếm"` KHÔNG tồn tại trong DOM (`queryByRole("switch", { name: "Luôn tìm kiếm" }) === null`). Khi `webSearchEnabled = true`: cả 2 switch đều hiển thị.                                 |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Ma Trận File Test Co-Located

| File nguồn                                                         | File test co-located                                                    | Trạng thái |
| :----------------------------------------------------------------- | :---------------------------------------------------------------------- | :--------- |
| `src/lib/features/chat/systemPromptBudget.ts`                      | `src/lib/features/chat/systemPromptBudget.test.ts`                      | `[NEW]`    |
| `src/app/api/chat-stream/contextBuilder.ts`                        | `src/app/api/chat-stream/contextBuilder.test.ts`                        | `[MODIFY]` |
| `src/app/api/chat-stream/chatStreamCore.ts`                        | `src/app/api/chat-stream/chatStreamCore.test.ts`                        | `[MODIFY]` |
| `src/app/features/chat/components/hooks/useWebSearchPreference.ts` | `src/app/features/chat/components/hooks/useWebSearchPreference.test.ts` | `[NEW]`    |
| `src/app/features/chat/components/ComposerLeadingControls.tsx`     | `src/app/features/chat/components/ComposerLeadingControls.test.tsx`     | `[MODIFY]` |
| `src/app/features/chat/components/ComposerOptionsSheet.tsx`        | `src/app/features/chat/components/ComposerOptionsSheet.test.tsx`        | `[MODIFY]` |

#### Lệnh Kiểm Chứng (Windows PowerShell 5.1 — Bắt buộc dùng `;`)

1. **Chạy test phạm vi hẹp (Iteration fast feedback)**:
   ```powershell
   npx vitest run --reporter=dot src/lib/features/chat/systemPromptBudget.test.ts src/app/api/chat-stream/contextBuilder.test.ts src/app/api/chat-stream/chatStreamCore.test.ts src/app/api/chat-stream/route.test.ts src/app/features/chat/components/hooks/useWebSearchPreference.test.ts src/app/features/chat/components/ComposerLeadingControls.test.tsx src/app/features/chat/components/ComposerOptionsSheet.test.tsx src/lib/config/theme-config.test.ts
   ```
2. **Kiểm chứng toàn diện Tier 2**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run
   ```
3. **Kiểm chứng ESLint zero-warning & TypeScript wiring**:
   ```powershell
   npx eslint --max-warnings 0 src/lib/features/chat/systemPromptBudget.ts src/lib/features/chat/systemPromptBudget.test.ts src/app/api/chat-stream/contextBuilder.ts src/app/api/chat-stream/contextBuilder.test.ts src/app/api/chat-stream/chatStreamCore.ts src/app/api/chat-stream/chatStreamCore.test.ts src/app/features/chat/components/hooks/useWebSearchPreference.ts src/app/features/chat/components/hooks/useWebSearchPreference.test.ts src/app/features/chat/components/ComposerLeadingControls.tsx src/app/features/chat/components/ComposerOptionsSheet.tsx
   ```

#### Wiring Probes (`WP-*`) & Negative Probes (`NP-*`)

- **`WP-01` (Model-tier budget wiring)**: `chatStreamCore.test.ts` (`TC-CORE-01`, `TC-CORE-02`) xác minh `handleChatStreamCore` truyền đúng `model` vào `buildSystemPrompt` → áp dụng `50,000` cho cloud và `12,000` cho `strata-local`.
- **`WP-02` (Always Search end-to-end Gemini wiring)**: `chatStreamCore.test.ts` (`TC-CORE-03`) xác minh cookie `webSearchEnabled=1; alwaysSearch=1` đi từ `parseCookieHeader` → `getWebSearchConfig` → `createProviderStream` → `createGeminiStream` → xuất hiện `ALWAYS_SEARCH_PROTOCOL` trong cả `getOrCreateCompositeCache.systemInstruction` và `createChatReadableStream.sysPrompt`.
- **`WP-03` (Hook size & static design gate)**: `npx vitest run src/lib/config/theme-config.test.ts` xác minh `TC-11..TC-14` (`useWebSearchPreference.ts <= 350` dòng, 0 legacy token, 0 dead hover, 0 unscoped Zustand store calls).
- **`WP-04` (ESLint & TS strict rule activation)**: `npx eslint --print-config src/lib/features/chat/systemPromptBudget.ts` xác nhận `@typescript-eslint/no-explicit-any` và `no-console` đang ở mức `error` trên file mới.
- **`NP-01` (Stale cookie override blocked)**: `contextBuilder.test.ts` (`TC-WS-02`) + `chatStreamCore.test.ts` (`TC-CORE-04`) chứng minh `webSearchEnabled=0; alwaysSearch=1` bị chặn hoàn toàn (`enableWebSearch=false`, `alwaysSearch=false`, không `googleSearch`, không `ALWAYS_SEARCH_PROTOCOL`).
- **`NP-02` (Server env & rank gate fail-closed)**: `contextBuilder.test.ts` (`TC-WS-03`) + `chatStreamCore.test.ts` (`TC-CORE-06`) chứng minh `WEB_SEARCH_ENABLED=false` hoặc `features.web_search=false` khóa cứng cả `googleSearch` lẫn `ALWAYS_SEARCH_PROTOCOL`.
- **`NP-03` (Provider isolation)**: `chatStreamCore.test.ts` (`TC-CORE-05`) chứng minh `ALWAYS_SEARCH_PROTOCOL` KHÔNG bao giờ bị chèn vào Claude, Groq/OpenRouter, hay Strata Local ngay cả khi cookie có `alwaysSearch=1`.
- **`NP-04` (XML closing tag & surrogate integrity under extreme overflow)**: `systemPromptBudget.test.ts` (`TC-PB-05`, `TC-PB-06`, `TC-PB-07`) chứng minh cắt gọt khi GEM đơn lẻ hoặc GEM+Persona vượt ngân sách vẫn bảo toàn `</task_instructions>` / `</style_preferences>` nguyên vẹn, không sinh lone surrogate, và không vượt `maxChars` dù chỉ 1 ký tự.
- **`NP-05` (StrictMode purity & contradictory storage self-heal)**: `useWebSearchPreference.test.ts` (`TC-HOOK-04`, `TC-HOOK-06`) chứng minh mount tự chữa trạng thái lệch (`web=0, always=1`) và `<React.StrictMode>` không phát sinh lỗi render hay double-mutation.

#### Visual QA Gate (Bắt Buộc — Chạm `.tsx` theo `.agents/rules/03-ui.md`)

- Tạo script Playwright tạm ngoài git (trong scratch directory) tái sử dụng mock auth/chat của `tests/e2e/helpers/`, chạy qua:
  ```powershell
  node scripts/visual-qa-runner.mjs --script <path-to-scratch-script>
  ```
- Chụp ảnh `.png` ở **Desktop (`1440×900`)** và **Mobile (`375×812`)** × **Dark (`hoanghon-dark`)** và **Light (`hoanghon-light`)** cho các trạng thái:
  1. Web Search OFF trên Gemini → chip/dòng `"Luôn tìm kiếm"` bị ẩn hoàn toàn, bố cục thanh composer và Mobile Options Sheet cân đối không tràn (`scrollWidth <= innerWidth`).
  2. Click bật `"Tìm web"` → chip/dòng `"Luôn tìm kiếm"` xuất hiện với trạng thái OFF; click bật `"Luôn tìm kiếm"` → active; click tắt `"Tìm web"` → `"Luôn tìm kiếm"` ẩn đi và khi bật lại `"Tìm web"` thì `"Luôn tìm kiếm"` đã về OFF (`aria-pressed="false"` / `aria-checked="false"`).
- Gọi `read_file` đọc trực tiếp từng ảnh `.png` để tự kiểm chứng bố cục, khoảng cách, chữ song ngữ và độ tương phản trước khi báo hoàn tất.

---

### 10. Rủi Ro Tiềm Ẩn, Adversarial Timelines & Phương Án Phòng Ngừa

#### Bảng Rủi Ro & Technical Control (`.agents/agents/reviewer/evidence-bar.md` §4.5.4)

| Rủi ro                                                                                                                     |     Mức độ     | Technical Control (kèm `[SRC]` / Negative Probe)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :------------------------------------------------------------------------------------------------------------------------- | :------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1 — Strata Local `LOCAL_CONTEXT_OVERFLOW` khi mở trần 50K toàn cục**                                                    |    **Cao**     | Tách riêng `MAX_LOCAL_SYSTEM_PROMPT_CHARS = STRATA_DEFAULTS.MAX_SYSTEM_PROMPT_CHARS` (`12,000`) trong `resolveSystemPromptBudget()` dùng `isStrataLocalModel(model)` (`src/lib/core/modelRegistry.ts:522-526`), bảo vệ `resolveStrataThinkingPlan("high").promptBudgetTokens = 15,864` (`src/lib/features/local-llm/strataThinking.ts:223-227`) và `fitStrataPrompt` 1.25x fallback (`src/lib/features/local-llm/strataContextFit.ts:243`). Kiểm chứng qua `TC-PB-01`, `TC-PB-05`, `TC-CORE-02`. |
| **R2 — Cắt đứt thẻ đóng XML hoặc vượt trần khi GEM đơn lẻ > `maxChars` (lỗi magic offset `80`)**                           |    **Cao**     | `composeSystemPromptWithBudget()` tính chính xác độ dài `TASK_OPEN/CLOSE` (`41`), `STYLE_OPEN/CLOSE` (`41`), `BLOCK_SEPARATOR` (`2`), `TRUNCATION_MARKER` (`15`), tách nhánh riêng khi `taskBlock.length > maxChars` (`truncatedTarget: "both"`), và dùng `safeSlice()` chống vỡ UTF-16 surrogate pair. Kiểm chứng qua `TC-PB-03..TC-PB-07` (`NP-04`).                                                                                                                                           |
| **R3 — Stale cookie `webSearchEnabled=0; alwaysSearch=1` vẫn ép tìm web hoặc rò rỉ sang non-Gemini / user không có quyền** |    **Cao**     | `getWebSearchConfig()` (`src/app/api/chat-stream/contextBuilder.ts:126-151`) khóa cứng `cookieWeb === "0" \|\| !webSearchAllowed \|\| !WEB_SEARCH_AVAILABLE` ➔ `{ enableWebSearch: false, alwaysSearch: false }`; `useWebSearchPreference.ts` tự chuẩn hóa & ghi đè `alwaysSearch=0` khi mount; `createGeminiStream` (`src/app/api/chat-stream/chatStreamCore.ts:791-855`) là nhánh duy nhất chèn `ALWAYS_SEARCH_PROTOCOL`. Kiểm chứng qua `NP-01`, `NP-02`, `NP-03`, `NP-05`.                   |
| **R4 — Ô nhiễm Gemini Composite Cache giữa `alwaysSearch=true` và `alwaysSearch=false`**                                   | **Trung bình** | Truyền `effectiveSysPrompt` (đã hoặc chưa nối `ALWAYS_SEARCH_PROTOCOL`) vào `getOrCreateCompositeCache()` (`src/app/api/chat-stream/chatStreamCore.ts:820-826`), nơi `buildCompositeCacheKey()` (`src/lib/core/contextCache.ts:116`) băm SHA-256 `systemInstruction` tạo khóa cache tách biệt. Kiểm chứng qua `TC-CORE-03` & `TC-CORE-04`.                                                                                                                                                       |
| **R5 — Gemini Tool Fallback (`useTools: false`) xung đột với directive ép tìm web**                                        | **Trung bình** | Diễn đạt `ALWAYS_SEARCH_PROTOCOL` có điều kiện rõ `"When the Google Search tool is available, you MUST invoke Google Search..."`, nên nếu `runStreamWithFallback()` (`src/app/api/chat-stream/streaming/gemini-stream.ts:741-758`) phải thử lại không có tool, model vẫn trả lời bình thường không báo lỗi giả.                                                                                                                                                                                  |
| **R6 — React 19 StrictMode double-invocation hoặc stale closure khi bấm nhanh toggle**                                     | **Trung bình** | Loại bỏ hoàn toàn side effect và `setState` chéo bên trong updater callback; dùng ref đồng bộ (`webSearchRef`, `alwaysSearchRef`) + pure value setters trong `useWebSearchPreference.ts`. Kiểm chứng qua `TC-HOOK-06` (`NP-05`).                                                                                                                                                                                                                                                                 |
| **R7 — Vượt giới hạn kích thước hook (`<= 350` dòng) hoặc làm phình `chatStreamCore.ts`**                                  | **Trung bình** | Tách pure budget engine sang `src/lib/features/chat/systemPromptBudget.ts` (giảm ~13 dòng trong `chatStreamCore.ts`); giữ `useWebSearchPreference.ts` ~165 dòng (`<= 350`) và kiểm chứng qua `src/lib/config/theme-config.test.ts` `TC-13` (`WP-03`).                                                                                                                                                                                                                                            |

#### Adversarial Timelines (`.agents/agents/reviewer/evidence-bar.md` §4.5.2)

```
Cơ chế: Đồng thời (Multi-Tab Cookie Race — Web Search vs Always Search)
T1: Tab A đang bật webSearch=true, alwaysSearch=true; Tab B tắt "Tìm web" -> ghi localStorage & cookie webSearchEnabled=0; alwaysSearch=0.
T2: Người dùng quay lại Tab A (chưa reload, state cũ trong RAM vẫn true/true) và gửi tin nhắn tới POST /api/chat-stream.
T3: Trình duyệt gửi header cookie mới nhất (webSearchEnabled=0; alwaysSearch=0) -> getWebSearchConfig() trả { enableWebSearch: false, alwaysSearch: false } -> không gắn googleSearch, không chèn ALWAYS_SEARCH_PROTOCOL, và phát SSE meta { type: "webSearch", enabled: false } cập nhật serverHint.
Kết cục: Backend thực thi đúng trạng thái tắt mới nhất, không tìm web ngoài ý muốn -> An toàn.
```

```
Cơ chế: Check-Then-Use / TOCTOU (Client cũ gửi cookie mâu thuẫn hoặc giả mạo privilege escalation)
T1: Client phiên cũ dính bug (hoặc user rank basic không có quyền web_search) gửi POST /api/chat-stream kèm cookie "webSearchEnabled=0; alwaysSearch=1" hoặc "webSearchEnabled=1; alwaysSearch=1".
T2: Trước khi gọi loadOrCreateConversation và trước khi tạo stream, handleChatStreamCore nạp userLimits = await getUserLimits(userId) (src/app/api/chat-stream/chatStreamCore.ts:112) và chạy getWebSearchConfig(cookies, userLimits.features.web_search === true).
T3: Với webSearchEnabled=0 -> cả enableWebSearch và alwaysSearch đều false; với rank basic (web_search=false) -> cả hai đều false -> setupToolsAndSafety không thêm googleSearch và createGeminiStream không chèn ALWAYS_SEARCH_PROTOCOL.
Kết cục: Không có cửa sổ TOCTOU leo thang quyền hay bật lén tìm kiếm -> An toàn.
```

```
Cơ chế: Thất bại giữa chừng & Dọn dẹp (Gemini Tool Fallback / Client Abort / Private Browsing localStorage Throw)
T1: (a) Client tắt kết nối khi đang tải Google Docs hoặc giữa stream Gemini với ALWAYS_SEARCH_PROTOCOL; (b) Trình duyệt ở chế độ Private chặn localStorage.setItem() khi người dùng nhấn tắt "Tìm web".
T2: (a) req.signal abort kích hoạt cleanupTempGeminiFiles() (src/app/api/chat-stream/chatStreamCore.ts:269-272,381-389) và onStreamFinally trong src/app/api/chat-stream/streaming/gemini-stream.ts:878-882; (b) localStorage.setItem ném SecurityError trong persistWebSearch/persistAlwaysSearch.
T3: (a) Tài nguyên tạm Gemini được giải phóng sạch, không thay đổi logic cleanup hiện có; (b) try/catch cô lập lỗi localStorage, vẫn cập nhật đủ cả 2 state React và ghi cookie webSearchEnabled=0 & alwaysSearch=0.
Kết cục: Không rò rỉ tài nguyên stream, không vỡ đồng bộ cookie khi localStorage bị chặn -> An toàn.
```

```
Cơ chế: Môi trường Serverless (Next.js App Router Multi-Instance & Composite Cache Isolation)
T1: Instance A xử lý request Gemini với alwaysSearch=false và tạo Composite Cache cho systemInstruction (không có ALWAYS_SEARCH_PROTOCOL).
T2: Người dùng bật "Luôn tìm kiếm" và request tiếp theo rơi vào chính Instance A (cùng activeCacheNames in-memory) hoặc Instance B (cold start).
T3: createGeminiStream nối ALWAYS_SEARCH_PROTOCOL vào effectiveSysPrompt trước khi gọi getOrCreateCompositeCache(); SHA-256 sysHash thay đổi nên Instance A tạo khóa cache tách biệt (không đọc nhầm cache không có Always Search), còn Instance B hoạt động độc lập theo cookie trên từng HTTP request.
Kết cục: Không phụ thuộc trạng thái phiên in-memory giữa các instance serverless và không ô nhiễm cache -> An toàn.
```

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Chạy `node scripts/verify-plan.mjs docs/plans/2026-12-07-web-search-sync-and-prompt-budget-plan.md`: exit code `0`, `[PASS] SECTIONS 7/7`, 85/85 `LINE_REF` hợp lệ, `[INFO] CRITIC_REQUIRED no`, `VERIFY_PLAN: PASS (0 failures, 0 warnings)`.
- Đối chiếu `CRITIC_REQUIRED` với `scripts/verify-plan.mjs:206-232`: danh sách 18 file khai báo không chạm `*.server.ts`, `auth`, `src/proxy.ts`, `next.config.ts`, `.agents/**`, `.husky/**`, hay SQL migrations ➔ xác nhận `CRITIC_REQUIRED no`.
- Revision 1: chưa có lỗi cũ từ lượt thẩm định trước.

#### Critic Findings

| #   | Loại           | Mức       | `file:line`                                                              | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | -------------- | --------- | ------------------------------------------------------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | `[MINOR]` | `src/app/features/chat/components/hooks/useWebSearchPreference.ts:51-75` | `[SRC]`          | Code hiện tại gộp `localStorage.getItem` và `getCookie` chung một khối `try/catch`; khi triển khai cần tách `safeGetStorage` riêng để `TC-HOOK-07` (`SecurityError`) vẫn rơi về đọc cookie, đồng thời chỉ ghi cookie `alwaysSearch` sau khi tính `effectiveAlways = initialWeb && rawAlways` (tránh ghi trung gian `alwaysSearch=1` rồi ghi đè `alwaysSearch=0`) nhưng giữ mirroring `localStorage="0"\|"1"` sang cookie để xóa cookie cũ lệch trạng thái.                                                                                                                                                                                           |
| 2   | DEFECT         | `[MINOR]` | `src/app/api/chat-stream/contextBuilder.ts:126-151`                      | `[SRC]`          | Tồn tại sẵn độ lệch mặc định ở lần truy cập đầu chưa có cookie (`useWebSearchPreference.ts:14` khởi tạo UI `false` không ghi cookie theo `TC-HOOK-01`, trong khi `getWebSearchConfig()` ở `contextBuilder.ts:147` coi `cookieWeb === ""` là `true` theo `TC-WS-04` để giữ tương thích ngược với API caller và test hiện có). Cần ghi rõ quy ước mặc định server này trong `docs/contracts.md` khi cập nhật tài liệu.                                                                                                                                                                                                                                 |
| 3   | RISK_DISMISSED | —         | `src/app/api/chat-stream/chatStreamCore.ts:631-773`                      | `[SRC]`          | Rủi ro rò rỉ `ALWAYS_SEARCH_PROTOCOL` sang provider ngoài Gemini và rủi ro `WEB_SEARCH_ENABLED=false` vẫn bật `openrouter:web_search` trên DeepSeek V3.2 (`src/app/api/chat-stream/streaming/openai-stream.ts:242`) bị bác bỏ: `chatStreamCore.ts:631-747` trả sớm cho Strata Local, Direct Anthropic, DeepSeek V4, và OpenRouter/Groq trước nhánh `createGeminiStream` (`:758`), còn chặn sớm `!WEB_SEARCH_AVAILABLE` trong `getWebSearchConfig()` đóng kín luôn khe hở của DeepSeek V3.2.                                                                                                                                                          |
| 4   | RISK_DISMISSED | —         | `src/lib/core/contextCache.ts:114-120`                                   | `[SRC]`          | Rủi ro ô nhiễm Gemini Composite Cache giữa `alwaysSearch=true/false` và xung đột khi fallback không tool bị bác bỏ: `buildCompositeCacheKey()` (`contextCache.ts:52-54,116`) băm SHA-256 `systemInstruction` nên truyền `effectiveSysPrompt` vào cả `getOrCreateCompositeCache` lẫn `createChatReadableStream` tự cô lập khóa cache trên Gemini 3.5 (Gemini 4 bỏ qua explicit cache tại `contextCache.ts:157`); khi fallback chạy không tool tại `src/app/api/chat-stream/streaming/gemini-stream.ts:741-758`, `ALWAYS_SEARCH_PROTOCOL` đã đặt điều kiện `"When the Google Search tool is available..."`.                                            |
| 5   | RISK_DISMISSED | —         | `src/lib/features/local-llm/strataThinking.ts:223-227`                   | `[SRC]`, `[CMD]` | Rủi ro tràn ngữ cảnh 32K của Strata Local và vượt ngưỡng kích thước hook (`<= 350` dòng) bị bác bỏ: mức `high` (`strataThinking.ts:150-162,223-227`) có `promptBudgetTokens = 15,864`; với hệ số dự phòng `1.25x` (`src/lib/features/local-llm/strataContextFit.ts:243`), ngay cả 12,000 ký tự CJK (`src/lib/utils/tokenEstimate.ts:35-42`) chỉ chiếm `8,800 × 1.25 = 11,000 < 15,864` token. Về kích thước hook, `src/lib/config/theme-config.test.ts:453-460,547,576` chỉ quét file non-test (`MAX_HOOK_LINES = 350`), `useWebSearchPreference.ts` hiện `147` dòng (dự kiến ~`165` dòng), và baseline `npx vitest run` qua 96/96 test trên 5 file. |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                                   | Kết quả | Bằng chứng       | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------- | ------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục + Skills + Risk Controls + Living Docs) | PASS    | `[CMD]`, `[SRC]` | `verify-plan.mjs` đạt `SECTIONS 7/7`, ánh xạ đủ `02-quality.md`, `01-coding.md`, `03-ui.md`, `streaming-patterns`, `api-patterns`, `vikini-debug`, `vikini-investigate`; các khóa dịch đã tồn tại sẵn tại `src/lib/utils/translations/vi.ts:144-145,171-173` và `src/lib/utils/translations/en.ts:137-138,164-166`; 7 rủi ro `R1..R7` gắn đủ control + Negative Probe (`NP-01..NP-05`).                                                                                                                                                                          |
| S1: Cold-start & Build                                                | PASS    | `[CMD]`, `[SRC]` | `npm run type-check` exit `0`; `npx tsc --showConfig` xác nhận `strict: true, noEmit: true`; `npx eslint --print-config src/app/api/chat-stream/contextBuilder.ts` xác nhận `@typescript-eslint/no-explicit-any: [2]`, `no-console: [2]`, `react-hooks/rules-of-hooks: [2]`, `react-hooks/exhaustive-deps: [2]`. Không thêm `.env` mới, không import module ngoài danh sách `[NEW]`.                                                                                                                                                                             |
| S2: Runner Lifecycle & Teardown                                       | PASS    | `[SRC]`, `[CMD]` | Giữ nguyên xử lý abort và giải phóng file tạm Gemini tại `src/app/api/chat-stream/chatStreamCore.ts:269-272,381-389` và `src/app/api/chat-stream/streaming/gemini-stream.ts:813-841,878-882`. Test co-located dùng `beforeEach`/`afterEach` (`vi.clearAllMocks()`, `vi.unstubAllEnvs()`); `npx vitest run` baseline 96/96 test PASS.                                                                                                                                                                                                                             |
| S3: Database & Temporal Logic                                         | N/A     | —                | Không tạo/sửa bảng Supabase, cột, RLS policy, migration SQL hay logic múi giờ DB.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| S4: Cross-Task State Flow                                             | PASS    | `[SRC]`          | Đối chiếu luồng `src/app/features/chat/components/ChatApp.tsx:84` → `src/app/features/chat/components/chatControlsProps.ts:49-52` → `src/app/features/chat/components/ChatControls.tsx:147-152` → `src/app/features/chat/components/ComposerLeadingControls.tsx:46-54,111-150` & `src/app/features/chat/components/ComposerOptionsSheet.tsx:58-60,218-226`, cùng `src/app/features/chat/components/hooks/useChatStreamReader.ts:89-95`: giữ nguyên return shape của `useWebSearchPreference()`, không xung đột Zustand store hay `useUrlSync`.                   |
| S5: Security Boundary & 3-Tier Auth                                   | PASS    | `[SRC]`, `[ADV]` | `src/app/api/chat-stream/route.ts:50-100` giữ đủ `auth()`, `checkDailyMessageLimit()`, `consumeRateLimit()`; `src/app/api/chat-stream/chatStreamCore.ts:112,276-290` nạp `userLimits` trước và đóng fail-closed khi `!webSearchAllowed \|\| !WEB_SEARCH_AVAILABLE \|\| cookieWeb === "0"`. Không import `*.server.ts` vào client component.                                                                                                                                                                                                                      |
| S6: External Resilience & Serverless Cap                              | PASS    | `[SRC]`, `[URL]` | `src/app/api/chat-stream/route.ts:6` giữ `maxDuration = 800`; `node_modules/@google/genai/dist/genai.d.ts:5960-5969,6102-6105,12456-12463` và tài liệu Google GenAI 2026 (`https://ai.google.dev/gemini-api/docs/google-search`) xác nhận `GoogleSearch`/`ToolConfig` không có cờ `force` native và `includeServerSideToolInvocations: true` giữ nguyên cho Gemini 3/4 khi phối hợp tool; `src/lib/features/chat/googleDocsResolver.server.ts:44-45` không xung đột với `ALWAYS_SEARCH_PROTOCOL`.                                                                |
| Domain (Vikini)                                                       | PASS    | `[SRC]`, `[CMD]` | 11 model cloud trong `src/lib/core/modelRegistry.ts:41-215` có `tokenLimit >= 128,000` (50K ký tự CJK tối đa ~36.7K token, vẫn còn `> 87K` token); `isStrataLocalModel` (`modelRegistry.ts:522-526`) tách riêng mức `12,000` qua `STRATA_DEFAULTS` (`src/lib/utils/constants.ts:158-173`); `src/app/api/chat-stream/chatStreamCore.ts:218,322-330` bảo toàn `gemMeta.systemInstructionChars`; `src/lib/features/novelcrafter/promptBuilder.ts:86` chỉ cập nhật comment; Visual QA Gate dùng `scripts/visual-qa-runner.mjs` đạt yêu cầu `.agents/rules/03-ui.md`. |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines (4 trục)**:
  - _Đồng thời (Multi-Tab Cookie Race)_: T1: Tab B tắt `"Tìm web"` ghi `webSearchEnabled=0; alwaysSearch=0`. | T2: Tab A chưa reload vẫn gửi `POST /api/chat-stream` với cookie mới nhất của trình duyệt. | T3: `getWebSearchConfig()` (`contextBuilder.ts:126-151`) trả `{ enableWebSearch: false, alwaysSearch: false }`, không gắn `googleSearch`, không chèn `ALWAYS_SEARCH_PROTOCOL`, và phát SSE meta `enabled: false`. ➔ Kết cục: Trạng thái server khớp thao tác tắt mới nhất ➔ An toàn.
  - _Khoảng trống check→use (TOCTOU / Cookie Spoofing)_: T1: Client cũ hoặc user rank `basic` (`features.web_search = false`) gửi cookie `webSearchEnabled=0; alwaysSearch=1` hoặc `webSearchEnabled=1; alwaysSearch=1`. | T2: `handleChatStreamCore` nạp `userLimits = await getUserLimits(userId)` (`chatStreamCore.ts:112`) rồi gọi `getWebSearchConfig(cookies, userLimits.features.web_search === true)`. | T3: Cả hai trường hợp trả `enableWebSearch: false, alwaysSearch: false` nên `setupToolsAndSafety` (`contextBuilder.ts:153-185`) không thêm `googleSearch` và `createGeminiStream` không nối `ALWAYS_SEARCH_PROTOCOL`. ➔ Kết cục: Không thể leo thang quyền tìm kiếm ➔ An toàn.
  - _Thất bại giữa chừng & Dọn dẹp_: T1: Client ngắt kết nối giữa stream Gemini hoặc trình duyệt Private chặn `localStorage.getItem/setItem`. | T2: `req.signal` kích hoạt `cleanupTempGeminiFiles` (`chatStreamCore.ts:269-272,381-389`) và `runOnStreamFinallyOnce` (`gemini-stream.ts:813-841,878-882`); `localStorage` ném `DOMException("SecurityError")`. | T3: File tạm Gemini được dọn sạch; `try/catch` cô lập lỗi storage để hook vẫn đồng bộ state in-memory và `document.cookie` (lưu ý `[MINOR]` #1 tách `safeGetStorage`). ➔ Kết cục: Không rò rỉ tài nguyên, không đứt gãy đồng bộ cookie ➔ An toàn.
  - _Môi trường Serverless_: T1: Instance A tạo Composite Cache cho `alwaysSearch=false` trong `activeCacheNames` (`contextCache.ts:47`). | T2: User bật `"Luôn tìm kiếm"`, request tiếp theo vào Instance A hoặc Instance B (cold start). | T3: `effectiveSysPrompt` chứa `ALWAYS_SEARCH_PROTOCOL` đổi SHA-256 `sysHash` (`contextCache.ts:116`), tạo khóa cache tách biệt trên Instance A và hoạt động không trạng thái theo HTTP cookie trên Instance B. ➔ Kết cục: Không ô nhiễm cache giữa hai chế độ ➔ An toàn.
- **Commands Executed (allowlist read-only)**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-07-web-search-sync-and-prompt-budget-plan.md` (exit `0`, `VERIFY_PLAN: PASS (0 failures, 0 warnings)`)
  - `npm run type-check` (exit `0`)
  - `npx vitest run --reporter=dot src/app/api/chat-stream/contextBuilder.test.ts src/app/api/chat-stream/chatStreamCore.test.ts src/app/features/chat/components/ComposerLeadingControls.test.tsx src/app/features/chat/components/ComposerOptionsSheet.test.tsx src/lib/config/theme-config.test.ts` (exit `0`, 5 test files / 96 tests passed)
  - `npx eslint --print-config src/app/api/chat-stream/contextBuilder.ts` (exit `0`)
  - `npx tsc --showConfig` (exit `0`)
  - `npx vitest list --filesOnly` (exit `0`)
  - `node scripts/verify-docs.mjs` (exit `1` chỉ ở mục `[5/5]` sẵn có do `docs/CHANGELOG.md` dài `134,285` bytes; `[1/5]..[4/5]` gồm Governance char/byte budgets đều `PASS`)
  - `git status` (exit `0`, chỉ có file plan mới untracked)
  - `git log -n 5 --oneline src/app/features/chat/components/hooks/useWebSearchPreference.ts src/app/api/chat-stream/contextBuilder.ts` (exit `0`)

#### 4. Kết Luận

[PLAN_APPROVED]
