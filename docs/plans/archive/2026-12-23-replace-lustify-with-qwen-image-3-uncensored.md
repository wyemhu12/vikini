# Plan: Replace Retired `lustify-v8` with `qwen-image-3-uncensored`

- **Status**: Completed
- **Revision**: 3
- **Risk Tier**: Tier 2 — High-Risk (touches `src/app/api/chat-stream/tools/chatTools.server.ts`, shared `src/lib/features/image-gen/` capability/access/guide modules, and 30 co-located test suites)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])
- **Created**: 2026-12-23

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

OpenUncensored đã gỡ `lustify-v8` khỏi `/v1/images/models` (`404 'lustify-v8' is no longer offered`). Kế hoạch này thay thế `lustify-v8` bằng **`qwen-image-3-uncensored`** (`Qwen Image 3 Uncensored`) trên 4 bề mặt của Vikini:

1. **Image Studio** (`modelCapabilities.ts`, `studioAccessPolicy.ts`, `studioHelpers.ts`, `constants.ts`, `StudioInspector`, `StudioComposer`).
2. **Chat Image Mode** (`ChatImageModelSelector`, `useImageGenController.ts`, `StreamingActivityBar`).
3. **Uncensored Prompt Guide & Keyword Sheet** (`uncensoredPromptGuide.ts`, `vi.ts`, `en.ts`, `UncensoredPromptGuideSheet`).
4. **Automatic In-Chat `generate_image` Tool** (`src/app/api/chat-stream/tools/chatTools.server.ts`).

Đồng thời giữ nguyên **`chroma`** và đảm bảo tương thích ngược cho dữ liệu lịch sử / state cũ có chứa `"lustify-v8"`:

- Gắn nhãn `"Lustify v8 (Legacy)"` cho tin nhắn / ảnh cũ trong Gallery, Chat và Image Studio.
- Tự động ánh xạ `"lustify-v8"` → `"qwen-image-3-uncensored"` khi `canUseOpenUncensoredImageModels(ctx)` trả `true` (hoặc về `resolveDefaultStudioModel(ctx)` với tài khoản `basic` / `not_whitelisted`) trong `coerceSelectableStudioModel`, `coerceStudioSettingsForAccess`, `useImageGenController` (Regenerate / Edit Prompt), và `executeGenerateImageTool` (chặn `basic` + BYOK bằng `REQUIRES_PRO_OR_ADMIN_RANK`, không hạ cấp âm thầm).

#### Out of Scope (What We're NOT Doing)

