# Implementation Plan: Relax Advisory File Line Limits, Hard-Coded Line Tests & Fast-Track Mode (`<= 60` Lines)

- **Status**: Completed
- **Revision**: 2
- **Risk Tier**: Tier 2 — High-Risk (`.agents/**`, `**/AGENTS.md`, `.agents/scripts/code-freeze-guard.js`, Loại C Test Contract updates)
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon])
- **Date**: 2026-12-19

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục Tiêu (Goal)

1. **Nới lỏng giới hạn số dòng tệp & hàm theo chế độ Khuyến nghị (Advisory Only)**:
   - **UI Components (`.tsx`)**: `<= 800` dòng (soft target `400–600`).
   - **Custom Hooks (`use*.ts`, `use*.tsx`)**: `<= 800` dòng (soft target `300–500`).
   - **Business Logic / Core (`src/lib/`)**: `<= 800` dòng (soft target `300–600`).
   - **API Routes (`src/app/api/**/route.ts`)**: `<= 500`dòng (giữ mô hình điều phối mỏng`Validate → Execute → Respond`).
   - **Functions**: Khuyến nghị mềm `<= 100` dòng (không chặn cứng; chỉ tách khi phân nhánh hoặc lồng khối trở nên sâu).
   - **Exemptions (Miễn trừ hoàn toàn)**: Tệp dịch (`vi.ts`, `en.ts`), tệp định nghĩa kiểu (`*.d.ts`, `src/types/**`), hằng số (`constants.ts`), dữ liệu registry/help tĩnh (`modelRegistry.ts`, `helpTopics.ts`), và tệp kiểm thử (`*.test.ts(x)`, `*.spec.ts(x)`).
   - **Agent Warning Posture (Advisory Only)**: Mọi giới hạn dòng tệp và hàm đều là tín hiệu khuyến nghị, KHÔNG phải hard blocker. Agent không được chặn công việc hay ép tách tệp nhân tạo khi tệp có một trách nhiệm nhất quán (single responsibility); chỉ đề xuất tách tệp khi tệp vượt ngưỡng VÀ trộn nhiều trách nhiệm tách biệt.
2. **Cập nhật các kiểm thử chốt cứng giới hạn dòng theo hợp đồng mới (Loại C — Approved User Contract Change)**:
   - Cập nhật `src/lib/config/theme-config.test.ts` (`TC-13`): nâng `MAX_HOOK_LINES` từ `350` lên `800`, nâng `MAX_USER_MANAGER_LINES` từ `500` lên `800`, và cập nhật tiêu đề test case.
   - Cập nhật `.agents/scripts/code-freeze-guard.test.ts`: đồng bộ kiểm tra ngưỡng trong `src/lib/AGENTS.md` (`400`/`350` → `800` + `Advisory Only`) và cập nhật toàn bộ biên kiểm thử Fast-Track (`40` → `60`, multi-chunk `60` vs `61`/`62`).
