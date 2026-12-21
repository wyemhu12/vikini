# Implementation Plan: Deslop Wave 1 — Quick Wins (`AF-05 -> 0`, `AF-07 -> 0`, `ReadonlySet` Encapsulation)

- **Date**: 2026-12-21
- **Risk Tier**: Tier 2 — High-Risk (modifies `*.server.ts` modules `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts` and `src/lib/features/image-gen/generateImageValidation.server.ts`, plus architecture fitness tests and Vitest suites)
- **Status**: Completed
- **Revision**: 2
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Thực thi **Deslop Wave 1 (Quick Wins)** để đưa hai đường cơ sở kiến trúc (`AF-05`, `AF-07`) về mức `0` tuyệt đối và khóa tính bất biến compile-time cho 4 `Set` cấu hình đang bị rò rỉ dạng mutable (`field-leak`):

1. **Xóa sạch cả 2 chu trình import giá trị lúc chạy trong `src/lib/**` (`AF-05`: `2 -> 0`)\*\*:
   - Cắt chu trình `image-gen` (`modelCapabilities.ts <-> studioAccessPolicy.ts`) bằng cách gỡ 5 re-export tại `src/lib/features/image-gen/modelCapabilities.ts:264-270` và chuyển toàn bộ 11 caller trong repo sang import trực tiếp từ `studioAccessPolicy`.
   - Cắt chu trình `novelcrafter` (`novelcrafterStrataProvider.server.ts <-> novelcrafterStreamRunner.server.ts`) bằng cách cập nhật `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts:19-22` import `consumeOpenAICompatibleChunks` trực tiếp từ `./streamProviders.server` và `type EmitModelOutputFn` từ `./streamRouting.server`.
   - Khóa chặt `ALLOWED_LIB_VALUE_CYCLES` trong `tests/architecture/architectureRules.ts:90-93` về `new Set()` (`size === 0`).
2. **Loại bỏ toàn bộ 4 file Vitest còn dùng real-timer (`AF-07`: `4 -> 0`)**:
   - Thay `setTimeout` thật trong `src/app/features/chat/components/hooks/useChatStreamController.test.ts:506`, `src/lib/core/strataQueue.test.ts:24`, `src/lib/features/chat/draftConversation.test.ts:31`, và `src/lib/features/novelcrafter/storySyncCoordinator.test.ts:61` bằng fake timer phạm vi hẹp (`toFake: ["setTimeout", "clearTimeout"]`) hoặc deferred `Promise` xác định — giữ nguyên hoặc tăng cường 100% số lượng `expect()`.
   - Khóa chặt `TIME_IN_TEST_BASELINE` trong `tests/architecture/architectureRules.ts:138-143` về `new Set()` (`size === 0`).
3. **Khóa 4 `Set` export dạng mutable thành `ReadonlySet<string>` (`field-leak`)**:
   - Chuyển `BLOCKED_EXTENSIONS`, `BLOCKED_MIME_TYPES`, `GEMINI_NATIVE_MIME` (`src/lib/features/files/fileValidation.ts:27,63,185`) và `KNOWLEDGE_ALLOWED_EXTENSIONS` (`src/lib/features/projects/knowledgeUploadHelpers.ts:13`) sang `ReadonlySet<string>`, kèm compile-time guard và runtime check trong 2 file test tương ứng.
4. **Cập nhật tài liệu & xoay vòng `CHANGELOG.md` dưới ngưỡng `35,000` bytes**:
   - Do `docs/CHANGELOG.md` hiện đã đạt `34,420` UTF-8 bytes (chỉ còn `580` bytes trước trần `35,000` bytes tại `scripts/verify-docs.mjs:558`), di chuyển 3 bản ghi `2026-12-17` cũ nhất (`docs/CHANGELOG.md:152-177`, đồng thời cắt bỏ dấu phân cách `---` tại `docs/CHANGELOG.md:149-151`) sang đầu `docs/archive/CHANGELOG-legacy.md` (chèn đúng 1 dấu `---` trước `docs/archive/CHANGELOG-legacy.md:8` và cập nhật chú thích ngày tại `docs/CHANGELOG.md:7`, `docs/archive/CHANGELOG-legacy.md:3`) trước khi thêm bản ghi Wave 1 mới, và chạy `node scripts/sync-plans-index.mjs` cập nhật `docs/plans/INDEX.md`.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** cắt 38 cạnh cross-feature (`AF-06` / `ALLOWED_CROSS_FEATURE_EDGES` tại `tests/architecture/architectureRules.ts:96-135`) — dành cho **Wave 2**.
- **KHÔNG** xử lý 2 chu trình type-only (`streamActivity` / `promptStudioPresets`) — dành cho **Wave 2**.
- **KHÔNG** gộp trùng lặp `APPROVED_RANKS` hay `STUDIO_REF_IMAGE_*` — dành cho **Wave 2**.
- **KHÔNG** tách `conversations.ts` hay refactor các Zustand store — dành cho **Wave 3**.
- **KHÔNG** thay đổi hành vi runtime nghiệp vụ của các API route (`generate-image`, `edit-image`, `edit-image-multi`), các component Image Studio, `novelcrafterStreamRunner.server.ts`, hay logic `strataQueue.ts`.
- **KHÔNG** xóa các re-export tại `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:28-37` (đang được test hiện hành `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts:76` dùng; cắt cạnh ngược ở `novelcrafterStrataProvider.server.ts` là đủ để triệt tiêu SCC).
- **KHÔNG** thay đổi chuỗi UI hiển thị người dùng hay file `vi.ts`/`en.ts` (không cần Visual QA Playwright vì không có thay đổi UI/CSS).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md` — Quy tắc TS strict, cấm `any`/`console.log`, cấm lệnh git mutating, co-located tests.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk, Pre-Work Reading, Verification Gate PowerShell 5.1, và Test Failure Triage (`Loại A/B/C`).
- `src/lib/AGENTS.md` — Định nghĩa 7 quy tắc kiến trúc `AF-01..AF-07`, quy tắc co-located test, và yêu cầu `/blast-radius`.
- `src/app/api/AGENTS.md` — Quy tắc API route mỏng và giữ nguyên `maxDuration` trên các route ảnh (`300s`).
- `src/components/AGENTS.md` — Ranh giới client component (`AF-02`) cho `CustomDimensionsControl.tsx`, `StudioInspector.tsx`, `studioActionExecution.ts`, `useStudioSettings.ts`.
- `tests/architecture/architectureRules.ts:89-144,613-666,917-1034` và `tests/architecture/fitness.test.ts:127-342` — Đặc tả máy quét AST cho `AF-05` và `AF-07`.
- `scripts/verify-docs.mjs:524-589` — Quy tắc giới hạn `< 35,000` UTF-8 bytes và bảo toàn tổng số heading `## ` giữa `docs/CHANGELOG.md` và `docs/archive/CHANGELOG-legacy.md`.

#### Skills Loaded & Applied

- **`vikini-investigate` (`.agents/skills/vikini-investigate/SKILL.md`, Mode 4 `/blast-radius`)**: Đã áp dụng đầy đủ 7 bước quét static import, dynamic `import()`, DI/interface, `vi.mock()`, và co-located tests trên toàn bộ 5 hàm `modelCapabilities`, chu trình `novelcrafter`, và 4 `Set` export.
- **`api-patterns` (`.agents/skills/api-patterns/SKILL.md`)**: Áp dụng cho 3 API route chỉnh import (`edit-image/route.ts`, `edit-image-multi/route.ts`, `generate-image/route.ts`) — bảo toàn nguyên vẹn auth, Zod validation, `AppError`, và `maxDuration = 300`.
- **`streaming-patterns` (`.agents/skills/streaming-patterns/SKILL.md`)**: Áp dụng khi sửa test `useChatStreamController.test.ts` — xác minh luồng đọc SSE stream, `stopTypewriter(true)` dùng `requestAnimationFrame` (`src/app/features/chat/components/hooks/useTypewriterBuffer.ts:38,41`), và hậu-timer `30ms` tại `src/app/features/chat/components/hooks/useChatStreamExecution.ts:263`.

---

### 3. Assumptions & Cross-Task Dependencies

Mọi giả định dưới đây đã được xác minh trực tiếp bằng `[SRC]` hoặc `[CMD]`:

1. **Danh sách caller đầy đủ cho 5 re-export tại `src/lib/features/image-gen/modelCapabilities.ts:264-270`**:
   - `[CMD]` `git grep -n -E "coerceStudioSettingsForAccess|evaluateImageStudioAccess|getDisabledAspectRatios|isModeSupportsCustomDimensions|validateCustomDimensions" -- src/ tests/` xác nhận có đúng **11 file caller** đang import ít nhất 1 trong 5 hàm từ `modelCapabilities` (ngoài `studioAccessPolicy.ts` và `studioAccessPolicy.test.ts` vốn đã import trực tiếp từ `studioAccessPolicy`):
     - API routes (3): `src/app/api/edit-image-multi/route.ts:18`, `src/app/api/edit-image/route.ts:11`, `src/app/api/generate-image/route.ts:21`.
     - UI components & hooks (4): `src/app/features/image-gen/components/CustomDimensionsControl.tsx:6`, `src/app/features/image-gen/components/StudioInspector.tsx:9,13`, `src/app/features/image-gen/components/hooks/studioActionExecution.ts:2`, `src/app/features/image-gen/components/hooks/useStudioSettings.ts:19,21`.
     - Feature modules & test (4): `src/lib/features/image-gen/generateImageValidation.server.ts:12`, `src/lib/features/image-gen/interactionsPayloadBuilder.ts:5`, `src/lib/features/image-gen/studioHelpers.ts:15`, `src/lib/features/image-gen/modelCapabilities.test.ts:9-10`.
   - `[SRC]` `src/types/image-gen.ts:22-40` chỉ `export type` từ `modelCapabilities` (không re-export hàm runtime).
   - `[CMD]` `git grep` xác nhận **0** vị trí `vi.mock(...)` hoặc dynamic `import(...)` trỏ vào `modelCapabilities` hay `studioAccessPolicy`.
   - `[SRC]` `src/lib/features/gallery/galleryFilters.ts:1` và `src/lib/features/gallery/galleryMapper.ts:11` chỉ import các symbol còn giữ lại trong `modelCapabilities.ts` → **0** thay đổi lên `ALLOWED_CROSS_FEATURE_EDGES` (`AF-06`).

