# Plan: Đợt 1 — NovelCrafter Prompt Engine & Uncensored Stream Reliability Upgrade

- **Status**: Completed
- **Revision**: 2
- **Date**: 2026-12-24
- **Risk Tier**: Tier 2 (High-Risk — `*.server.ts` multi-provider SSE stream runners, timeout & quota guards, prompt engine — `CRITIC_REQUIRED: yes`)
- **Author**: Subagent @planner (`[PLANNER_MODEL: Gemini 4 Neon (High)]`)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Nâng cấp toàn diện Prompt Engine và độ ổn định SSE streaming của **NovelCrafter Studio** (Đợt 1 — P0 + P1 đã được xác thực qua Audit + Live QA trên `https://www.vikini.net/novelcrafter`) gồm 8 hạng mục gắn kết:

1. **Pure-Language & Auto-Match Guard (`outputContracts.ts`, `storyWizardPrompts.ts`, `chapterDirectorPrompts.ts`, `workshopChatPrompt.ts`)**:
   - Bảo toàn trọn vẹn hợp đồng cố ý của commit `911cb32` (`buildOutputLanguageRule("off") === ""`, không tiêm dòng `"Language:"` ép VI hay EN khi `aiOutputLanguage === "off"`).
   - Khắc phục lỗi Live QA (ý tưởng Story Wizard tiếng Việt sinh Blueprint tiếng Anh trên `Qwen4` / prose tiếng Anh trên `DeepSeek`, và rò rỉ chữ Hán/CJK như `kìm弯 đầu cong`, `dầu苓 pha xi măng` trên `Qwen4` / `GLM 5.3`): bổ sung **Pure-Script / No-Stray-Hanzi Guard** vào `OUTPUT_LANGUAGE_RULE*`, `ANTI_AI_SLOP_RULES` (dùng diễn đạt trung lập ngôn ngữ không chứa `"Vietnamese"` / `"natural English"` / `"in their language"` / `"Language:"`), và thêm câu đồng bộ ngôn ngữ trung lập cho Story Wizard (`interview`, `blueprint`, `style_dna`), Chapter Director (`next_choices`, `polish`), Workshop Chat, và Recency Voice Lock khi `aiOutputLanguage === "off"`.
2. **Recency Sandwich — Anti-Recency-Bias Voice Lock (`storyConstants.ts`, `featureDirectives.ts`, `promptBuilder.ts`)**:
   - Đưa `POV_LABELS` và `TENSE_LABELS` về leaf module `storyConstants.ts` (tránh vòng lặp phụ thuộc `AF-05` giữa `promptBuilder.ts` và `featureDirectives.ts`).
   - Chèn khối **Recency Voice Lock** súc tích (2–4 dòng, đã XML-escape) vào **trước `languageRule`** bên trong `<feature_instruction>` (bảo toàn bất biến `TC-P01`: `buildFeatureDirective(input).endsWith(OUTPUT_LANGUAGE_RULE)`) cho các tác vụ sinh văn xuôi (`write`, `rewrite`, `expand`, `bible:draft`), nhắc lại POV, Tense, điểm neo Style đang bật và kỷ luật nhịp cảnh để chương dài 20K–80K ký tự không bị trôi giọng. Tôn trọng tuyệt đối `styleVisibleToAI` và `contextNodes`.
3. **Few-Shot Style Exemplar Injection (`stylePresets.ts`, `storyBibleDependencies.ts`, `promptBuilder.ts`, `pruneStoryBibleForStream.ts`, `contextBudget.ts`, `xmlPreviewTags.ts`)**:
   - Bổ sung đoạn văn mẫu song ngữ giàu tính văn học (`exemplarVi` / `exemplarEn`, giới hạn `<= 450` ký tự, **tuyệt đối không chứa `&`, `<`, `>`** để bảo toàn bất biến `TC-B3-06`) cho đủ 8 preset trong `STYLE_PRESETS`, kèm hàm nhận diện ngôn ngữ thuần `detectDominantTextLanguage()` (ưu tiên `aiOutputLanguage` nếu là `"vi"`/`"en"`).
   - Ở chế độ `styleMode === "match"`, giữ lại đoạn trích mẫu cắt gọn theo ranh giới câu (`<= 600` ký tự, trả `undefined` nếu chỉ toàn khoảng trắng) từ `storyBible.styleSample` trong `pruneStoryBibleForStream.ts` (chỉ cho các tác vụ sinh văn xuôi và chỉ khi `styleVisibleToAI !== false` + node `"style"` bật), tiêm vào thẻ `<style_exemplar>` trong `<story_bible>` dưới sự kiểm soát ngân sách của `contextBudget.ts` (bỏ hẳn `styleExemplar = undefined` trước khi cắt `characters`/`worldbuilding`/`outline`).
4. **Anti-Verbatim-Echo, Anti-Rushing & Expanded Bilingual Anti-AI-Slop + Gritty Fiction Neutrality (`stylePresets.ts`, `beatDrafter.ts`, `promptDirectiveDefaults.ts`, `outputContracts.ts`)**:
   - Mở rộng `ANTI_AI_SLOP_RULES` với danh sách sáo ngữ EN/VI cụ thể, quy tắc **Pure-Script** (cấm rò chữ Hán/CJK), và quy tắc **Neutrality / No-Preachiness** cho nhân vật tối màu / vùng xám đạo đức.
   - Bổ sung quy tắc **Anti-Verbatim-Echo** và **Anti-Rushing** vào `beatDrafter.ts`, `DEFAULT_PROMPT_DIRECTIVES` (`bible:draft`, `write:auto`, `write:guided`, `write:first_draft_rough`), và `buildProseOnlyContract()` (tuân thủ nghiêm bất biến `TC-P15`).
5. **Task-Aware Sampling (`temperature`) & `reasoning_effort` (`streamProviders.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`)**:
   - Thiết kế bộ hồ sơ thực thi theo tác vụ `resolveNovelcrafterExecutionProfile()` tuân thủ chính xác ràng buộc 2026 của từng nhà cung cấp:
     - **Gemini 3/4**: **KHÔNG gửi `temperature`** (giữ mặc định `1.0` theo tài liệu chính thức Google để tránh vòng lặp suy luận); dùng `thinkingMode: "minimal"` cho `blueprint`/`interview`/`style_dna`/`next_choices`/`chapter_summary`, `"light"` (`low` + thoughts) cho `polish`/`feedback`, và `"default"` cho viết văn xuôi.
     - **Anthropic Direct (`Claude 5.5`)**: **KHÔNG gửi `temperature`** (API 2026-10-21 từ chối `temperature` bằng HTTP 400).
     - **OpenUncensored (`DeepSeek V4.1 Flash`, `Qwen4`, `Kimi K3.1 Pro`, `GLM 5.3`, `MiMo V2.6`)**: áp dụng `temperature` theo tác vụ (`0.35` cho XML cấu trúc khi tắt thinking, `0.45` sàn an toàn cho model always-on reasoning tránh lỗi loop ở `0.0`, `0.4` cho `polish`/`feedback`, `0.65` cho Bible planning, `0.8` cho prose/brainstorm/workshop) + `thinkingLevel: "off"` (`reasoning_effort: "none"`) cho `blueprint`/`interview`/`style_dna`/`next_choices`/`chapter_summary` và `"low"` cho `polish`/`feedback` trên DeepSeek/Qwen4 → loại bỏ tình trạng treo 105s–250s khi dựng Blueprint!
     - **OpenRouter (`Grok 4.7`, `GLM 5.2`) & Groq (`GPT-OSS 120B`)**: áp dụng `temperature` theo tác vụ (trừ fallback `anthropic/claude-*` trên OpenRouter giữ bỏ `temperature` để an toàn tuyệt đối) + `reasoning: { enabled: false }` cho OpenRouter reasoning model khi `thinkingMode === "minimal"`.
     - **Strata Local**: `thinkingMode: "minimal"` → `thinkingLevel: "off", sampling: { mode: "default" }`; `thinkingMode: "light"` → `thinkingLevel: "low", sampling: { mode: "default" }`; sáng tác giữ `thinkingLevel: "low", sampling: { mode: "creative" }`.
6. **SSE Stream Total/Idle Timeout & Guaranteed Quota Release (`streamRouting.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`)**:
   - Bổ sung **Total Stream Timeout (`270_000ms` < `maxDuration = 300s`)** và **Idle-Chunk Timeout (`180_000ms` — đủ rộng cho máy chủ Uncensored/Thinking quá tải mất 1–3 phút phát token đầu tiên, reset trên cả `thinking` và `token`)** kèm cơ chế tách bạch `isClientAborted` vs `timeoutError` để SSE luôn phát sự kiện `event: error` (`code: "STREAM_TIMEOUT"`), giải phóng timer sạch sẽ và chạy `onStreamComplete()` giải phóng khóa Redis `nc-stream-inflight` trước mốc 300s.
   - Bảo toàn mã lỗi `AppError` có kiểu (`LOCAL_LLM_OFFLINE`, `LOCAL_LLM_DISABLED`, `LOCAL_LLM_BUSY`, `LOCAL_CONTEXT_OVERFLOW`, `STREAM_TIMEOUT`) thay vì nuốt thành `"STREAM_ERROR"`.
7. **Native Multi-Turn `messages[]` for Workshop Chat (`workshopChatPrompt.ts`, `workshopChat.server.ts`, `streamProviders.server.ts`, `novelcrafterStrataProvider.server.ts`)**:
   - Nâng cấp Workshop Chat gửi hội thoại nhiều lượt chuẩn (`messages: [{ role: "user" | "assistant", content }]`, tối đa 20 lượt, chuẩn hóa lượt đầu là `user`, gộp lượt trùng vai, lọc `<think>` khỏi lịch sử `assistant`, gắn `<workshop_context>` + `<task>` vào lượt `user` cuối để luôn phản ánh Context Chips mới nhất và không bị `fitStrataPrompt` cắt mất) trên cả 6 provider (Gemini `user`/`model`, Anthropic, OpenUncensored, OpenRouter, Groq, Strata Local). Giữ hàm `buildWorkshopChatPrompt()` tương thích ngược.
8. **Fix Double-Unescaping Bug in Story Wizard & Chapter Director Parsers (`storyWizardPrompts.ts`, `chapterDirectorPrompts.ts`)**:
   - Tách hàm trích xuất block thô (`extractRawTag`, `extractAllRawTags`) khỏi hàm giải mã leaf text một lượt (`extractTag`, `extractAllTags`), loại bỏ lỗi giải mã 2–3 lần trên `<story_blueprint>`, `<style_dna>`, `<interview_question>`, `<codex_entry>`, `<chapter>`, `<next_choice>`, và `<polish_edit>`.