3. **Nâng giới hạn Tier 0 Fast-Track Mode từ `<= 40` lên `<= 60` dòng**:
   - Cập nhật `FAST_TRACK_MAX_LINES = 60`, chuỗi lý do `FAST_TRACK_REASON`, và chú thích đầu tệp trong `.agents/scripts/code-freeze-guard.js` (giữ nguyên toàn bộ lớp bảo mật: `FAST_TRACK_EXCLUDED_PATHS`, `FAST_TRACK_FORBIDDEN_CONTENT`, `FAST_TRACK_FORBIDDEN_CONTENT_TSX`, `FAST_TRACK_FORBIDDEN_CONTENT_CSS`, `hasEmptyEdit`, và thứ tự Scoped Protection).
   - Đồng bộ toàn bộ tài liệu quản trị, kỹ năng, subagent, ADR, và kiến trúc đang hoạt động: `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `.agents/README.md`, `src/lib/AGENTS.md`, `src/app/api/AGENTS.md`, `src/components/AGENTS.md`, `.agents/agents/qa/agent.md`, `.agents/skills/add-feature/SKILL.md`, `.agents/skills/vikini-audit/SKILL.md`, `.agents/skills/vikini-simplify/SKILL.md`, `docs/architecture.md`, `docs/memory/adr/0001-governance-v3-architecture.md`.
4. **Duy trì nghiêm ngặt ngân sách ký tự/byte quản trị & xoay vòng `CHANGELOG.md`**:
   - Giữ `.agents/rules/00-core.md <= 2,500` ký tự (LF và CRLF), `.agents/rules/01-workflow.md <= 3,500` ký tự (LF và CRLF), tổng `always_on <= 6,000` ký tự với `0` bảng GFM, mọi `AGENTS.md <= 24,000` UTF-8 bytes, mọi `agent.md <= 10,000` ký tự (`@reviewer <= 3,800`), và xoay vòng 4 mục `2026-12-17` cuối của `docs/CHANGELOG.md` sang `docs/archive/CHANGELOG-legacy.md` để duy trì `docs/CHANGELOG.md < 35,000` bytes.

#### Out of Scope (What We're NOT Doing)

- KHÔNG sửa đổi mã nguồn ứng dụng runtime (`src/app/**/*.tsx`, `src/app/api/**/route.ts`, `src/lib/core/**`, `src/lib/features/**`) hay tách/gộp bất kỳ tệp tính năng nào.
- KHÔNG nới lỏng hay thay đổi các lớp bảo mật của Fast-Track Mode (`FAST_TRACK_PATHS`, `FAST_TRACK_EXCLUDED_PATHS`, `FAST_TRACK_FORBIDDEN_CONTENT*`, chặn `write_to_file`/`multi_replace_file_content`, chặn `hasEmptyEdit`, và Scoped Protection gates chạy trước Gate 10).
- KHÔNG thay đổi các giới hạn ngân sách quản trị (`16,000` chars / `24,000` UTF-8 bytes/rule, `always_on <= 6,000` chars, `@reviewer <= 3,800` chars, `CHANGELOG < 35,000` bytes) hoặc ranh giới kiến trúc `AF-01..AF-04` (`tests/architecture/fitness.test.ts`).
- KHÔNG thay đổi kiểm thử `countFileLines(chatRedirectSource) <= 30` ở `src/lib/config/theme-config.test.ts:492` (đây là kiểm tra chức năng thin-redirect cho `src/app/features/chat/page.tsx`, không phải giới hạn kích thước chung).
- KHÔNG sửa các bản ghi lịch sử trong `docs/plans/archive/**`, `docs/archive/**` (ngoại trừ xoay vòng mục cũ vào đầu `docs/archive/CHANGELOG-legacy.md`), `docs/specs/**`, `docs/memory/archive/**`, hay các hằng thời gian animation `< 300ms`/`< 500ms` trong `.agents/skills/add-feature/SKILL.md:63` và `.agents/skills/emil-design-eng/**`.
- KHÔNG nâng cấp phiên bản thư viện (`package.json`) hay thay đổi cấu hình ESLint (`eslint.config.mjs` vốn không bật `max-lines`).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài Liệu Đã Đọc (Pre-Work Reading)

- `.agents/rules/00-core.md:1-31` — Ngưỡng Size Caps cũ (`<= 500` UI, `<= 400` lib, `<= 350` hooks, `<= 300` API, `< 50` functions) và ngân sách `always_on`.
- `.agents/rules/01-workflow.md:1-34` — Tier 0 Fast-Track (`<= 40` lines), Risk Tiers 0/1/2, Test Failure Triage Loại A/B/C, và Governance Caps.
- `.agents/rules/02-bilingual-writing.md:1-74` — Chuẩn STE-lite cho tài liệu kỹ thuật (`docs/**`, `docs/plans/**`, `docs/CHANGELOG.md`).
- `.agents/README.md:1-79` — Sơ đồ luồng Tier 0 (`<= 40 lines`) và bản đồ quản trị `.agents/`.
- `src/lib/AGENTS.md:1-18` — Ranh giới AF-01..AF-04 và dòng 18 (`Size Limits: <= 400 / <= 350 / < 50`).
- `src/app/api/AGENTS.md:1-21` — Dòng 5 (`Thin Orchestration <= 300 Lines`) và bảng `maxDuration`.
- `src/components/AGENTS.md:1-25` — Quy tắc Vikini 3.0 tokens, primitives, a11y, Visual QA Gate (chưa ghi ngưỡng advisory cho `.tsx`).
- `.agents/agents/qa/agent.md:1-40` — Dòng 25 (`line caps <= 400 lib, <= 350 hooks, <= 300 API, <= 500 UI`).
- `.agents/agents/planner/agent.md:1-40` & `.agents/agents/reviewer/agent.md:1-45` — Hợp đồng Tier 2 Plan/Review và ngưỡng `@reviewer <= 3,800`.
- `.agents/skills/add-feature/SKILL.md:58-65` — Dòng 64 (`If component > 500 lines`).
- `.agents/skills/vikini-audit/SKILL.md:14-56` — Dòng 18 (`< 500` / `< 400`) và dòng 55 (`All components < 500 lines` trong Exit Criteria).
- `.agents/skills/vikini-simplify/SKILL.md:30-71` — Dòng 32 (`under 50 lines`) và dòng 71 (`<= 40` lines Fast-Track Mode).
- `.agents/scripts/code-freeze-guard.js:1-60,374-436` — `FAST_TRACK_MAX_LINES = 40`, `FAST_TRACK_REASON`, và hàm `isFastTrackEligible()`.
- `.agents/scripts/code-freeze-guard.test.ts:649-943,1556-1697,2135-2450` — Bộ kiểm thử biên Fast-Track, ngưỡng ký tự LF/CRLF (`2,500`/`3,500`/`6,000`), và Normative Preservation Matrix M5 #5 (`400`/`350`).
- `src/lib/config/theme-config.test.ts:450-493,611-617` — Kiểm thử `TC-13` với `MAX_HOOK_LINES = 350` và `MAX_USER_MANAGER_LINES = 500`.
- `docs/architecture.md:122-125,315-328`, `docs/memory/adr/0001-governance-v3-architecture.md:1-23`, `docs/memory/episodes/governance.md:1-36`, `docs/CHANGELOG.md:1-163`, `docs/archive/CHANGELOG-legacy.md:1-40`.
- `scripts/verify-plan.mjs:1-508`, `scripts/verify-docs.mjs:1-599`, `scripts/sync-plans-index.mjs:1-260`, `eslint.config.mjs:1-168`, `package.json:1-141`.

#### Skills Loaded & Applied

- **`.agents/skills/vikini-investigate/SKILL.md` (Blast-Radius Pattern)**: Đã chạy `git grep` toàn repo trên `.agents/`, `src/`, `docs/`, `scripts/`, `AGENTS.md`, `tests/` để bảo đảm `0` tham chiếu ngưỡng cũ (`350`/`400`/`500`/`300`/`40` dòng) bị bỏ sót trong tài liệu/test đang hoạt động.
- **`.agents/rules/02-bilingual-writing.md` (STE-Lite Technical Writing)**: Áp dụng văn phong chủ động, 1 khái niệm = 1 thuật ngữ (`Fast-Track Mode`, `Code Freeze Guard`, `Advisory Only`, `Loại C`), không từ sáo rỗng khi cập nhật tài liệu quản trị và `docs/CHANGELOG.md`.
- **`.agents/skills/vikini-audit/SKILL.md` & `.agents/skills/vikini-simplify/SKILL.md`**: Đọc trực tiếp để cập nhật đồng bộ cả hai kỹ năng sang chuẩn Advisory Only (`<= 800`/`<= 500`/`<= 100`) và Fast-Track `<= 60` dòng.

---

### 3. Assumptions & Cross-Task Dependencies

1. **Vị trí đầy đủ của tham chiếu giới hạn dòng cũ (Blast-Radius Audit)** `[CMD]` `git grep` + `[SRC]`:
   - Toàn bộ các tệp đang hoạt động chứa giới hạn cũ (`500`/`400`/`350`/`300`/`50` dòng hoặc Fast-Track `40` dòng) đã được định vị chính xác:
     - `.agents/rules/00-core.md:24` (`UI <= 500`, `src/lib/ <= 400`, `hooks <= 350`, `API routes <= 300`, `functions < 50`).
     - `.agents/rules/01-workflow.md:11` (`<= 40` lines).
     - `.agents/README.md:16` (`UI/i18n <= 40 lines`).
     - `src/lib/AGENTS.md:18` (`<= 400`, `<= 350`, `< 50`).
     - `src/app/api/AGENTS.md:5` (`<= 300 Lines`).
     - `.agents/agents/qa/agent.md:25` (`<= 400 lib, <= 350 hooks, <= 300 API, <= 500 UI`).
     - `.agents/skills/add-feature/SKILL.md:64` (`> 500 lines`).
     - `.agents/skills/vikini-audit/SKILL.md:18,55` (`< 500 lines`, `< 400 lines`).
     - `.agents/skills/vikini-simplify/SKILL.md:32,71` (`under 50 lines`, `<= 40` lines).
     - `.agents/scripts/code-freeze-guard.js:8,375,379` (`FAST_TRACK_MAX_LINES = 40`, `<= 40 lines`).
     - `.agents/scripts/code-freeze-guard.test.ts:654-656,669,685,716,730,738-741,760-769,817-846,926-929,1627-1628,2398-2433`.
     - `src/lib/config/theme-config.test.ts:450,611-612` (`MAX_HOOK_LINES = 350`, `MAX_USER_MANAGER_LINES = 500`).
     - `docs/architecture.md:124,319` (`<= 400/350/300/500`, `<= 40 lines`).
     - `docs/memory/adr/0001-governance-v3-architecture.md:13` (`<= 40 lines`).
   - Xác nhận `eslint.config.mjs:1-168` KHÔNG cấu hình rule `max-lines` hoặc `max-lines-per-function` `[SRC]`.
   - Xác nhận `scripts/code-freeze-guard.js:1-6` chỉ là proxy `import "../.agents/scripts/code-freeze-guard.js"` nên tự động kế thừa `FAST_TRACK_MAX_LINES = 60` mà không cần sửa `[SRC]`.
   - **Lỗi lệch dòng live `TC-G5` tại `src/app/api/AGENTS.md:18`** `[SRC]` `src/app/api/generate-image/route.ts:48` & `.agents/scripts/code-freeze-guard.test.ts:1968-1985`: `src/app/api/AGENTS.md:18` đang trỏ `src/app/api/generate-image/route.ts:43` (dòng 43 hiện là `} from "@/lib/utils/errors";`), trong khi `export const maxDuration = 300;` thực tế nằm ở dòng `48`. Vì `src/app/api/AGENTS.md` nằm trong phạm vi `[MODIFY]`, bắt buộc đồng bộ `:43` → `:48` ở dòng 18 để `TC-G5` và `npm run verify` PASS.
2. **Ngân sách ký tự & UTF-8 byte hiện hành (Measured via Node)** `[CMD]` + `[SRC]`:
   - `.agents/rules/00-core.md`: hiện `2,159` LF / `2,190` CRLF chars (giới hạn `<= 2,500` cả LF và CRLF tại `.agents/scripts/code-freeze-guard.test.ts:2160-2161` → dư `310` chars CRLF). Dòng 24 sau chỉnh sửa tăng tối đa `+115` chars → ~`2,274` LF / `2,305` CRLF (`<= 2,500`).
   - `.agents/rules/01-workflow.md`: hiện `3,085` LF / `3,119` CRLF chars (giới hạn `<= 3,500` tại `.agents/scripts/code-freeze-guard.test.ts:2162-2163`). Đổi `40` → `60` tăng `0` chars → tổng `always_on` đạt ~`5,359` LF / `5,424` CRLF (`<= 6,000`, `0` bảng GFM).
   - `src/lib/AGENTS.md` (`1,786` B), `src/app/api/AGENTS.md` (`1,864` B), `src/components/AGENTS.md` (`2,781` B): sau chỉnh sửa đều `< 3,300` UTF-8 bytes (giới hạn `<= 24,000` bytes tại `scripts/verify-docs.mjs:13,145`).
   - `.agents/agents/qa/agent.md`: hiện `3,408` chars → sau chỉnh sửa ~`3,650` chars (`<= 10,000` chars tại `scripts/verify-docs.mjs:15,124`).
   - `.agents/agents/reviewer/agent.md`: giữ nguyên `3,573` chars (`<= 3,800` chars tại `scripts/verify-docs.mjs:16,127`).
3. **Rủi ro tràn byte `docs/CHANGELOG.md` (CRITICAL Dependency)** `[CMD]` + `[SRC]`:
   - `docs/CHANGELOG.md` hiện có **`34,769` UTF-8 bytes** (chỉ còn `231` bytes dưới trần `35,000` bytes tại `scripts/verify-docs.mjs:558`).
   - Nếu chỉ chèn thêm mục `2026-12-19` mới (~`750` bytes), `npm run verify` sẽ FAIL ngay bước `[5/5]`.
   - **Bắt buộc xoay vòng (Archive Rotation)**: Xóa khối `docs/CHANGELOG.md:123-163` (`10,615` bytes, gồm dấu `---` mở đầu ở dòng 123 để tệp kết thúc sạch tại dòng 121), chèn nguyên văn nội dung 4 mục `docs/CHANGELOG.md:125-163` kèm một dấu `---` ngăn cách ở cuối vào ngay sau dòng `6` (và dòng trống) của `docs/archive/CHANGELOG-legacy.md` (trước `## 2026-12-16:`, không tạo cặp `---` trùng ở đầu và bảo toàn vạch ngăn cách trước `2026-12-16`), cập nhật mốc lưu trữ ở `docs/CHANGELOG.md:7` và `docs/archive/CHANGELOG-legacy.md:3` thành `2026-12-17 (App Audit Wave 3 trở về trước)`, rồi thêm mục `2026-12-19` mới ở đầu `docs/CHANGELOG.md` → kích thước còn ~`24,900` bytes (`< 35,000`, dư >`10,000` bytes) và bảo toàn 100% số lượng heading `## ` lịch sử.
4. **Hợp đồng Test Integrity (Loại C — Approved Contract Change)** `[SRC]`:
   - Theo `.agents/rules/01-workflow.md:33`, việc thay đổi hằng số và assertion trong `src/lib/config/theme-config.test.ts` (`MAX_HOOK_LINES: 350 -> 800`, `MAX_USER_MANAGER_LINES: 500 -> 800`) và `.agents/scripts/code-freeze-guard.test.ts` (`FAST_TRACK_MAX_LINES: 40 -> 60`, `400`/`350` -> `800` + `Advisory Only`) là thay đổi **Loại C** do User/PM yêu cầu trực tiếp. Không dùng `.skip`/`.only` và không giảm số lượng `expect()`.
5. **Cơ chế `npm run verify` & `docs/plans/INDEX.md`** `[SRC]`:
   - `package.json:27` định nghĩa `"verify": "npm run type-check && npm run lint && npm run test:run && node scripts/verify-docs.mjs"`.
   - Sau khi đóng plan sang `Status: Completed` và chuyển vào `docs/plans/archive/2026-12/`, chạy `node scripts/sync-plans-index.mjs` (đồng bộ `docs/plans/INDEX.md`) là bước hậu kiểm chuẩn.
6. **Ghi chú về `docs/memory/episodes/governance.md:26`** `[SRC]`:
   - Dòng 26 chỉ tường thuật `Symptom` của sự cố lịch sử ngày `2026-11-21` (`TC-13 > 350L`); `Prevention Rule` ở dòng 28 đã trung tính (`avoid manual line-packing to beat size limits`) nên giữ nguyên để không làm sai lệch lịch sử sự cố.

---

### 4. Bảng Verified Versions

| Thành Phần / Công Cụ | Phiên Bản Trong Repo (`package.json`) | Trạng Thái 2026 & Nguồn Xác Minh (`[SRC]` / `[URL]`)                                                                                                                                                   |
| :------------------- | :------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js Runtime**  | `24.x` (`package.json:119`)           | Node.js 24 Krypton ở giai đoạn Maintenance LTS (từ 10/2026 đến EOL 04/2028), tương thích đầy đủ với toàn bộ `.mjs`/`.js` scripts `[SRC]` `package.json:119` `[URL]` https://endoflife.date/nodejs      |
| **Vitest**           | `^4.1.12` (`package.json:116`)        | Dòng Vitest 4.x ổn định (Vitest 4.1 phát hành 03/2026; Vitest 5.x là major mới hơn — giữ nguyên `^4.1.12` không nâng cấp ngoài phạm vi) `[SRC]` `package.json:116` `[URL]` https://vitest.dev/releases |
| **TypeScript**       | `^5.9.3` (`package.json:115`)         | Khóa chặt theo repo, chạy `tsc --noEmit` (`npm run type-check`) `[SRC]` `package.json:17,115`                                                                                                          |
| **ESLint**           | `^9.39.2` (`package.json:103`)        | Flat config tại `eslint.config.mjs:1-168`, không bật `max-lines` `[SRC]` `package.json:103`                                                                                                            |
| **Prettier**         | `^3.7.4` (`package.json:111`)         | Bắt buộc chạy `npx prettier --check` trên các tệp sửa đổi để khớp `lint-staged` `[SRC]` `package.json:111,132-139`                                                                                     |
| **Next.js**          | `^16.5.1` (`package.json:68`)         | Không đổi; giữ nguyên khối managed rules trong `AGENTS.md` `[SRC]` `package.json:68`                                                                                                                   |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

> Không tạo tệp mới (`[NEW]`) và không xóa tệp (`[DELETE]`). Toàn bộ 18 tệp dưới đây là `[MODIFY]` có phạm vi gọn, kiểm chứng được bằng `verify-docs.mjs` và Vitest:

- `[MODIFY]` `.agents/rules/00-core.md` — Cập nhật dòng 24 (`Size Caps (Advisory)`: `<= 800` UI/hooks/`src/lib/`, `<= 500` API, `<= 100` functions, advisory-only + miễn trừ); giữ `<= 2,500` chars cả LF và CRLF, `0` bảng GFM.
- `[MODIFY]` `.agents/rules/01-workflow.md` — Cập nhật dòng 11 (`Tier 0 — Fast-Track Mode`: `<= 40` → `<= 60` lines); giữ `<= 3,500` chars cả LF và CRLF, `0` bảng GFM.
- `[MODIFY]` `.agents/README.md` — Cập nhật dòng 16 (`UI/i18n <= 60 lines`) và dòng 56 (`advisory file size caps`).
- `[MODIFY]` `src/lib/AGENTS.md` — Cập nhật dòng 18 (`Size Limits (Advisory Only)`: `<= 800` lib `300–600` soft target, `<= 800` hooks `300–500` soft target, `<= 100` functions soft guideline, nguyên tắc không hard-block/không ép tách tệp nhất quán, danh sách miễn trừ đầy đủ gồm `modelRegistry.ts`, `helpTopics.ts`, `constants.ts`, `*.test.ts(x)`, `*.spec.ts(x)`).
- `[MODIFY]` `src/app/api/AGENTS.md` — Cập nhật dòng 5 (`Thin Orchestration <= 500 Lines — Advisory`), dòng 7 (ghi rõ tư thế advisory-only cho handler nhất quán), và đồng bộ dòng 18 (`src/app/api/generate-image/route.ts:43` → `src/app/api/generate-image/route.ts:48` khớp `export const maxDuration = 300;` thực tế để `TC-G5` PASS).
- `[MODIFY]` `src/components/AGENTS.md` — Bổ sung 1 mục `Size Limits (Advisory Only)` (`<= 800` UI `.tsx` `400–600` soft target, `<= 800` hooks `300–500` soft target, advisory-only + miễn trừ) dưới phần `Component, State & Bilingual Discipline`.
- `[MODIFY]` `.agents/agents/qa/agent.md` — Cập nhật dòng 25 sang ngưỡng advisory mới (`<= 800` UI/hooks/lib, `<= 500` API, `<= 100` functions; chỉ gắn `[MINOR]`/advisory khi vượt ngưỡng VÀ trộn nhiều trách nhiệm, không bao giờ gắn `[BLOCKER]`/`[MAJOR]` hay ép tách tệp nhất quán).
- `[MODIFY]` `.agents/skills/add-feature/SKILL.md` — Cập nhật dòng 64 từ `If component > 500 lines` sang hướng dẫn advisory `400–600` soft target / `<= 800` cap, chỉ tách hook khi vượt `800` dòng VÀ trộn nhiều trách nhiệm.
- `[MODIFY]` `.agents/skills/vikini-audit/SKILL.md` — Cập nhật dòng 18 (ngưỡng advisory `<= 800`/`<= 500`/`<= 100` + miễn trừ) và dòng 55 trong Exit Criteria (bỏ điều kiện hard-fail `All components < 500 lines`, đổi sang kiểm tra advisory không chặn tệp nhất quán hoặc tệp miễn trừ).
- `[MODIFY]` `.agents/skills/vikini-simplify/SKILL.md` — Cập nhật dòng 32 (khuyến nghị mềm hàm `<= 100` dòng) và dòng 71 (Fast-Track Mode `<= 60` lines).
- `[MODIFY]` `.agents/scripts/code-freeze-guard.js` — Cập nhật `FAST_TRACK_MAX_LINES = 60` (dòng 375), `FAST_TRACK_REASON` (dòng 379), và chú thích đầu tệp (dòng 8).
- `[MODIFY]` `.agents/scripts/code-freeze-guard.test.ts` — **(Loại C)** Cập nhật toàn bộ biên kiểm thử Fast-Track `40` → `60` (`FT-C2`, `isFastTrackEligible`, `FT-H1..H7`, `FT-N4..N6`, `FT-R2`, `TC-AG2-02`), cập nhật `TC-08` M5 #5 (`libAgents` chứa `"800"` & `"Advisory Only"` thay cho `"400"` & `"350"`), và bổ sung Negative Probe chống hồi quy các chuỗi ngưỡng cũ (`<= 40`, `<= 350`, `<= 400`, `<= 300`, `< 500`) trên các tệp chính sách đang hoạt động.
- `[MODIFY]` `src/lib/config/theme-config.test.ts` — **(Loại C)** Nâng `MAX_HOOK_LINES` từ `350` → `800`, nâng `MAX_USER_MANAGER_LINES` từ `500` → `800` (dòng 611–612), và cập nhật tiêu đề test `TC-13` (dòng 450).
- `[MODIFY]` `docs/architecture.md` — Cập nhật dòng 124 (File size policy Advisory Only `<= 800`/`<= 500`/`<= 100` + miễn trừ) và dòng 319 (Tier 0 Fast-Track `<= 60` lines).
- `[MODIFY]` `docs/memory/adr/0001-governance-v3-architecture.md` — Cập nhật dòng 13 ghi chú bổ sung Tier 0 Fast-Track (`<= 60` lines UI/i18n CSS; nâng từ `40` ngày 2026-12-19) để Semantic Memory không mâu thuẫn quy tắc hiện hành.
- `[MODIFY]` `docs/CHANGELOG.md` — Xóa khối `docs/CHANGELOG.md:123-163` (gồm dấu `---` dòng 123 để không thừa vạch cuối), cập nhật `> [!NOTE]` ở dòng 7, và thêm mục `## 2026-12-19` mới ở đầu tệp (`< 35,000` bytes).
- `[MODIFY]` `docs/archive/CHANGELOG-legacy.md` — Chèn nguyên văn nội dung 4 mục `2026-12-17` (`docs/CHANGELOG.md:125-163`) kèm đúng một vạch `---` ngăn cách ở cuối vào ngay sau dòng `6` (trước `## 2026-12-16:`, không trùng `---` ở đầu) và cập nhật ghi chú mốc ở dòng 3.
- `[MODIFY]` `docs/plans/INDEX.md` — Tự động đồng bộ khi đóng plan sang `Status: Completed` qua `node scripts/sync-plans-index.mjs` (không sửa tay).

---

### 6. Caller-First Design Sketch

#### A. Exported Contract của `.agents/scripts/code-freeze-guard.js`

```js
/** Maximum lines on either side of a Fast-Track edit. */
export const FAST_TRACK_MAX_LINES = 60;