2. **Đồ thị phụ thuộc `novelcrafter` không phát sinh chu trình mới**:
   - `[SRC]` `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts:19-22` hiện import `consumeOpenAICompatibleChunks` và `type EmitModelOutputFn` từ `./novelcrafterStreamRunner.server`.
   - `[SRC]` `src/lib/features/novelcrafter/streamProviders.server.ts:1-29` chỉ import `./streamRouting.server` trong nội bộ `novelcrafter` (không import `novelcrafterStrataProvider.server` hay `novelcrafterStreamRunner.server`), và export `consumeOpenAICompatibleChunks` tại dòng `190`.
   - `[SRC]` `src/lib/features/novelcrafter/streamRouting.server.ts:1-34` chỉ import `./promptBuilder` và `./types` trong nội bộ `novelcrafter`, và export `type EmitModelOutputFn` tại dòng `34`.
   - `[SRC]` `src/lib/features/novelcrafter/promptBuilder.ts:4-30` chỉ import các module trợ giúp thuần trong `novelcrafter` và `personas/prompt-builder` (không chạm `novelcrafterStrataProvider.server`).
   - `[CMD]` `git grep` xác nhận `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.test.ts:1-45` không mock `./novelcrafterStreamRunner.server`; 3 test khác (`src/lib/features/novelcrafter/collectNovelcrafterText.server.test.ts:17`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts:15`, `src/lib/features/novelcrafter/workshopChat.server.test.ts:23`) chỉ mock `./novelcrafterStrataProvider.server` để trả về `streamStrataProvider` → tương thích 100%.

3. **Vị trí chính xác toàn bộ real-timer trong 4 file `TIME_IN_TEST_BASELINE`**:
   - `[CMD]` `git grep -n -E "setTimeout|setInterval|useFakeTimers|useRealTimers"` trên cả 4 file xác nhận mỗi file chỉ có **đúng 1 dòng** gọi `setTimeout`:
     - `src/app/features/chat/components/hooks/useChatStreamController.test.ts:506` (`await new Promise((r) => setTimeout(r, 60));`)
     - `src/lib/core/strataQueue.test.ts:24` (`await new Promise((r) => setTimeout(r, delayMs));`)
     - `src/lib/features/chat/draftConversation.test.ts:31` (`await new Promise((r) => setTimeout(r, 10));`)
     - `src/lib/features/novelcrafter/storySyncCoordinator.test.ts:61` (`await new Promise((r) => setTimeout(r, 10));`)
   - `[SRC]` `src/app/features/chat/components/hooks/useChatStreamController.test.ts:2,30-32,497-506` dùng `waitFor()` từ `@testing-library/react` ở dòng `497-499`, sau đó gọi `unmount()` ở dòng `502` để kích hoạt hậu-timer `30ms` tại `src/app/features/chat/components/hooks/useChatStreamExecution.ts:263`. Trong khi đó `src/app/features/chat/components/hooks/useTypewriterBuffer.ts:38,41` dùng `requestAnimationFrame` và `src/app/features/chat/components/hooks/useThinkingStats.ts:70` dùng `setInterval`. Do đó bật `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` **ngay sau `waitFor()` và ngay trước `unmount()`** sẽ tránh treo `waitFor()` đồng thời không làm gãy cleanup `cancelAnimationFrame`/`clearInterval` khi `unmount()` chạy. Ngoài ra, `.agents/scripts/code-freeze-guard.js:438-442` đếm mọi `/\btry\s*\{/g` (`newTry > oldTry`) cho Test Integrity Guard, nên dọn dẹp fake timers bằng `afterEach(() => { vi.useRealTimers(); })` + gọi trực tiếp `vi.useRealTimers()` sau `advanceTimersByTimeAsync(60)` thay vì bọc `try/finally` (giữ `newTry === oldTry === 0`).
   - `[SRC]` `tests/architecture/architectureRules.ts:917-975` xác nhận `AF-07` chỉ quét AST file `*.test.ts(x)`; riêng `TC-16` tại `src/lib/core/strataQueue.test.ts:69-77` gọi `queue.acquire({ maxWaitMs: 20 })` (timer nằm trong `strataQueue.ts`, không nằm trong file test) nên không kích hoạt `AF-07`.

4. **Không có caller nào mutate 4 `Set` export**:
   - `[CMD]` `git grep -n -E "BLOCKED_EXTENSIONS|BLOCKED_MIME_TYPES|GEMINI_NATIVE_MIME|KNOWLEDGE_ALLOWED_EXTENSIONS" -- src/ tests/` xác nhận mọi vị trí sử dụng (`src/lib/features/files/fileUploadHelpers.ts:145,150`, `src/lib/features/files/fileValidation.ts:214,455,462,541,552,565`, `src/lib/features/projects/knowledgeUploadHelpers.ts:36,54`) chỉ dùng `.has()` và `Array.from()`. Zero lệnh `.add()`/`.delete()`/`.clear()`.

5. **Giới hạn byte `docs/CHANGELOG.md` yêu cầu xoay vòng lưu trữ**:
   - `[CMD]` Đã đo trực tiếp bằng PowerShell UTF-8 byte count: `docs/CHANGELOG.md` hiện có **`34,420` bytes** (`21` headings `## `), chỉ cách trần **`35,000` bytes** (`scripts/verify-docs.mjs:558`) đúng **`580` bytes**; `docs/archive/CHANGELOG-legacy.md` hiện có `200` headings `## ` (tổng `221`).
   - `[CMD]` Loại 3 bản ghi `2026-12-17` cuối (`docs/CHANGELOG.md:152-177`) giảm `docs/CHANGELOG.md` xuống `27,443` bytes, đủ không gian thêm bản ghi Wave 1 mới (`~1,000` bytes → tổng `~28,500` bytes `< 35,000` bytes) đồng thời bảo toàn tổng headings (`19 + 203 = 222`).

#### Bảng Phân Tích Blast Radius (Mode 4 `/blast-radius`)

| Caller                                                                                                             | `file:line`                                                                       | Tầng (1/2/3) | Cách tham chiếu    | Usage Pattern                                                          | Compatible?                                                                                  |
| :----------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :----------- | :----------------- | :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| `edit-image-multi/route.ts`                                                                                        | `src/app/api/edit-image-multi/route.ts:18,152`                                    | `1`          | `static import`    | `evaluateImageStudioAccess(...)`                                       | **No** — Migrate import sang `@/lib/features/image-gen/studioAccessPolicy`                   |
| `edit-image/route.ts`                                                                                              | `src/app/api/edit-image/route.ts:11,97`                                           | `1`          | `static import`    | `evaluateImageStudioAccess(...)`                                       | **No** — Migrate import sang `@/lib/features/image-gen/studioAccessPolicy`                   |
| `generate-image/route.ts`                                                                                          | `src/app/api/generate-image/route.ts:21,151`                                      | `1`          | `static import`    | `evaluateImageStudioAccess(...)`                                       | **No** — Migrate import sang `@/lib/features/image-gen/studioAccessPolicy`                   |
| `CustomDimensionsControl.tsx`                                                                                      | `src/app/features/image-gen/components/CustomDimensionsControl.tsx:6,55`          | `1`          | `static import`    | `validateCustomDimensions(...)`                                        | **No** — Migrate import sang `@/lib/features/image-gen/studioAccessPolicy`                   |
| `StudioInspector.tsx`                                                                                              | `src/app/features/image-gen/components/StudioInspector.tsx:9,13,77,168`           | `1`          | `static import`    | `getDisabledAspectRatios`, `isModeSupportsCustomDimensions`            | **No** — Migrate import sang `@/lib/features/image-gen/studioAccessPolicy`                   |
| `studioActionExecution.ts`                                                                                         | `src/app/features/image-gen/components/hooks/studioActionExecution.ts:2,113`      | `1`          | `static import`    | `isModeSupportsCustomDimensions("edit_mask")`                          | **No** — Migrate import sang `@/lib/features/image-gen/studioAccessPolicy`                   |
| `useStudioSettings.ts`                                                                                             | `src/app/features/image-gen/components/hooks/useStudioSettings.ts:19,21,92,129`   | `1`          | `static import`    | `coerceStudioSettingsForAccess`, `isModeSupportsCustomDimensions`      | **No** — Migrate import sang `@/lib/features/image-gen/studioAccessPolicy`                   |
| `generateImageValidation.server.ts`                                                                                | `src/lib/features/image-gen/generateImageValidation.server.ts:12,23`              | `1`          | `static import`    | `validateCustomDimensions(dims)`                                       | **No** — Migrate import sang `./studioAccessPolicy`                                          |
| `interactionsPayloadBuilder.ts`                                                                                    | `src/lib/features/image-gen/interactionsPayloadBuilder.ts:5,158`                  | `1`          | `static import`    | `isModeSupportsCustomDimensions(params.mode)`                          | **No** — Migrate import sang `./studioAccessPolicy`                                          |
| `studioHelpers.ts`                                                                                                 | `src/lib/features/image-gen/studioHelpers.ts:15,219`                              | `1`          | `static import`    | `isModeSupportsCustomDimensions(mode)`                                 | **No** — Migrate import sang `./studioAccessPolicy`                                          |
| `modelCapabilities.test.ts`                                                                                        | `src/lib/features/image-gen/modelCapabilities.test.ts:9-10`                       | `1`          | `static import`    | Unit tests cho policy functions                                        | **No** — Migrate import sang `./studioAccessPolicy`                                          |
| `novelcrafterStrataProvider.server.ts`                                                                             | `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts:20-22,40,129` | `1`          | `static import`    | `consumeOpenAICompatibleChunks`, `type EmitModelOutputFn`              | **No** — Chuyển import trực tiếp sang `./streamProviders.server` và `./streamRouting.server` |
| `collectNovelcrafterText.server.test.ts`, `novelcrafterStreamRunner.server.test.ts`, `workshopChat.server.test.ts` | `src/lib/features/novelcrafter/collectNovelcrafterText.server.test.ts:17`         | `2`          | `mock` (`vi.mock`) | Mock `streamStrataProvider`                                            | **Yes** — Export `streamStrataProvider` giữ nguyên signature; cần re-run test                |
| `fileUploadHelpers.ts`                                                                                             | `src/lib/features/files/fileUploadHelpers.ts:4,145,150`                           | `1`          | `static import`    | Chỉ gọi `.has()` trên `BLOCKED_EXTENSIONS`, `BLOCKED_MIME_TYPES`       | **Yes** — `ReadonlySet<string>` hỗ trợ `.has()` đầy đủ                                       |
| `knowledgeUploadHelpers.ts`                                                                                        | `src/lib/features/projects/knowledgeUploadHelpers.ts:36,54`                       | `1`          | `internal`         | Chỉ gọi `Array.from()` và `.has()` trên `KNOWLEDGE_ALLOWED_EXTENSIONS` | **Yes** — `ReadonlySet<string>` hỗ trợ `Array.from()` và `.has()` đầy đủ                     |

---

### 4. Bảng Verified Versions

| Thư viện / Công cụ       | Phiên bản dự án (`package.json`) | Nguồn xác minh 2026 (`[SRC]` / `[URL]`)                                                                                                                                                  | Ghi chú API áp dụng trong Wave 1                                                                                                                                                   |
| :----------------------- | :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript`             | `^5.9.3` (`package.json:115`)    | `[SRC]` `package.json:115` / `[URL]` `https://www.typescriptlang.org/docs/` (xác minh qua `search_web` 2026)                                                                             | `ReadonlySet<string>` compile-time zero-overhead, loại bỏ `.add()`/`.delete()`/`.clear()`, giữ nguyên `.has()`, `.size`, `Array.from()`.                                           |
| `vitest`                 | `^4.1.12` (`package.json:116`)   | `[SRC]` `package.json:116` / `[URL]` `https://vitest.dev/api/vi.html#vi-usefaketimers` (xác minh qua `search_web` 2026: 4.1 release line hỗ trợ đầy đủ `toFake` & async timer advancing) | `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })`, `await vi.advanceTimersByTimeAsync(ms)`, `vi.useRealTimers()`.                                                     |
| `@testing-library/react` | `^16.3.1` (`package.json:91`)    | `[SRC]` `package.json:91`                                                                                                                                                                | `waitFor()` dùng `setTimeout` nội bộ — luôn gọi `vi.useFakeTimers()` **sau** khi `waitFor()` hoàn tất để tránh deadlock.                                                           |
| `next`                   | `^16.5.1` (`package.json:68`)    | `[SRC]` `package.json:68`                                                                                                                                                                | App Router route handlers giữ nguyên `maxDuration = 300` (`generate-image`, `edit-image`, `edit-image-multi`).                                                                     |
| `zod`                    | `^4.6.7` (`package.json:83`)     | `[SRC]` `package.json:83`                                                                                                                                                                | `customDimensionsSchema` tại `src/lib/features/image-gen/generateImageValidation.server.ts:17-30` giữ nguyên `.superRefine(...)`, chỉ đổi nguồn import `validateCustomDimensions`. |
| `node`                   | `24.x` (`package.json:119`)      | `[SRC]` `package.json:119`                                                                                                                                                               | Chạy `scripts/verify-plan.mjs`, `scripts/verify-docs.mjs`, `scripts/sync-plans-index.mjs`.                                                                                         |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

Tổng cộng **26 file `[MODIFY]`** (`0 [NEW]`, `0 [DELETE]`):

#### A. Cắt Cycle 1 (`image-gen`: `modelCapabilities.ts <-> studioAccessPolicy.ts`) — 12 files

- `[MODIFY]` `src/lib/features/image-gen/modelCapabilities.ts` — Gỡ block re-export 5 hàm tại dòng `264-270`; cập nhật JSDoc dòng `2-3`.
- `[MODIFY]` `src/app/api/edit-image-multi/route.ts` — Chuyển import `evaluateImageStudioAccess` từ `modelCapabilities` sang `@/lib/features/image-gen/studioAccessPolicy`.
- `[MODIFY]` `src/app/api/edit-image/route.ts` — Chuyển import `evaluateImageStudioAccess` sang `@/lib/features/image-gen/studioAccessPolicy`.
- `[MODIFY]` `src/app/api/generate-image/route.ts` — Chuyển import `evaluateImageStudioAccess` sang `@/lib/features/image-gen/studioAccessPolicy`.
- `[MODIFY]` `src/app/features/image-gen/components/CustomDimensionsControl.tsx` — Chuyển import `validateCustomDimensions` sang `@/lib/features/image-gen/studioAccessPolicy`.
- `[MODIFY]` `src/app/features/image-gen/components/StudioInspector.tsx` — Chuyển import `getDisabledAspectRatios`, `isModeSupportsCustomDimensions` sang `@/lib/features/image-gen/studioAccessPolicy`.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/studioActionExecution.ts` — Chuyển import `isModeSupportsCustomDimensions` sang `@/lib/features/image-gen/studioAccessPolicy`.
- `[MODIFY]` `src/app/features/image-gen/components/hooks/useStudioSettings.ts` — Chuyển import `coerceStudioSettingsForAccess`, `isModeSupportsCustomDimensions` sang `@/lib/features/image-gen/studioAccessPolicy`.
- `[MODIFY]` `src/lib/features/image-gen/generateImageValidation.server.ts` — Chuyển import `validateCustomDimensions` sang `./studioAccessPolicy` (_Critic trigger `_.server.ts`\*).
- `[MODIFY]` `src/lib/features/image-gen/interactionsPayloadBuilder.ts` — Chuyển import `isModeSupportsCustomDimensions` sang `./studioAccessPolicy`.
- `[MODIFY]` `src/lib/features/image-gen/studioHelpers.ts` — Chuyển import `isModeSupportsCustomDimensions` sang `./studioAccessPolicy`.
- `[MODIFY]` `src/lib/features/image-gen/modelCapabilities.test.ts` — Chuyển import `coerceStudioSettingsForAccess`, `evaluateImageStudioAccess` sang `./studioAccessPolicy`.

#### B. Cắt Cycle 2 (`novelcrafter`: `novelcrafterStrataProvider.server.ts <-> novelcrafterStreamRunner.server.ts`) — 1 file

- `[MODIFY]` `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts` — Chuyển import `consumeOpenAICompatibleChunks` sang `./streamProviders.server` và `type EmitModelOutputFn` sang `./streamRouting.server` (_Critic trigger `_.server.ts`\*).

#### C. Loại bỏ 4 Real-Timer Vitest Files (`AF-07`: `4 -> 0`) — 4 files

- `[MODIFY]` `src/app/features/chat/components/hooks/useChatStreamController.test.ts` — Import `afterEach` từ `"vitest"` ở dòng `2`, thêm `afterEach(() => { vi.useRealTimers(); });` ngay dưới `beforeEach` (dòng `32`), và thay `setTimeout(r, 60)` tại dòng `506` bằng `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` + `vi.advanceTimersByTimeAsync(0)` + `vi.advanceTimersByTimeAsync(60)` + `vi.useRealTimers()` trực tiếp (không thêm `try/finally`, giữ `newTry === oldTry === 0`).
- `[MODIFY]` `src/lib/core/strataQueue.test.ts` — Thay `setTimeout(r, delayMs)` tại dòng `24` bằng deferred `Promise` gates + `started` signals.
- `[MODIFY]` `src/lib/features/chat/draftConversation.test.ts` — Thay `setTimeout(r, 10)` tại dòng `31` bằng deferred `Promise` gate.
- `[MODIFY]` `src/lib/features/novelcrafter/storySyncCoordinator.test.ts` — Thay `setTimeout(r, 10)` tại dòng `61` bằng deferred `Promise` gate.

#### D. Khóa `ReadonlySet<string>` (`field-leak`) & Co-Located Tests — 4 files

- `[MODIFY]` `src/lib/features/files/fileValidation.ts` — Khai báo kiểu `ReadonlySet<string>` cho `BLOCKED_EXTENSIONS`, `BLOCKED_MIME_TYPES`, `GEMINI_NATIVE_MIME`.
- `[MODIFY]` `src/lib/features/files/fileValidation.test.ts` — Bổ sung kiểm tra membership runtime và compile-time `@ts-expect-error` immutability guard bọc trong hàm mũi tên không gọi lúc chạy (`_assertReadonly`) cho 3 hằng số `ReadonlySet<string>`.
- `[MODIFY]` `src/lib/features/projects/knowledgeUploadHelpers.ts` — Khai báo kiểu `ReadonlySet<string>` cho `KNOWLEDGE_ALLOWED_EXTENSIONS`.
- `[MODIFY]` `src/lib/features/projects/knowledgeUploadHelpers.test.ts` — Bổ sung kiểm tra membership runtime và compile-time `@ts-expect-error` immutability guard bọc trong hàm mũi tên không gọi lúc chạy (`_assertReadonly`) cho `KNOWLEDGE_ALLOWED_EXTENSIONS`.

#### E. Khóa Chặt Architecture Fitness Ratchets (`AF-05`, `AF-07` → `0`) — 2 files

- `[MODIFY]` `tests/architecture/architectureRules.ts` — Làm rỗng `ALLOWED_LIB_VALUE_CYCLES` (`new Set()`) và `TIME_IN_TEST_BASELINE` (`new Set()`).
- `[MODIFY]` `tests/architecture/fitness.test.ts` — Import `ALLOWED_LIB_VALUE_CYCLES` và `TIME_IN_TEST_BASELINE`; bổ sung assertion `expect(ALLOWED_LIB_VALUE_CYCLES.size).toBe(0)` trong `TC-AF-05` và `expect(TIME_IN_TEST_BASELINE.size).toBe(0)` trong `TC-AF-07`.

#### F. Tài Liệu & Changelog Archive Rotation — 3 files

- `[MODIFY]` `docs/CHANGELOG.md` — Cắt bỏ dấu phân cách `---` (`docs/CHANGELOG.md:149-151`) kèm 3 mục `2026-12-17` cuối (`docs/CHANGELOG.md:152-177`) sang `docs/archive/CHANGELOG-legacy.md`, cập nhật dòng chú thích archive (`docs/CHANGELOG.md:7`) thành `từ ngày 2026-12-17 trở về trước`, và thêm bản ghi `2026-12-21` Wave 1 mới (giữ `< 35,000` bytes).
- `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` — Chèn nguyên văn 3 mục `2026-12-17` vào đầu danh sách lịch sử kèm đúng 1 dấu `---` phân cách trước `docs/archive/CHANGELOG-legacy.md:8` và cập nhật dòng chú thích ngày (`docs/archive/CHANGELOG-legacy.md:3`) thành `từ ngày 2026-12-17 trở về trước`.
- `[MODIFY]` `docs/plans/INDEX.md` — Sinh lại tự động qua `node scripts/sync-plans-index.mjs`.

---

### 6. Caller-First Design Sketch

#### 6.1. Đồ Thị Import Một Chiều Sau Khi Cắt Chu Trình (`AF-05 = 0`)

```text
Cycle 1 (image-gen) — TRƯỚC:
  modelCapabilities.ts <───► studioAccessPolicy.ts (value re-export cycle)

Cycle 1 (image-gen) — SAU (strict 1-way DAG):
  modelCapabilities.ts  (constants, specs, types, basic model helpers)
         ▲
         │
  studioAccessPolicy.ts (evaluateImageStudioAccess, coerceStudioSettingsForAccess,
                         getDisabledAspectRatios, isModeSupportsCustomDimensions,
                         validateCustomDimensions)
         ▲
         │
  11 callers (3 API routes + 4 UI/hooks + 3 image-gen lib + modelCapabilities.test.ts)

Cycle 2 (novelcrafter) — TRƯỚC:
  novelcrafterStreamRunner.server.ts ──► novelcrafterStrataProvider.server.ts
                  ▲                                      │
                  └──────── (re-exported helpers) ───────┘

Cycle 2 (novelcrafter) — SAU (strict 1-way DAG):
  novelcrafterStreamRunner.server.ts ──► novelcrafterStrataProvider.server.ts
                  │                                      │
                  ▼                                      ▼
          streamProviders.server.ts ◄────────────────────┘ (consumeOpenAICompatibleChunks)
                  │                                      │
                  ▼                                      ▼
          streamRouting.server.ts  ◄─────────────────────┘ (type EmitModelOutputFn)
```

#### 6.2. Thiết Kế Đồng Bộ Xác Định Cho 4 Test `AF-07`

1. **`useChatStreamController.test.ts` (`CT-6C-01 (#10)`, dòng `2, 30-32, 500-513`)**:

   ```ts
   // Top import (line 2)
   import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

   // Inside describe("useChatStreamController", ...) right below beforeEach (lines 30-32)
   afterEach(() => {
     vi.useRealTimers();
   });

   // Inside CT-6C-01 (#10) after `await waitFor(...)` completes (lines 500-513)
   expect(capturedSignal?.aborted).toBe(false);

   vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
   unmount();

   expect(capturedSignal?.aborted).toBe(true);
   // Flush post-abort reader microtasks so the 30ms post-stream timer is registered,
   // then advance past it; isUnmountedRef must block POST /api/messages.
   await vi.advanceTimersByTimeAsync(0);
   await vi.advanceTimersByTimeAsync(60);
   vi.useRealTimers();

   const postMessageCalls = mockFetch.mock.calls.filter(
     ([url, init]) =>
       typeof url === "string" && url.includes("/api/messages") && init?.method === "POST"
   );
   expect(postMessageCalls).toHaveLength(0);
   ```

   - **Bất biến an toàn**:
     - `waitFor()` (`src/app/features/chat/components/hooks/useChatStreamController.test.ts:497`) chạy xong trên real timers trước khi bật fake timers → zero deadlock.
     - `toFake: ["setTimeout", "clearTimeout"]` giữ nguyên `requestAnimationFrame`/`cancelAnimationFrame` (`src/app/features/chat/components/hooks/useTypewriterBuffer.ts:38,41`) và `setInterval`/`clearInterval` (`src/app/features/chat/components/hooks/useThinkingStats.ts:70`) để `unmount()` dọn dẹp sạch tài nguyên đã tạo trước đó.
     - `await vi.advanceTimersByTimeAsync(0)` xả hết chuỗi microtask `read()` → `processStreamResponse` → `stopTypewriter(true)` để timer `30ms` tại `src/app/features/chat/components/hooks/useChatStreamExecution.ts:263` kịp đăng ký vào fake clock trước khi bước `advanceTimersByTimeAsync(60)` kích hoạt nó.
     - `afterEach(() => { vi.useRealTimers(); })` kết hợp `vi.useRealTimers()` trực tiếp sau `advanceTimersByTimeAsync(60)` đảm bảo không rò rỉ fake timers sang 2,300+ dòng test phía sau ngay cả khi assertion fail, đồng thời giữ `newTry === oldTry === 0` (không kích hoạt tín hiệu `"adds try/catch block"` của `.agents/scripts/code-freeze-guard.js:438-442`).

2. **`strataQueue.test.ts` (`TC-12, TC-13`, dòng `12-37`)**:
   - Dùng helper cục bộ `createDeferred()` tạo cặp `gates[0..2]` (kiểm soát thời điểm từng job kết thúc) và `started[0..2]` (xác nhận từng job đã thực sự vào critical section).
   - Khởi chạy đồng thời 3 job qua `Promise.all([runJob(1, ...), runJob(2, ...), runJob(3, ...)])`.
   - Đợi `started[0].promise` → assert `executionOrder` = `[1]` và `queue.snapshot()` = `{ active: 1, pending: 2 }` → `gates[0].resolve()`.
   - Lặp cho job 2 (`{ active: 1, pending: 1 }`) và job 3 (`{ active: 1, pending: 0 }`) → `gates[2].resolve()` → `await allPromise` → giữ nguyên toàn bộ 4 assertion gốc (`results`, `executionOrder`, `maxObservedActive === 1`, `{ active: 0, pending: 0 }`).

3. **`draftConversation.test.ts` (dòng `29-53`) & `storySyncCoordinator.test.ts` (dòng `58-74`)**:
   - Thay `await new Promise((r) => setTimeout(r, 10))` bằng `let resolveCreate!` deferred `Promise`.
   - Khởi phát `Promise.all([...])` đồng thời → assert trạng thái đang tạo (`isCreating() === true` / `isCreatingStory() === true`) và chỉ gọi factory 1 lần → gọi `resolveCreate(...)` → `await pending` → giữ nguyên toàn bộ assertion gốc.

#### 6.3. Thiết Kế Khóa `ReadonlySet<string>` & Bất Biến Bảo Mật

- `src/lib/features/files/fileValidation.ts`:
  - `export const BLOCKED_EXTENSIONS: ReadonlySet<string> = new Set([...]);`
  - `export const BLOCKED_MIME_TYPES: ReadonlySet<string> = new Set([...]);`
  - `export const GEMINI_NATIVE_MIME: ReadonlySet<string> = new Set([...]);`
- `src/lib/features/projects/knowledgeUploadHelpers.ts`:
  - `export const KNOWLEDGE_ALLOWED_EXTENSIONS: ReadonlySet<string> = new Set([...]);`
- **Bất biến bảo mật**: Ngăn mọi module khác gọi `.delete("exe")` hoặc `.add("exe")` làm hỏng danh sách chặn tệp độc hại hoặc danh sách đuôi tệp Knowledge Base ngay từ bước kiểm tra kiểu `tsc --noEmit` (zero runtime overhead).
- **Non-Executing Compile-Time Test Wrapper (bắt buộc không mutate live singleton `Set` lúc chạy và vượt sạch ESLint)**:
  - Trong `src/lib/features/files/fileValidation.test.ts`:

    ```ts
    it("exposes BLOCKED_EXTENSIONS, BLOCKED_MIME_TYPES, and GEMINI_NATIVE_MIME as ReadonlySet<string>", () => {
      expect(BLOCKED_EXTENSIONS.has("exe")).toBe(true);
      expect(BLOCKED_MIME_TYPES.has("application/x-msdownload")).toBe(true);
      expect(GEMINI_NATIVE_MIME.has("application/pdf")).toBe(true);

      // Compile-time immutability probe — NEVER invoked at runtime so live Set singletons stay untouched
      const _assertReadonly = () => {
        // @ts-expect-error ReadonlySet<string> must forbid .add() at compile time
        BLOCKED_EXTENSIONS.add("test");
        // @ts-expect-error ReadonlySet<string> must forbid .delete() at compile time
        BLOCKED_MIME_TYPES.delete("application/x-msdownload");
        // @ts-expect-error ReadonlySet<string> must forbid .clear() at compile time
        GEMINI_NATIVE_MIME.clear();
      };
      expect(typeof _assertReadonly).toBe("function");
    });
    ```

  - Trong `src/lib/features/projects/knowledgeUploadHelpers.test.ts`:

    ```ts
    it("exposes KNOWLEDGE_ALLOWED_EXTENSIONS as ReadonlySet<string>", () => {
      expect(KNOWLEDGE_ALLOWED_EXTENSIONS.has("md")).toBe(true);
      expect(KNOWLEDGE_ALLOWED_EXTENSIONS.has("exe")).toBe(false);

      // Compile-time immutability probe — NEVER invoked at runtime so live Set singleton stays untouched
      const _assertReadonly = () => {
        // @ts-expect-error ReadonlySet<string> must forbid .add() at compile time
        KNOWLEDGE_ALLOWED_EXTENSIONS.add("exe");
        // @ts-expect-error ReadonlySet<string> must forbid .delete() at compile time
        KNOWLEDGE_ALLOWED_EXTENSIONS.delete("md");
        // @ts-expect-error ReadonlySet<string> must forbid .clear() at compile time
        KNOWLEDGE_ALLOWED_EXTENSIONS.clear();
      };
      expect(typeof _assertReadonly).toBe("function");
    });
    ```

  - **Vì sao an toàn trước cả runtime và ESLint**: `_assertReadonly` không bao giờ được gọi nên các live `Set` singleton không bị biến đổi trong bộ nhớ worker Vitest; không dùng `if (false)` nên không vi phạm `no-constant-condition` (`eslint.config.mjs:9`) hay `no-unreachable` (`eslint.config.mjs:100`); tên có tiền tố `_` và được kiểm tra bằng `expect(typeof _assertReadonly).toBe("function")` nên không vi phạm `@typescript-eslint/no-unused-vars` (`eslint.config.mjs:59-66`).

---

### 7. Các Bước Thực Hiện Tuần Tự, Test Contract, Verification Plan & Rủi Ro

#### Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Cắt Cycle 1 (`image-gen`) trên 12 files**:
  - [ ] Gỡ 5 re-export tại `src/lib/features/image-gen/modelCapabilities.ts:264-270` và cập nhật JSDoc dòng `2-3`.
  - [ ] Cập nhật import sang `@/lib/features/image-gen/studioAccessPolicy` cho 3 API routes (`edit-image-multi/route.ts`, `edit-image/route.ts`, `generate-image/route.ts`) và 4 UI/hooks (`CustomDimensionsControl.tsx`, `StudioInspector.tsx`, `studioActionExecution.ts`, `useStudioSettings.ts`).
  - [ ] Cập nhật import sang `./studioAccessPolicy` cho 4 file `src/lib/features/image-gen/` (`generateImageValidation.server.ts`, `interactionsPayloadBuilder.ts`, `studioHelpers.ts`, `modelCapabilities.test.ts`).
- [ ] **Bước 2 — Cắt Cycle 2 (`novelcrafter`) trên 1 file**:
  - [ ] Cập nhật `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts:19-22` import `consumeOpenAICompatibleChunks` từ `./streamProviders.server` và `type EmitModelOutputFn` từ `./streamRouting.server`.
- [ ] **Bước 3 — Loại bỏ 4 real-timer Vitest files (`AF-07`)**:
  - [ ] Cập nhật `src/app/features/chat/components/hooks/useChatStreamController.test.ts:2,30-32,500-513`: import `afterEach` từ `"vitest"`, thêm `afterEach(() => { vi.useRealTimers(); });` ngay dưới `beforeEach`, và thay `setTimeout(r, 60)` bằng `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` + `vi.advanceTimersByTimeAsync(0)` + `vi.advanceTimersByTimeAsync(60)` + `vi.useRealTimers()` trực tiếp (không thêm `try/finally`).
  - [ ] Cập nhật `src/lib/core/strataQueue.test.ts:12-37` dùng deferred `Promise` gates + `started` signals (giữ nguyên khối `try/finally` duy nhất sẵn có).
  - [ ] Cập nhật `src/lib/features/chat/draftConversation.test.ts:29-53` dùng deferred `Promise` gate.
  - [ ] Cập nhật `src/lib/features/novelcrafter/storySyncCoordinator.test.ts:58-74` dùng deferred `Promise` gate.
- [ ] **Bước 4 — Khóa 4 `Set` export sang `ReadonlySet<string>` & bổ sung co-located tests**:
  - [ ] Chú thích kiểu `ReadonlySet<string>` cho `BLOCKED_EXTENSIONS`, `BLOCKED_MIME_TYPES`, `GEMINI_NATIVE_MIME` tại `src/lib/features/files/fileValidation.ts:27,63,185`.
  - [ ] Chú thích kiểu `ReadonlySet<string>` cho `KNOWLEDGE_ALLOWED_EXTENSIONS` tại `src/lib/features/projects/knowledgeUploadHelpers.ts:13`.
  - [ ] Bổ sung runtime membership checks và non-executing compile-time guard `const _assertReadonly = () => { ... }; expect(typeof _assertReadonly).toBe("function");` (đúng theo code sketch ở Mục `6.3`, không gọi lúc chạy, không dùng `if (false)`) trong `src/lib/features/files/fileValidation.test.ts` và `src/lib/features/projects/knowledgeUploadHelpers.test.ts`.
- [ ] **Bước 5 — Siết chặt Architecture Fitness Ratchets (`AF-05 -> 0`, `AF-07 -> 0`)**:
  - [ ] Prune `ALLOWED_LIB_VALUE_CYCLES` (`tests/architecture/architectureRules.ts:90-93`) và `TIME_IN_TEST_BASELINE` (`tests/architecture/architectureRules.ts:138-143`) về `new Set()`.
  - [ ] Cập nhật `tests/architecture/fitness.test.ts` thêm `expect(ALLOWED_LIB_VALUE_CYCLES.size).toBe(0)` vào `TC-AF-05` và `expect(TIME_IN_TEST_BASELINE.size).toBe(0)` vào `TC-AF-07`.
- [ ] **Bước 6 — Cập nhật `CHANGELOG.md` (kèm archive rotation) & đồng bộ `docs/plans/INDEX.md`**:
  - [ ] Cắt bỏ dấu phân cách `---` tại `docs/CHANGELOG.md:149-151` cùng 3 mục `2026-12-17` cuối (`docs/CHANGELOG.md:152-177`) để không để lại `---` thừa cuối file; chèn nguyên văn 3 mục này lên đầu `docs/archive/CHANGELOG-legacy.md` kèm đúng 1 dấu `---` phân cách trước `docs/archive/CHANGELOG-legacy.md:8`; cập nhật dòng chú thích lưu trữ ở `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3` thành `từ ngày 2026-12-17 trở về trước`.
  - [ ] Thêm bản ghi `2026-12-21` Wave 1 lên đầu `docs/CHANGELOG.md` (xác nhận tổng kích thước `< 35,000` UTF-8 bytes và tổng heading = `222`).
  - [ ] Chạy `node scripts/sync-plans-index.mjs` để cập nhật `docs/plans/INDEX.md`.
- [ ] **Bước 7 — Chạy cổng kiểm chứng đầy đủ**:
  - [ ] Chạy toàn bộ test suite bị ảnh hưởng + `npm run verify` (`npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=222`).

#### Test Contract

| ID         | Bề mặt kiểm thử                                                                                                                                                                                                                                                                                                                                                                           | Đầu vào (Inputs)                                                                                                                                         | Đầu ra kỳ vọng (Outputs)                                                                                                                      | Biên & chế độ lỗi (Boundary / Failure Modes)                                                                                                                                                                                                         |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-W1-01` | `tests/architecture/fitness.test.ts` (`TC-AF-05`)                                                                                                                                                                                                                                                                                                                                         | Toàn bộ `src/lib/**` (không gồm `*.test.ts`)                                                                                                             | `auditLibCycleRatchet(SRC_ROOT)` trả về `violations: []`, `staleEntries: []`, và `ALLOWED_LIB_VALUE_CYCLES.size === 0`                        | Nếu bất kỳ module nào tạo chu trình value mới (2-node, 3-node, self-loop), `TC-AF-05` và `TC-AF-05-NP` bắt buộc fail.                                                                                                                                |
| `TC-W1-02` | `tests/architecture/fitness.test.ts` (`TC-AF-07`)                                                                                                                                                                                                                                                                                                                                         | Toàn bộ `*.test.ts(x)` dưới `src/` & `tests/` (trừ `tests/e2e/`)                                                                                         | `auditTimeInTestRatchet(REPO_ROOT)` trả về `violations: []`, `staleEntries: []`, và `TIME_IN_TEST_BASELINE.size === 0`                        | Nếu bất kỳ test Vitest nào gọi `setTimeout`/`setInterval` không kèm `useFakeTimers()`, `TC-AF-07` bắt buộc fail.                                                                                                                                     |
| `TC-W1-03` | `tests/architecture/fitness.test.ts` (`TC-AF-01..04`, `TC-AF-06`)                                                                                                                                                                                                                                                                                                                         | Toàn bộ `src/**`                                                                                                                                         | `violations: []`, `staleEntries: []`, `ALLOWED_CROSS_FEATURE_EDGES.size === 38`                                                               | Xác nhận di chuyển import sang `studioAccessPolicy` và `streamProviders.server`/`streamRouting.server` không tạo cạnh `AF-02` hay `AF-06` mới.                                                                                                       |
| `TC-W1-04` | Image Studio callers & tests (`modelCapabilities.test.ts`, `studioAccessPolicy.test.ts`, `generateImageValidation.server.test.ts`, `interactionsPayloadBuilder.test.ts`, `studioHelpers.test.ts`, `generate-image/route.test.ts`, `edit-image/route.test.ts`, `edit-image-multi/route.test.ts`, `StudioInspector.test.tsx`, `useStudioSettings.test.ts`, `studioActionExecution.test.ts`) | Các kịch bản phân quyền NB3/NB2, custom dimensions hợp lệ/lỗi, mode gating                                                                               | 100% pass, không thay đổi hành vi runtime                                                                                                     | Reject `width < 256`, `width > 8192`, tỷ lệ `> 8:1`, và mode không hỗ trợ custom dimensions.                                                                                                                                                         |
| `TC-W1-05` | Novelcrafter Strata tests (`novelcrafterStrataProvider.server.test.ts`, `novelcrafterStreamRunner.server.test.ts`, `streamProviders.server.test.ts`, `streamRouting.server.test.ts`, `collectNovelcrafterText.server.test.ts`, `workshopChat.server.test.ts`)                                                                                                                             | Stream chunks chứa `<think>`, offline `ECONNREFUSED`, disabled config, abort signal                                                                      | 100% pass; `streamStrataProvider` tiêu thụ chunks qua `consumeOpenAICompatibleChunks` từ `./streamProviders.server` và luôn `release()` queue | Khi upstream lỗi hoặc bị abort, queue slot vẫn được giải phóng trong `finally`.                                                                                                                                                                      |
| `TC-W1-06` | 4 Vitest files (`useChatStreamController.test.ts`, `strataQueue.test.ts`, `draftConversation.test.ts`, `storySyncCoordinator.test.ts`)                                                                                                                                                                                                                                                    | Unmount giữa stream (`CT-6C-01`), 3 job đồng thời (`TC-12/13`), 3 concurrent `ensureConversationId`, 2 concurrent `ensureStory`                          | 100% pass tức thì, zero real-timer sleep, số `expect()` giữ nguyên hoặc tăng, `newTry === oldTry`                                             | `useChatStreamController.test.ts` phải khôi phục `vi.useRealTimers()` trực tiếp sau `advanceTimersByTimeAsync(60)` và trong `afterEach` (không dùng `try/finally`) để không ảnh hưởng các test sau; `strataQueue` đảm bảo `maxObservedActive === 1`. |
| `TC-W1-07` | `fileValidation.test.ts` & `knowledgeUploadHelpers.test.ts`                                                                                                                                                                                                                                                                                                                               | Truy cập `.has()` và non-executing compile-time guard `_assertReadonly` chứa `// @ts-expect-error` cho `.add()`/`.delete()`/`.clear()` trên cả 4 hằng số | `tsc --noEmit`, `npm run lint`, và Vitest pass 100%; live `Set` singletons không bị mutate lúc chạy                                           | Nếu bất kỳ hằng số nào quay lại mutable `Set<string>`, `tsc --noEmit` fail ngay với lỗi `TS2578: Unused '@ts-expect-error' directive`; không vi phạm `no-constant-condition`, `no-unreachable`, hay `@typescript-eslint/no-unused-vars`.             |
| `TC-W1-08` | `docs/CHANGELOG.md` & `docs/archive/CHANGELOG-legacy.md`                                                                                                                                                                                                                                                                                                                                  | `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=222`                                                                                | Exit `0`, `CHANGELOG.md < 35,000` bytes, tổng headings = `222`, `INDEX.md` không link gãy                                                     | Nếu `CHANGELOG.md >= 35,000` bytes hoặc mất heading, `verify-docs.mjs` fail exit `1`.                                                                                                                                                                |

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

##### 1. Wiring Probes (Kiểm chứng nối dây & chạy thật)

- **Focused Vitest run (toàn bộ vùng ảnh hưởng)**:
  ```powershell
  npx vitest run --reporter=dot tests/architecture/fitness.test.ts src/lib/features/image-gen/modelCapabilities.test.ts src/lib/features/image-gen/studioAccessPolicy.test.ts src/lib/features/image-gen/generateImageValidation.server.test.ts src/lib/features/image-gen/interactionsPayloadBuilder.test.ts src/lib/features/image-gen/studioHelpers.test.ts src/app/api/generate-image/route.test.ts src/app/api/edit-image/route.test.ts src/app/api/edit-image-multi/route.test.ts src/app/features/image-gen/components/StudioInspector.test.tsx src/app/features/image-gen/components/hooks/useStudioSettings.test.ts src/app/features/image-gen/components/hooks/studioActionExecution.test.ts src/lib/features/novelcrafter/novelcrafterStrataProvider.server.test.ts src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts src/lib/features/novelcrafter/streamProviders.server.test.ts src/lib/features/novelcrafter/streamRouting.server.test.ts src/lib/features/novelcrafter/collectNovelcrafterText.server.test.ts src/lib/features/novelcrafter/workshopChat.server.test.ts src/app/features/chat/components/hooks/useChatStreamController.test.ts src/lib/core/strataQueue.test.ts src/lib/features/chat/draftConversation.test.ts src/lib/features/novelcrafter/storySyncCoordinator.test.ts src/lib/features/files/fileValidation.test.ts src/lib/features/files/fileUploadHelpers.test.ts src/lib/features/projects/knowledgeUploadHelpers.test.ts
  ```
- **Full Verification Gate (PowerShell 5.1)**:
  ```powershell
  npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=222
  ```

##### 2. Negative Probes (Kiểm chứng phủ định — chống sót caller / rò timer / rò mutable)

- **NP-1 (Zero caller sót của 5 re-export từ `modelCapabilities`)**:
  ```powershell
  git grep -n -E "coerceStudioSettingsForAccess|evaluateImageStudioAccess|getDisabledAspectRatios|isModeSupportsCustomDimensions|validateCustomDimensions" -- src/lib/features/image-gen/modelCapabilities.ts
  ```
  Kỳ vọng: exit `1` (0 kết quả).
- **NP-2 (Zero import ngược từ `novelcrafterStreamRunner.server` trong `novelcrafterStrataProvider.server`)**:
  ```powershell
  git grep -n "novelcrafterStreamRunner" -- src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts
  ```
  Kỳ vọng: exit `1` (0 kết quả).
- **NP-3 (Zero `setTimeout`/`setInterval` thật còn sót trong 4 file test)**:
  ```powershell
  git grep -n -E "setTimeout|setInterval" -- src/app/features/chat/components/hooks/useChatStreamController.test.ts src/lib/core/strataQueue.test.ts src/lib/features/chat/draftConversation.test.ts src/lib/features/novelcrafter/storySyncCoordinator.test.ts
  ```
  Kỳ vọng: chỉ khớp duy nhất literal `"setTimeout"` trong `toFake: ["setTimeout", "clearTimeout"]` tại `useChatStreamController.test.ts` (zero lời gọi hàm timer thật; `TC-AF-07` trả `violations: []`, `staleEntries: []`).
- **NP-4 (Compile-time mutability rejection & zero runtime mutation)**:
  - 6 chỉ thị `// @ts-expect-error` bọc trong hàm không gọi `_assertReadonly` tại `fileValidation.test.ts` và `knowledgeUploadHelpers.test.ts` phải pass đồng thời `npm run type-check`, `npm run lint`, và Vitest (chứng minh TypeScript từ chối `.add()`, `.delete()`, `.clear()` trên cả 4 `ReadonlySet<string>` mà không làm thay đổi singleton `Set` lúc chạy).
- **NP-5 (CHANGELOG byte cap)**:
  - `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=222` phải in `PASS: CHANGELOG.md size is strictly under 35,000 bytes.` và `PASS: Total headings count matches expected (222 == 222).`.

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa (Adversarial Timelines & Technical Controls)

| #      | Kịch bản lỗi đối kháng (Adversarial Timeline)                                                                                                                                                                                                                                                                                                                                                 | Mức độ     | Biện pháp kiểm soát kỹ thuật (Technical Control)                                                                                                                                                                                                                                                                                                                                                     |
| :----- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1** | `useChatStreamController.test.ts` bật `vi.useFakeTimers()` quá sớm (trước `waitFor()`) hoặc giả lập cả `requestAnimationFrame`/`setInterval` → `waitFor()` bị treo timeout 5s hoặc `unmount()` không hủy được real RAF/interval từ `useTypewriterBuffer`/`useThinkingStats`, hoặc assertion lỗi làm rò fake timers sang các test sau, hoặc thêm `try/finally` kích hoạt Test Integrity Guard. | **High**   | Chỉ gọi `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` **sau** `await waitFor(...)` và **ngay trước** `unmount()`; xả microtask bằng `await vi.advanceTimersByTimeAsync(0)` trước khi gọi `await vi.advanceTimersByTimeAsync(60)`; gọi `vi.useRealTimers()` trực tiếp và khai báo `afterEach(() => { vi.useRealTimers(); })` ngay dưới `beforeEach` (giữ `newTry === oldTry === 0`). |
| **R2** | `strataQueue.test.ts` dùng deferred gate bị deadlock nếu `gates[0]` được resolve trước khi `runJob(1)` vào `try` hoặc nếu `started[1]` bị await trước khi `gates[0]` giải phóng.                                                                                                                                                                                                              | **Medium** | Tách rõ 2 mảng độc lập `started[0..2]` (kích hoạt sau khi `acquire()` thành công và trước `await gate`) và `gates[0..2]` (chỉ giải phóng sau khi `await started[i].promise` đã pass), đảm bảo tiến trình FIFO đơn điệu không thể deadlock.                                                                                                                                                           |
| **R3** | Sót một caller động hoặc re-export gián tiếp của 5 hàm `modelCapabilities` làm hỏng build runtime hoặc tạo cạnh `AF-06` mới.                                                                                                                                                                                                                                                                  | **Medium** | Đã xác minh toàn repo qua `git grep` (11 caller, 0 dynamic import, 0 `vi.mock`), `npm run type-check` sẽ bắt mọi import gãy, và `TC-AF-05`/`TC-AF-06` kiểm tra AST trực tiếp toàn bộ `src/lib/**`.                                                                                                                                                                                                   |
| **R4** | Chỉnh sửa `docs/CHANGELOG.md` mà không xoay vòng lưu trữ sẽ vượt ngưỡng `35,000` UTF-8 bytes (`34,420 + ~1,000 > 35,000`), làm `npm run verify` fail.                                                                                                                                                                                                                                         | **High**   | Đã đo thực tế (`34,420` bytes) và lên kế hoạch xoay vòng chính xác 3 mục `2026-12-17` cuối sang `docs/archive/CHANGELOG-legacy.md` (`~28,500` bytes sau khi thêm Wave 1), kiểm chứng bằng `--expected-headings=222`.                                                                                                                                                                                 |
| **R5** | Chỉnh sửa 4 file test bị hook Test Integrity Guard (`.agents/scripts/code-freeze-guard.js:438-442`) đánh dấu là "yếu hóa assertion" hoặc "adds try/catch block", hoặc probe `@ts-expect-error` vô tình mutate live `Set` singleton lúc chạy.                                                                                                                                                  | **Medium** | Giữ nguyên 100% các lệnh `expect()` gốc và chỉ **bổ sung** assertion chặt hơn; giữ `newTry === oldTry` ở mọi file test (dùng `afterEach` thay vì thêm `try/finally` trong `useChatStreamController.test.ts`); bọc toàn bộ `@ts-expect-error` mutation probe trong hàm mũi tên không gọi `_assertReadonly` (không dùng `if (false)`).                                                                 |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Revision Audited**: 1
- **Pre-Check (`verify-plan.mjs`)**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-wave-1-quick-wins.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`generateImageValidation.server.ts`, `novelcrafterStrataProvider.server.ts`).
- **Docs Pre-Check (`verify-docs.mjs`)**: `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS`, xác nhận `docs/CHANGELOG.md` hiện có `34,420` UTF-8 bytes (`21` headings hiện hành + `200` headings legacy = `221` tổng).
- **Prior Findings Check**: N/A (Audit Run 1).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| :-- | :--------------- | :-------- | :------------------------------------------------------------------------- | :--------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `.agents/scripts/code-freeze-guard.js:438-442`                             | `[SRC]`, `[CMD]` | Kế hoạch yêu cầu bọc `CT-6C-01 (#10)` trong `src/app/features/chat/components/hooks/useChatStreamController.test.ts` bằng `try { ... } finally { vi.useRealTimers(); }` (`plan:156,218-229,241,276,303,344`) và giả định ở `R5` (`plan:348`) rằng không kích hoạt Test Integrity Guard. Tuy nhiên `[SRC]` `.agents/scripts/code-freeze-guard.js:438-442` đếm mọi `/\btry\s*\{/g` (`newTry > oldTry`) và phát tín hiệu `"adds try/catch block"`, khiến Gate 6 (`.agents/scripts/code-freeze-guard.js:804-824`) **luôn** chặn bằng `force_ask` ngay cả khi file đã khai báo trong plan duyệt. `[CMD]` `git grep` xác nhận `useChatStreamController.test.ts` hiện có `0` khối `try {` và `0` `afterEach`. **Bắt buộc sửa**: bỏ `try/finally`, import `afterEach` từ `"vitest"` ở dòng `2`, thêm `afterEach(() => { vi.useRealTimers(); });` ngay dưới `beforeEach` (dòng `32`), và gọi `vi.useRealTimers()` trực tiếp sau `await vi.advanceTimersByTimeAsync(60);` trong test — đảm bảo không rò fake timer khi assertion fail đồng thời giữ `newTry === oldTry === 0`.                                                                                                                                                                                                                                              |
| 2   | `DEFECT`         | `[MAJOR]` | `src/lib/features/files/fileValidation.ts:27`                              | `[SRC]`, `[ADV]` | Kế hoạch yêu cầu thêm 4 chỉ thị `// @ts-expect-error` cho `.add()`, `.delete()`, `.clear()` trên 4 `ReadonlySet<string>` (`fileValidation.ts:27,63,185`, `knowledgeUploadHelpers.ts:13`) trong `fileValidation.test.ts` và `knowledgeUploadHelpers.test.ts` (`plan:163,165,283,304,336`) nhưng **thiếu hoàn toàn design sketch chống thực thi lúc chạy (non-execution guard)**. `[ADV]` Vì `ReadonlySet<string>` chỉ là compile-time và cả 4 biến vẫn là mutable `new Set([...])` ở runtime, nếu executor viết `BLOCKED_EXTENSIONS.add(...)`/`.delete(...)`/`.clear()` trực tiếp trong thân `it(...)`, test sẽ **mutate live singleton `Set`** trong bộ nhớ worker Vitest (làm ô nhiễm các test bảo mật chạy sau). Nếu bọc bằng `if (false)` sẽ fail `npm run lint` do `no-constant-condition: "error"` (`js.configs.recommended`, `eslint.config.mjs:9`) và `"no-unreachable": "warn"` (`eslint.config.mjs:100`); nếu khai báo hàm không có tiền tố `_` sẽ fail `@typescript-eslint/no-unused-vars` (`eslint.config.mjs:59-66`). **Bắt buộc sửa**: bổ sung code sketch ở Mục `6.3` (và cập nhật Bước `4` / `TC-W1-07`) bọc các dòng `// @ts-expect-error` trong hàm mũi tên **không được gọi** có tiền tố `_` (ví dụ `const _assertReadonly = () => { ... }; expect(typeof _assertReadonly).toBe("function");`). |
| 3   | `DEFECT`         | `[MINOR]` | `docs/CHANGELOG.md:149-151`                                                | `[SRC]`          | Kế hoạch chỉ định di chuyển `docs/CHANGELOG.md:152-177` sang `docs/archive/CHANGELOG-legacy.md` nhưng chưa ghi rõ cần xóa luôn dấu phân cách `---` ở dòng `149-151` (tránh để lại `---` thừa ở cuối `CHANGELOG.md`) và chèn đúng 1 dấu `---` phân cách giữa bản ghi mới chuyển (dòng `177`) với mục `## 2026-12-17: App Audit Wave 3` (`docs/archive/CHANGELOG-legacy.md:8`), đồng thời cập nhật dòng chú thích ngày (`CHANGELOG.md:7`, `CHANGELOG-legacy.md:3`) thành `từ ngày 2026-12-17 trở về trước`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:264-270`                  | `[SRC]`, `[CMD]` | Đã quét độc lập toàn repo (`src/`, `tests/`, `scripts/`): chính xác **11 caller** đang import 5 hàm policy từ `modelCapabilities.ts`, `0` dynamic `import()`, `0` `vi.mock()`, `0` caller đã có sẵn import từ `studioAccessPolicy` (an toàn trước `no-duplicate-imports` tại `eslint.config.mjs:52`). `studioAccessPolicy.ts:1-26` không phải `*.server.ts` (`AF-02` sạch), và `galleryFilters.ts:1` / `galleryMapper.ts:11` giữ nguyên import từ `modelCapabilities.ts` (`AF-06` giữ nguyên `38` cạnh).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts:19-22` | `[SRC]`, `[CMD]` | Đã kiểm tra trực tiếp `streamProviders.server.ts:1-29,190`, `streamRouting.server.ts:1-34`, `promptBuilder.ts:4-30`, và 4 test liên quan: đồ thị sau khi đổi import là DAG 1 chiều trong cùng feature `novelcrafter` (`0` cycle mới, `0` cạnh `AF-06` mới, `0` phá vỡ `vi.mock`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 6   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/strataQueue.test.ts:18-30`                                   | `[SRC]`, `[ADV]` | Đã kiểm tra `strataQueue.ts:92-146` và `strataQueue.test.ts:20-29`: `strataQueue.test.ts` đã có sẵn `1` khối `try { ... } finally { release(); }`, nên tái sử dụng khối này giữ `newTry === oldTry === 1` (`0` tín hiệu Test Integrity Guard), và `queue.acquire()` đẩy `waiters` đồng bộ trước khi `started[0].promise` giải quyết nên `queue.snapshot()` chắc chắn là `{ active: 1, pending: 2 }`. Xác nhận `draftConversation.ts:33,75` (`isCreating()`) và `storySyncCoordinator.ts:167-204` (`isCreatingStory()`) trả `true` đồng bộ ngay trong cuộc gọi đầu.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

#### Mental Simulation & Adversarial Summary

| Kịch bản                          | Trạng thái | Bằng chứng       | Phân tích                                                                                                                                                                                                                                                                                                                                                                                                        |
| :-------------------------------- | :--------- | :--------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S1: Build & Type-Check**        | `FAIL`     | `[SRC]`, `[ADV]` | Import migration (Cycle 1 & 2) và ratchet pruning (`ALLOWED_LIB_VALUE_CYCLES`, `TIME_IN_TEST_BASELINE`) sạch lỗi type/ESLint (`TC-AF-05-NP`/`07-NP` dùng synthetic `Set`, không phụ thuộc baseline). Tuy nhiên thiếu code sketch non-executing cho `@ts-expect-error` có thể gây lỗi ESLint (`no-constant-condition` / `no-unused-vars`) hoặc mutate runtime (Finding `#2`).                                     |
| **S2: Lifecycle & Timer Cleanup** | `FAIL`     | `[SRC]`, `[CMD]` | `useChatStreamController.test.ts` bật `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` sau `waitFor()` và xả microtask `advanceTimersByTimeAsync(0)` trước `advanceTimersByTimeAsync(60)` khớp luồng `useChatStreamExecution.ts:260-264`, nhưng dùng `try/finally` kích hoạt Test Integrity Guard `adds try/catch block` (Finding `#1`). Cần thay bằng `afterEach(() => { vi.useRealTimers(); })`. |
| **S3: Database & Migrations**     | `N/A`      | `[SRC]`          | Không chỉnh sửa schema, SQL migration hay RLS policy.                                                                                                                                                                                                                                                                                                                                                            |
| **S4: State & Concurrency**       | `PASS`     | `[SRC]`, `[ADV]` | Deferred `Promise` gates trong `strataQueue.test.ts`, `draftConversation.test.ts`, `storySyncCoordinator.test.ts` bảo đảm FIFO đơn điệu, không deadlock, và bảo toàn/tăng cường `expect()`.                                                                                                                                                                                                                      |
| **S5: Security & Boundaries**     | `PASS`     | `[SRC]`, `[CMD]` | Giữ nguyên `maxDuration = 300`, auth & Zod validation trên 3 API route ảnh (`generate-image`, `edit-image`, `edit-image-multi`); giữ nguyên ranh giới `AF-01..AF-04` và `AF-06`; `ReadonlySet<string>` tăng cường khóa compile-time cho 4 tập bảo mật upload (cần sửa Finding `#2` để không mutate runtime trong test).                                                                                          |
| **S6: Governance & Docs Caps**    | `PASS`     | `[CMD]`, `[SRC]` | Không chỉnh sửa `.agents/**` hay `**/AGENTS.md`. Xoay vòng 3 mục `2026-12-17` kéo `docs/CHANGELOG.md` từ `34,420` xuống `~28,500` bytes (`< 35,000` bytes) và giữ tổng `222` headings (cần lưu ý dấu `---` tại Finding `#3`).                                                                                                                                                                                    |

**Tổng kết Audit Run 1**: `0` `[BLOCKER]`, **`2` `[MAJOR]`** (`#1`, `#2`), `1` `[MINOR]` (`#3`). Yêu cầu `@planner` cập nhật Revision 2 xử lý triệt để Finding `#1` và `#2` (khuyến nghị xử lý luôn `#3`) trước khi duyệt tiếp sang vòng Independent Critic Pass.

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Revision Audited**: 2
- **Pre-Check (`verify-plan.mjs`)**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-wave-1-quick-wins.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`generateImageValidation.server.ts`, `novelcrafterStrataProvider.server.ts`).
- **Prior Findings Check (từ Audit Run 1)**:
  - Finding `#1` (`[MAJOR]` — `useChatStreamController.test.ts` `try/finally` kích hoạt Test Integrity Guard): **`ĐÃ SỬA`** — Toàn bộ các mục `3`, `5C`, `6.2`, `Bước 3`, `TC-W1-06`, `R1`, `R5` đã bỏ `try/finally`, chuyển sang `afterEach(() => { vi.useRealTimers(); })` ngay dưới `beforeEach` (`line 32`) kết hợp gọi trực tiếp `vi.useRealTimers()` sau `advanceTimersByTimeAsync(60)` (`newTry === oldTry === 0`).
  - Finding `#2` (`[MAJOR]` — Thiếu non-executing wrapper cho `@ts-expect-error` trên 4 `ReadonlySet<string>`): **`ĐÃ SỬA`** — Mục `6.3` (`plan:268-306`) và các mục `5D`, `Bước 4`, `TC-W1-07`, `NP-4`, `R5` đã bổ sung code sketch đầy đủ bọc 6 chỉ thị `// @ts-expect-error` trong hàm mũi tên không bao giờ gọi `_assertReadonly` kèm `expect(typeof _assertReadonly).toBe("function")`.
  - Finding `#3` (`[MINOR]` — Dấu phân cách `---` & chú thích ngày khi xoay vòng `CHANGELOG.md`): **`ĐÃ SỬA`** — Mục `1`, `5F`, `Bước 6` đã chỉ định rõ cắt `docs/CHANGELOG.md:149-151`, chèn đúng 1 dấu `---` trước `docs/archive/CHANGELOG-legacy.md:8`, và cập nhật chú thích ngày tại `docs/CHANGELOG.md:7`, `docs/archive/CHANGELOG-legacy.md:3`.

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                      | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| :-- | :--------------- | :-------- | :------------------------------------------------------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/app/features/chat/components/hooks/useChatStreamController.test.ts:2,30-32` | `[SRC]`, `[CMD]` | Xác minh rằng thêm `afterEach(() => { vi.useRealTimers(); });` không ảnh hưởng 2,300+ dòng test còn lại trong `useChatStreamController.test.ts`: `[CMD]` `git grep` xác nhận file hiện không có `afterEach` hay `useFakeTimers` nào khác (`vi.useRealTimers()` trên real clock là no-op idempotent trong Vitest 4), đồng thời giữ `newTry === oldTry === 0` (`assessTestIntegrity` tại `.agents/scripts/code-freeze-guard.js:372-445` trả về `signals: []`).                                                                                                                                                         |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/files/fileValidation.ts:27,63,185`                             | `[SRC]`, `[ADV]` | Xác minh mẫu `_assertReadonly` ở Mục `6.3` so với live source (`fileValidation.ts:29,64,204`, `knowledgeUploadHelpers.ts:13-34`) và `eslint.config.mjs:9,59-66,100`: toàn bộ literal kiểm tra membership (`"exe"`, `"application/x-msdownload"`, `"application/pdf"`, `"md"`) tồn tại chính xác; hàm `_assertReadonly` không bao giờ được gọi nên `0` runtime mutation trên 4 live singleton `Set`; không dùng `if (false)` nên sạch `no-constant-condition` / `no-unreachable`; vừa có tiền tố `_` vừa được đọc qua `expect(typeof _assertReadonly).toBe("function")` nên sạch `@typescript-eslint/no-unused-vars`. |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `docs/CHANGELOG.md:7,149-177`                                                    | `[SRC]`, `[CMD]` | Xác minh định dạng xoay vòng lưu trữ với `docs/archive/CHANGELOG-legacy.md:3,8` và `scripts/verify-docs.mjs:544-576`: cắt `lines 149-177` loại bỏ sạch dấu `---` cuối, chèn `---` duy nhất trước `CHANGELOG-legacy.md:8` bảo toàn đúng `19 + 203 = 222` headings `## ` và kéo `CHANGELOG.md` về `~28,500` UTF-8 bytes (`< 35,000`).                                                                                                                                                                                                                                                                                  |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `tests/architecture/fitness.test.ts:128-132,294-298`                             | `[SRC]`          | Xác minh bổ sung `expect(ALLOWED_LIB_VALUE_CYCLES.size).toBe(0)` và `expect(TIME_IN_TEST_BASELINE.size).toBe(0)` không xung đột với `TC-AF-05-NP` (`fitness.test.ts:134-191`) và `TC-AF-07-NP` (`fitness.test.ts:300-341`) vì các negative probe đều tự tạo `Set` giả lập độc lập với hằng số baseline.                                                                                                                                                                                                                                                                                                              |

#### Mental Simulation & Adversarial Summary

| Kịch bản                          | Trạng thái | Bằng chứng       | Phân tích                                                                                                                                                                                                                                                                                                                                                |
| :-------------------------------- | :--------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S1: Build & Type-Check**        | `PASS`     | `[SRC]`, `[CMD]` | Di chuyển import 11 caller (`image-gen`) + 1 server module (`novelcrafter`), khóa `ReadonlySet<string>`, và non-executing `_assertReadonly` đều sạch `tsc --noEmit` và `eslint.config.mjs` (`0` duplicate imports, `0` unused vars, `0` unreachable/constant condition).                                                                                 |
| **S2: Lifecycle & Timer Cleanup** | `PASS`     | `[SRC]`, `[CMD]` | `useChatStreamController.test.ts` bật `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` sau `waitFor()`, xả microtask `advanceTimersByTimeAsync(0)` trước `advanceTimersByTimeAsync(60)`, và dọn sạch bằng `vi.useRealTimers()` trực tiếp + `afterEach(() => { vi.useRealTimers(); })` (`0` timer leak, `0` tín hiệu Test Integrity Guard). |
| **S3: Database & Migrations**     | `N/A`      | `[SRC]`          | Không thay đổi schema, SQL migration hay RLS policy.                                                                                                                                                                                                                                                                                                     |
| **S4: State & Concurrency**       | `PASS`     | `[SRC]`, `[ADV]` | Deferred `Promise` gates ở `strataQueue.test.ts` (giữ nguyên khối `try/finally` sẵn có), `draftConversation.test.ts`, và `storySyncCoordinator.test.ts` xác định 100%, không deadlock, và bảo toàn/tăng cường `expect()`.                                                                                                                                |
| **S5: Security & Boundaries**     | `PASS`     | `[SRC]`, `[CMD]` | Bảo toàn `maxDuration = 300`, auth & Zod validation trên 3 route ảnh; giữ nguyên ranh giới `AF-01..AF-04` và `AF-06` (`38` cạnh); 4 `ReadonlySet<string>` khóa compile-time an toàn và `0` runtime mutation trong test.                                                                                                                                  |
| **S6: Governance & Docs Caps**    | `PASS`     | `[CMD]`, `[SRC]` | Không chạm `.agents/**` hay `**/AGENTS.md`; `docs/CHANGELOG.md` sau xoay vòng còn `~28,500` bytes (`< 35,000`), tổng `222` headings và phân cách `---` sạch.                                                                                                                                                                                             |

**Tổng kết Audit Run 2**: `0` `[BLOCKER]`, `0` `[MAJOR]`, `0` `[MINOR]` mở. Do kế hoạch có `CRITIC_REQUIRED yes` (`generateImageValidation.server.ts`, `novelcrafterStrataProvider.server.ts`), chuyển trạng thái sang **`Awaiting Critic`** để thực thi **Independent Critic Pass** độc lập không lịch sử.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Revision Audited**: 2 (Fresh Zero-History Independent Critic Pass)
- **Pre-Check (`verify-plan.mjs`)**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-wave-1-quick-wins.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (`src/lib/features/image-gen/generateImageValidation.server.ts`, `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts`).
- **Docs & Fitness Baseline Pre-Check**: `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`docs/CHANGELOG.md` = `34,420` UTF-8 bytes, `21` headings + `200` legacy = `221` tổng); `[CMD]` `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → `8/8 passed`.
- **Prior Findings Check**: Toàn bộ `2` `[MAJOR]` và `1` `[MINOR]` từ Audit Run 1 đều đã được xử lý triệt để ở Revision 2 (`ĐÃ SỬA`), và kiểm chứng độc lập không phát hiện lỗi mới.

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                      | Bằng chứng       | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| :-- | :--------------- | :-------- | :------------------------------------------------------------------------------- | :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:264-270`                        | `[SRC]`, `[CMD]` | Xác minh độc lập toàn bộ `26/26` file `[MODIFY]` tồn tại trên đĩa (`Missing: 0`) và `git grep` toàn repo (`src/`, `tests/`, `scripts/`) chỉ ra chính xác `11` caller của 5 re-export `studioAccessPolicy` (tất cả đều nằm trong danh sách `[MODIFY]`). Kiểm tra chéo xác nhận `0` caller đang có sẵn import từ `studioAccessPolicy` (`git grep` exit `1` → sạch `no-duplicate-imports` tại `eslint.config.mjs:52`), và `src/lib/features/image-gen/studioAccessPolicy.ts:1-26` không import `*.server.ts` (`AF-02` sạch, `AF-06` giữ nguyên `38` cạnh).                                                                                                                                                                                                                  |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts:19-22`       | `[SRC]`, `[CMD]` | Kiểm tra trực tiếp đồ thị bắc cầu qua `streamProviders.server.ts:1-29,190`, `streamRouting.server.ts:1-34`, `promptBuilder.ts:4-31`, và `git grep` toàn bộ `src/lib/` cho `novelcrafterStrataProvider`/`collectNovelcrafterText`/`workshopChat`: tách import sang `./streamProviders.server` và `./streamRouting.server` tạo DAG 1 chiều sạch (`0` cycle mới, `0` duplicate import, `0` cạnh `AF-06` mới).                                                                                                                                                                                                                                                                                                                                                               |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/app/features/chat/components/hooks/useChatStreamController.test.ts:497-513` | `[SRC]`, `[ADV]` | Truy vết từng bước luồng `unmount()` → `capturedSignal` `"abort"` (`useChatStreamController.test.ts:470`) → `stopTypewriter(true)` (`useTypewriterBuffer.ts:44-59`) → `setTimeout(resolve, 30)` (`useChatStreamExecution.ts:263`): bật `vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })` sau `waitFor()`, xả microtask qua `advanceTimersByTimeAsync(0)` rồi `advanceTimersByTimeAsync(60)`, và dọn sạch bằng `vi.useRealTimers()` + `afterEach(() => { vi.useRealTimers(); })` không gây treo `waitFor()`, không phá `cancelAnimationFrame`/`clearInterval` (`useThinkingStats.ts:70-82`), và vượt sạch cả `AF-07` (`architectureRules.ts:917-975`) lẫn `assessTestIntegrity` (`.agents/scripts/code-freeze-guard.js:372-445`, `newTry === oldTry === 0`). |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/strataQueue.test.ts:12-37`                                         | `[SRC]`, `[ADV]` | Xác minh `strataQueue.ts:84-153`, `draftConversation.ts:47-75`, và `storySyncCoordinator.ts:186-204`: cả 3 thực thể cập nhật trạng thái đồng bộ (`active`/`waiters`, `inFlightPromise`, `creatingStoryInFlight`) ngay trước điểm `await` đầu tiên, nên mô hình deferred `Promise` gates + `started` signals là hoàn toàn xác định, không race/deadlock, tăng số lượng `expect()`, và giữ nguyên `newTry === oldTry` (`1` ở `strataQueue.test.ts`, `0` ở 2 file còn lại).                                                                                                                                                                                                                                                                                                 |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/files/fileValidation.ts:27,63,185`                             | `[SRC]`, `[CMD]` | Xác minh `git grep` toàn bộ caller của 4 hằng số `Set` (`fileValidation.ts:27,63,185`, `knowledgeUploadHelpers.ts:13`) chỉ gọi `.has()` và `Array.from()`; `eslint.config.mjs:9,59-66,100` không bật `@typescript-eslint/ban-ts-comment` và cho phép biến tiền tố `_` (đồng thời đọc qua `expect(typeof _assertReadonly).toBe("function")`). Hàm `_assertReadonly` không bao giờ chạy nên `0` runtime mutation trên 4 singleton, và mọi literal membership (`"exe"`, `"application/x-msdownload"`, `"application/pdf"`, `"md"`) đều khớp nguồn thật.                                                                                                                                                                                                                     |
| 6   | `RISK_DISMISSED` | `[MINOR]` | `docs/CHANGELOG.md:149-177`                                                      | `[SRC]`, `[CMD]` | Đo thực tế `docs/CHANGELOG.md` = `34,420` UTF-8 bytes (`21` headings, `L149=""`, `L150="---"`, `L151=""`, `L152-177` là 3 bản ghi `2026-12-17`). Cắt `L149-177` kéo file xuống `27,439` bytes (`~28,500` bytes sau khi thêm Wave 1 `< 35,000` bytes tại `scripts/verify-docs.mjs:558`), chèn đúng `1` dấu `---` trước `docs/archive/CHANGELOG-legacy.md:8` bảo toàn tổng `19 + 203 = 222` headings `## `.                                                                                                                                                                                                                                                                                                                                                                |