- **Không thêm chế độ `2K` hoặc kích thước ảnh mới cho OpenUncensored**: giữ nguyên `resolutions: ["1K"]`, `supportedAspectRatios: OPENUNCENSORED_ASPECT_RATIOS` (`["1:1", "16:9", "9:16", "3:2", "2:3"]`), và bảng ánh xạ 6 size trong `src/lib/features/image-gen/openUncensoredImageService.server.ts:38-46`.
- **Không sửa `chroma` hoặc các model Gemini Nano Banana**: giữ nguyên `chroma`, `gemini-nano-banana-3`, `gemini-nano-banana-2.1`, và `gemini-3.1-flash-image`.
- **Không chỉnh sửa `src/app/api/generate-image/route.ts` và `src/app/api/chat-stream/route.ts`**: hai route này đọc động từ `ALLOWED_GENERATE_IMAGE_MODELS`, `isOpenUncensoredImageModel`, và `chatTools.server.ts`, bảo toàn nguyên vẹn `export const maxDuration = 300;` tại `src/app/api/generate-image/route.ts:48` và `export const maxDuration = 800;` tại `src/app/api/chat-stream/route.ts:6`.
- **Không mở khóa OpenUncensored bằng Gemini BYOK**: `qwen-image-3-uncensored` vẫn giữ `requiresProRankOnly: true` (chỉ `pro` / `admin`).
- **Không chạy database migration SQL**: không thay đổi schema Supabase; các bản ghi `messages.meta.originalOptions.model = "lustify-v8"` cũ giữ nguyên và hiển thị qua `LEGACY_DISPLAY_NAMES`.
- **Không thay đổi `ALLOWED_CROSS_FEATURE_EDGES`**: giữ nguyên `ALLOWED_CROSS_FEATURE_EDGES.size === 25` (`tests/architecture/fitness.test.ts:206`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Đã Đọc (Pre-Work Reading)

- `.agents/rules/00-core.md` — Quy chuẩn TypeScript strict, cấm `any`, cấm `console.log`, cấm mutating git.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2, Pre-Work Reading, Verification Gate (`npm run verify`).
- `.agents/rules/02-bilingual-writing.md` — Quy chuẩn song ngữ VI/EN, bảng thuật ngữ cố định, STE-lite.
- `src/app/api/AGENTS.md` — Quy chuẩn API route mỏng, bảng `maxDuration` (`src/app/api/generate-image/route.ts:48`, `src/app/api/chat-stream/route.ts:6`).
- `src/lib/AGENTS.md` — Ranh giới lớp tự động `AF-01..AF-07`, co-located tests bắt buộc.
- `src/components/AGENTS.md` — Vikini 3.0 tokens, `Sheet`, `useLanguage()`, Visual QA Playwright.

#### Skills Loaded & Applied

- **`.agents/skills/api-patterns/SKILL.md`**: Áp dụng chuẩn phản hồi `AppError` / `ValidationError` (400) / `ForbiddenError` (403) và Zod validation tại `src/lib/features/image-gen/generateImageValidation.server.ts:53`.
- **`.agents/skills/add-translation/SKILL.md`**: Đảm bảo khớp 1:1 giữa `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`, dọn sạch các khóa `Lustify` không còn tham chiếu và giữ camelCase thuần.
- **`.agents/skills/vikini-investigate/SKILL.md`** (Mode 4 `/blast-radius`): Thực hiện truy vết đầy đủ static import, type re-export, và co-located tests cho mọi symbol chỉnh sửa trong `src/lib/features/image-gen/` và `src/lib/utils/constants.ts`.
- **`.agents/skills/add-model/SKILL.md`**: Áp dụng checklist cập nhật registry, translation description keys và `docs/models.md`.

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Assumptions & Evidence

1. **Live OpenUncensored Model Spec (2026-12-23)**:
   - Model ID: `qwen-image-3-uncensored`; Display Name: `Qwen Image 3 Uncensored`; API Description: `"Uncensored Qwen Image 3, high detail at 1K and 2K."`; giá `$0.04`/ảnh; 3 nhà cung cấp (`OpenUncensored GPU`, `Venice`, `NanoGPT`); chỉ hỗ trợ `POST /v1/images/generations` với `response_format: "b64_json"` (`create`-only, `maxReferenceImages: 0`, `maxBatchSize: 4`, giới hạn prompt `1,500` ký tự) `[URL: https://openuncensored.com/models/qwen-image-3-uncensored]`, `[URL: https://openuncensored.com/docs#images]`.
2. **SSOT Image Model Capability & Allowlist**:
   - `src/lib/features/image-gen/modelCapabilities.ts:11-33` định nghĩa `OPENUNCENSORED_LUSTIFY_MODEL`, `ACTIVE_IMAGE_MODEL_IDS`, `OpenUncensoredImageModelId`, `OPENUNCENSORED_IMAGE_MODEL_SET`, và `IMAGE_MODEL_CAPABILITIES` `[SRC]`.
   - `src/lib/utils/constants.ts:76-82` chứa `ALLOWED_GENERATE_IMAGE_MODELS` (không có hằng tên `OPENUNCENSORED_IMAGE_MODELS`), được `src/lib/features/image-gen/generateImageValidation.server.ts:10,53` dùng trực tiếp trong `z.enum(ALLOWED_GENERATE_IMAGE_MODELS)` `[SRC]`.
   - `src/lib/features/image-gen/openUncensoredImageService.server.ts:167-180` truyền thẳng `input.model` tới `client.images.generate({ model: input.model, prompt: effectivePrompt, n, size, response_format: "b64_json" })`, không hardcode tên model `[SRC]`.
3. **Legacy Hydration, Regenerate & Tool Call Paths**:
   - `src/app/features/image-gen/components/hooks/useStudioSettings.ts:34-149` lưu `model` trong `useState` (không đọc `localStorage`), và luôn chạy `coerceStudioSettingsForAccess` từ `src/lib/features/image-gen/studioAccessPolicy.ts:297-315` `[SRC]`.
   - `src/app/features/chat/components/hooks/useImageGenController.ts:203-206` gọi `coerceSelectableStudioModel(options?.model ?? selectedImageModel, imageAccessCtx)`, còn `handleImageRegenerate` (`src/app/features/chat/components/hooks/useImageGenController.ts:273-283`) và `handleImageEdit` (`src/app/features/chat/components/hooks/useImageGenController.ts:285-297`) kiểm tra `isActiveImageModelId(msgModel)` trực tiếp nên hiện tại sẽ bỏ qua `originalOptions.model = "lustify-v8"` thay vì nâng lên `"qwen-image-3-uncensored"` cho `pro`/`admin` `[SRC]`.
   - `src/app/api/chat-stream/tools/chatTools.server.ts:418-425` kiểm tra `rawModel && isActiveImageModelId(rawModel)` nên nếu LLM gọi `generate_image({ model: "lustify-v8" })` từ lịch sử hội thoại cũ, user `basic + BYOK` sẽ bị hạ cấp âm thầm về `resolveDefaultChatImageModel` thay vì nhận `REQUIRES_PRO_OR_ADMIN_RANK` trừ khi ánh xạ qua `resolveRetiredImageModelReplacement` trước bước `evaluateImageStudioAccess` `[SRC]`.
4. **Architecture & Timeout Invariants**:
   - `src/app/api/generate-image/route.ts:48` giữ `export const maxDuration = 300;` và `src/app/api/chat-stream/route.ts:6` giữ `export const maxDuration = 800;` `[SRC]`.
   - `tests/architecture/fitness.test.ts:201-210` khóa `ALLOWED_CROSS_FEATURE_EDGES.size === 25` và zero stale entries `[SRC]`. Mọi import mới trong kế hoạch này nằm trong cùng feature `image-gen` hoặc từ `src/app/**` vào `@/lib/features/image-gen/`, nên thêm `0` cross-feature edge.
5. **Translation Limit Note, Live VI Localization & Unused Key Cleanup**:
   - Trên working tree live (`src/lib/utils/translations/vi.ts:679-680`), `imageModelDescLustifyV8` là `"ảnh thật / không kiểm duyệt"` và `imageModelDescChroma` là `"đa năng / không kiểm duyệt"` (trong khi `src/lib/utils/translations/en.ts:669-670` giữ tiếng Anh `"photorealistic / uncensored"` và `"general / uncensored"`) `[SRC]`. Vì vậy khóa thay thế `imageModelDescQwenImage3` phải tách đúng bản dịch: `en.ts` dùng `"high detail / uncensored"`, còn `vi.ts` dùng `"chi tiết cao / không kiểm duyệt"` để nhất quán với `imageModelDescChroma` và vượt qua kiểm tra `NP-01`/`NP-02` tại `src/lib/utils/translations/index.test.ts:199-256`.
   - `src/lib/utils/translations/vi.ts:704` và `src/lib/utils/translations/en.ts:694` đang ghi `"Venice-hosted models"` cho `uncensoredGuideLimitNote`; không có test nào assert chuỗi `"Venice"` nên cập nhật thành OpenUncensored để phản ánh đúng 3 provider (`OpenUncensored GPU`, `Venice`, `NanoGPT`) `[CMD: git grep -n "Venice\|uncensoredGuideLimitNote" src/ docs/models.md]`.
   - `uncensoredCatSkinRealism` (`src/lib/utils/translations/vi.ts:732`) chỉ dùng bởi `lustify-v8` (`src/lib/features/image-gen/uncensoredPromptGuide.ts:89`), thay thế sạch bằng `uncensoredCatTypography` (`"Chữ & Biển hiệu"` / `"Text & Signage"`) cho nhóm từ khóa chữ/biển hiệu của Qwen Image 3 `[CMD: git grep -n "uncensoredCatSkinRealism\|imageModelDescLustifyV8" src/]`.
6. **Changelog Size Budget (`34,988 / 35,000` bytes) & Prototype-Safe Lookup Guards**:
   - `docs/CHANGELOG.md:1-143` hiện đạt **`34,988 / 35,000` bytes** (chỉ còn **`12` bytes** trước ngưỡng hard-fail `< 35,000` bytes trong `scripts/verify-docs.mjs:553-560`, gồm `19` current headings + `225` legacy headings = `244` tổng headings) `[SRC]`, `[CMD]`. Việc thêm bản ghi mới bắt buộc xoay vòng (rotate) **trọn bộ khối 9 mục `2026-12-22`** tại `docs/CHANGELOG.md:79-143` lên đầu `docs/archive/CHANGELOG-legacy.md` (ngay sau dòng phân cách `---`), cập nhật dòng mốc lưu trữ tại `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3` sang `2026-12-22`, đạt `11` current + `234` legacy = `245` tổng headings (`244 + 1`) và dung lượng `< 35,000` bytes.
   - `resolveImageModelDisplay` (`src/lib/features/image-gen/modelCapabilities.ts:289-296`) tra cứu trực tiếp `LEGACY_DISPLAY_NAMES[raw]` và `normalizeAspectRatioForModel` (`src/app/api/chat-stream/tools/chatTools.server.ts:141-149`) tra cứu trực tiếp `OPENUNCENSORED_ASPECT_MAP[value]`, cần bổ sung `Object.hasOwn(...)` để khóa prototype-key lookup (`"toString"`, `"constructor"`, `"__proto__"`) `[SRC]`.

#### Blast-Radius Matrix (`/blast-radius`)

| Caller                                                  | `file:line`                                                                                                                               | Tầng | Cách tham chiếu          | Usage Pattern                                                                              | Compatible?                                                                                   |
| :------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------- | :--: | :----------------------- | :----------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------- |
| `chatTools.server.ts`                                   | `src/app/api/chat-stream/tools/chatTools.server.ts:22,66,174-294,419-424`                                                                 |  1   | `static import`          | Imports `OPENUNCENSORED_LUSTIFY_MODEL`, builds tool schema/protocol, resolves `args.model` | **No** — Migrate to `OPENUNCENSORED_QWEN_IMAGE_MODEL` + `resolveRetiredImageModelReplacement` |
| `uncensoredPromptGuide.ts`                              | `src/lib/features/image-gen/uncensoredPromptGuide.ts:33-141`                                                                              |  1   | `static import`          | `Record<OpenUncensoredImageModelId, UncensoredPromptGuideSpec>`                            | **No** — Replace `"lustify-v8"` entry with `"qwen-image-3-uncensored"`                        |
| `studioHelpers.ts`                                      | `src/lib/features/image-gen/studioHelpers.ts:200`                                                                                         |  1   | `static import`          | Hardcodes `model === "lustify-v8" \|\| model === "chroma"` in `estimateGenerationSeconds`  | **No** — Switch to `isOpenUncensoredImageModel(model)`                                        |
| `studioAccessPolicy.ts`                                 | `src/lib/features/image-gen/studioAccessPolicy.ts:302-309`                                                                                |  1   | `static import`          | `coerceStudioSettingsForAccess` validates `snapshot.model`                                 | **Partial** — Add `resolveRetiredImageModelReplacement` before fallback                       |
| `useImageGenController.ts`                              | `src/app/features/chat/components/hooks/useImageGenController.ts:273-297`                                                                 |  1   | `static import`          | `handleImageRegenerate` / `handleImageEdit` check `isActiveImageModelId(msgModel)`         | **Partial** — Apply `resolveRetiredImageModelReplacement` before active check                 |
| `generateImageValidation.server.ts`                     | `src/lib/features/image-gen/generateImageValidation.server.ts:10,53`                                                                      |  1   | `static import`          | `z.enum(ALLOWED_GENERATE_IMAGE_MODELS)`                                                    | **Yes** — Updates automatically via `src/lib/utils/constants.ts:76-82`                        |
| `generate-image/route.ts`                               | `src/app/api/generate-image/route.ts:145-183`                                                                                             |  2   | `static import`          | Uses `generateRequestSchema`, `isOpenUncensoredImageModel`, `evaluateImageStudioAccess`    | **Yes** — No edit needed (`maxDuration` at line 48 stays intact)                              |
| `openUncensoredImageService.server.ts`                  | `src/lib/features/image-gen/openUncensoredImageService.server.ts:167-180`                                                                 |  2   | `static import`          | Passes `input.model` to `client.images.generate`                                           | **Yes** — No edit needed                                                                      |
| `StudioInspector.tsx` / `ChatImageModelSelector.tsx`    | `src/app/features/image-gen/components/StudioInspector.tsx:116`, `src/app/features/chat/components/ChatImageModelSelector.tsx:57`         |  1   | `static import`          | Iterates `ACTIVE_IMAGE_MODEL_IDS`, renders `displayName` & `descriptionKey`                | **Yes** — Updates automatically from `IMAGE_MODEL_CAPABILITIES`                               |
| `StudioComposer.tsx` / `UncensoredPromptGuideSheet.tsx` | `src/app/features/image-gen/components/StudioComposer.tsx:125`, `src/app/features/image-gen/components/UncensoredPromptGuideSheet.tsx:58` |  1   | `static import`          | Calls `isOpenUncensoredImageModel` & `getUncensoredPromptGuide`                            | **Yes** — Updates automatically                                                               |
| `StreamingActivityBar.tsx`                              | `src/app/features/chat/components/StreamingActivityBar.tsx:96`                                                                            |  1   | `static import`          | Calls `resolveImageModelDisplay(activity.imageModel).label`                                | **Yes** — Displays `"Qwen Image 3 Uncensored"` or `"Lustify v8 (Legacy)"`                     |
| `useStudioSettings.ts`                                  | `src/app/features/image-gen/components/hooks/useStudioSettings.ts:100`                                                                    |  2   | `static import`          | Calls `coerceStudioSettingsForAccess`                                                      | **Yes** — Inherits retired-model upgrade automatically                                        |
| `studioNetworkHelpers.ts`                               | `src/lib/features/image-gen/studioNetworkHelpers.ts:226`                                                                                  |  1   | `static import`          | Checks `ACTIVE_IMAGE_MODEL_IDS` & `maxReferenceImages > 0`                                 | **Yes** — Falls back to NB2.1 for zero-ref OpenUncensored models                              |
| 30 co-located `*.test.ts(x)` files                      | Listed in Section 5 below                                                                                                                 | 1–3  | `static import` / `mock` | Direct model ID / label / translation key assertions                                       | **No** — Update fixtures & add legacy `"lustify-v8"` assertions                               |

#### Cross-Task Dependencies

- **Đồng bộ với kế hoạch dịch thuật đã áp dụng (`docs/plans/active/2026-12-23-vi-translation-audit-remediation-plan.md`, đã ghi nhận tại `docs/CHANGELOG.md:11-14`)**:
  - Kế hoạch chuẩn hóa tiếng Việt đã được áp dụng trực tiếp vào working tree hiện tại, làm dịch vị trí vùng OpenUncensored trong `vi.ts` sang các dòng live: `src/lib/utils/translations/vi.ts:679` (`imageModelDescLustifyV8`: `"ảnh thật / không kiểm duyệt"`), `src/lib/utils/translations/vi.ts:680` (`imageModelDescChroma`: `"đa năng / không kiểm duyệt"`), `src/lib/utils/translations/vi.ts:682` (`studioOpenUncensoredCreateOnly`: `"Model này chỉ hỗ trợ chế độ Tạo ảnh"`), `src/lib/utils/translations/vi.ts:692` (`uncensoredGuideSubtitleLustify`), `src/lib/utils/translations/vi.ts:704` (`uncensoredGuideLimitNote`), `src/lib/utils/translations/vi.ts:739` (`uncensoredSampleLustify1`), và `src/lib/utils/translations/vi.ts:743` (`uncensoredSampleChroma1`).
  - Kế hoạch này giữ nguyên tuyệt đối các bản sửa đã áp dụng tại `src/lib/utils/translations/vi.ts:680`, `src/lib/utils/translations/vi.ts:682`, và `src/lib/utils/translations/vi.ts:743`, đồng thời viết toàn bộ khóa `QwenImage3` mới bằng tiếng Việt đã bản địa hóa (`"chi tiết cao / không kiểm duyệt"`, `"không kiểm duyệt"`, dùng `"nhãn"` thay cho `"tag"`) để vượt qua `NP-01` & `NP-02` trong `src/lib/utils/translations/index.test.ts:199-256`.

---

### 4. Bảng Verified Versions

| Package / Platform                                      | Verified Version (2026)                                                     | Source                                                                            |
| :------------------------------------------------------ | :-------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| `next`                                                  | `^16.5.3`                                                                   | `package.json:61` (`[SRC]`), `[URL: https://nextjs.org]`                          |
| `react` / `react-dom`                                   | `^19.2.3`                                                                   | `package.json:65-66` (`[SRC]`)                                                    |
| `typescript`                                            | `^5.9.3`                                                                    | `package.json:118` (`[SRC]`), `[URL: https://devblogs.microsoft.com/typescript/]` |
| `zod`                                                   | `^4.6.7`                                                                    | `package.json:74` (`[SRC]`), `[URL: https://zod.dev]`                             |
| `openai` (OpenUncensored SDK client)                    | `^6.15.0`                                                                   | `package.json:63` (`[SRC]`)                                                       |
| `vitest`                                                | `^4.1.12`                                                                   | `package.json:119` (`[SRC]`), `[URL: https://vitest.dev]`                         |
| `OpenUncensored Images API` (`qwen-image-3-uncensored`) | `POST /v1/images/generations`, `b64_json`, `$0.04`/img, `1,500`-char prompt | `[URL: https://openuncensored.com/models/qwen-image-3-uncensored]`                |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Production Code & Documentation (12 files)

1. `[MODIFY]` `src/lib/features/image-gen/modelCapabilities.ts` — Thay `OPENUNCENSORED_LUSTIFY_MODEL` bằng `OPENUNCENSORED_QWEN_IMAGE_MODEL = "qwen-image-3-uncensored"`, cập nhật `ACTIVE_IMAGE_MODEL_IDS`, `OpenUncensoredImageModelId`, `OPENUNCENSORED_IMAGE_MODEL_SET`, `IMAGE_MODEL_CAPABILITIES`, thêm `"lustify-v8": "Lustify v8 (Legacy)"` vào `LEGACY_DISPLAY_NAMES`, thêm guard `Object.hasOwn(LEGACY_DISPLAY_NAMES, raw)` trong `resolveImageModelDisplay`, thêm `RETIRED_IMAGE_MODEL_REPLACEMENTS` + `resolveRetiredImageModelReplacement`, và cập nhật `coerceSelectableStudioModel`.
2. `[MODIFY]` `src/lib/utils/constants.ts` — Thay `"lustify-v8"` bằng `"qwen-image-3-uncensored"` trong `ALLOWED_GENERATE_IMAGE_MODELS`.
3. `[MODIFY]` `src/lib/features/image-gen/studioAccessPolicy.ts` — Áp dụng `resolveRetiredImageModelReplacement` trong `coerceStudioSettingsForAccess`.
4. `[MODIFY]` `src/lib/features/image-gen/studioHelpers.ts` — Dùng `isOpenUncensoredImageModel(model)` trong `estimateGenerationSeconds`.
5. `[MODIFY]` `src/lib/features/image-gen/uncensoredPromptGuide.ts` — Thay entry `"lustify-v8"` bằng guide `"qwen-image-3-uncensored"` (5 nhóm từ khóa + 4 mẫu `<= 1500` ký tự + công thức + 4 mẹo + cảnh báo cần tránh).
6. `[MODIFY]` `src/app/api/chat-stream/tools/chatTools.server.ts` — Thay `OPENUNCENSORED_LUSTIFY_MODEL` bằng `OPENUNCENSORED_QWEN_IMAGE_MODEL`, thêm guard `Object.hasOwn(OPENUNCENSORED_ASPECT_MAP, value)` trong `normalizeAspectRatioForModel`, cập nhật mô tả tool/protocol, và ánh xạ model nghỉ hưu qua `resolveRetiredImageModelReplacement` trong `executeGenerateImageTool` trước `evaluateImageStudioAccess`.
7. `[MODIFY]` `src/app/features/chat/components/hooks/useImageGenController.ts` — Áp dụng `resolveRetiredImageModelReplacement` trong `handleImageRegenerate` và `handleImageEdit`.
8. `[MODIFY]` `src/lib/utils/translations/vi.ts` — Thay khóa mô tả/hướng dẫn `Lustify` bằng `QwenImage3`, thay `uncensoredCatSkinRealism` bằng `uncensoredCatTypography`, và cập nhật `uncensoredGuideLimitNote`.
9. `[MODIFY]` `src/lib/utils/translations/en.ts` — Khớp 1:1 với `vi.ts`.
10. `[MODIFY]` `docs/models.md` — Thay hàng bảng `lustify-v8` bằng `qwen-image-3-uncensored` và thêm `lustify-v8` vào ghi chú Legacy.
11. `[MODIFY]` `docs/CHANGELOG.md` — Xoay vòng (rotate) trọn bộ khối 9 mục `2026-12-22` (`docs/CHANGELOG.md:79-143`) sang `docs/archive/CHANGELOG-legacy.md`, cập nhật ghi chú mốc lưu trữ tại dòng 7 thành `2026-12-22`, và thêm bản ghi mới nhất lên đầu (giữ tổng kích thước `< 35,000` bytes).
12. `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` — Tiếp nhận trọn bộ khối 9 mục `2026-12-22` được xoay vòng từ `docs/CHANGELOG.md:79-143` vào đầu phần lưu trữ và cập nhật dòng mốc lưu trữ tại dòng 3 thành `2026-12-22` (tổng headings `19 + 225 = 244` → `11 + 234 = 245`).

#### Co-Located Tests (30 files)

13. `[MODIFY]` `src/lib/features/image-gen/modelCapabilities.test.ts`
14. `[MODIFY]` `src/lib/features/image-gen/studioAccessPolicy.test.ts`
15. `[MODIFY]` `src/lib/features/image-gen/studioHelpers.test.ts`
16. `[MODIFY]` `src/lib/features/image-gen/studioMediaValidation.test.ts`
17. `[MODIFY]` `src/lib/features/image-gen/studioNetworkHelpers.test.ts`
18. `[MODIFY]` `src/lib/features/image-gen/studioPersistence.server.test.ts`
19. `[MODIFY]` `src/lib/features/image-gen/openUncensoredImageService.server.test.ts`
20. `[MODIFY]` `src/lib/features/image-gen/generateImageValidation.server.test.ts`
21. `[MODIFY]` `src/lib/features/image-gen/editImageValidation.server.test.ts`
22. `[MODIFY]` `src/lib/features/image-gen/uncensoredPromptGuide.test.ts`
23. `[MODIFY]` `src/app/api/chat-stream/tools/chatTools.server.test.ts`
24. `[MODIFY]` `src/app/api/chat-stream/streaming/openuncensored-stream.test.ts`
25. `[MODIFY]` `src/app/api/generate-image/route.test.ts`
26. `[MODIFY]` `src/app/api/edit-image/route.test.ts`
27. `[MODIFY]` `src/app/api/edit-image-multi/route.test.ts`
28. `[MODIFY]` `src/app/api/gallery/[id]/route.test.ts`
29. `[MODIFY]` `src/app/features/chat/components/ChatBubble.test.tsx`
30. `[MODIFY]` `src/app/features/chat/components/ChatControls.test.tsx`
31. `[MODIFY]` `src/app/features/chat/components/ChatImageModelSelector.test.tsx`
32. `[MODIFY]` `src/app/features/chat/components/StreamingActivityBar.test.tsx`
33. `[MODIFY]` `src/app/features/chat/components/hooks/useChatStreamReader.test.ts`
34. `[MODIFY]` `src/app/features/chat/components/hooks/useImageGenController.test.ts`
35. `[MODIFY]` `src/app/features/image-gen/components/StudioComposer.test.tsx`
36. `[MODIFY]` `src/app/features/image-gen/components/StudioInspector.test.tsx`
37. `[MODIFY]` `src/app/features/image-gen/components/UncensoredPromptGuideSheet.test.tsx`
38. `[MODIFY]` `src/app/features/image-gen/components/hooks/studioActionExecution.test.ts`
39. `[MODIFY]` `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts`
40. `[MODIFY]` `src/app/features/image-gen/components/hooks/useStudioSettings.test.ts`
41. `[MODIFY]` `src/lib/features/chat/messages.test.ts`
42. `[MODIFY]` `src/lib/features/chat/streamActivity.test.ts`

---

### 6. Caller-First Design Sketch

#### A. Model Registry & Retired Model Compatibility (`modelCapabilities.ts`)

```ts
export const OPENUNCENSORED_QWEN_IMAGE_MODEL = "qwen-image-3-uncensored" as const;
export const OPENUNCENSORED_CHROMA_MODEL = "chroma" as const;

export const ACTIVE_IMAGE_MODEL_IDS = [
  DEFAULT_NB3_MODEL,
  DEFAULT_NB2_BACKUP_MODEL,
  LEGACY_NB2_FLASH_MODEL,
  OPENUNCENSORED_QWEN_IMAGE_MODEL,
  OPENUNCENSORED_CHROMA_MODEL,
] as const;

export type OpenUncensoredImageModelId =
  | typeof OPENUNCENSORED_QWEN_IMAGE_MODEL
  | typeof OPENUNCENSORED_CHROMA_MODEL;

export const OPENUNCENSORED_IMAGE_MODEL_SET: ReadonlySet<string> = new Set<string>([
  OPENUNCENSORED_QWEN_IMAGE_MODEL,
  OPENUNCENSORED_CHROMA_MODEL,
]);

// IMAGE_MODEL_CAPABILITIES entry
[OPENUNCENSORED_QWEN_IMAGE_MODEL]: {
  ...OPENUNCENSORED_SHARED_SPEC,
  id: OPENUNCENSORED_QWEN_IMAGE_MODEL,
  displayName: "Qwen Image 3 Uncensored",
  descriptionKey: "imageModelDescQwenImage3",
},

// LEGACY_DISPLAY_NAMES addition
"lustify-v8": "Lustify v8 (Legacy)",

// Prototype-safe lookup in resolveImageModelDisplay (`src/lib/features/image-gen/modelCapabilities.ts:289-296`)
export function resolveImageModelDisplay(modelId: unknown): { label: string; isLegacy: boolean } {
  const raw = typeof modelId === "string" ? modelId.trim() : "";
  if (isActiveImageModelId(raw)) {
    return { label: IMAGE_MODEL_CAPABILITIES[raw].displayName, isLegacy: false };
  }
  if (!raw) return { label: "Legacy", isLegacy: true };
  const legacyLabel = Object.hasOwn(LEGACY_DISPLAY_NAMES, raw)
    ? LEGACY_DISPLAY_NAMES[raw]
    : `${raw} (Legacy)`;
  return { label: legacyLabel, isLegacy: true };
}

const RETIRED_IMAGE_MODEL_REPLACEMENTS: Readonly<Record<string, ActiveImageModelId>> = {
  "lustify-v8": OPENUNCENSORED_QWEN_IMAGE_MODEL,
};

export function resolveRetiredImageModelReplacement(modelId: unknown): ActiveImageModelId | null {
  const raw = typeof modelId === "string" ? modelId.trim() : "";
  if (!raw) return null;
  return Object.hasOwn(RETIRED_IMAGE_MODEL_REPLACEMENTS, raw)
    ? RETIRED_IMAGE_MODEL_REPLACEMENTS[raw]
    : null;
}

export function coerceSelectableStudioModel(
  requestedModel: unknown,
  ctx: ImageAccessContext
): ActiveImageModelId {
  const raw = typeof requestedModel === "string" ? requestedModel.trim() : "";
  const replacement = resolveRetiredImageModelReplacement(raw);
  if (replacement) {
    return canSelectImageModel(replacement, ctx) ? replacement : resolveDefaultStudioModel(ctx);
  }
  if (!isActiveImageModelId(raw)) return resolveDefaultStudioModel(ctx);
  if (!canSelectImageModel(raw, ctx)) return resolveDefaultStudioModel(ctx);
  return raw;
}
```

#### B. Studio Coercion & Chat Regenerate Upgrade (`studioAccessPolicy.ts`, `useImageGenController.ts`)

- `coerceStudioSettingsForAccess(snapshot, ctx, options)` (`src/lib/features/image-gen/studioAccessPolicy.ts:302-309`):
  - Resolve `const retiredReplacement = resolveRetiredImageModelReplacement(snapshot.model);` and initialize `let nextModel: ActiveImageModelId = retiredReplacement ?? snapshot.model;` before running `!isActiveImageModelId(nextModel) || !canSelectImageModel(nextModel, ctx)`.
  - Guarantees Pro/Admin hydrated with `"lustify-v8"` (`userSelectedModel: true`) moves to `"qwen-image-3-uncensored"` with `1K` / `create` / valid aspect ratio coercion, while Basic (even with Gemini BYOK) falls back to `resolveDefaultStudioModel(ctx)`.
- `src/app/features/chat/components/hooks/useImageGenController.ts:273-297`:
  - Both `handleImageRegenerate` and `handleImageEdit` compute `const resolvedMsgModel = resolveRetiredImageModelReplacement(msgModel) ?? msgModel;` before checking `isActiveImageModelId(resolvedMsgModel) && canSelectImageModel(resolvedMsgModel, imageAccessCtx)`.

#### C. In-Chat `generate_image` Tool (`chatTools.server.ts`)

- `CANDIDATE_CHAT_IMAGE_MODELS`: `[DEFAULT_NB3_MODEL, DEFAULT_NB2_BACKUP_MODEL, OPENUNCENSORED_QWEN_IMAGE_MODEL, OPENUNCENSORED_CHROMA_MODEL]`.
- `normalizeAspectRatioForModel` (`src/app/api/chat-stream/tools/chatTools.server.ts:141-149`):
  - Replace direct `OPENUNCENSORED_ASPECT_MAP[value] ?? "1:1"` with `Object.hasOwn(OPENUNCENSORED_ASPECT_MAP, value) ? OPENUNCENSORED_ASPECT_MAP[value] : "1:1"` so prototype keys (`"toString"`, `"constructor"`, `"__proto__"`) never leak `Function` into `evaluateImageStudioAccess`.
- `buildModelParamDescription` / `buildGeminiGenerateImageDeclaration` / `buildImageToolProtocol`:
  - Describe `"qwen-image-3-uncensored"` for high-detail photorealistic/artistic/uncensored scenes and crisp quoted text in uncensored contexts (`max 1500 chars for qwen-image-3-uncensored/chroma`).
  - Keep `chroma` for general/artistic/stylized/uncensored scenes and Nano Banana (`gemini-nano-banana-3` / `gemini-nano-banana-2.1`) for standard clean visuals, text-in-image, logos, or diagrams.
- `executeGenerateImageTool` Guard 4 (`src/app/api/chat-stream/tools/chatTools.server.ts:418-425`):

  ```ts
  const rawModel = typeof args.model === "string" ? args.model.trim() : "";
  const resolvedRawModel = resolveRetiredImageModelReplacement(rawModel) ?? rawModel;
  const targetModel: ActiveImageModelId =
    resolvedRawModel && isActiveImageModelId(resolvedRawModel)
      ? resolvedRawModel
      : resolveDefaultChatImageModel(ctx.chatModel, accessCtx, hasOpenUncensoredKey);
  ```

  - **Security invariant**: Basic + Gemini BYOK invoking `{ model: "lustify-v8" }` resolves to `"qwen-image-3-uncensored"` and hits `evaluateImageStudioAccess` → returns `REQUIRES_PRO_OR_ADMIN_RANK` (zero silent downgrade). Unknown hallucinated names (e.g., `"midjourney-v9"`) still resolve to `resolveDefaultChatImageModel(...)`.

#### D. Tailored Qwen Image 3 Uncensored Prompt Guide (`uncensoredPromptGuide.ts`, `vi.ts`, `en.ts`)

- **Model description key (bản địa hóa chuẩn `.agents/rules/02-bilingual-writing.md`)**:
  - `en.ts`: `imageModelDescQwenImage3: "high detail / uncensored"` (khớp `imageModelDescChroma: "general / uncensored"` tại `src/lib/utils/translations/en.ts:670`).
  - `vi.ts`: `imageModelDescQwenImage3: "chi tiết cao / không kiểm duyệt"` (khớp `imageModelDescChroma: "đa năng / không kiểm duyệt"` tại `src/lib/utils/translations/vi.ts:680`).
- **Guide metadata keys (bảo toàn chuẩn tiếng Việt đã audit, vượt `NP-01` & `NP-02` tại `src/lib/utils/translations/index.test.ts:199-256`)**:
  - `uncensoredGuideTitleQwenImage3` (VI: `"Hướng dẫn Prompt — Qwen Image 3 Uncensored"` / EN: `"Qwen Image 3 Uncensored Prompt Guide"`)
  - `uncensoredGuideSubtitleQwenImage3` (VI: `"Ảnh chi tiết cao & nghệ thuật / không kiểm duyệt — mô tả tự nhiên rõ bố cục & chữ in"` / EN: `"High-detail photo & art / uncensored — structured natural descriptions & clean text"`)
  - `uncensoredGuideFormulaQwenImage3` (VI: `"[Chủ thể + Hành động + Trang phục]. [Bối cảnh + Bố cục tiền/hậu cảnh]. [Ánh sáng + Góc máy + Phong cách]. [Chữ cần hiển thị trong dấu nháy đơn '...']"` / EN: `"[Subject + Action + Wardrobe]. [Setting + Foreground/Background Layout]. [Lighting + Camera Angle + Style]. [Exact visible text in single quotes '...']"`)
  - `uncensoredGuideTipQwen1..4` (VI dùng `"nhãn"` thay cho `"tag"`, không dùng từ cấm trong `NP-01`)
  - `uncensoredGuideAvoidQwenImage3` (VI tránh nhồi từ khóa sáo rỗng, chữ không có nháy đơn, hoặc gộp phong cách mâu thuẫn)
  - `uncensoredGuideLimitNote` (VI: `"Các model OpenUncensored hỗ trợ tối đa 1.500 ký tự cho mỗi prompt."` / EN: `"OpenUncensored image models accept up to 1,500 characters per prompt."`)
- **5 Keyword groups**:
  1. `camera-lens` (`uncensoredCatCameraLens` — reused)
  2. `framing-layout` (`uncensoredCatFramingAngle` — reused)
  3. `lighting-atmosphere` (`uncensoredCatLightingAtmo` — reused)
  4. `text-typography` (`uncensoredCatTypography` — replaces `uncensoredCatSkinRealism`; includes quoted text chips like `neon sign reading 'OPEN LATE'`, `editorial poster title 'MIDNIGHT'`, `hand-painted cafe board 'FRESH ROAST'`, `embossed brass plaque 'EST. 1994'`, `clean minimalist typography`)
  5. `style-setting` (`uncensoredCatSettingVibe` — reused)
- **4 Curated samples** (`uncensoredSampleQwen1..4`):
  - `qwen3-neon-diner` (`16:9`, quoted neon sign `'OPEN LATE'`, ~418 chars)
  - `qwen3-editorial-portrait` (`2:3`, editorial portrait + skin/fabric detail, ~387 chars)
  - `qwen3-art-poster` (`1:1`, crisp typography `'SOLSTICE'` / `'KYOTO GALLERY'`, ~377 chars)
  - `qwen3-scifi-atrium` (`9:16`, high-detail architectural concept illustration, ~375 chars)
  - All 4 samples satisfy `prompt.length <= 1500` and `OPENUNCENSORED_ASPECT_RATIOS`.
- **Deleted unused keys** (verified 0 remaining references after edit): `imageModelDescLustifyV8`, `uncensoredGuideTitleLustify`, `uncensoredGuideSubtitleLustify`, `uncensoredGuideFormulaLustify`, `uncensoredGuideTipLustify1..4`, `uncensoredGuideAvoidLustify`, `uncensoredSampleLustify1..4`, `uncensoredCatSkinRealism`.

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [x] **Bước 1 — Core Capabilities & Constants**: Cập nhật `src/lib/features/image-gen/modelCapabilities.ts` (đổi hằng sang `OPENUNCENSORED_QWEN_IMAGE_MODEL`, cập nhật `ACTIVE_IMAGE_MODEL_IDS`, `OpenUncensoredImageModelId`, `OPENUNCENSORED_IMAGE_MODEL_SET`, `IMAGE_MODEL_CAPABILITIES`, `LEGACY_DISPLAY_NAMES`, thêm guard `Object.hasOwn(LEGACY_DISPLAY_NAMES, raw)` trong `resolveImageModelDisplay`, thêm `resolveRetiredImageModelReplacement` và nâng cấp `coerceSelectableStudioModel`) và `src/lib/utils/constants.ts` (`ALLOWED_GENERATE_IMAGE_MODELS`).
- [x] **Bước 2 — Access Coercion & Studio Helpers**: Cập nhật `src/lib/features/image-gen/studioAccessPolicy.ts` (`coerceStudioSettingsForAccess` dùng `resolveRetiredImageModelReplacement`) và `src/lib/features/image-gen/studioHelpers.ts` (`estimateGenerationSeconds` dùng `isOpenUncensoredImageModel(model)`).
- [x] **Bước 3 — Bilingual Translations (`vi.ts` & `en.ts`)**: Thay thế đồng bộ 1:1 các khóa `imageModelDescLustifyV8`, `uncensoredGuide*Lustify*`, `uncensoredSampleLustify*`, và `uncensoredCatSkinRealism` bằng bộ khóa `QwenImage3` / `uncensoredCatTypography` (tách riêng `en.ts`: `imageModelDescQwenImage3: "high detail / uncensored"` và `vi.ts`: `imageModelDescQwenImage3: "chi tiết cao / không kiểm duyệt"`, bảo toàn nguyên vẹn `src/lib/utils/translations/vi.ts:680,682,743` và vượt qua `NP-01` trong `src/lib/utils/translations/index.test.ts:199-248`), đồng thời cập nhật `uncensoredGuideLimitNote` trong `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`.
- [x] **Bước 4 — Uncensored Prompt Guide**: Thay entry `"lustify-v8"` bằng entry `"qwen-image-3-uncensored"` trong `src/lib/features/image-gen/uncensoredPromptGuide.ts` với 5 nhóm từ khóa và 4 prompt mẫu `<= 1500` ký tự sử dụng tỷ lệ hợp lệ trong `OPENUNCENSORED_ASPECT_RATIOS`.
- [x] **Bước 5 — Chat Image Mode & Automatic In-Chat Tool**: Cập nhật `src/app/api/chat-stream/tools/chatTools.server.ts` (chuyển sang `OPENUNCENSORED_QWEN_IMAGE_MODEL`, thêm guard `Object.hasOwn(OPENUNCENSORED_ASPECT_MAP, value)` trong `normalizeAspectRatioForModel`, cập nhật mô tả tool/protocol, áp dụng `resolveRetiredImageModelReplacement` ở Guard 4) và `src/app/features/chat/components/hooks/useImageGenController.ts` (áp dụng `resolveRetiredImageModelReplacement` trong `handleImageRegenerate` và `handleImageEdit`).
- [x] **Bước 6 — Co-Located Unit & Route Tests (30 files)**: Cập nhật 30 file test được liệt kê trong Section 5 sang `"qwen-image-3-uncensored"`, đồng thời bổ sung các ca kiểm thử hồi quy cho legacy `"lustify-v8"` (hiển thị `"Lustify v8 (Legacy)"`, `coerceSelectableStudioModel`, `coerceStudioSettingsForAccess`, `useImageGenController` Regenerate/Edit, `chatTools.server.ts` Pro upgrade + Basic+BYOK 403 block, `generateRequestSchema` từ chối `"lustify-v8"`) và kiểm thử prototype-key (`"toString"`, `"constructor"`, `"__proto__"`) cho `resolveImageModelDisplay`, `resolveRetiredImageModelReplacement`, và `normalizeAspectRatioForModel`.
- [x] **Bước 7 — Documentation & Changelog Rollover**: Cập nhật `docs/models.md` (hàng bảng `qwen-image-3-uncensored` + ghi chú legacy `lustify-v8`); xoay vòng (rotate) **trọn bộ khối 9 mục `2026-12-22`** tại `docs/CHANGELOG.md:79-143` lên đầu `docs/archive/CHANGELOG-legacy.md`, cập nhật ghi chú mốc lưu trữ tại `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3` sang `2026-12-22`, thêm bản ghi phát hành mới lên đầu `docs/CHANGELOG.md` (giữ tổng kích thước `< 35,000` bytes và đạt chính xác `11` current + `234` legacy = `245` tổng headings `## `).
- [x] **Bước 8 — Verification & Negative Probes**: Chạy đầy đủ chuỗi kiểm chứng trong Verification Plan (type-check, lint, test suite, fitness test, `verify-docs.mjs --strict-shorthand`, grep probe, kiểm tra rollover heading + kích thước changelog, và kiểm tra vị trí dòng `maxDuration`).

---

### 8. Test Contract

| Case ID      | Input / Scenario                                                                                                                                                                                             | Expected Output / Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :----------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-QWEN-01` | `ACTIVE_IMAGE_MODEL_IDS`, `isActiveImageModelId`, `isOpenUncensoredImageModel`, `isLegacyImageModel`, `resolveImageModelDisplay` (gồm prototype keys `"toString"`, `"constructor"`, `"__proto__"`)           | `ACTIVE_IMAGE_MODEL_IDS` chứa `"qwen-image-3-uncensored"` và `"chroma"` (không chứa `"lustify-v8"`); `resolveImageModelDisplay("qwen-image-3-uncensored")` → `{ label: "Qwen Image 3 Uncensored", isLegacy: false }`; `resolveImageModelDisplay("lustify-v8")` → `{ label: "Lustify v8 (Legacy)", isLegacy: true }`; `isLegacyImageModel("lustify-v8") === true`; `resolveImageModelDisplay("toString")` / `"constructor"` / `"__proto__"` trả `{ label: "<key> (Legacy)", isLegacy: true }` (kiểu `string`, không trả `Function`). |
| `TC-QWEN-02` | `coerceSelectableStudioModel("lustify-v8", ctx)` & `coerceStudioSettingsForAccess({ model: "lustify-v8" as never, ... }, ctx, { userSelectedModel: true })`                                                  | Với `pro` / `admin` → trả `"qwen-image-3-uncensored"` (và ép `mode: "create"`, `resolution: "1K"`, `aspectRatio: "1:1"` nếu đang ở `4:3`). Với `basic` + BYOK → trả `"gemini-nano-banana-3"`. Với `basic` không BYOK → trả `"gemini-nano-banana-2.1"`. Với `"__proto__"` / `"toString"` → trả default model (không prototype lookup).                                                                                                                                                                                               |
| `TC-QWEN-03` | `evaluateImageStudioAccess(ctx, { model: "qwen-image-3-uncensored", ... })` & `POST /api/generate-image`                                                                                                     | `basic` + Gemini BYOK → `403 REQUIRES_PRO_OR_ADMIN_RANK`. `pro` / `admin` + `create` + `1K` + `16:9` → `200 OK`. Prompt `> 1500` ký tự → `400` trước khi trừ `tryClaimBatchGenSlot`. `referenceImageCount > 0` → `400 OPENUNCENSORED_NO_REFERENCES`. `mode: "edit_mask"` hoặc `POST /api/edit-image*` → `400`.                                                                                                                                                                                                                      |
| `TC-QWEN-04` | `generateRequestSchema.safeParse({ ..., options: { model: "lustify-v8" } })` & `options: { model: "qwen-image-3-uncensored" }`                                                                               | `"qwen-image-3-uncensored"` và `"chroma"` → `success: true`; `"lustify-v8"` → `success: false` (chặn 400 ở biên Zod, không gọi upstream OpenUncensored).                                                                                                                                                                                                                                                                                                                                                                            |
| `TC-QWEN-05` | `useImageGenController` gọi `handleImageRegenerate` và `handleImageEdit` trên tin nhắn cũ có `originalOptions: { model: "lustify-v8" }`                                                                      | Với `userRank: "pro"` → gửi `POST /api/generate-image` với `options.model = "qwen-image-3-uncensored"`. Với `userRank: "basic"` → gửi `options.model = "gemini-nano-banana-2.1"`.                                                                                                                                                                                                                                                                                                                                                   |
| `TC-QWEN-06` | `executeGenerateImageTool` & `normalizeAspectRatioForModel` (`chatTools.server.ts`) với `"qwen-image-3-uncensored"`, legacy `"lustify-v8"`, và prototype keys `"toString"` / `"constructor"` / `"__proto__"` | Pro + `"qwen-image-3-uncensored"` hoặc `"lustify-v8"` → gọi `runOpenUncensoredImageGeneration` với `model: "qwen-image-3-uncensored"`, phát `imageGenStatus` + `generatedImage`. Basic + BYOK + `"qwen-image-3-uncensored"` hoặc `"lustify-v8"` → trả `{ ok: false, errorCode: "REQUIRES_PRO_OR_ADMIN_RANK" }` (zero silent downgrade). Hallucinated `"midjourney-v9"` → fallback về `resolveDefaultChatImageModel`. `normalizeAspectRatioForModel("toString" / "constructor" / "__proto__", "qwen-image-3-uncensored")` → `"1:1"`. |
| `TC-QWEN-07` | `getUncensoredPromptGuide("qwen-image-3-uncensored")`, `getUncensoredPromptGuide("lustify-v8")`, `UncensoredPromptGuideSheet`                                                                                | `"qwen-image-3-uncensored"` trả 5 keywordGroups, 4 samples `<= 1500` chars thuộc `OPENUNCENSORED_ASPECT_RATIOS`, 100% `TranslationKey` có mặt và non-empty ở cả `vi.ts` và `en.ts`; `"lustify-v8"` trả `null`.                                                                                                                                                                                                                                                                                                                      |
| `TC-QWEN-08` | `StudioInspector`, `StudioComposer`, `ChatImageModelSelector`, `StreamingActivityBar`, `translations/index.test.ts`                                                                                          | Hiển thị `"Qwen Image 3 Uncensored"` + mô tả đúng ngôn ngữ (`en.ts`: `"high detail / uncensored"`, `vi.ts`: `"chi tiết cao / không kiểm duyệt"`; `ChatImageModelSelector.test.tsx` kiểm tra tiếng Việt `"chi tiết cao / không kiểm duyệt"` & `"đa năng / không kiểm duyệt"`), khóa với `basic` + BYOK, mở với `pro`, bật `UncensoredPromptGuideSheet` và bộ đếm `/1500`, hiển thị `"Generating image with Qwen Image 3 Uncensored..."`, và `src/lib/utils/translations/index.test.ts` (`NP-01`, `NP-02`) đạt `0` vi phạm.           |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Automated Verification Commands (PowerShell 5.1)

1. **Targeted Co-Located Tests (Fast Loop)**:
   ```powershell
   npx vitest run --reporter=dot src/lib/features/image-gen/ src/lib/utils/translations/index.test.ts src/app/api/chat-stream/tools/chatTools.server.test.ts src/app/api/generate-image/route.test.ts src/app/api/edit-image/route.test.ts src/app/api/edit-image-multi/route.test.ts src/app/features/image-gen/ src/app/features/chat/components/ChatImageModelSelector.test.tsx src/app/features/chat/components/StreamingActivityBar.test.tsx src/app/features/chat/components/hooks/useImageGenController.test.ts
   ```
2. **Architecture Fitness Gate (`AF-01..AF-07`, `ALLOWED_CROSS_FEATURE_EDGES.size === 25`)**:
   ```powershell
   npx vitest run --reporter=dot tests/architecture/fitness.test.ts
   ```
3. **Full Verification Gate**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand
   ```

#### Wiring Probes

- **Probe W-01 (Registry ↔ Allowlist ↔ Tool Alignment)**: Verify `ACTIVE_IMAGE_MODEL_IDS` (`modelCapabilities.ts`) matches `ALLOWED_GENERATE_IMAGE_MODELS` (`constants.ts`) 1:1 (`5` active models), and `chatTools.server.ts` exposes `"qwen-image-3-uncensored"` and `"chroma"` for Pro/Admin when `OPENUNCENSORED_API_KEY` is present.
- **Probe W-02 (`maxDuration` Line-Lock)**: Run `Select-String -Path src/app/api/generate-image/route.ts,src/app/api/chat-stream/route.ts -Pattern "export const maxDuration"` and verify line `48` (`generate-image/route.ts`) and line `6` (`chat-stream/route.ts`) remain unchanged.
- **Probe W-03 (Bilingual 1:1 Parity)**: `npm run type-check` passes compile-time key parity check in `src/lib/utils/translations/index.ts`.

#### Negative Probes

- **Probe N-01 (Zero Stale Active `lustify-v8` References)**: Run `git grep -n -i "lustify\|OPENUNCENSORED_LUSTIFY" src/ docs/models.md` and confirm the ONLY remaining matches in production code are:
  - `LEGACY_DISPLAY_NAMES` (`"lustify-v8": "Lustify v8 (Legacy)"`) and `RETIRED_IMAGE_MODEL_REPLACEMENTS` (`"lustify-v8": OPENUNCENSORED_QWEN_IMAGE_MODEL`) in `src/lib/features/image-gen/modelCapabilities.ts`.
  - The legacy note in `docs/models.md`.
  - Dedicated legacy-compatibility test cases in `*.test.ts`.
- **Probe N-02 (Zero Orphaned Translation Keys)**: Run `git grep -n "imageModelDescLustifyV8\|uncensoredGuide.*Lustify\|uncensoredSampleLustify\|uncensoredCatSkinRealism" src/` and confirm `0` hits.
- **Probe N-03 (BYOK Privilege Escalation Prevention)**: Confirm both `evaluateImageStudioAccess` (`POST /api/generate-image`) and `executeGenerateImageTool` (`chatTools.server.ts`) reject `basic` + Gemini BYOK requests for both `"qwen-image-3-uncensored"` and retired `"lustify-v8"` with `REQUIRES_PRO_OR_ADMIN_RANK`.
- **Probe N-04 (Changelog Size Cap & Complete `2026-12-22` Rollover Integrity)**: Verify `(Get-Item docs/CHANGELOG.md).Length -lt 35000`, verify `node scripts/verify-docs.mjs --strict-shorthand` exits `0`, verify cutoff date is updated to `2026-12-22` at `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`, and verify `^## ` heading counts equal `11` (`docs/CHANGELOG.md`) + `234` (`docs/archive/CHANGELOG-legacy.md`) = `245` total (`244 + 1`, zero split/dropped entries).

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Risk / Adversarial Timeline                                                                                                                                                                                                                                                                                                                                                                                                                               | Impact                                                           | Technical Control                                                                                                                                                                                                                                                                                                                                                           |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AT-01: User `pro` bấm Regenerate hoặc Edit Prompt trên ảnh chat cũ sinh bởi `lustify-v8`** — Nếu không ánh xạ model cũ, request gửi `"lustify-v8"` lên `/api/generate-image` (gặp 400 Zod hoặc 404 OpenUncensored) hoặc rơi về Nano Banana ngoài ý muốn.                                                                                                                                                                                                | Broken UX / 400 error on legacy messages                         | `resolveRetiredImageModelReplacement("lustify-v8")` trả `"qwen-image-3-uncensored"` trong `coerceSelectableStudioModel`, `coerceStudioSettingsForAccess`, và `useImageGenController.ts` (`handleImageRegenerate` / `handleImageEdit`).                                                                                                                                      |
| **AT-02: LLM đọc tin nhắn lịch sử có `"lustify-v8"` và gọi `generate_image({ model: "lustify-v8" })` cho user `basic + Gemini BYOK`** — Nếu coi `"lustify-v8"` là model không tồn tại và fallback về `resolveDefaultChatImageModel`, hệ thống sẽ âm thầm sinh ảnh bằng Nano Banana thay vì báo lỗi phân quyền.                                                                                                                                            | Policy bypass / silent downgrade violating `TC-02`               | `executeGenerateImageTool` ánh xạ `"lustify-v8"` → `"qwen-image-3-uncensored"` trước `evaluateImageStudioAccess`; user `basic + BYOK` nhận `REQUIRES_PRO_OR_ADMIN_RANK` và không gọi bất kỳ model sinh ảnh nào.                                                                                                                                                             |
| **AT-03: Prototype-key injection qua `modelId` hoặc `args.aspect_ratio` (ví dụ `"toString"`, `"constructor"`, `"__proto__"`)** — Tra cứu trực tiếp `RETIRED_IMAGE_MODEL_REPLACEMENTS[raw]`, `LEGACY_DISPLAY_NAMES[raw]` (`src/lib/features/image-gen/modelCapabilities.ts:295`), hoặc `OPENUNCENSORED_ASPECT_MAP[value]` (`src/app/api/chat-stream/tools/chatTools.server.ts:147`) không có `Object.hasOwn` sẽ trả về `Function` thay vì `string`/`null`. | Runtime type confusion / `[native code]` error leak              | Dùng `Object.hasOwn(...)` trên cả 3 bảng tra cứu (`resolveRetiredImageModelReplacement`, `resolveImageModelDisplay`, `normalizeAspectRatioForModel`) và kiểm thử `"toString"` / `"constructor"` / `"__proto__"` trong `modelCapabilities.test.ts` & `chatTools.server.test.ts`.                                                                                             |
| **AT-04: Prompt mẫu hoặc từ khóa Qwen Image 3 vượt 1,500 ký tự hoặc lệch khóa song ngữ `vi.ts`/`en.ts`** — Gây lỗi 400 khi bấm "Dùng mẫu" hoặc vỡ TypeScript build.                                                                                                                                                                                                                                                                                       | Broken Prompt Guide / CI failure                                 | Giữ cả 4 mẫu dưới 450 ký tự, kiểm tra tự động trong `uncensoredPromptGuide.test.ts` (`TC-UPG-03`) và compile-time parity check trong `translations/index.ts`.                                                                                                                                                                                                               |
| **AT-05: Dịch dòng `export const maxDuration` trong API route** — Làm sai lệch chứng cứ dòng trong `src/app/api/AGENTS.md` và `scripts/verify-docs.mjs`.                                                                                                                                                                                                                                                                                                  | Governance verification failure                                  | Không chỉnh sửa `src/app/api/generate-image/route.ts` và `src/app/api/chat-stream/route.ts`; chạy Probe W-02 + `node scripts/verify-docs.mjs --strict-shorthand`.                                                                                                                                                                                                           |
| **AT-06: `docs/CHANGELOG.md` vượt ngưỡng `35,000` bytes hoặc bị xé mục khi xoay vòng** — File live hiện đạt `34,988 / 35,000` bytes (`143` dòng, chỉ còn `12` bytes), nên thêm entry mới không xoay vòng sẽ làm `scripts/verify-docs.mjs:553-560` hard-fail ở Bước 8, và cắt dở chừng sẽ xé đôi mục `2026-12-22`.                                                                                                                                         | Verification Gate failure (`npm run verify`) / corrupt changelog | Khai báo `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` tại Mục 5, xoay vòng **trọn bộ khối 9 mục `2026-12-22`** (`docs/CHANGELOG.md:79-143`) sang đầu `docs/archive/CHANGELOG-legacy.md`, cập nhật mốc lưu trữ sang `2026-12-22` tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`, và xác nhận `11 + 234 = 245` headings + `< 35,000` bytes tại Probe N-04. |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon])
- **Plan Revision Reviewed**: Revision 1
- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-23-replace-lustify-with-qwen-image-3-uncensored.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS`, nhưng `Current CHANGELOG size: 34064 bytes (target: < 35,000 bytes)` (chỉ còn `936` bytes trống).
  - `[CMD]` `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → `1 passed (1), 8 passed (8)` (`ALLOWED_CROSS_FEATURE_EDGES.size === 25`).
  - `[CMD]` `git grep -l -i "lustify" src/ tests/ docs/models.md` → `37` files, khớp 100% với `41` files khai báo tại Mục 5 (cộng `studioAccessPolicy.ts`, `useImageGenController.ts`, `useImageGenController.test.ts`, `docs/CHANGELOG.md`).
- **Prior Findings Check**: `N/A` (Audit Run 1 — Revision 1).

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                                                                                                                                                                | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :-: | :--------------- | :-------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `DEFECT`         | `[MAJOR]` | `docs/CHANGELOG.md:1-137`, `scripts/verify-docs.mjs:553-560`                                                                                                                                               | `[CMD]`, `[SRC]` | `docs/CHANGELOG.md` hiện đã đạt **`34,064` / `35,000` bytes** (chỉ còn **`936` bytes** trước khi `verify-docs.mjs:557` hard-fail ở `>= 35,000` bytes), trong khi mỗi bản ghi phát hành gần đây dài `1,200`–`4,200` bytes. Mục 5 và Bước 7 chưa khai báo `[MODIFY] docs/archive/CHANGELOG-legacy.md` và chưa quy định kế hoạch xoay vòng (rotate) các mục `2026-12-22` cũ nhất sang `docs/archive/CHANGELOG-legacy.md` (cập nhật ghi chú mốc ngày tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`), dẫn tới nguy cơ vỡ cổng `npm run verify` ở Bước 8.                                                                                                                                                                                                                            |
|  2  | `DEFECT`         | `[MAJOR]` | `src/lib/features/image-gen/modelCapabilities.ts:289-296`, `src/app/api/chat-stream/tools/chatTools.server.ts:141-149`                                                                                     | `[SRC]`, `[ADV]` | Thiếu guard `Object.hasOwn(...)` trên 2 bảng tra cứu trong chính 2 file Tier 2 mà kế hoạch đang chỉnh sửa: (a) `resolveImageModelDisplay` (`modelCapabilities.ts:295`) dùng `LEGACY_DISPLAY_NAMES[raw]` (ngay cạnh bảng `LEGACY_DISPLAY_NAMES` đang được bổ sung `"lustify-v8"`) nên đầu vào `"toString"`/`"constructor"` trả về `Object.prototype.toString` (`Function`) thay vì `string`, phá hợp đồng kiểu tại `StreamingActivityBar.tsx:98`, `GalleryView.tsx:91,246`, `ImageGenPreview.tsx:55`; (b) `normalizeAspectRatioForModel` (`chatTools.server.ts:147`) tra cứu `OPENUNCENSORED_ASPECT_MAP[value]` trực tiếp từ `args.aspect_ratio` do LLM truyền vào nên `"toString"`/`"constructor"` trả về `Function` thay vì `"1:1"`, làm `evaluateImageStudioAccess` trả lỗi rò `[native code]`. |
|  3  | `DEFECT`         | `[MINOR]` | `docs/plans/active/2026-12-23-vi-translation-audit-remediation-plan.md:145,147`                                                                                                                            | `[SRC]`          | Mục 3 (`Cross-Task Dependencies`) khẳng định _"Không xung đột với kế hoạch đang mở `2026-12-23-vi-translation-audit-remediation-plan.md`"_ nhưng thực tế kế hoạch kia có lịch sửa trực tiếp `src/lib/utils/translations/vi.ts:678` (`imageModelDescLustifyV8`), `L681` (`studioOpenUncensoredCreateOnly`), `L691` (`uncensoredGuideSubtitleLustify`), `L738` (`uncensoredSampleLustify1`), và `L742` (`uncensoredSampleChroma1`) — trong đó 3 khóa (`L678`, `L691`, `L738`) bị xóa bởi kế hoạch này. Cần ghi nhận rõ vùng giao nhau để đồng bộ thứ tự thực thi.                                                                                                                                                                                                                                   |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/studioAccessPolicy.ts:165-171,297-315`, `src/app/api/chat-stream/tools/chatTools.server.ts:418-445`, `src/app/features/chat/components/hooks/useImageGenController.ts:273-297` | `[SRC]`, `[ADV]` | Chính sách phân quyền `requiresProRankOnly: true` được bảo toàn trên cả 3 lớp (`evaluateImageStudioAccess`, `coerceSelectableStudioModel`/`coerceStudioSettingsForAccess`, `executeGenerateImageTool`): `basic + BYOK` không bao giờ mở khóa `qwen-image-3-uncensored` hay legacy `lustify-v8`, và không có silent downgrade trong `chatTools.server.ts`. (Gợi ý nhỏ không chặn: đặt `evaluateImageStudioAccess` trước nhánh `isOuTarget && !hasOpenUncensoredKey` tại `chatTools.server.ts:426-429` để user `basic` luôn nhận `REQUIRES_PRO_OR_ADMIN_RANK` thay vì `CONFIG_ERROR` khi thiếu key server.)                                                                                                                                                                                         |
|  5  | `RISK_DISMISSED` | `[MINOR]` | `tests/architecture/fitness.test.ts:206`, `src/app/api/generate-image/route.ts:48`, `src/app/api/chat-stream/route.ts:6`, `src/lib/features/image-gen/uncensoredPromptGuide.ts:265-309`                    | `[SRC]`, `[CMD]` | Toàn bộ bất biến kiến trúc đạt chuẩn: `AF-01..AF-07` sạch (`ALLOWED_CROSS_FEATURE_EDGES.size === 25`, 0 cạnh cross-feature mới), `maxDuration` giữ nguyên dòng `48` (`300`) và `6` (`800`), toàn bộ 14 khóa `Lustify` + `uncensoredCatSkinRealism` không có tham chiếu mồ côi ngoài danh sách 41 file, và 5 chip từ khóa typography mới không chứa dấu phẩy/chấm phẩy nên `togglePromptKeyword` thêm/gỡ chính xác.                                                                                                                                                                                                                                                                                                                                                                                |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Type Contract**: **PASS** (`[SRC]` `modelCapabilities.ts:17-33`, `constants.ts:76-82`, `translations/vi.ts:678-745`, `translations/en.ts:669-736` — khóa 1:1, không `any`, thu hẹp kiểu sạch trong `useImageGenController.ts:273-297`).
- **S2 — Lifecycle & Cleanup**: **PASS** (`[SRC]` `generate-image/route.ts:346-354`, `chatTools.server.ts:357-374`, `UncensoredPromptGuideSheet.tsx:62-75` — `tempPathsToCleanup`, `cleanupUnpersistedChatImages`, timer cleanup, và `withToolKeepalive` không bị thay đổi hay suy yếu).
- **S3 — Database & Legacy Compatibility**: **PASS** (`[SRC]` `modelCapabilities.ts:264-296`, `galleryMapper.ts:193`, `studioHelpers.ts:143` — 0 migration SQL, bản ghi `lustify-v8` cũ hiển thị `"Lustify v8 (Legacy)"` và tự nâng cấp lên `"qwen-image-3-uncensored"` khi Pro/Admin Regenerate/Edit).
- **S4 — State & UI Coercion**: **PASS** (`[SRC]` `studioAccessPolicy.ts:297-365`, `useStudioSettings.ts:100-136`, `useImageGenController.ts:203-206,273-297` — mọi nhánh Pro/Admin, Basic+BYOK, Basic không BYOK, và `userSelectedModel` đều hội tụ sạch không vòng lặp render).
- **S5 — Security & Prototype Pollution**: **FAIL** (Defect #2 `[MAJOR]` — thiếu `Object.hasOwn` tại `modelCapabilities.ts:295` và `chatTools.server.ts:147`). Rank/BYOK gating đạt chuẩn.
- **S6 — Governance & Size Caps**: **FAIL** (Defect #1 `[MAJOR]` — `docs/CHANGELOG.md` đã ở `34,064` / `35,000` bytes và thiếu khai báo + bước rotate sang `docs/archive/CHANGELOG-legacy.md`).

#### Yêu Cầu Sửa Đổi Cho Revision 2

1. **[MAJOR — Defect #1]**: Khai báo `[MODIFY] docs/archive/CHANGELOG-legacy.md` trong Mục 5 và bổ sung bước rotate các mục `2026-12-22` cũ nhất từ cuối `docs/CHANGELOG.md` sang đầu `docs/archive/CHANGELOG-legacy.md` (cập nhật dòng mốc lưu trữ tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`, bảo toàn tổng số headings) tại Bước 7 để `docs/CHANGELOG.md` an toàn dưới ngưỡng `35,000` bytes trước khi chạy `node scripts/verify-docs.mjs --strict-shorthand`.
2. **[MAJOR — Defect #2]**: Bổ sung guard `Object.hasOwn(LEGACY_DISPLAY_NAMES, raw)` trong `resolveImageModelDisplay` (`src/lib/features/image-gen/modelCapabilities.ts:295`) và `Object.hasOwn(OPENUNCENSORED_ASPECT_MAP, value)` trong `normalizeAspectRatioForModel` (`src/app/api/chat-stream/tools/chatTools.server.ts:147`) vào Mục 6A, Mục 6C, Bước 1, Bước 5, và bổ sung kiểm thử `"toString"` / `"constructor"` / `"__proto__"` vào `TC-QWEN-01` & `TC-QWEN-06` (`modelCapabilities.test.ts`, `chatTools.server.test.ts`).
3. **[MINOR — Defect #3]**: Cập nhật mục `Cross-Task Dependencies` ở Mục 3 ghi nhận rõ vùng giao nhau thực tế với `docs/plans/active/2026-12-23-vi-translation-audit-remediation-plan.md` tại `src/lib/utils/translations/vi.ts:678,681,691,738,742`.

[CHANGES_REQUESTED]

### Audit Run 2

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon])
- **Plan Revision Reviewed**: Revision 2
- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-23-replace-lustify-with-qwen-image-3-uncensored.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR 5 findings with valid file:line`.
- **Prior Findings Check**:
  - Defect #1 (`[MAJOR]` — `docs/CHANGELOG.md` 35 KB rollover & `docs/archive/CHANGELOG-legacy.md`): **ĐÃ SỬA** (đã khai báo `[MODIFY] docs/archive/CHANGELOG-legacy.md` tại Mục 5 #12, bổ sung Bước 7 xoay vòng `docs/CHANGELOG.md:102-137`, cập nhật mốc ngày tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`, Probe N-04 kiểm tra `< 35,000` bytes + tổng headings `+1`, và AT-06).
  - Defect #2 (`[MAJOR]` — `Object.hasOwn` tại `modelCapabilities.ts:295` & `chatTools.server.ts:147`): **ĐÃ SỬA** (đã thêm `Object.hasOwn(LEGACY_DISPLAY_NAMES, raw)` tại Mục 6A / Bước 1, `Object.hasOwn(OPENUNCENSORED_ASPECT_MAP, value)` tại Mục 6C / Bước 5, cập nhật AT-03 và bổ sung test `"toString"`/`"constructor"`/`"__proto__"` trong `TC-QWEN-01` & `TC-QWEN-06`).
  - Defect #3 (`[MINOR]` — vùng giao nhau `vi.ts` với kế hoạch dịch thuật): **ĐÃ SỬA** (Mục 3 `Cross-Task Dependencies` đã liệt kê chính xác 5 dòng `vi.ts:678,681,691,738,742` và phân tách 3 khóa bị xóa với 2 khóa giữ nguyên).

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                                                                                 | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                             |
| :-: | :--------------- | :-------: | :-------------------------------------------------------------------------------------------------------------------------- | :--------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:289-296`, `src/app/api/chat-stream/tools/chatTools.server.ts:141-149`      | `[SRC]`, `[ADV]` | Cả 3 bảng tra cứu theo chuỗi bên ngoài (`RETIRED_IMAGE_MODEL_REPLACEMENTS`, `LEGACY_DISPLAY_NAMES`, `OPENUNCENSORED_ASPECT_MAP`) đều được bảo vệ bằng `Object.hasOwn(...)` và có ca kiểm thử trực tiếp cho `"toString"`, `"constructor"`, `"__proto__"` trong `TC-QWEN-01`, `TC-QWEN-02`, và `TC-QWEN-06`; không còn nguy cơ trả `Function` thay vì `string`/`StudioAspectRatio`. |
|  2  | `RISK_DISMISSED` | `[MINOR]` | `docs/CHANGELOG.md:7,102-137`, `docs/archive/CHANGELOG-legacy.md:3`, `scripts/verify-docs.mjs:553-560`                      | `[SRC]`, `[CMD]` | Kế hoạch xoay vòng các mục `2026-12-22` (`docs/CHANGELOG.md:102-137`) sang `docs/archive/CHANGELOG-legacy.md` (đã khai báo tại Mục 5 #12) giải phóng ~14 KB, đảm bảo `docs/CHANGELOG.md` cách xa ngưỡng `35,000` bytes và giữ nguyên tổng số headings (`baseline + 1`) cho `verify-docs.mjs --strict-shorthand`.                                                                  |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/utils/translations/vi.ts:678-745`, `docs/plans/active/2026-12-23-vi-translation-audit-remediation-plan.md:145,147` | `[SRC]`          | Vùng giao nhau thực tế (`vi.ts:678,681,691,738,742`) đã được ghi nhận minh bạch trong Mục 3; 3 khóa `Lustify` bị thay thế bởi bộ khóa `QwenImage3` tuân thủ STE-lite và Fixed Bilingual UI Glossary, còn 2 khóa `L681`/`L742` giữ nguyên không gây xung đột.                                                                                                                      |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Type Contract**: **PASS** (`[SRC]` `modelCapabilities.ts:17-33,289-296`, `constants.ts:76-82`, `chatTools.server.ts:141-149`, `vi.ts:678-745`, `en.ts:669-736` — TS strict sạch, `Object.hasOwn` giữ nguyên kiểu trả về `string` / `StudioAspectRatio`).
- **S2 — Lifecycle & Cleanup**: **PASS** (`[SRC]` `generate-image/route.ts:346-354`, `chatTools.server.ts:357-374`, `UncensoredPromptGuideSheet.tsx:62-75` — giữ nguyên cleanup/rollback và timer teardown).
- **S3 — Database & Legacy Compatibility**: **PASS** (`[SRC]` `modelCapabilities.ts:264-296`, `studioAccessPolicy.ts:297-315`, `useImageGenController.ts:273-297` — 0 migration SQL, tương thích ngược hoàn toàn cho `"lustify-v8"`).
- **S4 — State & UI Coercion**: **PASS** (`[SRC]` `useStudioSettings.ts:100-136`, `studioAccessPolicy.ts:297-365`, `useImageGenController.ts:203-206,273-297` — hội tụ sạch, không vòng lặp render).
- **S5 — Security & Prototype Pollution**: **PASS** (`[SRC]`, `[ADV]` `studioAccessPolicy.ts:165-171`, `modelCapabilities.ts:289-296`, `chatTools.server.ts:141-149,418-445` — `basic + BYOK` bị chặn 403 trên cả `"qwen-image-3-uncensored"` và `"lustify-v8"`; cả 3 map lookup đều có `Object.hasOwn`).
- **S6 — Governance & Size Caps**: **PASS** (`[CMD]` `verify-plan.mjs` PASS, `fitness.test.ts` 8/8 PASS, `maxDuration` khóa dòng `48`/`6`, kế hoạch xoay vòng `CHANGELOG.md` + `CHANGELOG-legacy.md` đảm bảo `< 35,000` bytes).