/** Reason returned when a Fast-Track micro-edit is allowed without an approved plan. */
const FAST_TRACK_REASON =
  "Fast-Track Mode: micro-edit (<= 60 lines) on UI/translation/styling surface.";
```

- **Callers & Invariants**:
  - `isFastTrackEligible(relative, input)` tại `.agents/scripts/code-freeze-guard.js:417-436` so sánh `countLines(oldContent) > FAST_TRACK_MAX_LINES` và `countLines(newContent) > FAST_TRACK_MAX_LINES`. Khi `FAST_TRACK_MAX_LINES = 60`:
    - `1..60` dòng trên cả `oldContent` và `newContent` (kể cả multi-chunk `ReplacementChunks` hoặc `args.Edits` đã nối bằng `"\n"`) → `true` (nếu thỏa mọi điều kiện đường dẫn và nội dung an toàn).
    - `>= 61` dòng ở `oldContent`, `newContent`, hoặc tổng multi-chunk → `false` (rơi xuống `ask` vì target là frozen path khi chưa có approved plan).
  - **Security Invariants KHÔNG ĐỔI**:
    - Scoped Protection (Gates 1–9: symlink escape, secret files, `TEST_INFRA_FILES`, `PROTECTED_INFRA_FILES` gồm mọi `**/AGENTS.md`, `.agents/**`, `*.server.*`, migrations, Test Integrity Guard) vẫn chạy **trước** Gate 10 (`isFastTrackEligible`).
    - `FAST_TRACK_PATHS` chỉ cho phép `translations/{vi,en}.ts`, `src/app/styles/**/*.css`, `src/{app/(?!api/),components}/**/*.tsx`.
    - `FAST_TRACK_EXCLUDED_PATHS` chặn `*.test.tsx`, `*.spec.tsx`, `*.server.tsx`.
    - `FAST_TRACK_FORBIDDEN_CONTENT`, `FAST_TRACK_FORBIDDEN_CONTENT_TSX` (chặn `fetch`, `WebSocket`, `localStorage`, `dangerouslySetInnerHTML`, `eval`, ...), `FAST_TRACK_FORBIDDEN_CONTENT_CSS` (chặn `@import`, remote `url()`), và `hasEmptyEdit` giữ nguyên 100%.

#### B. Ma Trận Chính Sách Giới Hạn Dòng (Advisory Only — Single Source of Truth)

| Nhóm Tệp / Hàm                         |  Ngưỡng Advisory   |    Soft Target     | Tư Thế Thực Thi & Miễn Trừ                                                                                                               |
| :------------------------------------- | :----------------: | :----------------: | :--------------------------------------------------------------------------------------------------------------------------------------- |
| UI Components (`.tsx`)                 |   `<= 800` dòng    |   `400–600` dòng   | Advisory only; không chặn hay ép tách tệp nhất quán                                                                                      |
| Custom Hooks (`use*.ts(x)`)            |   `<= 800` dòng    |   `300–500` dòng   | Advisory only; khớp `MAX_HOOK_LINES = 800` trong `TC-13`                                                                                 |
| Logic (`src/lib/`)                     |   `<= 800` dòng    |   `300–600` dòng   | Advisory only; chỉ đề xuất tách khi vượt trần VÀ trộn nhiều trách nhiệm                                                                  |
| API Routes (`src/app/api/**/route.ts`) |   `<= 500` dòng    | Thin orchestration | Giữ mẫu `Validate → Execute → Respond`; advisory only                                                                                    |
| Functions                              |   `<= 100` dòng    |   Soft guideline   | Không chặn cứng; tách khi nhánh/lồng sâu                                                                                                 |
| Exemptions                             | Miễn trừ hoàn toàn |        N/A         | `translations/{vi,en}.ts`, `*.d.ts`, `src/types/**`, `constants.ts`, `modelRegistry.ts`, `helpTopics.ts`, `*.test.ts(x)`, `*.spec.ts(x)` |

#### C. Exact Character Budget Plan Cho `always_on` Rules

1. `.agents/rules/00-core.md` dòng 24 (đề xuất chính xác, `220` chars — thay cho dòng cũ `112` chars, chênh `+108` chars):
   ```markdown
   - **Size Caps (Advisory)**: UI/hooks/`src/lib/` `<= 800`, API routes `<= 500`, functions `<= 100` lines (advisory only — never block cohesive files; exempt: translations/types/constants/registries/tests).
   ```

   - Tổng ước tính: `2,159 + 108 = 2,267` LF chars / `2,190 + 108 = 2,298` CRLF chars (`<= 2,500`, dư `202` chars).
2. `.agents/rules/01-workflow.md` dòng 11 (đề xuất chính xác, chênh `0` chars):
   ```markdown
   - **Tier 0 — Fast-Track Mode**: Direct `edit_file` (`<= 60` lines, non-empty, no side-effects) on `translations/{vi,en}.ts`, CSS, or client `.tsx`; run `npm run type-check`.
   ```

   - Tổng ước tính: `3,085` LF / `3,119` CRLF chars (`<= 3,500`, dư `381` chars).
3. Tổng `always_on`: `5,352` LF / `5,417` CRLF chars (`<= 6,000`, `0` bảng GFM).

---

### 7. Các Bước Thực Hiện Tuần Tự

- [x] **Bước 1 — Cập nhật Code Freeze Guard (`.agents/scripts/code-freeze-guard.js`)**:
  - Đổi `FAST_TRACK_MAX_LINES` từ `40` sang `60` tại dòng 375.
  - Đổi chuỗi `FAST_TRACK_REASON` (`<= 40 lines` → `<= 60 lines`) tại dòng 379 và chú thích đầu tệp tại dòng 8.
- [x] **Bước 2 — Cập nhật `always_on` Rules & `.agents/README.md`**:
  - Sửa `.agents/rules/00-core.md:24` sang `Size Caps (Advisory)` (`<= 800` UI/hooks/`src/lib/`, `<= 500` API, `<= 100` functions, advisory only + miễn trừ), bảo đảm không thêm bảng GFM và giữ `<= 2,500` chars (LF & CRLF).
  - Sửa `.agents/rules/01-workflow.md:11` (`<= 40` → `<= 60` lines), giữ `<= 3,500` chars (LF & CRLF).
  - Sửa `.agents/README.md:16` (`<= 40 lines` → `<= 60 lines`) và `.agents/README.md:56` (`advisory file size caps`).
- [x] **Bước 3 — Cập nhật Hierarchical `AGENTS.md` (`src/lib/`, `src/app/api/`, `src/components/`)**:
  - Sửa `src/lib/AGENTS.md:18` sang `Size Limits (Advisory Only)` với đủ các con số (`<= 800`, `300–600`, `300–500`, `<= 100`), nguyên tắc không hard-block tệp nhất quán, và danh sách miễn trừ (`modelRegistry.ts`, `helpTopics.ts`, `constants.ts`, `*.test.ts(x)`, `*.spec.ts(x)`).
  - Sửa `src/app/api/AGENTS.md:5,7` sang `<= 500 Lines — Advisory` kèm tư thế không chặn tệp nhất quán, và cập nhật `src/app/api/AGENTS.md:18` đổi `src/app/api/generate-image/route.ts:43` → `src/app/api/generate-image/route.ts:48` (khớp `export const maxDuration = 300;` tại dòng 48 để sửa lỗi live `TC-G5`).
  - Thêm mục `Size Limits (Advisory Only)` (`<= 800` UI/hooks, `400–600`/`300–500` soft targets, advisory only + miễn trừ) vào `src/components/AGENTS.md` dưới phần `Component, State & Bilingual Discipline`.
- [x] **Bước 4 — Cập nhật Subagent & Skills (`.agents/agents/qa/agent.md`, `add-feature`, `vikini-audit`, `vikini-simplify`)**:
  - Sửa `.agents/agents/qa/agent.md:25` sang advisory line caps (`<= 800`/`<= 500`/`<= 100`, chỉ `[MINOR]`/advisory khi vượt ngưỡng VÀ trộn nhiều trách nhiệm, không `[BLOCKER]`/`[MAJOR]`).
  - Sửa `.agents/skills/add-feature/SKILL.md:64` sang hướng dẫn advisory `400–600` / `<= 800` (giữ nguyên dòng 63 animation `< 300ms`/`< 500ms`).
  - Sửa `.agents/skills/vikini-audit/SKILL.md:18,55` sang ngưỡng advisory mới và gỡ hard-fail `< 500` khỏi Exit Criteria.
  - Sửa `.agents/skills/vikini-simplify/SKILL.md:32,71` sang soft guideline hàm `<= 100` dòng và Fast-Track Mode `<= 60` dòng.
- [x] **Bước 5 — Cập nhật Kiến trúc & ADR (`docs/architecture.md`, `docs/memory/adr/0001-governance-v3-architecture.md`)**:
  - Sửa `docs/architecture.md:124,319` đồng bộ `Advisory Only` (`<= 800`/`<= 500`/`<= 100`) và Tier 0 Fast-Track `<= 60` lines.
  - Sửa `docs/memory/adr/0001-governance-v3-architecture.md:13` thành `Keep **Tier 0 Fast-Track** (\`<= 60\` lines UI/i18n CSS; raised from \`40\` on 2026-12-19)`(tuyệt đối không viết cụm`<= 40`hay`40 lines`để không kích hoạt false positive ở`Probe NP-2`).
- [x] **Bước 6 — Cập nhật Kiểm thử Co-Located (Loại C: `theme-config.test.ts`, `code-freeze-guard.test.ts`)**:
  - Sửa `src/lib/config/theme-config.test.ts:450,611-612`: `MAX_HOOK_LINES = 800`, `MAX_USER_MANAGER_LINES = 800`, cập nhật tên test `TC-13` (giữ nguyên mọi assertion khác gồm `chatRedirectSource <= 30`).
  - Sửa `.agents/scripts/code-freeze-guard.test.ts`: cập nhật biên Fast-Track `40` → `60` tại dòng `654-656`, `669`, `685`, `716-751` (bổ sung kiểm tra `expect(...reason).toContain("<= 60 lines")` bên cạnh `"Fast-Track Mode"` và kiểm tra đúng biên trên `60` dòng khớp `TC-FT-02`), `760-770` (`30 + 30 = 60`), `817-847` (`61`/`61`/`31+31=62`), `926-929` (`61, 61`), `2398-2433` (`30 + 30 = 60` allow, `31 + 30 = 61` ask); cập nhật M5 #5 tại dòng `1627-1628` (`"800"`, `"Advisory Only"`); và thêm Negative Probe (`TC-GOV-02`) xác minh `0` chuỗi giới hạn cũ còn sót trên các tệp chính sách đang hoạt động.
- [x] **Bước 7 — Xoay vòng & Cập nhật `docs/CHANGELOG.md` + `docs/archive/CHANGELOG-legacy.md`**:
  - Xóa `docs/CHANGELOG.md:123-163` (gồm cả dấu `---` dòng 123 để không để lại vạch thừa ở cuối `docs/CHANGELOG.md`), chèn nguyên văn nội dung 4 mục `2026-12-17` (`docs/CHANGELOG.md:125-163`) kèm đúng một dấu `---` ngăn cách ở cuối vào ngay sau dòng `6` (sau vạch `---` sẵn có + 1 dòng trống, ngay trước `## 2026-12-16:`) của `docs/archive/CHANGELOG-legacy.md`, và cập nhật ghi chú mốc ở dòng 3 (`CHANGELOG-legacy.md`) & dòng 7 (`CHANGELOG.md`).
  - Thêm mục `## 2026-12-19` mới ở đầu `docs/CHANGELOG.md` mô tả đầy đủ thay đổi Advisory Line Limits, Loại C test thresholds, Fast-Track `<= 60`, và Changelog archive rotation.
- [x] **Bước 8 — Format & Chạy Toàn Bộ Cổng Kiểm Chứng**:
  - Chạy `npx prettier --check` trên mọi tệp đã sửa (chạy `--write` nếu cần để `lint-staged` là no-op).
  - Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.
  - Sau khi mọi bước PASS, đóng plan sang `- **Status**: Completed`, chuyển về `docs/plans/archive/2026-12/`, và chạy `node scripts/sync-plans-index.mjs` để đồng bộ `docs/plans/INDEX.md`.

---

### Test Contract

| Case ID       | Phân Loại                            | Input / Điều Kiện                                                                                                                                                                                                                                              | Expected Output / Assertion                                                                                                                                                                                                                                                                                                  |
| :------------ | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-FT-01**  | Boundary (`Loại C`)                  | `FAST_TRACK_MAX_LINES` và `countLines(makeLines(60))` trong `code-freeze-guard.test.ts`                                                                                                                                                                        | `FAST_TRACK_MAX_LINES === 60`; `countLines(makeLines(60)) === 60`                                                                                                                                                                                                                                                            |
| **TC-FT-02**  | Happy Path (`Loại C`)                | `decide()` với `replace_file_content` / `edit_file` đúng `60` dòng trên `vi.ts`, `en.ts`, `src/app/styles/**/*.css`, `src/app/**/*.tsx`, `src/components/**/*.tsx` (`planApproved: false`)                                                                     | `decision === "allow"`, `reason` chứa `"Fast-Track Mode"` và `"<= 60 lines"`                                                                                                                                                                                                                                                 |
| **TC-FT-03**  | Multi-Chunk Boundary (`Loại C`)      | `ReplacementChunks` `30 + 30 = 60` dòng và `edit_file` `args.Edits` `30 + 30 = 60` dòng trên `.tsx` (`planApproved: false`)                                                                                                                                    | `decision === "allow"`, `reason` chứa `"Fast-Track Mode"`                                                                                                                                                                                                                                                                    |
| **TC-FT-04**  | Negative Boundary (`Loại C`)         | `oldContent = 61` dòng, `newContent = 61` dòng, `ReplacementChunks` `31 + 31 = 62` dòng, hoặc `args.Edits` `31 + 30 = 61` dòng (`planApproved: false`)                                                                                                         | `decision === "ask"`, `reason` chứa `"write targets a frozen path"`                                                                                                                                                                                                                                                          |
| **TC-FT-05**  | Security Regression                  | Edit `<= 60` dòng chứa `fetch()`, `use server`, `process.env`, `.server`, CSS `@import`, `hasEmptyEdit: true`, hoặc nhắm vào `*.server.tsx` / `*.test.tsx` / `.agents/**`                                                                                      | Chặn tuyệt đối (`ask` hoặc `force_ask` theo đúng gate ưu tiên)                                                                                                                                                                                                                                                               |
| **TC-FT-06**  | Approved Plan Regression (`Loại C`)  | Edit `61` dòng trên `.tsx` với `planApproved: true` + nằm trong `approvedFiles`                                                                                                                                                                                | `decision === "allow"`, `reason === undefined`                                                                                                                                                                                                                                                                               |
| **TC-GOV-01** | Governance Sync (`Loại C` + `TC-G5`) | Đọc `.agents/rules/00-core.md`, `.agents/rules/01-workflow.md`, `src/lib/AGENTS.md`, `src/app/api/AGENTS.md`, `src/components/AGENTS.md`, `.agents/agents/qa/agent.md`                                                                                         | Khớp ngưỡng `800`/`500`/`100`/`60` và chữ ký `Advisory`; `00-core.md <= 2,500` (LF & CRLF), `01-workflow.md <= 3,500` (LF & CRLF), `always_on <= 6,000` (`0` GFM tables), mọi `AGENTS.md <= 24,000` B, `qa/agent.md <= 10,000` chars; `src/app/api/AGENTS.md:18` trỏ `src/app/api/generate-image/route.ts:48` (`TC-G5` PASS) |
| **TC-GOV-02** | Negative Probe (Anti-Drift)          | Quét các tệp chính sách đang hoạt động (`00-core.md`, `01-workflow.md`, `.agents/README.md`, `src/lib/AGENTS.md`, `src/app/api/AGENTS.md`, `qa/agent.md`, `add-feature/SKILL.md`, `vikini-audit/SKILL.md`, `vikini-simplify/SKILL.md`, `docs/architecture.md`) | `0` khớp với chuỗi giới hạn dòng cũ (`<= 40`, `<= 350`, `<= 400`, `<= 300`, `components < 500`, `> 500 lines`)                                                                                                                                                                                                               |
| **TC-TH-13**  | Theme/Hook Cap (`Loại C`)            | `src/lib/config/theme-config.test.ts` (`TC-13`)                                                                                                                                                                                                                | `MAX_HOOK_LINES === 800`, `MAX_USER_MANAGER_LINES === 800`; toàn bộ hook `src/app/**/use*.ts(x)` và `UserManager.tsx` đều `<= 800` dòng; mọi probe khác (`lucide`, `propDrilling`, `softDeadHover`, `chatRedirect <= 30`) giữ nguyên và PASS                                                                                 |
| **TC-DOC-01** | Docs & Changelog Gate                | `node scripts/verify-docs.mjs --strict-shorthand`                                                                                                                                                                                                              | Exit `0`; `0` broken links; `0` shorthand refs; `0` governance cap errors; `docs/CHANGELOG.md < 35,000` UTF-8 bytes                                                                                                                                                                                                          |

---

### Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Wiring Probes

1. **Probe W1 (Guard CLI & Unit Suite)**:
   - Chạy `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot` → xác nhận `FAST_TRACK_MAX_LINES === 60`, `args.Edits` biên `60`/`61`, ngân sách LF/CRLF `2,500`/`3,500`/`6,000`, M5 #5, và `TC-G5` (`src/app/api/generate-image/route.ts:48`) PASS 100%.
2. **Probe W2 (Theme & Static Scanners Suite)**:
   - Chạy `npx vitest run src/lib/config/theme-config.test.ts --reporter=dot` → xác nhận `TC-13` PASS với `MAX_HOOK_LINES = 800` và `MAX_USER_MANAGER_LINES = 800`.
3. **Probe W3 (Docs & Governance Limits Gate)**:
   - Chạy `node scripts/verify-docs.mjs --strict-shorthand` → xác nhận `[1/5]`–`[5/5]` PASS (đặc biệt `[4/5]` `always_on <= 6,000`, `0` GFM tables, `AGENTS.md <= 24,000` B và `[5/5]` `docs/CHANGELOG.md < 35,000` B).
4. **Probe W4 (Full Repo Verification Gate — PowerShell 5.1)**:
   - Chạy `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.

