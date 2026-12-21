# Implementation Plan: Integrate `deslop-please` Architecture Fitness (`AF-05..AF-07`) & Audit Criteria

- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (`.agents/skills/vikini-audit/SKILL.md`, `src/lib/AGENTS.md`)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])
- **Date**: 2026-12-21

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

Tích hợp chuẩn kiểm soát cấu trúc kiến trúc từ `deslop-please` trực tiếp vào bộ TypeScript AST Architecture Fitness và kỹ năng kiểm toán nội bộ của Vikini với **0 phụ thuộc Rust/npm ngoài**:

1. **Mở rộng `tests/architecture/architectureRules.ts` & `tests/architecture/fitness.test.ts`** (giữ nguyên 100% quy tắc `AF-01..AF-04`, chữ ký export hiện có và toàn bộ assertion trong `TC-AF-01..04` / `TC-AF-NP`):
   - **`AF-05` (`module-cycle`)**: Quét đồ thị **value-import** (loại trừ `import type`, named imports toàn `type`, `export type`, named re-exports toàn `type`, và `import("...").T`) trên toàn bộ tệp sản phẩm không phải test thuộc `src/lib/**` bằng thuật toán Tarjan SCC trên đường dẫn đã phân giải (`@/`, `.`, `..`, `./`, `../` sang `.ts`, `.tsx`, `.mts`, `.cts`, `/index.ts`, `/index.tsx`). Khóa chặt bằng baseline ratchet `ALLOWED_LIB_VALUE_CYCLES` (đúng **2** chu trình value-import hiện hữu) kèm kiểm tra **stale baseline** (`staleEntries === []`) để vừa chặn 100% chu trình mới/mở rộng, vừa ép xóa entry thừa khi chu trình cũ được gỡ; đồng thời export tùy chọn `{ includeTypeOnly?: boolean }` trên `findLibModuleCycles()` phục vụ kiểm toán read-only.
   - **`AF-06` (`tangle` — cross-feature coupling trong `src/lib/features/**`)**: Quét toàn bộ cạnh import xuyên tính năng (`featureA -> featureB`, `featureA !== featureB`, bao gồm barrel tính năng không có `/`cuối như`@/lib/features/voice`và relative`"."`/`".."`) trên tệp sản phẩm trong `src/lib/features/<feature>/**`, cung cấp hàm báo cáo xác định `summarizeCrossFeatureTangles(srcRoot)`(cặp tính năng, số cạnh value/type-only, cặp 2 chiều) và khóa chặt bằng baseline ratchet cấp cạnh`ALLOWED_CROSS_FEATURE_EDGES` gồm đúng **38** cạnh hiện hữu kèm kiểm tra **stale baseline\*\* (`staleEntries === []`) để chặn 100% cạnh xuyên tính năng mới.
   - **`AF-07` (`time-in-test`)**: Quét toàn bộ tệp kiểm thử Vitest (`src/**/*.test.{ts,tsx}` và `tests/**/*.test.{ts,tsx}`, **loại trừ rõ `tests/e2e/`** khớp với `vitest.config.ts:11`) bằng TypeScript AST (`ts.isCallExpression`) để phát hiện lời gọi timer thật (`setTimeout`, `setInterval`, `globalThis/window/global/self.{setTimeout,setInterval}`, `globalThis["setTimeout"]`, kể cả khi bọc trong ngoặc đơn/`as`/`!`) trong tệp không gọi `useFakeTimers()` — tránh 100% false positive trên chuỗi ký tự (`vi.spyOn(globalThis, "setTimeout")`), chú thích, kiểu `ReturnType<typeof setTimeout>`, và tệp Playwright E2E (`tests/e2e/smoke.test.ts`, `tests/e2e/*.spec.ts`). Khóa chặt bằng baseline ratchet `TIME_IN_TEST_BASELINE` gồm đúng **4** tệp hiện hữu kèm kiểm tra **stale baseline** (`staleEntries === []`).
   - Bổ sung bộ test `TC-AF-05`, `TC-AF-06`, `TC-AF-07` cùng các Negative Probes & Precision Probes (`TC-AF-05-NP`, `TC-AF-06-NP`, `TC-AF-07-NP`) trong `tests/architecture/fitness.test.ts`.
2. **Cập nhật `.agents/skills/vikini-audit/SKILL.md`**:
   - Bổ sung mục kiểm toán **Structural & Deep-Module Checks (`deslop-please` criteria)** gồm: `shallow-module` (bề mặt export rộng, pass-through wrapper trong `src/lib/core/` và `src/lib/features/`; miễn trừ rõ ràng quy ước Next.js App Router trong `src/app/` và UI primitives trong `src/components/ui/`), `field-leak` (đọc/ghi trực tiếp trường nội bộ xuyên ranh giới module, đặc biệt `src/lib/store/` Zustand stores, caches, và SSE/live transport internals), tham chiếu chéo `AF-05..AF-07` tại `tests/architecture/fitness.test.ts`, và nguyên tắc tái cấu trúc từ nguyên lý gốc (first-principles refactor).
3. **Cập nhật `src/lib/AGENTS.md`**:
   - Ghi tài liệu ngắn gọn cho `AF-05`, `AF-06`, `AF-07` ngay dưới `AF-01..AF-04` (duy trì tổng dung lượng rất nhỏ so với trần `24,000` UTF-8 bytes và giữ nguyên toàn bộ chuỗi kiểm tra trong `.agents/scripts/code-freeze-guard.test.ts`).
4. **Cập nhật `docs/CHANGELOG.md` & đồng bộ `docs/plans/INDEX.md`**:
   - Ghi 1 mục ngắn gọn vào `docs/CHANGELOG.md` (hiện `30,859` bytes; sau khi thêm ~`900` bytes vẫn đạt ~`31,760` bytes `< 35,000` bytes nên **không cần** xoay vòng `docs/archive/CHANGELOG-legacy.md`).
   - Đóng kế hoạch (`Status: Completed`), di chuyển sang `docs/plans/archive/2026-12/` và đồng bộ `docs/plans/INDEX.md` qua `node scripts/sync-plans-index.mjs`.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** tái cấu trúc mã nguồn runtime của ứng dụng trong kế hoạch này: không gỡ 2 chu trình value-import hiện hữu (`modelCapabilities.ts <-> studioAccessPolicy.ts`, `novelcrafterStrataProvider.server.ts <-> novelcrafterStreamRunner.server.ts`), không cắt 38 cạnh cross-feature hiện hữu, không sửa `shallow-module` / `field-leak`, và không chuyển 4 tệp test trong `TIME_IN_TEST_BASELINE` sang fake timers. Toàn bộ các mục đó thuộc bước kiểm toán ứng dụng read-only (Step 2) và các đợt refactor sau.
- **KHÔNG** cài đặt gói npm mới hay công cụ Rust `deslop-please` bên ngoài (`package.json` giữ nguyên).
- **KHÔNG** sửa `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/agents/**`, hoặc `.agents/scripts/code-freeze-guard.{js,test.ts}`.
- **KHÔNG** sửa hay xoay vòng `docs/archive/CHANGELOG-legacy.md` vì `docs/CHANGELOG.md` còn hơn `3,000` UTF-8 bytes dự phòng dưới ngưỡng `35,000` bytes.
- **KHÔNG** làm yếu, bỏ qua (`.skip`/`.only`), hoặc xóa bất kỳ `expect()` hiện có nào trong `tests/architecture/fitness.test.ts`.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Đã Đọc & Xác Minh

- `.agents/rules/00-core.md` — Quy tắc cốt lõi, TS strict (`unknown`, cấm `any`), cấm lệnh git mutating.
- `.agents/rules/01-workflow.md` — Phân tầng Tier 2 High-Risk, Zero-Self-Execution, Independent Critic Pass, Verification Gate PowerShell 5.1.
- `.agents/rules/02-bilingual-writing.md` — Quy chuẩn STE-lite cho `docs/**` và `docs/CHANGELOG.md` (tránh từ đệm, giữ nguyên Untouchables).
- `src/lib/AGENTS.md:1-18` — Định nghĩa ranh giới `AF-01..AF-04` và chuẩn thư viện `src/lib/`.
- `.agents/skills/vikini-audit/SKILL.md:1-56` — Quy trình kiểm toán hiện hành (`/audit`).
- `tests/architecture/architectureRules.ts:1-243` — Bộ phân tích AST TypeScript hiện có cho `AF-01..AF-04`.
- `tests/architecture/fitness.test.ts:1-112` — Bộ test `TC-AF-01..04` và `TC-AF-NP`.
- `scripts/verify-plan.mjs:1-508` — Bộ kiểm tra 7 mục bắt buộc, `file:line`, và trigger Independent Critic Pass (`isCriticTriggerFile` tại `scripts/verify-plan.mjs:218-243`).
- `scripts/verify-docs.mjs:1-599` — Bộ kiểm tra link Markdown, negative grep đường dẫn cũ/shorthand, trần byte `AGENTS.md <= 24,000` (`scripts/verify-docs.mjs:133-149`), trần `CHANGELOG.md < 35,000` (`scripts/verify-docs.mjs:544-563`).
- `.agents/scripts/code-freeze-guard.test.ts:1630-1637,2080-2101,2342-2360,3068-3089` — Các assertion bảo vệ `src/lib/AGENTS.md` và `.agents/skills/vikini-audit/SKILL.md`.
- `vitest.config.ts:1-31` — Cấu hình Vitest loại trừ `tests/e2e/**` (`vitest.config.ts:11`), bao gồm `src/**/*.test.{ts,tsx}` và `tests/architecture/fitness.test.ts`.
- `tests/e2e/smoke.test.ts:1-13` — Tệp Playwright E2E mang đuôi `.test.ts` (`import { test, expect } from "@playwright/test"` tại dòng 1), xác nhận lý do bắt buộc phải loại trừ `tests/e2e/` khỏi `AF-07`.
- `src/lib/features/voice/index.ts:1-34` — Tệp barrel thư mục tính năng, xác nhận nhu cầu phân giải bare barrel `@/lib/features/voice` và relative `"."`/`".."`.
- `docs/CHANGELOG.md:1-60` — Định dạng bản ghi mới nhất trên cùng.
- `scripts/sync-plans-index.mjs:1-334` — Cơ chế đồng bộ `docs/plans/INDEX.md`.

#### Skills Loaded & Applied

- **`.agents/skills/vikini-audit/SKILL.md`** — Đọc đầy đủ (`lines 1-56`) để mở rộng tiêu chí kiểm toán cấu trúc `deslop-please` mà không làm trùng lặp hay xung đột với `TC-GOV-02` và chuẩn hiện có.
- **`.agents/rules/02-bilingual-writing.md`** — Áp dụng STE-lite khi viết kế hoạch, cập nhật `SKILL.md`, `src/lib/AGENTS.md`, và `docs/CHANGELOG.md`.

---