[AWAITING_CRITIC]

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon (critic)])
- **Plan Revision Reviewed**: Revision 2

CRITIC_VERDICT: DISAGREE_EVIDENCE

- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-23-replace-lustify-with-qwen-image-3-uncensored.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR 3 findings with valid file:line`.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS`, nhưng **live `docs/CHANGELOG.md` hiện là `34,988` bytes** (`143` dòng, chỉ còn **`12` bytes** dưới ngưỡng hard-fail `35,000` bytes; `19` current headings + `225` legacy headings = `244` total).
  - `[CMD]` `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → `1 passed (1), 8 passed (8)` (`ALLOWED_CROSS_FEATURE_EDGES.size === 25`).
  - `[CMD]` `git grep -l -i "lustify"` + `Test-Path -LiteralPath` → xác nhận `42/42` file `[MODIFY]` tại Mục 5 tồn tại trên đĩa và không còn file active nào bị bỏ sót ngoài danh sách khai báo.
- **Prior Findings Check**:
  - Audit Run 1 Defect #1 (`docs/CHANGELOG.md` rollover): **SỬA MỘT PHẦN** — Kế hoạch đã khai báo `docs/archive/CHANGELOG-legacy.md`, nhưng phạm vi dòng xoay vòng `docs/CHANGELOG.md:102-137` và số liệu `34,064` bytes đã lỗi thời so với working tree hiện tại (`docs/CHANGELOG.md:1-143`, `34,988` bytes sau khi bản ghi `Vietnamese Translation Audit Remediation & Bilingual Rules` được ghi ở `docs/CHANGELOG.md:11-14`).
  - Audit Run 1 Defect #2 (`Object.hasOwn` guards): **ĐÃ SỬA** (`LEGACY_DISPLAY_NAMES`, `RETIRED_IMAGE_MODEL_REPLACEMENTS`, `OPENUNCENSORED_ASPECT_MAP` + test prototype keys).
  - Audit Run 1 Defect #3 (`vi.ts` overlap): **SỬA MỘT PHẦN** — Kế hoạch dịch thuật tiếng Việt đã được áp dụng trong working tree (`git status`, `docs/CHANGELOG.md:11-14`), làm lệch toàn bộ dòng `vi.ts` thêm `+1` và làm Mục 6D (`imageModelDescQwenImage3: "high detail / uncensored"` cho cả VI & EN) gây thoái lui tiếng Anh chưa dịch trong `vi.ts`.

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                                                                                                                                                                                                                                         | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :-: | :--------------- | :-------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `DEFECT`         | `[MAJOR]` | `src/lib/utils/translations/vi.ts:679-680`, `src/lib/utils/translations/en.ts:669-670`, `.agents/rules/02-bilingual-writing.md:45-47`, `src/lib/utils/translations/index.test.ts:199-248`                                                                                           | `[SRC]`          | Mục 6D và `TC-QWEN-08` chỉ định `imageModelDescQwenImage3: "high detail / uncensored"` cho **cả VI & EN**. Tuy nhiên trên live `src/lib/utils/translations/vi.ts:679-680` (đã được chuẩn hóa tiếng Việt), `imageModelDescLustifyV8` là `"ảnh thật / không kiểm duyệt"` và `imageModelDescChroma` là `"đa năng / không kiểm duyệt"` (trong khi `en.ts:669-670` giữ tiếng Anh). Thực thi nguyên văn Mục 6D sẽ đưa chuỗi tiếng Anh thô `"high detail / uncensored"` vào `vi.ts` ngay sát `"đa năng / không kiểm duyệt"`, vi phạm `.agents/rules/02-bilingual-writing.md` và gây thoái lui trực tiếp bản sửa dịch thuật vừa hoàn tất. Cần tách rõ `en.ts`: `"high detail / uncensored"` và `vi.ts`: `"chi tiết cao / không kiểm duyệt"` (và kiểm chứng toàn bộ khóa `vi.ts` mới vượt qua `NP-01` tại `src/lib/utils/translations/index.test.ts:199-248`).         |
|  2  | `DEFECT`         | `[MAJOR]` | `docs/CHANGELOG.md:7,11-14,79-143`, `docs/archive/CHANGELOG-legacy.md:3`, `scripts/verify-docs.mjs:553-560`                                                                                                                                                                         | `[SRC]`, `[CMD]` | Mục 3 #6, Bước 7 và AT-06 trích dẫn mốc cũ `docs/CHANGELOG.md:1-137` (`34,064` bytes) và chỉ định xoay vòng `docs/CHANGELOG.md:102-137`. Trên file live (`143` dòng, **`34,988 / 35,000` bytes** — chỉ còn `12` bytes), dòng `101` là tiêu đề `## 2026-12-22: Novelcrafter Feedback Live Progress & Streaming Status UI` còn các gạch đầu dòng nằm ở `103-105`, và dòng `138-143` là mục `## 2026-12-22: Novelcrafter Quick Check...`. Cắt theo `102-137` sẽ **xé đôi mục dòng `101`** (tách bullet khỏi heading) đồng thời bỏ sót 4 mục `2026-12-22` ở dòng `79-101` và 1 mục ở dòng `138-143`, làm sai lệch hoàn toàn ghi chú mốc lưu trữ `2026-12-22` tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`. Phải cập nhật phạm vi xoay vòng sang toàn bộ khối `2026-12-22` tại `docs/CHANGELOG.md:79-143` (9 mục, tổng headings `244 -> 245`). |
|  3  | `DEFECT`         | `[MINOR]` | `src/lib/utils/translations/vi.ts:679,682,692,704,739,743`, `docs/CHANGELOG.md:11-14`                                                                                                                                                                                               | `[SRC]`          | Toàn bộ số dòng `vi.ts` trong Mục 3 (`Cross-Task Dependencies` & mục 5) bị lệch `-1` so với live code (`678->679`, `681->682`, `691->692`, `703->704`, `738->739`, `742->743`) và diễn đạt kế hoạch dịch thuật ở thì tương lai dù kế hoạch đó đã được áp dụng trong working tree. Cần đồng bộ số dòng và ghi rõ yêu cầu bảo toàn chuẩn tiếng Việt đã sửa.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/generate-image/route.ts:48`, `src/app/api/chat-stream/route.ts:6`, `src/app/api/novelcrafter/stream/route.ts:22`, `tests/architecture/fitness.test.ts:206`, `src/lib/features/chat/functionRegistry.ts:55-115`                                                         | `[SRC]`, `[CMD]` | Xác minh độc lập: `42/42` file `[MODIFY]` tồn tại, `git grep -i "lustify"` không sót tham chiếu active nào ngoài danh sách khai báo; `maxDuration` giữ nguyên dòng `48` (`300`), `6` (`800`), `22` (`300`); `ALLOWED_CROSS_FEATURE_EDGES.size === 25` (`fitness.test.ts` 8/8 PASS, `0` cross-feature edge mới); `functionRegistry.ts` giữ nguyên trạng thái stateless.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
|  5  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:179-199,289-296`, `src/lib/features/image-gen/studioAccessPolicy.ts:165-171,297-315`, `src/app/api/chat-stream/tools/chatTools.server.ts:141-149,418-445`, `src/lib/features/image-gen/openUncensoredImageService.server.ts:39-52` | `[SRC]`, `[ADV]` | Phân quyền `requiresProRankOnly: true` (`pro`/`admin` only, Gemini BYOK không bao giờ mở khóa), chống silent downgrade cho `lustify-v8` trong `chatTools.server.ts`, và guard `Object.hasOwn` trên `LEGACY_DISPLAY_NAMES`, `RETIRED_IMAGE_MODEL_REPLACEMENTS`, `OPENUNCENSORED_ASPECT_MAP` đều chặt chẽ; `ASPECT_RATIO_TO_SIZE` trong `openUncensoredImageService.server.ts:39-52` đã được chặn bởi Zod enum và `normalizeAspectRatioForModel` trước khi gọi.                                                                                                                                                                                                                                                                                                                                                                                                 |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Type Contract**: **PASS** (`[SRC]` `modelCapabilities.ts:11-33`, `constants.ts:76-82`, `useImageGenController.ts:273-297` — strict TS sạch, khóa 1:1 giữa `vi.ts`/`en.ts`, không `any`).
- **S2 — Lifecycle & Cleanup**: **PASS** (`[SRC]` `generate-image/route.ts:53-183`, `chatTools.server.ts:357-374`, `UncensoredPromptGuideSheet.tsx:62-75` — không ảnh hưởng cleanup/rollback hay timer teardown).
- **S3 — Database & Legacy Compatibility**: **PASS** (`[SRC]` `modelCapabilities.ts:264-296`, `studioAccessPolicy.ts:297-315`, `useImageGenController.ts:273-297` — 0 SQL migration, giữ nhãn `"Lustify v8 (Legacy)"` và nâng cấp sạch cho Pro/Admin).
- **S4 — State & UI Coercion**: **PASS** (`[SRC]` `useStudioSettings.ts:100-136`, `studioAccessPolicy.ts:297-365`, `useImageGenController.ts:203-206,273-297` — hội tụ sạch, không vòng lặp render).
- **S5 — Security & Prototype Pollution**: **PASS** (`[SRC]`, `[ADV]` `studioAccessPolicy.ts:165-171`, `modelCapabilities.ts:289-296`, `chatTools.server.ts:141-149,418-445` — `basic + BYOK` nhận `403 REQUIRES_PRO_OR_ADMIN_RANK` cho cả `qwen-image-3-uncensored` và legacy `lustify-v8`; cả 3 bảng tra cứu đều có `Object.hasOwn`).
- **S6 — Governance, Bilingual Compliance & Changelog Rollover**: **FAIL** — Defect #1 (`[MAJOR]` thoái lui tiếng Anh `"high detail / uncensored"` trong `vi.ts` ở Mục 6D / `TC-QWEN-08`) và Defect #2 (`[MAJOR]` phạm vi xoay vòng `docs/CHANGELOG.md:102-137` lỗi thời làm xé đôi mục dòng `101` và lệch mốc ngày khi file live đang ở `34,988 / 35,000` bytes).