#### Negative Probes

1. **Probe NP-1 (Fast-Track Over-Limit Rejection)**:
   - Kiểm chứng trực tiếp trong `code-freeze-guard.test.ts`: `61` dòng ở `oldContent`, `61` dòng ở `newContent`, `31 + 31 = 62` dòng ở `ReplacementChunks`, và `31 + 30 = 61` dòng ở `args.Edits` đều trả `decision: "ask"` (không lọt Fast-Track).
2. **Probe NP-2 (Zero Stale Policy Drift — Scoped Pathspecs, Zero Self-Match)**:
   - Chạy `git grep -n -E "(<= 40|40 lines|<= 350|<= 400|<= 300|components < 500|> 500 lines|under 50 lines)" -- .agents/rules/ .agents/agents/ .agents/skills/ .agents/README.md .agents/scripts/code-freeze-guard.js src/app/api/AGENTS.md src/lib/AGENTS.md src/components/AGENTS.md docs/architecture.md docs/memory/adr/0001-governance-v3-architecture.md` → xác nhận trả về `0` dòng khớp (loại trừ `.agents/scripts/code-freeze-guard.test.ts` nơi chứa biểu thức negative probe, tương thích `command-policy.js`, và không khớp false-positive trên `docs/memory/adr/0001-governance-v3-architecture.md:13`).
