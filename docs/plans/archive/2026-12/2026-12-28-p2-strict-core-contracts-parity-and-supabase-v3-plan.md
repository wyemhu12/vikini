# Implementation Plan: Vikini P2 — Scoped `noUncheckedIndexedAccess` Core Ratchet, Automated Contract Parity Gate & Supabase CLI v3.8.0 Standardization

- **Ngày tạo**: 2026-12-28
- **Status**: Completed
- **Revision**: 1
- **Risk Tier**: Tier 2 — High-Risk (`src/lib/core/ssrfGuard.server.ts`, `supabase/AGENTS.md`, `.agents/rules/01-workflow.md`, `.agents/skills/database-migration/SKILL.md`, `.agents/README.md`, `package.json`)
- **Author**: Subagent @planner (`[PLANNER_MODEL: Gemini 4 Neon (High)]`)

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Triển khai trọn gói **Vikini P2 (Pragmatic Full P2 Package)** gồm 3 hạng mục độc lập nhưng bổ trợ nhau nhằm khóa chặt an toàn chỉ mục TypeScript ở tầng lõi, ngăn trôi hợp đồng API giữa tài liệu sống và Zod v4 runtime, và chuẩn hóa toàn bộ quy trình Supabase CLI sang v3.8.0:

1. **P2.1 — Scoped `noUncheckedIndexedAccess: true` Core Ratchet**:
   - Tạo `tsconfig.strict-core.json` kế thừa `./tsconfig.json`, bật `"noUncheckedIndexedAccess": true` và `"incremental": false` (tránh ghi đè `tsconfig.tsbuildinfo`), khóa phạm vi biên dịch vào toàn bộ tệp production trong `src/lib/core/**/*.ts` và `src/lib/utils/**/*.ts` (`57` tệp gốc + `3` tệp import bắc cầu `src/lib/env.ts`, `src/types/database.types.ts`, `src/types/files.ts`, loại trừ `**/*.test.ts`, `**/*.spec.ts`, `stryker-tmp`, `.stryker-tmp`, `reports`).
   - Xử lý triệt để toàn bộ **`35` lỗi biên dịch** trên **`7` tệp** thuộc `src/lib/core/` (`batchGenQuota.ts`, `encryption.ts`, `imageBatchLimits.ts`, `modelAccess.ts`, `modelRegistry.ts`, `rankConfigs.ts`, `ssrfGuard.server.ts`) bằng các phép thu hẹp kiểu (type narrowing) và guard tường minh — **tuyệt đối không dùng toán tử `!` (non-null assertion)** và bảo toàn 100% hành vi runtime hiện có (đồng thời nâng cấp tách chuỗi case-insensitive `/::ffff:/i` trong `ssrfGuard.server.ts` và phòng thủ prototype-key `Object.hasOwn` trong `clampGeminiThinkingLevel`).
   - Bổ sung co-located unit tests cho các nhánh guard mới hoặc nhánh chưa phủ trong `imageBatchLimits.test.ts`, `modelRegistry.test.ts`, `rankConfigs.test.ts`, và `ssrfGuard.server.test.ts`.
   - Nối chốt chặn vào `package.json`: thêm `"type-check:core": "tsc -p tsconfig.strict-core.json --noEmit"` và cập nhật `"type-check": "tsc --noEmit && tsc -p tsconfig.strict-core.json --noEmit"` để cả `npm run type-check` lẫn `npm run verify` tự động khóa hồi quy vĩnh viễn.

2. **P2.2 — Automated Contract Parity Gate (`docs/contracts.md` <-> Live Runtime Zod v4 Schemas)**:
   - Tách toàn bộ inline Zod schemas của các endpoint được tài liệu hóa trong `docs/contracts.md` ra tệp `validators.ts` đồng cấp (`src/app/api/user/default-model/validators.ts` và `src/app/api/projects/validators.ts`), tuân thủ tuyệt đối quy tắc Next.js 16 App Router (cấm export symbol ngoài route handler từ `src/app/api/**/route.ts`).
   - Khắc phục **100% các độ lệch thực tế** vừa phát hiện trong `docs/contracts.md` so với Zod schemas đang chạy (bổ sung trường alias `instruction?` và độ tùy chọn thực tế trên `CreateGemRequest`/`UpdateGemRequest`; sửa `KnowledgeSearchRequest` từ `matchThreshold`/`matchCount` sang `threshold`/`limit`; sửa chú thích độ dài `BranchConversationRequest.titlePrefix` `40` → `50`; nâng cấp 3 mục văn xuôi Novelcrafter thành 4 TS interfaces tường minh `ChapterQuickCheckRequest`, `CodexExtractRequest`, `WorkshopContextSelection`, `WorkshopChatRequest`, đồng thời sửa `maxDuration` `30→60` và `60→180` cùng các trường ảo `storyBible`/`activeChapterId`/`scenes` trên `CodexExtractRequest`).
   - Tạo `tests/architecture/contractsParity.test.ts` (chạy tự động trong `npm run test:run`, tuân thủ `AF-01..AF-07`: không `any`, không `console.log`, không real timer, không `try/catch` để giữ sạch `assessTestIntegrity`). Bộ kiểm thử dùng TypeScript Compiler API (`typescript`) phân tích mọi `interface` trong `docs/contracts.md` và đối chiếu tự động bằng danh mục đóng (closed-world manifest): `20` cặp so khớp khóa chính xác (`exact`), `1` cặp tập con cho phép (`MessageMeta` ⊇ `assistantMetaSchema`), kiểm chứng trực tiếp `z.discriminatedUnion` trên `postMessageSchema`, đối chiếu `19` interface response/entity/SSE không dùng Zod input, kèm bộ Negative Probes chứng minh bộ so khớp phát hiện khóa thiếu, khóa thừa, interface không tồn tại và interface chưa phân loại.