#### Yêu Cầu Sửa Đổi Cho Revision 3

1. **[MAJOR — Defect #1]**: Sửa Mục 6D và `TC-QWEN-08` để tách bản dịch đúng chuẩn `.agents/rules/02-bilingual-writing.md`: `en.ts` dùng `imageModelDescQwenImage3: "high detail / uncensored"`, còn `vi.ts` dùng `imageModelDescQwenImage3: "chi tiết cao / không kiểm duyệt"` (nhất quán với `imageModelDescChroma: "đa năng / không kiểm duyệt"` tại `src/lib/utils/translations/vi.ts:680`), đồng thời cập nhật kỳ vọng trong `ChatImageModelSelector.test.tsx` và đảm bảo toàn bộ khóa tiếng Việt mới vượt qua kiểm tra `NP-01` tại `src/lib/utils/translations/index.test.ts:199-248`.
2. **[MAJOR — Defect #2]**: Cập nhật Mục 3 #6, Bước 7, AT-06 và Probe N-04 theo trạng thái live của `docs/CHANGELOG.md` (`143` dòng, `34,988 / 35,000` bytes, `19 + 225 = 244` headings): xoay vòng **trọn bộ 9 mục `2026-12-22`** tại `docs/CHANGELOG.md:79-143` sang đầu `docs/archive/CHANGELOG-legacy.md` (không cắt `102-137`), cập nhật mốc ngày tại `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3` thành `2026-12-22`, và xác nhận tổng headings sau khi thêm mục mới bằng `245` (`11` current + `234` legacy) với dung lượng `< 35,000` bytes.
3. **[MINOR — Defect #3]**: Cập nhật các tham chiếu dòng live trong Mục 3 sang `src/lib/utils/translations/vi.ts:679,682,692,704,739,743` và cập nhật ghi chú `Cross-Task Dependencies` phản ánh rằng kế hoạch dịch thuật đã được áp dụng trong working tree.

[CHANGES_REQUESTED]

### Audit Run 4

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon])
- **Plan Revision Reviewed**: Revision 3
- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-23-replace-lustify-with-qwen-image-3-uncensored.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR 5 findings with valid file:line`.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`Current CHANGELOG size: 34988 bytes`, `Current Headings: 19, Legacy Headings: 225, Total: 244`).
  - `[CMD]` `npx vitest run src/lib/utils/translations/index.test.ts --reporter=dot` → `1 passed (1), 11 passed (11)` (`NP-01`/`NP-02` baseline clean).
- **Prior Findings Check (from Audit Run 3 — Independent Critic Pass)**:
  - Defect #1 (`[MAJOR]` — bản địa hóa `vi.ts` vs `en.ts` & `NP-01`/`NP-02`): **ĐÃ SỬA** (Mục 3 #5, Mục 6D, Bước 3 và `TC-QWEN-08` đã tách rõ `en.ts`: `"high detail / uncensored"` vs `vi.ts`: `"chi tiết cao / không kiểm duyệt"` khớp `vi.ts:680`, bản địa hóa sạch bộ khóa `QwenImage3`, cập nhật `ChatImageModelSelector.test.tsx`, và bổ sung `src/lib/utils/translations/index.test.ts` vào Verification Plan Mục 9).
  - Defect #2 (`[MAJOR]` — số liệu live `docs/CHANGELOG.md` & xoay vòng trọn bộ 9 mục `2026-12-22`): **ĐÃ SỬA** (Mục 3 #6, Mục 5 #11–#12, Bước 7, Probe N-04 và AT-06 đã đồng bộ chính xác `docs/CHANGELOG.md:1-143`, `34,988 / 35,000` bytes, xoay vòng trọn khối 9 mục `docs/CHANGELOG.md:79-143` sang đầu `docs/archive/CHANGELOG-legacy.md`, cập nhật mốc lưu trữ `2026-12-22` tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`, đạt `11 + 234 = 245` headings).
  - Defect #3 (`[MINOR]` — số dòng `vi.ts` & thì diễn đạt `Cross-Task Dependencies`): **ĐÃ SỬA** (đồng bộ đúng 100% số dòng live `vi.ts:679,680,682,692,704,732,739,743` và `docs/CHANGELOG.md:11-14`, ghi nhận rõ kế hoạch dịch thuật đã áp dụng và bảo toàn `vi.ts:680,682,743`).

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                                                                                                                                                              | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                    |
| :-: | :--------------- | :-------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/utils/translations/vi.ts:679-743`, `src/lib/utils/translations/en.ts:669-670`, `src/lib/utils/translations/index.test.ts:199-256`                                                               | `[SRC]`, `[CMD]` | Xác minh trực tiếp working tree live: mọi số dòng trích dẫn (`679`, `680`, `682`, `692`, `704`, `732`, `739`, `743`) khớp tuyệt đối; chuỗi `vi.ts` mới (`"chi tiết cao / không kiểm duyệt"`, `"nhãn"` thay `"tag"`, `"Các model OpenUncensored..."`) không chạm bất kỳ regex cấm nào trong `NP-01` (`index.test.ts:199-248`) và giữ nguyên 0 placeholder lệch (`NP-02`). |
|  2  | `RISK_DISMISSED` | `[MINOR]` | `docs/CHANGELOG.md:7,11-14,79-143`, `docs/archive/CHANGELOG-legacy.md:3`, `scripts/verify-docs.mjs:553-560`                                                                                              | `[SRC]`, `[CMD]` | Kiểm đếm trực tiếp trên live `docs/CHANGELOG.md:79-143`: có đúng `9` tiêu đề `## 2026-12-22:` (dòng `79, 86, 94, 101, 109, 115, 122, 130, 138`) và file hiện dài `34,988` bytes (`19 + 225 = 244` headings). Xoay vòng trọn khối `79-143` cộng 1 mục mới cho ra chính xác `11 + 234 = 245` headings và hạ dung lượng về ~`18 KB` (`< 35,000` bytes), không xé mục.       |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:289-296`, `src/app/api/chat-stream/tools/chatTools.server.ts:141-149,418-445`, `src/app/features/chat/components/ChatImageModelSelector.test.tsx:10-40` | `[SRC]`, `[ADV]` | Toàn bộ guard `Object.hasOwn` (`LEGACY_DISPLAY_NAMES`, `RETIRED_IMAGE_MODEL_REPLACEMENTS`, `OPENUNCENSORED_ASPECT_MAP`), phân quyền `requiresProRankOnly: true` (chặn `basic + BYOK` trên cả `qwen-image-3-uncensored` & `lustify-v8`), và cập nhật mock tiếng Việt trong `ChatImageModelSelector.test.tsx` (`TC-QWEN-08`) đều nhất quán và không phát sinh thoái lui.   |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Type Contract**: **PASS** (`[SRC]` `modelCapabilities.ts:11-33,289-296`, `constants.ts:76-82`, `chatTools.server.ts:141-149`, `vi.ts:679-743`, `en.ts:669-736` — TS strict sạch, 100% key parity 1:1 giữa `vi.ts`/`en.ts`, `NP-01`/`NP-02` sạch).
- **S2 — Lifecycle & Cleanup**: **PASS** (`[SRC]` `generate-image/route.ts:346-354`, `chatTools.server.ts:357-374`, `UncensoredPromptGuideSheet.tsx:62-75` — giữ nguyên cleanup/rollback và timer teardown).
- **S3 — Database & Legacy Compatibility**: **PASS** (`[SRC]` `modelCapabilities.ts:264-296`, `studioAccessPolicy.ts:297-315`, `useImageGenController.ts:273-297` — 0 SQL migration, tương thích ngược hoàn toàn cho `"lustify-v8"`).
- **S4 — State & UI Coercion**: **PASS** (`[SRC]` `useStudioSettings.ts:100-136`, `studioAccessPolicy.ts:297-365`, `useImageGenController.ts:203-206,273-297` — hội tụ sạch, không vòng lặp render).
- **S5 — Security & Prototype Pollution**: **PASS** (`[SRC]`, `[ADV]` `studioAccessPolicy.ts:165-171`, `modelCapabilities.ts:289-296`, `chatTools.server.ts:141-149,418-445` — `basic + BYOK` nhận `403 REQUIRES_PRO_OR_ADMIN_RANK` cho cả `qwen-image-3-uncensored` và `lustify-v8`; cả 3 bảng tra cứu đều có `Object.hasOwn`).
- **S6 — Governance, Bilingual Compliance & Changelog Rollover**: **PASS** (`[CMD]` `verify-plan.mjs` PASS, `verify-docs.mjs --strict-shorthand` PASS, `index.test.ts` 11/11 PASS, `fitness.test.ts` 8/8 PASS, rollover trọn khối `docs/CHANGELOG.md:79-143` bảo toàn `11 + 234 = 245` headings và `< 35,000` bytes).