3. **Probe NP-3 (Prettier & CRLF Budget Integrity)**:
   - Chạy `npx prettier --check` trên tất cả tệp Markdown/JS/TS đã sửa, sau đó đo `toLf(r00).length <= 2500`, `toCrlf(r00).length <= 2500`, `toLf(r01).length <= 3500`, `toCrlf(r01).length <= 3500` trong `TC-STE-01` để chặn hoàn toàn tình trạng `lint-staged` làm phình tệp vượt trần khi commit.

---

### Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi Ro & Kịch Bản Đối Kháng (Adversarial Timeline)                                                                                                                                                                                                                              |   Mức Độ   | Biện Pháp Kỹ Thuật Phòng Ngừa (Technical Controls)                                                                                                                                                                                        |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1. `docs/CHANGELOG.md` vượt trần `35,000` bytes làm hỏng `npm run verify`** — Hiện tại `docs/CHANGELOG.md` đã đạt `34,769` bytes (`231` bytes headroom); thêm mục mới không xoay vòng sẽ kích hoạt `FAIL` ở `scripts/verify-docs.mjs:558`.                                   |    Cao     | Xoay vòng 4 mục `2026-12-17` cuối (`10,615` bytes) sang đầu `docs/archive/CHANGELOG-legacy.md` trước khi thêm mục mới; giữ kích thước sau sửa quanh `~24,900` bytes và kiểm chứng bằng `node scripts/verify-docs.mjs --strict-shorthand`. |
| **R2. `.agents/rules/00-core.md` vượt trần `2,500` chars trên Windows CRLF sau khi Prettier format** — Diễn giải advisory quá dài hoặc chèn bảng GFM sẽ làm hỏng `TC-STE-01` (`.agents/scripts/code-freeze-guard.test.ts:2160-2165`) và `scripts/verify-docs.mjs:103-112`.      |    Cao     | Giới hạn dòng 24 của `00-core.md` đúng 1 dòng ngắn (`~220` chars, tổng CRLF `~2,298 <= 2,500`, `0` bảng GFM); đưa chi tiết soft target và miễn trừ đầy đủ xuống `src/lib/AGENTS.md` và `src/components/AGENTS.md` (trần `24,000` bytes).  |
| **R3. Sót assertion ẩn trong `code-freeze-guard.test.ts` khiến CI FAIL** — Ngoài nhóm `FT-*` (dòng `654–929`), file còn có `TC-08` M5 #5 (`1627-1628`: `400`/`350`) và `TC-AG2-02` (`2398-2433`: `20+19`/`21+20`).                                                              | Trung bình | Liệt kê chính xác từng khoảng dòng trong Step 6 và chạy full `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot`.                                                                                                   |
| **R4. Nhầm lẫn khi sửa thời gian animation (`< 300ms`/`< 500ms`) hoặc test redirect (`<= 30` dòng)** — Tìm/thay thế thô `300`/`500` sẽ phá hủy quy tắc animation ở `.agents/skills/add-feature/SKILL.md:63` hoặc kiểm thử redirect ở `src/lib/config/theme-config.test.ts:492`. | Trung bình | Chỉ sửa đúng các dòng được định vị bằng `file:line`; không dùng find-and-replace toàn cục; chạy toàn bộ `npm run test:run`.                                                                                                               |
| **R5. Lạm dụng Fast-Track `<= 60` dòng để né kế hoạch trên bề mặt nhạy cảm** — Kẻ tấn công hoặc agent chèn `fetch()`, `use server`, hoặc sửa `*.server.tsx` trong gói `<= 60` dòng.                                                                                             |    Thấp    | Giữ nguyên 100% các gate bảo mật `FAST_TRACK_EXCLUDED_PATHS`, `FAST_TRACK_FORBIDDEN_CONTENT*`, `hasEmptyEdit`, và thứ tự Scoped Protection; xác minh bằng toàn bộ nhóm test bảo mật `FT-N1..N18`, `TC-G3`, `FG-03`.                       |