3. **P2.3 — Complete Supabase CLI v3.8.0 Standardization (`--remote` + `--yes` + `--read-only`)**:
   - Chuẩn hóa `package.json:10` `"db:types"` từ cờ v2 `--project-id otqhztwogsvsfeuwhrom` sang cú pháp v3.8.0 đã xác minh thực nghiệm: `supabase gen types typescript --remote=otqhztwogsvsfeuwhrom --schema public > src/types/database.types.ts` (giữ redirect `>` trong script `package.json` chạy qua `cmd.exe` để bảo toàn UTF-8, và chạy probe đọc-chỉ ra stdout khi thực thi mà không ghi đè `src/types/database.types.ts`).
   - Cập nhật đồng bộ toàn bộ tài liệu quản trị đang hoạt động (`supabase/AGENTS.md`, `.agents/skills/database-migration/SKILL.md`, `.agents/rules/01-workflow.md`, `.agents/README.md`) sang chuẩn CLI v3.8.0 (mặc định cục bộ; bắt buộc `--remote` cho DB hosted, `--yes` cho lệnh ghi không tương tác, và `--read-only` cho truy vấn xác minh hậu kiểm).
   - Giữ nghiêm mọi trần ngân sách quản trị (`always_on <= 6,000` ký tự và `0` bảng GFM; `supabase/AGENTS.md <= 24,000` bytes; `docs/CHANGELOG.md < 35,000` bytes với tổng heading `260 → 261`).

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** bật `noUncheckedIndexedAccess: true` trên toàn repo (`tsconfig.json`) hay trên `src/lib/features/**`, `src/app/**`, `src/components/**`, `scripts/**`, `.agents/scripts/**`, `tests/**` trong P2 (phạm vi P2.1 là ratchet lõi `src/lib/core/**/*.ts` và `src/lib/utils/**/*.ts`; mở rộng sang `src/lib/features/**` để sang đợt sau).
- **KHÔNG** bật `exactOptionalPropertyTypes: true` trong `tsconfig.strict-core.json` (có thể phát sinh xung đột hàng loạt với thuộc tính optional `?: T | undefined` hiện có).
- **KHÔNG** thay đổi kiểu xuất khẩu của `DEFAULT_IMAGE_BATCH_LIMITS` / `BATCH_GEN_LIMITS` (`Record<string, BatchGenLimitConfig>` trong `src/lib/core/imageBatchLimits.ts:20` và `src/lib/core/batchGenQuota.ts:18`) để tránh phá vỡ mọi caller bên ngoài đang truy cập bằng khóa `string` động (`src/app/admin/components/RankConfigCard.tsx:97`, `src/app/api/batch-gen-quota/route.ts:34`).
- **KHÔNG** sửa đổi tệp kế hoạch lịch sử hoặc bản lưu trữ (`docs/plans/archive/**`, `docs/archive/**`) hay các câu log gợi ý cũ trong script chẩn đoán thủ công (`scripts/check-tables.ts:165`, `scripts/run-migration-simple.ts:41`).
- **KHÔNG** chỉnh sửa `.agents/scripts/code-freeze-guard.js`, `.agents/scripts/command-policy.js`, hay `.agents/scripts/hooks/verify-state.js` vì `npm run type-check` và `npm run verify` đã nằm sẵn trong allowlist và bộ xóa cờ `dirty` (`.agents/scripts/command-policy.js:558`, `.agents/scripts/hooks/post-tool-use.js:58-62`).
- **KHÔNG** thêm `npx supabase gen types` ghi đè vào `src/types/database.types.ts` nếu không có thay đổi migration DB trong P2 (chỉ chạy dry probe ra stdout để xác minh CLI v3.8.0 hoạt động đúng chuẩn UTF-8).
- **KHÔNG** nâng cấp phiên bản major của `typescript` (`5.9.3 → 7.x`) hay `vitest` (`4.1.12 → 5.x`) trong P2.
- **KHÔNG** thay đổi giao diện UI (`.tsx`), CSS, hay tệp dịch song ngữ (`src/lib/utils/translations/{vi,en}.ts`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Quản Trị & Mã Nguồn Đã Đọc (`read_file`)

- `.agents/rules/00-core.md` — Quy chuẩn TS strict (cấm `any`), cấm `console.log`, cấm lệnh git đột biến, bắt buộc co-located `*.test.ts`.
- `.agents/rules/01-workflow.md` — Quy trình Tier 2 (`@planner` ↔ `@reviewer` + Independent Critic Pass), Code Freeze V3.1, trần ký tự/byte.
- `.agents/rules/02-bilingual-writing.md` — Chuẩn viết STE-lite song ngữ cho kế hoạch và `docs/CHANGELOG.md`.
- `docs/plans/README.md` — Quy ước cấu trúc thư mục `docs/plans/active/` và vòng đời lưu trữ `docs/plans/archive/YYYY-MM/`.
- `src/lib/AGENTS.md` — Ranh giới tự động `AF-01..AF-07`, yêu cầu `/blast-radius`, và bắt buộc co-located unit tests.
- `src/app/api/AGENTS.md` — Quy chuẩn thin API route, xác thực Zod, và bảng `maxDuration` (`src/app/api/projects/[id]/knowledge/route.ts:7` = `60s`, `src/app/api/novelcrafter/quick-check/route.ts:6` = `60s`, `src/app/api/novelcrafter/codex-extract/route.ts:6` = `180s`).
- `supabase/AGENTS.md` — Chuẩn migration và quy trình Auto-Apply hiện đang mang cờ cũ `--linked`.
- `.agents/README.md`, `docs/contracts.md` (toàn văn 751 dòng), `docs/CHANGELOG.md`, `package.json`, `tsconfig.json`, `eslint.config.mjs`.
- `.agents/scripts/code-freeze-guard.js`, `.agents/scripts/plan-scope.js`, `.agents/scripts/command-policy.js`, `.agents/scripts/hooks/verify-state.js`, `.agents/scripts/hooks/post-tool-use.js`, `.agents/scripts/code-freeze-guard.test.ts`, `scripts/verify-plan.mjs`, `scripts/verify-docs.mjs`, `scripts/sync-plans-index.mjs`.
- Toàn bộ 7 tệp lõi P2.1 + các tệp test đồng vị (`batchGenQuota.ts`, `encryption.ts`, `imageBatchLimits.ts`, `modelAccess.ts`, `modelRegistry.ts`, `rankConfigs.ts`, `ssrfGuard.server.ts`) và toàn bộ 11 tệp validators/route liên quan P2.2.

#### Skills Loaded & Applied

- **`.agents/skills/database-migration/SKILL.md`**: Đối soát toàn bộ mục §6.1–§6.4 để chuẩn hóa sang Supabase CLI v3.8.0 (`--remote`, `--yes`, `--read-only`) mà vẫn bảo toàn nguyên vẹn các lệnh cấm an toàn (`--include-all`, `--status reverted`, và xác nhận destructive DDL).
- **`.agents/skills/api-patterns/SKILL.md`**: Bảo đảm việc tách schema ra `validators.ts` trên `src/app/api/user/default-model/` và `src/app/api/projects/**` giữ nguyên chuẩn `AppError` / `ValidationError` / `success()` / `errorFromAppError()` và quy tắc cấm non-route export trên Next.js 16 App Router.
- **`.agents/skills/vikini-investigate/SKILL.md` (Mode 4: `/blast-radius`)**: Truy vết toàn bộ caller tĩnh/động và test mocks cho 7 module `src/lib/core/` và 5 API routes trước khi chốt thiết kế sửa đổi.

---

### 3. Assumptions & Cross-Task Dependencies

#### Bằng Chứng Khảo Sát Thực Nghiệm (`[SRC]` / `[CMD]` / `[URL]`)

1. **P2.1 — Kiểm Chứng Chính Xác Chương Trình Biên Dịch `tsconfig.strict-core.json`**:
   - `[CMD]` Chạy mô phỏng trực tiếp bằng TypeScript 5.9.3 Compiler API (`ts.createProgram` kế thừa `tsconfig.json:1-36`, bật `noUncheckedIndexedAccess: true`, `incremental: false`, `include: ["src/lib/core/**/*.ts", "src/lib/utils/**/*.ts"]`, `exclude: ["node_modules", "stryker-tmp", ".stryker-tmp", "reports", "**/*.test.ts", "**/*.spec.ts"]`):
     - Tổng tệp gốc: **`57`** tệp production `.ts` (`0` tệp `.tsx`).
     - Tệp ngoài `core/` & `utils/` được import bắc cầu vào chương trình biên dịch: chỉ đúng **`3`** tệp — `src/lib/env.ts`, `src/types/database.types.ts`, và `src/types/files.ts` — tất cả phát sinh **`0`** lỗi.
     - Toàn bộ `src/lib/utils/**/*.ts`: **`0`** lỗi.
     - Toàn bộ `src/lib/core/**/*.ts`: đúng **`35`** lỗi trên **`7`** tệp:

|  #  | Tệp (`[SRC]`)                      | Số lỗi | Dòng & Mã Lỗi Chính Xác (`[CMD]`)                                                                                            | Nguyên Nhân Gốc                                                                                                                                               |
| :-: | :--------------------------------- | :----: | :--------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `src/lib/core/batchGenQuota.ts`    |   4    | `182` (`TS18048`), `185` (`TS18048`), `190` (`TS18048` ×2)                                                                   | `BATCH_GEN_LIMITS` có kiểu `Record<string, BatchGenLimitConfig>` nên truy cập `.not_whitelisted` và `[rank]` trả về `BatchGenLimitConfig \| undefined`.       |
|  2  | `src/lib/core/encryption.ts`       |   17   | `109`–`115` (`TS2532`/`TS2345` ×7), `120`–`122` (`TS2769` ×3), `139`–`144` (`TS2532`/`TS2345` ×5), `149`–`150` (`TS2769` ×2) | `parts = textStr.split(":")` có phần tử `parts[0]`, `parts[1]`, `parts[2]` mang kiểu `string \| undefined` dù đã kiểm tra `parts.length === 3` hoặc `2`.      |
|  3  | `src/lib/core/imageBatchLimits.ts` |   1    | `150` (`TS2322`)                                                                                                             | TypeScript không thu hẹp lặp lại biểu thức chỉ mục động `fallback.quotas[size]` sau `typeof fallback.quotas[size] === "number"`.                              |
|  4  | `src/lib/core/modelAccess.ts`      |   1    | `44` (`TS2322`)                                                                                                              | `MODEL_ALIASES[trimmed]` trả `string \| undefined`; `isSelectableChatModelId(unknown)` không phải type predicate nên không thu hẹp `mapped` thành `string`.   |
|  5  | `src/lib/core/modelRegistry.ts`    |   4    | `440` (`TS2322`), `542` (`TS2538`), `543` (`TS2322`), `545` (`TS2322`)                                                       | `MODEL_ALIASES[raw]` (L440) trả `string \| undefined`; `supported[supported.length - 1]` và `supported[0]` (L541–545) trả `GeminiThinkingLevel \| undefined`. |
|  6  | `src/lib/core/rankConfigs.ts`      |   2    | `100` (`TS2322`), `102` (`TS18048`)                                                                                          | `DEFAULT_IMAGE_BATCH_LIMITS.basic` trả `BatchGenLimitConfig \| undefined` khi spread trong `BASIC_FALLBACK_CONFIG`.                                           |
|  7  | `src/lib/core/ssrfGuard.server.ts` |   6    | `81`–`82` (`TS2345` ×2), `163` (`TS18048` ×2), `167` (`TS18048`), `335` (`TS2532`)                                           | `parts[parts.length - 1]` (L80), `addresses[0]` (L162), và `contentType.split(";")[0]` (L335) đều mang kiểu `T \| undefined`.                                 |

- `[SRC]` Tương thích hooks & governance scripts cho `package.json` `"type-check"`:
  - `.agents/scripts/command-policy.js:557-560` cho phép sẵn `npm run type-check` và `npm run verify`.
  - `.agents/scripts/hooks/post-tool-use.js:58-62` nhận diện `["npm", "run", "type-check"]` và `["npm", "run", "verify"]` để xóa trạng thái `dirty` trong `.verify_state.json` (`.agents/scripts/hooks/verify-state.js` không phụ thuộc tên script).
  - `.agents/scripts/code-freeze-guard.js:126-135` liệt kê `package.json` trong `TEST_INFRA_FILES` (mở khóa tự động qua V3.1 Ask-Once khi được khai báo `[MODIFY]` trong plan đã duyệt).
  - **Ràng buộc thứ tự lưu trữ bắt buộc (`[SRC]` `.agents/scripts/code-freeze-guard.test.ts:116-124`)**: Bài test `identifies all TEST_INFRA_FILES as Test Infrastructure Guard` gọi `decide({ targetFile: "package.json" })` đọc trực tiếp `docs/plans/active/` trên đĩa; nếu plan này vẫn còn nằm ở `docs/plans/active/` với trạng thái `Approved` khi chạy `npm run test:run` cuối cùng, `decide` sẽ trả `"allow"` thay vì `"force_ask"` làm fail bài test đó. Vì vậy **BẮT BUỘC** đóng `Status: Completed`, di chuyển plan sang `docs/plans/archive/2026-12/` và chạy `node scripts/sync-plans-index.mjs` **TRƯỚC** lượt `npm.cmd run verify` / `npm.cmd run test:run` cuối cùng!
- `[URL]` `https://www.typescriptlang.org/tsconfig/#noUncheckedIndexedAccess` & hướng dẫn TypeScript 5.9 overlay config (`extends` + `incremental: false`): cấu hình overlay giữ nguyên `tsconfig.json` cho `next build`, tránh xung đột cache `tsconfig.tsbuildinfo`, và buộc mọi mã mới trong `core/` + `utils/` đạt 0 lỗi chỉ mục.

2. **P2.2 — Bảng Đối Chiếu Toàn Diện Độ Lệch Hợp Đồng (`docs/contracts.md` <-> Live Zod v4 Schemas)**:
   - `[CMD]` Phân tích AST bằng TypeScript Compiler API trên toàn bộ `docs/contracts.md:1-751` ghi nhận chính xác **`34`** top-level `interface` hiện hữu (cộng **`4`** interface Novelcrafter sẽ chuẩn hóa từ văn xuôi ở `docs/contracts.md:446-462` thành **`38`** top-level `interface` tổng cộng).
   - `[CMD]` Kiểm chứng trực tiếp runtime Zod `4.6.7`: trong Zod v4, `.refine()` và `.superRefine()` giữ nguyên `def.type === "object"` và `.shape` trực tiếp (khác Zod v3), `.extend()` trả về `ZodObject` có `.shape`, `.optional()`/`.nullable()`/`.default()` bọc qua `def.innerType`, `.transform()`/`.pipe()` bọc qua `def.in`, và `z.discriminatedUnion()`/`z.union()` phơi bày mảng nhánh tại `def.options` (`[URL]` `https://zod.dev/v4`).
   - **Bảng kiểm kê độ lệch thực tế phát hiện được (`[SRC]` đối chiếu 1:1)**:

| Hợp Đồng (`docs/contracts.md`)                                                                                                                                                                                                                                                                                                                                                          | Live Zod Schema (`[SRC]`)                                                                                                    | Trạng Thái Trước P2                                                                                                                                                                                            | Hành Động P2.2                                                                                                                               |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChatStreamRequest` (`docs/contracts.md:309-331`)                                                                                                                                                                                                                                                                                                                                       | `chatStreamRequestSchema` (`src/app/api/chat-stream/validators.ts:14-29`)                                                    | Khớp 14/14 khóa (0 lệch)                                                                                                                                                                                       | Khóa `exact` parity                                                                                                                          |
| `ChatStreamRequest.strataSampling` (`docs/contracts.md:323-330`)                                                                                                                                                                                                                                                                                                                        | `strataSamplingSchema` (`src/app/api/chat-stream/validators.ts:5-12`)                                                        | Khớp 6/6 khóa (0 lệch)                                                                                                                                                                                         | Khóa `exact` nested parity                                                                                                                   |
| `UpdateDefaultModelRequest` (`docs/contracts.md:479-481`)                                                                                                                                                                                                                                                                                                                               | `patchDefaultModelSchema` (`src/app/api/user/default-model/route.ts:24-26`)                                                  | Khớp 1/1 khóa; **inline trong `route.ts`**                                                                                                                                                                     | Tách sang `src/app/api/user/default-model/validators.ts`; khóa `exact`                                                                       |
| `CreateGemRequest` (`docs/contracts.md:494-500`)                                                                                                                                                                                                                                                                                                                                        | `createGemSchema` (`src/app/api/gems/validators.ts:5-12`)                                                                    | **LỆCH THỰC TẾ**: doc thiếu `instruction?` (alias cũ được route chấp nhận) và đánh dấu bắt buộc các trường đang `.optional()`                                                                                  | Cập nhật `docs/contracts.md` thêm `instruction?: string` + optionality đúng runtime; khóa `exact`                                            |
| `UpdateGemRequest` (`docs/contracts.md:503-510`)                                                                                                                                                                                                                                                                                                                                        | `updateGemSchema` (`src/app/api/gems/validators.ts:16-24`)                                                                   | **LỆCH THỰC TẾ**: doc thiếu `instruction?`                                                                                                                                                                     | Cập nhật `docs/contracts.md` thêm `instruction?: string`; khóa `exact`                                                                       |
| `DeleteGemRequest` (`docs/contracts.md:513-515`)                                                                                                                                                                                                                                                                                                                                        | `deleteGemSchema` (`src/app/api/gems/validators.ts:28-30`)                                                                   | Khớp 1/1 khóa (0 lệch)                                                                                                                                                                                         | Khóa `exact` parity                                                                                                                          |
| `CreateConversationRequest` (`docs/contracts.md:524-528`)                                                                                                                                                                                                                                                                                                                               | `createConversationSchema` (`src/app/api/conversations/validators.ts:23-27`)                                                 | Khớp 3/3 khóa (0 lệch)                                                                                                                                                                                         | Khóa `exact` parity                                                                                                                          |
| `UpdateConversationRequest` (`docs/contracts.md:531-538`)                                                                                                                                                                                                                                                                                                                               | `updateConversationSchema` (`src/app/api/conversations/validators.ts:31-38`)                                                 | Khớp 6/6 khóa (0 lệch)                                                                                                                                                                                         | Khóa `exact` parity                                                                                                                          |
| `BranchConversationRequest` (`docs/contracts.md:541-544`)                                                                                                                                                                                                                                                                                                                               | `branchConversationSchema` (`src/app/api/conversations/validators.ts:48-51`)                                                 | Khớp 2/2 khóa; **lệch chú thích** `max 40` vs runtime `.max(50)`                                                                                                                                               | Sửa chú thích `40 → 50`; khóa `exact` parity                                                                                                 |
| `CreateProjectRequest` (`docs/contracts.md:555-560`)                                                                                                                                                                                                                                                                                                                                    | `createProjectSchema` (`src/app/api/projects/route.ts:22-30`)                                                                | Khớp 4/4 khóa; **inline trong `route.ts`**                                                                                                                                                                     | Tách sang `src/app/api/projects/validators.ts`; khóa `exact`                                                                                 |
| `UpdateProjectRequest` (`docs/contracts.md:565-570`)                                                                                                                                                                                                                                                                                                                                    | `updateProjectSchema` (`src/app/api/projects/[id]/route.ts:18-26`)                                                           | Khớp 4/4 khóa; **inline trong `route.ts`**                                                                                                                                                                     | Tách sang `src/app/api/projects/validators.ts`; khóa `exact`                                                                                 |
| `UploadDocumentRequest` (`docs/contracts.md:576-580`)                                                                                                                                                                                                                                                                                                                                   | `uploadSchema` (`src/app/api/projects/[id]/knowledge/route.ts:72-76`)                                                        | Khớp 3/3 khóa; **inline trong `route.ts`**                                                                                                                                                                     | Tách sang `src/app/api/projects/validators.ts` (`uploadDocumentSchema`); giữ `maxDuration` ở dòng 7; khóa `exact`                            |
| `KnowledgeSearchRequest` (`docs/contracts.md:583-587`)                                                                                                                                                                                                                                                                                                                                  | `searchSchema` (`src/app/api/projects/[id]/knowledge/search/route.ts:22-26`)                                                 | **LỆCH NGHIÊM TRỌNG**: doc ghi `matchThreshold`, `matchCount` (tên tham số RPC SQL) trong khi API runtime nhận `threshold`, `limit`! Inline trong `route.ts`                                                   | Tách sang `src/app/api/projects/validators.ts` (`knowledgeSearchSchema`); sửa `docs/contracts.md` sang `threshold?` & `limit?`; khóa `exact` |
| `WebSearchSource` (`docs/contracts.md:116-119`)                                                                                                                                                                                                                                                                                                                                         | `assistantMetaSchema.shape.sources` element (`src/app/api/messages/validators.ts:46-49`)                                     | Khớp 2/2 khóa (0 lệch)                                                                                                                                                                                         | Khóa `exact` element parity                                                                                                                  |
| `RagSource` (`docs/contracts.md:121-126`)                                                                                                                                                                                                                                                                                                                                               | `assistantMetaSchema.shape.ragSources` element (`src/app/api/messages/validators.ts:64-69`)                                  | Khớp 4/4 khóa (0 lệch)                                                                                                                                                                                         | Khóa `exact` element parity                                                                                                                  |
| `MessageMeta.compare` (`docs/contracts.md:82-87`)                                                                                                                                                                                                                                                                                                                                       | `compareMetaSchema` (`src/app/api/messages/validators.ts:19-28`)                                                             | Khớp 4/4 khóa (0 lệch)                                                                                                                                                                                         | Khóa `exact` nested parity                                                                                                                   |
| `MessageMeta` (`docs/contracts.md:53-114`)                                                                                                                                                                                                                                                                                                                                              | `assistantMetaSchema` (`src/app/api/messages/validators.ts:31-90`)                                                           | Toàn bộ 18/18 khóa allowlist của `assistantMetaSchema` đều có trong `MessageMeta`                                                                                                                              | Khóa `subset` parity (`assistantMetaSchema ⊆ MessageMeta`)                                                                                   |
| Novelcrafter Quick Check (`docs/contracts.md:446-450`)                                                                                                                                                                                                                                                                                                                                  | `ChapterQuickCheckRequestSchema` (`src/lib/features/novelcrafter/quickCheckTypes.ts:19-34`)                                  | **LỆCH THỰC TẾ**: văn xuôi ghi `maxDuration = 30` (thực tế `src/app/api/novelcrafter/quick-check/route.ts:6` = `60`) và thiếu `model?`                                                                         | Chuẩn hóa thành `interface ChapterQuickCheckRequest` (6 khóa) + sửa `maxDuration = 60`; khóa `exact`                                         |
| Novelcrafter Codex Extract (`docs/contracts.md:452-456`)                                                                                                                                                                                                                                                                                                                                | `CodexExtractRequestSchema` (`src/lib/features/novelcrafter/codexExtract.ts:24-49`)                                          | **LỆCH NGHIÊM TRỌNG**: văn xuôi ghi `maxDuration = 60` (thực tế `src/app/api/novelcrafter/codex-extract/route.ts:6` = `180`), ghi trường ảo `storyBible`/`activeChapterId`/`scenes` và thiếu `existingEntries` | Chuẩn hóa thành `interface CodexExtractRequest` (5 khóa thực tế) + sửa `maxDuration = 180`; khóa `exact`                                     |
| Novelcrafter Workshop Chat (`docs/contracts.md:458-462`)                                                                                                                                                                                                                                                                                                                                | `WorkshopChatRequestSchema` + `WorkshopContextSelectionSchema` (`src/lib/features/novelcrafter/workshopChatPrompt.ts:41-76`) | **LỆCH THỰC TẾ**: văn xuôi thiếu `aiOutputLanguage?`                                                                                                                                                           | Chuẩn hóa thành `interface WorkshopContextSelection` (7 khóa) & `interface WorkshopChatRequest` (14 khóa); khóa `exact`                      |
| 19 Response / Entity / SSE interfaces (`Conversation`, `Message`, `Gem`, `GemForClient`, `FileItem`, `Profile`, `RankConfig`, `RankFeatures`, `Project`, `KnowledgeDocument`, `TokenEventPayload`, `ThinkingEventPayload`, `DoneEventPayload`, `ErrorEventPayload`, `AllowedModelsResponse`, `UpdateDefaultModelResponse`, `KnowledgeSearchResult`, `SuccessResponse`, `ErrorResponse`) | Không phải inbound Zod request schema                                                                                        | Thuần response/DB entity/SSE output                                                                                                                                                                            | Ghi nhận tường minh trong `NON_ZOD_CONTRACT_INTERFACES` (closed-world accounting — cấm stale entry và cấm interface mới bị bỏ quên)          |

3. **P2.3 — Kiểm Chứng Thực Nghiệm Supabase CLI `v3.8.0` & Trần Ngân Sách Quản Trị**:
   - `[CMD]` `npx.cmd supabase --version` → `3.8.0`.
   - `[CMD]` Đầu ra `--help` của 5 lệnh mục tiêu trên CLI `v3.8.0`:
     - `gen types`: `TARGET: Local by default. Pass --remote for the linked project, or --remote=<ref|branch|url>.` (Ví dụ chính thức: `supabase gen types --schema public --remote=<ref>`; cờ `--project-id` đã bị loại bỏ khỏi bảng `FLAGS`).
     - `db push`: `TARGET: Local by default. Pass --remote...` + Global flag `--yes` (`answer yes to all prompts; hosted changes only accept this flag or SUPABASE_YES exported in your shell, never supabase/.env or another .env file`).
     - `db query`: `TARGET: Local by default. Pass --remote...`; cờ `--file, -f` và `--read-only` (`Runs the statement in a read-only transaction; a hosted target needs no confirmation.`); thao tác ghi hosted dùng `--remote --yes -f <file>`.
     - `migration list`: `TARGET: Local by default. Pass --remote...` → bắt buộc dùng `npx supabase migration list --remote`.
     - `migration repair`: `TARGET: Local by default. Pass --remote...`; `--status <applied|reverted>` + `--remote --yes`.
   - `[SRC]` `supabase/.temp/project-ref:1` chứa `otqhztwogsvsfeuwhrom`, khớp với `package.json:10`.
   - `[CMD]` `git grep` trên toàn bộ tệp active (`.agents/`, `supabase/`, `scripts/`, `package.json`, active `docs/`) chỉ ra đúng **5 tệp vận hành đang dùng cờ v2**:
     1. `package.json:10` (`--project-id otqhztwogsvsfeuwhrom`)
     2. `supabase/AGENTS.md:16-19` (`--linked` + thiếu `--remote`/`--yes`/`--read-only`)
     3. `.agents/skills/database-migration/SKILL.md:96-135` (`--linked` + thiếu `--remote`/`--yes`/`--read-only`)
     4. `.agents/rules/01-workflow.md:23` (`Auto-Apply --linked`)
     5. `.agents/README.md:57` (`Auto-Apply SQL Migrations (--linked)`)
   - `[CMD]` Dư địa trần ngân sách quản trị hiện tại (`node scripts/verify-docs.mjs --strict-shorthand` + đo byte thực tế):
     - `.agents/rules/00-core.md`: `2,254` chars / `2,256` bytes (`always_on`, `0` tables).
     - `.agents/rules/01-workflow.md`: `3,191` chars / `3,225` bytes (`always_on`, `0` tables). Tổng `always_on` = `5,445 / 6,000` chars (dư `555` chars; đổi `--linked` → `--remote` chênh lệch `0` ký tự!).
     - `supabase/AGENTS.md`: `1,673` bytes (`<= 24,000` bytes, dư `22,327` bytes).
     - `.agents/skills/database-migration/SKILL.md`: `5,168` bytes (không có `references/`, không bị trần 4 KB).
     - `docs/CHANGELOG.md`: `26,709` bytes (`< 35,000` bytes, dư `8,291` bytes; tổng heading hiện tại `15 + 245 = 260` → sau P2 đạt `261`, không cần xoay vòng archive).

#### Phân Tích Tác Động (`/blast-radius`)

| Caller                                                                                                 | `file:line`                                                                                                                                                                                                                                                     | Tầng | Cách Tham Chiếu        | Usage Pattern                                                | Compatible?                                                                                    |
| :----------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--: | :--------------------- | :----------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| `RankConfigCard.tsx`                                                                                   | `src/app/admin/components/RankConfigCard.tsx:5,97`                                                                                                                                                                                                              |  1   | `static import`        | `DEFAULT_IMAGE_BATCH_LIMITS[config.rank]`                    | **Yes** — giữ nguyên chữ ký `Record<string, BatchGenLimitConfig>`                              |
| `batch-gen-quota/route.ts`                                                                             | `src/app/api/batch-gen-quota/route.ts:14,34`                                                                                                                                                                                                                    |  1   | `static import`        | `BATCH_GEN_LIMITS.not_whitelisted`                           | **Yes** — giữ nguyên export `BATCH_GEN_LIMITS`                                                 |
| `chatStreamCore.ts`, `gemini-stream.ts`, `useThinkingLevel.ts`, `streamProviders.server.ts`            | `src/app/api/chat-stream/streaming/gemini-stream.ts:8-9`, `src/app/features/chat/components/hooks/useThinkingLevel.ts:8,14`, `src/lib/features/novelcrafter/streamProviders.server.ts:21`                                                                       | 1–2  | `static import`        | Gọi `normalizeModelForApi()` và `clampGeminiThinkingLevel()` | **Yes** — chữ ký và giá trị trả về giữ nguyên 100%                                             |
| `describe-image/route.ts`, `edit-image/route.ts`, `errorAlerting.server.ts`                            | `src/app/api/describe-image/route.ts:8`, `src/app/api/edit-image/route.ts:8`                                                                                                                                                                                    |  1   | `static import`        | Gọi `fetchSafeImage()`                                       | **Yes** — giữ nguyên chữ ký và lỗi `ValidationError`                                           |
| `gallery/route.ts`, `gallery/[id]/route.ts`, `codexEncryption.server.ts`, `trashPersistence.server.ts` | `src/app/api/gallery/route.ts:5`, `src/lib/features/novelcrafter/codexEncryption.server.ts:61`                                                                                                                                                                  |  1   | `static import`        | Gọi `decryptText()`                                          | **Yes** — giữ nguyên chữ ký và lỗi `Failed to decrypt data`                                    |
| `projects` & `default-model` route tests                                                               | `src/app/api/projects/route.test.ts:41`, `src/app/api/projects/[id]/route.test.ts:39`, `src/app/api/projects/[id]/knowledge/route.test.ts:56`, `src/app/api/projects/[id]/knowledge/search/route.test.ts:47`, `src/app/api/user/default-model/route.test.ts:47` |  1   | `static import` (test) | Import `{ GET, POST, PATCH, DELETE }` từ `./route`           | **Yes** — chỉ tách schema ra sibling `validators.ts`, không đổi route exports hay mock factory |
| `generate-image/route.test.ts`, `modelDisplay.test.ts`, `promptStudioPersistence.server.test.ts`       | `src/app/api/generate-image/route.test.ts:138`, `src/lib/features/novelcrafter/modelDisplay.test.ts:10`, `src/lib/features/novelcrafter/promptStudioPersistence.server.test.ts:18`                                                                              | 1–2  | `mock`                 | `vi.mock` / `vi.fn` cho core modules                         | **Yes** — chạy lại toàn bộ trong `npm run test:run`                                            |

---

### 4. Bảng Verified Versions (2026)

| Gói / Công Cụ    | Phiên Bản Khai Báo / Cài Đặt | Registry Latest (`[CMD]`) | Nguồn Xác Minh (`[SRC]` / `[CMD]` / `[URL]`)                                                                                                       | Vai Trò Trong P2                                                                                                       |
| :--------------- | :--------------------------- | :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| `typescript`     | `^5.9.3` (giữ nguyên)        | `7.1.2`                   | `package.json:112` `[SRC]`, `npm.cmd view typescript version` `[CMD]`, `https://www.typescriptlang.org/tsconfig/#noUncheckedIndexedAccess` `[URL]` | Biên dịch `tsconfig.strict-core.json` (`noUncheckedIndexedAccess: true`) và AST parser trong `contractsParity.test.ts` |
| `zod`            | `^4.6.7`                     | `4.6.7`                   | `package.json:78` `[SRC]`, `npm.cmd view zod version` `[CMD]`, `https://zod.dev/v4` `[URL]`                                                        | Runtime schema introspection (`.shape`, `.def`, `discriminatedUnion`) trong P2.2                                       |
| `supabase` (CLI) | `^3.8.0`                     | `3.8.0`                   | `package.json:110` `[SRC]`, `npx.cmd supabase --version` `[CMD]`, `https://supabase.com/docs/reference/cli` `[URL]`                                | Chuẩn hóa `--remote`, `--yes`, `--read-only` trong P2.3                                                                |
| `vitest`         | `^4.1.12` (giữ nguyên)       | `5.1.2`                   | `package.json:113` `[SRC]`, `npm.cmd view vitest version` `[CMD]`                                                                                  | Chạy `tests/architecture/contractsParity.test.ts` và co-located core unit tests                                        |
| `next`           | `^16.5.3`                    | `16.5.3`                  | `package.json:66` `[SRC]`, `npm.cmd view next version` `[CMD]`                                                                                     | App Router cấm non-route export trong `src/app/api/**/route.ts`                                                        |
| `node`           | `24.x` (`engines`)           | `24.x` LTS                | `package.json:116` `[SRC]`                                                                                                                         | Runtime thực thi `scripts/verify-plan.mjs`, `scripts/verify-docs.mjs`, `tsc`, `vitest`                                 |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

|    Tag     | Đường Dẫn Tệp                                         | Nhóm Guarded       | Mục Đích Thay Đổi                                                                                                                                                                                     |
| :--------: | :---------------------------------------------------- | :----------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  `[NEW]`   | `tsconfig.strict-core.json`                           | —                  | Cấu hình TS overlay bật `noUncheckedIndexedAccess: true` + `incremental: false` cho production `src/lib/core/**/*.ts` và `src/lib/utils/**/*.ts`.                                                     |
| `[MODIFY]` | `package.json`                                        | `test_infra`       | Thêm `type-check:core`, nối `tsconfig.strict-core.json` vào `type-check`, và cập nhật `db:types` sang `--remote=otqhztwogsvsfeuwhrom`.                                                                |
| `[MODIFY]` | `src/lib/core/batchGenQuota.ts`                       | —                  | Thu hẹp `config` bằng `failClosedLimit` / `rankDefaultLimit` (diệt 4 lỗi `TS18048`).                                                                                                                  |
| `[MODIFY]` | `src/lib/core/encryption.ts`                          | —                  | Destructure `[part0, part1, part2] = parts` + kiểm tra `!== undefined` cho GCM và CBC (diệt 17 lỗi).                                                                                                  |
| `[MODIFY]` | `src/lib/core/imageBatchLimits.ts`                    | —                  | Gán `const fallbackQuota = fallback.quotas[size]` trước `typeof` (diệt 1 lỗi `TS2322`).                                                                                                               |
| `[MODIFY]` | `src/lib/core/modelAccess.ts`                         | —                  | Guard `typeof mapped === "string"` trước `isSelectableChatModelId(mapped)` (diệt 1 lỗi `TS2322`).                                                                                                     |
| `[MODIFY]` | `src/lib/core/modelRegistry.ts`                       | —                  | Guard `aliased !== undefined` trong `normalizeModelForApi`; thu hẹp `minSupported`/`maxSupported` + `Object.hasOwn(GEMINI_LEVEL_RANK, requestedLevel)` trong `clampGeminiThinkingLevel` (diệt 4 lỗi). |
| `[MODIFY]` | `src/lib/core/rankConfigs.ts`                         | —                  | Dùng `normalizeImageBatchLimits(undefined, "basic")` trong `BASIC_FALLBACK_CONFIG` và xóa import thừa `DEFAULT_IMAGE_BATCH_LIMITS` (diệt 2 lỗi).                                                      |
| `[MODIFY]` | `src/lib/core/ssrfGuard.server.ts`                    | `sensitive_server` | Tách IPv4-mapped IPv6 bằng `/::ffff:/i` + guard `mappedIpv4 !== undefined`, kiểm tra `const first = addresses[0]; if (!first)` trước vòng lặp, và `(contentType.split(";")[0] ?? "")` (diệt 6 lỗi).   |
| `[MODIFY]` | `src/lib/core/imageBatchLimits.test.ts`               | `test_file`        | Thêm unit test phủ nhánh `else` thiếu `quotas` của `normalizeImageBatchLimits`.                                                                                                                       |
| `[MODIFY]` | `src/lib/core/modelRegistry.test.ts`                  | `test_file`        | Thêm unit test phủ nhánh prototype key (`"constructor"`, `"toString"`) và non-Gemini trong `clampGeminiThinkingLevel`.                                                                                |
| `[MODIFY]` | `src/lib/core/rankConfigs.test.ts`                    | `test_file`        | Thêm assertion xác minh `BASIC_FALLBACK_CONFIG.image_batch_limits` khớp `{ maxBatchSize: 2, quotas: { 2: 10 } }`.                                                                                     |
| `[MODIFY]` | `src/lib/core/ssrfGuard.server.test.ts`               | `test_file`        | Thêm unit test cho `::FFFF:10.0.0.1`, `::FFFF:127.0.0.1`, mảng DNS rỗng, và header `Content-Type` trống.                                                                                              |
|  `[NEW]`   | `src/app/api/user/default-model/validators.ts`        | —                  | Tách `patchDefaultModelSchema` và kiểu `PatchDefaultModelRequest` ra khỏi `route.ts`.                                                                                                                 |
| `[MODIFY]` | `src/app/api/user/default-model/route.ts`             | —                  | Import `patchDefaultModelSchema` từ `./validators`, xóa inline schema và import `zod` thừa.                                                                                                           |
|  `[NEW]`   | `src/app/api/projects/validators.ts`                  | —                  | Tách 4 schema (`createProjectSchema`, `updateProjectSchema`, `uploadDocumentSchema`, `knowledgeSearchSchema`) ra khỏi các `route.ts`.                                                                 |
| `[MODIFY]` | `src/app/api/projects/route.ts`                       | —                  | Import `createProjectSchema` từ `./validators`.                                                                                                                                                       |
| `[MODIFY]` | `src/app/api/projects/[id]/route.ts`                  | —                  | Import `updateProjectSchema` từ `../validators`.                                                                                                                                                      |
| `[MODIFY]` | `src/app/api/projects/[id]/knowledge/route.ts`        | —                  | Import `uploadDocumentSchema` từ `../../validators` (giữ nguyên `export const maxDuration = 60;` ở dòng 7).                                                                                           |
| `[MODIFY]` | `src/app/api/projects/[id]/knowledge/search/route.ts` | —                  | Import `knowledgeSearchSchema` từ `../../../validators`.                                                                                                                                              |
| `[MODIFY]` | `docs/contracts.md`                                   | —                  | Khắc phục toàn bộ độ lệch hợp đồng thực tế (`CreateGemRequest`, `UpdateGemRequest`, `BranchConversationRequest`, `KnowledgeSearchRequest`, và 3 endpoint Novelcrafter).                               |
|  `[NEW]`   | `tests/architecture/contractsParity.test.ts`          | `test_file`        | Cổng kiểm thử tự động TS AST + Zod v4 parity (closed-world manifest + 20 exact + 1 subset + `postMessageSchema` discriminatedUnion + Negative Probes).                                                |
| `[MODIFY]` | `supabase/AGENTS.md`                                  | `protected_infra`  | Chuẩn hóa quy trình Auto-Apply sang Supabase CLI v3.8.0 (`--remote`, `--yes`, `--read-only`).                                                                                                         |
| `[MODIFY]` | `.agents/skills/database-migration/SKILL.md`          | `governance`       | Chuẩn hóa §6.1–§6.4 sang CLI v3.8.0 (`--remote`, `--yes`, `--read-only`), bỏ cờ cũ `--linked`.                                                                                                        |
| `[MODIFY]` | `.agents/rules/01-workflow.md`                        | `governance`       | Cập nhật dòng 23 `(Auto-Apply --linked)` → `(Auto-Apply --remote)` (`0` char delta, `0` bảng GFM).                                                                                                    |
| `[MODIFY]` | `.agents/README.md`                                   | `governance`       | Cập nhật dòng 57 `(--linked)` → `(--remote, CLI v3+)`.                                                                                                                                                |
| `[MODIFY]` | `docs/CHANGELOG.md`                                   | —                  | Bổ sung mục phát hành P2 (`< 35,000` bytes; tổng heading `260 → 261`).                                                                                                                                |
| `[MODIFY]` | `docs/plans/INDEX.md`                                 | —                  | Cập nhật tự động bởi `node scripts/sync-plans-index.mjs` sau khi lưu trữ plan sang `docs/plans/archive/2026-12/`.                                                                                     |

---

### 6. Caller-First Design Sketch

#### 6.1 `tsconfig.strict-core.json` & `package.json` Scripts (P2.1 + P2.3)

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noUncheckedIndexedAccess": true,
    "incremental": false
  },
  "include": ["src/lib/core/**/*.ts", "src/lib/utils/**/*.ts"],
  "exclude": [
    "node_modules",
    "stryker-tmp",
    ".stryker-tmp",
    "reports",
    "**/*.test.ts",
    "**/*.spec.ts"
  ]
}
```

Cập nhật `package.json`:

```json
{
  "scripts": {
    "db:types": "supabase gen types typescript --remote=otqhztwogsvsfeuwhrom --schema public > src/types/database.types.ts",
    "type-check": "tsc --noEmit && tsc -p tsconfig.strict-core.json --noEmit",
    "type-check:core": "tsc -p tsconfig.strict-core.json --noEmit"
  }
}
```

#### 6.2 Idiomatic Narrowing & Guard Fixes cho 7 Core Files (P2.1 — Zero `!`)

1. **`src/lib/core/batchGenQuota.ts:174-182`**:
   ```ts
   const failClosedLimit: BatchGenLimitConfig = BATCH_GEN_LIMITS.not_whitelisted ?? {
     maxBatchSize: 1,
     quotas: {},
   };
   const rankDefaultLimit = Object.hasOwn(BATCH_GEN_LIMITS, rank)
     ? BATCH_GEN_LIMITS[rank]
     : undefined;
   const config: BatchGenLimitConfig = !isApproved
     ? failClosedLimit
     : (limitConfigOverride ?? rankDefaultLimit ?? failClosedLimit);
   ```
2. **`src/lib/core/encryption.ts:105-157`**:
   ```ts
   const parts = textStr.split(":");
   const [part0, part1, part2] = parts;
   const key = getKey();
   // GCM: parts.length === 3 && part0 !== undefined && part1 !== undefined && part2 !== undefined && part0.length === GCM_IV_LENGTH * 2
   // CBC: parts.length === 2 && part0 !== undefined && part1 !== undefined && part0.length === CBC_IV_LENGTH * 2
   ```
3. **`src/lib/core/imageBatchLimits.ts:148-152`**:
   ```ts
   for (let size = 2; size <= maxBatchSize; size += 1) {
     const fallbackQuota = fallback.quotas[size];
     if (typeof fallbackQuota === "number") {
       quotas[size] = fallbackQuota;
     }
   }
   ```
4. **`src/lib/core/modelAccess.ts:41-46`**:
   ```ts
   } else if (Object.hasOwn(MODEL_ALIASES, trimmed)) {
     const mapped = MODEL_ALIASES[trimmed];
     if (typeof mapped === "string" && isSelectableChatModelId(mapped)) {
       canonical = mapped;
     }
   }
   ```
5. **`src/lib/core/modelRegistry.ts:439-441` & `534-546`**:

   ```ts
   // normalizeModelForApi
   if (Object.hasOwn(MODEL_ALIASES, raw)) {
     const aliased = MODEL_ALIASES[raw];
     if (aliased !== undefined) {
       return aliased;
     }
   }

   // clampGeminiThinkingLevel
   const supported = getSupportedGeminiThinkingLevels(modelId);
   const minSupported = supported[0];
   const maxSupported = supported[supported.length - 1];
   if (minSupported === undefined || maxSupported === undefined) return "low";
   if (supported.includes(requestedLevel as GeminiThinkingLevel)) {
     return requestedLevel as GeminiThinkingLevel;
   }
   const reqRank = Object.hasOwn(GEMINI_LEVEL_RANK, requestedLevel)
     ? GEMINI_LEVEL_RANK[requestedLevel as GeminiThinkingLevel]
     : undefined;
   if (reqRank !== undefined && reqRank > GEMINI_LEVEL_RANK[maxSupported]) {
     return maxSupported;
   }
   return minSupported;
   ```

6. **`src/lib/core/rankConfigs.ts:11-15,99-103`**:
   - Xóa `DEFAULT_IMAGE_BATCH_LIMITS` khỏi import (tránh `@typescript-eslint/no-unused-vars`).
   - Thay cụm spread bằng `image_batch_limits: normalizeImageBatchLimits(undefined, "basic"),`.
7. **`src/lib/core/ssrfGuard.server.ts:78-84,150-169,334-336`**:

   ```ts
   // isIpRestricted (case-insensitive split + narrowing)
   if (ipFamily === 6 && /::ffff:/i.test(cleanIp)) {
     const parts = cleanIp.split(/::ffff:/i);
     const mappedIpv4 = parts[parts.length - 1];
     if (mappedIpv4 !== undefined && net.isIP(mappedIpv4) === 4) {
       return blockList.check(mappedIpv4, "ipv4");
     }
   }

   // resolveSafeUrl (extract & guard first before loop)
   const addresses = Array.isArray(rawLookup) ? rawLookup : [rawLookup];
   const first = addresses[0];
   if (!first) {
     throw new ValidationError(`Could not resolve host: ${hostname}`);
   }
   // ... validate every record in addresses ...
   const family: 4 | 6 = first.family === 6 || net.isIP(first.address) === 6 ? 6 : 4;

   // fetchSafeImage
   const normalizedMime = (contentType.split(";")[0] ?? "").trim().toLowerCase();
   ```

#### 6.3 Validator Extraction & Automated Parity Architecture (P2.2)

- **Extracted Sibling Validators (tuân thủ Next.js 16 — 0 non-route export trong `route.ts`)**:
  - `src/app/api/user/default-model/validators.ts`:
    - `export const patchDefaultModelSchema = z.object({ default_model: z.string().trim().min(1, "Model ID cannot be empty").max(100).nullable() });`
    - `export type PatchDefaultModelRequest = z.infer<typeof patchDefaultModelSchema>;`
  - `src/app/api/projects/validators.ts`:
    - `export const createProjectSchema = z.object({ name, description, icon, color });`
    - `export const updateProjectSchema = z.object({ name, description, icon, color });`
    - `export const uploadDocumentSchema = z.object({ filename, content, mimeType });`
    - `export const knowledgeSearchSchema = z.object({ query, threshold, limit });`
- **Core API của `tests/architecture/contractsParity.test.ts`** (không `any`, không `console.log`, không real timer, không `try/catch`):
  - `interface ParsedDocInterface { name: string; keys: string[]; nestedObjectKeys: Record<string, string[]>; }`
  - `extractDocInterfaces(markdown: string): Map<string, ParsedDocInterface>`: Quét mọi block ` ```typescript ... ``` `, gọi `ts.createSourceFile(...)`, duyệt `ts.InterfaceDeclaration` để rút trích `PropertySignature` ở cấp 1 và các `TypeLiteralNode` lồng cấp 2 (như `ChatStreamRequest.strataSampling`, `MessageMeta.compare`).
  - `extractZodObjectKeys(schema: unknown, visited?: Set<unknown>): string[]`: Giải bọc đệ quy đối tượng Zod v4 qua kiểm tra thu hẹp `unknown` (`shape` / `def.shape`, `def.innerType` cho optional/nullable/default/readonly/catch/prefault, `def.in` cho pipe/transform, `def.options` cho union/discriminatedUnion, `def.left` + `def.right` cho intersection, `def.getter()` cho lazy, và hỗ trợ helper `unwrapZodArrayElement(schema)` đọc `def.element` cho `WebSearchSource` và `RagSource`).
  - `compareExactKeys(docKeys: readonly string[] | undefined, schemaKeys: readonly string[]): { ok: boolean; interfaceMissing: boolean; missingInDoc: string[]; extraInDoc: string[] }`
  - `compareSubsetKeys(docKeys: readonly string[] | undefined, allowlistedSchemaKeys: readonly string[]): { ok: boolean; interfaceMissing: boolean; missingInDoc: string[] }`
  - **Closed-World Manifest Check**: Khẳng định tập tên interface trong `docs/contracts.md` bằng đúng hợp rời nhau của `EXACT_TOP_LEVEL_CONTRACTS` (18) ∪ `SUBSET_TOP_LEVEL_CONTRACTS` (1: `MessageMeta`) ∪ `NON_ZOD_CONTRACT_INTERFACES` (19) với `unclassified === []` và `staleEntries === []`.

#### 6.4 Supabase CLI v3.8.0 Command Matrix (P2.3)

| Tác Vụ                       | Cú Pháp Cũ (CLI v2 — Bỏ)                                                                | Cú Pháp Chuẩn Hóa (CLI v3.8.0 — Đã Xác Minh `[CMD]`)                                                        |
| :--------------------------- | :-------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| Sinh `database.types.ts`     | `supabase gen types typescript --project-id otqhztwogsvsfeuwhrom --schema public > ...` | `supabase gen types typescript --remote=otqhztwogsvsfeuwhrom --schema public > src/types/database.types.ts` |
| Liệt kê trạng thái migration | `npx supabase migration list`                                                           | `npx supabase migration list --remote`                                                                      |
| Chạy thử đẩy migration       | `npx supabase db push --dry-run`                                                        | `npx supabase db push --remote --dry-run`                                                                   |
| Đẩy migration lên remote     | `npx supabase db push`                                                                  | `npx supabase db push --remote --yes`                                                                       |
| Fallback áp tệp SQL          | `npx supabase db query --linked -f <file>`                                              | `npx supabase db query --remote --yes -f <file>`                                                            |
| Fallback ghi nhận lịch sử    | `npx supabase migration repair --status applied <ver> --linked`                         | `npx supabase migration repair --status applied <ver> --remote --yes`                                       |
| Hậu kiểm chỉ-đọc             | `npx supabase db query --linked "<SQL>"`                                                | `npx supabase db query --remote --read-only "<SQL>"`                                                        |

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

#### Pha 1 — P2.1: Scoped `noUncheckedIndexedAccess` Core Ratchet

1. - [x] Tạo `tsconfig.strict-core.json` ở thư mục gốc theo đúng mục 6.1 (`noUncheckedIndexedAccess: true`, `incremental: false`, chỉ bao gồm production `src/lib/core/**/*.ts` và `src/lib/utils/**/*.ts`).
2. - [x] Cập nhật `src/lib/core/batchGenQuota.ts:174-182`, `src/lib/core/encryption.ts:105-157`, `src/lib/core/imageBatchLimits.ts:148-152`, `src/lib/core/modelAccess.ts:41-46`, `src/lib/core/modelRegistry.ts:439-441,534-546`, `src/lib/core/rankConfigs.ts:11-15,99-103`, và `src/lib/core/ssrfGuard.server.ts:78-84,150-169,334-336` theo thiết kế mục 6.2 (zero `!`).
3. - [x] Cập nhật co-located tests (`src/lib/core/imageBatchLimits.test.ts`, `src/lib/core/modelRegistry.test.ts`, `src/lib/core/rankConfigs.test.ts`, `src/lib/core/ssrfGuard.server.test.ts`) để phủ các nhánh guard mới/đã chạm.
4. - [x] Cập nhật `package.json`: thêm `"type-check:core": "tsc -p tsconfig.strict-core.json --noEmit"`, đổi `"type-check": "tsc --noEmit && tsc -p tsconfig.strict-core.json --noEmit"`, và cập nhật `"db:types"` cho P2.3.
5. - [x] Chạy kiểm tra ngay `npm.cmd run type-check` và `npx.cmd vitest run src/lib/core/batchGenQuota.test.ts src/lib/core/encryption.test.ts src/lib/core/encryption.property.test.ts src/lib/core/imageBatchLimits.test.ts src/lib/core/modelAccess.test.ts src/lib/core/modelRegistry.test.ts src/lib/core/rankConfigs.test.ts src/lib/core/ssrfGuard.server.test.ts src/lib/core/ssrfGuard.server.property.test.ts --reporter=dot`.

#### Pha 2 — P2.2: Automated Contract Parity Gate

6. - [x] Tạo `src/app/api/user/default-model/validators.ts` và cập nhật `src/app/api/user/default-model/route.ts` để import `patchDefaultModelSchema` từ `./validators` (xóa import `zod` không dùng).
7. - [x] Tạo `src/app/api/projects/validators.ts` và cập nhật 4 route handlers (`src/app/api/projects/route.ts`, `src/app/api/projects/[id]/route.ts`, `src/app/api/projects/[id]/knowledge/route.ts` giữ nguyên `maxDuration` tại dòng 7, `src/app/api/projects/[id]/knowledge/search/route.ts`) để import schema từ `validators.ts`.
8. - [x] Cập nhật `docs/contracts.md` khắc phục toàn bộ 6 điểm lệch thực tế đã lập bảng ở Mục 3 (`CreateGemRequest`, `UpdateGemRequest`, `BranchConversationRequest` comment, `KnowledgeSearchRequest`, cùng 4 interface cho 3 endpoint Novelcrafter kèm sửa `maxDuration`).
9. - [x] Tạo `tests/architecture/contractsParity.test.ts` (không `any`, không `console.log`, không real timer, không `try/catch`) với đầy đủ 20 exact bindings, 1 subset binding (`MessageMeta`), live `postMessageSchema` discriminatedUnion check, closed-world manifest 19 non-Zod interfaces, và toàn bộ Negative Probes.
10. - [x] Chạy kiểm tra ngay `npx.cmd vitest run tests/architecture/contractsParity.test.ts tests/architecture/fitness.test.ts src/app/api/user/default-model/route.test.ts src/app/api/projects/route.test.ts src/app/api/projects/[id]/route.test.ts src/app/api/projects/[id]/knowledge/route.test.ts src/app/api/projects/[id]/knowledge/search/route.test.ts --reporter=dot`.

#### Pha 3 — P2.3: Complete Supabase CLI v3.8.0 Standardization

11. - [x] Cập nhật `supabase/AGENTS.md`, `.agents/skills/database-migration/SKILL.md`, `.agents/rules/01-workflow.md:23`, và `.agents/README.md:57` sang chuẩn CLI v3.8.0 (`--remote`, `--yes`, `--read-only`), xóa toàn bộ cờ v2 `--linked` khỏi các tệp vận hành đang hoạt động.
12. - [x] Chạy read-only dry probe xác minh CLI v3.8.0 `npx.cmd supabase gen types typescript --remote=otqhztwogsvsfeuwhrom --schema public` ra stdout (không ghi đè `src/types/database.types.ts`) và kiểm tra `git grep` xác nhận 0 cờ v2 còn sót trong tệp active.

#### Pha 4 — Đóng Kế Hoạch, Lưu Trữ & Cổng Xác Minh Toàn Phần

13. - [x] Cập nhật `docs/CHANGELOG.md` thêm mục phát hành `## 2026-12-28: P2 — ...` (xác minh `< 35,000` bytes và tổng heading = `261`).
14. - [x] Chạy `npm.cmd run type-check; npm.cmd run lint; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=261` và kiểm tra trước `npx.cmd vitest run tests/architecture/ src/lib/core/ --reporter=dot`.
15. - [x] **Bắt buộc trước toàn bộ `npm.cmd run test:run`**: Đóng header plan thành `- **Status**: Completed`, chuyển tệp kế hoạch từ `docs/plans/active/2026-12-28-p2-strict-core-contracts-parity-and-supabase-v3-plan.md` sang `docs/plans/archive/2026-12/`, và chạy `node scripts/sync-plans-index.mjs` để cập nhật `docs/plans/INDEX.md` (giải phóng `docs/plans/active/` để `.agents/scripts/code-freeze-guard.test.ts:120` kiểm chứng `package.json` = `force_ask` vượt qua sạch sẽ).
16. - [x] Chạy cổng xác minh cuối cùng trên PowerShell 5.1: `npm.cmd run type-check; npm.cmd run lint; npm.cmd run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=261`.