### 3. Assumptions & Cross-Task Dependencies

Mọi giả định và con số baseline dưới đây đều được kiểm chứng trực tiếp bằng mã nguồn `[SRC]` và phép đo AST read-only `[CMD]` trên workspace hiện tại (`2026-12-21`):

1. **Bộ AST hiện tại và hàm export cũ (`[SRC]`)**:
   - `tests/architecture/architectureRules.ts:5-10` định nghĩa `ArchitectureViolation` với `rule: "AF-01" | "AF-02" | "AF-03" | "AF-04"`. Mở rộng union sang `"AF-01" | "AF-02" | "AF-03" | "AF-04" | "AF-05" | "AF-06" | "AF-07"` là tương thích ngược 100%.
   - `tests/architecture/architectureRules.ts:38-73` (`extractImportSpecifiers`) trả về mọi specifier (cả `import type` lẫn value) vì `AF-01..AF-03` cần chặn cả `import type` (đặc biệt `AF-02`). Không thay đổi hành vi hàm này; bổ sung hàm mới `extractTypedImportSpecifiers(sourceCode, filePath)` trả về `Array<{ specifier: string; isTypeOnly: boolean }>` để `AF-05` phân biệt value import với type-only import và `AF-06` báo cáo chính xác `isTypeOnly`.
   - `tests/architecture/architectureRules.ts:227-243` (`scanSrcArchitectureViolations`) tiếp tục chỉ chạy `AF-01..AF-04` để giữ nguyên 100% hợp đồng `TC-AF-01..04` (`tests/architecture/fitness.test.ts:17-20`). Các quy tắc mới có scanner riêng (`scanLibCycleViolations`, `scanCrossFeatureTangleViolations`, `scanTimeInTestViolations`).
2. **Đo đạc live `AF-05` (`module-cycle` trong `src/lib/**`) (`[CMD]`, `[SRC]`)\*\*:
   - Quét `245` tệp sản phẩm không phải test trong `src/lib/**` bằng `ts.createSourceFile` + Tarjan SCC:
     - **Value-import cycles (thực thi runtime)**: Đúng **2** SCC (4 tệp):
       1. `src/lib/features/image-gen/modelCapabilities.ts <-> src/lib/features/image-gen/studioAccessPolicy.ts` (`src/lib/features/image-gen/modelCapabilities.ts:264-270` re-export hàm từ `./studioAccessPolicy`; `src/lib/features/image-gen/studioAccessPolicy.ts:1-26` import hằng/hàm từ `./modelCapabilities`).
       2. `src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts <-> src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts` (`src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts:19-22` import `consumeOpenAICompatibleChunks` từ `./novelcrafterStreamRunner.server`; `src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts:9` import `streamStrataProvider` từ `./novelcrafterStrataProvider.server`).
     - **All-import cycles (bao gồm `import type`)**: Thêm **2** SCC thuần type bị xóa sạch khi biên dịch TS (tổng 4 SCC):
       - `src/lib/features/chat/streamActivity.ts <-> src/lib/features/chat/streamProtocol.ts <-> src/lib/features/chat/streamProtocolTypes.ts` (`src/lib/features/chat/streamActivity.ts:11` dùng `import type`).
       - `src/lib/features/novelcrafter/promptStudioPresets.ts <-> src/lib/features/novelcrafter/promptStudioSettings.ts` (`src/lib/features/novelcrafter/promptStudioPresets.ts:11` dùng `import type`).
   - **Quyết định thiết kế**: `AF-05` thực thi nghiêm trên **value-import cycles** (rủi ro TDZ / undefined export lúc runtime) với `ALLOWED_LIB_VALUE_CYCLES` gồm đúng 2 khóa SCC trên; `findLibModuleCycles(srcRoot, { includeTypeOnly: true })` hỗ trợ kiểm toán toàn đồ thị khi cần.
3. **Đo đạc live `AF-06` (`tangle` trong `src/lib/features/**`) (`[CMD]`)\*\*:
   - Quét toàn bộ tệp sản phẩm trong `src/lib/features/<feature>/**` tìm thấy đúng **38** cạnh xuyên tính năng (`32` value + `6` type-only) trên **19** cặp tính năng có hướng, bao gồm **2** cặp ghép nối 2 chiều (`chat <-> files` và `live <-> voice`).
   - Mọi cạnh trong 38 cạnh đều có `(from, to)` duy nhất và phân giải trực tiếp tới tệp `.ts` thực trên đĩa. Khóa ratchet theo đúng 38 cặp tệp `from -> to` ngăn chặn ngay cả cạnh mới phát sinh trong cặp tính năng đã từng ghép nối.
4. **Đo đạc live `AF-07` (`time-in-test` trong `src/` & `tests/`, loại trừ `tests/e2e/`) (`[CMD]`, `[SRC]`)**:
   - `tests/e2e/smoke.test.ts:1-13` là tệp Playwright (`@playwright/test`) dù có đuôi `.test.ts` và bị `vitest.config.ts:11` loại trừ cùng toàn bộ `tests/e2e/**`. Do đó `AF-07` loại trừ rõ `tests/e2e/` để tránh chặn giả các bài test Playwright (không có `vi.useFakeTimers()`).
   - Quét toàn bộ `493` tệp Vitest `*.test.{ts,tsx}` (`492` trong `src/` + `1` trong `tests/`: `tests/architecture/fitness.test.ts`) tìm thấy đúng **4** tệp `.test.ts` gọi `setTimeout` thật mà không gọi `useFakeTimers()`:
     1. `src/app/features/chat/components/hooks/useChatStreamController.test.ts:506`
     2. `src/lib/core/strataQueue.test.ts:24`
     3. `src/lib/features/chat/draftConversation.test.ts:31`
     4. `src/lib/features/novelcrafter/storySyncCoordinator.test.ts:61`
   - Các tệp dùng `vi.spyOn(globalThis, "setTimeout")` (`src/lib/core/decisionsClient.test.ts:168,194`), `vi.spyOn(globalThis, "setInterval")` (`src/app/features/image-gen/components/hooks/useImageStudioActions.test.ts:116`), và `test.setTimeout(120_000)` (`tests/e2e/a11y.spec.ts:104`) trả về **0** false positive.
   - `tests/architecture/fitness.test.ts` chứa fixture dạng chuỗi ký tự cho `AF-07` nên không tự kích hoạt false positive khi `AF-07` quét thư mục `tests/`.
5. **Blast-Radius & Governance Caps (`[CMD]`, `[SRC]`)**:
   - `src/lib/AGENTS.md` hiện dài `2,171` UTF-8 bytes (`2,163` chars, `18` dòng) so với trần `24,000` bytes / `16,000` chars (`scripts/verify-docs.mjs:12-13,133-149`). Các test bắt buộc tại `.agents/scripts/code-freeze-guard.test.ts:1630-1637` yêu cầu `src/lib/AGENTS.md` giữ nguyên `"AF-01"`, `"AF-04"`, `"unknown"`, `"toast.error()"`, `"800"`, `"Advisory Only"`; `.agents/scripts/code-freeze-guard.test.ts:2091,2350,3075` cấm mẫu Claude CLI, đường dẫn shorthand, và ngưỡng dòng cũ (`<= 40`, `<= 350`, `<= 400`, `<= 300`, `> 500 lines`).
   - `.agents/skills/vikini-audit/SKILL.md` hiện dài `3,285` UTF-8 bytes (`56` dòng), không có thư mục `references/` và không nằm trong `PROGRESSIVE_SKILL_CAPS` (`scripts/verify-docs.mjs:21-24,203-208`). Phải qua kiểm tra `TC-GOV-02` (`.agents/scripts/code-freeze-guard.test.ts:3068-3089`) và negative grep shorthand (`scripts/verify-docs.mjs:456-487`).
   - `docs/CHANGELOG.md` hiện dài `30,859` UTF-8 bytes (`18` heading hiện hành + `200` legacy = `218` tổng, xác minh qua `node scripts/verify-docs.mjs`), còn `4,141` bytes dưới ngưỡng `35,000` bytes (`scripts/verify-docs.mjs:558-563`).
   - Kế hoạch chạm `.agents/skills/vikini-audit/SKILL.md` và `src/lib/AGENTS.md` nên `scripts/verify-plan.mjs:218-253` sẽ kích hoạt `CRITIC_REQUIRED yes` (Tier 2 — yêu cầu Independent Critic Pass).

---

### 4. Bảng Verified Versions

| Công cụ / Thư viện | Phiên bản dự án (`package.json` / Runtime)      | Phiên bản mới nhất 2026 (đã xác minh)                  | Nguồn tham chiếu                                                                    | Ghi chú tương thích                                                                                 |
| :----------------- | :---------------------------------------------- | :----------------------------------------------------- | :---------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| **Node.js**        | `24.12.0` (`engines: 24.x`, `package.json:119`) | `26.x` Active LTS (`24.x` Maintenance LTS tới 04/2028) | `[CMD]` `node -e` output; `[URL]` `https://nodejs.org/en/about/previous-releases`   | Giữ nguyên `24.x` theo `package.json:119`; dùng `node:fs`, `node:path` chuẩn ESM/TS                 |
| **TypeScript**     | `^5.9.3` (`package.json:115`)                   | `7.1` (native Go port, 12/2026)                        | `[SRC]` `package.json:115`; `[URL]` `https://devblogs.microsoft.com/typescript/`    | Dùng `ts.createSourceFile` / AST visitor ổn định của `typescript@5.9.3`; không nâng cấp trong scope |
| **Vitest**         | `^4.1.12` (`package.json:116`)                  | `5.1.x` (late 2026)                                    | `[SRC]` `package.json:116`; `[URL]` `https://github.com/vitest-dev/vitest/releases` | Tương thích 100% với `vitest.config.ts:1-31` hiện hành                                              |
| **ESLint**         | `^9.39.2` (`package.json:103`)                  | `10.0.x` (flat config only, 2026)                      | `[SRC]` `package.json:103`; `[URL]` `https://eslint.org/blog/`                      | Tệp TS mới tuân thủ rule `curly`, no-`any`, flat config hiện có                                     |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