---

## Audit History

### Audit Run 1

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Gate**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-relax-file-line-limits-and-fast-track.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Live Verification Probes**:
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` ➔ PASS (`34,769` bytes `docs/CHANGELOG.md`, `18` current + `196` legacy = `214` headings).
  - `[CMD]` `npx vitest run .agents/scripts/code-freeze-guard.test.ts src/lib/config/theme-config.test.ts --reporter=dot` ➔ FAIL `2/209`: (1) `TC-G5` fails live on `src/app/api/AGENTS.md:18` (`src/app/api/generate-image/route.ts:43` shifted to line `48`); (2) `TC-13` fails on `useCompareChatController.ts` (`383`L) and `useTiptapManuscriptEditor.ts` (`352`L) under old `MAX_HOOK_LINES = 350`.
  - `[CMD]` `git grep` across active `.agents/`, `**/AGENTS.md`, `docs/architecture.md`, `docs/memory/` (excluding archives & `CHANGELOG.md`) ➔ `0` missed stale `<= 40` Fast-Track or `350/400/500/300/< 50` line-cap docs.
- **Prior Findings Check**: Run 1 (lần kiểm duyệt đầu tiên — không có finding trước đó).

#### Critic Findings

| #   | Loại             | Mức       | `file:line`                                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :-- | :--------------- | :-------- | :-------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `DEFECT`         | `[MAJOR]` | `src/app/api/AGENTS.md:18`                                                  | `[CMD]` `npx vitest run .agents/scripts/code-freeze-guard.test.ts --reporter=dot` FAIL ngay tại `TC-G5` (`.agents/scripts/code-freeze-guard.test.ts:1985`): `src/app/api/generate-image/route.ts:43 line 43: expected '} from "@/lib/utils/errors";' to contain 'maxDuration'`. `[SRC]` `src/app/api/generate-image/route.ts:48` mới là dòng khai báo `export const maxDuration = 300;`.                                                                                   | Kế hoạch đã mở phạm vi `[MODIFY]` cho `src/app/api/AGENTS.md` (Section 5 dòng 136, Bước 3 dòng 214) nhưng chỉ sửa dòng 5 & 7, bỏ sót dòng 18 (`:43` → `:48`). Thực thi đúng như kế hoạch sẽ làm **Probe W1** (`code-freeze-guard.test.ts`) và **Probe W4** (`npm run verify`) FAIL chắc chắn ở `TC-G5`. Cần bổ sung cập nhật `src/app/api/AGENTS.md:18` (`:43` → `:48`) vào Section 5 & Bước 3.                                                                                                                                |
| 2   | `DEFECT`         | `[MAJOR]` | `docs/plans/active/2026-12-19-relax-file-line-limits-and-fast-track.md:272` | `[SRC]` Bước 6 (dòng 226) chèn Negative Probe (`TC-GOV-02`) chứa các chuỗi ngưỡng cũ (`<= 40`, `<= 350`, `<= 400`, `<= 300`, `< 500`, `> 500 lines`) vào `.agents/scripts/code-freeze-guard.test.ts`. `[ADV]` Probe NP-2 (dòng 272) chạy `git grep -n -E "(<= 40\|40 lines\|...)" -- .agents/ ...` và kỳ vọng `0` dòng khớp, nhưng `.agents/scripts/code-freeze-guard.test.ts` nằm ngay trong `.agents/`.                                                                  | **Tự mâu thuẫn trong Negative Probe**: Chạy đúng lệnh `Probe NP-2` sau Bước 6 sẽ tự khớp chính biểu thức kiểm thử vừa thêm vào `.agents/scripts/code-freeze-guard.test.ts`, khiến `Probe NP-2` không thể đạt `0` dòng khớp. Cần thu hẹp pathspec của `Probe NP-2` thành `.agents/rules/ .agents/agents/ .agents/skills/ .agents/README.md .agents/scripts/code-freeze-guard.js ...` (hợp lệ với `command-policy.js:260`), đồng thời bảo đảm `docs/memory/adr/0001-governance-v3-architecture.md:13` không viết cụm `40 lines`. |
| 3   | `DEFECT`         | `[MINOR]` | `docs/CHANGELOG.md:123`                                                     | `[SRC]` `docs/CHANGELOG.md:123` mở đầu bằng dấu `---`, trong khi `docs/archive/CHANGELOG-legacy.md:6` đã có sẵn `---` ngay trước dòng 8 (`## 2026-12-16:`); ngoài ra `[SRC]` `.agents/scripts/code-freeze-guard.test.ts:716-751` hiện chỉ kiểm tra `toContain("Fast-Track Mode")` (5 dòng cho `vi.ts`/`en.ts`/`.css`), chưa nêu rõ bổ sung `.toContain("<= 60 lines")` ở Bước 6 cho khớp `TC-FT-02` (dòng 242).                                                            | Di chuyển nguyên văn `docs/CHANGELOG.md:123-163` vào sau dòng 6 của `CHANGELOG-legacy.md` sẽ tạo cặp `---` trùng ở đầu và thiếu `---` ngăn cách trước mục `2026-12-16` (nên chèn dòng `125-163` + `---` cuối và xóa `123-163` ở `CHANGELOG.md`); nên nêu rõ cập nhật assertion `"<= 60 lines"` và biên 60 dòng trong Bước 6 để khớp 1:1 với `TC-FT-02`.                                                                                                                                                                        |
| 4   | `RISK_DISMISSED` | `N/A`     | `.agents/scripts/code-freeze-guard.js:375-436`                              | `[CMD]` `git grep` toàn repo xác nhận `0` tài liệu active bị bỏ sót; `[SRC]` `00-core.md:24` tăng ~`+95` chars → ~`2,254` LF / `2,285` CRLF (`<= 2,500`), `01-workflow.md:11` `+0` chars (`3,085` LF / `3,119` CRLF `<= 3,500`), tổng `always_on <= 6,000` (`0` GFM tables); `[SRC]` `code-freeze-guard.js:382-436` giữ nguyên 100% gate bảo mật Fast-Track; `[SRC]` `theme-config.test.ts:450-493,611-612` nâng `Loại C` `350/500 → 800` giữ nguyên `chatRedirect <= 30`. | Blast-radius tài liệu/kỹ năng, ngân sách ký tự/UTF-8 bytes (LF & CRLF), ranh giới bảo mật Fast-Track (Gates 1–9 trước Gate 10), xoay vòng `CHANGELOG.md` (`34,769` B → `~24,900` B < `35,000` B), và hợp đồng Test Integrity `Loại C` đều chuẩn xác.                                                                                                                                                                                                                                                                           |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Verification Suite — FAIL)**: `TC-G5` trong `.agents/scripts/code-freeze-guard.test.ts:1985` đang FAIL thực tế trên `src/app/api/AGENTS.md:18` (`generate-image/route.ts:43` → thực tế là dòng `48`) và kế hoạch chưa sửa dòng 18 này; `Probe NP-2` tự khớp với `.agents/scripts/code-freeze-guard.test.ts` sau Bước 6.
- **S2 (Lifecycle & Hooks — PASS)**: `FAST_TRACK_MAX_LINES = 60` giữ nguyên logic `isFastTrackEligible()` và `extractInput()` nối multi-chunk bằng `"\n"` (`30 + 30 = 60` allow, `31 + 30 = 61` ask); `plan-scope.js:479-485` bỏ qua an toàn plan `Completed` còn lại trong `docs/plans/active/`.
- **S3 (DB / Migrations — N/A)**: Không thay đổi schema, migration, hay RLS.
- **S4 (State & Test Integrity — PASS)**: Thay đổi `theme-config.test.ts` (`MAX_HOOK_LINES`/`MAX_USER_MANAGER_LINES: 350/500 → 800`) và `code-freeze-guard.test.ts` (`40 → 60`, `400/350 → 800/Advisory Only`) là hợp đồng `Loại C` đã được User/PM yêu cầu trực tiếp, không giảm số lượng `expect()`, giữ nguyên toàn bộ probe khác.
- **S5 (Security — PASS)**: Mọi gate bảo mật Scoped Protection (Gates 1–9), `FAST_TRACK_EXCLUDED_PATHS`, `FAST_TRACK_FORBIDDEN_CONTENT*`, `hasEmptyEdit` giữ nguyên 100% tại `.agents/scripts/code-freeze-guard.js:382-436`.
- **S6 (File & Governance Caps — PASS)**: `00-core.md <= 2,500` (LF & CRLF), `01-workflow.md <= 3,500` (LF & CRLF), `always_on <= 6,000` (`0` GFM tables), mọi `AGENTS.md <= 24,000` B, `qa/agent.md <= 10,000` chars, `@reviewer <= 3,800` chars (không sửa), `docs/CHANGELOG.md` sau xoay vòng `< 35,000` B.