---

### 8. Test Contract & Invariants (`requires` / `ensures`)

#### Explicit Invariants (`requires` / `ensures`)

- **P2.1 — Core Strict Indexed Access Ratchet (`tsconfig.strict-core.json` + 7 core files)**:
  - `requires`:
    - `tsconfig.strict-core.json` kế thừa `./tsconfig.json`, đặt `noUncheckedIndexedAccess: true` và `incremental: false`, chỉ bao gồm tệp production trong `src/lib/core/**/*.ts` và `src/lib/utils/**/*.ts`.
    - Mọi phép truy cập phần tử mảng hoặc khóa từ điển trong 7 tệp lõi phải được thu hẹp bằng kiểm tra `!== undefined` / `typeof` / `Object.hasOwn` hoặc giá trị fallback fail-closed (không dùng `!`).
  - `ensures`:
    - `tsc -p tsconfig.strict-core.json --noEmit` thoát mã `0` (`0` diagnostics) trên toàn bộ `57` tệp gốc và `3` tệp import bắc cầu, không tạo hoặc sửa `tsconfig.tsbuildinfo`.
    - Hành vi bảo mật fail-closed được bảo toàn hoặc tăng cường: `batchGenQuota.ts` rơi về `{ maxBatchSize: 1, quotas: {} }` với rank không hợp lệ; `encryption.ts` ném `Failed to decrypt data` cho mọi ciphertext GCM/CBC sai định dạng; `modelRegistry.ts` chặn prototype key trong `clampGeminiThinkingLevel` và `normalizeModelForApi`; `ssrfGuard.server.ts` chặn cả địa chỉ IPv4-mapped IPv6 viết hoa (`::FFFF:10.0.0.1`, `::FFFF:127.0.0.1`), mảng DNS rỗng và `Content-Type` rỗng.
    - Chữ ký public export của cả 7 tệp lõi giữ tương thích ngược 100% với toàn bộ caller hiện hữu.