- `[MODIFY]` `tests/architecture/architectureRules.ts` — Bổ sung type/helper AST, Tarjan SCC, baseline ratchets và scanner cho `AF-05`, `AF-06`, `AF-07` (`summarizeCrossFeatureTangles`, `findLibModuleCycles`, `extractRealTimerCalls`, `checkCrossFeatureTangleViolations`, `checkTimeInTestViolations`, v.v.); giữ nguyên 100% API `AF-01..AF-04`.
- `[MODIFY]` `tests/architecture/fitness.test.ts` — Giữ nguyên `TC-AF-01..04` và `TC-AF-NP`; thêm suite `AF-05..AF-07` live enforcement và Negative/Precision Probes.
- `[MODIFY]` `.agents/skills/vikini-audit/SKILL.md` — Bổ sung mục kiểm toán cấu trúc & deep-module (`deslop-please` criteria: `shallow-module`, `field-leak`, tham chiếu `AF-05..AF-07`, first-principles refactor) và Exit Criterion tương ứng.
- `[MODIFY]` `src/lib/AGENTS.md` — Bổ sung mô tả ngắn gọn cho `AF-05`, `AF-06`, `AF-07` cạnh `AF-01..AF-04`.
- `[MODIFY]` `docs/CHANGELOG.md` — Thêm 1 mục ngắn gọn ghi nhận tích hợp `AF-05..AF-07` và tiêu chí `vikini-audit` (`< 35,000` bytes).
- `[MODIFY]` `docs/plans/INDEX.md` — Đồng bộ tự động qua `node scripts/sync-plans-index.mjs` khi đóng kế hoạch.

---

### 6. Caller-First Design Sketch

#### 6.1 Public Types & Exported Contracts (`tests/architecture/architectureRules.ts`)

Giữ nguyên 100% các export hiện có (`SERVER_MODULE_SPECIFIER_RE`, `extractImportSpecifiers`, `hasUseClientDirective`, `isClientBoundaryFile`, `checkUiLayerViolations`, `checkClientServerBoundaryViolations`, `checkCoreUpwardViolations`, `checkServerUseClientViolations`, `scanSrcArchitectureViolations`), mở rộng `ArchitectureViolation["rule"]`, và thêm các API sau:

```ts
export interface ArchitectureViolation {
  rule: "AF-01" | "AF-02" | "AF-03" | "AF-04" | "AF-05" | "AF-06" | "AF-07";
  file: string;
  specifier?: string;
  reason: string;
}

export interface TypedImportSpecifier {
  specifier: string;
  isTypeOnly: boolean;
}

export interface CrossFeatureEdge {
  fromFeature: string;
  toFeature: string;
  from: string;
  to: string;
  specifier: string;
  isTypeOnly: boolean;
}

export interface CrossFeaturePairSummary {
  pair: string; // "${fromFeature} -> ${toFeature}"
  fromFeature: string;
  toFeature: string;
  edgeCount: number;
  valueEdgeCount: number;
  typeOnlyEdgeCount: number;
  bidirectional: boolean;
}

export interface CrossFeatureTangleSummary {
  totalEdges: number;
  valueEdges: number;
  typeOnlyEdges: number;
  pairCount: number;
  bidirectionalPairs: string[]; // sorted "${a} <-> ${b}"
  pairs: CrossFeaturePairSummary[];
  edges: CrossFeatureEdge[];
}

export interface RealTimerCall {
  fn: string;
  line: number;
}

export interface RealTimerScanResult {
  hasFakeTimers: boolean;
  calls: RealTimerCall[];
}

export interface BaselineRatchetResult {
  violations: ArchitectureViolation[];
  staleEntries: string[];
}
```

#### 6.2 Core Exported Functions & Baselines (`tests/architecture/architectureRules.ts`)

1. **Shared AST, Module Resolution & Stale-Baseline Ratchet Helpers**:
   - `extractTypedImportSpecifiers(sourceCode: string, filePath?: string): TypedImportSpecifier[]`:
     - `ImportDeclaration`: `isTypeOnly = true` khi `clause.isTypeOnly` HOẶC (`!clause.name && ts.isNamedImports(clause.namedBindings) && elements.length > 0 && elements.every((el) => el.isTypeOnly)`). Import hiệu ứng phụ (`import "./x"`) có `isTypeOnly = false`.
     - `ExportDeclaration` có `moduleSpecifier`: `isTypeOnly = true` khi `node.isTypeOnly` HOẶC (`ts.isNamedExports(node.exportClause) && elements.length > 0 && elements.every((el) => el.isTypeOnly)`).
     - `import("...")` và `require("...")`: `isTypeOnly = false`.
     - `ts.ImportTypeNode` (`type T = import("./x").Foo`): `isTypeOnly = true`.
   - `resolveImportToSrcPath(repoRelativeFile: string, specifier: string): string | null`:
     - Mở rộng nhánh relative tại `tests/architecture/architectureRules.ts:118` sang `specifier === "." || specifier === ".." || specifier.startsWith("./") || specifier.startsWith("../")` (vẫn giữ nguyên 100% kết quả với `@/`, `./`, `../`).
   - `resolveModuleFilePath(repoRelativeFile: string, specifier: string, knownFiles: ReadonlySet<string>): string | null`:
     - Gọi `resolveImportToSrcPath` (hỗ trợ `@/`, `.`, `..`, `./`, `../`), kiểm tra theo thứ tự xác định: exact, `.ts`, `.tsx`, `.mts`, `.cts`, `/index.ts`, `/index.tsx`, `/index.mts`, `/index.cts`, và ánh xạ `.js/.jsx/.mjs/.cjs` sang `.ts/.tsx/.mts/.cts`.
   - `extractFeatureName(repoRelativePath: string): string | null`:
     - Khớp `/^src\/lib\/features\/([^/]+)(?:\/|$)/` (bắt cả barrel không có `/` cuối như `src/lib/features/voice` từ `@/lib/features/voice`); trả về `null` nếu segment khớp là tên tệp trực tiếp mang đuôi nguồn (`SOURCE_FILE_EXT_RE`, ví dụ `src/lib/features/shared.ts`).
   - `findStaleBaselineEntries(allowed: ReadonlySet<string>, activeKeys: ReadonlySet<string>): string[]`:
     - Hàm đồng nhất cho cả `AF-05`, `AF-06`, và `AF-07`: trả về mảng đã sắp xếp gồm đúng tên các entry tồn tại trong `allowed` nhưng không còn xuất hiện trong `activeKeys` (giúp biết chính xác khóa nào cần xóa khỏi baseline ngay khi nợ kỹ thuật được gỡ).

2. **`AF-05` (`module-cycle` trong `src/lib/**`)\*\*:
   - `export const ALLOWED_LIB_VALUE_CYCLES: ReadonlySet<string>`:
     ```ts
     export const ALLOWED_LIB_VALUE_CYCLES: ReadonlySet<string> = new Set([
       "src/lib/features/image-gen/modelCapabilities.ts <-> src/lib/features/image-gen/studioAccessPolicy.ts",
       "src/lib/features/novelcrafter/novelcrafterStrataProvider.server.ts <-> src/lib/features/novelcrafter/novelcrafterStreamRunner.server.ts",
     ]);
     ```
   - `findModuleCyclesFromMap(filesByRepoPath: ReadonlyMap<string, string>, options?: { includeTypeOnly?: boolean; scopePrefix?: string }): string[][]` — Thuật toán Tarjan SCC trên đồ thị đã sắp xếp từ điển (`comp.length > 1` hoặc self-loop), trả về danh sách SCC đã sắp xếp.
   - `findLibModuleCycles(srcRoot: string, options?: { includeTypeOnly?: boolean }): string[][]` — Thu thập tệp sản phẩm `src/lib/**` (không phải test) vào `Map` rồi ủy quyền cho `findModuleCyclesFromMap`.
   - `checkLibCycleRatchetFromMap(filesByRepoPath: ReadonlyMap<string, string>, allowedCycles?: ReadonlySet<string>): BaselineRatchetResult` — Tính `activeKeys = new Set(cycles.map((c) => c.join(" <-> ")))`; trả về `{ violations, staleEntries }` với `violations` cho mọi SCC ngoài `allowedCycles` (`rule: "AF-05"`, kể cả chu trình cũ kéo thêm tệp thứ 3) và `staleEntries = findStaleBaselineEntries(allowedCycles, activeKeys)`.
   - `checkLibCycleViolationsFromMap(filesByRepoPath: ReadonlyMap<string, string>, allowedCycles?: ReadonlySet<string>): ArchitectureViolation[]` — Wrapper trả về `checkLibCycleRatchetFromMap(...).violations`.
   - `auditLibCycleRatchet(srcRoot: string, allowedCycles?: ReadonlySet<string>): BaselineRatchetResult` và `scanLibCycleViolations(srcRoot: string, allowedCycles?: ReadonlySet<string>): ArchitectureViolation[]`.