#### Out of Scope (What We're NOT Doing)

- **Không sửa UI components, CSS, hoặc chuỗi dịch `vi.ts`/`en.ts`**: Đợt 1 tập trung thuần vào lớp domain logic & streaming server của NovelCrafter (`src/lib/features/novelcrafter/**`); không cần Visual QA Gate.
- **Không sửa `src/lib/core/openUncensoredHelpers.ts` hay `/api/chat-stream/**`**: `buildOpenUncensoredRequestParams()`đã hỗ trợ sẵn`temperature`và`thinkingLevel` (`off`/`low`/`high`/`xhigh`) nên không tạo blast radius sang Regular Chat.
- **Không tạo/chỉnh sửa DB migration (`supabase/**`) hay route HTTP schema (`src/app/api/novelcrafter/**`)**: Mọi route handler (`stream/route.ts`, `workshop-chat/route.ts`) đã giữ mỏng và gọi thẳng `runNovelcrafterStream` / `runWorkshopChatStream` với `maxDuration = 300`.
- **Không thay đổi mặc định `aiOutputLanguage: "off"`** trong `promptStudioSettings.ts` và không phá vỡ hợp đồng `"off"` = không tiêm `"Language:"`.
- **Không bật Prompt Caching / Context Compression Đợt 2 hoặc client-side retry UI**: Để dành cho Đợt 2 sau khi Đợt 1 ổn định trên production.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Pre-Work Rules & Architecture Guides Read

- `.agents/rules/00-core.md` — Quy tắc TS strict (cấm `any`), cấm `console.log`, co-located `*.test.ts`, STE-lite, cấm git mutating commands.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk, Zero-Self-Execution, Verification Gate (`npm run verify`), phân loại test failure (`Loại A` / `Loại B` / `Loại C`), trần `docs/CHANGELOG.md < 35,000` bytes.
- `src/lib/AGENTS.md` — Quy tắc ranh giới lớp tự động `AF-01..AF-07` (đặc biệt `AF-05` không tạo cycle mới, `AF-06` không tạo cross-feature edge mới, `AF-07` bắt buộc dùng `vi.useFakeTimers()` thay vì `setTimeout` thật trong test).
- `src/app/api/AGENTS.md` — Chuẩn `maxDuration = 300s` cho NovelCrafter SSE endpoints và giải phóng lock khi client hủy kết nối.

#### Skills Loaded & Applied

- `.agents/skills/api-patterns/SKILL.md` — Chuẩn phân lớp `AppError` (`statusCode`, `code`), không rò rỉ stack trace / bí mật trong phản hồi lỗi.
- `.agents/skills/streaming-patterns/SKILL.md` — Chuẩn `ReadableStream`, `AbortController`, timeout, và định dạng sự kiện SSE.
- `.agents/skills/vikini-investigate/SKILL.md` — Thực thi `/why` trên `outputContracts.ts` (commit `911cb32`) và `/blast-radius` toàn diện trên các module dùng chung trước khi lập kế hoạch sửa đổi.

---

### 3. Assumptions & Cross-Task Dependencies

#### `/why` Investigation: `aiOutputLanguage === "off"` (`outputContracts.ts`)

