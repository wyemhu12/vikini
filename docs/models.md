# Danh sách Model và Tính năng - Vikini

> **Updated**: 2026-12-24  
> **Nguồn**: [Google AI - Gemini Models](https://ai.google.dev/gemini-api/docs/models), [What's new in Gemini 4 Neon](https://aistudio.google.com/docs/whats-new-gemini-4-neon), [Anthropic Claude Docs](https://docs.anthropic.com/), [OpenUncensored Models](https://openuncensored.com/models), [Venice AI Docs](https://docs.venice.ai/), [OpenRouter](https://openrouter.ai), [Groq Cloud](https://console.groq.com/docs/models), [Strata Local Inference Engine](https://github.com/Niko1221/Strata)

> [!NOTE]
> Để tham khảo hướng dẫn phân bổ model cho AI Coding Agents, xem [Agent Task-to-Model Routing Guide](../.agents/README.md#agent-task-to-model-routing).

---

## Bảng Tổng Hợp & Giá API 15 Model Khả Dụng (Model Picker & Bảng So Sánh — 12/2026)

Nhóm UI sắp xếp theo hãng (`uiGroup`), ưu tiên **Gemini** lên đầu tiên, hiển thị **Ngữ cảnh**, nhãn **Miễn phí / Trả phí** (`isFree`), huy hiệu **Mặc định** (`resolveEffectiveDefaultModel`), và nút **So sánh & Bảng giá** ở thanh footer khung chọn model (`ModelComparisonDialog`, SSOT tại `src/lib/core/modelPricing.ts`).

- **System Default Chat Model (`DEFAULT_MODEL`)**: `openai/gpt-oss-120b` (Groq Free Tier). Người dùng có thể ghim model mặc định cá nhân trên `profiles.default_model` bằng nút ngôi sao trong Model Picker (`PATCH /api/user/default-model`).
- **Gemini Utility Model (`DEFAULT_GEMINI_UTILITY_MODEL`)**: `gemini-3.5-flash-lite`, tách riêng cho các tác vụ nội bộ `@google/genai` (`autoTitleEngine.ts` với fallback `gemini-4-hydrogen`, `describe-image`, `generate-image`, `prompt-suggest`, `fileProcessors.ts`).
- **Unified `@google/genai` Factory (`src/lib/core/genaiClient.ts`)**: Toàn bộ 6 điểm khởi tạo `GoogleGenAI` đều đi qua `createGenAIClient()` / `getGenAIClient()` với top-level `apiVersion: "v1beta"` trên `@google/genai@^3.8.0`.

| Nhóm UI (`uiGroup`) | Model ID                                       | Tên hiển thị                                 | Input / Output / Cache (`USD / 1M`)                      | Ngữ cảnh / Out | Vision / PDF | Suy luận (`default`)                           | Routing Backend                                               |
| :------------------ | :--------------------------------------------- | :------------------------------------------- | :------------------------------------------------------- | :------------: | :----------: | :--------------------------------------------- | :------------------------------------------------------------ |
| **Gemini**          | `gemini-3.5-flash-lite`                        | Gemini 3.5 Flash-Lite                        | `$0.30 / $2.50 / $0.03`                                  |    1M / 64K    |   ✅ / ✅    | Tùy chỉnh (`off`; hỗ trợ `minimal`–`high`)     | Google Gemini Direct (`DEFAULT_GEMINI_UTILITY_MODEL`)         |
| **Gemini**          | `gemini-4-hydrogen`                            | Gemini 4 Hydrogen                            | `$1.50 / $7.50 / $0.075`                                 |    1M / 64K    |   ✅ / ✅    | Luôn bật (`high`; `low`–`xhigh`)               | Google Gemini Direct                                          |
| **Gemini**          | `gemini-4-neon`                                | Gemini 4 Neon                                | `$3.00 / $15.00 / $0.15`                                 |    1M / 64K    |   ✅ / ✅    | Luôn bật (`high`; `low`–`xhigh`)               | Google Gemini Direct (Paid-tier)                              |
| **Claude**          | `claude-haiku-5-5`                             | Claude 5.5 Haiku                             | `$0.10 / $0.50 / $0.01` (`>100K`: `$0.50/$2.50/$0.05`)   |   1M / 128K    |   ✅ / ✅    | Tùy chỉnh (`off` / `high`)                     | Anthropic Direct → OpenRouter (`anthropic/claude-haiku-5.5`)  |
| **Claude**          | `claude-sonnet-5-5`                            | Claude 5.5 Sonnet                            | `$2.00 / $10.00 / $0.10`                                 |   1M / 128K    |   ✅ / ✅    | Tùy chỉnh (`off` / `high`)                     | Anthropic Direct → OpenRouter (`anthropic/claude-sonnet-5.5`) |
| **DeepSeek**        | `deepseek-v4.1-flash-1214-uncensored-thinking` | DeepSeek V4.1 Flash Uncensored (Thinking)    | `$0.33 / $1.32 / $0.015`                                 |    1M / 64K    |   ✅ / ❌    | Tùy chỉnh (`high`; `off`/`low`/`high`/`xhigh`) | OpenUncensored (`https://api.openuncensored.com/v1`)          |
| **Kimi**            | `kimi-k3.1-pro-uncensored`                     | Kimi K3.1 Pro Uncensored                     | Từ `$1.50 / $3.00 / $0.15`                               |    1M / 64K    |   ❌ / ❌    | Tích hợp                                       | OpenUncensored (`https://api.openuncensored.com/v1`)          |
| **Qwen**            | `qwen4-35b-a3b-uncensored`                     | Qwen4 35B A3B Uncensored                     | `$0.12 / $0.60 / $0.024`                                 |    1M / 64K    |   ✅ / ❌    | Tùy chỉnh (`off`; `off`/`low`/`high`/`xhigh`)  | OpenUncensored (`https://api.openuncensored.com/v1`)          |
| **MiMo**            | `mimo-v2.6-flash-uncensored-thinking`          | MiMo V2.6 Flash Uncensored (Thinking)        | Từ `$0.462 / $1.50 / $0.15`                              |    1M / 64K    |   ❌ / ❌    | Tích hợp                                       | OpenUncensored (`https://api.openuncensored.com/v1`)          |
| **Mistral**         | `venice-uncensored-1-2`                        | Mistral Uncensored 1.2                       | `$0.20 / $0.90 / —`                                      |   128K / 8K    |   ✅ / ❌    | Không có                                       | Venice AI Direct (`https://api.venice.ai/api/v1`)             |
| **Grok**            | `x-ai/grok-4.7`                                | Grok 4.7                                     | `$2.00 / $6.00 / $0.50`                                  |    500K / —    |   ✅ / ❌    | Tích hợp                                       | OpenRouter                                                    |
| **GLM**             | `z-ai/glm-5.2`                                 | GLM 5.2                                      | `$0.76 / $2.42 / $0.14`                                  |    1M / 64K    |   ❌ / ❌    | Tùy chỉnh (`off` / `high`)                     | OpenRouter (CoreWeave FP4)                                    |
| **GLM**             | `glm-5.3-uncensored`                           | GLM 5.3 Uncensored                           | Từ `$0.39 / $1.32 / $0.15`                               |    1M / 64K    |   ❌ / ❌    | Tích hợp                                       | OpenUncensored (`https://api.openuncensored.com/v1`)          |
| **Groq**            | `openai/gpt-oss-120b` _(Mặc định hệ thống)_    | GPT-OSS 120B                                 | **Miễn phí** (`$0`; 30 RPM / 1K RPD / 8K TPM / 200K TPD) |   131K / 8K    |   ❌ / ❌    | Tích hợp                                       | Groq Cloud (`isGroqModel`)                                    |
| **Local Models**    | `strata-local`                                 | Orcarouter-qwen3.8-flash-next-uncensored-iq3 | **Miễn phí** (`$0`, máy cục bộ)                          |   32K / 16K    |   ❌ / ❌    | Tùy chỉnh (`off` / `low` / `medium` / `high`)  | Strata Local Engine (`127.0.0.1:8080`)                        |

---

## Gemini 4 & Gemini 3.5 Series

> [!IMPORTANT]
> **Gemini 4 Hydrogen & Neon Architecture & Policy (12/2026)**:
>
> - **Always-On Thinking (`high` mặc định)**: `gemini-4-hydrogen` và `gemini-4-neon` không cho phép tắt thinking (`off`) và không hỗ trợ `minimal` (trả HTTP 400 nếu gửi lên). Các bậc hợp lệ là `low`, `medium`, `high` (**mặc định** theo docs Google), `xhigh` — gửi qua enum chữ hoa `@google/genai` `ThinkingLevel` (`toGeminiSdkThinkingLevel()`). Khi người dùng chọn `off` hoặc `minimal`, hệ thống tự clamp lên `ThinkingLevel.LOW`.
> - **Định vị dòng Gemini 4**: `Gemini 4 Hydrogen` (tốc độ cao, cân bằng) → `Gemini 4 Neon` (suy luận sâu hiệu suất cao, cân bằng tốc độ & chi phí ở tầm frontier) → `Gemini 4 Carbon` (flagship dài hạn, chưa bật trong Vikini).
> - **Implicit Context Caching Only**: Tự động chiết khấu 95% trên tiền tố lặp lại đạt tối thiểu **`4,096` tokens**; không hỗ trợ Explicit Context Caching (`caches.create()` bỏ qua `gemini-4*`). Hit cache được trích xuất qua `usageMetadata.cachedContentTokenCount` (phát qua SSE `meta` và lưu vào `messages.meta`).
> - **Sampling Parameters Sanitization**: Không gửi `temperature`, `top_p`, `top_k`, `candidateCount` cho Gemini 3+/4+ (Gemini 4 cố định `1.0 / 0.95 / 64 / 1`); tuyệt đối không gửi đồng thời `thinkingLevel` và `thinkingBudget`.
> - **Auto-Title Headroom (`autoTitleEngine.ts`)**: Dùng `gemini-3.5-flash-lite` (`ThinkingLevel.MINIMAL`, `maxOutputTokens: 15/20`) làm primary và `gemini-4-hydrogen` (`ThinkingLevel.LOW`, sàn `maxOutputTokens >= 256`) làm fallback để tránh thinking tokens cắt cụt tiêu đề.
> - **15-Minute Timeout**: Áp dụng `TIMEOUT_CONFIG.ARGON = 900,000ms` (15 phút) trên self-hosted Node.js (Oracle Cloud / Coolify; `maxDuration = 800s` giữ lại cho tương thích serverless).
> - **Paid-Tier Only**: `gemini-4-neon` chỉ khả dụng trên khóa API Gemini trả phí.

### gemini-4-hydrogen & gemini-4-neon

| Thuộc tính                | Giá trị                                                                                                                          |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------------------- |
| **Tên hiển thị**          | Gemini 4 Hydrogen / Gemini 4 Neon                                                                                                |
| **Đơn giá API**           | Hydrogen: `$1.50` in / `$7.50` out / `$0.075` cache · Neon: `$3.00` in / `$15.00` out / `$0.15` cache (per 1M tokens)            |
| **Alias tương thích**     | `gemini-3.8-flash`, `gemini-3-flash-preview` → `gemini-4-hydrogen`; `gemini-4-argon`, `gemini-4-argon-preview` → `gemini-4-neon` |
| **Unified context limit** | 1,048,576 (1M)                                                                                                                   |
| **Output token limit**    | 65,536 (64K streaming standard)                                                                                                  |
| **Inputs**                | Text, Image, Video, Audio, PDF                                                                                                   |
| **Outputs**               | Text                                                                                                                             |

**Supported Features:**

| Feature                            | Status                                                             |
| ---------------------------------- | ------------------------------------------------------------------ |
| Thinking Mode                      | ✅ Always-On (`low`, `medium`, `high` default, `xhigh` — no `off`) |
| Search Grounding                   | ✅ Supported (with Tool Context Circulation)                       |
| URL Context                        | ✅ Supported                                                       |
| Function Calling                   | ✅ Supported                                                       |
| Code Execution                     | ✅ Supported                                                       |
| Structured Outputs                 | ✅ Supported                                                       |
| Implicit Caching                   | ✅ Automatic (95% discount, min `4,096` tokens)                    |
| Explicit Caching (`caches.create`) | ❌ Not supported                                                   |
| Image Generation                   | ❌ Not supported                                                   |

---

### gemini-3.5-flash-lite

| Thuộc tính             | Giá trị                                                  |
| :--------------------- | :------------------------------------------------------- |
| **Tên hiển thị**       | Gemini 3.5 Flash-Lite (`DEFAULT_GEMINI_UTILITY_MODEL`)   |
| **Đơn giá API**        | `$0.30` in / `$2.50` out / `$0.03` cache (per 1M tokens) |
| **Input token limit**  | 1,048,576 (1M)                                           |
| **Output token limit** | 65,536 (64K)                                             |
| **Category**           | Low-latency                                              |
| **Thinking Levels**    | `off`, `minimal`, `low`, `medium`, `high`                |
| **Explicit Caching**   | ✅ Supported via `v1beta` (`contextCache.ts`)            |

---

### Nano Banana 3 & Backup Models (Image Studio)

| Model ID                  | Tên hiển thị            | Độ phân giải                                 | Tính năng chính                                                                                                                                                                                                                                                                                                | Quyền / Gating                             |
| :------------------------ | :---------------------- | :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------- |
| `gemini-nano-banana-3`    | Nano Banana 3           | `1K`, `2K`, `4K`, `8K`                       | 6 chế độ (`create`, `edit_mask` + Hard Mask & refs, `upscale` 1–14, `svg_layering`, `layers` 4 presets, `perception`), 14 tỷ lệ, Custom Dimensions, tối đa 14 refs (Ảnh + PDF `<= 3` + Video `<= 2`), PNG/JPEG, `transparent`/`opaque`, grounding                                                              | `pro` / `admin` hoặc `basic` + Gemini BYOK |
| `gemini-nano-banana-2.1`  | Nano Banana 2.1         | `1K`, `2K` (`4K` Pro/BYOK)                   | `create`, `edit_mask`, 14 tỷ lệ, grounding, tối đa 14 refs (Ảnh + Video `<= 2`)                                                                                                                                                                                                                                | Mọi user (mặc định `basic` không BYOK)     |
| `gemini-3.1-flash-image`  | Nano Banana 2           | `0.5K` (`"512"`), `1K`, `2K` (`4K` Pro/BYOK) | `create`, `edit_mask`, 14 tỷ lệ (`1:4`/`4:1`/`1:8`/`8:1`), tối đa 14 refs (Ảnh + Video `<= 2`)                                                                                                                                                                                                                 | Mọi user (Backup)                          |
| `qwen-image-3-uncensored` | Qwen Image 3 Uncensored | `1K`                                         | `create`-only, `high detail / uncensored`, `$0.04`/ảnh, 5 tỷ lệ (`1:1`, `16:9`, `9:16`, `3:2`, `2:3`) + `auto`, tối đa `1,500` ký tự prompt, `0` refs, `b64_json` qua OpenUncensored (`POST /v1/images/generations`)                                                                                           | Chỉ `pro` / `admin` (không mở bằng BYOK)   |
| `chroma`                  | Chroma                  | `1K`                                         | `create`-only, `general / uncensored`, 5 tỷ lệ (`1:1`, `16:9`, `9:16`, `3:2`, `2:3`) + `auto`, tối đa `1,500` ký tự prompt, `0` refs, `b64_json` qua OpenUncensored (`POST /v1/images/generations`)                                                                                                            | Chỉ `pro` / `admin` (không mở bằng BYOK)   |
| `lustify-v8`              | Lustify v8              | `1K`                                         | `create`-only, `photorealistic / uncensored`, 5 tỷ lệ (`<= 1280px` mỗi cạnh: `1024×1024`, `1280×720`, `720×1280`, `1248×832`, `832×1248`), `variants: 1..4`, tối đa `1,500` ký tự prompt, `0` refs, `format: "webp"`, `safe_mode: false`, `hide_watermark: true` qua Venice AI (`POST /api/v1/image/generate`) | Chỉ `pro` / `admin` (không mở bằng BYOK)   |

> [!NOTE]
> Giao tiếp qua Gemini Interactions API (`v1beta`, `timeout: 300_000` ms). Các model cũ (`gemini-3-pro-image*`, `gpt-image-2`, `dall-e-3`, `flux-schnell`) đã được gỡ bỏ khỏi lựa chọn tạo mới và gắn nhãn `Legacy` trong Gallery. `lustify-v8` được khôi phục trực tiếp qua **Venice AI** (`VENICE_API_KEY`, `POST https://api.venice.ai/api/v1/image/generate`) cho hạng `pro`/`admin`.

---

## Anthropic Claude 5.5 Series

| Model ID            | Tên hiển thị      | Ngữ cảnh | Max Output | Đơn giá API (`USD / 1M`)                                             | Thinking Mode              | Routing                                                       |
| :------------------ | :---------------- | :------: | :--------: | :------------------------------------------------------------------- | :------------------------- | :------------------------------------------------------------ |
| `claude-haiku-5-5`  | Claude 5.5 Haiku  |    1M    |    128K    | `<=100K`: `$0.10 / $0.50 / $0.01` · `>100K`: `$0.50 / $2.50 / $0.05` | ✅ Adaptive (`off`/`high`) | Anthropic Direct → OpenRouter (`anthropic/claude-haiku-5.5`)  |
| `claude-sonnet-5-5` | Claude 5.5 Sonnet |    1M    |    128K    | `$2.00 / $10.00 / $0.10`                                             | ✅ Adaptive (`off`/`high`) | Anthropic Direct → OpenRouter (`anthropic/claude-sonnet-5.5`) |

---

## OpenUncensored Series (Creative Writing & Minimal Refusal — 12/2026)

Vikini kết nối trực tiếp tới `https://api.openuncensored.com/v1` qua `src/lib/core/openUncensoredClient.ts` (khóa môi trường `OPENUNCENSORED_API_KEY`), tránh proxy web `https://openuncensored.com/api/v1` (giới hạn idle 120s). Toàn bộ 5 model OpenUncensored có nhãn `Uncensored` trong tên hiển thị, `contextWindow = 1,048,576` (1M), và `maxOutputTokens = 65,536` (`OPENUNCENSORED_MAX_OUTPUT_TOKENS`).

| Model ID                                       | Tên hiển thị                              | Category    | Inputs      | Đơn giá API (`USD / 1M`)    | Reasoning Effort (`off`/`low`/`high`/`xhigh`) | Phiên mới (Default Thinking) |
| :--------------------------------------------- | :---------------------------------------- | :---------- | :---------- | :-------------------------- | :-------------------------------------------- | :--------------------------- |
| `deepseek-v4.1-flash-1214-uncensored-thinking` | DeepSeek V4.1 Flash Uncensored (Thinking) | Reasoning   | Text, Image | `$0.33 / $1.32 / $0.015`    | ✅ Có (`none`/`low`/`high`/`xhigh`)           | `high` (không gửi override)  |
| `kimi-k3.1-pro-uncensored`                     | Kimi K3.1 Pro Uncensored                  | Reasoning   | Text        | Từ `$1.50 / $3.00 / $0.15`  | ❌ Không có công tắc `reasoning_effort`       | Không gửi                    |
| `qwen4-35b-a3b-uncensored`                     | Qwen4 35B A3B Uncensored                  | Low-latency | Text, Image | `$0.12 / $0.60 / $0.024`    | ✅ Có (`none`/`low`/`high`/`xhigh`)           | `off` (mặc định upstream)    |
| `mimo-v2.6-flash-uncensored-thinking`          | MiMo V2.6 Flash Uncensored (Thinking)     | Reasoning   | Text        | Từ `$0.462 / $1.50 / $0.15` | ❌ Không có công tắc `reasoning_effort`       | Không gửi (sàn `16,384`)     |
| `glm-5.3-uncensored`                           | GLM 5.3 Uncensored                        | Reasoning   | Text        | Từ `$0.39 / $1.32 / $0.15`  | ❌ Không có công tắc `reasoning_effort`       | Không gửi                    |

- **Streaming & Post-Processing (`openuncensored-stream.ts`, `openUncensoredHelpers.ts`, `thinkTags.ts`)**: Trích xuất suy luận từ `delta.reasoning_content` / `delta.reasoning` / `reasoning_details` và tách thẻ `<think>...</think>` qua `createThinkTagStreamSplitter()`. Khi reasoning bật, sàn `max_tokens` được nâng tối thiểu `16,384`; trả lỗi `empty_response` (502) nếu không sinh cả text lẫn reasoning và phát `emptyAnswerNotice` nếu chỉ có reasoning.
- **Timeout**: `TIMEOUT_CONFIG.OPENUNCENSORED = 300,000ms` (5 phút) và `TIMEOUT_CONFIG.OPENUNCENSORED_DEEP_THINKING = 480,000ms` (8 phút cho `high`/`xhigh`).
- **Tách biệt khỏi GLM 5.2 OpenRouter**: `isGLMModel()` loại trừ `isOpenUncensoredModel()`, nên `glm-5.3-uncensored` không nhận cấu hình CoreWeave FP4 của `z-ai/glm-5.2`.

---

## Venice AI Direct Series (`pro` / `admin` Only — 12/2026)

Vikini kết nối trực tiếp tới `https://api.venice.ai/api/v1` qua `src/lib/core/veniceClient.ts` / `veniceHelpers.ts` (khóa server-only tùy chọn `VENICE_API_KEY`):

- **Chat (`venice-uncensored-1-2` — Mistral Uncensored 1.2)**: Alias tương thích `mistralai/mistral-uncensored-1.2`, ngữ cảnh `128,000` (`128K`), đầu ra tối đa `8,192`, Vision đa ảnh, Function Calling (`generate_image`), không có chế độ thinking, giá `$0.20` input / `$0.90` output mỗi 1M tokens. Bật **Web Search** qua nút gạt hiện có (`venice_parameters.enable_web_search: "on" | "off"`, `enable_web_citations: true`, `include_search_results_in_stream: true`, `include_venice_system_prompt: false`); `venice-stream.ts` trích xuất `web_search_citations` trên mọi SSE chunk (gồm chunk `choices: []`), lọc URL `http:`/`https:`, phát `event: meta` `{ type: "sources" }` và lưu DB. Timeout: `TIMEOUT_CONFIG.VENICE = 300,000ms` (5 phút).
- **Image (`lustify-v8` — Lustify v8)**: Gọi `POST https://api.venice.ai/api/v1/image/generate` qua `veniceImageService.server.ts` (`width`/`height <= 1280`, `variants: 1..4`, `format: "webp"`, `safe_mode: false`, `hide_watermark: true`, `return_binary: false`, `embed_exif_metadata: false`, prompt `<= 1,500` ký tự, kiểm tra magic bytes). Khóa cứng `requiresProRankOnly: true` (chỉ `pro`/`admin`, không mở khóa bằng Gemini BYOK, không bypass `tryClaimBatchGenSlot`).

---

## xAI Grok, Z.ai GLM 5.2 & Groq Cloud

### x-ai/grok-4.7

| Thuộc tính         | Giá trị                                  |
| :----------------- | :--------------------------------------- |
| **Tên hiển thị**   | Grok 4.7                                 |
| **Context window** | 500,000 (500K)                           |
| **Đơn giá API**    | `$2.00` in / `$6.00` out / `$0.50` cache |
| **Inputs**         | Text, Image (Vision)                     |
| **Provider**       | OpenRouter (`providerId: grok`)          |

### z-ai/glm-5.2

| Thuộc tính             | Giá trị                                                  |
| :--------------------- | :------------------------------------------------------- |
| **Tên hiển thị**       | GLM 5.2                                                  |
| **Provider Routing**   | **CoreWeave** (`coreweave/fp4`, FP4 precision)           |
| **Context window**     | 1,048,576 tokens (~1.05M)                                |
| **Output token limit** | 65,536 (trần an toàn chat streaming)                     |
| **Đơn giá API**        | `$0.76` in / `$2.42` out / `$0.14` cache read            |
| **Thinking UI**        | `off` / `high` (tắt ngầm khi undefined/off; effort high) |

### openai/gpt-oss-120b (Groq Free Tier — System Default)

| Thuộc tính             | Giá trị                                                          |
| :--------------------- | :--------------------------------------------------------------- |
| **Tên hiển thị**       | GPT-OSS 120B                                                     |
| **Context / Output**   | 131,072 (131K) / 8,192 (8K)                                      |
| **Đơn giá & Giới hạn** | Miễn phí (`$0`) · Free Tier: 30 RPM, 1,000 RPD, 8K TPM, 200K TPD |
| **Provider**           | Groq Cloud (`isGroqModel`)                                       |

---

## Local Models (Strata Engine - 32K Context)

| Thuộc tính           | Giá trị                                                                   |
| :------------------- | :------------------------------------------------------------------------ |
| **Tên hiển thị**     | `Orcarouter-qwen3.8-flash-next-uncensored-iq3`                            |
| **ID Nội bộ**        | `strata-local` (`providerId: "local"`, `category: "local"`)               |
| **ID Upstream**      | `orcarouter-qwen3.8-flash-next-uncensored-iq3_xxs` (125B MoE, `qwen4exp`) |
| **Engine**           | Strata Local Inference (`http://127.0.0.1:8080/v1`, loopback-only)        |
| **Context / Output** | 32,768 (32K) / 16,384 (16K; thinking `high`: 12K reasoning + 4K reserve)  |
| **Thinking UI**      | `off` (mặc định) / `low` (≤4K) / `medium` (≤8K) / `high` (≤12K)           |
| **Inputs**           | Text + Text-extracted Documents (không hỗ trợ Image/Audio/Video/Web)      |

---

## Thinking Mode

Thinking mode cho phép AI suy luận trước khi trả lời.

### Gemini 3.5 & Gemini 4 Thinking

| Level     | Mô tả                                             | Models hỗ trợ                                                              |
| :-------- | :------------------------------------------------ | :------------------------------------------------------------------------- |
| `off`     | Không bật thinking (mặc định trên 3.5 Flash-Lite) | `gemini-3.5-flash-lite` (không hỗ trợ trên `gemini-4-*`; tự clamp → `low`) |
| `minimal` | Suy luận tối thiểu                                | `gemini-3.5-flash-lite` (không hỗ trợ trên `gemini-4-*`; tự clamp → `low`) |
| `low`     | Nhanh, ít reasoning                               | `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`              |
| `medium`  | Cân bằng tốc độ và độ sâu                         | `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`              |
| `high`    | Suy luận sâu (**mặc định** trên Gemini 4)         | `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`              |
| `xhigh`   | Suy luận mở rộng tối đa                           | `gemini-4-hydrogen`, `gemini-4-neon`                                       |

**Thought Signatures**: Khi `includeThoughts: true`, API trả về `thoughtSignature` / `thoughtSignatures`. Các chữ ký này được bảo toàn qua `extractThoughtSignatures(meta)` và gửi lại ở các lượt tiếp theo.

---

## Model Aliases

Vikini tự động redirect các model ID cũ sang model canonical hiện hành (`src/lib/core/modelRegistry.ts`):

| Alias cũ                                                                  | → Redirect sang                                |
| :------------------------------------------------------------------------ | :--------------------------------------------- |
| `gemini-2.0-flash`, `gemini-2.0-flash-exp`, `gemini-1.5-*`                | `openai/gpt-oss-120b` (`DEFAULT_MODEL`)        |
| `gemini-2.5-flash`, `gemini-3.1-flash-lite*`                              | `gemini-3.5-flash-lite`                        |
| `gemini-2.5-pro`, `gemini-3-flash*`, `gemini-3.8-flash`, `gemini-3*-pro*` | `gemini-4-hydrogen`                            |
| `gemini-3*-pro*` (text aliases), `gemini-3.8-flash`                       | `gemini-4-hydrogen`                            |
| `gemini-4-argon`, `gemini-4-argon-preview`                                | `gemini-4-neon`                                |
| `claude-haiku-4.5`                                                        | `claude-haiku-5-5`                             |
| `claude-sonnet-4.5`                                                       | `claude-sonnet-5-5`                            |
| `llama-3.3-70b-versatile` / `llama-3.1-8b-instant` / `llama3-*`           | `openai/gpt-oss-120b`                          |
| `deepseek-v4.1-flash-1017-uncensored-thinking`                            | `deepseek-v4.1-flash-1214-uncensored-thinking` |
| `deepseek-chat` / `deepseek-reasoner` / `deepseek-v4-flash`               | `deepseek-v4.1-flash-1214-uncensored-thinking` |
| `deepseek-v4.1-flash` / `deepseek/deepseek-v4.1-flash`                    | `deepseek-v4.1-flash-1214-uncensored-thinking` |
| `deepseek/deepseek-v3.2:floor` / `deepseek/deepseek-v3.2`                 | `deepseek-v4.1-flash-1214-uncensored-thinking` |
| `deepseek-v4-pro` / `deepseek/deepseek-v4-pro`                            | `kimi-k3.1-pro-uncensored`                     |
| `x-ai/grok-4.3`                                                           | `x-ai/grok-4.7`                                |
| `z-ai/glm-5.2-20260616` / `glm-5.2`                                       | `z-ai/glm-5.2`                                 |

> [!NOTE]
> Các model OpenRouter Free cũ đã ngừng miễn phí (`meta-llama/llama-4-maverick:free`, `meta-llama/llama-3.3-70b-instruct:free`, `google/gemma-3-27b-it:free`, `mistral/mistral-small-3.1-24b-instruct:free`) tự động fallback về `DEFAULT_MODEL` (`openai/gpt-oss-120b`) qua `coerceStoredModel()`.

---

## Liên kết

- [Google AI Gemini Models](https://ai.google.dev/gemini-api/docs/models)
- [What's new in Gemini 4 Neon](https://aistudio.google.com/docs/whats-new-gemini-4-neon)
- [Vikini Contracts](./contracts.md)