3. **`AF-06` (`tangle` — cross-feature coupling trong `src/lib/features/**`)\*\*:
   - `export const ALLOWED_CROSS_FEATURE_EDGES: ReadonlySet<string>` — Chứa đúng **38** khóa `"${from} -> ${to}"` đã đo ở Mục 3:
     - `chat -> files` (4): `conversations.ts -> fileService.server.ts`, `googleDocsResolver.server.ts -> documentParsers.ts`, `googleDocsResolver.server.ts -> fileValidation.ts`, `googleDocsResolver.server.ts -> geminiFiles.server.ts`
     - `files -> chat` (1): `useFileUpload.ts -> draftConversation.ts`
     - `gallery -> image-gen` (3): `galleryFilters.ts -> modelCapabilities.ts`, `galleryMapper.ts -> core/types.ts`, `galleryMapper.ts -> modelCapabilities.ts`
     - `hub -> live` (1): `limitsPresenter.ts -> liveTypes.ts`
     - `image-gen -> byok` (2): `generateImageValidation.server.ts -> byokHelpers.ts`, `nb3InteractionsService.server.ts -> byokHelpers.ts`
     - `image-gen -> chat` (3): `studioHelpers.ts -> conversationListHelpers.ts`, `studioPersistence.server.ts -> messages.ts`, `studioStorageUpload.server.ts -> storageCleanup.ts`
     - `image-gen -> files` (1): `studioNetworkHelpers.ts -> uploadPresentation.ts`
     - `live -> byok` (1): `liveTokenService.server.ts -> byokHelpers.ts`
     - `live -> chat` (2): `livePromptBuilder.server.ts -> conversations.ts`, `livePromptBuilder.server.ts -> systemPromptBudget.ts`
     - `live -> novelcrafter` (1): `livePromptBuilder.server.ts -> storyPersistence.server.ts`
     - `live -> personas` (1): `livePromptBuilder.server.ts -> prompt-builder.ts`
     - `live -> voice` (3): `liveEventPump.ts -> audioPcmCapture.ts`, `liveSessionTransport.ts -> audioPcmCapture.ts`, `liveSessionTransport.ts -> audioStreamMonitor.ts`
     - `local-llm -> chat` (1): `strataContextFit.ts -> thinkTags.ts`
     - `novelcrafter -> chat` (5): `novelcrafterStreamRunner.server.ts -> openUncensoredHelpers.ts`, `storyPersistence.server.ts -> conversations.ts`, `streamProviders.server.ts -> openUncensoredHelpers.ts`, `streamProviders.server.ts -> thinkTags.ts`, `workshopChat.server.ts -> openUncensoredHelpers.ts`
     - `novelcrafter -> gems` (1): `streamRouting.server.ts -> gems.ts`
     - `novelcrafter -> local-llm` (3): `novelcrafterStrataProvider.server.ts -> errors.ts`, `novelcrafterStrataProvider.server.ts -> strataContextFit.ts`, `novelcrafterStrataProvider.server.ts -> strataThinking.ts`
     - `novelcrafter -> personas` (3): `promptBuilder.ts -> prompt-builder.ts`, `streamRouting.server.ts -> personas.ts`, `streamRouting.server.ts -> prompt-builder.ts`
     - `projects -> files` (1): `knowledgeUploadHelpers.ts -> fileUploadHelpers.ts`
     - `voice -> live` (1): `audioPcmCapture.ts -> liveTypes.ts`
   - `checkCrossFeatureTangleViolations(repoRelativeFile: string, sourceCode: string, options?: { knownFiles?: ReadonlySet<string>; allowedEdges?: ReadonlySet<string> }): ArchitectureViolation[]`:
     - Bỏ qua tệp test hoặc tệp nguồn có `extractFeatureName(rel) === null` (hoặc tệp nằm trực tiếp ở gốc `src/lib/features/`).
     - Phân giải đích import: khi có `knownFiles`, gọi `resolveModuleFilePath(rel, spec, knownFiles)` và **fallback sang `resolveImportToSrcPath(rel, spec)`** nếu kết quả là `null` (tránh bỏ lọt specifier xuyên tính năng chưa tồn tại hoặc bare barrel); khi không có `knownFiles`, dùng `resolveImportToSrcPath(rel, spec)`.
     - Hợp nhất các import cùng `(from, to)` trong 1 tệp (ưu tiên `isTypeOnly = false` nếu có bất kỳ value import nào).
     - Khớp `allowedEdges` (mặc định `ALLOWED_CROSS_FEATURE_EDGES`): kiểm tra trực tiếp `"${from} -> ${to}"`; khi gọi **không có `knownFiles`** và `to` chưa có đuôi `.ts`/`.tsx`/`.mts`/`.cts`, kiểm tra thêm các ứng viên chuẩn hóa (`${to}.ts`, `${to}.tsx`, `${to}.mts`, `${to}.cts`, `${to}/index.ts`, `${to}/index.tsx`) để gọi đơn lẻ không gây false positive trên cạnh đã nằm trong `ALLOWED_CROSS_FEATURE_EDGES`.
     - Trả về `ArchitectureViolation` với `rule: "AF-06"` khi `fromFeature !== toFeature` và không khớp `allowedEdges`.
   - `summarizeCrossFeatureTanglesFromMap(filesByRepoPath: ReadonlyMap<string, string>): CrossFeatureTangleSummary` và `summarizeCrossFeatureTangles(srcRoot: string): CrossFeatureTangleSummary` — Trả về danh sách cạnh và cặp đã sắp xếp xác định, thống kê `totalEdges`, `valueEdges`, `typeOnlyEdges`, `pairCount`, và `bidirectionalPairs`.
   - `checkCrossFeatureTangleRatchetFromMap(filesByRepoPath: ReadonlyMap<string, string>, allowedEdges?: ReadonlySet<string>): BaselineRatchetResult`, `auditCrossFeatureTangleRatchet(srcRoot: string, allowedEdges?: ReadonlySet<string>): BaselineRatchetResult`, và `scanCrossFeatureTangleViolations(srcRoot: string, allowedEdges?: ReadonlySet<string>): ArchitectureViolation[]`.

4. **`AF-07` (`time-in-test`)**:
   - `export const TIME_IN_TEST_BASELINE: ReadonlySet<string>`:
     ```ts
     export const TIME_IN_TEST_BASELINE: ReadonlySet<string> = new Set([
       "src/app/features/chat/components/hooks/useChatStreamController.test.ts",
       "src/lib/core/strataQueue.test.ts",
       "src/lib/features/chat/draftConversation.test.ts",
       "src/lib/features/novelcrafter/storySyncCoordinator.test.ts",
     ]);
     ```
   - `extractRealTimerCalls(sourceCode: string, filePath?: string): RealTimerScanResult`:
     - Duyệt AST `ts.isCallExpression`, bóc các lớp bọc biểu thức (`ts.isParenthesizedExpression`, `ts.isAsExpression`, `ts.isTypeAssertionExpression`, `ts.isSatisfiesExpression`, `ts.isNonNullExpression`).
     - Đánh dấu `hasFakeTimers = true` khi gặp lời gọi `*.useFakeTimers(...)` hoặc `useFakeTimers(...)`.
     - Ghi nhận lời gọi timer thật khi callee là định danh `setTimeout`/`setInterval`, property access trên `globalThis`/`window`/`global`/`self`, hoặc element access chuỗi `"setTimeout"`/`"setInterval"` trên 4 đối tượng global trên.
   - `checkTimeInTestViolations(repoRelativeFile: string, sourceCode: string, allowedFiles?: ReadonlySet<string>): ArchitectureViolation[]`:
     - Chỉ áp dụng cho tệp khớp `/\.test\.tsx?$/i` **và không bắt đầu bằng `tests/e2e/`** (khớp với `vitest.config.ts:11`, loại trừ cả `tests/e2e/smoke.test.ts` lẫn `tests/e2e/*.spec.ts`).
     - Bỏ qua khi `allowedFiles.has(rel)` (mặc định `TIME_IN_TEST_BASELINE`), khi `hasFakeTimers === true`, hoặc khi `calls.length === 0`.
     - Trả về 1 `ArchitectureViolation` với `rule: "AF-07"`, `specifier` liệt kê các lời gọi (`setTimeout@L506`), và hướng dẫn dùng `vi.useFakeTimers()`.
   - `checkTimeInTestRatchetFromMap(filesByRepoPath: ReadonlyMap<string, string>, allowedFiles?: ReadonlySet<string>): BaselineRatchetResult` — Quét in-memory tập tệp kiểm thử (bỏ qua `tests/e2e/` và non-`.test.ts(x)`), tính `activeKeys` (các tệp có `calls.length > 0 && !hasFakeTimers`), trả về `{ violations, staleEntries }` với `staleEntries = findStaleBaselineEntries(allowedFiles, activeKeys)`.
   - `auditTimeInTestRatchet(repoRoot: string, allowedFiles?: ReadonlySet<string>): BaselineRatchetResult` và `scanTimeInTestViolations(repoRoot: string, allowedFiles?: ReadonlySet<string>): ArchitectureViolation[]`:
     - Quét `path.join(repoRoot, "src")` và `path.join(repoRoot, "tests")` (bỏ qua `tests/e2e/`) theo thứ tự sắp xếp xác định.

#### 6.3 Security & Governance Invariants

- **Zero external runtime/shell execution**: Toàn bộ `AF-05..AF-07` dùng thuần `node:fs`, `node:path`, và `typescript` đã cài sẵn — không gọi shell, không chạy mã người dùng, không đọc `.env*`.
- **Backward compatibility**: Không đổi tên/chữ ký/hành vi của `AF-01..AF-04` và `scanSrcArchitectureViolations`.
- **Governance doc integrity**: Giữ `src/lib/AGENTS.md` dưới `3,000` bytes (`<< 24,000` bytes), giữ nguyên toàn bộ token kiểm thử trong `.agents/scripts/code-freeze-guard.test.ts:1630-1637`, không chèn shorthand path (`rules/`, `skills/`, `workflows/` thiếu `.agents/`) và không chèn chuỗi giới hạn dòng cũ vi phạm `TC-GOV-02`.

---

### 7. Các Bước Thực Hiện Tuần Tự

- [ ] **Bước 1 — Mở rộng `tests/architecture/architectureRules.ts` với `AF-05`, `AF-06`, `AF-07`**:
  1. Mở rộng kiểu `ArchitectureViolation["rule"]` thêm `"AF-05" | "AF-06" | "AF-07"` và thêm các interface `TypedImportSpecifier`, `CrossFeatureEdge`, `CrossFeaturePairSummary`, `CrossFeatureTangleSummary`, `RealTimerCall`, `RealTimerScanResult`, `BaselineRatchetResult`.
  2. Cập nhật `resolveImportToSrcPath()` hỗ trợ bare `"."` / `".."`; thêm `extractTypedImportSpecifiers()`, `resolveModuleFilePath()`, `extractFeatureName()` (khớp `/^src\/lib\/features\/([^/]+)(?:\/|$)/`, loại file gốc), và `findStaleBaselineEntries()` (giữ nguyên `extractImportSpecifiers()` không đổi hành vi).
  3. Cài đặt `AF-05`: `ALLOWED_LIB_VALUE_CYCLES` (đúng 2 SCC), `findModuleCyclesFromMap()`, `findLibModuleCycles()`, `checkLibCycleRatchetFromMap()`, `checkLibCycleViolationsFromMap()`, `auditLibCycleRatchet()`, `scanLibCycleViolations()`.
  4. Cài đặt `AF-06`: `ALLOWED_CROSS_FEATURE_EDGES` (đúng 38 cạnh), `checkCrossFeatureTangleViolations()` (fallback `resolveImportToSrcPath` khi `resolveModuleFilePath` trả `null`, chuẩn hóa khớp khóa `.ts`/barrel khi gọi không có `knownFiles`), `summarizeCrossFeatureTanglesFromMap()`, `summarizeCrossFeatureTangles()`, `checkCrossFeatureTangleRatchetFromMap()`, `auditCrossFeatureTangleRatchet()`, `scanCrossFeatureTangleViolations()`.
  5. Cài đặt `AF-07`: `TIME_IN_TEST_BASELINE` (đúng 4 tệp), `extractRealTimerCalls()` (bóc ngoặc đơn/`as`/`!`/`satisfies`), `checkTimeInTestViolations()` (loại trừ rõ `tests/e2e/`), `checkTimeInTestRatchetFromMap()`, `auditTimeInTestRatchet()`, `scanTimeInTestViolations()`.
  6. Kiểm tra tổng số dòng `tests/architecture/architectureRules.ts` giữ dưới ngưỡng khuyến nghị `<= 800` dòng và không dùng `any`.
- [ ] **Bước 2 — Mở rộng `tests/architecture/fitness.test.ts` với bộ test & Negative Probes `AF-05..AF-07`**:
  1. Giữ nguyên 100% khối `describe("Vikini Architecture Fitness (AF-01..AF-04)", ...)` và toàn bộ `expect()` hiện có.
  2. Thêm khối `describe("Vikini Deslop Architecture Fitness (AF-05..AF-07)", ...)` gồm `TC-AF-05`, `TC-AF-05-NP`, `TC-AF-06`, `TC-AF-06-NP`, `TC-AF-07`, `TC-AF-07-NP` theo đúng Test Contract tại Mục 8.
