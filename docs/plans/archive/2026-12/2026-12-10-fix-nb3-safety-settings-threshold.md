# Implementation Plan: Fix NB3 Interactions `safety_settings.threshold` HTTP 400 & Post-Prettier CI Failures (`TC-13`, `TC-G5`, 13 ESLint `curly` Warnings)

- **Author**: Subagent @planner ([PLANNER_MODEL: gemini-4-argon])
- **Date**: 2026-12-10
- **Revision**: 2
- **Status**: Completed

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Khắc phục đồng bộ 1 lỗi production live trên Gemini Interactions API và toàn bộ 2 lỗi CI + 13 cảnh báo ESLint phát sinh sau khi Prettier (`lint-staged`) định dạng lại mã nguồn Image Studio:

1. **Production HTTP 400 trên Gemini Interactions API (`POST /v1beta/interactions`)**:
   ```text
   [ERROR] [generate-image] Image Gen Route Error: 400 The value 'block_none' is not supported for 'safety_settings[0..3].threshold' on the Gemini API, it is allowed on the Gemini Enterprise Agent Platform. Supported values: 'block_low_and_above', 'block_medium_and_above', 'block_only_high', 'off'.
   ```
   Đổi `threshold` từ `"block_none"` sang `"off"` trong `src/lib/features/image-gen/interactionsPayloadBuilder.ts` và thêm test regression.
2. **CI Failure 1 — `src/lib/config/theme-config.test.ts` (`TC-13`: `hooks <= 350L`)**:
   Sau khi Prettier chạy, `useImageGenStudio.ts` tăng lên **454 dòng** và `useImageStudioActions.ts` tăng lên **419 dòng** (vượt trần `MAX_HOOK_LINES = 350`). Tách sạch sub-hooks (`useStudioSettings.ts`, `useStudioProjects.ts`, `useStudioItemActions.ts`) và helper thực thi (`studioActionExecution.ts`) để mọi hook trong `src/app/features/image-gen/components/hooks/` đạt **<= 300 dòng ngay cả sau `npx prettier --write`**.
3. **CI Failure 2 — `.agents/scripts/code-freeze-guard.test.ts` (`TC-G5`)**:
   Prettier mở rộng phần imports/Zod schema trong `src/app/api/edit-image/route.ts` khiến `export const maxDuration = 300;` trượt từ dòng **36** xuống dòng **42**, làm hỏng kiểm tra `mental-simulation.md` (`src/app/api/edit-image/route.ts:36`). Sắp xếp lại khai báo `editImageOptionsSchema` + `export const maxDuration = 300;` trong `src/app/api/edit-image/route.ts` (không chạm `.agents/**`) để `maxDuration` cố định tại **đúng dòng 36** và bền vững sau `npx prettier --check`.
4. **13 ESLint `curly` Warnings & `studioHelpers.ts` Size Cap (`484L > 400L`)**:
   Thêm `{}` cho toàn bộ 13 lệnh `if` đa dòng đang cảnh báo `curly` (`edit-image-multi/route.ts`, `generate-image/route.ts`, `useImageStudioActions.ts`, `studioHelpers.ts`), đồng thời tách phần network/upload/variation/quota từ `studioHelpers.ts` (484 dòng) sang `studioNetworkHelpers.ts` (+ test co-located `studioNetworkHelpers.test.ts`) và re-export qua facade `studioHelpers.ts` để cả 2 file đều **<= 300 dòng sau Prettier** và `npm run lint` đạt **0 errors, 0 warnings**.

#### Out of Scope (What We're NOT Doing)

- KHÔNG sửa `HarmBlockThreshold.BLOCK_NONE` của luồng `generateContent` (`novelcrafterStreamRunner.server.ts`) vì `generateContent` là bề mặt API khác và chấp nhận `BLOCK_NONE`.
- KHÔNG sửa bất kỳ file nào trong `.agents/**` (giữ `CRITIC_REQUIRED: no` và giữ nguyên kiểm tra `TC-G5` đối với `src/app/api/edit-image/route.ts:36`).
- KHÔNG thay đổi chữ ký public hay hành vi runtime của `useImageGenStudio()`, `useImageStudioActions()`, `studioHelpers`, hay các API route `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`.
- KHÔNG thêm UI mới, không đổi translation, không tạo migration CSDL.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Skill / Tài liệu đã đọc (`read_file` / MCP)                                                            | Phạm vi áp dụng                                               | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/rules/02-quality.md`                                                                          | Pre-Work Protocol, Test Failure Triage, Post-Change Checklist | Áp dụng đúng thứ tự skill bắt buộc (`vikini-debug`, `vikini-investigate`, `api-patterns`), dùng `;` trong PowerShell 5.1, chạy `npx prettier --check` trước `npm run verify`.                                                                                                                                                                |
| `.agents/rules/01-coding.md` (`:64-72,98-107`)                                                         | File size limits, co-located tests, 0 lint warnings           | Giữ mọi custom hook `<= 350L` (target `<= 300L`), mọi module `src/lib/` `<= 400L` (target `<= 300L`), thêm `studioNetworkHelpers.test.ts` cạnh `[NEW] studioNetworkHelpers.ts`, xử lý dứt điểm 13 `curly` warnings.                                                                                                                          |
| `.agents/skills/vikini-debug/SKILL.md` (`:62-93`)                                                      | Bug fixing & `/post-fix` protocol                             | Khóa root cause từng lỗi bằng `[SRC]` trước khi sửa; ghi bài học vào `docs/lessons-learned.md` (dưới `## Gemini API`, tổng 2 entry < 3 nên chưa promote rule) và cập nhật `docs/CHANGELOG.md`.                                                                                                                                               |
| `.agents/skills/vikini-investigate/SKILL.md` (`:78-110`)                                               | `/blast-radius` cho `src/lib/features/image-gen/`             | Truy vết caller tầng 1–3 của `interactionsPayloadBuilder.ts` và `studioHelpers.ts`; phát hiện `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts:31-40` mock trực tiếp `@/lib/features/image-gen/studioHelpers` nên phải giữ facade re-export và cho `studioActionExecution.ts` import qua facade để tránh gãy mock. |
| `.agents/skills/api-patterns/SKILL.md` (`:44-60`)                                                      | Chỉnh sửa API routes trong `src/app/api/**`                   | Giữ nguyên `AppError`, `errorFromAppError`, `success()`, `auth()`, rate limit và Zod validation trong `edit-image`, `edit-image-multi`, `generate-image`.                                                                                                                                                                                    |
| `gemini-api-dev` (`SKILL.md` plugin) + Gemini API Docs MCP (`safety-settings.md`, `safety-setting.ts`) | Gemini Interactions API `v1beta` contract                     | Xác nhận Gemini Developer API hỗ trợ đúng 4 giá trị `threshold`: `off`, `block_only_high`, `block_medium_and_above`, `block_low_and_above`; `block_none` chỉ dành cho Gemini Enterprise Agent Platform / Vertex.                                                                                                                             |

---

### 3. Assumptions & Cross-Task Dependencies

#### Verified Facts & Assumptions

1. **Interactions `safety_settings`**: `src/lib/features/image-gen/interactionsPayloadBuilder.ts:80-83` và `:160-165` gán cứng `threshold: "block_none"` cho cả nhánh `upscale` (`:168-189`) lẫn nhánh chuẩn (`:261-270`) `[SRC]`.
2. **Prettier config**: `.prettierrc:1-10` dùng `printWidth: 100`, `trailingComma: "es5"`, `semi: true`, `singleQuote: false`, `tabWidth: 2`, `endOfLine: "lf"` `[SRC]`. Mọi thiết kế chia tách và bố cục dòng 36 của `edit-image/route.ts` đã tính toán khớp chuẩn này.
3. **CI `TC-13` scanner**: `src/lib/config/theme-config.test.ts:437-460,547` quét mọi file khớp `/^use[A-Z].*\.(ts|tsx)$/` trong `src/app/` và bắt buộc `lines <= 350` `[SRC]`.
   - `src/app/features/image-gen/components/hooks/useImageGenStudio.ts` hiện dài **454 dòng** `[SRC]`.
   - `src/app/features/image-gen/components/hooks/useImageStudioActions.ts` hiện dài **419 dòng** `[SRC]`.