[AWAITING_CRITIC]

### Audit Run 5 (Independent Critic Pass)

- **Reviewer**: Subagent @reviewer ([REVIEWER_MODEL: Gemini 4 Neon (critic)])
- **Plan Revision Reviewed**: Revision 3

CRITIC_VERDICT: AGREE

- **Verification Output**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-23-replace-lustify-with-qwen-image-3-uncensored.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR 3 findings with valid file:line`.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`Current CHANGELOG size: 34988 bytes`, `Current Headings: 19, Legacy Headings: 225, Total: 244`).
  - `[CMD]` `npx vitest run tests/architecture/fitness.test.ts src/lib/utils/translations/index.test.ts --reporter=dot` → `2 passed (2), 19 passed (19)` (`ALLOWED_CROSS_FEATURE_EDGES.size === 25`, `NP-01`/`NP-02` clean).
  - `[CMD]` `Test-Path` & `git grep -i -l "lustify" -- src/ tests/ docs/models.md` → `42/42` `[MODIFY]` files tồn tại (`Missing=0`), `37/37` file active chứa `lustify` nằm gọn trong danh sách khai báo (`Unlisted=0`; 5 file còn lại là `studioAccessPolicy.ts`, `useImageGenController.ts`, `useImageGenController.test.ts`, `docs/CHANGELOG.md`, `docs/archive/CHANGELOG-legacy.md`).
  - `[CMD]` `Select-String -Pattern "export const maxDuration"` → `src/app/api/generate-image/route.ts:48` (`300`), `src/app/api/chat-stream/route.ts:6` (`800`), `src/app/api/novelcrafter/stream/route.ts:22` (`300`).
  - `[CMD]` Đếm trực tiếp `docs/CHANGELOG.md` → `143` dòng, `34,988` bytes, `10` mục `2026-12-23` + `9` mục `2026-12-22` tại dòng `79, 86, 94, 101, 109, 115, 122, 130, 138`; dòng `1..78` chiếm `21,404` bytes.
- **Prior Findings Check (from Audit Run 3 — Independent Critic Pass)**:
  - Defect #1 (`[MAJOR]` — bản địa hóa `vi.ts` vs `en.ts` & `NP-01`/`NP-02`): **ĐÃ SỬA** — Mục 3 #5, Mục 6D, Bước 3, và `TC-QWEN-08` đã tách rõ `en.ts` (`"high detail / uncensored"`) và `vi.ts` (`"chi tiết cao / không kiểm duyệt"`), khớp `src/lib/utils/translations/vi.ts:680` và không chạm bất kỳ regex cấm nào trong `src/lib/utils/translations/index.test.ts:199-256`.
  - Defect #2 (`[MAJOR]` — xoay vòng trọn bộ 9 mục `2026-12-22` của `docs/CHANGELOG.md`): **ĐÃ SỬA** — Mục 3 #6, Mục 5 #11–#12, Bước 7, Probe N-04 và AT-06 đã đồng bộ số liệu live (`34,988` bytes, `143` dòng), chỉ định xoay vòng trọn khối `docs/CHANGELOG.md:79-143` sang đầu `docs/archive/CHANGELOG-legacy.md`, cập nhật mốc `2026-12-22` tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`, đạt `11 + 234 = 245` headings và dung lượng ~`23–24 KB` (`< 35,000` bytes).
  - Defect #3 (`[MINOR]` — số dòng `vi.ts` & `Cross-Task Dependencies`): **ĐÃ SỬA** — Toàn bộ số dòng trích dẫn (`vi.ts:679,680,682,692,704,732,739,743`, `en.ts:669,670,694`) khớp 100% với working tree live.

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                                                                                                                                                                                 | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :-: | :--------------- | :-------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:198,289-330`, `src/lib/features/image-gen/studioAccessPolicy.ts:165-171,297-315`, `src/app/api/chat-stream/tools/chatTools.server.ts:141-149,418-445`                      | `[SRC]`, `[ADV]` | Xác minh độc lập trên live source: `requiresProRankOnly: true` chặn `basic + Gemini BYOK` ở mọi đường (`evaluateImageStudioAccess`, `coerceSelectableStudioModel`, `coerceStudioSettingsForAccess`, `useImageGenController.ts:273-297`, `executeGenerateImageTool`); ánh xạ `lustify-v8` → `qwen-image-3-uncensored` trước bước kiểm tra quyền trong `chatTools.server.ts` triệt tiêu silent downgrade; cả 3 map tra cứu (`LEGACY_DISPLAY_NAMES`, `RETIRED_IMAGE_MODEL_REPLACEMENTS`, `OPENUNCENSORED_ASPECT_MAP`) được bảo vệ bằng `Object.hasOwn(...)`. |
|  2  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/utils/translations/vi.ts:679-743`, `src/lib/utils/translations/en.ts:669-736`, `src/lib/utils/translations/index.test.ts:199-256`, `src/lib/features/image-gen/uncensoredPromptGuide.ts:249-309`                   | `[SRC]`, `[CMD]` | Toàn bộ tham chiếu dòng `vi.ts`/`en.ts` khớp 100% live code; mô tả mới (`"chi tiết cao / không kiểm duyệt"` / `"high detail / uncensored"`) và nhóm từ khóa `uncensoredCatTypography` nhất quán với `.agents/rules/02-bilingual-writing.md`, vượt `NP-01`/`NP-02` (`11/11` PASS), và `escapeRegex` + `removePromptKeyword` (`uncensoredPromptGuide.ts:249-290`) xử lý an toàn 5 chip typography có dấu nháy đơn và dấu chấm (`'EST. 1994'`).                                                                                                              |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `docs/CHANGELOG.md:7,79-143`, `docs/archive/CHANGELOG-legacy.md:3`, `scripts/verify-docs.mjs:553-560`                                                                                                                       | `[SRC]`, `[CMD]` | Xác minh trực tiếp: `docs/CHANGELOG.md` đang ở `34,988` bytes (`143` dòng, `19` headings = `10` mục `2026-12-23` + `9` mục `2026-12-22` tại `L79..L143`), `CHANGELOG-legacy.md` có `225` headings (`244` tổng). Xoay vòng trọn khối `L79..L143` giữ lại `21,404` bytes trước khi thêm 1 mục mới → tổng `11 + 234 = 245` headings, `< 35,000` bytes, không xé mục và khớp mốc `2026-12-22`.                                                                                                                                                                |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/generate-image/route.ts:48`, `src/app/api/chat-stream/route.ts:6`, `src/app/api/novelcrafter/stream/route.ts:22`, `tests/architecture/fitness.test.ts:206`, `src/lib/features/chat/functionRegistry.ts:55-115` | `[SRC]`, `[CMD]` | Toàn bộ bất biến kiến trúc giữ nguyên vẹn: `42/42` file `[MODIFY]` tồn tại, `0` tham chiếu `lustify` active bị sót, `maxDuration` giữ đúng dòng `48`/`6`/`22`, `ALLOWED_CROSS_FEATURE_EDGES.size === 25` (`fitness.test.ts` `8/8` PASS, `studioHelpers.ts:10-25` đã import `./modelCapabilities` sẵn nên `0` cạnh/vòng mới), và `functionRegistry.ts` giữ nguyên stateless.                                                                                                                                                                               |

#### Mental Simulation & Adversarial Summary

- **S1 — Build & Type Contract**: **PASS** (`[SRC]` `modelCapabilities.ts:11-33,289-330`, `constants.ts:76-82`, `studioHelpers.ts:10-25,200`, `useImageGenController.ts:273-297`, `chatTools.server.ts:141-149,418-425` — TS strict sạch, zero `any`, khóa VI/EN khớp 1:1).
- **S2 — Lifecycle & Cleanup**: **PASS** (`[SRC]` `generate-image/route.ts:48`, `chatTools.server.ts:357-374`, `UncensoredPromptGuideSheet.tsx` — không làm suy yếu rollback storage, abort signal, keepalive timer hay unmount cleanup).
- **S3 — Database & Legacy Compatibility**: **PASS** (`[SRC]` `modelCapabilities.ts:264-296`, `studioAccessPolicy.ts:297-315`, `useImageGenController.ts:273-297` — 0 SQL migration, lịch sử `"lustify-v8"` hiển thị `"Lustify v8 (Legacy)"`, Pro/Admin tự nâng cấp sang `"qwen-image-3-uncensored"` khi Regenerate/Edit hoặc hydrate).
- **S4 — State & UI Coercion**: **PASS** (`[SRC]` `studioAccessPolicy.ts:297-365`, `useStudioSettings.ts:100`, `useImageGenController.ts:203-206,273-297` — mọi nhánh Pro/Admin, Basic+BYOK, Basic không BYOK và `userSelectedModel` hội tụ sạch không vòng lặp render).
- **S5 — Security & Prototype Pollution**: **PASS** (`[SRC]`, `[ADV]` `studioAccessPolicy.ts:165-171`, `modelCapabilities.ts:198,289-296`, `chatTools.server.ts:141-149,418-445` — `basic + BYOK` bị chặn `REQUIRES_PRO_OR_ADMIN_RANK` trên cả `qwen-image-3-uncensored` và legacy `lustify-v8`; cả 3 bảng tra cứu đều dùng `Object.hasOwn`, chặn `"toString"`/`"constructor"`/`"__proto__"`).
- **S6 — Governance, Bilingual Compliance & Changelog Rollover**: **PASS** (`[CMD]` `verify-plan.mjs` PASS `0 failures, 0 warnings`, `verify-docs.mjs --strict-shorthand` PASS, `fitness.test.ts` `8/8` PASS, `translations/index.test.ts` `11/11` PASS, `maxDuration` nguyên vẹn, rollover trọn khối `2026-12-22` đạt `11 + 234 = 245` headings và `< 35,000` bytes).

[PLAN_APPROVED]