[CHANGES_REQUESTED]

### Audit Run 2

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon]`
- **Pre-Flight Gate**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-relax-file-line-limits-and-fast-track.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Prior Findings Check (Audit Run 1)**:
  1. Finding #1 (`[MAJOR]` — `src/app/api/AGENTS.md:18` live `TC-G5` failure): **ĐÃ SỬA** — Section 3 (dòng 95), Section 5 (dòng 137), Bước 3 (dòng 215), `TC-GOV-01` (dòng 248) và `Probe W1` (dòng 260) đã đồng bộ chính xác `src/app/api/AGENTS.md:18` từ `src/app/api/generate-image/route.ts:43` → `:48`, khớp trực tiếp `export const maxDuration = 300;` tại `src/app/api/generate-image/route.ts:48` `[SRC]`.
  2. Finding #2 (`[MAJOR]` — Tự mâu thuẫn `Probe NP-2` tại dòng 272): **ĐÃ SỬA** — `Probe NP-2` (dòng 273) đã thu hẹp pathspec sang `.agents/rules/ .agents/agents/ .agents/skills/ .agents/README.md .agents/scripts/code-freeze-guard.js src/app/api/AGENTS.md src/lib/AGENTS.md src/components/AGENTS.md docs/architecture.md docs/memory/adr/0001-governance-v3-architecture.md` (loại trừ `.agents/scripts/code-freeze-guard.test.ts`), và Bước 5 (dòng 224) khóa chuỗi ADR không chứa `<= 40`/`40 lines`. Đã kiểm chứng `[CMD]` chạy lệnh `Probe NP-2` thực tế: hợp lệ `command-policy.js` và trả về đúng 16 dòng mục tiêu nằm trong Bước 1–5 (0 self-match, 0 false positive).
  3. Finding #3 (`[MINOR]` — Dấu `---` khi xoay vòng `CHANGELOG.md` & khớp Bước 6 với `TC-FT-02`): **ĐÃ SỬA** — Section 3 (dòng 105), Section 5 (dòng 148–149) và Bước 7 (dòng 229) đã tách rõ xóa `docs/CHANGELOG.md:123-163` và chèn `docs/CHANGELOG.md:125-163` kèm 1 vạch `---` cuối vào sau dòng 6 của `docs/archive/CHANGELOG-legacy.md`; Bước 6 (dòng 227) đã bổ sung assertion `.toContain("<= 60 lines")` và kiểm tra biên `60` dòng tại dòng `716-751` khớp 1:1 với `TC-FT-02` `[SRC]`.

#### Critic Findings

| #   | Loại             | Mức   | `file:line`                                                                 | Bằng chứng                                                                                                                                                                                                                                                                                                                               | Lý do                                                                                                                                                                                                                                     |
| :-- | :--------------- | :---- | :-------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A` | `src/app/api/AGENTS.md:18`                                                  | `[SRC]` `src/app/api/generate-image/route.ts:48` (`export const maxDuration = 300;`), `.agents/scripts/code-freeze-guard.test.ts:1968-1985` (`TC-G5`); kế hoạch dòng 95, 137, 215, 248, 260 đã chỉ định rõ cập nhật `src/app/api/AGENTS.md:18` sang `:48`.                                                                               | Đóng hoàn toàn Finding #1 (`[MAJOR]`): `TC-G5`, `Probe W1` và `npm run verify` không còn bị chặn bởi dòng `maxDuration` lệch sau đợt `/features` overhaul.                                                                                |
| 2   | `RISK_DISMISSED` | `N/A` | `docs/plans/active/2026-12-19-relax-file-line-limits-and-fast-track.md:273` | `[CMD]` Chạy trực tiếp lệnh `Probe NP-2` trên working tree hiện tại → exit `0`, tương thích `.agents/scripts/command-policy.js:260` (`SAFE_GIT_PATHSPEC`), khớp đúng `16/16` dòng nằm trong Bước 1–5 và `0` khớp ngoài phạm vi; Bước 5 (dòng 224) loại bỏ hoàn toàn cụm `<= 40`/`40 lines` khỏi `0001-governance-v3-architecture.md:13`. | Đóng hoàn toàn Finding #2 (`[MAJOR]`): `Probe NP-2` xác định (deterministic), không tự khớp `.agents/scripts/code-freeze-guard.test.ts` và không gây false positive trên ADR.                                                             |
| 3   | `RISK_DISMISSED` | `N/A` | `docs/CHANGELOG.md:123-163`                                                 | `[SRC]` `docs/CHANGELOG.md:123` (`---`), `docs/CHANGELOG.md:125-163` (4 mục `2026-12-17`), `docs/archive/CHANGELOG-legacy.md:6` (`---`); `[CMD]` `verify-docs.mjs` xác nhận `34,769` B hiện tại → còn `~24,900` B `< 35,000` B sau xoay vòng; Bước 6 (dòng 227) khớp 1:1 với `TC-FT-02` (dòng 243).                                      | Đóng hoàn toàn Finding #3 (`[MINOR]`): định dạng vạch ngăn cách `CHANGELOG` chuẩn sạch, bảo toàn 100% số lượng heading `## `, và kiểm thử `FT-H1..H5` khớp trọn vẹn `TC-FT-02`.                                                           |
| 4   | `RISK_DISMISSED` | `N/A` | `.agents/scripts/code-freeze-guard.js:375-436`                              | `[SRC]` `.agents/rules/00-core.md:24` (`~2,254` LF / `~2,285` CRLF `<= 2,500`), `.agents/rules/01-workflow.md:11` (`3,085` LF / `3,119` CRLF `<= 3,500`), tổng `always_on <= 6,000` (`0` bảng GFM); `code-freeze-guard.js:382-436` giữ nguyên 100% gate bảo mật; `theme-config.test.ts:450-493,611-612` (`Loại C`).                      | Không phát sinh hồi quy mới ở Revision 2; toàn bộ ngân sách ký tự/UTF-8 bytes, lớp bảo mật Fast-Track (Gates 1–9 trước Gate 10), và hợp đồng Test Integrity `Loại C` đều đạt chuẩn; đủ điều kiện chuyển sang **Independent Critic Pass**. |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Verification Suite — PASS)**: Cập nhật `src/app/api/AGENTS.md:18` (`:43` → `:48`) giải quyết lỗi live `TC-G5`; nâng `MAX_HOOK_LINES`/`MAX_USER_MANAGER_LINES` (`Loại C` `350/500 → 800`) giải quyết 2 hook vượt `350`L trong `TC-13`; `Probe NP-2` đã kiểm chứng `[CMD]` cho đúng 16 dòng mục tiêu và `0` self-match.
- **S2 (Lifecycle & Hooks — PASS)**: `FAST_TRACK_MAX_LINES = 60` tương thích hoàn toàn với `isFastTrackEligible()` và `extractInput()` nối multi-chunk bằng `"\n"` (`30 + 30 = 60` allow, `31 + 30 = 61` ask).
- **S3 (DB / Migrations — N/A)**: Không thay đổi schema, migration, hay RLS.
- **S4 (State & Test Integrity — PASS)**: Thay đổi `theme-config.test.ts` và `code-freeze-guard.test.ts` đều là `Loại C` (approved user contract change), giữ nguyên hoặc tăng số lượng `expect()`, không dùng `.skip`/`.only`.
- **S5 (Security — PASS)**: Giữ nguyên 100% Scoped Protection (Gates 1–9), `FAST_TRACK_EXCLUDED_PATHS`, `FAST_TRACK_FORBIDDEN_CONTENT*`, và `hasEmptyEdit`.
- **S6 (File & Governance Caps — PASS)**: `00-core.md <= 2,500` (LF & CRLF), `01-workflow.md <= 3,500` (LF & CRLF), `always_on <= 6,000` (`0` bảng GFM), mọi `AGENTS.md <= 24,000` B, `qa/agent.md <= 10,000` chars, `@reviewer <= 3,800` chars (không sửa), `docs/CHANGELOG.md < 35,000` B.

[AWAITING_CRITIC]

### Audit Run 3 (Independent Critic Pass)