#### Mental Simulation & Adversarial Summary

| Kịch bản                          | Trạng thái | Bằng chứng       | Phân tích                                                                                                                                                                                                                                                                             |
| :-------------------------------- | :--------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **S1: Build & Type-Check**        | `PASS`     | `[SRC]`, `[CMD]` | Toàn bộ `11` caller `image-gen`, `novelcrafterStrataProvider.server.ts`, `4` hằng số `ReadonlySet<string>`, và probe `_assertReadonly` không phát sinh lỗi `tsc --noEmit` hay `eslint.config.mjs` (`0` duplicate imports, `0` unused vars, `0` unreachable code, `0` ban-ts-comment). |
| **S2: Lifecycle & Timer Cleanup** | `PASS`     | `[SRC]`, `[ADV]` | `useChatStreamController.test.ts` tách biệt rạch ròi real `waitFor()` với fake `setTimeout`/`clearTimeout`, xả microtask trước khi tua `60ms`, và khôi phục `vi.useRealTimers()` trực tiếp + trong `afterEach` (`0` leak, `0` Test Integrity signal).                                 |
| **S3: Database & Migrations**     | `N/A`      | `[SRC]`          | Không thay đổi schema, SQL migration hay RLS policy.                                                                                                                                                                                                                                  |
| **S4: State & Concurrency**       | `PASS`     | `[SRC]`, `[ADV]` | Deferred `Promise` gates ở `strataQueue.test.ts`, `draftConversation.test.ts`, và `storySyncCoordinator.test.ts` khớp chính xác thứ tự đồng bộ của `acquire()`/`ensureConversationId()`/`ensureStory()`, đảm bảo FIFO đơn điệu và `0` deadlock.                                       |
| **S5: Security & Boundaries**     | `PASS`     | `[SRC]`, `[CMD]` | Bảo toàn `maxDuration`, auth, Zod validation trên `3` API route ảnh; `AF-01..AF-04` và `AF-06` (`38` cạnh) bất biến; `ReadonlySet<string>` khóa compile-time an toàn mà không mutate live singletons trong test.                                                                      |
| **S6: Governance & Docs Caps**    | `PASS`     | `[CMD]`, `[SRC]` | Không sửa `.agents/**` hay `**/AGENTS.md`; xoay vòng `docs/CHANGELOG.md` giữ `< 35,000` bytes (`~28,500` bytes) và bảo toàn chính xác `222` headings `## `.                                                                                                                           |

**Tổng kết Audit Run 3 (Independent Critic Pass)**: `0` `[BLOCKER]`, `0` `[MAJOR]`, `0` `[MINOR]` mở. Đồng thuận phê duyệt (`CRITIC_VERDICT: AGREE`). Kế hoạch đạt chuẩn Tier 2 High-Risk để chuyển sang bước thực thi sau khi người dùng xác nhận.

[PLAN_APPROVED]