- **P2.2 — Automated Contract Parity Gate (`docs/contracts.md` <-> Runtime Zod v4 Schemas)**:
  - `requires`:
    - Mọi API route có schema đối chiếu với `docs/contracts.md` phải tách schema sang tệp `validators.ts` đồng cấp; tệp `src/app/api/**/route.ts` tuyệt đối không export symbol ngoài HTTP handler và Next.js route segment config (`runtime`, `dynamic`, `maxDuration`).
    - `docs/contracts.md` phải đồng bộ chính xác khóa trường và giá trị `maxDuration` với mã thực thi đang chạy.
    - `tests/architecture/contractsParity.test.ts` không chứa `any`, `console.log`, real timer (`AF-07`), hay khối `try/catch` (`assessTestIntegrity`).
  - `ensures`:
    - Mọi interface trong `docs/contracts.md` đều được phân loại trong closed-world manifest (18 exact top-level + 1 subset `MessageMeta` + 19 non-Zod = 38/38; `unclassified === []` và `staleEntries === []`).
    - Toàn bộ 20 cặp `exact` khớp chính xác khóa 1:1 (symmetric difference = `∅`), `assistantMetaSchema ⊆ MessageMeta` (missing = `∅`), và `postMessageSchema` (Zod v4 `discriminatedUnion` + `.refine`) trích xuất đúng 6 khóa hợp.
    - Mọi đột biến giả lập (thiếu khóa trong doc, thừa khóa trong doc, sai tên interface, interface chưa phân loại, hoặc mục stale) đều khiến bộ so khớp trả về `ok: false` kèm danh sách khóa sai lệch cụ thể.

