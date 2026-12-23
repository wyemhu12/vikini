# Plan: Replace Retired `lustify-v8` with `qwen-image-3-uncensored`

- **Status**: Awaiting Critic
- **Revision**: 2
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
5. **Translation Limit Note & Unused Key Cleanup**:
   - `src/lib/utils/translations/vi.ts:703` và `src/lib/utils/translations/en.ts:694` đang ghi `"Venice-hosted models"` cho `uncensoredGuideLimitNote`; không có test nào assert chuỗi `"Venice"` nên cập nhật thành OpenUncensored để phản ánh đúng 3 provider (`OpenUncensored GPU`, `Venice`, `NanoGPT`) `[CMD: git grep -n "Venice\|uncensoredGuideLimitNote" src/ docs/models.md]`.
   - `uncensoredCatSkinRealism` chỉ dùng bởi `lustify-v8` (`src/lib/features/image-gen/uncensoredPromptGuide.ts:89`), thay thế sạch bằng `uncensoredCatTypography` cho nhóm từ khóa chữ/biển hiệu của Qwen Image 3 `[CMD: git grep -n "uncensoredCatSkinRealism\|imageModelDescLustifyV8" src/]`.
6. **Changelog Size Budget & Prototype-Safe Lookup Guards**:
   - `docs/CHANGELOG.md:1-137` hiện đạt `34,064 / 35,000` bytes (còn `936` bytes trước giới hạn hard-fail `< 35,000` bytes trong `scripts/verify-docs.mjs:553-560`) `[SRC]`. Việc thêm bản ghi mới bắt buộc xoay vòng (rotate) các mục `2026-12-22` cũ nhất từ `docs/CHANGELOG.md:102-137` lên đầu `docs/archive/CHANGELOG-legacy.md` và cập nhật dòng mốc lưu trữ tại `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3`.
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

- **Vùng giao nhau với kế hoạch dịch thuật đang mở (`docs/plans/active/2026-12-23-vi-translation-audit-remediation-plan.md`, mục Group 1–4)**:
  - Kế hoạch kia có lịch sửa trực tiếp 5 dòng trong vùng OpenUncensored của `vi.ts`: `src/lib/utils/translations/vi.ts:678` (`imageModelDescLustifyV8`), `src/lib/utils/translations/vi.ts:681` (`studioOpenUncensoredCreateOnly`), `src/lib/utils/translations/vi.ts:691` (`uncensoredGuideSubtitleLustify`), `src/lib/utils/translations/vi.ts:738` (`uncensoredSampleLustify1`), và `src/lib/utils/translations/vi.ts:742` (`uncensoredSampleChroma1`).
  - Trong đó 3 khóa `Lustify` (`src/lib/utils/translations/vi.ts:678`, `src/lib/utils/translations/vi.ts:691`, `src/lib/utils/translations/vi.ts:738`) bị xóa và thay bằng bộ khóa `QwenImage3` trong kế hoạch này (các bản dịch tiếng Việt mới của `QwenImage3` đã tuân thủ STE-lite và Fixed Bilingual UI Glossary). Khi kế hoạch dịch thuật chạy sau kế hoạch này, bỏ qua 3 khóa `Lustify` đã xóa; còn `src/lib/utils/translations/vi.ts:681` và `src/lib/utils/translations/vi.ts:742` được kế hoạch này giữ nguyên nên không phát sinh xung đột trực tiếp.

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
11. `[MODIFY]` `docs/CHANGELOG.md` — Xoay vòng (rotate) các mục `2026-12-22` cũ nhất sang `docs/archive/CHANGELOG-legacy.md`, cập nhật ghi chú mốc lưu trữ tại dòng 7, và thêm bản ghi mới nhất lên đầu (giữ tổng kích thước `< 35,000` bytes).
12. `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` — Tiếp nhận các mục `2026-12-22` được xoay vòng từ `docs/CHANGELOG.md` vào đầu phần lưu trữ và cập nhật dòng mốc lưu trữ tại dòng 3 (bảo toàn toàn bộ headings).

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

