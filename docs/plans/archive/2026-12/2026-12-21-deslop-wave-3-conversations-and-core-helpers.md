# Implementation Plan: Deslop Wave 3 — `conversations.ts` Modularization & Promote 5 Pure Shared Helpers to `src/lib/core/` (`AF-06`: `35 -> 25` Edges)

- **Date**: 2026-12-21
- **Risk Tier**: Tier 2 — High-Risk (modifies `*.server.ts` callers, `src/app/api/chat-stream/*`, core conversation persistence & multi-asset deletion, `src/lib/core/modelRegistry.ts`, and `tests/architecture/*`)
- **Status**: Completed
- **Revision**: 1
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Thực thi **Deslop Wave 3** để tách module `src/lib/features/chat/conversations.ts` (`1,180` dòng) thành một DAG 1 chiều gồm các module sâu, đơn trách nhiệm (`<= 500` dòng mỗi file) và nâng cấp cả 5 pure cross-feature helper đủ điều kiện xuống tầng `src/lib/core/`, qua đó cắt giảm **`10`** cạnh cross-feature trong `ALLOWED_CROSS_FEATURE_EDGES` (`35 -> 25` cạnh, giảm `28.6%`):

1. **Tách `src/lib/features/chat/conversations.ts` (`1,180` dòng → 4 module đơn trách nhiệm, mọi file `<= 500` dòng, zero cycle `AF-05`)**:
   - **`[NEW]` `src/lib/features/chat/conversationQueries.ts`** (~`275` dòng): Sở hữu toàn bộ kiểu dữ liệu đọc/ghi (`Conversation`, `ConversationRow`, `ConversationPayload`, `ListConversationsOptions`, `PaginatedConversations`), hằng số tương thích (`DEFAULT_MODEL`, `AVAILABLE_MODELS`), row mapper (`mapConversationRow`), các truy vấn đọc (`getConversationSafe`, `getConversation`, `listConversationsSafe`, `getUserConversations`, `getUserConversationsPaginated`), và các tenant ownership/access guards (`assertConversationOwner`, `assertGemAccessible`, `assertPersonaAccessible`, `assertProjectOwned`). Không import từ bất kỳ file `conversation*` nào khác.
   - **`[NEW]` `src/lib/features/chat/conversationMutations.ts`** (~`480` dòng): Sở hữu logic tạo mới kèm chống trùng lặp race-condition (`pendingCreates`, `saveConversation`, `doSaveConversation`), cập nhật nguyên tử & đơn trường (`ConversationUpdatePatch`, `updateConversation`, `setConversationGem`, `setConversationPersona`, `setConversationModel`, `setConversationProject`, `renameConversation`, `updateConversationTitle`, `setConversationAutoTitle`), và cập nhật hậu compare-commit (`touchConversationAfterCompareCommit`). Chỉ import 1 chiều xuống `./conversationQueries`.
   - **`[NEW]` `src/lib/features/chat/conversationBranching.ts`** (~`225` dòng): Sở hữu toàn bộ nghiệp vụ rẽ nhánh hội thoại (`branchConversation` cùng 2 helper nội bộ `resolveBranchTurnWindow` và `deriveBranchTitleAndPreview` để giữ mỗi hàm `<= 100` dòng theo chuẩn advisory). Bảo toàn 100% thứ tự truy vấn Supabase, giới hạn `MAX_BRANCH_MESSAGES = 500`, `.toReversed()`, batch insert `100` dòng, cờ `isContextOnly: true`, giải mã an toàn và xóa cache non-fatal. Chỉ import 1 chiều xuống `./conversationQueries`.
   - **`[MODIFY]` `src/lib/features/chat/conversations.ts`** (`1,180` → ~`155` dòng): Giữ nguyên `deleteConversation` (DB-first cascade + quét tham chiếu ảnh phân trang + gọi `deleteFilesByConversation` từ `fileService.server.ts`, giữ nguyên cạnh allow-list `tests/architecture/architectureRules.ts:94` và negative probe `tests/architecture/fitness.test.ts:248`) và re-export đầy đủ tất cả 23 symbol/type còn lại từ 3 submodule trên. Mọi caller bên ngoài (`src/app/api/**`, `livePromptBuilder.server.ts`, `storyPersistence.server.ts`, `conversations.test.ts`, các file `vi.mock`) giữ tương thích ngược 100% với **0 thay đổi**.
   - **Co-Located Unit Tests bắt buộc (`src/lib/AGENTS.md:20`)**: Tạo 3 bộ test độc lập cho 3 module `[NEW]` (`conversationQueries.test.ts`, `conversationMutations.test.ts`, `conversationBranching.test.ts`) và giữ nguyên 100% 26 test hiện có trong `src/lib/features/chat/conversations.test.ts` (không sửa file này, `expectDelta === 0`, `tryDelta === 0`).

2. **Đưa cả 5 pure cross-feature helper xuống `src/lib/core/` (`AF-06`: `35 -> 25` cạnh)**:
   - **`byokHelpers.ts` → `src/lib/core/byokHelpers.ts`** (`-3` cạnh `AF-06`): Thuần client/server, chỉ import `@/lib/utils/errors` (zero `src/lib/features/`, zero `*.server`). Di chuyển code + test, migrate toàn bộ 14 caller sang `@/lib/core/byokHelpers`, xóa bản cũ tại `src/lib/features/byok/byokHelpers.{ts,test.ts}`.
   - **`thinkTags.ts` → `src/lib/core/thinkTags.ts`** (`-2` cạnh `AF-06`): Zero import, thuần client/server. Di chuyển code + test, migrate toàn bộ 9 caller sang `@/lib/core/thinkTags`, xóa bản cũ tại `src/lib/features/chat/thinkTags.{ts,test.ts}`.
   - **`openUncensoredHelpers.ts` → `src/lib/core/openUncensoredHelpers.ts`** (`-3` cạnh `AF-06`): Hiện tại có đúng 1 `import type { ThinkingLevel }` từ `@/lib/features/chat/streamProtocolTypes` (`src/lib/features/chat/openUncensoredHelpers.ts:14`) vốn sẽ vi phạm `AF-03` nếu để nguyên. Giải pháp sạch: định nghĩa `export type ThinkingLevel = "off" | GeminiThinkingLevel;` ngay cạnh `GeminiThinkingLevel` tại `src/lib/core/modelRegistry.ts:13`, cho `src/lib/features/chat/streamProtocolTypes.ts:27-28` import & re-export lại (tương thích ngược 100%), và cho `src/lib/core/openUncensoredHelpers.ts` import `type ThinkingLevel` từ `./modelRegistry` (zero upward import → `AF-03` sạch 100%). Migrate toàn bộ 4 caller sang `@/lib/core/openUncensoredHelpers`, cập nhật đường dẫn tại `docs/security.md:96`, xóa bản cũ tại `src/lib/features/chat/openUncensoredHelpers.{ts,test.ts}`.
   - **`storageCleanup.ts` → `src/lib/core/storageCleanup.ts`** (`-1` cạnh `AF-06`): Chỉ import `type { SupabaseClient }` từ `@supabase/supabase-js` và `logger` từ `@/lib/utils/logger` (zero `src/lib/features/`, zero `*.server`, `SupabaseClient` được inject qua tham số). Di chuyển code + test, migrate 4 caller production + 1 `vi.mock` tại `src/lib/features/image-gen/studioPersistence.server.test.ts:12`, xóa bản cũ tại `src/lib/features/chat/storageCleanup.{ts,test.ts}`.
   - **`systemPromptBudget.ts` → `src/lib/core/systemPromptBudget.ts`** (`-1` cạnh `AF-06`): Chỉ import `@/lib/core/modelRegistry` và `@/lib/utils/constants` (zero `src/lib/features/`, zero `*.server`). Di chuyển code + test, migrate toàn bộ 2 caller sang `@/lib/core/systemPromptBudget`, cập nhật đường dẫn tại `docs/contracts.md:335`, xóa bản cũ tại `src/lib/features/chat/systemPromptBudget.{ts,test.ts}`.

3. **Siết chặt bộ kiểm thử kiến trúc & đồng bộ tài liệu**:
   - Cắt tỉa đúng 10 cạnh đã loại bỏ khỏi `ALLOWED_CROSS_FEATURE_EDGES` tại `tests/architecture/architectureRules.ts:93-129` (`35 -> 25`, `staleEntries === []`).
   - Cập nhật `TC-AF-06` tại `tests/architecture/fitness.test.ts:204` sang `expect(ALLOWED_CROSS_FEATURE_EDGES.size).toBe(25)` (`Loại C` — nâng cấp hợp đồng kiến trúc đã phê duyệt, giữ `expectDelta === 0` và `tryDelta === 0`).
   - Cập nhật `docs/CHANGELOG.md` (hiện `29,250` bytes, `224` total headings → sau Wave 3 dự kiến `~30,500` bytes `< 35,000` bytes, `225` total headings, không cần xoay vòng archive) và đồng bộ `docs/plans/INDEX.md`.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** tái cấu trúc các Zustand store (`usePromptStudioController.ts`, `useGemPersonaSync.ts`) hay bất kỳ UI component nào ngoài việc cập nhật đúng dòng `import` tại `SettingsModal.tsx`, `providers.tsx`, `useChatPartialPersistence.ts`.