- **P2.3 — Supabase CLI v3.8.0 Standardization**:
  - `requires`:
    - Workspace dùng `supabase@^3.8.0` với hành vi mặc định cục bộ (`Local by default`).
    - Mọi lệnh CLI nhắm tới DB hosted trên remote phải truyền tường minh `--remote` (hoặc `--remote=<ref>`), mọi lệnh ghi không tương tác truyền `--yes`, và mọi truy vấn hậu kiểm dùng `--read-only`.
    - Cấm tuyệt đối `--include-all` và `migration repair --status reverted` trên lịch sử cũ; không chạm các bản lưu trữ lịch sử (`docs/plans/archive/**`, `docs/archive/**`).
  - `ensures`:
    - Không còn tham chiếu `--linked`, `--project-id`, `--project-ref`, hay `--db-url` trong `.agents/`, `supabase/`, `package.json`, và `docs/` đang hoạt động.
    - `npx.cmd supabase gen types typescript --remote=otqhztwogsvsfeuwhrom --schema public` xuất mã TypeScript hợp lệ chứa `export type Database` (xác minh bằng dry probe chỉ-đọc, giữ nguyên encoding UTF-8 của `src/types/database.types.ts`).
    - Mọi trần tài liệu quản trị đều xanh (`always_on <= 6,000` chars với `0` bảng GFM; `supabase/AGENTS.md <= 24,000` bytes; `docs/CHANGELOG.md < 35,000` bytes; `expected-headings=261`).