- [ ] **Bước 3 — Cập nhật `.agents/skills/vikini-audit/SKILL.md`**:
  1. Thêm bước kiểm tra **Structural & Deep-Module Checks (`deslop-please` criteria)** trước bước chạy `npm run verify`:
     - `shallow-module` (wide public exports, thin pass-through wrappers trong `src/lib/core/` và `src/lib/features/`; miễn trừ rõ ràng Next.js App Router conventions trong `src/app/` và UI primitives trong `src/components/ui/`).
     - `field-leak` (đọc/ghi trực tiếp trường nội bộ xuyên ranh giới module, đặc biệt `src/lib/store/` Zustand stores, caches, và SSE/live transport internals).
     - Tham chiếu chéo `AF-05` (`module-cycle`), `AF-06` (`tangle`), `AF-07` (`time-in-test`) tại `tests/architecture/fitness.test.ts`.
     - Nguyên tắc **First-Principles Refactor**: sửa gốc rễ abstraction/encapsulation hoặc quyền sở hữu module thay vì vá cơ học (không tách tệp mù quáng hay bọc thêm wrapper rỗng).
  2. Thêm Exit Criterion kiểm tra `AF-05..AF-07` PASS và báo cáo `shallow-module` / `field-leak` (nếu có) kèm `file:line`.
  3. Kiểm tra không có shorthand prefix thiếu `.agents/` và không khớp regex `TC-GOV-02`.
- [ ] **Bước 4 — Cập nhật `src/lib/AGENTS.md`**:
  1. Thêm 3 gạch đầu dòng ngắn gọn cho **AF-05**, **AF-06**, **AF-07** ngay sau **AF-04** dưới mục `## Automated Layer Boundaries (Enforced by tests/architecture/fitness.test.ts)` (giữ nguyên toàn bộ câu chữ của `AF-01..AF-04` và phần `TypeScript Strictness, Testing & Modularity` để bảo toàn 100% assertion tại `.agents/scripts/code-freeze-guard.test.ts:1630-1637`).
- [ ] **Bước 5 — Cập nhật `docs/CHANGELOG.md`**:
  1. Chèn 1 mục `## 2026-12-21: Integrate deslop-please Architecture Fitness (AF-05..AF-07) & Audit Criteria` vào đầu `docs/CHANGELOG.md` theo chuẩn STE-lite (~`800–1,000` bytes).
  2. Xác nhận dung lượng `docs/CHANGELOG.md` vẫn nhỏ hơn `35,000` UTF-8 bytes qua `node scripts/verify-docs.mjs --strict-shorthand`.
- [ ] **Bước 6 — Chạy Verification Gate đầy đủ & Đóng kế hoạch**:
  1. Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
  2. Sau khi toàn bộ cổng kiểm tra PASS, chuyển header kế hoạch sang `- **Status**: Completed`, di chuyển sang `docs/plans/archive/2026-12/`, và đồng bộ `docs/plans/INDEX.md` qua `node scripts/sync-plans-index.mjs`.

---

### 8. Test Contract

| Test Case ID     | Loại Probe                 | Đầu vào (Inputs)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Đầu ra kỳ vọng (Expected Output / Invariant)                                                                                                                                                                                                                                                             | Biên & chế độ lỗi (Boundary / Failure Mode)                                                                                                                                               |
| :--------------- | :------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-AF-01..04** | Regression (Existing)      | Live `src/**` qua `scanSrcArchitectureViolations(SRC_ROOT)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `[]` (0 vi phạm, giữ nguyên 100% assertion cũ)                                                                                                                                                                                                                                                           | Bất kỳ thay đổi nào làm hỏng `extractImportSpecifiers` hoặc `AF-01..AF-04` sẽ fail ngay                                                                                                   |
| **TC-AF-05**     | Live Fitness & Ratchet     | Live `src/lib/**` qua `auditLibCycleRatchet(SRC_ROOT)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `violations` bằng `[]` và `staleEntries` bằng `[]`                                                                                                                                                                                                                                                       | Bất kỳ chu trình value-import mới/mở rộng nào fail ở `violations` (`rule: "AF-05"`); bất kỳ entry baseline nào đã gỡ fail đích danh ở `staleEntries`                                      |
| **TC-AF-05-NP**  | Negative & Precision Probe | Đồ thị in-memory qua `checkLibCycleRatchetFromMap` & `findModuleCyclesFromMap`: (a) 2-node value cycle, (b) 3-node value cycle, (c) self-loop, (d) 2-node allow-listed cycle mở rộng lên 3 node, (e) chu trình qua bare relative `"."` / `".."` (`index.ts` ↔ `helper.ts`), (f) stale entry trong `allowedCycles`, (g) `import type` / `export type` / `import { type X }` cycle                                                                                                                                                                                                                                                                                                                                                                             | (a)-(e) trả về 1 vi phạm `rule: "AF-05"`; (f) trả về đúng tên khóa thừa trong `staleEntries`; (g) trả về `[]` ở chế độ mặc định và trả về 1 SCC khi `{ includeTypeOnly: true }`                                                                                                                          | Tránh false positive trên type-only erased cycles; bắt được re-export value, side-effect `import "./b"`, dynamic `import()`, bare `"."`/`".."`, và entry baseline thừa                    |
| **TC-AF-06**     | Live Fitness & Ratchet     | Live `src/lib/features/**` qua `auditCrossFeatureTangleRatchet(SRC_ROOT)` và `summarizeCrossFeatureTangles(SRC_ROOT)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `violations` bằng `[]`; `staleEntries` bằng `[]`; `summary.totalEdges === ALLOWED_CROSS_FEATURE_EDGES.size`; `summary.valueEdges + summary.typeOnlyEdges === summary.totalEdges`; `summary.bidirectionalPairs` chứa `"chat <-> files"` và `"live <-> voice"` (không hardcode số `32`/`6` trên live repo) | Bất kỳ import xuyên tính năng chưa khai báo nào fail ở `violations` (`rule: "AF-06"`); cạnh đã gỡ fail đích danh ở `staleEntries`; chuyển đổi value sang `import type` không gây fail giả |
| **TC-AF-06-NP**  | Negative & Precision Probe | Mã nguồn giả lập & đồ thị in-memory qua `checkCrossFeatureTangleViolations`, `checkCrossFeatureTangleRatchetFromMap`, `summarizeCrossFeatureTanglesFromMap`: (a) `@/lib/features/files/newHelper` từ `chat/x.ts`, (b) relative `../files/newHelper` và bare barrel `@/lib/features/voice` (không có `/` cuối) từ `chat/x.ts`, (c) `import type` xuyên tính năng chưa allow-list, (d) gọi `checkCrossFeatureTangleViolations` **không truyền `knownFiles`** cho cạnh extensionless đã allow-list (`chat/conversations.ts -> @/lib/features/files/fileService.server`), (e) stale entry trong `allowedEdges`, (f) tổng hợp synthetic có 1 value edge + 1 type-only edge 2 chiều, (g) import cùng tính năng / `@/lib/core/logger` / `*.test.ts` / chuỗi-comment | (a),(b),(c) trả về 1 vi phạm `rule: "AF-06"`; (d) trả về `[]` (không false positive); (e) trả về đúng khóa thừa trong `staleEntries`; (f) trả về `totalEdges === 2`, `valueEdges === 1`, `typeOnlyEdges === 1`, `bidirectionalPairs === ["alpha <-> beta"]`; (g) trả về `[]`                             | Bắt cả `@/`, `../`, bare barrel `@/lib/features/<name>`, unresolvable fallback, và stale baseline; nhất quán giữa chế độ có và không có `knownFiles`                                      |
| **TC-AF-07**     | Live Fitness & Ratchet     | Live `src/**/*.test.{ts,tsx}` & `tests/**/*.test.{ts,tsx}` (loại trừ `tests/e2e/`) qua `auditTimeInTestRatchet(REPO_ROOT)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `violations` bằng `[]` và `staleEntries` bằng `[]`; `tests/architecture/fitness.test.ts` không tự kích hoạt false positive                                                                                                                                                                               | Bất kỳ tệp Vitest `.test.ts(x)` mới nào gọi timer thật không có `useFakeTimers()` fail ở `violations` (`rule: "AF-07"`); tệp đã bỏ real timer fail đích danh ở `staleEntries`             |
| **TC-AF-07-NP**  | Negative & Precision Probe | Mã nguồn giả lập qua `checkTimeInTestViolations`, `checkTimeInTestRatchetFromMap`, `extractRealTimerCalls`: (a) `setTimeout(cb, 10)`, (b) `setInterval(cb, 10)`, (c) `globalThis.setTimeout`, (d) `window.setInterval`, (e) `globalThis["setTimeout"]`, (f) `(setTimeout)(cb, 10)` và `(globalThis.setTimeout as typeof setTimeout)(cb, 10)`, (g) stale entry trong `allowedFiles`, (h) có `vi.useFakeTimers()`, (i) `vi.spyOn(globalThis, "setTimeout")`, (j) `test.setTimeout(120_000)`, (k) `ReturnType<typeof setTimeout>`, (l) chuỗi/comment, (m) tệp sản phẩm `.ts`, (n) **`tests/e2e/smoke.test.ts`** gọi `setTimeout`                                                                                                                                | (a)-(f) trả về 1 vi phạm `rule: "AF-07"`; (g) trả về đúng đường dẫn thừa trong `staleEntries`; (h)-(n) trả về `[]`                                                                                                                                                                                       | Loại bỏ 100% false positive trên Playwright E2E (`tests/e2e/*.test.ts`), spy string, `test.setTimeout`, kiểu TS, comment, chuỗi fixture; bắt stale baseline                               |
| **TC-GOV-REG**   | Governance Regression      | `npx vitest run .agents/scripts/code-freeze-guard.test.ts` & `node scripts/verify-docs.mjs --strict-shorthand`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Exit `0`, 0 lỗi governance, `CHANGELOG.md < 35,000` bytes, `src/lib/AGENTS.md <= 24,000` bytes                                                                                                                                                                                                           | Bảo đảm chỉnh sửa `src/lib/AGENTS.md` và `vikini-audit/SKILL.md` không phá vỡ `TC-GOV-02` hoặc M5 #5                                                                                      |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Wiring Probes