- **KHÔNG** thay đổi hành vi runtime, thứ tự câu lệnh Supabase SQL, cơ chế dọn dẹp Storage hai pha (`deleteConversation`), logic chống trùng lặp `pendingCreates`, hay hợp đồng JSON/SSE của API routes.
- **KHÔNG** đưa các domain orchestrator mang nghiệp vụ riêng của feature (`fileService.server.ts`, `storyPersistence.server.ts`, `personas.ts`, `gems.ts`, `modelCapabilities.ts`, `conversations.ts`, `messages.ts`) vào `src/lib/core/`.
- **KHÔNG** sửa `src/lib/utils/translations/{vi,en}.ts`, CSS, hay giao diện người dùng (không cần chạy Playwright Visual QA Gate vì không có thay đổi visual/layout).
- **KHÔNG** sửa hay giảm số assertion trong `src/lib/features/chat/conversations.test.ts` (giữ nguyên 100% 26 test hiện hành như integration safety net cho facade `conversations.ts`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Cần Tham Chiếu (Pre-Work Reading)

- `.agents/rules/00-core.md` — Quy tắc TS strict (cấm `any`, cấm `console.log`), cấm lệnh git mutating, yêu cầu co-located unit tests, và ngưỡng dòng advisory.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 High-Risk (`@planner` ↔ `@reviewer` + Independent Critic Pass), Verification Gate PowerShell 5.1, và phân loại Test Failure Triage (`Loại A/B/C`).
- `.agents/rules/02-bilingual-writing.md` — Chuẩn viết kỹ thuật STE-lite song ngữ cho `docs/CHANGELOG.md` và kế hoạch triển khai.
- `src/lib/AGENTS.md` — 7 luật kiến trúc tự động `AF-01..AF-07`, yêu cầu `/blast-radius`, và quy tắc bắt buộc co-located `*.test.ts` (`src/lib/AGENTS.md:20`).
- `src/app/api/AGENTS.md` — Chuẩn route mỏng, `AppError`, và `maxDuration` khi cập nhật dòng import trong `src/app/api/**`.
- `src/components/AGENTS.md` — Ranh giới client boundary (`AF-02`) cho `SettingsModal.tsx`, `providers.tsx`, `useChatPartialPersistence.ts`.
- `src/lib/features/chat/conversations.ts:1-1180` & `src/lib/features/chat/conversations.test.ts:1-864` — Toàn bộ mã nguồn và 26 unit test hiện hành của module `conversations`.
- `src/lib/features/byok/byokHelpers.ts:1-80`, `src/lib/features/chat/thinkTags.ts:1-126`, `src/lib/features/chat/openUncensoredHelpers.ts:1-307`, `src/lib/features/chat/storageCleanup.ts:1-90`, `src/lib/features/chat/systemPromptBudget.ts:1-167` và 5 file `*.test.ts` tương ứng.
- `src/lib/core/modelRegistry.ts:1-100` & `src/lib/features/chat/streamProtocolTypes.ts:1-165` — Xác minh định nghĩa `GeminiThinkingLevel` và `ThinkingLevel`.
- `tests/architecture/architectureRules.ts:89-133,414-435,505-737` & `tests/architecture/fitness.test.ts:130-297` — AST verifier cho `AF-02`, `AF-03`, `AF-05`, `AF-06` (bao gồm probe `conversations.ts -> fileService.server.ts` tại dòng `245-251`).
- `.agents/scripts/code-freeze-guard.js:351-445,781-843` & `.agents/scripts/command-policy.js:500-609` — Kiểm soát `assessNewTestContent`, `assessTestIntegrity`, và danh sách lệnh allowlist.
- `scripts/verify-docs.mjs:545-575` & `scripts/verify-plan.mjs:431-471` — Quy tắc kiểm tra đường dẫn tài liệu, trần `35,000` bytes của `docs/CHANGELOG.md`, và xác thực file `[NEW]`/`[MODIFY]`/`[DELETE]`.

#### Skills Loaded & Applied

- **`vikini-investigate` (`.agents/skills/vikini-investigate/SKILL.md`, Mode 4 `/blast-radius`)**: Đã chạy `git grep` đầy đủ trên `src/`, `tests/`, `scripts/`, `.agents/`, và `docs/` cho cả `conversations.ts` lẫn toàn bộ 5 helper (static imports, dynamic `import()`, `import("...").T`, `vi.mock(...)`, và tham chiếu tài liệu).
- **`api-patterns` (`.agents/skills/api-patterns/SKILL.md`)**: Xác nhận không làm thay đổi format response `{ success, data/error }` hoặc hành vi `AppError`/`redactAppError` tại 6 API route cập nhật đường dẫn import.
- **`streaming-patterns` (`.agents/skills/streaming-patterns/SKILL.md`)**: Xác nhận không làm thay đổi wire format SSE hoặc luồng `balanceThinkTags` / `createThinkTagStreamSplitter` / `composeSystemPromptWithBudget` tại `src/app/api/chat-stream/**`.

---

### 3. Assumptions & Cross-Task Dependencies

Mọi giả định dưới đây đã được chứng minh bằng `[SRC]` hoặc `[CMD]`:

1. **Tất cả 24 export của `src/lib/features/chat/conversations.ts` được bảo toàn 100% qua facade**:
   - `[CMD]` `git grep -n "^export " src/lib/features/chat/conversations.ts` xác nhận đúng 24 export tại các dòng `55, 56, 62, 137, 172, 195, 205, 293, 321, 490, 502, 576, 607, 639, 671, 702, 729, 840, 864, 871, 879, 894, 1095, 1120`.
   - `[CMD]` `git grep -n "chat/conversations\|\./conversations" -- src/ tests/` xác nhận toàn bộ 20+ caller (gồm API routes, `src/lib/features/live/livePromptBuilder.server.ts:5`, `src/lib/features/novelcrafter/storyPersistence.server.ts:6`, `src/lib/features/chat/conversationListHelpers.ts:1`, `src/types/chat.ts:9`, `tests/e2e/helpers/mock-chat.ts:2`, và 12 file `*.test.ts` dùng `vi.mock("@/lib/features/chat/conversations", ...)`) chỉ import qua đường dẫn công khai `conversations.ts` → giữ facade tại `conversations.ts` đạt **0 breaking change**.
   - `[SRC]` `tests/architecture/fitness.test.ts:245-251` test trực tiếp `checkCrossFeatureTangleViolations("src/lib/features/chat/conversations.ts", 'import { x } from "@/lib/features/files/fileService.server";')` đối chiếu với cạnh allow-list `tests/architecture/architectureRules.ts:94`. Giữ `deleteConversation` (hàm duy nhất gọi `deleteFilesByConversation`) ngay trong `conversations.ts` bảo toàn đồng thời `staleEntries === []` và `TC-AF-06-NP (d)` mà không phải đổi mục đích test.

2. **Tất cả 26 test hiện có trong `src/lib/features/chat/conversations.test.ts` vượt qua mà không cần sửa file test**:
   - `[SRC]` `src/lib/features/chat/conversations.test.ts:31-59` chỉ mock 5 module lõi (`@/lib/core/supabase.server`, `@/lib/features/files/fileService.server`, `@/lib/core/limits`, `@/lib/core/cache`, `@/lib/core/encryption`) và KHÔNG mock `./storageCleanup` (kiểm thử thực thi thật qua `mockStorageFrom`/`mockStorageRemove`). Vì Vitest hoist `vi.mock` toàn module graph, mọi submodule (`conversationQueries.ts`, `conversationMutations.ts`, `conversationBranching.ts`) và `@/lib/core/storageCleanup` đều nhận đúng mock đã cấu hình.

3. **Kiểm định `AF-02`, `AF-03`, `AF-05` cho từng ứng viên trong 5 pure helper (Quyết định rõ ràng cho cả 5)**:
   - **Ứng viên 1 — `byokHelpers.ts` (PROMOTE + DIRECT MIGRATE + DELETE OLD)**: `[SRC]` `src/lib/features/byok/byokHelpers.ts:4` chỉ import `@/lib/utils/errors` (zero `src/lib/features/`, zero `*.server`). Tổng cộng 14 caller, 0 `vi.mock`. Xóa bản cũ tại `src/lib/features/byok/byokHelpers.{ts,test.ts}` giữ lại `byokVault.server.{ts,test.ts}` sạch sẽ trong `src/lib/features/byok/`. Cắt **`3`** cạnh `AF-06` (`tests/architecture/architectureRules.ts:102,103,114`).
   - **Ứng viên 2 — `thinkTags.ts` (PROMOTE + DIRECT MIGRATE + DELETE OLD)**: `[SRC]` `src/lib/features/chat/thinkTags.ts:1-126` có **0** câu lệnh `import` (thuần 100%, client & server safe). Tổng cộng 9 caller, 0 `vi.mock`. Cắt **`2`** cạnh `AF-06` (`tests/architecture/architectureRules.ts:115,123`).
   - **Ứng viên 3 — `openUncensoredHelpers.ts` (PROMOTE + LIFT `ThinkingLevel` + DIRECT MIGRATE + DELETE OLD)**: `[SRC]` `src/lib/features/chat/openUncensoredHelpers.ts:5-14` import `openai` (type-only), `@/lib/core/modelRegistry`, `@/lib/utils/constants`, `@/lib/utils/errors`, và **`import type { ThinkingLevel } from "@/lib/features/chat/streamProtocolTypes"`** (dòng `14`). Vì `AF-03` (`tests/architecture/architectureRules.ts:415-435`) kiểm tra cả `import type`, cần nâng định nghĩa `ThinkingLevel = "off" | GeminiThinkingLevel` vào `src/lib/core/modelRegistry.ts` (ngay sau `GeminiThinkingLevel` tại dòng `13`) và cho `src/lib/features/chat/streamProtocolTypes.ts:27-28` import & re-export lại. Khi đó `src/lib/core/openUncensoredHelpers.ts` chỉ import từ `./modelRegistry`, `@/lib/utils/*`, và `openai` → **0 vi phạm `AF-03`**, **0 chu trình `AF-05`**, **0 `*.server` (`AF-02`)**. Tổng cộng chỉ 4 caller, 0 `vi.mock`. Cắt **`3`** cạnh `AF-06` (`tests/architecture/architectureRules.ts:119,122,127`).
   - **Ứng viên 4 — `storageCleanup.ts` (PROMOTE + DIRECT MIGRATE + DELETE OLD)**: `[SRC]` `src/lib/features/chat/storageCleanup.ts:1-2` chỉ import `type { SupabaseClient }` từ `@supabase/supabase-js` và `logger` từ `@/lib/utils/logger` (zero `src/lib/features/`, zero `*.server` — nhận `supabase` qua tham số). Tổng cộng 4 caller production + **1 `vi.mock`** tại `src/lib/features/image-gen/studioPersistence.server.test.ts:12` (bắt buộc cập nhật sang `vi.mock("@/lib/core/storageCleanup", ...)`). Cắt **`1`** cạnh `AF-06` (`tests/architecture/architectureRules.ts:106`).
   - **Ứng viên 5 — `systemPromptBudget.ts` (PROMOTE + DIRECT MIGRATE + DELETE OLD)**: `[SRC]` `src/lib/features/chat/systemPromptBudget.ts:3-4` chỉ import `@/lib/core/modelRegistry` và `@/lib/utils/constants` (zero `src/lib/features/`, zero `*.server`). Tổng cộng chỉ 2 caller, 0 `vi.mock`. Cắt **`1`** cạnh `AF-06` (`tests/architecture/architectureRules.ts:109`).
   - **Tổng kết `AF-06`**: `3 + 2 + 3 + 1 + 1 = 10` cạnh bị cắt → `ALLOWED_CROSS_FEATURE_EDGES` giảm chính xác từ **`35` → `25`** cạnh (`bidirectionalPairs` giữ `[]`, `staleEntries` giữ `[]`).

4. **Kiểm tra tài liệu sống (`verify-docs.mjs --strict-shorthand`) & ngân sách `docs/CHANGELOG.md`**:
   - `[CMD]` `git grep` trên toàn bộ `docs/` (loại trừ `archive/` và `plans/`) phát hiện đúng **2 đường dẫn đầy đủ** trỏ tới vị trí cũ của các helper được di chuyển: `docs/contracts.md:335` (`src/lib/features/chat/systemPromptBudget.ts`) và `docs/security.md:96` (`src/lib/features/chat/openUncensoredHelpers.ts`). Cập nhật cả 2 đường dẫn này đảm bảo `node scripts/verify-docs.mjs --strict-shorthand` trả `exit 0`. Các đường dẫn dạng tên file ngắn (`byokHelpers.ts`, `thinkTags.ts`, `openUncensoredHelpers.ts` tại `docs/architecture.md:28`, `docs/models.md:125`, `docs/security.md:208,210`) tự động phân giải tới `src/lib/core/*`.
   - `[CMD]` Kiểm tra trực tiếp bằng Node: `docs/CHANGELOG.md` hiện có **`29,250` bytes**, `19` headings (`docs/archive/CHANGELOG-legacy.md` có `205` headings, tổng `224`). Thêm mục Wave 3 (~`1,250` bytes) đưa `docs/CHANGELOG.md` lên `~30,500` bytes (dư `~4,500` bytes dưới trần `35,000` bytes tại `scripts/verify-docs.mjs:558`), không cần xoay vòng archive; tổng headings tăng lên **`225`**.

5. **Kiểm tra `code-freeze-guard.js` cho các file test `[NEW]`, `[MODIFY]`, `[DELETE]`**:
   - `[SRC]` `.agents/scripts/code-freeze-guard.js:781-815`:
     - 8 file test `[NEW]` (`conversationQueries.test.ts`, `conversationMutations.test.ts`, `conversationBranching.test.ts`, và 5 file `src/lib/core/*.test.ts`) đi qua `assessNewTestContent()` — không chứa `.skip`/`.only`/`.todo`/`xit`/`fit`/`.skipIf`/`.fails` → `signals === []` → tự động `allow` theo kế hoạch đã duyệt.
     - 4 file test `[MODIFY]` (`SettingsModal.test.tsx`, `byokStore.test.ts`, `studioPersistence.server.test.ts`, `tests/architecture/fitness.test.ts`) chỉ đổi đường dẫn import/mock hoặc hằng số `35 -> 25` → `expectDelta === 0`, `tryDelta === 0`, độ chặt matcher không đổi → `assessTestIntegrity()` trả `[]` → tự động `allow`.
     - 10 file `[DELETE]` (5 source cũ + 5 test cũ) đã được khai báo tường minh trong mục 5; bước xóa được thực thi gom trong 1 lệnh PowerShell `Remove-Item` có kiểm duyệt sau khi toàn bộ bản mới tại `src/lib/core/` đã tạo xong và migrate toàn bộ caller.

#### Bảng Phân Tích Blast Radius (Mode 4 `/blast-radius`)

| Caller                                                                                                                                                                     | `file:line`                                                                                                                                                                                                                                                                                                   | Tầng (1/2/3) | Cách tham chiếu                                | Usage Pattern                                                                                              | Compatible?                                                                                        |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------- | :--------------------------------------------- | :--------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| API routes & services dùng `conversations` (12 routes + `livePromptBuilder.server.ts` + `storyPersistence.server.ts` + `conversationListHelpers.ts` + `src/types/chat.ts`) | `src/app/api/conversations/route.ts:30`, `src/app/api/chat-stream/chatStreamCore.ts:46`, `src/lib/features/live/livePromptBuilder.server.ts:5`, `src/lib/features/novelcrafter/storyPersistence.server.ts:6`                                                                                                  | `1`–`2`      | `static import` & `import("...").Conversation` | Gọi tất cả 24 export qua `@/lib/features/chat/conversations`                                               | **Yes** — `conversations.ts` re-export đầy đủ 100% 24 symbol/type                                  |
| 12 test file mock `conversations` + `conversations.test.ts`                                                                                                                | `src/lib/features/chat/conversations.test.ts:16`, `src/app/api/conversations/route.test.ts:13`, `src/app/api/chat-stream/chatStreamCore.test.ts:92`                                                                                                                                                           | `1`–`2`      | `static import` & `mock` (`vi.mock`)           | Mock `@/lib/features/chat/conversations` hoặc gọi trực tiếp qua facade                                     | **Yes** — 0 thay đổi cần thiết; chạy lại toàn bộ để xác minh                                       |
| 14 caller của `byokHelpers` (5 API routes, 3 `.server.ts`, 2 UI `.tsx`, 1 store, `byokVault.server.ts`, 2 test)                                                            | `src/app/api/user/byok/route.ts:16`, `src/lib/features/byok/byokVault.server.ts:14`, `src/lib/features/image-gen/generateImageValidation.server.ts:9`, `src/lib/features/image-gen/nb3InteractionsService.server.ts:8`, `src/lib/features/live/liveTokenService.server.ts:10`, `src/lib/store/byokStore.ts:8` | `1`          | `static import`                                | Import helpers redaction/validation/masking/purge                                                          | **No (chủ đích migrate)** — Đổi specifier sang `@/lib/core/byokHelpers` ở cả 14 file               |
| 9 caller của `thinkTags` (5 stream engines, `useChatPartialPersistence.ts`, `messages.ts`, `strataContextFit.ts`, `streamProviders.server.ts`)                             | `src/app/api/chat-stream/streaming/openuncensored-stream.ts:13`, `src/lib/features/chat/messages.ts:6`, `src/lib/features/local-llm/strataContextFit.ts:1`, `src/lib/features/novelcrafter/streamProviders.server.ts:17`                                                                                      | `1`          | `static import`                                | Import `balanceThinkTags`, `stripThinkTags`, `createThinkTagStreamSplitter`                                | **No (chủ đích migrate)** — Đổi specifier sang `@/lib/core/thinkTags` ở cả 9 file                  |
| 4 caller của `openUncensoredHelpers`                                                                                                                                       | `src/app/api/chat-stream/streaming/openuncensored-stream.ts:8`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:4`, `src/lib/features/novelcrafter/streamProviders.server.ts:16`, `src/lib/features/novelcrafter/workshopChat.server.ts:5`                                                  | `1`          | `static import`                                | Import `buildOpenUncensoredRequestParams`, `extractOpenUncensoredReasoning`, `classifyOpenUncensoredError` | **No (chủ đích migrate)** — Đổi specifier sang `@/lib/core/openUncensoredHelpers` ở cả 4 file      |
| 4 production caller + 1 mocked test của `storageCleanup`                                                                                                                   | `src/app/api/gallery/[id]/route.ts:10`, `src/lib/features/chat/conversations.ts:20`, `src/lib/features/chat/messages.ts:7`, `src/lib/features/image-gen/studioStorageUpload.server.ts:2`, `src/lib/features/image-gen/studioPersistence.server.test.ts:12`                                                    | `1`–`2`      | `static import` & `mock` (`vi.mock`)           | Gọi hoặc mock `extractMessageImageStoragePaths` / `removeOwnedStoragePaths`                                | **No (chủ đích migrate)** — Đổi specifier & `vi.mock` sang `@/lib/core/storageCleanup` ở cả 5 file |
| 2 caller của `systemPromptBudget`                                                                                                                                          | `src/app/api/chat-stream/chatStreamCore.ts:50`, `src/lib/features/live/livePromptBuilder.server.ts:6`                                                                                                                                                                                                         | `1`          | `static import`                                | Import `composeSystemPromptWithBudget`, `resolveSystemPromptBudget`                                        | **No (chủ đích migrate)** — Đổi specifier sang `@/lib/core/systemPromptBudget` ở cả 2 file         |
| Callers của `ThinkingLevel` / `AutoRouteThinkingLevel` qua `streamProtocolTypes.ts`                                                                                        | `src/lib/features/chat/streamProtocolTypes.ts:27-28`, `src/app/api/chat-stream/streaming/types.ts:4`                                                                                                                                                                                                          | `1`–`2`      | `static import` (`import type`)                | Import `ThinkingLevel` / `AutoRouteThinkingLevel`                                                          | **Yes** — `streamProtocolTypes.ts` import & re-export từ `@/lib/core/modelRegistry`                |

- **Co-Located Tests Affected**: `src/lib/features/chat/conversations.test.ts`, `src/lib/features/chat/conversationQueries.test.ts` (`[NEW]`), `src/lib/features/chat/conversationMutations.test.ts` (`[NEW]`), `src/lib/features/chat/conversationBranching.test.ts` (`[NEW]`), `src/lib/core/byokHelpers.test.ts` (`[NEW]`), `src/lib/core/thinkTags.test.ts` (`[NEW]`), `src/lib/core/openUncensoredHelpers.test.ts` (`[NEW]`), `src/lib/core/storageCleanup.test.ts` (`[NEW]`), `src/lib/core/systemPromptBudget.test.ts` (`[NEW]`), `src/lib/core/modelRegistry.test.ts`, `src/lib/features/image-gen/studioPersistence.server.test.ts`, `src/lib/store/byokStore.test.ts`, `src/app/features/image-gen/components/SettingsModal.test.tsx`, `src/lib/features/byok/byokVault.server.test.ts`, `src/lib/features/chat/messages.test.ts`, `src/lib/features/live/livePromptBuilder.server.test.ts`, `src/lib/features/live/liveTokenService.server.test.ts`, `src/lib/features/local-llm/strataContextFit.test.ts`, `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts`, `src/lib/features/novelcrafter/workshopChat.server.test.ts`, `src/app/api/chat-stream/chatStreamCore.test.ts`, `src/app/api/conversations/route.test.ts`, `src/app/api/conversations/[id]/branch/route.test.ts`, `tests/architecture/fitness.test.ts`.

---

### 4. Bảng Verified Versions

| Package / Runtime       | Version trong `package.json` (`[SRC]`) | Latest Stable Verified (2026 `[URL]`)                                   | Ghi chú tương thích cho Wave 3                                                                                 |
| :---------------------- | :------------------------------------- | :---------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| `node` (`engines`)      | `24.x` (`package.json:119`)            | Node.js 24 LTS                                                          | Tương thích `Array.prototype.toReversed()` (ES2023) dùng trong `conversationBranching.ts`                      |
| `next`                  | `^16.5.1` (`package.json:68`)          | `16.5.x` (`[URL]` https://nextjs.org)                                   | Không đổi App Router / RSC boundary; 5 core helper giữ 0 import `*.server` (`AF-02`)                           |
| `@supabase/supabase-js` | `^2.89.0` (`package.json:53`)          | `2.120.1` (`[URL]` https://www.npmjs.com/package/@supabase/supabase-js) | Chỉ dùng `import type { SupabaseClient }` trong `src/lib/core/storageCleanup.ts` — không nâng cấp trong Wave 3 |
| `typescript`            | `^5.9.3` (`package.json:115`)          | `5.9.x` (`[URL]` https://www.npmjs.com/package/typescript)              | AST scanner `tests/architecture/architectureRules.ts:3` chạy trên TypeScript 5.9 — không nâng cấp trong Wave 3 |
| `vitest`                | `^4.1.12` (`package.json:116`)         | `5.1.2` (`[URL]` https://vitest.dev)                                    | Chạy full test suite bằng `npm run test:run` hiện tại — không nâng cấp trong Wave 3                            |
| `eslint`                | `^9.39.2` (`package.json:103`)         | `9.39.x`                                                                | Giữ 0 cảnh báo `curly` và 0 vi phạm TS strict                                                                  |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tạo mới (`[NEW]` — 16 files: 8 production + 8 co-located tests)

- [NEW] `src/lib/features/chat/conversationQueries.ts` — Types (`Conversation`, `ConversationRow`, `ConversationPayload`, `ListConversationsOptions`, `PaginatedConversations`), `DEFAULT_MODEL`/`AVAILABLE_MODELS`, `mapConversationRow`, truy vấn đọc (`getConversationSafe`, `getConversation`, `getUserConversations`, `getUserConversationsPaginated`), và ownership/access guards (`assertConversationOwner`, `assertGemAccessible`, `assertPersonaAccessible`, `assertProjectOwned`).
- [NEW] `src/lib/features/chat/conversationQueries.test.ts` — Co-located unit tests cho `conversationQueries.ts` (happy paths + fallback schema + cache hit/miss + `NotFoundError`/`ForbiddenError`/`DatabaseError`).
- [NEW] `src/lib/features/chat/conversationMutations.ts` — `ConversationUpdatePatch`, deduplication `pendingCreates`, `saveConversation`, `updateConversation`, `setConversationGem`, `setConversationPersona`, `setConversationModel`, `setConversationProject`, `renameConversation`, `updateConversationTitle`, `setConversationAutoTitle`, và `touchConversationAfterCompareCommit`.
- [NEW] `src/lib/features/chat/conversationMutations.test.ts` — Co-located unit tests cho `conversationMutations.ts` (dedup race condition, camelCase insert fallback, atomic patch & empty no-op, IDOR guards, rename/aliases, compare-commit 2-step update & error resilience).
- [NEW] `src/lib/features/chat/conversationBranching.ts` — `branchConversation` cùng 2 helper nội bộ `resolveBranchTurnWindow` và `deriveBranchTitleAndPreview`.
- [NEW] `src/lib/features/chat/conversationBranching.test.ts` — Co-located unit tests cho `conversationBranching.ts` (nhánh từ assistant/user message, `NotFoundError`/`ForbiddenError`/`DatabaseError`, giới hạn 500 tin nhắn + batch insert 100 dòng + gắn `isContextOnly: true`, xử lý lỗi giải mã/cache không làm hỏng nhánh).
- [NEW] `src/lib/core/byokHelpers.ts` — Chuyển nguyên vẹn từ `src/lib/features/byok/byokHelpers.ts` (cập nhật comment header).
- [NEW] `src/lib/core/byokHelpers.test.ts` — Chuyển nguyên vẹn từ `src/lib/features/byok/byokHelpers.test.ts`.
- [NEW] `src/lib/core/thinkTags.ts` — Chuyển nguyên vẹn từ `src/lib/features/chat/thinkTags.ts`.
- [NEW] `src/lib/core/thinkTags.test.ts` — Chuyển nguyên vẹn từ `src/lib/features/chat/thinkTags.test.ts`.
- [NEW] `src/lib/core/openUncensoredHelpers.ts` — Chuyển từ `src/lib/features/chat/openUncensoredHelpers.ts`, đổi `import type { ThinkingLevel }` sang `./modelRegistry` (zero upward import theo `AF-03`).
- [NEW] `src/lib/core/openUncensoredHelpers.test.ts` — Chuyển nguyên vẹn từ `src/lib/features/chat/openUncensoredHelpers.test.ts`.
- [NEW] `src/lib/core/storageCleanup.ts` — Chuyển nguyên vẹn từ `src/lib/features/chat/storageCleanup.ts`.
- [NEW] `src/lib/core/storageCleanup.test.ts` — Chuyển nguyên vẹn từ `src/lib/features/chat/storageCleanup.test.ts`.
- [NEW] `src/lib/core/systemPromptBudget.ts` — Chuyển nguyên vẹn từ `src/lib/features/chat/systemPromptBudget.ts` (cập nhật comment header).
- [NEW] `src/lib/core/systemPromptBudget.test.ts` — Chuyển nguyên vẹn từ `src/lib/features/chat/systemPromptBudget.test.ts`.

#### Chỉnh sửa (`[MODIFY]` — 39 files)

- [MODIFY] `src/lib/features/chat/conversations.ts` — Thu gọn từ `1,180` → ~`155` dòng: giữ `deleteConversation` (chuyển `storageCleanup` sang `@/lib/core/storageCleanup`) và re-export đầy đủ 23 symbol/type còn lại từ `./conversationQueries`, `./conversationMutations`, `./conversationBranching`.
- [MODIFY] `src/lib/core/modelRegistry.ts` — Export `export type ThinkingLevel = "off" | GeminiThinkingLevel;` ngay sau `GeminiThinkingLevel`.
- [MODIFY] `src/lib/features/chat/streamProtocolTypes.ts` — Import `type { ThinkingLevel }` từ `@/lib/core/modelRegistry` và giữ nguyên export `AutoRouteThinkingLevel` & `ThinkingLevel`.
- [MODIFY] `src/lib/features/chat/messages.ts` — Đổi import `thinkTags` và `storageCleanup` sang `@/lib/core/thinkTags` và `@/lib/core/storageCleanup`.
- [MODIFY] `src/app/api/chat-stream/chatStreamCore.ts` — Đổi import `systemPromptBudget` sang `@/lib/core/systemPromptBudget`.
- [MODIFY] `src/app/api/chat-stream/streaming/anthropic-stream.ts` — Đổi import `thinkTags` sang `@/lib/core/thinkTags`.
- [MODIFY] `src/app/api/chat-stream/streaming/gemini-stream.ts` — Đổi import `thinkTags` sang `@/lib/core/thinkTags`.
- [MODIFY] `src/app/api/chat-stream/streaming/openai-stream.ts` — Đổi import `thinkTags` sang `@/lib/core/thinkTags`.
- [MODIFY] `src/app/api/chat-stream/streaming/openuncensored-stream.ts` — Đổi import `openUncensoredHelpers` và `thinkTags` sang `@/lib/core/openUncensoredHelpers` và `@/lib/core/thinkTags`.
- [MODIFY] `src/app/api/chat-stream/streaming/strata-stream.ts` — Đổi import `thinkTags` sang `@/lib/core/thinkTags`.
- [MODIFY] `src/app/api/edit-image-multi/route.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/app/api/edit-image/route.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/app/api/gallery/[id]/route.ts` — Đổi import `storageCleanup` sang `@/lib/core/storageCleanup`.
- [MODIFY] `src/app/api/generate-image/route.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/app/api/live/token/route.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/app/api/user/byok/route.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/app/features/chat/components/hooks/useChatPartialPersistence.ts` — Đổi import `thinkTags` sang `@/lib/core/thinkTags`.
- [MODIFY] `src/app/features/image-gen/components/SettingsModal.tsx` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/app/features/image-gen/components/SettingsModal.test.tsx` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers` (`expectDelta === 0`, `tryDelta === 0`).
- [MODIFY] `src/app/features/layout/providers.tsx` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/lib/features/byok/byokVault.server.ts` — Đổi import `./byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/lib/features/image-gen/generateImageValidation.server.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/lib/features/image-gen/nb3InteractionsService.server.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/lib/features/image-gen/studioStorageUpload.server.ts` — Đổi import `storageCleanup` sang `@/lib/core/storageCleanup`.
- [MODIFY] `src/lib/features/image-gen/studioPersistence.server.test.ts` — Đổi `vi.mock("@/lib/features/chat/storageCleanup", ...)` sang `vi.mock("@/lib/core/storageCleanup", ...)` (`expectDelta === 0`, `tryDelta === 0`).
- [MODIFY] `src/lib/features/live/livePromptBuilder.server.ts` — Đổi import `systemPromptBudget` sang `@/lib/core/systemPromptBudget`.
- [MODIFY] `src/lib/features/live/liveTokenService.server.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/lib/features/local-llm/strataContextFit.ts` — Đổi import `thinkTags` sang `@/lib/core/thinkTags`.
- [MODIFY] `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` — Đổi import `openUncensoredHelpers` sang `@/lib/core/openUncensoredHelpers`.
- [MODIFY] `src/lib/features/novelcrafter/streamProviders.server.ts` — Đổi import `openUncensoredHelpers` và `thinkTags` sang `@/lib/core/openUncensoredHelpers` và `@/lib/core/thinkTags`.
- [MODIFY] `src/lib/features/novelcrafter/workshopChat.server.ts` — Đổi import `openUncensoredHelpers` sang `@/lib/core/openUncensoredHelpers`.
- [MODIFY] `src/lib/store/byokStore.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers`.
- [MODIFY] `src/lib/store/byokStore.test.ts` — Đổi import `byokHelpers` sang `@/lib/core/byokHelpers` (`expectDelta === 0`, `tryDelta === 0`).
- [MODIFY] `tests/architecture/architectureRules.ts` — Cắt tỉa đúng 10 cạnh đã loại bỏ khỏi `ALLOWED_CROSS_FEATURE_EDGES` (`35 -> 25`).
- [MODIFY] `tests/architecture/fitness.test.ts` — Cập nhật `TC-AF-06` (`line 204`) từ `toBe(35)` sang `toBe(25)` (`Loại C`, `expectDelta === 0`, `tryDelta === 0`).
- [MODIFY] `docs/contracts.md` — Cập nhật `src/lib/features/chat/systemPromptBudget.ts` → `src/lib/core/systemPromptBudget.ts` tại dòng `335`.
- [MODIFY] `docs/security.md` — Cập nhật `src/lib/features/chat/openUncensoredHelpers.ts` → `src/lib/core/openUncensoredHelpers.ts` tại dòng `96`.
- [MODIFY] `docs/CHANGELOG.md` — Ghi nhận kết quả Wave 3 (giữ `< 35,000` bytes, tăng tổng headings `224 -> 225`).
- [MODIFY] `docs/plans/INDEX.md` — Đồng bộ tự động qua `node scripts/sync-plans-index.mjs` khi đóng kế hoạch (`Status: Completed`).

#### Xóa bỏ (`[DELETE]` — 10 files: 5 source cũ + 5 test cũ sau khi migrate xong 100%)

- [DELETE] `src/lib/features/byok/byokHelpers.ts`
- [DELETE] `src/lib/features/byok/byokHelpers.test.ts`
- [DELETE] `src/lib/features/chat/thinkTags.ts`
- [DELETE] `src/lib/features/chat/thinkTags.test.ts`
- [DELETE] `src/lib/features/chat/openUncensoredHelpers.ts`
- [DELETE] `src/lib/features/chat/openUncensoredHelpers.test.ts`
- [DELETE] `src/lib/features/chat/storageCleanup.ts`
- [DELETE] `src/lib/features/chat/storageCleanup.test.ts`
- [DELETE] `src/lib/features/chat/systemPromptBudget.ts`
- [DELETE] `src/lib/features/chat/systemPromptBudget.test.ts`

---

### 6. Caller-First Design Sketch

#### 6.1. Kiến trúc DAG 1 chiều của `src/lib/features/chat/conversations*`

```text
  External Callers (API routes, livePromptBuilder, storyPersistence, tests)
                             │
                             ▼
           src/lib/features/chat/conversations.ts  (~155L)
           ├── owns: deleteConversation (calls fileService.server + @/lib/core/storageCleanup)
           └── re-exports (1-way downward ONLY):
                 ├──► ./conversationQueries.ts     (~275L)  [leaf inside chat/]
                 ├──► ./conversationMutations.ts   (~480L) ──► ./conversationQueries.ts
                 └──► ./conversationBranching.ts   (~225L) ──► ./conversationQueries.ts
```

- **Bất biến đồ thị phụ thuộc (`AF-05`)**: Không có bất kỳ file con nào (`conversationQueries.ts`, `conversationMutations.ts`, `conversationBranching.ts`) import từ `./conversations` (cả value lẫn `import type`).
- **Bất biến bề mặt công khai (`conversations.ts`)**:

```ts
// src/lib/features/chat/conversations.ts (public facade + deleteConversation)
export {
  DEFAULT_MODEL,
  AVAILABLE_MODELS,
  mapConversationRow,
  getConversationSafe,
  getConversation,
  getUserConversations,
  getUserConversationsPaginated,
  assertConversationOwner,
  type Conversation,
  type ListConversationsOptions,
  type PaginatedConversations,
} from "./conversationQueries";

export {
  saveConversation,
  updateConversation,
  setConversationGem,
  setConversationPersona,
  setConversationModel,
  setConversationProject,
  renameConversation,
  updateConversationTitle,
  setConversationAutoTitle,
  touchConversationAfterCompareCommit,
  type ConversationUpdatePatch,
} from "./conversationMutations";

export { branchConversation } from "./conversationBranching";
export async function deleteConversation(
  userId: string,
  conversationId: string
): Promise<{ ok: boolean }> {
  /* unchanged DB-first cascade + paginated ref scan + removeOwnedStoragePaths */
}
```

- **Bất biến bảo mật & IDOR**:
  - `assertConversationOwner`, `assertGemAccessible`, `assertPersonaAccessible`, `assertProjectOwned` được export từ `conversationQueries.ts` để `conversationMutations.ts` gọi trước MỌI lệnh `INSERT`/`UPDATE`, giữ nguyên thứ tự `Promise.all(validations)` trước khi ghi DB trong `updateConversation`.
  - `deleteConversation` giữ nguyên cơ chế DB-first: chỉ gọi `removeOwnedStoragePaths` SAU khi xóa DB thành công VÀ `scanComplete === true` (fail-safe bỏ qua xóa storage khi gặp lỗi query hoặc chạm ngưỡng `MAX_PAGES = 20`).

#### 6.2. Hợp đồng `ThinkingLevel` SSOT (`src/lib/core/modelRegistry.ts` → `streamProtocolTypes.ts` & `openUncensoredHelpers.ts`)

```ts
// src/lib/core/modelRegistry.ts
export type GeminiThinkingLevel = "minimal" | "low" | "medium" | "high" | "xhigh";
export type ThinkingLevel = "off" | GeminiThinkingLevel;
```

```ts
// src/lib/features/chat/streamProtocolTypes.ts
import type { ThinkingLevel } from "@/lib/core/modelRegistry";
export type AutoRouteThinkingLevel = ThinkingLevel;
export type { ThinkingLevel };
```

```ts
// src/lib/core/openUncensoredHelpers.ts
import {
  getModelMaxOutputTokens,
  modelSupportsOpenUncensoredReasoningEffort,
  modelSupportsOpenUncensoredVision,
  normalizeModelForApi,
  type ThinkingLevel,
} from "./modelRegistry";
```

#### 6.3. Bảng 10 cạnh `AF-06` được cắt tỉa (`ALLOWED_CROSS_FEATURE_EDGES`: `35 -> 25`)

|  #  | Cạnh bị xóa khỏi `tests/architecture/architectureRules.ts`                                                           | Helper được nâng lên `src/lib/core/` |
| :-: | :------------------------------------------------------------------------------------------------------------------- | :----------------------------------- |
|  1  | `src/lib/features/image-gen/generateImageValidation.server.ts -> src/lib/features/byok/byokHelpers.ts`               | `@/lib/core/byokHelpers`             |
|  2  | `src/lib/features/image-gen/nb3InteractionsService.server.ts -> src/lib/features/byok/byokHelpers.ts`                | `@/lib/core/byokHelpers`             |
|  3  | `src/lib/features/live/liveTokenService.server.ts -> src/lib/features/byok/byokHelpers.ts`                           | `@/lib/core/byokHelpers`             |
|  4  | `src/lib/features/local-llm/strataContextFit.ts -> src/lib/features/chat/thinkTags.ts`                               | `@/lib/core/thinkTags`               |
|  5  | `src/lib/features/novelcrafter/streamProviders.server.ts -> src/lib/features/chat/thinkTags.ts`                      | `@/lib/core/thinkTags`               |
|  6  | `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts -> src/lib/features/chat/openUncensoredHelpers.ts` | `@/lib/core/openUncensoredHelpers`   |
|  7  | `src/lib/features/novelcrafter/streamProviders.server.ts -> src/lib/features/chat/openUncensoredHelpers.ts`          | `@/lib/core/openUncensoredHelpers`   |
|  8  | `src/lib/features/novelcrafter/workshopChat.server.ts -> src/lib/features/chat/openUncensoredHelpers.ts`             | `@/lib/core/openUncensoredHelpers`   |
|  9  | `src/lib/features/image-gen/studioStorageUpload.server.ts -> src/lib/features/chat/storageCleanup.ts`                | `@/lib/core/storageCleanup`          |
| 10  | `src/lib/features/live/livePromptBuilder.server.ts -> src/lib/features/chat/systemPromptBudget.ts`                   | `@/lib/core/systemPromptBudget`      |

---

### 7. Các Bước Thực Hiện Tuần Tự, Test Contract, Verification Plan & Rủi Ro

#### Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Nâng `ThinkingLevel` vào `src/lib/core/modelRegistry.ts`**: Thêm `export type ThinkingLevel = "off" | GeminiThinkingLevel;` tại `src/lib/core/modelRegistry.ts:13`, và cập nhật `src/lib/features/chat/streamProtocolTypes.ts:27-28` để import & re-export từ `@/lib/core/modelRegistry`.
- [ ] **Bước 2 — Tạo 5 pure helper cùng 5 file co-located test trong `src/lib/core/`**: Tạo `[NEW]` `byokHelpers.{ts,test.ts}`, `thinkTags.{ts,test.ts}`, `openUncensoredHelpers.{ts,test.ts}` (import `type ThinkingLevel` từ `./modelRegistry`), `storageCleanup.{ts,test.ts}`, và `systemPromptBudget.{ts,test.ts}`.
- [ ] **Bước 3 — Migrate toàn bộ caller & `vi.mock` sang `@/lib/core/*`**: Cập nhật import path trên đủ 30 file caller (14 file `byokHelpers`, 9 file `thinkTags`, 4 file `openUncensoredHelpers`, 5 file `storageCleanup` gồm `src/lib/features/image-gen/studioPersistence.server.test.ts:12`, và 2 file `systemPromptBudget` — đã gộp các file trùng như `openuncensored-stream.ts`, `streamProviders.server.ts`, `messages.ts`).
- [ ] **Bước 4 — Tách `src/lib/features/chat/conversations.ts` thành 3 submodule + facade**:
  - Tạo `src/lib/features/chat/conversationQueries.ts` và `src/lib/features/chat/conversationQueries.test.ts`.
  - Tạo `src/lib/features/chat/conversationMutations.ts` và `src/lib/features/chat/conversationMutations.test.ts`.
  - Tạo `src/lib/features/chat/conversationBranching.ts` và `src/lib/features/chat/conversationBranching.test.ts`.
  - Thu gọn `src/lib/features/chat/conversations.ts` (~`155` dòng): giữ `deleteConversation` (dùng `@/lib/core/storageCleanup`) và re-export đủ 23 symbol/type còn lại từ 3 submodule trên. Không sửa `src/lib/features/chat/conversations.test.ts`.
- [ ] **Bước 5 — Xóa 10 file cũ tại `src/lib/features/{byok,chat}/` sau khi kiểm tra 0 tham chiếu cũ**: Chạy `git grep` xác nhận 0 import/mock còn trỏ tới 5 đường dẫn cũ, sau đó xóa 10 file `[DELETE]` đã khai báo.
- [ ] **Bước 6 — Cắt tỉa `AF-06` ratchet & cập nhật tài liệu**:
  - Xóa đúng 10 cạnh đã loại bỏ khỏi `ALLOWED_CROSS_FEATURE_EDGES` trong `tests/architecture/architectureRules.ts:93-129` (`35 -> 25`).
  - Cập nhật `expect(ALLOWED_CROSS_FEATURE_EDGES.size).toBe(25)` tại `tests/architecture/fitness.test.ts:204`.
  - Cập nhật đường dẫn tại `docs/contracts.md:335` và `docs/security.md:96`.
  - Thêm mục Wave 3 vào đầu `docs/CHANGELOG.md` (giữ `< 35,000` bytes, tổng headings = `225`).
- [ ] **Bước 7 — Chạy Verification Gate toàn diện & đóng kế hoạch**: Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=225`, đóng kế hoạch (`Status: Completed`), di chuyển sang `docs/plans/archive/2026-12/`, và chạy `node scripts/sync-plans-index.mjs`.

#### Test Contract

| Test ID / Suite                                                                                                                           | Đầu vào (Inputs)                                                                                                                                                                                           | Đầu ra kỳ vọng (Expected Outputs)                                                                                                                                                                                                                          | Biên & Chế độ lỗi (Boundary & Failure Modes)                                                                                                                                                                                                                                 |
| :---------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-W3-01`: `conversationQueries.test.ts`                                                                                                 | `mapConversationRow`, `getConversationSafe`, `getUserConversations`, `getUserConversationsPaginated`, `assertConversationOwner`, `assertGemAccessible`, `assertPersonaAccessible`, `assertProjectOwned`    | Ánh xạ đủ snake_case/camelCase, fallback query khi join lỗi, cache hit bỏ qua DB, clamp `limit` trong `[1, 200]` và `offset >= 0`, cho phép premade gem/persona                                                                                            | Throw `NotFoundError` khi bản ghi không tồn tại; throw `ForbiddenError` khi tài nguyên private thuộc user khác; throw `DatabaseError` khi cả 2 truy vấn DB đều lỗi                                                                                                           |
| `TC-W3-02`: `conversationMutations.test.ts`                                                                                               | `saveConversation`, `updateConversation`, `setConversation{Gem,Persona,Model,Project}`, `renameConversation`, `updateConversationTitle`, `setConversationAutoTitle`, `touchConversationAfterCompareCommit` | Dedup `pendingCreates` gộp 2 lời gọi đồng thời cho default title thành 1 DB insert nhưng tạo riêng cho custom title; `updateConversation` gom tối đa 5 trường vào 1 UPDATE + 1 cache invalidation; empty patch trả về `current` với 0 DB write             | Fallback insert camelCase khi snake_case lỗi và throw `DatabaseError` khi cả 2 lỗi; dọn `pendingCreates` trong `finally` kể cả khi reject; chặn IDOR trước khi ghi DB; `touchConversationAfterCompareCommit` chỉ log warn và vẫn invalidate cache khi query/title update lỗi |
| `TC-W3-03`: `conversationBranching.test.ts`                                                                                               | `branchConversation(userId, sourceConversationId, messageId, titlePrefix?)`                                                                                                                                | Tính đúng `turnStartTimestamp` & `cutoffTimestamp` cho cả target `assistant` lẫn `user`; tải tối đa `500` tin nhắn DESC và đảo thứ tự bất biến (`.toReversed()`); gắn `isContextOnly: true` cho tin nhắn cũ hơn turn đích; batch insert mỗi đợt `100` dòng | Throw `NotFoundError` nếu conversation hoặc target message không tồn tại; throw `ForbiddenError` nếu conversation thuộc user khác; throw `DatabaseError` nếu fetch/insert lỗi; bỏ qua an toàn lỗi giải mã title/preview và lỗi invalidate cache                              |
| `TC-W3-04`: `conversations.test.ts` (26 tests hiện hữu, bất biến)                                                                         | 26 unit test hiện hành import qua `./conversations`                                                                                                                                                        | 26/26 PASS mà không chỉnh sửa file test                                                                                                                                                                                                                    | Xác nhận 100% tương thích ngược facade và DB-first multi-asset deletion (`deleteConversation`)                                                                                                                                                                               |
| `TC-W3-05`: 5 bộ test trong `src/lib/core/` (`byokHelpers`, `thinkTags`, `openUncensoredHelpers`, `storageCleanup`, `systemPromptBudget`) | Toàn bộ 39 test di chuyển sang `src/lib/core/*.test.ts`                                                                                                                                                    | 39/39 PASS, zero `.skip`/`.only`, zero real timers (`AF-07`)                                                                                                                                                                                               | Giữ nguyên mọi trường hợp biên (path traversal `..`, UTF-16 surrogate pairs, `<think>` chunk split, secret redaction, 402/429/503 classification)                                                                                                                            |
| `TC-W3-06`: `tests/architecture/fitness.test.ts` (`TC-AF-01..07`)                                                                         | Quét AST toàn bộ `src/**` và `tests/**`                                                                                                                                                                    | `AF-01..04 === []`; `AF-05` (`includeTypeOnly: false` & `true`) `=== []`; `AF-06`: `ALLOWED_CROSS_FEATURE_EDGES.size === 25`, `violations === []`, `staleEntries === []`, `bidirectionalPairs === []`; `AF-07 === []`                                      | Bất kỳ import ngược nào từ `src/lib/core/` lên `src/lib/features/` (`AF-03`), vòng lặp giữa `conversations.ts` và submodule (`AF-05`), hoặc cạnh thừa chưa cắt tỉa (`staleEntries`) đều bị fail tức thì                                                                      |

#### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

##### Wiring Probes (Kiểm tra nối dây thật)

1. **WP-01 (Zero stale import & zero stale `vi.mock`)**:
   - Lệnh: `git grep -n "features/byok/byokHelpers\|features/chat/thinkTags\|features/chat/openUncensoredHelpers\|features/chat/storageCleanup\|features/chat/systemPromptBudget" -- src/ tests/`
   - Kỳ vọng: Trả về rỗng (0 kết quả), xác nhận 100% caller và `vi.mock` đã chuyển sang `@/lib/core/*`.
2. **WP-02 (Line budget của 4 module `conversations*`)**:
   - Lệnh: `npx vitest run src/lib/features/chat/conversations.test.ts src/lib/features/chat/conversationQueries.test.ts src/lib/features/chat/conversationMutations.test.ts src/lib/features/chat/conversationBranching.test.ts --reporter=dot`
   - Kỳ vọng: Toàn bộ 4 suite PASS; mỗi file `conversations.ts`, `conversationQueries.ts`, `conversationMutations.ts`, `conversationBranching.ts` đều `<= 600` dòng (mục tiêu `155–480` dòng).
3. **WP-03 (5 core helpers + affected callers)**:
   - Lệnh: `npx vitest run src/lib/core/byokHelpers.test.ts src/lib/core/thinkTags.test.ts src/lib/core/openUncensoredHelpers.test.ts src/lib/core/storageCleanup.test.ts src/lib/core/systemPromptBudget.test.ts src/lib/features/image-gen/studioPersistence.server.test.ts src/lib/store/byokStore.test.ts src/app/features/image-gen/components/SettingsModal.test.tsx src/lib/features/byok/byokVault.server.test.ts src/lib/features/chat/messages.test.ts src/lib/features/live/livePromptBuilder.server.test.ts src/lib/features/live/liveTokenService.server.test.ts src/lib/features/local-llm/strataContextFit.test.ts src/lib/features/novelcrafter/novelcrafterStreamRunner.server.test.ts src/lib/features/novelcrafter/workshopChat.server.test.ts src/app/api/chat-stream/chatStreamCore.test.ts src/app/api/conversations/route.test.ts src/app/api/conversations/[id]/branch/route.test.ts --reporter=dot`
   - Kỳ vọng: 100% PASS.
4. **WP-04 (Full Verification Gate PowerShell 5.1)**:
   - Lệnh: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=225`
   - Kỳ vọng: `tsc --noEmit` 0 lỗi, `eslint .` 0 lỗi & 0 cảnh báo, toàn bộ Vitest suite (bao gồm `tests/architecture/fitness.test.ts`) PASS 100%, `verify-docs.mjs` PASS với `CHANGELOG.md < 35,000` bytes và `Total Headings == 225`.

##### Negative Probes (Kiểm tra chặn lỗi chủ động)

1. **NP-01 (`AF-03` Upward Core Import Guard)**: `TC-AF-NP` (`tests/architecture/fitness.test.ts:91-109`) và `TC-AF-01..04` xác minh 5 file mới trong `src/lib/core/` (đặc biệt `src/lib/core/openUncensoredHelpers.ts`) có 0 import (kể cả `import type`) lên `src/lib/features/` hoặc `src/app/`.
2. **NP-02 (`AF-02` Client/Server Boundary Guard)**: `TC-AF-01..04` xác minh `byokStore.ts`, `SettingsModal.tsx`, `providers.tsx`, và `useChatPartialPersistence.ts` không kéo bất kỳ `*.server` module nào qua `@/lib/core/byokHelpers` hay `@/lib/core/thinkTags`.
3. **NP-03 (`AF-05` Value & Type-Only Cycle Guard)**: `TC-AF-05` (`findLibModuleCycles(SRC_ROOT, { includeTypeOnly: true }) === []`) xác minh đồ thị `conversations.ts` → `conversation{Mutations,Branching,Queries}.ts` và `streamProtocolTypes.ts` → `modelRegistry.ts` hoàn toàn không có chu trình (cả value lẫn `type`-only).
4. **NP-04 (`AF-06` Stale Baseline Ratchet)**: `TC-AF-06` xác minh `staleEntries === []` và `ALLOWED_CROSS_FEATURE_EDGES.size === 25`; nếu quên xóa bất kỳ cạnh nào trong 10 cạnh đã di chuyển hoặc vô tình phát sinh cạnh mới từ 3 submodule `conversation*`, test fail ngay lập tức.
5. **NP-05 (Mock Drift Trap trong `studioPersistence.server.test.ts`)**: Sau khi xóa `src/lib/features/chat/storageCleanup.ts`, chạy `npx vitest run src/lib/features/image-gen/studioPersistence.server.test.ts` xác minh `vi.mock("@/lib/core/storageCleanup", ...)` chặn đúng `removeOwnedStoragePaths` mà không gọi storage thật.

#### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Kịch bản đối kháng (Adversarial Timeline)                                                                                                                                                                                                                                                               | Mức độ     | Biện pháp kiểm soát kỹ thuật (Technical Controls)                                                                                                                                                                                                                    |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **T1 — Cycle ẩn giữa submodule `conversation*` và `conversations.ts`**: Trong lúc tách file, một submodule import `type Conversation` hoặc `getConversationSafe` từ `./conversations` thay vì `./conversationQueries`, tạo chu trình `AF-05`.                                                           | Cao        | Định nghĩa toàn bộ type & read/guard helpers tại module lá `conversationQueries.ts`. Cấm tuyệt đối mọi import hướng lên `./conversations` từ 3 submodule; khóa bằng `TC-AF-05` (`includeTypeOnly: true`).                                                            |
| **T2 — `AF-03` fail do `openUncensoredHelpers.ts` giữ `import type { ThinkingLevel }` từ `streamProtocolTypes.ts`**: Bỏ sót `import type` khi di chuyển xuống `src/lib/core/` khiến `scanSrcArchitectureViolations` fail `AF-03`.                                                                       | Cao        | Thực hiện Bước 1 trước Bước 2: đặt `export type ThinkingLevel = "off"                                                                                                                                                                                                | GeminiThinkingLevel`tại`src/lib/core/modelRegistry.ts`và import từ`./modelRegistry`trong`src/lib/core/openUncensoredHelpers.ts`. |
| **T3 — Stale `vi.mock("@/lib/features/chat/storageCleanup")` làm test giả pass hoặc lỗi runtime**: Sau khi `studioStorageUpload.server.ts` đổi sang `@/lib/core/storageCleanup`, mock cũ tại `src/lib/features/image-gen/studioPersistence.server.test.ts:12` không còn chặn `removeOwnedStoragePaths`. | Trung bình | Khai báo `[MODIFY]` tường minh cho `src/lib/features/image-gen/studioPersistence.server.test.ts`, chạy `WP-01` (`git grep`) kiểm tra 0 chuỗi cũ trước khi xóa file cũ và kiểm chứng bằng `NP-05`.                                                                    |
| **T4 — `pendingCreates` bị nhân bản hoặc không dọn khi `doSaveConversation` throw**: Nếu tách `saveConversation` và `pendingCreates` sai module hoặc mất khối `try { ... } finally { pendingCreates.delete(dedupKey); }`, người dùng bị kẹt dedup 30s sau lỗi DB.                                       | Trung bình | Giữ `pendingCreates`, `cleanupPendingCreates`, `saveConversation`, và `doSaveConversation` trong cùng một module `conversationMutations.ts`, bảo toàn nguyên khối `try/finally`, và viết unit test kiểm chứng trong `conversationMutations.test.ts` (`TC-W3-02`).    |
| **T5 — `verify-docs.mjs --strict-shorthand` fail vì 2 đường dẫn đầy đủ cũ trong `docs/`**: Xóa `src/lib/features/chat/systemPromptBudget.ts` và `openUncensoredHelpers.ts` làm gãy tham chiếu tại `docs/contracts.md:335` và `docs/security.md:96`.                                                     | Trung bình | Khai báo `[MODIFY]` cho cả `docs/contracts.md` và `docs/security.md` ở Bước 6, xác nhận bằng `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=225` ở Bước 7.                                                                                     |
| **T6 — `deleteConversation` bị tách khỏi `conversations.ts` làm gãy `TC-AF-06-NP (d)`**: Di chuyển `deleteFilesByConversation` sang file mới sẽ làm stale cạnh `conversations.ts -> fileService.server.ts` mà `tests/architecture/fitness.test.ts:248` kiểm thử trực tiếp.                              | Trung bình | Giữ `deleteConversation` ngay trong `src/lib/features/chat/conversations.ts` (giữ file gọn ~`155` dòng, vừa sở hữu luồng xóa vừa làm public facade) để bảo toàn nguyên vẹn `tests/architecture/architectureRules.ts:94` và `tests/architecture/fitness.test.ts:248`. |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Mode**: Primary Architecture Review (Tier 2 High-Risk, `CRITIC_REQUIRED yes`)
- **Pre-Review Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-wave-3-conversations-and-core-helpers.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (15 guarded files in `chat-stream/*` and `*.server.ts`).
  - `node scripts/verify-docs.mjs --strict-shorthand` → PASS (`60` files scanned, `CHANGELOG.md` `29,250` bytes `< 35,000`, `19` current + `205` legacy = `224` headings).
  - `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → `8/8` PASS.
  - `npx vitest run src/lib/features/byok/byokHelpers.test.ts src/lib/features/chat/thinkTags.test.ts src/lib/features/chat/openUncensoredHelpers.test.ts src/lib/features/chat/storageCleanup.test.ts src/lib/features/chat/systemPromptBudget.test.ts src/lib/features/chat/conversations.test.ts` → `66/66` PASS (`conversations.test.ts`: `26`; 5 helpers: `14 + 8 + 7 + 6 + 5 = 40`).
- **Prior Findings Check**: N/A (Audit Run 1).

#### Critic Findings

|  #  | Loại             | Mức       | `file:line`                                                                        | Bằng chứng                                                                                                                                                                                                                         | Lý do                                                                                                                                                                                                                                                                                                                                                                                                      |
| :-: | :--------------- | :-------- | :--------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------- | -------------- | --------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `DEFECT`         | `[MINOR]` | `docs/plans/active/2026-12-21-deslop-wave-3-conversations-and-core-helpers.md:344` | `[CMD]` Vitest run of 5 helper suites = `40` tests (`thinkTags`: 14, `systemPromptBudget`: 8, `openUncensoredHelpers`: 7, `storageCleanup`: 6, `byokHelpers`: 5)                                                                   | `TC-W3-05` ghi `39 test` / `39/39 PASS` thay vì `40`. Lỗi đếm mô tả nhẹ, không ảnh hưởng thực thi hay phạm vi file.                                                                                                                                                                                                                                                                                        |
|  2  | `DEFECT`         | `[MINOR]` | `docs/plans/active/2026-12-21-deslop-wave-3-conversations-and-core-helpers.md:352` | `[SRC]` `src/lib/features/byok/byokVault.server.ts:14`, `src/lib/features/chat/messages.ts:6-7`, `src/lib/features/chat/conversations.ts:20`                                                                                       | Biểu thức `WP-01` chỉ grep `features/{byok,chat}/...`, chưa khớp import tương đối `./byokHelpers`, `./thinkTags`, `./storageCleanup`. Không chặn duyệt vì Bước 3 đã liệt kê đủ cả 3 file và `tsc --noEmit` sau Bước 5 sẽ bắt mọi import tương đối bị sót; khi chạy `WP-01` nên grep bổ sung `\./(byokHelpers                                                                                               | thinkTags                                                                     | openUncensoredHelpers | storageCleanup | systemPromptBudget)`. |
|  3  | `RISK_DISMISSED` | `—`       | `src/lib/features/chat/conversations.test.ts:31-59`                                | `[SRC]` `conversations.ts:1-1180`, `conversations.test.ts:31-59`, `tests/architecture/fitness.test.ts:245-251`; `[CMD]` `git grep -n "^export " src/lib/features/chat/conversations.ts`                                            | Xác nhận 24/24 export được re-export nguyên vẹn qua facade `conversations.ts`, đồ thị `conversations.ts -> conversation{Mutations,Branching,Queries}.ts` là DAG 1 chiều không chu trình (`AF-05`), `conversations.test.ts` KHÔNG mock `./storageCleanup` (chỉ mock 5 module lõi/fileService), và giữ `deleteConversation` tại `conversations.ts` bảo toàn `architectureRules.ts:94` lẫn `TC-AF-06-NP (d)`. |
|  4  | `RISK_DISMISSED` | `—`       | `src/lib/core/modelRegistry.ts:13`                                                 | `[SRC]` `modelRegistry.ts:13`, `streamProtocolTypes.ts:27-28`, `openUncensoredHelpers.ts:14`, `storageCleanup.ts:1-2`, `byokHelpers.ts:4`, `thinkTags.ts:1-126`, `systemPromptBudget.ts:3-4`                                       | Xác nhận `"off"                                                                                                                                                                                                                                                                                                                                                                                            | GeminiThinkingLevel`khớp tập giá trị 100% với`AutoRouteThinkingLevel` (`"off" | "low"                 | "medium"       | "high"                | "minimal" | "xhigh"`). Nâng `ThinkingLevel`vào`modelRegistry.ts`triệt tiêu duy nhất 1`import type`ngược chiều trong`openUncensoredHelpers.ts`; cả 5 helper trong `src/lib/core/`đạt 0`\*.server` (`AF-02`) và 0 upward import (`AF-03`). |
|  5  | `RISK_DISMISSED` | `—`       | `tests/architecture/architectureRules.ts:93-129`                                   | `[CMD]` repo-wide `git grep` trên `src/`, `tests/`, `scripts/`, `.agents/`, `docs/`; `[SRC]` `studioPersistence.server.test.ts:12`, `docs/contracts.md:335`, `docs/security.md:96`, `.agents/scripts/code-freeze-guard.js:781-825` | 100% caller production, 1 `vi.mock` (`studioPersistence.server.test.ts:12`), 2 đường dẫn tài liệu sống (`docs/contracts.md:335`, `docs/security.md:96`), và đúng `10` cạnh cross-feature (`35 -> 25`, dòng `102,103,106,109,114,115,119,122,123,127`) đã được bao phủ đầy đủ; `code-freeze-guard.js` cho phép 8 test `[NEW]` và 4 test `[MODIFY]` (`expectDelta === 0`, `tryDelta === 0`).                 |

#### Mental Simulation & Adversarial Summary

- **S1 — Build / Type-Check / AST Fitness (`PASS` `[SRC]`/`[CMD]`)**: `ThinkingLevel` tại `src/lib/core/modelRegistry.ts:13` khớp 100% với `streamProtocolTypes.ts:27-28`; `streamProtocolTypes.ts` re-export giữ nguyên chữ ký cho mọi caller (`streaming/types.ts`, `streaming/openai-stream.ts`, `streaming/openuncensored-stream.ts`). Cả 5 helper mới tại `src/lib/core/` không kéo `*.server` (`AF-02`) hay `src/lib/features/` (`AF-03`). Đồ thị `conversations*` không có chu trình value hoặc `import type` (`AF-05`).
- **S2 — Lifecycle / Cleanup / Concurrency (`PASS` `[SRC]`/`[ADV]`)**: `pendingCreates` + `cleanupPendingCreates` + `saveConversation` + `doSaveConversation` nằm chung trong `conversationMutations.ts`, bảo toàn `try/finally { pendingCreates.delete(dedupKey); }`. `deleteConversation` giữ nguyên thứ tự DB-first cascade → quét tham chiếu phân trang `MAX_PAGES = 20` → `removeOwnedStoragePaths` chỉ chạy khi `scanComplete === true`.
- **S3 — Database / RLS / Storage (`PASS` `[SRC]`)**: Không thay đổi schema SQL/migration/RLS; thứ tự truy vấn Supabase trong `conversationQueries.ts`, `conversationMutations.ts`, `conversationBranching.ts`, và `conversations.ts` giữ nguyên 100%. `removeOwnedStoragePaths` vẫn nhận `SupabaseClient` qua tham số và chặn path traversal `..` cùng prefix `${userId}/`.
- **S4 — State / Cache / Mock Graph (`PASS` `[SRC]`/`[ADV]`)**: `invalidateConversationsCache(userId)` được gọi sau mọi mutation và non-fatal trong `branchConversation`/`touchConversationAfterCompareCommit`. `vi.mock("@/lib/core/storageCleanup", ...)` tại `studioPersistence.server.test.ts:12` tránh bẫy mock drift; `conversations.test.ts` (26 tests) giữ nguyên 100% tương thích nhờ Vitest module-graph hoisting.
- **S5 — Security & Auth Boundary (`PASS` `[SRC]`)**: Mọi guard IDOR (`assertConversationOwner`, `assertGemAccessible`, `assertPersonaAccessible`, `assertProjectOwned`, `assertModelAllowedForUser`) vẫn chạy trước khi ghi DB (`Promise.all(validations)` trong `updateConversation`). Redaction secrets (`byokHelpers.ts`, `openUncensoredHelpers.ts`) giữ nguyên logic và phạm vi bảo vệ.
- **S6 — Size & Governance Caps (`PASS` `[CMD]`)**: 4 module `conversations*` đều `<= 500` dòng (mục tiêu `155–480` dòng); `docs/CHANGELOG.md` hiện `29,250` bytes (`224 -> 225` headings), dự kiến `~30,500` bytes `< 35,000` bytes. Không chạm `.agents/**` hay `AGENTS.md`.

#### Kết Luận Audit Run 1

- **Tổng hợp**: `0 [BLOCKER]`, `0 [MAJOR]`, `2 [MINOR]` (`TC-W3-05` số test thực tế `40` thay vì `39`; `WP-01` nên grep thêm import tương đối `./*`).
- **Trạng thái tiếp theo**: Chuyển `Status: Awaiting Critic` để chạy **Independent Critic Pass** (fresh zero-history reviewer, `CRITIC_REQUIRED yes`).

### Audit Run 2 (Independent Critic Pass)

- **Reviewer**: Independent Critic (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Mode**: Fresh Zero-History Independent Critic Pass (Tier 2 High-Risk, `CRITIC_REQUIRED yes`)
- **Independent Verification (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-wave-3-conversations-and-core-helpers.md` → `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes` (15 guarded files).
  - PowerShell `Test-Path -LiteralPath` verification across all declared plan targets → `16` `[NEW]` absent, `39/39` `[MODIFY]` exist (including literal `src/app/api/gallery/[id]/route.ts`), `10/10` `[DELETE]` exist.
  - Repo-wide `git grep` across `src/`, `tests/`, `scripts/`, `.agents/`, and active `docs/` for all 5 helpers (`byokHelpers`, `thinkTags`, `openUncensoredHelpers`, `storageCleanup`, `systemPromptBudget`) and `conversations` → `0` missed callers, `0` missed `vi.mock`, `0` missed relative `./` imports, `0` missed active doc paths, `0` `export *` wildcard clashes for `ThinkingLevel`.
  - `npx vitest run tests/architecture/fitness.test.ts src/lib/features/chat/conversations.test.ts src/lib/features/byok/byokHelpers.test.ts src/lib/features/chat/thinkTags.test.ts src/lib/features/chat/openUncensoredHelpers.test.ts src/lib/features/chat/storageCleanup.test.ts src/lib/features/chat/systemPromptBudget.test.ts --reporter=dot` → `7/7` files, `74/74` tests PASS (`fitness.test.ts`: `8`; `conversations.test.ts`: `26`; 5 helper suites: `40`).
  - `node scripts/verify-docs.mjs --strict-shorthand` → PASS (`60` files, `CHANGELOG.md` `29,250` bytes `< 35,000`, `19 + 205 = 224` headings).
- **Prior Findings Check (Audit Run 1)**: Cả 2 `[MINOR]` nits (`TC-W3-05` ghi `39` thay vì `40` tests; `WP-01` nên grep bổ sung import tương đối `./*`) được xác nhận chính xác và không cản trở phê duyệt (`0 [BLOCKER]`, `0 [MAJOR]`).

CRITIC_VERDICT: AGREE

#### Critic Findings

|  #  | Loại             | Mức | `file:line`                                         | Bằng chứng                                                                                                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                           |
| :-: | :--------------- | :-- | :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `RISK_DISMISSED` | `—` | `src/lib/features/chat/conversations.ts:1-22`       | `[SRC]` `conversations.ts:1-22`, `conversations.ts:55-1180`; `[CMD]` `git grep -n "^export " src/lib/features/chat/conversations.ts`                                                                                                   | Xác nhận `fileService.server.ts` (dòng `3`) là cạnh cross-feature duy nhất trong `conversations.ts`. Giữ `deleteConversation` tại `conversations.ts` đảm bảo 3 submodule `conversation{Queries,Mutations,Branching}.ts` có `0` cạnh cross-feature (`AF-06`), `0` chu trình (`AF-05`), và bảo toàn đủ `24/24` public exports + `TC-AF-06-NP (d)` (`tests/architecture/fitness.test.ts:245-251`). |
|  2  | `RISK_DISMISSED` | `—` | `src/lib/features/chat/conversations.test.ts:31-59` | `[SRC]` `conversations.test.ts:31-59`, `conversations.test.ts:615-864`; `[CMD]` Vitest baseline `26/26` PASS                                                                                                                           | Xác nhận `conversations.test.ts` chỉ import qua `./conversations`, chỉ mock 5 module lõi/fileService và KHÔNG mock `./storageCleanup`; toàn bộ 26 test giữ tương thích 100% nhờ Vitest module-graph hoisting mà không cần sửa file test (`expectDelta === 0`, `tryDelta === 0`).                                                                                                                |
|  3  | `RISK_DISMISSED` | `—` | `src/lib/core/modelRegistry.ts:13`                  | `[SRC]` `modelRegistry.ts:4-13`, `streamProtocolTypes.ts:27-28`, `openUncensoredHelpers.ts:5-14`; `[CMD]` `git grep` kiểm tra `export *` & transitive imports của `errors.ts`/`constants.ts`/`logger.ts`                               | Xác nhận `ThinkingLevel = "off"                                                                                                                                                                                                                                                                                                                                                                 | GeminiThinkingLevel`khớp tập giá trị 100% với`AutoRouteThinkingLevel`, có `0`wildcard`export _`gây xung đột tên, triệt tiêu duy nhất 1`import type` ngược chiều (`AF-03`), và cả 5 helper + dependency bắc cầu có `0`import`_.server` (`AF-02`). |
|  4  | `RISK_DISMISSED` | `—` | `tests/architecture/architectureRules.ts:93-129`    | `[CMD]` repo-wide `git grep` trên `src/`, `tests/`, `scripts/`, `.agents/`, active `docs/`; `[SRC]` `studioPersistence.server.test.ts:12`, `byokVault.server.ts:14`, `messages.ts:6-7`, `docs/contracts.md:335`, `docs/security.md:96` | Đối chiếu từng dòng chứng minh đủ `100%` caller (`@/` lẫn `./`), đủ `1` `vi.mock` (`studioPersistence.server.test.ts:12`), đủ `2` đường dẫn tài liệu đầy đủ, `0` relative feature import trong 5 test helper chuyển sang `src/lib/core/`, và chính xác `10` cạnh cắt tỉa (`35 -> 25`, dòng `102,103,106,109,114,115,119,122,123,127`) khớp `tests/architecture/fitness.test.ts:204`.            |
|  5  | `RISK_DISMISSED` | `—` | `.agents/scripts/code-freeze-guard.js:781-815`      | `[SRC]` `code-freeze-guard.js:781-815`, `scripts/verify-docs.mjs:545-575`; `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`                                                                                                   | Xác nhận 8 test `[NEW]` và 4 test `[MODIFY]` sạch tín hiệu làm yếu test (`assessNewTestContent === []`, `assessTestIntegrity === []`), và `docs/CHANGELOG.md` (`29,250` bytes, `224 -> 225` headings) còn dư `~5,750` bytes dưới trần `35,000` bytes.                                                                                                                                           |

#### Mental Simulation & Adversarial Summary

- **S1 — Build / Type-Check / AST Fitness (`PASS` `[SRC]`/`[CMD]`)**: `ThinkingLevel` tại `src/lib/core/modelRegistry.ts:13` + re-export tại `streamProtocolTypes.ts:27-28` có 0 xung đột tên; cả 5 core helper và dependency bắc cầu sạch `AF-02`/`AF-03`; DAG 4 module `conversations*` sạch `AF-05` (`includeTypeOnly: true`) và giảm `AF-06` chính xác `35 -> 25`.
- **S2 — Lifecycle / Cleanup / Concurrency (`PASS` `[SRC]`/`[ADV]`)**: `pendingCreates` + `cleanupPendingCreates` + `saveConversation` + `doSaveConversation` nằm đồng vị trong `conversationMutations.ts` với khối `try/finally` xóa `dedupKey`; `deleteConversation` giữ nguyên DB-first cascade + phân trang `MAX_PAGES = 20` + fail-safe `scanComplete === true`.
- **S3 — Database / RLS / Storage (`PASS` `[SRC]`)**: Không thay đổi SQL/RLS; giữ nguyên 100% thứ tự truy vấn Supabase và kiểm tra prefix `${userId}/` + chặn `..` trong `removeOwnedStoragePaths`.
- **S4 — State / Cache / Mock Graph (`PASS` `[SRC]`/`[ADV]`)**: `invalidateConversationsCache(userId)` giữ nguyên tại mọi mutation/delete/branch/compare-commit; `vi.mock("@/lib/core/storageCleanup", ...)` tại `studioPersistence.server.test.ts:12` chống mock drift; `conversations.test.ts` (26 tests) pass nguyên vẹn.
- **S5 — Security & Auth Boundary (`PASS` `[SRC]`)**: Toàn bộ IDOR/access guards (`assertConversationOwner`, `assertGemAccessible`, `assertPersonaAccessible`, `assertProjectOwned`, `assertModelAllowedForUser`) tiếp tục thực thi trước mọi DB write; redaction trong `byokHelpers.ts` & `openUncensoredHelpers.ts` bất biến.
- **S6 — Size & Governance Caps (`PASS` `[CMD]`)**: 4 module `conversations*` đều `<= 500` dòng (cả `conversationMutations.ts` ~`480–495` dòng `<< 800`); `branchConversation` tách 2 helper nội bộ giữ hàm `<= 100` dòng; `docs/CHANGELOG.md` dự kiến `~30,500` bytes `< 35,000` bytes (`225` headings); không sửa `.agents/**` hay `AGENTS.md`.

#### Kết Luận Independent Critic Pass

- **Verdict**: `CRITIC_VERDICT: AGREE` (`0 [BLOCKER]`, `0 [MAJOR]`, xác nhận `2 [MINOR]` từ Audit Run 1).
- **Trạng thái**: Chuyển `- **Status**: Approved` và chốt `[PLAN_APPROVED]`.

[PLAN_APPROVED]