- **Reviewer**: `[REVIEWER_MODEL: Gemini 4 Neon] (critic)`
- **Pre-Flight Gate**: `[CMD]` `node scripts/verify-plan.mjs docs/plans/active/2026-12-19-relax-file-line-limits-and-fast-track.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `CRITIC_REQUIRED yes`.
- **Independent Verification Probes**:
  - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` ➔ PASS (`60` files, `0` broken links, `0` legacy refs, `0` shorthand prefixes, governance caps PASS, `docs/CHANGELOG.md` `34,769` bytes, `18` current + `196` legacy = `214` headings).
  - `[CMD]` `npx vitest run .agents/scripts/code-freeze-guard.test.ts src/lib/config/theme-config.test.ts --reporter=dot` ➔ xác nhận độc lập đúng `2/209` FAIL live (`TC-G5` tại `src/app/api/AGENTS.md:18` và `TC-13` tại `src/lib/config/theme-config.test.ts:473` trên `useCompareChatController.ts` `383`L & `useTiptapManuscriptEditor.ts` `352`L) — cả hai đều nằm trong phạm vi khắc phục trực tiếp của kế hoạch.
  - `[CMD]` `git grep -n "export const maxDuration" -- src/app/api/` ➔ kiểm tra toàn bộ `14/14` tham chiếu dòng `maxDuration` tại `src/app/api/AGENTS.md:17-21`; xác nhận duy nhất `src/app/api/generate-image/route.ts:43` bị lệch sang dòng `48`, còn `13/13` tham chiếu còn lại khớp chính xác từng dòng.
  - `[CMD]` Chạy độc lập lệnh `Probe NP-2` (`git grep -n -E ...`) và quét mở rộng toàn repo (`Fast-Track`, `Size Caps`, `Size Limits`, `350L`, `500L`, `max-lines` trên `eslint.config.mjs`) ➔ khớp đúng `16/16` dòng mục tiêu trong Bước 1–5, `0` tệp active bị bỏ sót, `0` rule `max-lines` trong `eslint.config.mjs`.
- **Prior Findings Check (Audit Run 1 → Run 2)**:
  1. Run 1 Finding #1 (`[MAJOR]` — `src/app/api/AGENTS.md:18` live `TC-G5` failure): **ĐÃ SỬA** (đồng bộ `:43` → `:48` tại dòng 95, 137, 215, 248, 260; đã kiểm chứng độc lập toàn bộ `14/14` dòng `maxDuration`).
  2. Run 1 Finding #2 (`[MAJOR]` — `Probe NP-2` tự khớp `.agents/scripts/code-freeze-guard.test.ts`): **ĐÃ SỬA** (thu hẹp pathspec tại dòng 273 và khóa văn bản ADR dòng 224 không chứa `<= 40`/`40 lines`; đã chạy trực tiếp `[CMD]` khớp đúng `16/16` dòng).
  3. Run 1 Finding #3 (`[MINOR]` — vạch `---` `CHANGELOG` & đồng bộ `TC-FT-02` tại Bước 6): **ĐÃ SỬA** (tách rõ xóa `123-163` và chèn `125-163` + 1 vạch `---` cuối vào sau dòng 6 của `CHANGELOG-legacy.md`; Bước 6 dòng 227 khớp 1:1 với `TC-FT-02`).

CRITIC_VERDICT: AGREE

#### Critic Findings

| #   | Loại             | Mức   | `file:line`                                    | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Lý do                                                                                                                                                                                                                                  |
| :-- | :--------------- | :---- | :--------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `RISK_DISMISSED` | `N/A` | `.agents/scripts/code-freeze-guard.js:504-734` | `[SRC]` `code-freeze-guard.js:504-734` xác nhận Gates 0–9 (MCP, secret read, symlink escape/`.git`/`.gemini`/secret write, `TEST_INFRA_FILES`, `PROTECTED_INFRA_FILES` gồm mọi `**/AGENTS.md`, Plan Self-Forgery/Mutation, Test Integrity Guard, `*.server.*`/Auth/Proxy, migrations, `.agents/**`) đều chạy trước Gate 10 (`isFastTrackEligible` dòng `731`). `[SRC]` `code-freeze-guard.js:855-856` nối multi-chunk bằng `"\n"` nên `30 + 30 = 60` (`allow`) và `31 + 30 = 61` (`ask`) chính xác; `scripts/code-freeze-guard.js:1-6` chỉ là proxy. | Nâng `FAST_TRACK_MAX_LINES` từ `40` → `60` bảo toàn nguyên vẹn thứ tự Scoped Protection và toàn bộ bộ lọc nội dung (`FAST_TRACK_EXCLUDED_PATHS`, `FAST_TRACK_FORBIDDEN_CONTENT*`, `hasEmptyEdit`), không tạo lỗ hổng vượt rào bảo mật. |
| 2   | `RISK_DISMISSED` | `N/A` | `src/app/api/AGENTS.md:17-21`                  | `[CMD]` `git grep -n "export const maxDuration" -- src/app/api/` đối chiếu từng dòng với `src/app/api/AGENTS.md:17-21`: `13/14` tham chiếu khớp chính xác, duy nhất `generate-image/route.ts` lệch `43` → `48` (`[SRC]` `src/app/api/generate-image/route.ts:48`).                                                                                                                                                                                                                                                                                   | Không còn rủi ro `TC-G5` fail dây chuyền ở các tham chiếu `maxDuration` đứng sau `generate-image/route.ts` trong `src/app/api/AGENTS.md:18-21`.                                                                                        |
| 3   | `RISK_DISMISSED` | `N/A` | `.agents/rules/00-core.md:24`                  | `[SRC]` `.agents/rules/00-core.md:24` hiện `112` chars → dòng đề xuất (dòng 192 của plan) chính xác `203` chars (`+91` chars), đưa `00-core.md` lên `~2,250` LF / `~2,281` CRLF (`<= 2,500` tại `code-freeze-guard.test.ts:2160-2161`); `.agents/rules/01-workflow.md:11` `+0` chars (`<= 3,500`); tổng `always_on <= 6,000` (`0` GFM tables). `[SRC]` `code-freeze-guard.test.ts:1592-1696,1991-2065,2171-2320` xác nhận toàn bộ chuỗi M5, STE-lite, `NP-5`, và `TC-AG2-07` đều không bị đụng chạm ngoài `400`/`350` đã khai báo `Loại C`.          | Ngân sách ký tự/UTF-8 bytes (LF & CRLF), quy tắc `0` bảng GFM, và toàn bộ assertion quản trị khác trong `code-freeze-guard.test.ts` & `verify-docs.mjs` đều bảo toàn hoàn toàn.                                                        |
| 4   | `RISK_DISMISSED` | `N/A` | `src/lib/config/theme-config.test.ts:450-493`  | `[SRC]` `theme-config.test.ts:450-493,611-612` nâng `MAX_HOOK_LINES`/`MAX_USER_MANAGER_LINES` (`350/500 → 800`, `Loại C`) trong khi giữ nguyên `lucideNamespaceHits`, `propDrillingHits`, `softDeadHoverHits`, và `countFileLines(chatRedirectSource) <= 30` (dòng `492`). `[CMD]` `git grep` xác nhận không còn tài liệu/skill active nào giữ ngưỡng cũ ngoài `16` dòng mục tiêu (`add-feature/SKILL.md:63` `< 300ms`/`< 500ms` được bảo vệ rõ).                                                                                                    | Phạm vi thay đổi kiểm thử `Loại C` chuẩn xác, không giảm số `expect()`, không dùng `.skip`/`.only`, và không đụng chạm nhầm quy tắc animation hay thin-redirect test.                                                                  |
| 5   | `RISK_DISMISSED` | `N/A` | `docs/CHANGELOG.md:123-163`                    | `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` xác nhận `docs/CHANGELOG.md` hiện `34,769` bytes (`18` current + `196` legacy = `214` headings). `[SRC]` `docs/CHANGELOG.md:123-163` (`---` + 4 mục `2026-12-17`) và `docs/archive/CHANGELOG-legacy.md:3-8` (`---` ở dòng 6 trước `## 2026-12-16:`) khớp chính xác thao tác xóa `123-163` và chèn `125-163` + 1 vạch `---` cuối.                                                                                                                                                           | Xoay vòng lưu trữ đưa `docs/CHANGELOG.md` về `~24,900` bytes (`< 35,000`, dư >`10,000` bytes), không lặp `---`, và bảo toàn 100% số lượng heading `## ` lịch sử.                                                                       |

#### Mental Simulation & Adversarial Summary

- **S1 (Build & Verification Suite — PASS)**: Sửa `src/app/api/AGENTS.md:18` (`:43` → `:48`) đóng lỗi live `TC-G5` (đã xác minh cả `13/13` tham chiếu `maxDuration` còn lại); nâng `MAX_HOOK_LINES`/`MAX_USER_MANAGER_LINES` (`Loại C` → `800`) đóng lỗi live `TC-13`; toàn bộ `TC-08`, `TC-STE-01..02`, `TC-AG2-02`, `NP-5`, `verify-docs.mjs` không có xung đột ẩn.
- **S2 (Lifecycle & Hooks — PASS)**: `FAST_TRACK_MAX_LINES = 60` khớp 1:1 với `countLines()`, `extractMultiEditParts()` (`join("\n")`: `30 + 30 = 60` allow, `31 + 30 = 61` ask), và root proxy `scripts/code-freeze-guard.js:1-6`.
- **S3 (DB / Migrations — N/A)**: Không thay đổi schema, SQL migration, hay RLS policy.
- **S4 (State & Test Integrity — PASS)**: Mọi cập nhật assertion trong `theme-config.test.ts` và `code-freeze-guard.test.ts` đều thuộc `Loại C` (approved user contract change), bổ sung thêm assertion `<= 60 lines` và `TC-GOV-02` anti-drift negative probe, tuyệt đối không `.skip`/`.only` hay nới lỏng probe không liên quan.
- **S5 (Security — PASS)**: Gates 0–9 chạy nghiêm ngặt trước Gate 10 (`isFastTrackEligible`), giữ nguyên `FAST_TRACK_EXCLUDED_PATHS`, `FAST_TRACK_FORBIDDEN_CONTENT*`, `hasEmptyEdit`, và phân cấp `deny` > `force_ask` > `ask` > `allow`.
- **S6 (File & Governance Caps — PASS)**: `00-core.md` (`~2,250` LF / `~2,281` CRLF `<= 2,500`), `01-workflow.md` (`3,085` LF / `3,119` CRLF `<= 3,500`), tổng `always_on <= 6,000` (`0` bảng GFM), mọi `AGENTS.md < 3,300` B (`<= 24,000` B), `qa/agent.md ~3,650` (`<= 10,000`), `@reviewer` không sửa (`3,573 <= 3,800`), `docs/CHANGELOG.md ~24,900` B (`< 35,000` B).

[PLAN_APPROVED]