1. Chạy targeted Vitest cho bộ kiến trúc và bộ bảo vệ quản trị:
   - `npx vitest run tests/architecture/fitness.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot`
   - Kỳ vọng: Toàn bộ `TC-AF-01..04`, `TC-AF-NP`, `TC-AF-05`, `TC-AF-05-NP`, `TC-AF-06`, `TC-AF-06-NP`, `TC-AF-07`, `TC-AF-07-NP`, và toàn bộ suite `code-freeze-guard.test.ts` (gồm M5 #5 và `TC-GOV-02`) PASS.
2. Chạy đầy đủ Verification Gate của Vikini (PowerShell 5.1):
   - `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
   - Kỳ vọng: Exit `0` trên cả 4 lệnh; `CHANGELOG.md < 35,000` bytes; 0 broken links; 0 shorthand prefixes; 0 ESLint warnings/errors.

#### Negative Probes

1. **NP-01 (`AF-05` Cycle Expansion, Bare Relative & Stale Baseline)**: Trong `TC-AF-05-NP`, (a) mở rộng cặp 2 tệp trong allow-list thành chu trình 3 tệp (`A -> B -> C -> A`), (b) tạo chu trình qua bare `"."` / `".."`, và (c) chèn 1 khóa SCC không tồn tại vào `allowedCycles` → xác nhận `checkLibCycleRatchetFromMap` báo `rule: "AF-05"` ở (a),(b) và liệt kê chính xác khóa thừa trong `staleEntries` ở (c).
2. **NP-02 (`AF-06` Undeclared Cross-Feature, Bare Barrel, No-`knownFiles` & Stale Baseline)**: Trong `TC-AF-06-NP`, (a) tạo import mới giữa hai tính năng đã có cạnh cũ (`novelcrafter/newFile.ts -> @/lib/features/chat/thinkTags`) và bare barrel (`chat/x.ts -> @/lib/features/voice`), (b) gọi `checkCrossFeatureTangleViolations` không có `knownFiles` cho cạnh extensionless đã nằm trong `ALLOWED_CROSS_FEATURE_EDGES`, và (c) chèn cạnh thừa vào `allowedEdges` → xác nhận (a) trả `rule: "AF-06"`, (b) trả `[]`, và (c) trả đúng khóa thừa trong `staleEntries`.
3. **NP-03 (`AF-07` E2E Exclusion, Spy Precision & Stale Baseline)**: Trong `TC-AF-07-NP`, truyền `tests/e2e/smoke.test.ts` có `setTimeout`, cùng `vi.spyOn(globalThis, "setTimeout")`, `vi.spyOn(globalThis, "setInterval")`, `test.setTimeout(120_000)`, `type T = ReturnType<typeof setTimeout>`, và chuỗi `"setTimeout(r, 10)"` → xác nhận trả `[]` (0 false positive); đồng thời truyền tệp thừa vào `allowedFiles` của `checkTimeInTestRatchetFromMap` → xác nhận trả đúng đường dẫn thừa trong `staleEntries`.
4. **NP-04 (Governance Shorthand & Stale Line Cap)**: Chạy `node scripts/verify-docs.mjs --strict-shorthand` và `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot` → xác nhận `0` shorthand prefix và `TC-GOV-02` PASS trên `src/lib/AGENTS.md` và `.agents/skills/vikini-audit/SKILL.md`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản lỗi (Adversarial Timeline)                                                                                                                                                                                                                                                      | Mức độ     | Biện pháp kiểm soát kỹ thuật (Technical Controls)                                                                                                                                                                                     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **R1. Sai lệch ký tự đường dẫn Windows (`\`) vs POSIX (`/`) trong baseline allow-list `AF-05..AF-07`** — Nếu `path.relative` giữ `\` trên Windows, so khớp `Set.has()` sẽ trượt và làm `TC-AF-05..07` fail giả.                                                                                   | Cao        | Chuẩn hóa mọi đường dẫn qua `normalizeRepoPath()` (`replace(/\\/g, "/").replace(/^\.\//, "")`) trước khi tạo khóa SCC, khóa cạnh `from -> to`, và so khớp `TIME_IN_TEST_BASELINE`.                                                    |
| **R2. False positive trên `tests/architecture/fitness.test.ts` khi `AF-07` tự quét thư mục `tests/`** — Nếu kiểm tra bằng regex thay vì AST, chuỗi mẫu `"setTimeout(r, 10)"` trong `TC-AF-07-NP` sẽ làm `TC-AF-07` tự fail.                                                                       | Cao        | Dùng 100% TypeScript AST (`ts.isCallExpression`) chỉ khớp lời gọi thực sự; kiểm chứng trực tiếp qua `TC-AF-07` quét live `tests/**` trả về `[]`.                                                                                      |
| **R3. Làm gãy các assertion bảo vệ `src/lib/AGENTS.md` hoặc `.agents/skills/vikini-audit/SKILL.md`** — Xóa cụm từ bắt buộc (`AF-01`, `AF-04`, `800`, `Advisory Only`) hoặc vô tình viết shorthand `skills/...` sẽ làm `code-freeze-guard.test.ts` hoặc `verify-docs.mjs --strict-shorthand` fail. | Trung bình | Chỉ bổ sung dòng mới cho `AF-05..AF-07`, giữ nguyên các dòng hiện có của `src/lib/AGENTS.md`; dùng đầy đủ tiền tố `.agents/` trong mọi tham chiếu; xác minh bằng `code-freeze-guard.test.ts` và `verify-docs.mjs --strict-shorthand`. |
| **R4. `tests/architecture/architectureRules.ts` vượt ngưỡng khuyến nghị `800` dòng** — Danh sách 38 cạnh baseline + 3 bộ quét AST có thể làm tệp phình dài nếu viết lặp lại.                                                                                                                      | Thấp       | Tái sử dụng chung `createTsAst`, `collectSourceFiles`, `normalizeRepoPath`, `extractTypedImportSpecifiers`; ước tính tổng tệp sau chỉnh sửa ~`560–650` dòng (`< 800` dòng).                                                           |
| **R5. `docs/CHANGELOG.md` tiệm cận ngưỡng `35,000` UTF-8 bytes** — Hiện ở `30,859` bytes; ghi quá dài sẽ làm `verify-docs.mjs` fail.                                                                                                                                                              | Thấp       | Viết mục changelog cô đọng ~`850` bytes (tổng ~`31,710` bytes `< 35,000` bytes) và xác minh trực tiếp bằng `node scripts/verify-docs.mjs --strict-shorthand`.                                                                         |

---

## Audit History

### Audit Run 1

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]` (Primary Architecture Review)
- **Date**: 2026-12-21
- **Verification Gate**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-architecture-fitness-and-audit.md` → `PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes (.agents/skills/vikini-audit/SKILL.md, src/lib/AGENTS.md)`.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`CHANGELOG.md` = `30,859` bytes `< 35,000`; `18 + 200 = 218` headings; all governance caps & shorthand checks pass).
  - `[CMD]` `npx vitest run tests/architecture/fitness.test.ts --reporter=dot` → `2/2 PASS`; `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot` → `149/149 PASS`.