- **Model description key**: `imageModelDescQwenImage3: "high detail / uncensored"` (VI & EN).
- **Guide metadata keys**:
  - `uncensoredGuideTitleQwenImage3`, `uncensoredGuideSubtitleQwenImage3`, `uncensoredGuideFormulaQwenImage3`
  - `uncensoredGuideTipQwen1`, `uncensoredGuideTipQwen2`, `uncensoredGuideTipQwen3`, `uncensoredGuideTipQwen4`
  - `uncensoredGuideAvoidQwenImage3`
  - `uncensoredGuideLimitNote` (updated from Venice-only wording to OpenUncensored wording)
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

- [ ] **Bước 1 — Core Capabilities & Constants**: Cập nhật `src/lib/features/image-gen/modelCapabilities.ts` (đổi hằng sang `OPENUNCENSORED_QWEN_IMAGE_MODEL`, cập nhật `ACTIVE_IMAGE_MODEL_IDS`, `OpenUncensoredImageModelId`, `OPENUNCENSORED_IMAGE_MODEL_SET`, `IMAGE_MODEL_CAPABILITIES`, `LEGACY_DISPLAY_NAMES`, thêm guard `Object.hasOwn(LEGACY_DISPLAY_NAMES, raw)` trong `resolveImageModelDisplay`, thêm `resolveRetiredImageModelReplacement` và nâng cấp `coerceSelectableStudioModel`) và `src/lib/utils/constants.ts` (`ALLOWED_GENERATE_IMAGE_MODELS`).
- [ ] **Bước 2 — Access Coercion & Studio Helpers**: Cập nhật `src/lib/features/image-gen/studioAccessPolicy.ts` (`coerceStudioSettingsForAccess` dùng `resolveRetiredImageModelReplacement`) và `src/lib/features/image-gen/studioHelpers.ts` (`estimateGenerationSeconds` dùng `isOpenUncensoredImageModel(model)`).
- [ ] **Bước 3 — Bilingual Translations (`vi.ts` & `en.ts`)**: Thay thế đồng bộ 1:1 các khóa `imageModelDescLustifyV8`, `uncensoredGuide*Lustify*`, `uncensoredSampleLustify*`, và `uncensoredCatSkinRealism` bằng bộ khóa `QwenImage3` / `uncensoredCatTypography`, đồng thời cập nhật `uncensoredGuideLimitNote` trong `src/lib/utils/translations/vi.ts` và `src/lib/utils/translations/en.ts`.
- [ ] **Bước 4 — Uncensored Prompt Guide**: Thay entry `"lustify-v8"` bằng entry `"qwen-image-3-uncensored"` trong `src/lib/features/image-gen/uncensoredPromptGuide.ts` với 5 nhóm từ khóa và 4 prompt mẫu `<= 1500` ký tự sử dụng tỷ lệ hợp lệ trong `OPENUNCENSORED_ASPECT_RATIOS`.
- [ ] **Bước 5 — Chat Image Mode & Automatic In-Chat Tool**: Cập nhật `src/app/api/chat-stream/tools/chatTools.server.ts` (chuyển sang `OPENUNCENSORED_QWEN_IMAGE_MODEL`, thêm guard `Object.hasOwn(OPENUNCENSORED_ASPECT_MAP, value)` trong `normalizeAspectRatioForModel`, cập nhật mô tả tool/protocol, áp dụng `resolveRetiredImageModelReplacement` ở Guard 4) và `src/app/features/chat/components/hooks/useImageGenController.ts` (áp dụng `resolveRetiredImageModelReplacement` trong `handleImageRegenerate` và `handleImageEdit`).
- [ ] **Bước 6 — Co-Located Unit & Route Tests (30 files)**: Cập nhật 30 file test được liệt kê trong Section 5 sang `"qwen-image-3-uncensored"`, đồng thời bổ sung các ca kiểm thử hồi quy cho legacy `"lustify-v8"` (hiển thị `"Lustify v8 (Legacy)"`, `coerceSelectableStudioModel`, `coerceStudioSettingsForAccess`, `useImageGenController` Regenerate/Edit, `chatTools.server.ts` Pro upgrade + Basic+BYOK 403 block, `generateRequestSchema` từ chối `"lustify-v8"`) và kiểm thử prototype-key (`"toString"`, `"constructor"`, `"__proto__"`) cho `resolveImageModelDisplay`, `resolveRetiredImageModelReplacement`, và `normalizeAspectRatioForModel`.
- [ ] **Bước 7 — Documentation & Changelog Rollover**: Cập nhật `docs/models.md` (hàng bảng `qwen-image-3-uncensored` + ghi chú legacy `lustify-v8`); xoay vòng (rotate) các mục `2026-12-22` cũ nhất từ cuối `docs/CHANGELOG.md` sang đầu `docs/archive/CHANGELOG-legacy.md`, cập nhật ghi chú mốc lưu trữ tại `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3`, thêm bản ghi phát hành mới lên đầu `docs/CHANGELOG.md` (giữ tổng kích thước `< 35,000` bytes và bảo toàn tổng số headings `## ` trên cả 2 file tăng đúng `+1`).
- [ ] **Bước 8 — Verification & Negative Probes**: Chạy đầy đủ chuỗi kiểm chứng trong Verification Plan (type-check, lint, test suite, fitness test, `verify-docs.mjs --strict-shorthand`, grep probe, kiểm tra rollover heading + kích thước changelog, và kiểm tra vị trí dòng `maxDuration`).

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
| `TC-QWEN-08` | `StudioInspector`, `StudioComposer`, `ChatImageModelSelector`, `StreamingActivityBar`                                                                                                                        | Hiển thị `"Qwen Image 3 Uncensored"` + `"high detail / uncensored"`, khóa với `basic` + BYOK, mở với `pro`, bật `UncensoredPromptGuideSheet` và bộ đếm `/1500`, hiển thị `"Generating image with Qwen Image 3 Uncensored..."`.                                                                                                                                                                                                                                                                                                      |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Automated Verification Commands (PowerShell 5.1)