4. **CI `TC-G5` line anchor**: `.agents/agents/reviewer/mental-simulation.md:59` tham chiếu `src/app/api/edit-image/route.ts:36`, và `.agents/scripts/code-freeze-guard.test.ts:1888-1909` kiểm tra `fileLines[35]` phải chứa `"maxDuration"` `[SRC]`. Hiện tại `src/app/api/edit-image/route.ts:1-43` đặt `export const maxDuration = 300;` ở dòng **42** `[SRC]`.
5. **13 ESLint `curly` warnings**:
   - `src/app/api/edit-image-multi/route.ts:176-184` (2 warnings tại dòng 177, 184) `[SRC]`.
   - `src/app/api/generate-image/route.ts:192-200,231-232` (3 warnings tại dòng 193, 200, 232) `[SRC]`.
   - `src/app/features/image-gen/components/hooks/useImageStudioActions.ts:370-371` (1 warning tại dòng 371) `[SRC]`.
   - `src/lib/features/image-gen/studioHelpers.ts:229-230,286-287,292-293,344-345,368-369,378-379,432-433` (7 warnings) `[SRC]`.
6. **Blast-Radius Table (tầng 1–3)**:

| Caller                                  | `file:line`                                                                                 | Tầng | Cách tham chiếu                                              | Usage Pattern                                                                                                                      | Compatible?                                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nb3InteractionsService.server.ts`      | `src/lib/features/image-gen/nb3InteractionsService.server.ts:11-14,225-237,323-345,368-384` | 1    | `static import`                                              | Gọi `buildInteractionRequest(...)` và truyền nguyên payload tới `ai.interactions.create(...)`.                                     | `Yes` — `"off"` thuộc union `Threshold` của `@google/genai`.                                                                                               |
| `GeminiNativeImageProvider.ts`          | `src/lib/features/image-gen/providers/GeminiNativeImageProvider.ts:34-47`                   | 2    | `static import` (qua `runNb3ImageInteraction`)               | Gọi `runNb3ImageInteraction({ mode: "create", ... })`.                                                                             | `Yes` — không đọc `safety_settings`.                                                                                                                       |
| `POST /api/generate-image`              | `src/app/api/generate-image/route.ts:278-296`                                               | 3    | `static import` (qua `runNb3ImageInteraction`)               | Gọi `runNb3ImageInteraction` cho 5 studio modes; thêm `{}` tại `:192-200,231-232`.                                                 | `Yes` — sửa lỗi HTTP 400 + 3 `curly` warnings.                                                                                                             |
| `POST /api/edit-image`                  | `src/app/api/edit-image/route.ts:1-43`                                                      | 3    | `static import` (qua `runNb3ImageInteraction`)               | Tách `editImageOptionsSchema` lên trên `maxDuration` để `export const maxDuration = 300;` nằm đúng dòng 36.                        | `Yes` — sửa HTTP 400 + `TC-G5`.                                                                                                                            |
| `POST /api/edit-image-multi`            | `src/app/api/edit-image-multi/route.ts:19,176-184`                                          | 3    | `static import` (qua `runNb3ImageInteraction`)               | Thêm `{}` tại `:176-184`.                                                                                                          | `Yes` — sửa HTTP 400 + 2 `curly` warnings.                                                                                                                 |
| `studioHelpers.test.ts`                 | `src/lib/features/image-gen/studioHelpers.test.ts:1-719`                                    | 1    | `static import`                                              | Import tất cả 16 exports từ `./studioHelpers` và stub `globalThis.fetch`.                                                          | `Yes` — `studioHelpers.ts` re-export đầy đủ từ `./studioNetworkHelpers`.                                                                                   |
| `useImageStudioActions.test.ts`         | `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts:31-40`           | 1    | `mock` (`vi.mock("@/lib/features/image-gen/studioHelpers")`) | Mock `postGenerateImageRequest`, `requestImageVariation`, `uploadReferenceImages`, `readStoredApiKey` trên facade `studioHelpers`. | `Yes` — cả `studioActionExecution.ts` và `useStudioItemActions.ts` import qua `@/lib/features/image-gen/studioHelpers`, giữ nguyên 100% mock interception. |
| `nb3InteractionsService.server.test.ts` | `src/lib/features/image-gen/nb3InteractionsService.server.test.ts:76-104`                   | 1    | `static import`                                              | Chạy `runNb3ImageInteraction` với mock `GoogleGenAI`.                                                                              | `Yes` — không bị ảnh hưởng.                                                                                                                                |

#### Cross-Task Dependencies

- Không phụ thuộc migration CSDL, biến môi trường, hay gói npm mới.
- Trình tự bắt buộc trước khi chạy kiểm chứng: chạy `npx prettier --write` trên các file đã chạm, sau đó xác minh `npx prettier --check`, rồi chạy `npm run verify`.

---

### 4. Bảng Verified Versions

| Package / API                        | Phiên bản thực tế (2026)        | Nguồn xác minh                                                                                                                                                                                                | Ghi chú tương thích                                                                                                                                                |
| ------------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@google/genai`                      | `^3.8.0`                        | `package.json:40` `[SRC]`, [js-genai `safety-setting.ts`](https://github.com/googleapis/js-genai/blob/4013660c2f772027a3ef06f2143ea1bcb2af35e3/src/gaos/models/interactions/safety-setting.ts#L1-L63) `[URL]` | Type `Threshold` gồm `"block_low_and_above" \| "block_medium_and_above" \| "block_only_high" \| "block_none" \| "off"`; `"off"` hợp lệ cả compile-time và runtime. |
| Gemini Interactions API (`v1beta`)   | `POST /v1beta/interactions`     | [Gemini API Safety Settings Guide](https://ai.google.dev/gemini-api/docs/safety-settings) `[URL]` (Gemini API Docs MCP `gemini-api-guides/safety-settings.md`)                                                | Gemini Developer API chấp nhận đúng 4 ngưỡng: `off`, `block_only_high`, `block_medium_and_above`, `block_low_and_above`; `block_none` bị từ chối bằng HTTP 400.    |
| `next` / `react`                     | `^16.4.0` / `^19.2.3`           | `package.json:64,69` `[SRC]`                                                                                                                                                                                  | Tách custom hooks React 19 giữ nguyên stability của state setters và `useCallback`.                                                                                |
| `typescript` / `vitest` / `prettier` | `^5.9.3` / `^4.1.12` / `^3.7.4` | `package.json:111,115,117` `[SRC]`                                                                                                                                                                            | Prettier `printWidth: 100` (`.prettierrc:1-10`) quyết định số dòng cuối cùng khi commit.                                                                           |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Bug Fix — Gemini Interactions API `safety_settings`

- `[MODIFY]` `src/lib/features/image-gen/interactionsPayloadBuilder.ts` — Đổi `threshold: "block_none"` thành `threshold: "off"` tại `BuiltInteractionPayload["safety_settings"]` (`:80-83`) và `buildInteractionRequest()` (`:160-165`).
- `[MODIFY]` `src/lib/features/image-gen/interactionsPayloadBuilder.test.ts` — Thêm `TC-NB3-13` & `NP-SAFETY-01` kiểm tra `safety_settings` dùng `threshold: "off"` (không bao giờ `"block_none"`) trên cả nhánh chuẩn lẫn `upscale`.

#### CI Failure 1 (`TC-13` Hooks `<= 350L`) & Modular Split

- `[NEW]` `src/app/features/image-gen/components/hooks/useStudioSettings.ts` — Quản lý state tham số tạo ảnh (`mode`, `prompt`, `negativePrompt`, `model`, `aspectRatio`, `resolution`, `mimeType`, `background`, `thinkingLevel`, `searchTypes`, `layersPreset`, `targetLayerCount`, `perceptionType`, `style`, `isEnhancerOn`, `numberOfImages`, `maskActive`, `batchQuota`), trạng thái BYOK, Rank+BYOK coercion effects và handlers (`handleModelChange`, `handleBackgroundChange`, `handleToggleSearchType`) (~150L sau Prettier).
- `[NEW]` `src/app/features/image-gen/components/hooks/useStudioProjects.ts` — Quản lý bộ lọc `studioProjects`, state modal đổi tên (`showRenameModal`, `renameValue`) và project CRUD (`handleCreateProject`, `handleRename`, `confirmRename`, `handleDeleteProject`) (~95L sau Prettier).
- `[MODIFY]` `src/app/features/image-gen/components/hooks/useImageGenStudio.ts` — Hợp nhất `useStudioSettings` (tách `setBatchQuota` ra khỏi `publicSettings` trước khi spread) và `useStudioProjects`, giảm từ 454L xuống ~250L sau Prettier (`<= 300L`), giữ nguyên 100% đối tượng trả về cho `ImageGenStudio.tsx`.
- `[NEW]` `src/app/features/image-gen/components/hooks/studioActionExecution.ts` — Tách dispatcher duy nhất `executeStudioGeneration()` (gồm nhánh nội bộ `executeEditMaskAction` và `executeStandardGenerateAction`) khỏi `useImageStudioActions.ts` (~155L sau Prettier), import helper từ `@/lib/features/image-gen/studioHelpers` để giữ nguyên mock trong `useImageStudioActions.test.ts`.
- `[NEW]` `src/app/features/image-gen/components/hooks/useStudioItemActions.ts` — Tách `handleDeleteConfirm`, `handleVariation` (có đầy đủ `{}` thay dòng 370–371 cũ của `useImageStudioActions.ts` để xóa `curly` warning), và `handleToggleFavorite` (~110L sau Prettier, `<= 300L`), nhận `generatingRef` và `isUnmountedRef` từ `useImageStudioActions.ts` để bảo toàn tuyệt đối double-trigger lock và unmount guard, import `classifyStudioError`/`requestImageVariation` qua facade `@/lib/features/image-gen/studioHelpers`.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/useImageStudioActions.ts` — Gọi `executeStudioGeneration(...)` trong `handleGenerate` và ủy quyền item actions cho `useStudioItemActions(...)`, giảm từ 419L xuống ~256L sau Prettier (`<= 260L`, thấp hơn trần 350L gần 100 dòng) trong khi giữ nguyên 100% public API.

#### CI Failure 2 (`TC-G5` Line 36) & 13 ESLint `curly` Warnings + `studioHelpers.ts` Size Cap

- `[MODIFY]` `src/app/api/edit-image/route.ts` — Tách `editImageOptionsSchema` ở dòng 30–33 và đặt `export const maxDuration = 300;` ở **đúng dòng 36** (Prettier-stable theo `.prettierrc`).
- `[MODIFY]` `src/app/api/edit-image-multi/route.ts` — Thêm `{}` cho 2 lệnh `if` đa dòng tại `:176-184` (xóa 2 `curly` warnings).
- `[MODIFY]` `src/app/api/generate-image/route.ts` — Thêm `{}` cho 3 lệnh `if` đa dòng tại `:192-200,231-232` (xóa 3 `curly` warnings).
- `[NEW]` `src/lib/features/image-gen/studioNetworkHelpers.ts` — Tách các hàm I/O mạng & upload (`readStoredApiKey`, `buildVariationPrompt`, `ImageApiJsonPayload`, `parseImageApiResponse`, `postGenerateImageRequest`, `ReferenceImageUploadError`, `uploadReferenceImages`, `resolveBatchFailureReason`, `requestImageVariation`, `fetchStudioBatchQuota`) từ `studioHelpers.ts` (~265L sau Prettier) với đầy đủ `{}` trên mọi `if` đa dòng (xóa 6 `curly` warnings, đồ thị import 1 chiều không vòng lặp).
- `[NEW]` `src/lib/features/image-gen/studioNetworkHelpers.test.ts` — Unit test co-located bắt buộc cho `studioNetworkHelpers.ts` (happy path + error cases).
- `[MODIFY]` `src/lib/features/image-gen/studioHelpers.ts` — Giữ các pure builders/mappers (~245L sau Prettier, `<= 400L`), thêm `{}` tại `:229-230` (xóa warning `curly` thứ 7), và re-export đầy đủ từ `./studioNetworkHelpers`.

#### Living Docs (`/post-fix`)

- `[MODIFY]` `docs/lessons-learned.md` — Thêm entry `/post-fix` dưới `## Gemini API` (`docs/lessons-learned.md:482-490`) ghi nhận `threshold: "off"` vs `"block_none"` trên Interactions API và kỷ luật chạy `npx prettier --check` trước `npm run verify`.
- `[MODIFY]` `docs/CHANGELOG.md` — Thêm mục sửa lỗi ngắn gọn ở đầu file (`docs/CHANGELOG.md:11`).

---

### 6. Caller-First Design Sketch

#### 6.1 `interactionsPayloadBuilder.ts` (Contract trả về)

```ts
// BuiltInteractionPayload["safety_settings"]:
safety_settings: Array<{
  type: "hate_speech" | "dangerous_content" | "harassment" | "sexually_explicit";
  threshold: "off";
}>;
```

#### 6.2 `src/app/api/edit-image/route.ts` (Bố cục Prettier-stable đúng dòng 36)

```ts
// Dòng 1–26: giữ nguyên khối imports đã chuẩn Prettier
// Dòng 27: (trống)
// Dòng 28: const routeLogger = logger.withContext("edit-image");
// Dòng 29: (trống)
// Dòng 30: const editImageOptionsSchema = z.object({
// Dòng 31:   model: z.enum(ALLOWED_EDIT_IMAGE_MODELS).optional(),
// Dòng 32:   aspectRatio: z.enum(["auto", ...ALL_ASPECT_RATIOS]).optional(),
// Dòng 33: });
// Dòng 34: (trống)
// Dòng 35: // 300s matches DEFAULT_INTERACTIONS_TIMEOUT_MS for Nano Banana Interactions API.
// Dòng 36: export const maxDuration = 300;
// Dòng 37: (trống)
// Dòng 38–43: const editImageRequestSchema = z.object({ ... options: editImageOptionsSchema.optional() });
```

#### 6.3 `useImageGenStudio.ts` & `useImageStudioActions.ts` (Composition)

```ts
// useImageGenStudio.ts (~250L sau Prettier):
const settings = useStudioSettings();
const { setBatchQuota, ...publicSettings } = settings;
const projects = useStudioProjects({
  conversations,
  createConversation,
  renameConversation,
  deleteConversation,
  setSelectedConversationId,
  t,
});
// Return dùng spread `...publicSettings, ...projects` (không lộ `setBatchQuota`),
// giữ nguyên 100% keys đang được `src/app/features/image-gen/components/ImageGenStudio.tsx:32-36` sử dụng.

// useImageStudioActions.ts (~256L sau Prettier):
const itemActions = useStudioItemActions({
  generating,
  showDeleteConfirm,
  selectedConversationId,
  model,
  aspectRatio,
  generatingRef,
  isUnmountedRef,
  loadConversation,
  refreshConversations,
  setGenerating,
  setGeneratingLabel,
  setMobileTab,
  setShowError,
  setShowDeleteConfirm,
  t,
});

// Trong handleGenerate(): gọi 1 dispatcher duy nhất thay vì bung 2 nhánh dài
successCount += await executeStudioGeneration({
  mode,
  conversationId: resolvedTargetId,
  finalPrompt,
  apiKey: key,
  effectiveBatch,
  activeSourcePath,
  referenceImages,
  sourceImage,
  hasMaskStroke,
  exportMaskFile,
  onEditMaskSuccess,
  options: {
    model,
    aspectRatio,
    resolution,
    mimeType,
    background,
    thinkingLevel,
    searchTypes,
    layersPreset,
    targetLayerCount,
    perceptionType,
    style,
    isEnhancerOn,
  },
  isUnmounted: () => isUnmountedRef.current,
  onProgress: (current, total) =>
    setGeneratingLabel(
      t("studioGeneratingProgress")
        .replace("{current}", String(current))
        .replace("{total}", String(total))
    ),
  t,
});

return { fetchBatchQuota, handleGenerate, ...itemActions };
```

#### 6.4 `studioHelpers.ts` → `studioNetworkHelpers.ts` (1-way Facade DAG)

```ts
// src/lib/features/image-gen/studioHelpers.ts (~245L):
export {
  ReferenceImageUploadError,
  buildVariationPrompt,
  fetchStudioBatchQuota,
  parseImageApiResponse,
  postGenerateImageRequest,
  readStoredApiKey,
  requestImageVariation,
  resolveBatchFailureReason,
  uploadReferenceImages,
  type ImageApiJsonPayload,
} from "./studioNetworkHelpers";
```

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Fix Interactions API `safety_settings`**:
  - Sửa `src/lib/features/image-gen/interactionsPayloadBuilder.ts` (`:80-83`, `:160-165`): đổi `"block_none"` → `"off"`.
  - Bổ sung `TC-NB3-13` và `NP-SAFETY-01` vào `src/lib/features/image-gen/interactionsPayloadBuilder.test.ts`.
- [ ] **Bước 2 — Tách `studioNetworkHelpers.ts` & xóa 7 `curly` warnings trong `studioHelpers.ts`**:
  - Tạo `src/lib/features/image-gen/studioNetworkHelpers.ts` (chứa các hàm I/O mạng/upload/variation/quota với `{}` trên mọi `if` đa dòng).
  - Cập nhật `src/lib/features/image-gen/studioHelpers.ts` (thêm `{}` tại `:229-230` và re-export từ `./studioNetworkHelpers`).
  - Tạo co-located test `src/lib/features/image-gen/studioNetworkHelpers.test.ts`.
- [ ] **Bước 3 — Tách hooks Image Studio vượt chuẩn `TC-13` (`<= 350L`) & xóa `curly` warning**:
  - Tạo `src/app/features/image-gen/components/hooks/useStudioSettings.ts` và `src/app/features/image-gen/components/hooks/useStudioProjects.ts`.
  - Cập nhật `src/app/features/image-gen/components/hooks/useImageGenStudio.ts` dùng 2 sub-hooks trên (destructure tách `setBatchQuota` trước khi spread `...publicSettings, ...projects`).
  - Tạo `src/app/features/image-gen/components/hooks/studioActionExecution.ts` (`executeStudioGeneration`, import từ `@/lib/features/image-gen/studioHelpers`).
  - Tạo `src/app/features/image-gen/components/hooks/useStudioItemActions.ts` (`handleDeleteConfirm`, `handleVariation` có `{}` xóa `curly` warning, `handleToggleFavorite`, nhận `generatingRef` & `isUnmountedRef` và import qua `@/lib/features/image-gen/studioHelpers`).
  - Cập nhật `src/app/features/image-gen/components/hooks/useImageStudioActions.ts` ủy quyền cho `executeStudioGeneration` và `useStudioItemActions` (~256L sau Prettier).
- [ ] **Bước 4 — Sửa `TC-G5` (`src/app/api/edit-image/route.ts:36`) & 5 `curly` warnings ở API routes**:
  - Cập nhật `src/app/api/edit-image/route.ts` để `export const maxDuration = 300;` nằm tại đúng dòng 36 (Prettier-stable).
  - Thêm `{}` vào `src/app/api/edit-image-multi/route.ts` (`:176-184`) và `src/app/api/generate-image/route.ts` (`:192-200,231-232`).
- [ ] **Bước 5 — Cập nhật Living Docs (`/post-fix`)**:
  - Thêm bài học vào `docs/lessons-learned.md` dưới `## Gemini API`.
  - Thêm bản ghi sửa lỗi vào `docs/CHANGELOG.md`.
- [ ] **Bước 6 — Prettier Gate & Full Verification**:
  - Chạy `npx prettier --write` trên toàn bộ file đã tạo/sửa, sau đó xác minh `npx prettier --check`.
  - Chạy bộ test mục tiêu (`interactionsPayloadBuilder`, `nb3InteractionsService`, `studioHelpers`, `studioNetworkHelpers`, `useImageStudioActions`, `theme-config`, `code-freeze-guard`).
  - Chạy `npm run type-check; npm run lint; npm run test:run` (bắt buộc 0 errors, 0 warnings).

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID             | Hành vi / Điều kiện                                                                                       | Input                                                                                                    | Expected Output / Assertion                                                                                                                                                                                               | Failure Mode bị chặn                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `TC-NB3-13a`   | Normal path (`create`, `edit_mask`, `svg_layering`, `layers`, `perception`) phát `safety_settings` hợp lệ | Gọi `buildInteractionRequest(...)` cho từng mode (cả `gemini-nano-banana-3` và `gemini-3.1-flash-image`) | `built.safety_settings` bằng đúng 4 mục (`hate_speech`, `sexually_explicit`, `dangerous_content`, `harassment`) với `threshold: "off"`.                                                                                   | Chặn HTTP 400 `'block_none' is not supported for 'safety_settings[0..3].threshold'`. |
| `TC-NB3-13b`   | Nhánh `upscale` phát cùng `safety_settings` hợp lệ                                                        | Gọi `buildInteractionRequest({ mode: "upscale", inputImages: [...] })`                                   | `built.safety_settings` khớp chính xác 4 mục với `threshold: "off"`.                                                                                                                                                      | Chặn lệch contract ở nhánh early-return `upscale`.                                   |
| `NP-SAFETY-01` | Negative Probe: Cấm `"block_none"` trên mọi payload                                                       | Kiểm tra `built.safety_settings.map((s) => s.threshold)` cho normal và `upscale`                         | `not.toContain("block_none")` và mọi phần tử thuộc `["off", "block_only_high", "block_medium_and_above", "block_low_and_above"]`.                                                                                         | Chặn regression do SDK type `Threshold` vẫn chứa `"block_none"`.                     |
| `TC-CI-13`     | `theme-config.test.ts` `TC-13` sau Prettier                                                               | Đọc toàn bộ `use[A-Z]*.ts(x)` trong `src/app/` sau khi chạy `npx prettier --check`                       | `oversizedHooks` là `[]`; `useImageGenStudio.ts` (~250L), `useImageStudioActions.ts` (~256L), `useStudioSettings.ts` (~150L), `useStudioProjects.ts` (~95L), `useStudioItemActions.ts` (~110L) đều `<= 300L` (`<= 350L`). | Chặn CI fail `TC-13` khi `lint-staged` chạy Prettier.                                |
| `TC-CI-G5`     | `code-freeze-guard.test.ts` `TC-G5` sau Prettier                                                          | Đọc `src/app/api/edit-image/route.ts` dòng 36 (`lines[35]`) sau `npx prettier --check`                   | `lines[35]` chứa `"export const maxDuration = 300;"` và `TC-G5` pass.                                                                                                                                                     | Chặn CI fail `TC-G5` do Prettier đẩy lệch số dòng.                                   |
| `TC-NET-01`    | Co-located unit tests cho `studioNetworkHelpers.ts`                                                       | Chạy `studioNetworkHelpers.test.ts` (happy path + HTTP 400/413/504/malformed JSON/oversized >40MB)       | Tất cả test pass; `studioHelpers.test.ts` và `useImageStudioActions.test.ts` giữ nguyên 100% assertion và pass.                                                                                                           | Chặn vỡ facade re-export hoặc vỡ mock trong `useImageStudioActions.test.ts`.         |
| `TC-LINT-00`   | Zero ESLint errors & warnings + `studioHelpers.ts` `<= 400L`                                              | Chạy `npm run lint` và đếm dòng `studioHelpers.ts` + `studioNetworkHelpers.ts` sau Prettier              | `0 errors, 0 warnings`; cả 2 file `<= 300L` (`<= 400L`).                                                                                                                                                                  | Chặn 13 `curly` warnings và file vượt chuẩn `01-coding.md`.                          |

**Tiêu chí Pass/Fail**:

- **PASS**: `npx prettier --check` exit `0`, `npm run type-check` exit `0`, `npm run lint` ra **0 errors và 0 warnings**, toàn bộ `npm run test:run` (bao gồm `TC-NB3-13a/b`, `NP-SAFETY-01`, `TC-13`, `TC-G5`, `TC-NET-01`, `useImageStudioActions.test.ts`) pass 100%.
- **FAIL**: Bất kỳ file nào trượt `prettier --check`, còn warning `curly`, còn `"block_none"` trong `interactionsPayloadBuilder.ts`, bất kỳ hook nào > 350L, hoặc `src/app/api/edit-image/route.ts:36` không chứa `maxDuration`.

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### File Test Co-Located

- `src/lib/features/image-gen/interactionsPayloadBuilder.test.ts` (cập nhật regression `safety_settings`).
- `src/lib/features/image-gen/studioNetworkHelpers.test.ts` (tạo mới cạnh `studioNetworkHelpers.ts`).
- Giữ nguyên và chạy lại: `src/lib/features/image-gen/studioHelpers.test.ts`, `src/lib/features/image-gen/nb3InteractionsService.server.test.ts`, `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts`, `src/lib/config/theme-config.test.ts`, `.agents/scripts/code-freeze-guard.test.ts`.

#### Lệnh Kiểm Chứng (Windows PowerShell 5.1 — bắt buộc dùng `;`, cấm `&&`)

1. **Prettier Format & Idempotency Gate (chạy TRƯỚC toàn bộ test)**:
   ```powershell
   npx prettier --write src/lib/features/image-gen/interactionsPayloadBuilder.ts src/lib/features/image-gen/interactionsPayloadBuilder.test.ts src/lib/features/image-gen/studioHelpers.ts src/lib/features/image-gen/studioNetworkHelpers.ts src/lib/features/image-gen/studioNetworkHelpers.test.ts src/app/features/image-gen/components/hooks/useImageGenStudio.ts src/app/features/image-gen/components/hooks/useStudioSettings.ts src/app/features/image-gen/components/hooks/useStudioProjects.ts src/app/features/image-gen/components/hooks/useImageStudioActions.ts src/app/features/image-gen/components/hooks/useStudioItemActions.ts src/app/features/image-gen/components/hooks/studioActionExecution.ts src/app/api/edit-image/route.ts src/app/api/edit-image-multi/route.ts src/app/api/generate-image/route.ts; npx prettier --check src/lib/features/image-gen/interactionsPayloadBuilder.ts src/lib/features/image-gen/interactionsPayloadBuilder.test.ts src/lib/features/image-gen/studioHelpers.ts src/lib/features/image-gen/studioNetworkHelpers.ts src/lib/features/image-gen/studioNetworkHelpers.test.ts src/app/features/image-gen/components/hooks/useImageGenStudio.ts src/app/features/image-gen/components/hooks/useStudioSettings.ts src/app/features/image-gen/components/hooks/useStudioProjects.ts src/app/features/image-gen/components/hooks/useImageStudioActions.ts src/app/features/image-gen/components/hooks/useStudioItemActions.ts src/app/features/image-gen/components/hooks/studioActionExecution.ts src/app/api/edit-image/route.ts src/app/api/edit-image-multi/route.ts src/app/api/generate-image/route.ts
   ```
2. **Wiring Probes**:
   - Không còn `"block_none"` trong mã production `src/lib/features/image-gen/*.ts`:
     ```powershell
     Select-String -Path src/lib/features/image-gen/*.ts -Pattern "block_none"
     ```
     (Kỳ vọng: chỉ xuất hiện trong assertion phủ định của `interactionsPayloadBuilder.test.ts`, 0 dòng trong file production.)
   - Xác minh dòng 36 của `src/app/api/edit-image/route.ts` và số dòng các hooks/helpers sau Prettier:
     ```powershell
     (Get-Content src/app/api/edit-image/route.ts)[35]; Get-ChildItem src/app/features/image-gen/components/hooks/*.ts, src/lib/features/image-gen/studio*Helpers.ts | ForEach-Object { "$($_.Name): $((Get-Content $_).Count)L" }
     ```
3. **Negative Probes**:
   - `NP-SAFETY-01`: `interactionsPayloadBuilder.test.ts` khẳng định `threshold` không chứa `"block_none"` trên cả normal và `upscale`, cộng với literal type `threshold: "off"` ép `tsc --noEmit` chặn `"block_none"` lúc biên dịch.
   - `TC-13` & `TC-G5`: Chạy trực tiếp 2 suite từng fail trên CI sau khi Prettier đã format xong:
     ```powershell
     npx vitest run src/lib/features/image-gen/interactionsPayloadBuilder.test.ts src/lib/features/image-gen/nb3InteractionsService.server.test.ts src/lib/features/image-gen/studioHelpers.test.ts src/lib/features/image-gen/studioNetworkHelpers.test.ts src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts src/lib/config/theme-config.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot
     ```
4. **Full Verification Gate**:
   ```powershell
   npm run type-check; npm run lint; npm run test:run
   ```

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro                                                                                                                                                                                                                                                 | Mức độ     | Technical Control / Negative Probe                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tái phát `"block_none"` do type `Threshold` của `@google/genai` vẫn chấp nhận `"block_none"`                                                                                                                                                           | Trung bình | Khóa literal type `threshold: "off"` trên `BuiltInteractionPayload["safety_settings"]` (`src/lib/features/image-gen/interactionsPayloadBuilder.ts:80-83`), thêm Negative Probe `NP-SAFETY-01`, và ghi `Prevention Rule` trong `docs/lessons-learned.md`.                                                                                                                  |
| `vi.mock("@/lib/features/image-gen/studioHelpers")` trong `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts:31-40` bị bypass sau khi tách `studioNetworkHelpers.ts`, `studioActionExecution.ts`, và `useStudioItemActions.ts` | Cao        | Giữ `studioHelpers.ts` làm facade re-export 1 chiều từ `./studioNetworkHelpers`, và cho cả `studioActionExecution.ts` lẫn `useStudioItemActions.ts` import các hàm upload/fetch/variation qua `@/lib/features/image-gen/studioHelpers` thay vì import trực tiếp `./studioNetworkHelpers`; kiểm chứng bằng chạy nguyên bản `useImageStudioActions.test.ts` không sửa mock. |
| Prettier (`lint-staged`) khi commit lại làm tăng số dòng hooks vượt 350L hoặc đẩy lệch `maxDuration` khỏi dòng 36                                                                                                                                      | Trung bình | Chạy `npx prettier --write` + `npx prettier --check` BẮT BUỘC trước khi chạy `TC-13` và `TC-G5`; giữ đệm >= 50 dòng dưới trần (`<= 300L` cho hooks, `<= 300L` cho `studioHelpers`/`studioNetworkHelpers`).                                                                                                                                                                |
| Tách `executeStandardGenerateAction` làm lệch hành vi unmount-safety hoặc partial batch success (`TC-REF-11`)                                                                                                                                          | Trung bình | Truyền callback `isUnmounted: () => isUnmountedRef.current` và giữ nguyên logic `resolveBatchFailureReason(results, successCount, ...)` trong `studioActionExecution.ts`; kiểm chứng bằng toàn bộ `src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts:231-269,333-397`.                                                                            |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Chạy `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-nb3-safety-settings-threshold.md` ➔ exit `0`:
  - `[PASS] SECTIONS 7/7`
  - Tất cả 38 `LINE_REF` đều `[PASS]`
  - `[INFO] CRITIC_REQUIRED no`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`
- Revision 1: chưa có lỗi lượt trước để kiểm lại.

#### Critic Findings

| #   | Loại           | Mức       | `file:line`                                                                   | Bằng chứng                                                                                                                                                                                                                                                                     | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --- | -------------- | --------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | DEFECT         | `[MAJOR]` | `src/app/features/image-gen/components/hooks/useImageStudioActions.ts:28-419` | `[SRC]` (`useImageStudioActions.ts:1-419`, `.prettierrc:1-10`, `src/lib/config/theme-config.test.ts:453-460,547`), `[CMD]` (`npx vitest run src/lib/config/theme-config.test.ts` báo `useImageStudioActions.ts: 419L > 350L`)                                                  | Kế hoạch (§5 `:108-109`, §6.3 `:170-204`) ước tính `useImageStudioActions.ts` giảm từ 419L xuống `~265L` sau khi tách `executeEditMaskAction`/`executeStandardGenerateAction`, nhưng đếm chính xác từng khối trên mã nguồn thật sau Prettier (`printWidth: 100`) cho ra **~353–357 dòng (> 350L trần `TC-13`)**: imports ~23L (`:1-27`) + destructuring `params` 43L (`:28-70`) + refs/effect/`fetchBatchQuota` 23L (`:71-93`) + phần đầu `handleGenerate` 57L (`:94-150`) + khối gọi §6.3 bung dòng theo Prettier ~55L (2 object `options` > 100 ký tự bung 9L + 14L, `onProgress` bung 7L) + phần sau `handleGenerate` & 37L dependency array 65L (`:266-330`) + `handleDeleteConfirm`/`handleVariation` (+2L `{}` tại `:370-371`)/`handleToggleFavorite`/`return` 91L (`:331-419`) = **357L**. Nếu thực thi đúng §5/§6.3, `TC-13` sẽ vẫn fail và Code Freeze Plan Scope Guard sẽ chặn nếu tạo thêm file chưa khai báo. Cần khai báo tách thêm `[NEW]` `useStudioItemActions.ts` (chứa `handleDeleteConfirm`, `handleVariation`, `handleToggleFavorite`, nhận `generatingRef` & `isUnmountedRef` để giữ nguyên lock/unmount guard và public API) và/hoặc gom lời gọi trong `handleGenerate` qua 1 dispatcher `executeStudioGeneration(...)` trong `studioActionExecution.ts` để `useImageStudioActions.ts` thực sự đạt `<= 260L` sau Prettier. |
| 2   | DEFECT         | `[MINOR]` | `src/app/features/image-gen/components/ImageGenStudio.tsx:32-36`              | `[SRC]` (`src/app/images/page.tsx:4`, `src/app/features/image-gen/components/ImageGenStudio.tsx:32-36`, `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:81,363-453`)                                                                                         | (a) Bình luận ở §6.3 ghi `ImageStudioApp.tsx`, trong khi component thật là `ImageGenStudio.tsx`. (b) Trong `useImageGenStudio.ts`, nên ghi rõ `const { setBatchQuota, ...publicSettings } = settings;` và spread `...publicSettings, ...projects` trong `return` để vừa cắt khối return 91L xuống ~43L (đưa `useImageGenStudio.ts` về ~250L `<= 300L` sau Prettier) vừa tránh lộ `setBatchQuota` ra public return object.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 3   | RISK_DISMISSED | `[MINOR]` | `src/app/api/edit-image/route.ts:1-43`                                        | `[SRC]` (`src/app/api/edit-image/route.ts:1-43`, `.prettierrc:1-10`, `.agents/agents/reviewer/mental-simulation.md:59`, `.agents/scripts/code-freeze-guard.test.ts:1888-1909`), `[CMD]` (`npx vitest run .agents/scripts/code-freeze-guard.test.ts` tái hiện fail tại dòng 36) | Rủi ro Prettier đẩy lệch lại `maxDuration` khỏi dòng 36 được bác bỏ: dòng 1–28 đã theo chuẩn Prettier; `editImageOptionsSchema` ở dòng 30–33 có tổng chiều dài 1 dòng là 161 ký tự (`> 100`) và từng thuộc tính `<= 65` ký tự nên Prettier giữ nguyên 4 dòng; dòng 34 trống; dòng 35 comment dài 81 ký tự; dòng 36 là `export const maxDuration = 300;` (31 ký tự). Khai báo `editImageRequestSchema` sau `maxDuration` không gây TDZ vì chỉ dùng bên trong `POST` (`:64`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 4   | RISK_DISMISSED | `[MINOR]` | `src/lib/features/image-gen/studioHelpers.ts:234-484`                         | `[SRC]` (`studioHelpers.ts:234-484`, `studioHelpers.test.ts:1-20`, `useImageStudioActions.test.ts:31-40,303,334`), `[CMD]` (`npm run lint` xác nhận đúng 13 cảnh báo `curly`, `npx vitest run` 25/25 pass)                                                                     | Rủi ro vòng lặp import hoặc bypass mock `vi.mock("@/lib/features/image-gen/studioHelpers")` được bác bỏ: `studioNetworkHelpers.ts` chỉ import `./core/types`, `./modelCapabilities`, `@/lib/features/files/uploadPresentation` (DAG 1 chiều); `studioHelpers.ts` re-export đầy đủ từ `./studioNetworkHelpers` (giữ nguyên tham chiếu lớp `ReferenceImageUploadError` cho `instanceof`); các file ở `hooks/` import qua facade `@/lib/features/image-gen/studioHelpers`; độ dài sau Prettier dự kiến ~233L (`studioHelpers.ts`) và ~274L (`studioNetworkHelpers.ts`), đều `<= 300L` (`< 400L`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                     | Kết quả          | Bằng chứng                                                                                                                                                                                                                                        | Chi tiết                                                                                                                                                                                                                                       |
| ------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục + Skills + Risk Controls) | PASS             | `[CMD]` (`verify-plan.mjs` 7/7 sections, 38/38 `LINE_REF`), `[SRC]` (`.agents/rules/02-quality.md`)                                                                                                                                               | Đủ 7 mục cấu trúc, ánh xạ đúng `vikini-debug`, `vikini-investigate`, `api-patterns`, `gemini-api-dev`, có Negative Probes (`NP-SAFETY-01`, `TC-13`, `TC-G5`) và Risk Table gắn `file:line`.                                                    |
| S1: Cold-start & Build                                  | PASS             | `[CMD]` (`npm run type-check` exit 0; `npm run lint` 0 errors, 13 `curly` warnings), `[SRC]` (`package.json:40,64,69,111,115,117`, `.prettierrc:1-10`, `eslint.config.mjs:91`)                                                                    | Không thêm dependency, không thêm biến môi trường mới; 13 cảnh báo `curly` khớp từng dòng với kế hoạch.                                                                                                                                        |
| S2: Runner Lifecycle & Teardown                         | PASS             | `[SRC]` (`useImageStudioActions.ts:76-85,281-292`, `useImageStudioActions.test.ts:82-95,231-269`, `nb3InteractionsService.server.ts:392-400`), `[CMD]` (`npx vitest run` 25/25 pass)                                                              | `clearInterval`, `isUnmountedRef`, `generatingRef` trong `finally`, và dọn Gemini Files trong `finally` đều được bảo toàn.                                                                                                                     |
| S3: Database & Temporal Logic                           | N/A              | N/A                                                                                                                                                                                                                                               | Kế hoạch không thay đổi bảng, cột, SQL migration, RLS policy hay xử lý múi giờ trong Supabase.                                                                                                                                                 |
| S4: Cross-Task State Flow                               | FAIL (`[MAJOR]`) | `[SRC]` (`useImageStudioActions.ts:1-419`, `useImageGenStudio.ts:41-454`, `src/lib/config/theme-config.test.ts:453-460,547`)                                                                                                                      | Tách `useStudioSettings` và `useStudioProjects` không gây xung đột state/URL query; tuy nhiên thiết kế tách `useImageStudioActions.ts` ở §6.3 vẫn để lại ~357L sau Prettier, vượt trần `MAX_HOOK_LINES = 350` của `TC-13` (Critic Finding #1). |
| S5: Security Boundary & 3-Tier Auth                     | PASS             | `[SRC]` (`edit-image/route.ts:46-125`, `edit-image-multi/route.ts:160-209`, `generate-image/route.ts:186-250`)                                                                                                                                    | Giữ nguyên `auth()`, `consumeRateLimit`, `assertConversationOwner`, `validateAndAuthorizeUserImagePath`, `fetchSafeImage` (SSRF guard), `evaluateImageStudioAccess`, `tryClaimBatchGenSlot`; không chạm `*.server.ts` hay lộ `service_role`.   |
| S6: External Resilience & Serverless Cap                | PASS             | `[SRC]` (`genaiClient.ts:22,50-63`, `nb3InteractionsService.server.ts:225-237`, `edit-image/route.ts:42`), `[URL]` (Gemini API Docs MCP `gemini-api-guides/safety-settings.md` & `javascript-sdk/src/gaos/models/interactions/safety-setting.ts`) | Xác nhận Gemini Developer API (`POST /v1beta/interactions`) chấp nhận `threshold: "off"` (và từ chối `"block_none"` bằng HTTP 400); `maxDuration = 300` khớp `DEFAULT_INTERACTIONS_TIMEOUT_MS`.                                                |
| Domain: Open Inquiry                                    | PASS             | `[SRC]` (`interactionsPayloadBuilder.ts:80-83,160-165`, `node_modules/@google/genai/package.json:3`), `[URL]` (`safety-settings.md`)                                                                                                              | Cả 4 loại harm (`hate_speech`, `sexually_explicit`, `dangerous_content`, `harassment`) hợp lệ với `threshold: "off"` trên `@google/genai@3.8.0`; không đụng UI text/song ngữ, không đụng `modelRegistry.ts` hay `.agents/**`.                  |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines**:
  1. **Đồng thời (Double-trigger & Batch `Promise.allSettled`)**:
     - Cơ chế: `generatingRef` + `Promise.allSettled` trong `useImageStudioActions.ts` / `studioActionExecution.ts`.
     - `T1`: Người dùng bấm Generate 2 lần cùng tick hoặc chạy batch `effectiveBatch = 3` (1 nhánh thành công, 2 nhánh lỗi upload) | `T2`: Nhánh thứ 2 bị `generatingRef.current` chặn tức thì; trong batch, `localSuccessCount` tăng lên `1` | `T3`: `resolveBatchFailureReason(results, localSuccessCount, ...)` trả `null` khi `localSuccessCount > 0`, hoặc ném 1 lỗi duy nhất khi `localSuccessCount === 0`; `finally` mở khóa `generatingRef.current = false`.
     - Kết cục: Không deadlock, không spam nhiều toast -> An toàn (`[ADV]`, cần giữ nguyên truyền `generatingRef` khi tách `useStudioItemActions.ts`).
  2. **Khoảng trống check→use (TOCTOU)**: `N/A` — Không thay đổi kiểm tra quyền/SSRF/quota check-then-act ở API routes (`edit-image`, `edit-image-multi`, `generate-image` chỉ sắp xếp lại `editImageOptionsSchema` và thêm `{}`).
  3. **Thất bại giữa chừng & dọn dẹp**:
     - Cơ chế: Unmount giữa lúc đang upload reference image hoặc gọi `/api/generate-image`.
     - `T1`: Component unmount giữa `await uploadReferenceImages(...)` | `T2`: `useEffect` cleanup đặt `isUnmountedRef.current = true` và `clearInterval(genTimerRef.current)` | `T3`: `executeStandardGenerateAction` kiểm tra `isUnmounted()` trả `{ success: false }`, nhánh `finally` trong `useImageStudioActions` không gọi `setGenerating`/`setGeneratingLabel` sau unmount.
     - Kết cục: Không leak timer, không gọi `setState` sau unmount -> An toàn (`[ADV]`).
  4. **Môi trường serverless**:
     - Cơ chế: `export const maxDuration = 300;` trong `src/app/api/edit-image/route.ts` và `DEFAULT_INTERACTIONS_TIMEOUT_MS = 300_000`.
     - `T1`: Request gọi Interactions API kéo dài sát 300s trên Vercel serverless | `T2`: `editImageOptionsSchema` chuyển lên trên `maxDuration` tại dòng 30–33 | `T3`: Next.js đọc đúng segment config `maxDuration = 300` (tại dòng 36) khớp timeout client.
     - Kết cục: Segment config và timeout đồng bộ, không phụ thuộc state in-memory -> An toàn (`[ADV]`).
- **Commands Executed**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-nb3-safety-settings-threshold.md` (exit `0` — `PASS`, `CRITIC_REQUIRED no`)
  - `npm run type-check; npm run lint` (exit `0` — `tsc --noEmit` sạch; `eslint .` báo `0 errors, 13 warnings` đúng 13 vị trí `curly`)
  - `npx vitest run src/lib/config/theme-config.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot` (exit `1` — tái hiện đúng 2 lỗi CI: `TC-G5` và `TC-13`)
  - `npx vitest run src/lib/features/image-gen/interactionsPayloadBuilder.test.ts src/lib/features/image-gen/studioHelpers.test.ts src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts --reporter=dot` (exit `0` — `25 passed`)
  - `git status; git log -n 3 --oneline` (exit `0`)

#### 4. Kết Luận

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: gemini-4-argon]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- Chạy `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-nb3-safety-settings-threshold.md` ➔ exit `0`:
  - `[PASS] SECTIONS 7/7`
  - Tất cả 39 `LINE_REF` đều `[PASS]` (bao gồm `src/app/features/image-gen/components/ImageGenStudio.tsx:32-36`)
  - `[INFO] CRITIC_REQUIRED no`
  - `[PASS] CRITIC_FLOOR 4 findings with valid file:line`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`
- Bảng kiểm chứng lỗi cũ từ Audit Run 1:

| #   | Lỗi Audit Run 1                                                                                            | Mức       | Trạng thái | Bằng chứng đối chiếu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------- | --------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `useImageStudioActions.ts` vẫn còn ~357L (> 350L `TC-13`) theo thiết kế tách Revision 1                    | `[MAJOR]` | `ĐÃ SỬA`   | `[SRC]` (`useImageStudioActions.ts:1-419`, `.prettierrc:1-10`, `src/lib/config/theme-config.test.ts:453-460,547`) — Revision 2 khai báo thêm `[NEW] useStudioItemActions.ts` (~110L) và gom nhánh `handleGenerate` qua 1 dispatcher `executeStudioGeneration(...)` trong `studioActionExecution.ts`, giảm tổng dòng sau Prettier của `useImageStudioActions.ts` xuống ~261L (20L imports + 43L destructuring + 23L refs/quota + 17L `useStudioItemActions` + 57L đầu `handleGenerate` + 35L dispatcher + 65L đuôi/deps + 1L return), thấp hơn trần 350L gần 90 dòng; đồng thời cập nhật lệnh `prettier --write`/`--check`, `TC-CI-13` và Risk Table §10. |
| 2   | Tên component `ImageStudioApp.tsx` sai & cần tách `setBatchQuota` khỏi spread trong `useImageGenStudio.ts` | `[MINOR]` | `ĐÃ SỬA`   | `[SRC]` (`src/app/images/page.tsx:4`, `src/app/features/image-gen/components/ImageGenStudio.tsx:32-36`, `useImageGenStudio.ts:81,363-453`) — Đã đổi sang `ImageGenStudio.tsx:32-36` và ghi rõ `const { setBatchQuota, ...publicSettings } = settings;` trước khi spread `...publicSettings, ...projects`.                                                                                                                                                                                                                                                                                                                                                |

#### Critic Findings

| #   | Loại           | Mức       | `file:line`                                                                          | Bằng chứng                                                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | -------------- | --------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | RISK_DISMISSED | `[MINOR]` | `src/app/features/image-gen/components/hooks/useImageStudioActions.ts:28-419`        | `[SRC]` (`useImageStudioActions.ts:1-419`, `useImageStudioActions.test.ts:31-40`, `.prettierrc:1-10`)                                                                                  | Rủi ro `useImageStudioActions.ts` vượt 350L sau Prettier hoặc gãy `vi.mock("@/lib/features/image-gen/studioHelpers")` được bác bỏ: tổng độ dài sau Prettier đạt ~261L (`<= 300L`, đệm ~89L dưới trần 350L), `useStudioItemActions.ts` ~110L, cả `studioActionExecution.ts` và `useStudioItemActions.ts` đều import qua facade `@/lib/features/image-gen/studioHelpers`.                                                                                                                                                                                 |
| 2   | RISK_DISMISSED | `[MINOR]` | `src/app/features/image-gen/components/hooks/useImageStudioActions.ts:71-85,348-379` | `[SRC]` (`useImageStudioActions.ts:71-85,332-410`, `useImageStudioActions.test.ts:176-269`, `package.json:69`, `eslint.config.mjs:33`)                                                 | Rủi ro lệch hành vi double-trigger/unmount guard hoặc lỗi `react-hooks/exhaustive-deps` khi truyền `generatingRef` và `isUnmountedRef` sang `useStudioItemActions.ts` được bác bỏ: `useRef(false)` trong React 19 trả `RefObject<boolean>` ổn định giữa các lần render; đưa `generatingRef`/`isUnmountedRef` vào dependency array của `useCallback` bên trong `useStudioItemActions.ts` thỏa mãn `react-hooks/exhaustive-deps` (`error`) mà không gây tái tạo callback, giữ nguyên hành vi được kiểm chứng bởi `useImageStudioActions.test.ts:176-269`. |
| 3   | RISK_DISMISSED | `[MINOR]` | `src/app/features/image-gen/components/hooks/useImageGenStudio.ts:80-100,363-453`    | `[SRC]` (`useImageGenStudio.ts:80-100,363-453`, `src/app/features/image-gen/components/ImageGenStudio.tsx:32-36`)                                                                      | Rủi ro spread `...publicSettings` làm lộ setter nội bộ hoặc đổi public return shape cho `ImageGenStudio.tsx` được bác bỏ: `hasByokKey`/`accessCtx` giữ nội bộ trong `useStudioSettings.ts`, còn `setBatchQuota` được tách riêng qua `const { setBatchQuota, ...publicSettings } = settings;` trước khi trả `{ ...publicSettings, ...projects, ... }` (~250L `<= 300L`).                                                                                                                                                                                 |
| 4   | RISK_DISMISSED | `[MINOR]` | `src/lib/features/image-gen/interactionsPayloadBuilder.ts:80-83,160-165`             | `[SRC]` (`interactionsPayloadBuilder.ts:80-83,160-189,261-270`, `node_modules/@google/genai/package.json:3`), `[URL]` (Gemini API Docs MCP `safety-settings.md` & `safety-setting.ts`) | Rủi ro sót nhánh `upscale` hoặc sai kiểu biên dịch khi đổi `"block_none"` thành `"off"` được bác bỏ: biến `safety_settings` tại `:160-165` dùng chung cho cả nhánh `upscale` (`:187`) lẫn nhánh chuẩn (`:269`), và `"off"` hợp lệ cả trong union `Threshold` của `@google/genai@3.8.0` lẫn runtime Gemini Developer API `POST /v1beta/interactions`.                                                                                                                                                                                                    |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                                                     | Kết quả | Bằng chứng                                                                                                                                                                           | Chi tiết                                                                                                                                                                                                                   |
| ------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7 mục + Skills + Risk Controls) | PASS    | `[CMD]` (`verify-plan.mjs` 7/7 sections, 39/39 `LINE_REF`), `[SRC]` (`.agents/rules/02-quality.md`)                                                                                  | Đủ 7 mục, ánh xạ đầy đủ skill bắt buộc, Risk Table gắn `file:line` và Negative Probes (`NP-SAFETY-01`, `TC-13`, `TC-G5`, `useImageStudioActions.test.ts`).                                                                 |
| S1: Cold-start & Build                                  | PASS    | `[CMD]` (`npm run type-check` exit 0; `npm run lint` 0 errors, 13 `curly` warnings), `[SRC]` (`package.json:40,64,69,111,115,117`, `.prettierrc:1-10`)                               | Không thêm dependency hay biến môi trường; danh sách file `[NEW]`/`[MODIFY]` khớp hoàn toàn với lệnh `prettier` và verification.                                                                                           |
| S2: Runner Lifecycle & Teardown                         | PASS    | `[SRC]` (`useImageStudioActions.ts:76-85,281-292`, `useImageStudioActions.test.ts:82-95,231-269`, `nb3InteractionsService.server.ts:392-400`), `[CMD]` (`npx vitest run` 25/25 pass) | Giữ nguyên cleanup interval, `isUnmountedRef`, `generatingRef` (truyền xuyên suốt `useStudioItemActions`), và dọn Gemini Files trong `finally`.                                                                            |
| S3: Database & Temporal Logic                           | N/A     | N/A                                                                                                                                                                                  | Không sửa bảng, cột, migration, RLS policy hay xử lý múi giờ trong Supabase.                                                                                                                                               |
| S4: Cross-Task State Flow                               | PASS    | `[SRC]` (`useImageGenStudio.ts:41-454`, `useImageStudioActions.ts:1-419`, `src/lib/config/theme-config.test.ts:453-460,547`)                                                         | Các sub-hook (`useStudioSettings`, `useStudioProjects`, `useStudioItemActions`) không tạo vòng lặp phụ thuộc hay xung đột state/URL query; cả 5 hook đều nằm trong giới hạn `<= 300L` (`<= 350L`) sau Prettier.            |
| S5: Security Boundary & 3-Tier Auth                     | PASS    | `[SRC]` (`edit-image/route.ts:46-125`, `edit-image-multi/route.ts:160-209`, `generate-image/route.ts:186-250`)                                                                       | Bảo toàn toàn bộ tầng `auth()`, rate limit, ownership/storage validation, `fetchSafeImage` SSRF guard, rank/BYOK access check, và batch quota claim; không sửa `*.server.ts`.                                              |
| S6: External Resilience & Serverless Cap                | PASS    | `[SRC]` (`genaiClient.ts:22,50-63`, `nb3InteractionsService.server.ts:225-237`, `edit-image/route.ts:1-43`), `[URL]` (`safety-settings.md`, `safety-setting.ts`)                     | `threshold: "off"` khắc phục HTTP 400 trên Interactions API `v1beta`; `export const maxDuration = 300;` cố định tại dòng 36 và bền vững với Prettier (`TC-G5`).                                                            |
| Domain: Open Inquiry                                    | PASS    | `[SRC]` (`interactionsPayloadBuilder.ts:80-83,160-165`, `studioHelpers.ts:1-484`), `[URL]` (`safety-settings.md`)                                                                    | Không sửa `HarmBlockThreshold.BLOCK_NONE` của luồng `generateContent`, không sửa UI text/song ngữ hay `.agents/**`; mọi file `src/lib/` sau tách `<= 300L` (`<= 400L`) kèm co-located test `studioNetworkHelpers.test.ts`. |

#### 3. Adversarial Timelines & Commands Executed

- **Adversarial Timelines**:
  1. **Đồng thời (Double-trigger & `handleGenerate` vs `handleVariation`)**:
     - Cơ chế: `generatingRef` chia sẻ giữa `useImageStudioActions.ts` và `useStudioItemActions.ts` + `Promise.allSettled` trong `studioActionExecution.ts`.
     - `T1`: Người dùng kích hoạt `handleGenerate` rồi kích hoạt `handleVariation` trong lúc đang chạy | `T2`: `useStudioItemActions` đọc chung `generatingRef.current === true` nên thoát sớm | `T3`: `finally` của `handleGenerate` giải phóng `generatingRef.current = false`.
     - Kết cục: Không chạy chồng lệnh tạo ảnh và biến thể, không deadlock -> An toàn (`[ADV]`).
  2. **Khoảng trống check→use (TOCTOU)**: `N/A` — Không thay đổi logic kiểm tra quyền/SSRF/quota ở API routes.
  3. **Thất bại giữa chừng & dọn dẹp**:
     - Cơ chế: Unmount giữa lúc chạy `handleGenerate` hoặc `handleVariation` / `handleDeleteConfirm`.
     - `T1`: Component unmount trong lúc `requestImageVariation` hoặc `uploadReferenceImages` đang chờ | `T2`: Cleanup của `useImageStudioActions` đặt `isUnmountedRef.current = true` và `clearInterval(genTimerRef.current)` | `T3`: Cả `executeStudioGeneration` (qua `isUnmounted()`) lẫn `useStudioItemActions` (qua `isUnmountedRef.current`) đều bỏ qua `setState` sau unmount.
     - Kết cục: Không leak timer, không gọi `setState` sau unmount -> An toàn (`[ADV]`).
  4. **Môi trường serverless**:
     - Cơ chế: `export const maxDuration = 300;` tại dòng 36 của `src/app/api/edit-image/route.ts`.
     - `T1`: `lint-staged` chạy Prettier trên `edit-image/route.ts` trước khi deploy | `T2`: `editImageOptionsSchema` (dòng 30–33) không bị gộp dòng vì vượt `printWidth: 100` | `T3`: `maxDuration = 300` giữ nguyên dòng 36 cho Next.js segment config và `TC-G5`.
     - Kết cục: Segment config 300s ổn định sau format -> An toàn (`[ADV]`).
- **Commands Executed**:
  - `node scripts/verify-plan.mjs docs/plans/2026-12-10-fix-nb3-safety-settings-threshold.md` (exit `0` — `PASS`, `CRITIC_REQUIRED no`, `CRITIC_FLOOR: 4 findings`)

#### 4. Kết Luận

[PLAN_APPROVED]