| Fact (`[CMD]` / `[SRC]`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Inference (Architectural Interpretation)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `[CMD: git log --oneline -n 10 -- src/lib/features/novelcrafter/outputContracts.ts]` → commit `911cb32` (`feat(novelcrafter): add 3-state AI response language setting (off/vi/en)`, 2026-12-24).                                                                                                                                                                                                                                                                                                                                            | Tác giả cố ý thiết kế 3 trạng thái `off` / `vi` / `en` (mặc định `off`) sau khi quy tắc tự động khớp ngôn ngữ cũ khiến model thỉnh thoảng phản hồi sai ngôn ngữ hoặc can thiệp vào tác giả muốn kiểm soát prompt thủ công.                                                                                                                                                                                                                                                                                                                              |
| `[CMD: git show 911cb32]` & `[SRC: src/lib/features/novelcrafter/outputContracts.ts:35-40]`: `buildOutputLanguageRule("off")` trả về `""`.                                                                                                                                                                                                                                                                                                                                                                                                   | Khi `"off"`, hệ thống tuyệt đối không được tiêm dòng `"Language: ..."` ép tiếng Việt hay tiếng Anh.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `[SRC: src/lib/features/novelcrafter/outputContracts.test.ts:88-96]`, `[SRC: src/lib/features/novelcrafter/featureDirectives.test.ts:656-683]`, `[SRC: src/lib/features/novelcrafter/promptStudioPreview.test.ts:225-237]`, `[SRC: src/lib/features/novelcrafter/streamRequestBody.test.ts:250-275]`, `[SRC: src/lib/features/novelcrafter/workshopChatPrompt.test.ts:237-273]`, `[SRC: tests/e2e/novelcrafter.spec.ts:46]`: 6 bộ test khóa chặt `off` không chứa `"Language:"`, `"in their language"`, `"Vietnamese"`, `"natural English"`. | **Classification: Intentional Design** (giữ nguyên `buildOutputLanguageRule("off") === ""`). Nguyên nhân thực sự của bug Live QA là khung prompt tiếng Anh áp đảo `<story_idea>` tiếng Việt ngắn + thiếu rào chắn script purity chống rò chữ Hán trên `Qwen4`/`GLM 5.3`. Cách xử lý chuẩn: giữ nguyên `buildOutputLanguageRule("off") === ""`, đồng thời đặt Pure-Script Guard trong `OUTPUT_LANGUAGE_RULE*` + `ANTI_AI_SLOP_RULES` và câu mirror ngôn ngữ theo `<story_idea>` / bản thảo (không dùng `"Language:"`, không ép VI/EN) cho nhánh `"off"`. |

#### Verified Assumptions & Evidence

1. **Gemini 3/4 Thinking & Temperature**: Tài liệu Google 2026 khuyến nghị giữ `temperature` mặc định (`1.0` = bỏ qua tham số) cho Gemini 3/4 thinking models vì giảm `temperature` gây vòng lặp suy luận và suy giảm chất lượng `[URL: https://ai.google.dev/gemini-api/docs/thinking]`; đồng nhất với bất biến hiện có trong codebase `[SRC: src/app/api/chat-stream/streaming/gemini-stream.test.ts:165,197]`.
2. **Anthropic API 2026-10-21 & Temperature**: Anthropic API phiên bản mới loại bỏ `temperature`, `top_p`, `top_k` trên các model Claude hiện đại (gửi lên trả về `400 Bad Request`) `[URL: https://docs.anthropic.com/en/docs/build-with-claude/extended-thinking]`. `streamAnthropicProvider` hiện đã bỏ `temperature` `[SRC: src/lib/features/novelcrafter/streamProviders.server.ts:183-191]` và cần tiếp tục không gửi `temperature`.
3. **OpenUncensored & OpenRouter Reasoning + Temperature**: `buildOpenUncensoredRequestParams()` đã hỗ trợ `temperature?: number` và `thinkingLevel?: ThinkingLevel` (`"off"` → `"none"`, `"low"` → `"low"`) và chỉ gắn `reasoning_effort` khi `modelSupportsOpenUncensoredReasoningEffort(normalizedModel)` đúng (`DeepSeek V4.1 Flash Uncensored` và `Qwen4 35B A3B Uncensored`) `[SRC: src/lib/core/openUncensoredHelpers.ts:119-166]`, `[SRC: src/lib/core/modelRegistry.ts:624-631]`. Các model suy luận DeepSeek/Kimi/GLM tránh đặt `temperature: 0.0` (nguy cơ lặp chain-of-thought); ngưỡng `0.35–0.45` cho tác vụ cấu trúc và `0.8` cho văn xuôi sáng tạo là an toàn `[URL: https://openrouter.ai/docs/api-reference/parameters]`.
4. **Hạ tầng `pruneStoryBibleForStream.ts` đang cắt mất `styleSample`**: Hiện tại `keepStyleSample = wizardTask === "style_dna"` khiến `styleSample` bị xóa thành `undefined` trên mọi request `write`/`rewrite`/`expand`/`bible:draft` `[SRC: src/lib/features/novelcrafter/pruneStoryBibleForStream.ts:127,160]`. Để `styleMode === "match"` tiêm được `<style_exemplar>` live (`<= 600` ký tự), bắt buộc cập nhật `pruneStoryBibleForStream.ts` giữ bản cắt gọn `<= 600` ký tự cho tác vụ sinh văn xuôi (Loại C contract update trong `src/lib/features/novelcrafter/pruneStoryBibleForStream.test.ts:309-348`).
5. **Race Condition & Mid-stream Timeout Swallow**: Hiện `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:88,202` và `src/lib/features/novelcrafter/workshopChat.server.ts:71,177` kiểm tra `streamAc.signal.aborted` để bỏ qua việc enqueue `event: error`. Nếu timer timeout gọi `streamAc.abort()` mà không tách cờ `isClientAborted`, lỗi `STREAM_TIMEOUT` sẽ bị nuốt mất; đồng thời nếu adapter thoát sớm khỏi `for await` khi `signal.aborted` và resolve bình thường, runner phải kiểm tra ngay `const timeoutErr = timeoutGuard.getTimeoutError(); if (timeoutErr) throw timeoutErr;` sau `await raceWithAbortSignal(...)`. Ngoài ra `sanitizeError(err, true)` tại `src/lib/utils/errors.ts:227-232` che mọi `AppError` có `statusCode >= 500`, nên `formatNovelcrafterStreamErrorPayload()` kiểm tra `NovelcrafterStreamTimeoutError` **trước** nhánh `openuncensored`, chỉ allowlist chặt các mã `AppError` an toàn cho client (không import `local-llm/errors` để giữ `AF-06`), fail-closed cho mọi lỗi 5xx khác (`DatabaseError`, `ExternalServiceError`), và chạy **cả `redactAlertContext()` lẫn `redactApiSecrets()`** để che trọn bộ `AIza...`, `ou-...`, `sk-...`.
6. **Bug `code: "STREAM_ERROR"` đè `LOCAL_LLM_BUSY`**: `StrataQueueFullError` (`src/lib/core/strataQueue.ts:5-10`) có `code = "LOCAL_LLM_BUSY"`, `StrataDisabledError`/`StrataOfflineError` (`src/lib/features/local-llm/errors.ts:4-16`) có `code = "LOCAL_LLM_DISABLED"`/`"LOCAL_LLM_OFFLINE"`, nhưng `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:218` đang hardcode `"STREAM_ERROR"`. Bảo toàn `err.code` cho `AppError` làm test `TC-B5-08 & TC-B5-09` (`src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts:651,702`) khớp đúng tên test (`LOCAL_LLM_BUSY` — Loại C).
7. **Strata Multi-Turn Ready**: `fitStrataPrompt()` tại `src/lib/features/local-llm/strataContextFit.ts:95-147` đã hỗ trợ đa lượt `contents`, giữ nguyên `currentUserMessage` (lượt cuối) và chỉ cắt tỉa `historyTurns` (`0..N-2`). Đặt `<workshop_context>` + `<task>` vào lượt `user` cuối đảm bảo Strata không bao giờ cắt nhầm Story Bible / Context Chips.
8. **Double-Unescaping Bug**: `extractTag()` và `extractAllTags()` trong `src/lib/features/novelcrafter/storyWizardPrompts.ts:71-86` và `src/lib/features/novelcrafter/chapterDirectorPrompts.ts:46-61` đều gọi `unescapeXmlPromptText()` ngay ở lớp container (`<story_blueprint>`, `<codex_entry>`, `<chapter>`, `<interview_question>`, `<next_choice>`, `<polish_edit>`), sau đó gọi lại ở thẻ lá, gây giải mã 2–3 lần và cho phép XML đã escape trong field làm hỏng parser.
9. **CHANGELOG Budget**: `docs/CHANGELOG.md` hiện có `26,077` bytes (`[CMD: (Get-Item docs/CHANGELOG.md).Length]`), còn dư `~8,900` bytes dưới trần `35,000` bytes.

#### Blast-Radius Analysis (`/blast-radius` — Shared Modules in `src/lib/features/novelcrafter/`)

| Caller                                                                                                                                                   | `file:line`                                                                                                                                                                                                                                                                                     | Tầng (1/2/3) | Cách tham chiếu                                 | Usage Pattern                                                                                                                                  | Compatible? (`Yes` / `No` + Reason)                                                                                                                                                                                                                                                 |
| :------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------: | :---------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/api/novelcrafter/stream/route.ts`                                                                                                               | `src/app/api/novelcrafter/stream/route.ts:13,92`                                                                                                                                                                                                                                                |      2       | `static import`                                 | Gọi `runNovelcrafterStream({ userId, request, signal, geminiApiKey, onFirstModelOutput, onStreamComplete })`                                   | **Yes** — Chữ ký options chỉ thêm trường `timeouts?` tùy chọn                                                                                                                                                                                                                       |
| `src/app/api/novelcrafter/workshop-chat/route.ts`                                                                                                        | `src/app/api/novelcrafter/workshop-chat/route.ts:19,96`                                                                                                                                                                                                                                         |      2       | `static import`                                 | Gọi `runWorkshopChatStream({ userId, request, signal, geminiApiKey, onFirstModelOutput, onStreamComplete })`                                   | **Yes** — Chữ ký options chỉ thêm trường `timeouts?` tùy chọn                                                                                                                                                                                                                       |
| `src/lib/features/novelcrafter/collectNovelcrafterText.server.ts`                                                                                        | `src/lib/features/novelcrafter/collectNovelcrafterText.server.ts:7-11,108-159`                                                                                                                                                                                                                  |      1       | `static import`                                 | Gọi `streamGeminiProvider`, `streamAnthropicProvider`, `streamOpenAICompatibleProvider`, `streamStrataProvider`                                | **Yes** — Mọi option mới (`temperature`, `messages`, `thinkingMode: "light"`) đều tùy chọn                                                                                                                                                                                          |
| `src/lib/features/novelcrafter/quickCheck.server.ts` & `codexExtract.server.ts`                                                                          | `src/lib/features/novelcrafter/quickCheck.server.ts:328`, `src/lib/features/novelcrafter/codexExtract.server.ts:127`                                                                                                                                                                            |      2       | `static import` (qua `collectNovelcrafterText`) | Truyền `thinkingMode: "minimal"`, `responseMimeType: "application/json"`                                                                       | **Yes** — Không thay đổi hành vi JSON extraction                                                                                                                                                                                                                                    |
| `src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx`                                                                              | `src/app/features/novelcrafter/components/NovelcrafterWorkshopChatPane.tsx:32-33,226-227`                                                                                                                                                                                                       |      1       | `static import`                                 | Gọi `resolveEffectiveStylePrompt(storyBible)` & đọc `ANTI_AI_SLOP_RULES` để ước lượng token                                                    | **Yes** — `resolveEffectiveStylePrompt` giữ nguyên chữ ký; `ANTI_AI_SLOP_RULES` mở rộng nhẹ (~400 chars) tự phản ánh đúng ước lượng token                                                                                                                                           |
| `src/app/features/novelcrafter/hooks/useBeatByBeatDrafter.ts`                                                                                            | `src/app/features/novelcrafter/hooks/useBeatByBeatDrafter.ts:7,152`                                                                                                                                                                                                                             |      1       | `static import`                                 | Gọi `buildSingleBeatWriteInstruction(...)`                                                                                                     | **Yes** — Cùng chữ ký đầu vào/đầu ra `string`                                                                                                                                                                                                                                       |
| `src/app/features/novelcrafter/hooks/usePromptStudioController.ts` & `promptStudioSettings.ts`                                                           | `src/app/features/novelcrafter/hooks/usePromptStudioController.ts:13,84`, `src/lib/features/novelcrafter/promptStudioSettings.ts:13,246`                                                                                                                                                        |      1       | `static import`                                 | So sánh directive với `DEFAULT_PROMPT_DIRECTIVES[key]`                                                                                         | **Yes** — User chưa lưu override sẽ tự nhận directive mới; user đã lưu override tùy chỉnh vẫn giữ nguyên override của mình                                                                                                                                                          |
| `src/lib/features/novelcrafter/promptStudioPreview.ts`                                                                                                   | `src/lib/features/novelcrafter/promptStudioPreview.ts:6,271`                                                                                                                                                                                                                                    |      1       | `static import`                                 | Gọi `buildNovelcrafterUserPrompt(input)`                                                                                                       | **Yes** — Live XML Preview tự hiển thị `<style_exemplar>` (nhóm màu `style`) và Recency Voice Lock                                                                                                                                                                                  |
| `src/lib/features/novelcrafter/streamRequestBody.ts`                                                                                                     | `src/lib/features/novelcrafter/streamRequestBody.ts:13,175`                                                                                                                                                                                                                                     |      1       | `static import`                                 | Gọi `pruneStoryBibleForStream(...)`                                                                                                            | **Yes** — Cùng chữ ký; chỉ giữ thêm lát cắt `styleSample <= 600` ký tự cho `match` + prose                                                                                                                                                                                          |
| `StoryGuidedWizardCard.tsx`, `StyleStudioCard.tsx`, `NextBeatChoicesCard.tsx`, `ChapterHealthPolishPanel.tsx`                                            | `src/app/features/novelcrafter/components/StoryGuidedWizardCard.tsx:18-19`, `src/app/features/novelcrafter/components/StyleStudioCard.tsx:13`, `src/app/features/novelcrafter/components/NextBeatChoicesCard.tsx:8`, `src/app/features/novelcrafter/components/ChapterHealthPolishPanel.tsx:18` |      1       | `static import`                                 | Gọi `parseStoryBlueprintOutput`, `parseWizardInterviewOutput`, `parseStyleDnaOutput`, `parseNextBeatChoicesOutput`, `parseChapterPolishOutput` | **Yes** — Sửa bug double-unescaping, giữ nguyên kiểu trả về                                                                                                                                                                                                                         |
| `src/lib/features/novelcrafter/pruneStoryBibleForStream.test.ts`                                                                                         | `src/lib/features/novelcrafter/pruneStoryBibleForStream.test.ts:309-348`                                                                                                                                                                                                                        |      1       | `test`                                          | Khẳng định `normalWrite.styleSample === undefined` cho `styleMode: "match"`                                                                    | **No (Loại C Migration)** — Cập nhật khẳng định giữ lát cắt `<= 600` ký tự cho `match` + prose và vẫn `undefined` cho non-match / non-prose / `styleVisibleToAI: false`                                                                                                             |
| `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts`                                                                                  | `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts:702`                                                                                                                                                                                                                     |      1       | `test` (mock)                                   | Khẳng định `StrataQueueFullError` phát `"code":"STREAM_ERROR"`                                                                                 | **No (Loại C Migration)** — Cập nhật thành `"code":"LOCAL_LLM_BUSY"` (đúng tên test `TC-B5-09`)                                                                                                                                                                                     |
| `src/lib/features/novelcrafter/workshopChat.server.test.ts`                                                                                              | `src/lib/features/novelcrafter/workshopChat.server.test.ts:17-21,138-145`                                                                                                                                                                                                                       |      1       | `test` (mock)                                   | Mock `streamProviders.server` (chỉ khai báo 3 hàm stream) & khẳng định `streamGeminiMock` nhận `{ geminiApiKey }`                              | **No (Loại B + Loại C Migration)** — Chuyển `vi.mock("./streamProviders.server", async (importOriginal) => ...)` để giữ nguyên helper mới như `resolveNovelcrafterExecutionProfile` (tránh mock drift Loại B) và cập nhật kỳ vọng nhận `{ geminiApiKey, messages: [...] }` (Loại C) |
| `src/app/api/novelcrafter/stream/route.test.ts`, `workshop-chat/route.test.ts`, `collectNovelcrafterText.server.test.ts`, `storyBibleSerializer.test.ts` | `src/app/api/novelcrafter/stream/route.test.ts:44`, `src/app/api/novelcrafter/workshop-chat/route.test.ts:42`, `src/lib/features/novelcrafter/collectNovelcrafterText.server.test.ts:12-18`                                                                                                     |     1–2      | `mock`                                          | Mock `runNovelcrafterStream`, `runWorkshopChatStream`, `streamProviders.server`                                                                | **Yes** — Chạy lại toàn bộ trong Verification Plan                                                                                                                                                                                                                                  |

---

### 4. Bảng Verified Versions

| Package / Spec      | Verified Version (2026-12-24)                                                              | Source                                                                                                    |
| :------------------ | :----------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| `next`              | `^16.5.3`                                                                                  | `[SRC: package.json:68]`                                                                                  |
| `typescript`        | `^5.9.3`                                                                                   | `[SRC: package.json:115]`                                                                                 |
| `zod`               | `^4.6.7`                                                                                   | `[SRC: package.json:83]`                                                                                  |
| `vitest`            | `^4.1.12`                                                                                  | `[SRC: package.json:116]`                                                                                 |
| `@google/genai`     | `^3.11.1` (Gemini 3/4 Thinking: giữ `temperature` mặc định 1.0, dùng `thinkingLevel`)      | `[SRC: package.json:43]`, `[URL: https://ai.google.dev/gemini-api/docs/thinking]`                         |
| `@anthropic-ai/sdk` | `^0.71.2` (Anthropic API 2026-10-21: không gửi `temperature` với Claude hiện đại/thinking) | `[SRC: package.json:39]`, `[URL: https://docs.anthropic.com/en/docs/build-with-claude/extended-thinking]` |
| `openai`            | `^6.15.0` (OpenUncensored / OpenRouter / Groq OpenAI-compatible Chat Completions)          | `[SRC: package.json:71]`, `[URL: https://openrouter.ai/docs/api-reference/parameters]`                    |
| `@upstash/redis`    | `^1.41.1` (`nc-stream-inflight`, TTL 360s)                                                 | `[SRC: package.json:59]`, `[SRC: src/lib/features/novelcrafter/streamQuotaGuard.server.ts:15-16]`         |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Production Code (`[MODIFY]`)

- `[MODIFY]` `src/lib/features/novelcrafter/storyConstants.ts` — Khai báo SSOT duy nhất cho `export interface ProviderChatMessage` (non-server leaf module → không vi phạm `AF-02`, re-export qua `types.ts`) cùng `POV_LABELS` & `TENSE_LABELS` (leaf constants dùng chung giữa `promptBuilder.ts` và `featureDirectives.ts` → không tạo cycle `AF-05`).
- `[MODIFY]` `src/lib/features/novelcrafter/outputContracts.ts` — Thêm `OUTPUT_SCRIPT_PURITY_RULE` vào `OUTPUT_LANGUAGE_RULE*`, giữ `buildOutputLanguageRule("off") === ""`, thêm Anti-Verbatim-Echo & Anti-Rushing vào `buildProseOnlyContract()` (tuân thủ TC-P15).
- `[MODIFY]` `src/lib/features/novelcrafter/stylePresets.ts` — Thêm `exemplarEn` / `exemplarVi` (`<= 450` chars, không chứa `&`, `<`, `>` để bảo toàn `TC-B3-06`) cho 8 preset, thêm `detectDominantTextLanguage()`, `sliceStyleSampleExcerpt()`, `resolveStyleExemplar()`, `MAX_FEATURED_STYLE_EXEMPLAR_CHARS`, `MAX_MATCH_STYLE_EXEMPLAR_CHARS`; mở rộng `ANTI_AI_SLOP_RULES` (EN/VI clichés, Pure-Script guard diễn đạt trung lập không chứa `"Vietnamese"` / `"natural English"` / `"in their language"` / `"Language:"`, Gritty Fiction Neutrality).
- `[MODIFY]` `src/lib/features/novelcrafter/beatDrafter.ts` — Bổ sung quy tắc Anti-Verbatim-Echo và Scene Momentum (Anti-Rushing) trong `buildSingleBeatWriteInstruction()`.
- `[MODIFY]` `src/lib/features/novelcrafter/promptDirectiveDefaults.ts` — Củng cố hướng dẫn chống sao chép nguyên văn beat (`Anti-Verbatim-Echo`) và giữ nhịp cảnh trong `bible:draft`, `write:auto`, `write:guided`, `write:first_draft_rough`.
- `[MODIFY]` `src/lib/features/novelcrafter/storyBibleDependencies.ts` — Thêm `styleExemplar?: string` trên `SelectedBibleDependencies`, giải quyết qua `resolveStyleExemplar()` chỉ cho tác vụ sinh văn xuôi (`write`, `rewrite`, `expand`, `bible:draft`) khi `style` được bật, nhận thêm tham số tùy chọn cuối `aiOutputLanguage`.
- `[MODIFY]` `src/lib/features/novelcrafter/contextBudget.ts` — Bổ sung `styleExemplar?: string` vào `BibleDependencyFields` và tính vào tổng ngân sách; trong `capBibleDependenciesToBudget()` bỏ hẳn `styleExemplar = undefined` trước tiên nếu vượt ngân sách rồi mới cắt `characters`/`worldbuilding`/`outline`.
- `[MODIFY]` `src/lib/features/novelcrafter/pruneStoryBibleForStream.ts` — Giữ nguyên `styleSample` đầy đủ cho `wizardTask === "style_dna"`, giữ bản lát cắt `sliceStyleSampleExcerpt(...) || undefined` (`<= 600` ký tự, chuỗi trắng trả `undefined`) cho tác vụ sinh văn xuôi khi `styleMode === "match"` và `keepStyle === true`, trả `undefined` cho mọi trường hợp khác.
- `[MODIFY]` `src/lib/features/novelcrafter/xmlPreviewTags.ts` — Thêm `"style_exemplar"` vào `STYLE_TAGS` để Prompt Studio highlight đúng nhóm `style`.
- `[MODIFY]` `src/lib/features/novelcrafter/storyWizardPrompts.ts` — Sửa lỗi double-unescaping (`extractRawTag` / `extractAllRawTags` cho container, `extractTag` / `extractAllTags` cho leaf); thêm câu script-mirroring trung lập (không chứa `"Language:"`, `"Vietnamese"`, `"natural English"`, `"in their language"`) khi `aiOutputLanguage === "off"`.
- `[MODIFY]` `src/lib/features/novelcrafter/chapterDirectorPrompts.ts` — Sửa lỗi double-unescaping (`extractRawTag` / `extractAllRawTags` vs `extractTag`); thêm câu script-mirroring trung lập (không chứa `"Language:"`, `"Vietnamese"`, `"natural English"`, `"in their language"`) khi `aiOutputLanguage === "off"`.
- `[MODIFY]` `src/lib/features/novelcrafter/featureDirectives.ts` — Dùng `POV_LABELS`/`TENSE_LABELS` từ `./storyConstants` (zero `AF-05` cycle); chèn `buildRecencyVoiceLock()` **trước `languageRule`** (bảo toàn `TC-P01`: `.endsWith(OUTPUT_LANGUAGE_RULE)`) cho tác vụ sinh văn xuôi (POV, Tense, Style Anchor đã XML-escape, Scene Discipline, tôn trọng `styleVisibleToAI` và `contextNodes`, kèm script-fidelity trung lập khi `aiOutputLanguage === "off"`).
- `[MODIFY]` `src/lib/features/novelcrafter/promptBuilder.ts` — Dùng `POV_LABELS`/`TENSE_LABELS` từ `./storyConstants`; render `<style_exemplar>` trong `formatStoryBibleXml()`; truyền `input.aiOutputLanguage` vào `selectStoryBibleDependencies()`.
- `[MODIFY]` `src/lib/features/novelcrafter/workshopChatPrompt.ts` — Import `type { ProviderChatMessage }` từ `./storyConstants`; xuất thêm `buildWorkshopChatMessages()` chuẩn hóa multi-turn (`user` đầu & cuối, luân phiên chặt `user`/`assistant`, strip `<think>` khỏi lịch sử `assistant`, gắn `<workshop_context>` + `<task>` kèm câu script-purity trung lập khi `"off"` vào lượt `user` cuối); giữ `buildWorkshopChatPrompt()` tương thích ngược.
- `[MODIFY]` `src/lib/features/novelcrafter/streamRouting.server.ts` — Import `type { ProviderChatMessage }` từ `./storyConstants` (không khai báo trùng, không import từ `local-llm/*`); định nghĩa `NovelcrafterStreamTimeoutError`, `NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS = 270_000`, `NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS = 180_000`, `createStreamTimeoutGuard()`, `raceWithAbortSignal()` (dọn listener `abort` trong `.finally()`), và `formatNovelcrafterStreamErrorPayload()` (kiểm tra `NovelcrafterStreamTimeoutError` trước `openuncensored`, allowlist chặt 7 mã client-safe `AppError`, fail-closed mọi 5xx khác, chạy cả `redactAlertContext()` + `redactApiSecrets()`).
- `[MODIFY]` `src/lib/features/novelcrafter/streamProviders.server.ts` — Import `type { ProviderChatMessage }` từ `./storyConstants`; dùng local union `strataThinkingLevel: "off" | "low"` (tuyệt đối không import từ `@/lib/features/local-llm/*` → giữ `AF-06`); mở rộng `StreamProviderExecutionOptions` (`thinkingMode?: "default" | "light" | "minimal"`, `temperature?: number`, `messages?: readonly ProviderChatMessage[]`); thêm `resolveNovelcrafterExecutionProfile()` tuân thủ chặt chẽ ràng buộc 2026 của Gemini/Anthropic/OpenUncensored/OpenRouter/Groq/Strata; hỗ trợ native multi-turn trong cả 3 adapter.
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts` — Import `type { ProviderChatMessage }` từ `./storyConstants`; hỗ trợ `messages?: readonly ProviderChatMessage[]` chuyển sang `contents` đa lượt cho `fitStrataPrompt()`.
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` — Nối `resolveNovelcrafterExecutionProfile()`, `createStreamTimeoutGuard()`, `raceWithAbortSignal()`, kiểm tra ngay `const timeoutErr = timeoutGuard.getTimeoutError(); if (timeoutErr) throw timeoutErr;` sau `await raceWithAbortSignal(...)`, tách `isClientAborted` khỏi timeout abort, và dùng `formatNovelcrafterStreamErrorPayload()`.
- `[MODIFY]` `src/lib/features/novelcrafter/workshopChat.server.ts` — Chuyển sang `buildWorkshopChatMessages()` (native multi-turn trên mọi provider), áp dụng profile sáng tạo (`temperature: 0.8` cho provider hỗ trợ), nối `createStreamTimeoutGuard()`, `raceWithAbortSignal()`, kiểm tra `const timeoutErr = timeoutGuard.getTimeoutError(); if (timeoutErr) throw timeoutErr;` ngay sau `await`, và dùng `formatNovelcrafterStreamErrorPayload()`.

#### Co-Located Tests & Living Docs (`[MODIFY]`)

- `[MODIFY]` `src/lib/features/novelcrafter/outputContracts.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/stylePresets.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/beatDrafter.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/promptDirectiveDefaults.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/storyBibleDependencies.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/contextBudget.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/pruneStoryBibleForStream.test.ts` (Loại C: lát cắt `styleSample <= 600` cho `match` + prose, chuỗi trắng → `undefined`)
- `[MODIFY]` `src/lib/features/novelcrafter/xmlPreviewTags.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/storyWizardPrompts.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/chapterDirectorPrompts.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/featureDirectives.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/promptBuilder.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/workshopChatPrompt.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/streamRouting.server.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/streamProviders.server.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.test.ts`
- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts` (Loại C: `LOCAL_LLM_BUSY` tại dòng 702 + test mid-stream timeout swallow & fake timers `AF-07`)
- `[MODIFY]` `src/lib/features/novelcrafter/workshopChat.server.test.ts` (Loại B + C: đồng bộ `vi.mock("./streamProviders.server", importOriginal)` + forward `messages[]` + test multi-turn & timeout với `vi.useFakeTimers()`)
- `[MODIFY]` `docs/CHANGELOG.md`

---

### 6. Caller-First Design Sketch

#### 6.1. Pure Language Purity, Leaf Shared Types & Style Exemplar API (`storyConstants.ts`, `outputContracts.ts`, `stylePresets.ts`)

```ts
// storyConstants.ts (Single Source of Truth — non-server leaf module, re-exported via types.ts)
export interface ProviderChatMessage {
  role: "user" | "assistant";
  content: string;
}

export const POV_LABELS: Record<NovelcrafterPovOption, string> = { ... };
export const TENSE_LABELS: Record<NovelcrafterTenseOption, string> = { ... };

// outputContracts.ts
const OUTPUT_SCRIPT_PURITY_RULE =
  "Script purity: write cleanly in one natural script—never emit stray Hanzi/CJK characters, garbled tokens, or broken foreign calques unless explicitly written by the author.";
// buildOutputLanguageRule("off") -> "" (unchanged!)
// buildOutputLanguageRule("vi" | "en" | undefined) -> includes OUTPUT_SCRIPT_PURITY_RULE
// Any aiOutputLanguage === "off" branch uses strictly language-neutral cue (zero "Language:", "Vietnamese", "natural English", "in their language"):
// "Write in the exact same language and script as the author's source text; never mix stray characters from other scripts or unrelated languages."

// stylePresets.ts
export const MAX_FEATURED_STYLE_EXEMPLAR_CHARS = 450 as const;
export const MAX_MATCH_STYLE_EXEMPLAR_CHARS = 600 as const;

export interface StylePresetDefinition {
  id: string;
  titleKey: TranslationKey;
  sampleKey: TranslationKey;
  dnaTagsKey: TranslationKey;
  promptRules: string;
  exemplarEn: string; // <= 450 chars, 3-4 literary sentences, 0 clichés, ZERO &, <, >
  exemplarVi: string; // <= 450 chars, 3-4 literary sentences, 0 clichés, ZERO &, <, >
}

export function detectDominantTextLanguage(text: string): "vi" | "en";
export function sliceStyleSampleExcerpt(rawSample: string, maxChars?: number): string;
export function resolveStyleExemplar(
  storyBible: Pick<StoryBible, "styleMode" | "stylePresetId" | "styleSample" | "styleVisibleToAI" | "synopsis" | "braindump" | "style">,
  options?: { languageHint?: NovelcrafterAiOutputLanguage; contextText?: string }
): string;
```

- **Security & Budget Invariants**:
  - `resolveStyleExemplar()` trả `""` ngay khi `styleVisibleToAI === false` hoặc `styleMode === "custom"`.
  - Tất cả 8 cặp `exemplarEn`/`exemplarVi` **tuyệt đối không chứa `&`, `<`, `>`** (bảo toàn bất biến `TC-B3-06` không làm bật `XML_ESCAPE_NOTICE` trên dữ liệu sạch).
  - `ANTI_AI_SLOP_RULES` (được chèn vào cả `workshopChatPrompt.ts` kể cả khi `aiOutputLanguage === "off"`) tuyệt đối không chứa `"Vietnamese"`, `"natural English"`, `"in their language"`, hay `"Language:"`.
  - `pruneStoryBibleForStream.ts` trả `sliceStyleSampleExcerpt(...) || undefined` để chuỗi toàn khoảng trắng giải thành `undefined` thay vì `""`.
  - `storyBibleDependencies.ts` chỉ gắn `styleExemplar` cho tác vụ sinh văn xuôi (`write`, `rewrite`, `expand`, `bible:draft`) và tôn trọng `contextNodes` (nếu `contextNodes` không có `"style"` → không tiêm `styleExemplar`).
  - `promptBuilder.ts` luôn bọc nội dung `<style_exemplar>` qua `escapeXmlPromptText()`.
  - `capBibleDependenciesToBudget()` trong `contextBudget.ts` **bỏ hoàn toàn `result.styleExemplar = undefined` đầu tiên** (trừ đủ `styleExemplar.length` khỏi `remainingExcess`, không cắt nửa câu về 400 ký tự) trước khi cắt `characters`/`worldbuilding`/`outline`, đảm bảo không làm hụt bộ nhớ cốt truyện trên model cửa sổ nhỏ (`strata-local` 32K).

#### 6.2. Recency Voice Lock (`featureDirectives.ts`)

```ts
export function buildRecencyVoiceLock(input: BuildUserPromptInput): string;
```

- Chỉ chạy cho tác vụ sinh văn xuôi (`write`, `rewrite`, `expand`, `bible:draft`), import `POV_LABELS`/`TENSE_LABELS` từ `./storyConstants` (zero `AF-05` value cycle với `promptBuilder.ts`).
- **Thứ tự ghép bắt buộc trong `buildFeatureDirective(input)`**: `[body, antiSlopBlock, voiceLockBlock, languageRule].filter(Boolean).join("\n")` — `buildRecencyVoiceLock()` đứng **TRƯỚC `languageRule`** để giữ nguyên bất biến `TC-P01` (`buildFeatureDirective(input).endsWith(OUTPUT_LANGUAGE_RULE)`) và `offDir.endsWith("\n") === false`.
- Kiểm tra `effectiveNodes` (qua `resolvePromptActionKey(input)` + `resolveEffectiveContextNodes()` khi `input.contextNodes !== undefined`):
  - Nếu `hasPovTense`: `- POV & Tense: ${POV_LABELS[pov]} | ${TENSE_LABELS[tense]} (stay locked; never head-hop or drift tense).`
  - Nếu `hasStyle` (`storyBible.styleVisibleToAI !== false && (!effectiveNodes || effectiveNodes.has("style"))`): rút câu mở đầu gọn (`<= 180` chars) từ `resolveEffectiveStylePrompt(input.storyBible)`, chạy `escapeXmlPromptText()`, đưa vào `- Voice Anchor: ...`.
  - Luôn gắn `- Scene Discipline: Stay grounded in the active scene moment without rushing or prematurely resolving tension.`
  - Khi `input.aiOutputLanguage === "off"`: gắn `- Script Fidelity: Write in the exact same language and script as the author's source text; never mix stray characters from other scripts or unrelated languages.` (tuyệt đối không chứa `"Language:"`, `"Vietnamese"`, `"natural English"`, hay `"in their language"`).

#### 6.3. Task-Aware Execution Profile (`streamProviders.server.ts`)

```ts
export type NovelcrafterThinkingMode = "default" | "light" | "minimal";
/** Local union (structural subtype of StrataThinkingLevel) — ZERO import from @/lib/features/local-llm/* (AF-06). */
export type NovelcrafterStrataThinkingLevel = "off" | "low";

export interface NovelcrafterExecutionProfile {
  thinkingMode: NovelcrafterThinkingMode;
  /** Applied only to temperature-compatible providers (OpenUncensored, OpenRouter non-Claude, Groq). Never sent to Gemini 3/4 or Anthropic Direct. */
  temperature: number;
  /** Floor for always-on reasoning OpenUncensored models (Kimi, GLM 5.3, MiMo) so temperature never drops into reasoning-loop territory. */
  alwaysOnReasoningMinTemperature: number;
  strataThinkingLevel: NovelcrafterStrataThinkingLevel;
  strataSamplingMode: "default" | "creative";
}

export function resolveNovelcrafterExecutionProfile(
  request: Pick<NovelcrafterStreamRequest, "feature" | "bibleTarget" | "wizardTask">
): NovelcrafterExecutionProfile;
```

- **Bảng ánh xạ tác vụ**:
  - `wizardTask` ∈ `{"blueprint", "interview", "style_dna", "next_choices"}` hoặc `feature === "bible" && bibleTarget === "chapter_summary"`:
    `{ thinkingMode: "minimal", temperature: 0.35, alwaysOnReasoningMinTemperature: 0.45, strataThinkingLevel: "off", strataSamplingMode: "default" }`.
  - `wizardTask === "polish"` hoặc `feature === "feedback"`:
    `{ thinkingMode: "light", temperature: 0.4, alwaysOnReasoningMinTemperature: 0.5, strataThinkingLevel: "low", strataSamplingMode: "default" }`.
  - `feature === "bible"` với `bibleTarget` ∈ `{"synopsis", "characters", "worldbuilding", "outline", "scenes"}`:
    `{ thinkingMode: "default", temperature: 0.65, alwaysOnReasoningMinTemperature: 0.65, strataThinkingLevel: "low", strataSamplingMode: "creative" }`.
  - `feature` ∈ `{"write", "rewrite", "expand", "brainstorm"}` hoặc `bibleTarget === "draft"` hoặc Workshop Chat:
    `{ thinkingMode: "default", temperature: 0.8, alwaysOnReasoningMinTemperature: 0.8, strataThinkingLevel: "low", strataSamplingMode: "creative" }`.
- **Ánh xạ an toàn theo Provider trong `streamProviders.server.ts`**:
  - `streamGeminiProvider`: **NEVER sets `temperature`**. `thinkingMode === "minimal"` → `buildMinimalThinkingConfig(model)` (`includeThoughts: false`); `thinkingMode === "light"` → `clampGeminiThinkingLevel(model, "low")` (`includeThoughts: true`); `"default"` → giữ nguyên hiện tại (`HIGH` trên Gemini 4, `LOW` trên Gemini 3.5).
  - `streamAnthropicProvider`: **NEVER sets `temperature`**.
  - `streamOpenAICompatibleProvider`:
    - `providerId === "openuncensored"`:
      - `thinkingLevel`: `"minimal"` → `"off"` (`reasoning_effort: "none"` trên DeepSeek/Qwen4), `"light"` → `"low"`, `"default"` → `undefined`.
      - `temperature`: với model always-on reasoning (`!modelSupportsOpenUncensoredReasoningEffort(model)` như Kimi/GLM 5.3/MiMo), dùng `Math.max(temperature, alwaysOnReasoningMinTemperature)`; còn lại dùng `temperature`.
    - `providerId === "openrouter-pay" | "openrouter-free" | "openrouter" | "grok" | "groq"`:
      - Truyền `temperature` nếu được cung cấp **và** `!model.toLowerCase().startsWith("anthropic/claude")`.
      - Nếu `thinkingMode === "minimal"` và `isOpenRouterReasoningModel(model)` (`Grok 4.7`, `GLM 5.2`): gắn `reasoning: { enabled: false }` (tuyệt đối không gắn cho `openuncensored` hoặc `groq`).

#### 6.4. Stream Timeout Guard & Typed Error Preservation (`streamRouting.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`)

```ts
export const NOVELCRAFTER_STREAM_TOTAL_TIMEOUT_MS = 270_000 as const;
export const NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS = 180_000 as const;

export class NovelcrafterStreamTimeoutError extends AppError {
  readonly reason: "total" | "idle";
  readonly timeoutMs: number;
  // statusCode = 504, code = "STREAM_TIMEOUT"
}

export interface StreamTimeoutGuard {
  /** Resets idle timer on every thinking OR token chunk. */
  touch: () => void;
  getTimeoutError: () => NovelcrafterStreamTimeoutError | null;
  dispose: () => void;
}

export function createStreamTimeoutGuard(params: {
  controller: AbortController;
  totalTimeoutMs?: number;
  idleTimeoutMs?: number;
}): StreamTimeoutGuard;

export function raceWithAbortSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T>;

export function formatNovelcrafterStreamErrorPayload(
  err: unknown,
  providerId: string
): { message: string; code: string };
```

- **Invariants**:
  - `totalTimeoutMs` (`270s`) < `maxDuration` (`300s`) → luôn kịp gửi `event: error` + hoàn tất `await onStreamComplete?.()` (giải phóng khóa Redis `nc-stream-inflight`) trước khi serverless function bị kill.
  - `idleTimeoutMs` (`180s`) được reset trên MỌI chunk `thinking` lẫn `token` → model Uncensored/Thinking tải nặng suy luận lâu không bị cắt oan, trong khi kết nối treo chết sẽ ngắt sạch.
  - `raceWithAbortSignal(promise, signal)`: nếu `signal.aborted` ngay lúc gọi thì gắn `promise.catch(() => {})` và reject ngay; khi đăng ký `signal.addEventListener("abort", onAbort, { once: true })` luôn gỡ `signal.removeEventListener("abort", onAbort)` trong `.finally()` (không rò listener khi hoàn tất bình thường) và gắn `.catch(() => {})` lên promise bị bỏ lại để tránh `UnhandledPromiseRejection`.
  - **Chống nuốt timeout giữa chừng (Mid-stream Timeout Swallow Guard)**: Trong cả `novelcrafterStreamRunner.server.ts` và `workshopChat.server.ts`, ngay sau dòng `finishReason = await raceWithAbortSignal(...)`, bắt buộc kiểm tra tường minh:
    ```ts
    const timeoutErr = timeoutGuard.getTimeoutError();
    if (timeoutErr) throw timeoutErr;
    ```
    để adapter nào tự `break` khỏi `for await` khi `signal.aborted` và resolve bình thường vẫn không thể nuốt `STREAM_TIMEOUT` hay phát nhầm `event: done`.
  - Tách `isClientAborted` khỏi `timeoutGuard.getTimeoutError()`: client chủ động cancel → không gửi `event: error`; hết timeout → gửi `event: error` với `code: "STREAM_TIMEOUT"` và không gửi `event: done`.
  - **Thứ tự & Allowlist bảo mật của `formatNovelcrafterStreamErrorPayload(err, providerId)`**:
    1. Kiểm tra `err instanceof NovelcrafterStreamTimeoutError` **ĐẦU TIÊN** (trước nhánh `providerId === "openuncensored"`) → trả `{ code: "STREAM_TIMEOUT", message: err.message }` (bảo đảm timeout của OpenUncensored không bị phân loại nhầm thành `"STREAM_ERROR"`).
    2. Kiểm tra `err instanceof AppError && CLIENT_SAFE_APP_ERROR_CODES.has(err.code)` với danh sách allowlist cục bộ cứng `["STREAM_TIMEOUT", "LOCAL_LLM_OFFLINE", "LOCAL_LLM_DISABLED", "LOCAL_LLM_BUSY", "LOCAL_QUEUE_TIMEOUT", "LOCAL_CONTEXT_OVERFLOW", "LOCAL_IMAGES_UNSUPPORTED"]` (không import từ `local-llm/errors` → giữ `AF-06`) → trả `{ code: err.code, message: redactApiSecrets(redactAlertContext(err.message)) }`. Mọi `AppError` 5xx khác (`DatabaseError`, `ExternalServiceError`, lỗi nội bộ) rơi xuống nhánh fail-closed `sanitizeError(err, true)`.
    3. Nếu `providerId === "openuncensored"` → `classifyOpenUncensoredError(err)` và bọc `redactApiSecrets(redactAlertContext(classified.message))`.
    4. Fallback mặc định → `{ code: "STREAM_ERROR", message: redactApiSecrets(redactAlertContext(sanitizeError(err, true))) }`.

#### 6.5. Native Multi-Turn Workshop Chat (`workshopChatPrompt.ts`, `workshopChat.server.ts`, `streamProviders.server.ts`, `novelcrafterStrataProvider.server.ts`)

```ts
// Import single source of truth from ./storyConstants (non-server leaf module — AF-02 clean)
import type { ProviderChatMessage } from "./storyConstants";

export interface WorkshopChatMessagesPayload {
  /** Normalized alternating messages: starts with "user", ends with "user" (containing <workshop_context> + <task> + <author_message>). */
  messages: ProviderChatMessage[];
  /** Single-string fallback for telemetry / legacy callers. */
  latestUserPrompt: string;
}

export function buildWorkshopChatMessages(
  request: WorkshopChatRequest
): WorkshopChatMessagesPayload;
```

- **Normalization Invariants**:
  1. Cắt tối đa `MAX_WORKSHOP_HISTORY_TURNS` (20) lượt gần nhất.
  2. Chạy `stripThinkTags()` trên mọi lượt `assistant`, bỏ tin nhắn rỗng sau `.trim()`.
  3. Loại bỏ các lượt `assistant` đứng đầu để lượt đầu tiên **luôn là `user`** (bắt buộc cho Anthropic & Gemini).
  4. Gộp các lượt liên tiếp cùng vai bằng `"\n\n"` để bảo đảm **luân phiên tuyệt đối `user` ↔ `assistant`** (bắt buộc cho Anthropic, Gemini, và chat template vLLM/SGLang).
  5. Bảo đảm lượt cuối cùng là `user` (nếu mảng rỗng hoặc kết thúc bằng `assistant`, nối một lượt `user` fallback); nhúng `<workshop_context>` + `<task>` (kèm Pure-Script Guard) vào lượt `user` cuối cùng này.
  6. Giữ `buildWorkshopChatPrompt(request)` hoạt động nguyên vẹn cho mọi caller/test cũ.

#### 6.6. Single-Pass XML Parser Fix (`storyWizardPrompts.ts`, `chapterDirectorPrompts.ts`)

```ts
function extractRawTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i");
  const match = regex.exec(block);
  return match ? match[1].trim() : "";
}
function extractAllRawTags(block: string, tag: string): string[] {
  /* raw, NO unescape */
}
function extractTag(block: string, tag: string): string {
  const raw = extractRawTag(block, tag);
  return raw ? unescapeXmlPromptText(raw) : "";
}
function extractAllTags(block: string, tag: string): string[] {
  return extractAllRawTags(block, tag).map(unescapeXmlPromptText);
}
```

- Container tags (`style_dna`, `interview_question`, `story_blueprint`, `codex_entry`, `chapter`, `next_choice`, `polish_edit`) **chỉ dùng `extractRawTag` / `extractAllRawTags`**.
- Leaf tags (`summary`, `tags`, `rules`, `question`, `option`, `title`, `genre`, `synopsis`, `category`, `name`, `role`, `description`, `beats`, `kind`, `beat`, `layer`, `quote`, `reason`, `replacement`, `polish_ok`) **chỉ giải mã đúng 1 lượt qua `extractTag` / `extractAllTags`**.

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Leaf Types/Labels, Pure-Language, Anti-AI-Slop, Few-Shot Style Exemplars & Anti-Verbatim-Echo**:
  - Cập nhật `src/lib/features/novelcrafter/storyConstants.ts` (khai báo SSOT `ProviderChatMessage`, `POV_LABELS`, `TENSE_LABELS` tại leaf module non-server).
  - Cập nhật `src/lib/features/novelcrafter/outputContracts.ts` (`OUTPUT_SCRIPT_PURITY_RULE` trong `OUTPUT_LANGUAGE_RULE*`, giữ `buildOutputLanguageRule("off") === ""`, thêm Anti-Verbatim-Echo & Anti-Rushing vào `buildProseOnlyContract()` mà không vi phạm TC-P15).
  - Cập nhật `src/lib/features/novelcrafter/stylePresets.ts` (thêm `exemplarVi`/`exemplarEn` không chứa `&<>` cho 8 preset, `detectDominantTextLanguage()`, `sliceStyleSampleExcerpt()`, `resolveStyleExemplar()`, mở rộng `ANTI_AI_SLOP_RULES` với EN/VI clichés, Pure-Script trung lập ngôn ngữ, Gritty Neutrality).
  - Cập nhật `src/lib/features/novelcrafter/beatDrafter.ts` và `src/lib/features/novelcrafter/promptDirectiveDefaults.ts` (Anti-Verbatim-Echo & Scene Momentum).
- [ ] **Bước 2 — Style Exemplar Wiring, Budget & Recency Voice Lock**:
  - Cập nhật `src/lib/features/novelcrafter/pruneStoryBibleForStream.ts` (giữ lát cắt `sliceStyleSampleExcerpt(...) || undefined` `<= 600` ký tự khi `styleMode === "match"` + tác vụ sinh văn xuôi + `keepStyle`).
  - Cập nhật `src/lib/features/novelcrafter/storyBibleDependencies.ts`, `src/lib/features/novelcrafter/contextBudget.ts` (drop hẳn `styleExemplar = undefined` trước khi cắt các trường khác), `src/lib/features/novelcrafter/xmlPreviewTags.ts`, và `src/lib/features/novelcrafter/promptBuilder.ts` (dùng `POV_LABELS`/`TENSE_LABELS` từ `./storyConstants`, nhúng `<style_exemplar>` có ngân sách & XML-escaped).
  - Cập nhật `src/lib/features/novelcrafter/featureDirectives.ts` (dùng `POV_LABELS`/`TENSE_LABELS` từ `./storyConstants`, chèn `buildRecencyVoiceLock()` **trước `languageRule`** để giữ `TC-P01`).
- [ ] **Bước 3 — Sửa Double-Unescaping & Wizard/Director Script Fidelity**:
  - Cập nhật `src/lib/features/novelcrafter/storyWizardPrompts.ts` và `src/lib/features/novelcrafter/chapterDirectorPrompts.ts` (tách `extractRawTag`/`extractAllRawTags` khỏi `extractTag`/`extractAllTags`, bổ sung câu script-mirroring trung lập khi `aiOutputLanguage === "off"`).
- [ ] **Bước 4 — Native Multi-Turn Workshop Chat Prompt Builder**:
  - Cập nhật `src/lib/features/novelcrafter/workshopChatPrompt.ts` (import `type { ProviderChatMessage }` từ `./storyConstants`; xuất `buildWorkshopChatMessages()` với chuẩn hóa luân phiên chặt `user`/`assistant`, strip `<think>`, gắn `<workshop_context>` + `<task>` trung lập khi `"off"` vào lượt `user` cuối; giữ `buildWorkshopChatPrompt()` tương thích ngược).
- [ ] **Bước 5 — Timeout Guard, Typed Error Codes & Task-Aware Provider Adapters**:
  - Cập nhật `src/lib/features/novelcrafter/streamRouting.server.ts` (`NovelcrafterStreamTimeoutError`, `createStreamTimeoutGuard()`, `raceWithAbortSignal()` kèm gỡ listener trong `.finally()`, `formatNovelcrafterStreamErrorPayload()` với thứ tự timeout trước OpenUncensored + allowlist 7 mã client-safe + `redactApiSecrets(redactAlertContext(...))`).
  - Cập nhật `src/lib/features/novelcrafter/streamProviders.server.ts` (dùng local union `NovelcrafterStrataThinkingLevel = "off" | "low"`, import `type { ProviderChatMessage }` từ `./storyConstants`, `resolveNovelcrafterExecutionProfile()`, `thinkingMode: "light"`, `temperature` có điều kiện an toàn theo provider, hỗ trợ native `messages[]` cho Gemini/Anthropic/OpenUncensored/OpenRouter/Groq).
  - Cập nhật `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts` (import `type { ProviderChatMessage }` từ `./storyConstants`, hỗ trợ `messages[]` đa lượt qua `fitStrataPrompt`).
- [ ] **Bước 6 — Nối Stream Runners (`novelcrafterStreamRunner.server.ts` & `workshopChat.server.ts`)**:
  - Tích hợp `resolveNovelcrafterExecutionProfile()`, `createStreamTimeoutGuard()`, `raceWithAbortSignal()`, kiểm tra tường minh `const timeoutErr = timeoutGuard.getTimeoutError(); if (timeoutErr) throw timeoutErr;` ngay sau `await`, tách `isClientAborted` vs `timeoutError`, và `formatNovelcrafterStreamErrorPayload()` vào cả hai runner; chuyển `workshopChat.server.ts` sang `buildWorkshopChatMessages()`.
- [ ] **Bước 7 — Co-Located Unit Tests & Cập Nhật Changelog**:
  - Cập nhật & bổ sung đủ các test case theo Test Contract ở toàn bộ 18 file `*.test.ts` đã khai báo (bao gồm `promptDirectiveDefaults.test.ts`, `xmlPreviewTags.test.ts`, đồng bộ `vi.mock("./streamProviders.server", importOriginal)` trong `workshopChat.server.test.ts`, và mọi test timeout dùng `vi.useFakeTimers()` để đạt chuẩn `AF-07`).
  - Ghi mục mới vào `docs/CHANGELOG.md` (kiểm tra dung lượng `< 35,000` bytes).
  - Chạy trọn bộ Verification Plan (`npm run verify` + targeted Vitest + `tests/architecture/fitness.test.ts`).

---

### 8. Test Contract

| ID        | Scope                                                                                                                  | Input / Precondition                                                                                                                                                                                    | Expected Output / Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Failure / Boundary Mode                                                                                                                                              |
| :-------- | :--------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-01** | `outputContracts.ts`                                                                                                   | `buildOutputLanguageRule("off" \| "vi" \| "en" \| undefined)`                                                                                                                                           | `"off"` → `""`; `"vi"`/`"en"`/`undefined` chứa `OUTPUT_SCRIPT_PURITY_RULE` (cấm stray Hanzi/CJK) + bảo toàn token; `buildProseOnlyContract()` chứa Anti-Verbatim-Echo & Anti-Rushing nhưng **không** chứa thẻ cấm của `TC-P15`.                                                                                                                                                                                                                                                                                                                                                                   | Không có `{{`, `</story_bible>`, `<scenes>`, `&amp;`.                                                                                                                |
| **TC-02** | `storyWizardPrompts.ts` & `chapterDirectorPrompts.ts`                                                                  | `aiOutputLanguage: "off"` với `<story_idea>` tiếng Việt vs `"vi"`/`"en"`                                                                                                                                | `"off"` **không** chứa `"Language:"` nhưng chứa gợi ý mirror script `<story_idea>`/`<preceding_prose>` + cấm Hanzi/CJK; `"vi"`/`"en"` dùng rule tường minh không mâu thuẫn.                                                                                                                                                                                                                                                                                                                                                                                                                       | `offDir.endsWith("\n") === false`.                                                                                                                                   |
| **TC-03** | `featureDirectives.ts` & `promptBuilder.ts`                                                                            | Prose (`write`, `rewrite`, `expand`, `bible:draft`) với POV/Tense/Style bật vs `styleVisibleToAI: false` vs `contextNodes: ["preceding_prose"]`                                                         | Trong `<feature_instruction>` (đứng **trước** `languageRule` để bảo toàn `TC-P01`: `.endsWith(OUTPUT_LANGUAGE_RULE)`) có `VOICE & CONTINUITY LOCK` với POV/Tense/Voice Anchor đã XML-escape; ẩn Voice Anchor khi `styleVisibleToAI: false` hoặc thiếu `"style"` trong `contextNodes`; không xuất hiện trên `feedback`/`brainstorm`/`bible:outline`.                                                                                                                                                                                                                                               | Style chứa `</feature_instruction>` phải bị escape thành `&lt;/feature_instruction&gt;`.                                                                             |
| **TC-04** | `stylePresets.ts`, `storyBibleDependencies.ts`, `pruneStoryBibleForStream.ts`, `contextBudget.ts`                      | `styleMode: "featured"` (VI vs EN manuscript, `aiOutputLanguage` override) & `styleMode: "match"` (`styleSample` dài 2,000 chars và `styleSample: "   "`)                                               | `featured`: chèn `<style_exemplar>` đúng ngôn ngữ (`exemplarVi` / `exemplarEn`, `<= 450` chars, 0 ký tự `&<>` bảo toàn `TC-B3-06`); `match`: `pruneStoryBibleForStream` cắt `styleSample` `<= 600` chars cho prose slots và trả `undefined` nếu `styleSample` chỉ toàn khoảng trắng; `styleVisibleToAI: false` hoặc non-prose slot → `undefined` / không chèn; `capBibleDependenciesToBudget` bỏ hẳn `styleExemplar = undefined` trước khi cắt `characters`.                                                                                                                                      | `"café résumé"` không bị nhận nhầm là `"vi"`; `"Đà Lạt"` nhận đúng `"vi"`.                                                                                           |
| **TC-05** | `stylePresets.ts`, `beatDrafter.ts`, `promptDirectiveDefaults.ts`                                                      | `ANTI_AI_SLOP_RULES`, `buildSingleBeatWriteInstruction`, `DEFAULT_PROMPT_DIRECTIVES`                                                                                                                    | Chứa EN clichés (`palpable`, `tapestry`, `beacon`, `symphony`), VI clichés (`khóe môi nhếch lên`, `hơi thở khựng lại`, `không biết nói gì`), Pure-Script (không chứa `"Vietnamese"`/`"natural English"`/`"in their language"`/`"Language:"`), Gritty Neutrality, và Anti-Verbatim-Echo.                                                                                                                                                                                                                                                                                                           | `resolveEffectiveStylePrompt` vẫn giữ đúng output cũ cho `match`/`custom`.                                                                                           |
| **TC-06** | `streamProviders.server.ts` & `novelcrafterStreamRunner.server.ts`                                                     | `wizardTask: "blueprint"` / `"polish"` / `feature: "write"` trên Gemini 4, Claude 5.5, DeepSeek V4.1, Kimi K3.1 Pro, Grok 4.7, Strata Local                                                             | DeepSeek `blueprint` → `reasoning_effort: "none"`, `temperature: 0.35`; DeepSeek `polish` → `reasoning_effort: "low"`, `temperature: 0.4`; Kimi `blueprint` → không có `reasoning_effort`, `temperature: 0.45`; Gemini 4 `blueprint` → `thinkingConfig: { thinkingLevel: "LOW", includeThoughts: false }`, **KHÔNG có `temperature`**; Claude 5.5 → **KHÔNG có `temperature`**; Grok 4.7 `blueprint` → `reasoning: { enabled: false }`, `temperature: 0.35`; OpenRouter Claude fallback → **KHÔNG có `temperature`**; Strata `blueprint` → `thinkingLevel: "off", sampling: { mode: "default" }`. | Không bao giờ gửi `provider`/`reasoning`/`stream_options` lên `openuncensored`.                                                                                      |
| **TC-07** | `streamRouting.server.ts`, `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`                              | Provider treo không trả chunk (idle timeout), provider thoát sớm `for await` khi `signal.aborted` và resolve bình thường (mid-stream timeout), hoặc chạy quá tổng thời gian — dùng `vi.useFakeTimers()` | Phát `event: error` với `"code":"STREAM_TIMEOUT"` (kể cả trên `providerId === "openuncensored"`), **không** phát `event: done`, abort upstream `AbortSignal`, gỡ listener `abort` trong `.finally()`, và gọi `onStreamComplete()` đúng 1 lần; nếu upstream phát `thinking` trước mốc idle thì idle timer được reset và stream tiếp tục thành công.                                                                                                                                                                                                                                                | Client abort (`signal.abort()` / `reader.cancel()`) không phát `event: error` và vẫn gọi `onStreamComplete()` đúng 1 lần; không phát sinh UnhandledPromiseRejection. |
| **TC-08** | `novelcrafterStreamRunner.server.ts`, `workshopChat.server.ts`, `streamRouting.server.ts`                              | Provider ném `StrataOfflineError`, `StrataDisabledError`, `StrataQueueFullError` (client-safe allowlist) vs `DatabaseError` / `ExternalServiceError` (5xx không trong allowlist)                        | SSE `error` giữ nguyên `code`: `LOCAL_LLM_OFFLINE`, `LOCAL_LLM_DISABLED`, `LOCAL_LLM_BUSY` (Loại C update cho `TC-B5-09`) với thông điệp an toàn đã chạy cả `redactAlertContext()` + `redactApiSecrets()`; `DatabaseError`/`ExternalServiceError` fail-closed về `code: "STREAM_ERROR"` và thông điệp chung.                                                                                                                                                                                                                                                                                      | Lỗi chứa `AIza...`, `ou-...`, `sk-...` luôn bị redact trước khi gửi SSE.                                                                                             |
| **TC-09** | `workshopChatPrompt.ts`, `workshopChat.server.ts`, `streamProviders.server.ts`, `novelcrafterStrataProvider.server.ts` | Hội thoại 25 lượt có lượt `assistant` dẫn đầu, 2 lượt `user` liên tiếp, và thẻ `<think>` trong lượt `assistant`                                                                                         | Cắt còn 20 lượt, bỏ `assistant` dẫn đầu, gộp lượt trùng vai, xóa `<think>`, đảm bảo lượt đầu và cuối là `user` (lượt cuối bọc `<workshop_context>` + `<task>`), map sang `role: "model"` cho Gemini & Strata, `role: "assistant"` cho Anthropic & OpenAI-compat.                                                                                                                                                                                                                                                                                                                                  | Mọi lượt đều không rỗng; `buildWorkshopChatPrompt()` cũ vẫn pass 100% test cũ.                                                                                       |
| **TC-10** | `storyWizardPrompts.ts` & `chapterDirectorPrompts.ts`                                                                  | Blueprint/Interview/StyleDNA/NextChoices/Polish chứa `&lt;name&gt;Decoy&lt;/name&gt;` và `&amp;lt;literal&amp;gt;` bên trong thẻ lá                                                                     | Parse đúng thẻ thật (không bị `&lt;name&gt;` giải mã sớm cướp thẻ), trả về literal `&lt;literal&gt;` (chỉ giải mã 1 lượt), và `parseChapterPolishOutput` khớp chính xác `chapterProse.includes(quote)` khi câu gốc chứa `<` hoặc `&`.                                                                                                                                                                                                                                                                                                                                                             | Không double-decode `&amp;lt;` thành `<`.                                                                                                                            |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Wiring Probes (Kiểm chứng nối mạch thực tế)

1. **Targeted NovelCrafter Unit Suite**:
   ```powershell
   npx vitest run --reporter=dot src/lib/features/novelcrafter/outputContracts.test.ts src/lib/features/novelcrafter/stylePresets.test.ts src/lib/features/novelcrafter/beatDrafter.test.ts src/lib/features/novelcrafter/promptDirectiveDefaults.test.ts src/lib/features/novelcrafter/storyBibleDependencies.test.ts src/lib/features/novelcrafter/contextBudget.test.ts src/lib/features/novelcrafter/pruneStoryBibleForStream.test.ts src/lib/features/novelcrafter/xmlPreviewTags.test.ts src/lib/features/novelcrafter/storyWizardPrompts.test.ts src/lib/features/novelcrafter/chapterDirectorPrompts.test.ts src/lib/features/novelcrafter/featureDirectives.test.ts src/lib/features/novelcrafter/promptBuilder.test.ts src/lib/features/novelcrafter/promptStudioPreview.test.ts src/lib/features/novelcrafter/streamRequestBody.test.ts src/lib/features/novelcrafter/workshopChatPrompt.test.ts src/lib/features/novelcrafter/streamRouting.server.test.ts src/lib/features/novelcrafter/streamProviders.server.test.ts src/lib/features/novelcrafter/novelcrafterStrataProvider.server.test.ts src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts src/lib/features/novelcrafter/workshopChat.server.test.ts src/lib/features/novelcrafter/collectNovelcrafterText.server.test.ts src/app/api/novelcrafter/stream/route.test.ts src/app/api/novelcrafter/workshop-chat/route.test.ts
   ```
2. **Architecture Fitness Gate (`AF-01..AF-07`)**:
   ```powershell
   npx vitest run --reporter=dot tests/architecture/fitness.test.ts
   ```
3. **Full Verification Gate (PowerShell 5.1)**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand
   ```
4. **CHANGELOG Cap Check**:
   ```powershell
   (Get-Item docs/CHANGELOG.md).Length
   ```
   (Bắt buộc `< 35,000` bytes).

#### Negative Probes (Kiểm chứng phản chứng)

- **NP-01 (Zero Language Override Leakage)**: `buildNovelcrafterUserPrompt({ ..., aiOutputLanguage: "off" })` và `buildPromptStudioPreview("write:auto", undefined, undefined, "off")` tuyệt đối không chứa `"Language:"`.
- **NP-02 (No Forbidden Temperature on Gemini & Anthropic)**: Kiểm chứng bằng mock call inspection rằng `streamGeminiProvider` và `streamAnthropicProvider` (cũng như OpenRouter `anthropic/claude-*`) **không bao giờ** có thuộc tính `"temperature"` trong payload gửi SDK.
- **NP-03 (No OpenRouter Params on OpenUncensored)**: Kiểm chứng mọi task (`blueprint`, `polish`, `write`, `workshop`) gọi `openuncensored` **không bao giờ** chứa `provider`, `reasoning`, `include_reasoning`, `plugins`.
- **NP-04 (Style Privacy & Visibility)**: Khi `styleVisibleToAI: false` hoặc `contextNodes` bỏ `"style"`, cả `<style>`, `<style_exemplar>`, `Voice Anchor` trong Recency Voice Lock, lẫn `prunedBible.styleSample` đều bị loại bỏ hoàn toàn.
- **NP-05 (Fake Timers Only — AF-07)**: Không file test nào sử dụng `setTimeout` thật không có `vi.useFakeTimers()`; `tests/architecture/fitness.test.ts` pass với `staleEntries === []` và 0 vi phạm mới.
- **NP-06 (No Double-Unescaping / XML Injection)**: Escaped closing tags trong `style`, `styleSample`, `braindump`, `codex_entry` không thể phá vỡ khối `<feature_instruction>` hay `<story_blueprint>`; `&amp;lt;` chỉ giải mã đúng 1 lần thành `&lt;`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi Ro & Kịch Bản Đối Kháng (Adversarial Timeline)                                                                                                                                  | Tác Động   | Phương Án Phòng Ngừa Kỹ Thuật (Technical Controls)                                                                                                                                                                                                                                            |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Provider bỏ qua `AbortSignal` khi treo mạng** → `for await` kẹt vô hạn quá `maxDuration = 300s`, Vercel kill process trước `finally`, rò khóa Redis `nc-stream-inflight` 360s. | Cao        | Bọc lời gọi provider bằng `raceWithAbortSignal(providerPromise, streamAc.signal)` + tổng timeout `270_000ms` (< 300s) + idle timeout `180_000ms`; luôn gắn `.catch(() => {})` tránh UnhandledPromiseRejection và gọi `timeoutGuard.dispose()` + `await onStreamComplete?.()` trong `finally`. |
| **2. Timeout abort bị nhầm thành client abort** → `safeEnqueue` nuốt `event: error` khiến UI treo lặng thinh không biết tại sao dừng.                                               | Cao        | Tách riêng cờ `isClientAborted` khỏi `timeoutGuard.getTimeoutError()`; cho phép `safeEnqueue(errFrame, { allowOnTimeout: true })` khi nguyên nhân dừng là timeout chứ không phải client hủy.                                                                                                  |
| **3. Idle timeout cắt oan model Thinking/Uncensored tải nặng** (mất 1–3 phút suy luận trước token văn xuôi đầu tiên).                                                               | Cao        | Đặt `NOVELCRAFTER_STREAM_IDLE_TIMEOUT_MS = 180_000` (3 phút) và gọi `timeoutGuard.touch()` trên **cả** chunk `thinking` lẫn chunk `token`.                                                                                                                                                    |
| **4. Gửi `temperature` lên Gemini 3/4 hoặc Anthropic Claude 5.5** → Gemini loop suy luận, Anthropic trả `400 Bad Request`.                                                          | Cao        | Cấm cứng gửi `temperature` trong `streamGeminiProvider`, `streamAnthropicProvider`, và nhánh OpenRouter `anthropic/claude-*`; kiểm chứng bằng Negative Probe `NP-02`.                                                                                                                         |
| **5. Workshop Chat gửi lịch sử lỗi luân phiên vai (`assistant` đầu tiên hoặc 2 `user` liền nhau)** → Anthropic / Gemini / vLLM từ chối với HTTP 400.                                | Trung bình | Hàm chuẩn hóa `buildWorkshopChatMessages()` loại `assistant` dẫn đầu, gộp tin nhắn liền kề cùng vai, lọc `<think>`, và bảo đảm luôn kết thúc bằng `user` chứa `<workshop_context>` + `<task>`.                                                                                                |
| **6. Prompt Injection qua `styleSample` hoặc `style` vào `<style_exemplar>` / Recency Voice Lock** → phá vỡ thẻ `</story_bible>` hoặc `</feature_instruction>`.                     | Cao        | Luôn chạy `escapeXmlPromptText()` lên toàn bộ `styleExemplar` và `styleAnchor` trước khi ghép XML; giới hạn cứng `<= 600` chars (`styleSample`) và `<= 180` chars (`Voice Anchor`).                                                                                                           |
| **7. `<style_exemplar>` làm tràn ngân sách ngữ cảnh trên model 32K (`strata-local`)** hoặc phá vỡ test cũ của `pruneStoryBibleForStream` / `resolveEffectiveStylePrompt`.           | Trung bình | Giữ `resolveEffectiveStylePrompt()` không đổi; đưa `styleExemplar` thành field riêng trong `SelectedBibleDependencies` & `capBibleDependenciesToBudget()` (cắt giảm đầu tiên khi tràn); cập nhật Loại C có kiểm soát trong `pruneStoryBibleForStream.test.ts`.                                |

---

**Review & Critic**: `@reviewer` Revision 2 (`0 [BLOCKER]`, `0 [MAJOR]`, `0 [MINOR]`) + Fresh Zero-History Independent Critic Pass (`CRITIC_VERDICT: AGREE`).

[PLAN_APPROVED]