#### Test Cases & Boundary/Failure Modes

| Mã Test     | Mục Tiêu                       | Input / Kịch Bản                                                                                                                                                                                                                                                                         | Kết Quả Mong Đợi (Output / Failure Mode)                                                                                                                    |
| :---------- | :----------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TC-P21-01` | `imageBatchLimits.test.ts`     | `normalizeImageBatchLimits({ maxBatchSize: 3 }, "pro")` (thiếu `quotas`)                                                                                                                                                                                                                 | Trả về `{ maxBatchSize: 3, quotas: { 2: 10, 3: 10 } }` theo fallback `pro`                                                                                  |
| `TC-P21-02` | `modelRegistry.test.ts`        | `clampGeminiThinkingLevel("gemini-4-neon", "constructor")`, `"toString"`, `"off"`, và model non-Gemini `"openai/gpt-oss-120b"`                                                                                                                                                           | Trả về `"low"` an toàn (không crash / không so sánh hàm prototype)                                                                                          |
| `TC-P21-03` | `rankConfigs.test.ts`          | Kiểm tra `BASIC_FALLBACK_CONFIG.image_batch_limits`                                                                                                                                                                                                                                      | Bằng đúng `{ maxBatchSize: 2, quotas: { 2: 10 } }`                                                                                                          |
| `TC-P21-04` | `ssrfGuard.server.test.ts`     | `isIpRestricted("::FFFF:10.0.0.1")`, `isIpRestricted("::FFFF:127.0.0.1")`, DNS lookup trả `[]`, và `fetchSafeImage` nhận `content-type: ""`                                                                                                                                              | Trả `true` cho IPv6 viết hoa; ném `ValidationError("Could not resolve host...")` khi DNS rỗng và `ValidationError("Invalid content type...")` khi MIME rỗng |
| `TC-P22-01` | `contractsParity.test.ts`      | Quét live `docs/contracts.md` + 20 exact schemas + `MessageMeta` subset + `postMessageSchema` + 19 non-Zod manifest                                                                                                                                                                      | Pass 100%, `0` missing keys, `0` extra keys, `0` unclassified, `0` stale                                                                                    |
| `TC-P22-NP` | `contractsParity.test.ts`      | Negative Probes: thiếu khóa trong doc, thừa khóa trong doc, tên interface không tồn tại, schema bọc `.extend`/`.refine`/`.superRefine`/`.optional`/`.transform`/`z.discriminatedUnion`/`z.intersection`, thiếu khóa allowlist trong subset, interface mới chưa phân loại, và entry stale | Mỗi probe đều bắt lỗi chính xác (`ok: false`, báo đúng khóa thiếu/thừa hoặc `interfaceMissing: true`)                                                       |
| `TC-P23-01` | `verify-docs.mjs` + `git grep` | Kiểm tra toàn bộ tệp active + dry probe `supabase gen types --remote=otqhztwogsvsfeuwhrom --schema public`                                                                                                                                                                               | `0` cờ v2 trong tệp active; stdout chứa `export type Database`; `verify-docs.mjs --strict-shorthand --expected-headings=261` thoát `0`                      |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Wiring Probes (Chứng Minh Nối Dây Đúng Đầu Cuối)

1. **WP-01 (Strict Core Ratchet Wiring)**: Chạy `npm.cmd run type-check:core` và `npm.cmd run type-check` → cả hai thoát mã `0` (`0` lỗi), xác nhận `tsconfig.tsbuildinfo` không bị phát sinh hoặc đổi hash bởi `tsconfig.strict-core.json`.
2. **WP-02 (Route Validator Extraction & Next.js 16 Route Export Safety)**: Kiểm tra `git grep -n "^export " src/app/api/user/default-model/route.ts src/app/api/projects/route.ts src/app/api/projects/[id]/route.ts src/app/api/projects/[id]/knowledge/route.ts src/app/api/projects/[id]/knowledge/search/route.ts` → chỉ export `GET`/`POST`/`PATCH`/`DELETE`/`runtime`/`dynamic`/`maxDuration` (và `src/app/api/projects/[id]/knowledge/route.ts:7` giữ nguyên `export const maxDuration = 60;`). Chạy toàn bộ 5 route test suites (`route.test.ts`) → pass 100%.
3. **WP-03 (Live Contract Parity & Architecture Fitness)**: Chạy `npx.cmd vitest run tests/architecture/contractsParity.test.ts tests/architecture/fitness.test.ts --reporter=dot` → pass 100% (xác nhận `AF-01..AF-07` và `contractsParity` cùng xanh).
4. **WP-04 (Supabase CLI v3.8.0 Read-Only Dry Probe)**: Chạy `npx.cmd supabase gen types typescript --remote=otqhztwogsvsfeuwhrom --schema public` dẫn qua kiểm tra chỉ-đọc trong bộ nhớ (không ghi đè tệp) để xác nhận thoát mã `0` và đầu ra có `export type Database =`; đồng thời xác nhận `npx.cmd supabase migration list --remote` trả kết nối bình thường.

#### Negative Probes (Chứng Minh Cổng Chặn Bắt Được Sai Phạm Thực)

1. **NP-01 (No Non-Null Assertions in P2.1 Diff)**: Kiểm tra `git diff -- src/lib/core/` xác nhận không thêm bất kỳ `!` non-null assertion nào trên 7 tệp lõi.
2. **NP-02 (Contract Drift Detection Probes)**: `TC-P22-NP` trong `tests/architecture/contractsParity.test.ts` khẳng định comparator fail ngay khi xóa khóa khỏi doc, thêm khóa thừa vào doc, truyền tên interface sai, hoặc bỏ sót interface mới/stale trong manifest.
3. **NP-03 (Zero Legacy CLI v2 Flags in Active Surface)**: Chạy `git grep -n -E -- "--linked|--project-id|--project-ref|--db-url" -- .agents/ supabase/ package.json docs/README.md docs/architecture.md docs/database-schema.md docs/security.md docs/contracts.md docs/features.md docs/models.md docs/memory/` → `0` kết quả (exit code `1`).
4. **NP-04 (Pre-Archive vs Post-Archive `code-freeze-guard.test.ts` Verification)**: Sau khi đóng `Status: Completed`, di chuyển plan vào `docs/plans/archive/2026-12/`, và chạy `node scripts/sync-plans-index.mjs`, chạy toàn bộ cổng cuối:
   ```powershell
   npm.cmd run type-check; npm.cmd run lint; npm.cmd run test:run; node scripts/verify-docs.mjs --strict-shorthand --expected-headings=261
   ```
   Xác nhận `.agents/scripts/code-freeze-guard.test.ts` (đặc biệt dòng 116–124) và toàn bộ test suite đều pass `0` lỗi, `verify-docs.mjs` pass toàn bộ 5 bước.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi Ro / Kịch Bản Đối Kháng (Adversarial Timelines)                                                                                    |   Mức Độ   | Phương Án Phòng Ngừa Kỹ Thuật (Technical Controls)                                                                                                                                                                                            |
| :------------------------------------------------------------------------------------------------------------------------------------- | :--------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AT-01: `.agents/scripts/code-freeze-guard.test.ts:120` fail khi chạy `npm run test:run` vì plan đang active mở khóa `package.json`** |    Cao     | Bước 15 bắt buộc đóng `Status: Completed`, chuyển plan vào `docs/plans/archive/2026-12/`, và chạy `node scripts/sync-plans-index.mjs` **trước** Bước 16 (`npm.cmd run test:run`).                                                             |
| **AT-02: Lệch dòng `maxDuration` tại `src/app/api/projects/[id]/knowledge/route.ts:7`** làm sai tham chiếu `src/app/api/AGENTS.md:20`  | Trung bình | Giữ nguyên `export const maxDuration = 60;` ở đúng dòng 7; chỉ thêm import `uploadDocumentSchema` ở phần import phía dưới dòng 10 và xác minh lại bằng WP-02.                                                                                 |
| **AT-03: Next.js 16 `next build` báo lỗi non-route export nếu export Zod schema trực tiếp từ `route.ts`**                              |    Cao     | Tuyệt đối không export schema từ bất kỳ `route.ts` nào; tách sạch sang `src/app/api/user/default-model/validators.ts` và `src/app/api/projects/validators.ts`, kiểm chứng bằng WP-02.                                                         |
| **AT-04: `tsc -p tsconfig.strict-core.json --noEmit` ghi đè `tsconfig.tsbuildinfo` làm nhiễu cache `tsc --noEmit`**                    | Trung bình | Đặt `"incremental": false` tường minh trong `tsconfig.strict-core.json`; xác minh qua WP-01.                                                                                                                                                  |
| **AT-05: `tests/architecture/contractsParity.test.ts` chứa `try/catch` hoặc `any` gây kích hoạt `assessTestIntegrity` / ESLint**       | Trung bình | Viết toàn bộ AST parser và Zod v4 unwrapper thuần xác định bằng thu hẹp `unknown` (`in` / `typeof` / `Array.isArray`), không dùng `any` và không dùng `try/catch`; xác minh bằng `npm.cmd run lint` và `npm.cmd run test:run`.                |
| **AT-06: Dry probe `supabase gen types` ghi đè `src/types/database.types.ts` bằng UTF-16LE trên PowerShell 5.1**                       |    Cao     | Tuyệt đối không dùng PowerShell `>` để ghi `src/types/database.types.ts`; dry probe chỉ đọc stdout trong bộ nhớ (không chạm tệp), còn `package.json` `"db:types"` chạy qua `cmd.exe` giữ nguyên UTF-8.                                        |
| **AT-07: Tràn trần `always_on <= 6,000` ký tự hoặc thêm bảng GFM vào `.agents/rules/01-workflow.md`**                                  |    Thấp    | Chỉ thay đúng chuỗi `--linked` → `--remote` ở dòng 23 (`0` ký tự thay đổi, tổng `always_on` giữ nguyên `5,445 / 6,000` chars, `0` bảng GFM); xác minh tự động bằng `node scripts/verify-docs.mjs --strict-shorthand --expected-headings=261`. |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Mode**: Primary Tier 2 Architecture & Contract Review (`CRITIC_REQUIRED yes`)
- **Pre-Review Gate**: `node scripts/verify-plan.mjs docs/plans/active/2026-12-28-p2-strict-core-contracts-parity-and-supabase-v3-plan.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings, CRITIC_REQUIRED yes, INVARIANTS PASS)`.
- **Baseline Live Verification (`[CMD]`)**:
  - `npm.cmd run type-check`: PASS (`0` errors).
  - `npx.cmd vitest run tests/architecture/fitness.test.ts --reporter=dot`: PASS (`8/8`).
  - `node scripts/verify-docs.mjs --strict-shorthand`: PASS (`5/5` checks; `always_on = 5,445 / 6,000` chars, `0` GFM tables; `supabase/AGENTS.md = 1,673 / 24,000` bytes; `docs/CHANGELOG.md = 26,709 / 35,000` bytes, `260` headings).
  - TypeScript `5.9.3` Compiler API simulation of `tsconfig.strict-core.json`: xác nhận chính xác `57` tệp gốc production (`0` tệp `.tsx`), `3` tệp import bắc cầu (`src/lib/env.ts`, `src/types/database.types.ts`, `src/types/files.ts` — `0` lỗi), không kéo `.next/types`, và chính xác `35` lỗi trên đúng `7` tệp lõi (`batchGenQuota.ts`: 4, `encryption.ts`: 17, `imageBatchLimits.ts`: 1, `modelAccess.ts`: 1, `modelRegistry.ts`: 4, `rankConfigs.ts`: 2, `ssrfGuard.server.ts`: 6).
  - Zod `4.6.7` runtime introspection probe: xác nhận chính xác `def.type === "object"` + `.shape` cho `object`/`extend`/`refine`/`superRefine`, `def.innerType` cho `optional`/`nullable`/`default`/`readonly`/`catch`/`prefault`, `def.in` cho `pipe`/`transform`, `def.options` cho `union`/`discriminatedUnion`, `def.left`/`def.right` cho `intersection`, `def.getter` cho `lazy`, và `def.element` cho `array`.
  - `docs/contracts.md` AST scan: xác nhận đúng `34` top-level `interface` hiện hữu (`+ 4` interface Novelcrafter = `38` = `18` exact + `1` subset `MessageMeta` + `19` non-Zod; cộng `2` nested exact = `20` cặp `exact`), toàn bộ `6` nhóm lệch thực tế và `0` interface bị phân loại sai.
  - `plan-scope.js` `extractDeclaredFilesByTag`: xác nhận trích xuất sạch `28/28` tệp (`4 [NEW]` + `24 [MODIFY]`) từ bảng Mục 5.
  - Supabase CLI `3.8.0` `--help` & flag probes + `git grep`: xác nhận đúng `5` tệp active mang cờ v2 (`0` tệp bỏ sót), và mọi cờ `--remote`, `--yes`, `--read-only`, `--dry-run`, `--status applied` đều khớp đầu ra CLI thực tế.
- **Prior Findings Check**: N/A (Audit Run 1).

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                           | Bằng chứng                                                                                                                                                                                           | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| :-: | :--------------- | :-------: | :-------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `DEFECT`         | `[MINOR]` | `package.json:10`                                   | `[CMD]` `npx.cmd supabase gen types --help` & `npx.cmd supabase gen types go --remote=invalid_ref_12345 --schema public` (`GenTypesFlagUsageError: use --lang flag to specify the typegen language`) | Cú pháp `supabase gen types typescript --remote=...` vẫn hoạt động trong CLI `3.8.0` nhờ shim tương thích ngược riêng cho `typescript` (đã xác minh bỏ qua `GenTypesFlagUsageError`), nhưng cờ chính quy của v3.8.0 là `--lang=typescript` (`supabase gen types --lang=typescript --remote=otqhztwogsvsfeuwhrom --schema public > src/types/database.types.ts`). Khuyến nghị dùng `--lang=typescript` khi thực thi để đồng nhất chuẩn v3 và tránh rủi ro deprecation ở bản sau. |
|  2  | `DEFECT`         | `[MINOR]` | `.agents/scripts/command-policy.js:503`             | `[SRC]` `.agents/scripts/command-policy.js:499-506` & `.agents/scripts/hooks/post-tool-use.js:54-58`                                                                                                 | Kế hoạch trích nhầm số dòng `:557-560` của `command-policy.js` (thực tế là nhánh `eslint --print-config`; allowlist `npm run type-check                                                                                                                                                                                                                                                                                                                                         | lint | test:run | verify`nằm tại`:503`) và `:58-62`của`post-tool-use.js`(thực tế`VERIFY_TOKEN_SEQUENCES`nằm tại`:54-58`). Kết luận kỹ thuật vẫn đúng (không cần sửa hooks), lưu ý thêm `npm run type-check:core`ở WP-01 không nằm trong allowlist tự động nên khi chạy có thể dùng`npm run type-check`(đã chạy nối tiếp`strict-core`). |
|  3  | `DEFECT`         | `[MINOR]` | `docs/contracts.md:537`                             | `[SRC]` `src/app/api/conversations/validators.ts:35` & `src/app/api/chat-stream/validators.ts:15` (`docs/contracts.md:311`)                                                                          | Hai trường `UpdateConversationRequest.model` (`model?: string`) và `ChatStreamRequest.conversationId` (`conversationId?: string`) trong `docs/contracts.md` hiện chưa ghi `\| null` như Zod runtime (`.nullable().optional()`). Không ảnh hưởng đến key-parity gate P2.2; khuyến nghị bổ sung `\| null` tiện tay ở Bước 8 để tài liệu sát runtime hơn.                                                                                                                          |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/ssrfGuard.server.ts:78-84`            | `[SRC]` `src/lib/core/ssrfGuard.server.ts:78-84,150-169,334-336` & `src/lib/core/modelRegistry.ts:534-546`                                                                                           | Đã kiểm chứng trực tiếp 7 bản sửa P2.1: zero `!`, zero `any`, giữ nguyên 100% chữ ký export (`DEFAULT_IMAGE_BATCH_LIMITS`, `BATCH_GEN_LIMITS`, `BASIC_FALLBACK_CONFIG`), nâng cấp bảo mật thực sự cho lỗ hổng phân biệt hoa/thường `::FFFF:10.0.0.1` trong `isIpRestricted` và chặn prototype key bằng `Object.hasOwn` trong `clampGeminiThinkingLevel`, kèm đầy đủ 7 co-located `*.test.ts` (4 tệp bổ sung test case nhánh mới).                                               |
|  5  | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/projects/[id]/knowledge/route.ts:7`    | `[SRC]` `src/app/api/projects/[id]/knowledge/route.ts:7,168`, `src/app/api/AGENTS.md:20`, `src/app/api/user/default-model/route.ts:44`                                                               | Đã xác nhận `export const maxDuration = 60;` nằm ở dòng 7 phía trên khối `import`, tách `validators.ts` giữ 0 non-route export (tuân thủ Next.js 16 App Router), 4 route `projects/**` giữ `import { z } from "zod"` (vì dùng `e instanceof z.ZodError`) trong khi `user/default-model/route.ts` bỏ import `zod` thừa sạch sẽ; toàn bộ validator import trong `contractsParity.test.ts` không kéo `.server.ts` hay env-throwing side effect.                                    |
|  6  | `RISK_DISMISSED` | `[MINOR]` | `.agents/scripts/code-freeze-guard.test.ts:116-124` | `[SRC]` `.agents/scripts/code-freeze-guard.js:126-135`, `.agents/scripts/plan-scope.js:312-358`, `[CMD]` `extractDeclaredFilesByTag` = `28/28`                                                       | Đã xác minh Bước 15 đóng `Status: Completed`, di chuyển plan khỏi `docs/plans/active/` sang `docs/plans/archive/2026-12/`, và chạy `node scripts/sync-plans-index.mjs` **trước** Bước 16 (`npm.cmd run test:run`) sẽ loại bỏ xung đột `TEST_INFRA_FILES` (`package.json`) tại `code-freeze-guard.test.ts:120`.                                                                                                                                                                  |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: `PASS` (`[CMD]` TS `5.9.3` Compiler API + baseline `npm.cmd run type-check`) — `tsconfig.strict-core.json` (`incremental: false`, `noUncheckedIndexedAccess: true`) cách ly sạch 57 tệp production + 3 tệp bắc cầu (0 lỗi ngoài 35 lỗi đã lập bản đồ), không đụng `tsconfig.tsbuildinfo`, không phá `next build` (0 non-route export trong `route.ts`).
- **S2 (Lifecycle & Hooks)**: `PASS` (`[SRC]` `.agents/scripts/plan-scope.js:230,312-358`, `.agents/scripts/code-freeze-guard.test.ts:116-124`, `scripts/sync-plans-index.mjs:154-245`) — `28/28` tệp được trích xuất hợp lệ cho V3.1 Ask-Once; thứ tự Bước 14 → 15 (archive + sync index) → 16 (full `npm.cmd run test:run`) ngăn fail giả trên `package.json`.
- **S3 (Database & Supabase CLI v3.8.0)**: `PASS` (`[CMD]` `npx.cmd supabase --version` = `3.8.0` + `--help` 5 lệnh + `git grep`) — Mọi lệnh remote đều tường minh `--remote` / `--yes` / `--read-only`, bảo toàn lệnh cấm `--include-all` & `--status reverted`, và dry probe chỉ đọc stdout tránh ghi đè UTF-16LE trên PowerShell 5.1.
- **S4 (State & Contract Parity)**: `PASS` (`[CMD]` Zod `4.6.7` introspection + `docs/contracts.md` AST scan) — `38/38` interface đóng kín (`18` exact + `1` subset + `19` non-Zod), `20` exact bindings + `postMessageSchema` `discriminatedUnion` đều tương thích 100% cấu trúc nội bộ Zod `4.6.7`, không dùng `any`/`try-catch`/real timer.
- **S5 (Security)**: `PASS` (`[SRC]` `src/lib/core/ssrfGuard.server.ts:78-84`, `src/lib/core/encryption.ts:105-157`, `src/lib/core/batchGenQuota.ts:174-182`) — Fail-closed được giữ nguyên hoặc tăng cường (vá bypass `::FFFF:10.0.0.1`, giữ chặt kiểm tra độ dài GCM/CBC, phòng thủ `Object.hasOwn` trước prototype keys).
- **S6 (Governance Caps)**: `PASS` (`[CMD]` `node scripts/verify-docs.mjs --strict-shorthand`) — `always_on` giữ nguyên `5,445 / 6,000` chars (`0` bảng GFM, chênh `0` ký tự khi đổi `--linked` → `--remote`), `supabase/AGENTS.md` dư `22,327` bytes, `docs/CHANGELOG.md` dư `8,291` bytes (`260 → 261` headings).

- **Tổng hợp mức độ**: `0 [BLOCKER]`, `0 [MAJOR]`, `3 [MINOR]` (`3 RISK_DISMISSED`). Kế hoạch đạt chuẩn kỹ thuật, chuyển sang **Independent Critic Pass** (`CRITIC_REQUIRED yes`).

[AWAITING_CRITIC]

### Audit Run 2 (Independent Critic Pass)

- **Reviewer**: Independent Critic (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Mode**: Fresh Zero-History Tier 2 Independent Critic Pass (`CRITIC_REQUIRED yes`)
- **Pre-Review Gate**: `node scripts/verify-plan.mjs docs/plans/active/2026-12-28-p2-strict-core-contracts-parity-and-supabase-v3-plan.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings, CRITIC_REQUIRED yes, INVARIANTS PASS)`.
- **Independent Verification (`[CMD]` / `[SRC]`)**:
  - `npm.cmd run type-check`: PASS (`0` errors); `npm.cmd run lint`: PASS (`0` errors); `npx.cmd vitest run tests/architecture/fitness.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot`: PASS (`2/2` files, `157/157` tests); `node scripts/verify-docs.mjs --strict-shorthand`: PASS (`5/5`).
  - `tsconfig.strict-core.json` `extends` simulation (`ts.parseJsonConfigFileContent` + `ts.createProgram` trên TS `5.9.3`): xác nhận `0` lỗi parse, `noUncheckedIndexedAccess: true`, `incremental: false`, không kéo `.next`, `57` tệp gốc (`0` `.tsx`) + `3` tệp bắc cầu (`src/lib/env.ts`, `src/types/database.types.ts`, `src/types/files.ts`), `35` lỗi baseline trên `7` tệp lõi; áp in-memory trọn bộ bản vá Mục 6.2 cho **`0` diagnostics** (`POST-FIX DIAGNOSTICS: 0`) với zero `!`.
  - Node `net.BlockList` live probe cho `ssrfGuard.server.ts`: xác nhận chặn `::ffff:10.0.0.1`, `::FFFF:10.0.0.1`, `::ffff:127.0.0.1`, `::FFFF:127.0.0.1`, `::ffff:a00:1`, `0:0:0:0:0:ffff:10.0.0.1` và cho phép `::ffff:8.8.8.8`/`::FFFF:8.8.8.8` (`0` bypass, `0` false negative).
  - `docs/contracts.md` AST scan & Zod `4.6.7` introspection + truy vết 33 tệp import bắc cầu của 7 module validator: `16` block `typescript`, `0` lỗi cú pháp, `0` tên trùng, `0` `extends`, `34` interface hiện hữu (`+ 4` Novelcrafter = `38` closed-world), `0` `.server.ts` / `encryption.ts` / `env.ts` bị kéo vào Vitest, và `z.discriminatedUnion` chứa nhánh `.refine()` (`postMessageSchema`) phơi bày `.shape` sạch.
  - Supabase CLI `3.8.0` `--help` (5 lệnh) + `git grep` toàn bề mặt active + đo byte quản trị: xác nhận đúng `5` tệp active mang cờ v2 (`0` bỏ sót), `always_on = 5,445 / 6,000` chars (`0` bảng GFM, `0`-char delta), `supabase/AGENTS.md = 1,673 / 24,000` bytes, `docs/CHANGELOG.md = 26,709 / 35,000` bytes (`260 → 261` headings).
  - `extractDeclaredFilesByTag` / `extractGuardedDeclaredFiles`: xác nhận `28/28` tệp (`4 [NEW]` + `24 [MODIFY]`, `11` guarded) phủ kín toàn bộ 16 bước thực thi.
- **Prior Findings Check**: Audit Run 1 có `0 [BLOCKER]`, `0 [MAJOR]`, `3 [MINOR]` (`package.json:10` ưu tiên `--lang=typescript`, số dòng trích dẫn `command-policy.js:503` / `post-tool-use.js:54-58`, và `| null` doc polish trên `docs/contracts.md:311,537`) — đều không chặn phê duyệt và được ghi nhận khi thực thi.

CRITIC_VERDICT: AGREE

#### Critic Findings

|  #  | Loại             |    Mức    | file:line                                           | Bằng chứng                                                                                                                                                                                                                                        | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| :-: | :--------------- | :-------: | :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/ssrfGuard.server.ts:78-84`            | `[SRC]` `src/lib/core/ssrfGuard.server.ts:78-84,150-169,334-336`, `src/lib/core/encryption.ts:105-157`, `src/lib/core/modelRegistry.ts:534-546`, `[CMD]` in-memory TS `5.9.3` compile (`0` diagnostics) & Node `net.BlockList` probe              | Độc lập biên dịch in-memory toàn bộ 7 bản vá P2.1 dưới `tsconfig.strict-core.json` (`extends: "./tsconfig.json"`) đạt `0` lỗi mà không dùng `!`; kiểm chứng live xác nhận `/::ffff:/i` vá bypass hoa/thường mà không tạo false negative, `encryption.ts` giữ nguyên ngữ nghĩa GCM/CBC & `"Failed to decrypt data..."`, `clampGeminiThinkingLevel` chặn prototype key bằng `Object.hasOwn`.                                                                                                                                   |
|  2  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/batchGenQuota.ts:174-198`             | `[SRC]` `src/lib/core/batchGenQuota.ts:174-198,268`, `eslint.config.mjs:17`, `.agents/scripts/command-policy.js:503`, `.agents/scripts/hooks/post-tool-use.js:54-58`                                                                              | `failClosedLimit` giữ fail-closed và bảo toàn chữ ký `BATCH_GEN_LIMITS`; hai dòng `toISOString().split("T")[0]` (L198, L268) hợp lệ trong template literal (`0` lỗi TS); `eslint.config.mjs:17` ghim `./tsconfig.json` nên `tsconfig.strict-core.json` (`incremental: false`) không xung đột ESLint, Vitest, `next build` hay hooks xác minh.                                                                                                                                                                                |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `src/app/api/messages/validators.ts:31-130`         | `[SRC]` `src/app/api/projects/[id]/knowledge/route.ts:7`, `src/app/api/user/default-model/route.ts:24-26`, `[CMD]` `docs/contracts.md` AST scan (`34` interfaces, `0` parse errors) + Zod `4.6.7` probe + 33-file import trace (`0` `.server.ts`) | Tách schema sang `user/default-model/validators.ts` và `projects/validators.ts` giữ `0` non-route export trên Next.js 16 App Router và giữ nguyên `export const maxDuration = 60;` ở dòng 7, không đổi hành vi runtime; toàn bộ cây import của `contractsParity.test.ts` sạch side effect và tương thích 100% Zod `4.6.7` (kể cả `postMessageSchema` `discriminatedUnion` + `.refine()`).                                                                                                                                    |
|  4  | `DEFECT`         | `[MINOR]` | `package.json:10`                                   | `[CMD]` `npx.cmd supabase --version` (`3.8.0`), `npx.cmd supabase gen types --help`, `git grep` toàn bề mặt active (`5` tệp), `node scripts/verify-docs.mjs --strict-shorthand`                                                                   | Đồng xác nhận lưu ý `[MINOR]` của Audit Run 1: nên dùng cờ chính quy `--lang=typescript` thay cho đối số vị trí `typescript` trong `package.json:10` và dry probe Bước 12/WP-04 (`supabase gen types --lang=typescript --remote=otqhztwogsvsfeuwhrom --schema public`) để đồng nhất hoàn toàn chuẩn CLI v3.8.0.                                                                                                                                                                                                              |
|  5  | `DEFECT`         | `[MINOR]` | `.agents/scripts/code-freeze-guard.test.ts:116-124` | `[SRC]` `supabase/AGENTS.md:16-19`, `.agents/rules/01-workflow.md:23`, `[CMD]` `extractDeclaredFilesByTag` (`28/28`) & `vitest run .agents/scripts/code-freeze-guard.test.ts` (`PASS`)                                                            | Độc lập xác nhận danh mục `28` tệp (`11` guarded) phủ kín toàn bộ thay đổi và thứ tự Bước 15 (đóng `Status: Completed` + lưu trữ vào `docs/plans/archive/2026-12/` + chạy `sync-plans-index.mjs`) trước Bước 16 (`npm.cmd run test:run`) là điều kiện cần và đủ để `code-freeze-guard.test.ts:120` không bị fail giả trên `package.json`. Lưu ý nhỏ: giữ nguyên `npm.cmd run type-check` (đã bao hàm `strict-core`) thay vì chạy lẻ `npm.cmd run type-check:core` để khớp allowlist `.agents/scripts/command-policy.js:503`. |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Type-Check)**: `PASS` (`[CMD]` TS `5.9.3` in-memory patch compile = `0` diagnostics, baseline `npm.cmd run type-check` & `npm.cmd run lint` = `0` errors) — `tsconfig.strict-core.json` cách ly sạch `57` + `3` tệp, không ghi `tsconfig.tsbuildinfo`, không ảnh hưởng `eslint.config.mjs:17` hay `next build`.
- **S2 (Lifecycle & Hooks)**: `PASS` (`[SRC]` `.agents/scripts/code-freeze-guard.test.ts:116-124`, `scripts/sync-plans-index.mjs:154-275`, `[CMD]` `extractDeclaredFilesByTag` = `28/28`) — Toàn bộ `11` tệp guarded được khai báo đầy đủ; Bước 15 → 16 giải phóng `docs/plans/active/` trước lượt `npm.cmd run test:run` cuối cùng.
- **S3 (Database & Supabase CLI v3.8.0)**: `PASS` (`[CMD]` CLI `3.8.0` `--help` 5 lệnh + `git grep`) — Cờ `--remote`, `--yes`, `--read-only` chuẩn xác; đúng `5` tệp active cần sửa; dry probe chỉ đọc stdout tránh lỗi UTF-16LE trên PowerShell 5.1.
- **S4 (State & Contract Parity)**: `PASS` (`[CMD]` AST scan `docs/contracts.md` + Zod `4.6.7` probe + 33-file import trace) — `38/38` closed-world manifest, `20` exact bindings, `1` subset (`MessageMeta`), `postMessageSchema` union sạch, `0` `.server.ts` / `any` / `try-catch` / real timer.
- **S5 (Security)**: `PASS` (`[SRC]` `ssrfGuard.server.ts:78-84`, `encryption.ts:105-157`, `batchGenQuota.ts:174-182`, `modelRegistry.ts:534-546`) — Fail-closed nguyên vẹn hoặc mạnh hơn (`::FFFF:10.0.0.1` + `Object.hasOwn`).
- **S6 (Governance Caps)**: `PASS` (`[CMD]` `verify-docs.mjs --strict-shorthand`) — `always_on = 5,445 / 6,000` chars (`0` bảng GFM, `0`-char delta), `supabase/AGENTS.md = 1,673 / 24,000` bytes, `docs/CHANGELOG.md = 26,709 / 35,000` bytes (`260 → 261`).

- **Kết luận Independent Critic**: `0 [BLOCKER]`, `0 [MAJOR]`, `2 [MINOR]` (`3 RISK_DISMISSED`). Chấp thuận kế hoạch tiến hành phê duyệt 1-click của User.

[PLAN_APPROVED]