- **Prior Findings Check**: N/A (Run 1 — initial Primary review).

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                  | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :-- | :--------------- | :-------- | :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `tests/e2e/smoke.test.ts:1-13`                            | `[SRC]` `tests/e2e/smoke.test.ts:1` import `@playwright/test` dù có đuôi `.test.ts`; `[SRC]` `vitest.config.ts:11` loại trừ `tests/e2e/**`; `[ADV]` Kế hoạch dòng 88 (`2 trong tests/`) và dòng 252–256 chỉ loại trừ `*.spec.ts` nên quét nhầm `tests/e2e/smoke.test.ts`                                                                                                                                    | Mọi Playwright E2E test đặt tên `tests/e2e/*.test.ts` dùng timer sẽ bị `AF-07` chặn giả và yêu cầu `vi.useFakeTimers()` không tồn tại trong Playwright. Cần loại trừ rõ `tests/e2e/` trong `checkTimeInTestViolations` và `scanTimeInTestViolations` (khớp `vitest.config.ts:11`), cập nhật số tệp Vitest mục 3 (`492` ở `src/` + `1` ở `tests/` = `493`), và thêm Precision Probe cho `tests/e2e/smoke.test.ts` trong `TC-AF-07-NP`.                                                                                                                                                                                                                                                                                                          |
| 2   | `DEFECT`         | `[MAJOR]` | `tests/architecture/fitness.test.ts:17-20`                | `[SRC]` `src/lib/features/chat/draftConversation.test.ts:31`; `[ADV]` Kế hoạch dòng 302 (`length === 2`), dòng 304 (`totalEdges === 38`, `valueEdges === 32`, `typeOnlyEdges === 6`), dòng 306 (`TC-AF-07` không kiểm tra stale baseline)                                                                                                                                                                   | Hợp đồng stale-baseline không nhất quán giữa `AF-05..AF-07`: (a) `AF-07` không kiểm tra entry cũ trong `TIME_IN_TEST_BASELINE` nên tệp đã chuyển sang fake timers vẫn nằm trong allow-list vĩnh viễn và mở lỗ hổng hồi quy; (b) `TC-AF-06` hardcode trùng lặp `valueEdges === 32` và `typeOnlyEdges === 6` nên cải thiện 1 cạnh value sang `import type` sẽ làm fail giả; (c) fail theo độ dài không chỉ tên entry thừa cần xóa. Cần chuẩn hóa helper phát hiện stale baseline cho cả `AF-05`, `AF-06`, `AF-07` (`staleEntries === []` kèm Negative Probe), và bỏ số cứng `32`/`6` trong `TC-AF-06` (giữ bất biến `valueEdges + typeOnlyEdges === totalEdges` và test chi tiết ở `TC-AF-06-NP`).                                               |
| 3   | `DEFECT`         | `[MAJOR]` | `tests/architecture/architectureRules.ts:114-123`         | `[SRC]` `src/lib/features/chat/conversations.ts:3` import extensionless `@/lib/features/files/fileService.server`; `[SRC]` `src/lib/features/voice/index.ts:1-34` là barrel directory; `[ADV]` Kế hoạch dòng 192–193 và 229–233                                                                                                                                                                             | Ba lỗ hổng phân giải đường dẫn cho `AF-05`/`AF-06`: (a) gọi `checkCrossFeatureTangleViolations` không truyền `knownFiles` trả về path không có `.ts`, trượt khỏi khóa `.ts` trong `ALLOWED_CROSS_FEATURE_EDGES` gây false positive ngay trên cạnh đã allow-list; (b) import barrel tính năng `@/lib/features/voice` (không có `/` sau tên feature) sẽ trượt nếu `extractFeatureName` yêu cầu dấu `/` cuối; (c) `resolveModuleFilePath` chỉ kiểm `./` và `../` nên bỏ sót relative bare `"."` và `".."`, còn live `AF-06` nếu `resolveModuleFilePath` trả `null` nên fallback về `resolveImportToSrcPath` để không bỏ lọt specifier xuyên tính năng. Cần bổ sung xử lý 3 trường hợp này và probe tương ứng trong `TC-AF-05-NP` / `TC-AF-06-NP`. |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:264-270` | `[SRC]` `modelCapabilities.ts:264-270` ↔ `studioAccessPolicy.ts:1-26` và `novelcrafterStrataProvider.server.ts:19-22` ↔ `novelcrafterStreamRunner.server.ts:9`; `[CMD]` `git grep` xác nhận đúng 38 cạnh cross-feature (`32` value + `6` type-only: `galleryMapper.ts:12-17`, `hub/limitsPresenter.ts:9`, `studioHelpers.ts:28`, `liveEventPump.ts:4`, `streamRouting.server.ts:6`, `audioPcmCapture.ts:4`) | Số liệu baseline live cho `AF-05` (`2` value SCC, `2` type-only SCC), `AF-06` (`38` cạnh, `19` cặp, `2` cặp 2 chiều), và `AF-07` (`4` tệp `.test.ts` gọi `setTimeout` thật) khớp 100% mã nguồn thực tế; phân tách `extractTypedImportSpecifiers` giữ nguyên hợp đồng `AF-01..AF-04`. (Gợi ý nhỏ: bóc thêm `ts.isAsExpression` / `ts.isNonNullExpression` cùng `ts.isParenthesizedExpression` trong `extractRealTimerCalls`.)                                                                                                                                                                                                                                                                                                                   |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `.agents/scripts/code-freeze-guard.test.ts:1630-1637`     | `[SRC]` `src/lib/AGENTS.md:1-18`, `.agents/skills/vikini-audit/SKILL.md:1-56`, `.agents/scripts/code-freeze-guard.test.ts:3068-3089`; `[CMD]` `verify-docs.mjs --strict-shorthand` & `code-freeze-guard.test.ts` (`149/149 PASS`)                                                                                                                                                                           | Ngân sách quản trị và bộ test bảo vệ đều an toàn (`src/lib/AGENTS.md` `2,171 B << 24,000 B`; `docs/CHANGELOG.md` `30,859 B < 35,000 B` còn `4,141 B` dự phòng); kế hoạch giữ nguyên toàn bộ token M5 #5 và tránh mọi chuỗi cấm của `TC-GOV-02` và shorthand path.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / TypeScript / ESLint)**: **PASS (with changes)** — Zero new npm packages; pure `node:fs`/`node:path`/`typescript` AST compatible with TS `5.9.3` & Vitest `4.1.12`.
- **S2 (Lifecycle / Runtime / Resolution)**: **FAIL (`[MAJOR]` #1, #3)** — `tests/e2e/smoke.test.ts` leaks into `AF-07` scan; `checkCrossFeatureTangleViolations` without `knownFiles` mismatches `.ts` allow-list keys and bare feature barrel imports (`@/lib/features/voice`); bare `"."`/`".."` relative imports missed in `resolveModuleFilePath`.
- **S3 (Database / Migrations)**: **N/A** — Không chạm `supabase/**` hay truy vấn DB.
- **S4 (State / Ratchet Contract)**: **FAIL (`[MAJOR]` #2)** — `AF-07` thiếu kiểm tra stale baseline; `TC-AF-06` hardcode trùng lặp `32`/`6` khiến việc chuyển đổi value import sang `import type` gây fail giả và không liệt kê tên entry thừa khi baseline thu hẹp.
- **S5 (Security / Boundaries)**: **PASS** — Không gọi shell, không đọc `.env*`, không làm yếu `AF-01..AF-04` hay bất kỳ `expect()` hiện có nào.
- **S6 (Governance Caps & Verification)**: **PASS** — `src/lib/AGENTS.md` (`<= 24,000 B`), `docs/CHANGELOG.md` (`< 35,000 B`), `code-freeze-guard.test.ts` (`149/149`), `CRITIC_REQUIRED yes` được nhận diện đầy đủ.

#### Yêu Cầu Chỉnh Sửa Trước Khi Duyệt (Actionable Revision Checklist)

1. Loại trừ rõ `tests/e2e/` khỏi `checkTimeInTestViolations` & `scanTimeInTestViolations` (khớp `vitest.config.ts:11`), cập nhật số liệu mục 3 (`493` tệp Vitest) và thêm probe `tests/e2e/smoke.test.ts` vào `TC-AF-07-NP`.
2. Chuẩn hóa cơ chế kiểm tra **stale baseline** đồng nhất cho cả `AF-05`, `AF-06`, `AF-07` (báo đích danh entry thừa và fail `TC-AF-05..07` khi baseline chứa mục không còn tồn tại, kèm Negative Probe); bỏ số cứng `valueEdges === 32` / `typeOnlyEdges === 6` khỏi `TC-AF-06` live assertion (chỉ giữ bất biến tổng + test số liệu chi tiết trên fixture trong `TC-AF-06-NP`).
3. Hoàn thiện phân giải đường dẫn `AF-05`/`AF-06`: `extractFeatureName` khớp cả barrel không dấu `/` cuối (`/^src\/lib\/features\/([^/]+)(?:\/|$)/`), `resolveModuleFilePath` hỗ trợ `"."` / `".."`, live `AF-06` fallback `resolveImportToSrcPath` khi `resolveModuleFilePath` trả `null`, và `checkCrossFeatureTangleViolations` không có `knownFiles` khớp nhất quán với các khóa `.ts` trong `ALLOWED_CROSS_FEATURE_EDGES` (kèm probe trong `TC-AF-06-NP`).

[CHANGES_REQUESTED]

---

### Audit Run 2

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]` (Primary Architecture Review — Revision 2 Verification)
- **Date**: 2026-12-21
- **Verification Gate**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-architecture-fitness-and-audit.md` → `PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (.agents/skills/vikini-audit/SKILL.md, src/lib/AGENTS.md)`.
- **Prior Findings Check (Audit Run 1 → Revision 2)**:
  - **Finding #1 (`[MAJOR]` — `tests/e2e/smoke.test.ts` leak into `AF-07`)**: `ĐÃ SỬA` — Đã loại trừ rõ `tests/e2e/` trong `checkTimeInTestViolations`, `checkTimeInTestRatchetFromMap`, `auditTimeInTestRatchet`, và `scanTimeInTestViolations` (khớp `vitest.config.ts:11`); cập nhật số tệp Vitest mục 3 (`492` trong `src/` + `1` trong `tests/` = `493`); bổ sung Precision Probe `(n) tests/e2e/smoke.test.ts` trong `TC-AF-07-NP` & `NP-03`.
  - **Finding #2 (`[MAJOR]` — Stale-baseline ratchet inconsistency & hardcoded `32`/`6` in `TC-AF-06`)**: `ĐÃ SỬA` — Đã chuẩn hóa `BaselineRatchetResult` và `findStaleBaselineEntries` cho cả 3 quy tắc (`auditLibCycleRatchet`, `auditCrossFeatureTangleRatchet`, `auditTimeInTestRatchet` + 3 biến thể `FromMap`), kiểm tra `staleEntries === []` kèm Negative Probe trên cả `TC-AF-05..07`, và loại bỏ số cứng `32`/`6` khỏi live `TC-AF-06` (giữ bất biến `valueEdges + typeOnlyEdges === totalEdges` và test chi tiết trên fixture trong `TC-AF-06-NP`).
  - **Finding #3 (`[MAJOR]` — `AF-05`/`AF-06` path resolution, bare barrel, bare `.`/`..`, and no-`knownFiles` allow-list matching)**: `ĐÃ SỬA` — Đã mở rộng `resolveImportToSrcPath` tại `tests/architecture/architectureRules.ts:118` hỗ trợ bare `"."`/`".."`, chuẩn hóa `extractFeatureName` khớp `/^src\/lib\/features\/([^/]+)(?:\/|$)/` (loại file nguồn ở gốc), thêm fallback `resolveImportToSrcPath` khi `resolveModuleFilePath` trả `null` trong live `AF-06`, chuẩn hóa ứng viên `.ts`/`.tsx`/`.mts`/`.cts`/`/index.ts`/`/index.tsx` khi gọi `checkCrossFeatureTangleViolations` không truyền `knownFiles`, và bổ sung đầy đủ probe trong `TC-AF-05-NP` & `TC-AF-06-NP`.
  - **Finding #4 (`[MINOR]` — Unwrapping TS type assertions in `extractRealTimerCalls`)**: `ĐÃ SỬA` — Đã bổ sung bóc `ts.isAsExpression`, `ts.isTypeAssertionExpression`, `ts.isSatisfiesExpression`, `ts.isNonNullExpression` cùng `ts.isParenthesizedExpression` và probe `(globalThis.setTimeout as typeof setTimeout)(cb, 10)` trong `TC-AF-07-NP`.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                             | Bằng chứng                                                                                                                                                                                                                                                                                           | Lý do                                                                                                                                                                                                                                                                    |
| :-- | :--------------- | :-------- | :---------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `tests/e2e/smoke.test.ts:1-13`                        | `[SRC]` `vitest.config.ts:11` (`exclude: ["tests/e2e/**", ...]`) & `tests/e2e/smoke.test.ts:1` (`@playwright/test`); `[ADV]` Kiểm tra `AF-07` sau chỉnh sửa không còn quét `tests/e2e/`                                                                                                              | Phạm vi `AF-07` nay khớp 100% cấu hình Vitest thực tế (`492` ở `src/` + `1` ở `tests/` = `493` tệp) và có Precision Probe chống hồi quy trên `tests/e2e/smoke.test.ts`.                                                                                                  |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `tests/architecture/architectureRules.ts:114-123`     | `[SRC]` `tests/architecture/architectureRules.ts:114-123` (`resolveImportToSrcPath`), `src/lib/features/voice/index.ts:1-34`, `src/lib/features/chat/conversations.ts:3`; `[ADV]` Truy vết `path.posix.join(dir, ".")` và `path.posix.join(dir, "..")` không làm thay đổi hành vi `AF-01` và `AF-03` | Mở rộng `"."`/`".."` và `extractFeatureName` xử lý trọn vẹn barrel tính năng và đường dẫn tương đối; khớp ứng viên đuôi `.ts` khi gọi không có `knownFiles` loại bỏ hoàn toàn sai lệch giữa unit call và live scan mà không làm ảnh hưởng `AF-01..AF-04`.                |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `tests/architecture/fitness.test.ts:17-20`            | `[SRC]` `tests/architecture/fitness.test.ts:17-20`; `[ADV]` Mô phỏng thu hẹp baseline khi gỡ 1 chu trình, 1 cạnh cross-feature, hoặc 1 tệp `setTimeout` trên cả 3 ratchet `AF-05..AF-07`                                                                                                             | Hợp đồng `BaselineRatchetResult { violations, staleEntries }` đồng nhất trên cả 3 quy tắc giúp báo đích danh entry thừa cần xóa và ngăn lỗ hổng allow-list vĩnh viễn; bỏ số cứng `32`/`6` trên live `TC-AF-06` tránh fail giả khi chuyển đổi `value` sang `import type`. |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `.agents/scripts/code-freeze-guard.test.ts:3068-3089` | `[SRC]` `src/lib/AGENTS.md:1-18`, `.agents/skills/vikini-audit/SKILL.md:1-56`, `scripts/verify-docs.mjs:558-563`; `[CMD]` `verify-plan.mjs` (`PASS`, `CRITIC_REQUIRED yes`)                                                                                                                          | Toàn bộ yêu cầu quản trị (`TC-GOV-02`, M5 #5, shorthand check, trần byte `AGENTS.md <= 24,000 B` & `CHANGELOG.md < 35,000 B`) được bảo toàn; kế hoạch đủ điều kiện chuyển sang **Independent Critic Pass** (fresh zero-history).                                         |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / TypeScript / ESLint)**: **PASS** — Thuần `node:fs`/`node:path`/`typescript` AST, không thêm dependency ngoài, không dùng `any`, tổng độ dài dự kiến `tests/architecture/architectureRules.ts` dưới trần khuyến nghị `<= 800` dòng.
- **S2 (Lifecycle / Runtime / Resolution)**: **PASS** — Đã xác minh đường dẫn POSIX/Windows, bare `"."`/`".."`, barrel `@/lib/features/voice`, fallback `resolveImportToSrcPath`, loại trừ `tests/e2e/`, và bóc biểu thức bọc AST cho timer calls.
- **S3 (Database / Migrations)**: **N/A** — Không chạm `supabase/**` hay truy vấn DB.
- **S4 (State / Ratchet Contract)**: **PASS** — `BaselineRatchetResult` đồng nhất trên `AF-05`, `AF-06`, `AF-07` với đầy đủ Negative Probes cho cả vi phạm mới lẫn entry stale.
- **S5 (Security / Boundaries)**: **PASS** — Không gọi shell, không đọc `.env*`, giữ nguyên 100% hành vi và assertion của `AF-01..AF-04`.
- **S6 (Governance Caps & Verification)**: **PASS** — Đạt mọi giới hạn byte/ký tự quản trị; `CRITIC_REQUIRED yes` → chuyển trạng thái `Awaiting Critic` để chạy fresh Independent Critic Pass.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon (critic)]` (Fresh Zero-History Independent Critic Pass)
- **Date**: 2026-12-21

CRITIC_VERDICT: AGREE

- **Verification Gate**:
  - `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-21-deslop-architecture-fitness-and-audit.md` → `PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (.agents/skills/vikini-audit/SKILL.md, src/lib/AGENTS.md)`.
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` → `PASS` (`CHANGELOG.md` = `30,859` bytes `< 35,000`; `18 + 200 = 218` headings; all governance caps & shorthand checks pass).
  - `[CMD]` `npx vitest run tests/architecture/fitness.test.ts .agents/scripts/code-freeze-guard.test.ts --reporter=dot` → `2/2` files, `151/151 PASS`.
  - `[CMD]` Độc lập đối chiếu bằng `git grep` / `git ls-files`: xác nhận đúng **38** cạnh cross-feature trên `src/lib/features/**`, **4** tệp `.test.ts` gọi `setTimeout` thật không có `useFakeTimers()` trên `493` tệp Vitest (`494` tổng trừ `tests/e2e/smoke.test.ts`), và **0** kế hoạch đang mở xung đột trong `docs/plans/active/`.
- **Prior Findings Check (Audit Run 1 & 2 → Independent Verification)**:
  - **Finding #1 (`[MAJOR]` — `tests/e2e/` exclusion)**: `ĐÃ SỬA` — Đã đối chiếu `vitest.config.ts:11` và `tests/e2e/smoke.test.ts:1-13`; loại trừ `tests/e2e/` cùng probe `(n)` trong `TC-AF-07-NP` xử lý triệt để.
  - **Finding #2 (`[MAJOR]` — Uniform stale-baseline ratchet & removing `32`/`6` hardcode)**: `ĐÃ SỬA` — `BaselineRatchetResult { violations, staleEntries }` nhất quán trên `AF-05..AF-07`; `TC-AF-06` giữ bất biến tổng và kiểm tra chi tiết trên fixture.
  - **Finding #3 (`[MAJOR]` — Path resolution, bare barrel, bare `.`/`..`, no-`knownFiles` matching)**: `ĐÃ SỬA` — Mở rộng `resolveImportToSrcPath`, `extractFeatureName`, fallback `resolveImportToSrcPath`, và ứng viên đuôi mở rộng khi thiếu `knownFiles` đều nhất quán và không ảnh hưởng `AF-01..AF-04`.
  - **Finding #4 (`[MINOR]` — Type assertion unwrapping in `extractRealTimerCalls`)**: `ĐÃ SỬA` — Đã bổ sung `as`, `<T>`, `satisfies`, `!` cùng `(...)`.

#### Critic Findings

| #   | Loại             | Mức       | file:line                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                               | Lý do                                                                                                                                                                                                                                                                                                     |
| :-- | :--------------- | :-------- | :-------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `[MINOR]` | `tests/architecture/architectureRules.ts:114-123`         | `[SRC]` `tests/architecture/architectureRules.ts:114-123` (`resolveImportToSrcPath`); `[ADV]` Kiểm tra `path.posix.normalize(path.posix.join("src/lib/a", "./"))` trả `"src/lib/a/"` (giữ `/` cuối) nên ghép `${resolved}/index.ts` có thể thành `//index.ts` nếu không cắt `/` cuối                                                     | Không phải lỗi chặn kế hoạch vì hợp đồng thiết kế đúng hướng; khuyến nghị nhỏ khi cài đặt: cắt `/` cuối (`base.replace(/\/+$/, "")`) trong `resolveModuleFilePath` trước khi kiểm tra ứng viên `/index.ts` để xử lý cả specifier kết thúc bằng `/` như `"./"` hoặc `"../voice/"`.                         |
| 2   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/image-gen/modelCapabilities.ts:264-270` | `[SRC]` `modelCapabilities.ts:264-270` ↔ `studioAccessPolicy.ts:1-26`, `novelcrafterStrataProvider.server.ts:19-22` ↔ `novelcrafterStreamRunner.server.ts:9`, `streamActivity.ts:11`, `promptStudioPresets.ts:11`; `[CMD]` `git grep` trên `src/lib/features/**` xác nhận chính xác **38** cạnh cross-feature khớp 1:1 danh sách Mục 6.2 | Độc lập xác minh toàn bộ baseline `AF-05` (`2` value SCC, `2` type-only SCC bị xóa khi biên dịch) và `AF-06` (`38` cạnh, `19` cặp, `2` cặp 2 chiều `chat <-> files` và `live <-> voice`) khớp 100% mã nguồn live; quy tắc phân loại `elements.length > 0` bảo vệ đúng side-effect `import {} from "./b"`. |
| 3   | `RISK_DISMISSED` | `[MINOR]` | `src/lib/core/decisionsClient.test.ts:168-194`            | `[CMD]` `git grep` `(setTimeout                                                                                                                                                                                                                                                                                                          | setInterval)`&`useFakeTimers`trên toàn bộ`494`tệp`\*.test.{ts,tsx}`thuộc`src/`và`tests/`; `[SRC]` `decisionsClient.test.ts:168,194`&`useImageStudioActions.test.ts:116`dùng`vi.spyOn(globalThis, "setTimeout"/"setInterval")`; `vitest.config.ts:11`loại trừ`tests/e2e/\*\*`                              | Độc lập xác minh đúng **4** tệp Vitest gọi `setTimeout` thật không có `useFakeTimers()` (`useChatStreamController.test.ts:506`, `strataQueue.test.ts:24`, `draftConversation.test.ts:31`, `storySyncCoordinator.test.ts:61`); kiểm tra bằng AST `ts.isCallExpression` loại trừ hoàn toàn false positive trên spy string, `tests/e2e/smoke.test.ts`, và chuỗi fixture trong chính `tests/architecture/fitness.test.ts`. |
| 4   | `RISK_DISMISSED` | `[MINOR]` | `.agents/scripts/code-freeze-guard.test.ts:1630-1637`     | `[SRC]` `.agents/scripts/code-freeze-guard.test.ts:1630-1637,2080-2101,2342-2360,3068-3089`, `src/lib/AGENTS.md:1-18` (`2,171 B`), `.agents/skills/vikini-audit/SKILL.md:1-56` (`3,285 B`); `[CMD]` `verify-docs.mjs --strict-shorthand` (`CHANGELOG.md` = `30,859 B < 35,000 B`) & `code-freeze-guard.test.ts` (`149/149 PASS`)         | Mọi tệp `[MODIFY]` đều tồn tại và còn biên an toàn lớn so với trần byte/ký tự quản trị; kế hoạch bảo toàn nguyên vẹn toàn bộ token M5 #5, tránh regex `TC-GOV-02`, tránh shorthand path và không làm yếu bất kỳ assertion hiện có nào trong `tests/architecture/fitness.test.ts`.                         |
| 5   | `RISK_DISMISSED` | `[MINOR]` | `.agents/scripts/plan-scope.js:467-489`                   | `[SRC]` `.agents/scripts/plan-scope.js:467-489` (`evaluateActiveDirPlans`), `docs/plans/active/2026-12-19-admin-dashboard-overhaul.md:3` (`Status: Completed`), `docs/plans/active/2026-12-19-features-overhaul-and-admin-limits-sync.md:3` (`Status: Completed`)                                                                        | Hai kế hoạch cũ trong `docs/plans/active/` đều ở trạng thái `Completed`, được `evaluateActiveDirPlans` bỏ qua an toàn; không tồn tại xung đột fail-closed với `code-freeze-guard.js` khi kế hoạch này chuyển sang `Approved`.                                                                             |

#### Mental Simulation & Adversarial Summary

- **S1 (Build / TypeScript / ESLint)**: **PASS** — Zero external packages; thuần `node:fs`/`node:path`/`typescript` tương thích TS `5.9.3`, Vitest `4.1.12`, ESLint flat config (`curly`, strict no-`any`).
- **S2 (Lifecycle / Runtime / Resolution)**: **PASS** — Đã xác minh chuẩn hóa Windows/POSIX, bare `"."`/`".."`, bare barrel `@/lib/features/voice`, fallback `resolveImportToSrcPath`, loại trừ `tests/e2e/`, và bóc biểu thức bọc AST cho timer calls (kèm lưu ý `[MINOR]` cắt `/` cuối trong `resolveModuleFilePath`).
- **S3 (Database / Migrations)**: **N/A** — Không chạm `supabase/**` hay truy vấn DB.
- **S4 (State / Ratchet Contract)**: **PASS** — `BaselineRatchetResult { violations, staleEntries }` đồng nhất trên cả 3 quy tắc `AF-05..AF-07`, chống hồi quy lẫn allow-list lỗi thời; không hardcode `32`/`6` trên live `TC-AF-06`.
- **S5 (Security / Boundaries)**: **PASS** — Không thực thi shell, không đọc `.env*`, không phá vỡ hay làm yếu `AF-01..AF-04` và `TC-AF-01..04`.
- **S6 (Governance Caps & Verification)**: **PASS** — Toàn bộ 6 tệp `[MODIFY]` tồn tại, đạt chuẩn ngân sách byte/ký tự (`src/lib/AGENTS.md <= 24,000 B`, `docs/CHANGELOG.md < 35,000 B`), không xung đột `code-freeze-guard.js` trên `docs/plans/active/`.

[PLAN_APPROVED]