1. **Targeted Co-Located Tests (Fast Loop)**:
   ```powershell
   npx vitest run --reporter=dot src/lib/features/image-gen/ src/app/api/chat-stream/tools/chatTools.server.test.ts src/app/api/generate-image/route.test.ts src/app/api/edit-image/route.test.ts src/app/api/edit-image-multi/route.test.ts src/app/features/image-gen/ src/app/features/chat/components/ChatImageModelSelector.test.tsx src/app/features/chat/components/StreamingActivityBar.test.tsx src/app/features/chat/components/hooks/useImageGenController.test.ts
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
- **Probe N-04 (Changelog Size Cap & Rollover Integrity)**: Verify `(Get-Item docs/CHANGELOG.md).Length -lt 35000`, verify `node scripts/verify-docs.mjs --strict-shorthand` exits `0`, and verify total `^## ` heading count across `docs/CHANGELOG.md` + `docs/archive/CHANGELOG-legacy.md` equals baseline `+ 1` (zero dropped release entries).

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Risk / Adversarial Timeline                                                                                                                                                                                                                                                                                                                                                                                                                               | Impact                                              | Technical Control                                                                                                                                                                                                                                                                   |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AT-01: User `pro` bấm Regenerate hoặc Edit Prompt trên ảnh chat cũ sinh bởi `lustify-v8`** — Nếu không ánh xạ model cũ, request gửi `"lustify-v8"` lên `/api/generate-image` (gặp 400 Zod hoặc 404 OpenUncensored) hoặc rơi về Nano Banana ngoài ý muốn.                                                                                                                                                                                                | Broken UX / 400 error on legacy messages            | `resolveRetiredImageModelReplacement("lustify-v8")` trả `"qwen-image-3-uncensored"` trong `coerceSelectableStudioModel`, `coerceStudioSettingsForAccess`, và `useImageGenController.ts` (`handleImageRegenerate` / `handleImageEdit`).                                              |
| **AT-02: LLM đọc tin nhắn lịch sử có `"lustify-v8"` và gọi `generate_image({ model: "lustify-v8" })` cho user `basic + Gemini BYOK`** — Nếu coi `"lustify-v8"` là model không tồn tại và fallback về `resolveDefaultChatImageModel`, hệ thống sẽ âm thầm sinh ảnh bằng Nano Banana thay vì báo lỗi phân quyền.                                                                                                                                            | Policy bypass / silent downgrade violating `TC-02`  | `executeGenerateImageTool` ánh xạ `"lustify-v8"` → `"qwen-image-3-uncensored"` trước `evaluateImageStudioAccess`; user `basic + BYOK` nhận `REQUIRES_PRO_OR_ADMIN_RANK` và không gọi bất kỳ model sinh ảnh nào.                                                                     |
| **AT-03: Prototype-key injection qua `modelId` hoặc `args.aspect_ratio` (ví dụ `"toString"`, `"constructor"`, `"__proto__"`)** — Tra cứu trực tiếp `RETIRED_IMAGE_MODEL_REPLACEMENTS[raw]`, `LEGACY_DISPLAY_NAMES[raw]` (`src/lib/features/image-gen/modelCapabilities.ts:295`), hoặc `OPENUNCENSORED_ASPECT_MAP[value]` (`src/app/api/chat-stream/tools/chatTools.server.ts:147`) không có `Object.hasOwn` sẽ trả về `Function` thay vì `string`/`null`. | Runtime type confusion / `[native code]` error leak | Dùng `Object.hasOwn(...)` trên cả 3 bảng tra cứu (`resolveRetiredImageModelReplacement`, `resolveImageModelDisplay`, `normalizeAspectRatioForModel`) và kiểm thử `"toString"` / `"constructor"` / `"__proto__"` trong `modelCapabilities.test.ts` & `chatTools.server.test.ts`.     |
| **AT-04: Prompt mẫu hoặc từ khóa Qwen Image 3 vượt 1,500 ký tự hoặc lệch khóa song ngữ `vi.ts`/`en.ts`** — Gây lỗi 400 khi bấm "Dùng mẫu" hoặc vỡ TypeScript build.                                                                                                                                                                                                                                                                                       | Broken Prompt Guide / CI failure                    | Giữ cả 4 mẫu dưới 450 ký tự, kiểm tra tự động trong `uncensoredPromptGuide.test.ts` (`TC-UPG-03`) và compile-time parity check trong `translations/index.ts`.                                                                                                                       |
| **AT-05: Dịch dòng `export const maxDuration` trong API route** — Làm sai lệch chứng cứ dòng trong `src/app/api/AGENTS.md` và `scripts/verify-docs.mjs`.                                                                                                                                                                                                                                                                                                  | Governance verification failure                     | Không chỉnh sửa `src/app/api/generate-image/route.ts` và `src/app/api/chat-stream/route.ts`; chạy Probe W-02 + `node scripts/verify-docs.mjs --strict-shorthand`.                                                                                                                   |
| **AT-06: `docs/CHANGELOG.md` vượt ngưỡng `35,000` bytes sau khi thêm bản ghi mới** — Hiện tại `docs/CHANGELOG.md` đã ở `34,064` bytes nên thêm entry mới sẽ làm `scripts/verify-docs.mjs:553-560` hard-fail ở Bước 8.                                                                                                                                                                                                                                     | Verification Gate failure (`npm run verify`)        | Khai báo `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` tại Mục 5, xoay vòng các mục `2026-12-22` cũ nhất từ `docs/CHANGELOG.md` sang `docs/archive/CHANGELOG-legacy.md`, cập nhật mốc lưu trữ tại `docs/CHANGELOG.md:7` & `docs/archive/CHANGELOG-legacy.md:3`, và chạy Probe N-04. |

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
