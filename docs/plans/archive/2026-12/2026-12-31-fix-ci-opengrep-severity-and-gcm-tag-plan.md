# Kế Hoạch Khắc Phục Lỗi CI Opengrep v2.2.0 `--severity` & Gia Cố AES-256-GCM `authTagLength` (`liveTokenService.server.ts`)

- **Ngày tạo**: 2026-12-31
- **Tier**: Tier 2 — High-Risk (`src/lib/features/live/liveTokenService.server.ts` (`*.server.ts`), `.github/workflows/ci.yml`, `scripts/verify-security-guards.mjs`)
- **Status**: Completed
- **Revision**: 2
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 Neon (High)])
- **Nguồn sự cố**: GitHub Actions `Verify #209` (job `Secrets + SCA + SBOM + SAST`, exit code `2` tại bước `Install verified Opengrep v2.2.0 and scan`) + Rà soát chủ động rule `ERROR` của Opengrep v2.2.0 trên `src/`.
- **Baseline hiện tại**: Commit `30158f46`; `docs/CHANGELOG.md` hiện `32,610` UTF-8 bytes (`2,389` bytes dưới trần nghiêm ngặt `< 35,000` bytes).

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Mục tiêu (Goal)

Khắc phục dứt điểm lỗi dừng sớm CLI trên GitHub Actions `Verify #209` ở job `Secrets + SCA + SBOM + SAST`, đồng thời vá chủ động phát hiện SAST mức `ERROR` (`gcm-no-tag-length`) trên `src/lib/features/live/liveTokenService.server.ts` và khóa kiểm tra tĩnh cục bộ trong `SG-09`:

1. **Sửa cờ CLI `--severity` của Opengrep v2.2.0 (`.github/workflows/ci.yml:112-122`)**:
   - Gỡ bỏ hai dòng `--severity HIGH \` (`.github/workflows/ci.yml:115`) và `--severity CRITICAL \` (`.github/workflows/ci.yml:116`), giữ nguyên `--error \` và `--severity ERROR \` (`.github/workflows/ci.yml:113-114`).
   - Binary thuần OCaml của Opengrep `v2.2.0` (`opengrep_linux_x86`, SHA-256 `c5c4eaa125fb86348107e90faedee4fb8dfcd69b02eede3d035a7dd798e73a74`) kiểm tra tham số `--severity` bằng enum phân biệt hoa-thường của `Cmdliner`, chỉ chấp nhận `'INFO'`, `'WARNING'`, hoặc `'ERROR'` (bộ nạp rule bên trong tự ánh xạ severity v2 `CRITICAL`/`HIGH` trong YAML về `ERROR`). Cặp cờ `--error --severity ERROR` chặn toàn bộ phát hiện mức Error/High/Critical mà không gây lỗi cú pháp CLI (exit code `2`) và không báo giả trên rule mức `WARNING`/`INFO`.

2. **Gia cố tường minh `authTagLength` và kiểm tra định dạng hex AES-256-GCM (`src/lib/features/live/liveTokenService.server.ts:23-50`)**:
   - Truyền `{ authTagLength: GCM_TAG_BYTES }` (`16` bytes) vào cả `crypto.createCipheriv("aes-256-gcm", key, iv, { authTagLength: GCM_TAG_BYTES })` (`src/lib/features/live/liveTokenService.server.ts:28`) và `crypto.createDecipheriv("aes-256-gcm", key, iv, { authTagLength: GCM_TAG_BYTES })` (`src/lib/features/live/liveTokenService.server.ts:45`), đồng bộ 1:1 với `src/lib/core/encryption.ts:66-68,139-141` để loại bỏ phát hiện `gcm-no-tag-length` (`severity: ERROR`, CWE-327 / Node.js `DEP0182`) ngay trước lượt chạy CI kế tiếp.
   - Siết kiểm tra định dạng hex chính tắc (`GCM_HEX_RE = /^[0-9a-fA-F]+$/`, `ivHex.length === GCM_IV_BYTES * 2`, `tagHex.length === GCM_TAG_BYTES * 2`, `ctHex.length > 0 && ctHex.length % 2 === 0`) trong `unsealLiveAuthToken()` trước khi gọi `Buffer.from(..., "hex")`, ngăn hành vi cắt cụt âm thầm của Node.js `Buffer.from(hex, "hex")` khi chuỗi đầu vào chứa hậu tố ký tự phi-hex.
   - Mở rộng `src/lib/features/live/liveTokenService.server.test.ts` bổ sung negative probes kiểm chứng `unsealLiveAuthToken()` trả `undefined` trước auth tag bị cắt ngắn/sửa bit, IV bị sửa bit, ciphertext bị sửa bit, hậu tố rác phi-hex, ciphertext rỗng/lẻ ký tự, và sai khóa `DATA_ENCRYPTION_KEY`.

3. **Khóa chốt chặn cục bộ `SG-09` (`scripts/verify-security-guards.mjs:864-899` & `scripts/verify-security-guards.test.ts:508-561`)**:
   - Mở rộng `checkCiWorkflowSupplyChain` trong `scripts/verify-security-guards.mjs` bằng bộ quét 2 bước tuyến tính `O(N)` fail-closed: (1) cắt phần comment `#` cuối dòng nằm ngoài nháy đơn/kép theo đúng quy tắc từ vựng POSIX `sh` / YAML 1.2 (`#` ở đầu dòng hoặc đứng ngay sau khoảng trắng), (2) định vị mọi cờ độc lập `--severity` qua `CI_SEVERITY_TOKEN_RE = /(?<![\w-])--severity(?=$|[\s=\\#'"])/g` và bắt buộc phần đuôi khớp chặt `CI_SEVERITY_ARG_RE = /^(?:=|\s+)(?:"([^"\\]*)"|'([^']*)'|([^\s\\#'"]+))(?=$|[\s\\])/` với giá trị thuộc `OPENGREP_ALLOWED_SEVERITIES = new Set(["INFO", "WARNING", "ERROR"])` (bắt fail-closed cả `--severity`, `--severity \`, `--severity= src/`, ghép chuỗi shell `--severity="ERROR"CRITICAL`, và nháy chưa đóng `--severity "CRITICAL`).
   - Bổ sung negative & positive probes trong `SG-T09` (`scripts/verify-security-guards.test.ts`) để `npm run verify` bắt lỗi `SG-09` ngay tại máy cục bộ trước mọi biến thể cờ `--severity` không hợp lệ.

4. **Đồng bộ tài liệu kiểm toán & lịch sử thay đổi (`docs/audits/2026-12-30/08-supply-chain-cicd.md:25`, `docs/CHANGELOG.md`, `docs/plans/INDEX.md`)**:
   - Cập nhật cột khắc phục của `D8-F02` tại `docs/audits/2026-12-30/08-supply-chain-cicd.md:25` từ `--error --severity ERROR --severity HIGH --severity CRITICAL` thành `--error --severity ERROR`.
   - Ghi nhận bản vá vào `docs/CHANGELOG.md` với dung lượng gọn (`<= 950` UTF-8 bytes) để tổng kích thước `docs/CHANGELOG.md` giữ ở mức `~33,550` bytes (`> 1,400` bytes dưới trần `< 35,000` bytes mà không cần xoay vòng `docs/archive/CHANGELOG-legacy.md`), và đồng bộ `docs/plans/INDEX.md` qua `node scripts/sync-plans-index.mjs`.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG nâng cấp hay đổi phiên bản binary Opengrep hoặc commit ruleset**: Giữ nguyên Opengrep `v2.2.0` kiểm chứng SHA-256 `c5c4eaa125fb86348107e90faedee4fb8dfcd69b02eede3d035a7dd798e73a74` và `opengrep/opengrep-rules` ghim SHA `0f5a85ceab1b82b193d0eaa418784c932d237d68` tại `.github/workflows/ci.yml:100-110`.
- **KHÔNG thay đổi định dạng wire `iv:tag:ct` hay chữ ký hàm của `sealLiveAuthToken` / `unsealLiveAuthToken`**: Chuỗi token niêm phong lưu tạm trong Redis (`live:pending:<userId>`) vẫn giữ nguyên cấu trúc 3 phần hex `24:32:2N` và kiểu trả về `string | undefined`, không ảnh hưởng tới `src/app/api/live/token/route.ts:111,177` hay phiên Live đang hoạt động.
- **KHÔNG sửa nhánh tương thích ngược `aes-256-cbc` trong `src/lib/core/encryption.ts:148-168`**: `src/lib/core/encryption.ts:66-68,139-141` đã truyền `{ authTagLength: GCM_AUTH_TAG_LENGTH }` trên cả hai nhánh AES-256-GCM; nhánh CBC cũ chỉ phục vụ đọc dữ liệu lịch sử ngoài 4 vault GCM nghiêm ngặt (`decryptEncryptedText`).
- **KHÔNG viết lại hồ sơ lịch sử hoặc xoay vòng `CHANGELOG-legacy.md`**: Giữ nguyên biên bản lịch sử trong `docs/plans/archive/**`, dòng ghi chú phát hành cũ `docs/CHANGELOG.md:29`, và đoạn tóm tắt đợt D7/D8 trước đó; dung lượng `docs/CHANGELOG.md` sau khi thêm mục mới vẫn nhỏ hơn `33,600` bytes (`< 35,000` bytes) nên không chạm `docs/archive/CHANGELOG-legacy.md`.

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

#### Tài liệu đã đọc (`read_file`)

- `.agents/rules/00-core.md:1-31`, `.agents/rules/01-workflow.md:1-34`, `.agents/rules/02-bilingual-writing.md:1-86`
- `.agents/agents/planner/agent.md:1-40`, `.agents/agents/reviewer/agent.md:1-45`
- `src/lib/AGENTS.md:1-21`, `docs/memory/INDEX.md:1-32`, `docs/memory/episodes/governance.md:1-43`
- `.github/workflows/ci.yml:1-227`
- `src/lib/features/live/liveTokenService.server.ts:1-249`, `src/lib/features/live/liveTokenService.server.test.ts:1-222`
- `src/app/api/live/token/route.ts:1-206`, `src/app/api/live/token/route.test.ts:1-120`
- `src/lib/core/encryption.ts:1-170`, `stryker.config.mjs:1-60`
- `scripts/verify-security-guards.mjs:830-950`, `scripts/verify-security-guards.test.ts:420-626`
- `scripts/verify-plan.mjs:1-584`, `scripts/verify-docs.mjs:1-599`, `.agents/scripts/plan-scope.js:1-420`, `.agents/scripts/code-freeze-guard.js:370-450`
- `docs/audits/2026-12-30/08-supply-chain-cicd.md:1-56`, `docs/audits/2026-12-30/00-master-qa-closure-report.md:1-86`, `docs/CHANGELOG.md:1-93`, `docs/plans/INDEX.md`, `package.json:1-148`

#### Skills Loaded & Applied

- **`.agents/skills/vikini-investigate/SKILL.md` (`Mode 4: /blast-radius`)**: Quét toàn bộ static imports, dynamic imports, DI properties, và `vi.mock()` tests cho `sealLiveAuthToken`, `unsealLiveAuthToken`, `liveTokenService.server`, `checkCiWorkflowSupplyChain`, `checkAllowScriptsIntegrity`, và toàn bộ điểm gọi `createCipheriv`/`createDecipheriv` trên repo.
- **`.agents/skills/vikini-debug/SKILL.md` (`Part 1: /debug` & `Part 2: /post-fix`)**: Xác nhận nguyên nhân gốc từ mã thoát `2` của Opengrep v2.2.0 (`Cmdliner` enum `--severity`), đối chiếu mẫu chuẩn đang chạy tại `src/lib/core/encryption.ts:66-68,139-141`, và chuyển hóa quy tắc phòng ngừa thành chốt chặn tự động `SG-09` chạy trong mọi lượt `npm run verify`.

---

### 3. Assumptions, Blast-Radius & Cross-Task Dependencies

#### Verified Facts & Assumptions (`[SRC]` / `[CMD]` / `[URL]`)

1. **Nguyên nhân gốc lỗi CLI Opengrep v2.2.0 trên `Verify #209`**:
   - `[SRC]` `.github/workflows/ci.yml:106-122` tải binary `opengrep_linux_x86` bản `v2.2.0` (SHA-256 `c5c4eaa125fb86348107e90faedee4fb8dfcd69b02eede3d035a7dd798e73a74`) và gọi `/tmp/opengrep scan --error --severity ERROR --severity HIGH --severity CRITICAL ...`.
   - `[URL]` Tài liệu phát hành Opengrep `v2.2.0` (`https://github.com/opengrep/opengrep/releases/tag/v2.2.0`) xác nhận nhánh `2.x` là binary OCaml độc lập không qua tầng wrapper Python; tùy chọn `--severity` dùng `Cmdliner.Arg.enum` phân biệt hoa-thường chỉ nhận `'INFO'`, `'WARNING'`, hoặc `'ERROR'` (khi truyền `'CRITICAL'` hoặc `'HIGH'`, CLI thoát ngay với mã `2`: `opengrep scan: option '--severity': invalid value 'CRITICAL', expected one of 'INFO', 'WARNING' or 'ERROR'`).
   - `[SRC]` Giữ `--error \` và `--severity ERROR \` tại `.github/workflows/ci.yml:113-114` (kèm `if: always()` ở bước `Upload Opengrep SARIF artifact` tại `.github/workflows/ci.yml:124-131`) đảm bảo chặn mọi phát hiện mức `ERROR` (bao gồm các rule YAML khai báo `ERROR`/`HIGH`/`CRITICAL`) đồng thời bỏ qua các rule `WARNING` như `react-dangerouslysetinnerhtml` trên `LANGUAGE_BOOTSTRAP_SCRIPT` (đã được khóa AST bởi `SG-01`).

2. **Rà soát toàn bộ điểm gọi `createCipheriv` / `createDecipheriv` trên `src/`**:
   - `[CMD]` Chạy `git grep -n "createCipheriv\|createDecipheriv" src/ scripts/ tests/` trả về đúng `5` điểm gọi trong mã nguồn production:
     1. `src/lib/core/encryption.ts:66` (`aes-256-gcm`, đã truyền `{ authTagLength: GCM_AUTH_TAG_LENGTH }`).
     2. `src/lib/core/encryption.ts:139` (`aes-256-gcm`, đã truyền `{ authTagLength: GCM_AUTH_TAG_LENGTH }`).
     3. `src/lib/core/encryption.ts:168` (`aes-256-cbc`, chế độ CBC legacy, không phải GCM).
     4. `src/lib/features/live/liveTokenService.server.ts:28` (`crypto.createCipheriv("aes-256-gcm", key, iv)` — thiếu `{ authTagLength: GCM_TAG_BYTES }`).
     5. `src/lib/features/live/liveTokenService.server.ts:45` (`crypto.createDecipheriv("aes-256-gcm", key, iv)` — thiếu `{ authTagLength: GCM_TAG_BYTES }`).
   - `[URL]` Theo tài liệu Node.js 24 `crypto` (`DEP0182`: _Short GCM authentication tags without explicit authTagLength_, `https://nodejs.org/api/deprecations.html#DEP0182`) và rule SAST `gcm-no-tag-length` trong `opengrep/opengrep-rules` (`javascript/lang/security`, `severity: ERROR`, CWE-327), lời gọi `createDecipheriv("aes-256-gcm", ...)` không khai báo tường minh `authTagLength` bị gắn cờ `ERROR`. Truyền `{ authTagLength: GCM_TAG_BYTES }` (`16`) ở cả dòng `28` và dòng `45` thỏa mãn hoàn toàn mẫu `pattern-not` của Opengrep và chuẩn Node.js 24.
   - `[SRC]` Tại `src/lib/features/live/liveTokenService.server.ts:40-44`, `Buffer.from(ivHex, "hex")` và `Buffer.from(tagHex, "hex")` hiện chưa kiểm tra biểu thức chính quy hex giống `src/lib/core/encryption.ts:121-129`. Trong Node.js, `Buffer.from("00".repeat(16) + "zzzz", "hex")` dừng giải mã tại ký tự `'z'` đầu tiên và vẫn trả về `Buffer` dài `16` bytes (`tag.length === GCM_TAG_BYTES`). Kiểm tra `GCM_HEX_RE` và độ dài chuỗi hex trước `Buffer.from` chặn triệt để tính dễ uốn (ciphertext malleability) ở hậu tố chuỗi niêm phong.

3. **Phụ thuộc chéo bắt buộc giữa `.github/workflows/ci.yml` và `SG-T11` (`Cross-Task Dependency`)**:
   - `[SRC]` `scripts/verify-security-guards.test.ts:592-595` (`SG-T11`) gọi trực tiếp `runSecurityGuards(REPO_ROOT)`, bên trong chạy `checkAllowScriptsIntegrity(repoRoot)` (`scripts/verify-security-guards.mjs:1206`) -> `checkCiWorkflowSupplyChain(repoRoot, errors)` (`scripts/verify-security-guards.mjs:917`) trên tệp `.github/workflows/ci.yml` thật của repo.
   - **Hệ quả thứ tự thực thi**: Bước 1 **BẮT BUỘC** xóa `--severity HIGH \` và `--severity CRITICAL \` khỏi `.github/workflows/ci.yml` **trước khi** chạy Vitest cho `scripts/verify-security-guards.mjs` ở Bước 3, nếu không `SG-T11` sẽ báo đỏ `SG-09` trên chính tệp `.github/workflows/ci.yml` chưa cập nhật.

4. **Ràng buộc `Test Integrity Guard` & Ngân sách Byte `docs/CHANGELOG.md`**:
   - `[SRC]` `.agents/scripts/code-freeze-guard.js:372-443` (`assessTestIntegrity`) kích hoạt `force_ask` nếu tệp `*.test.ts` giảm số lượng `expect(...)`, giảm strict matchers (`.toBe`/`.toEqual`/`.toStrictEqual`), thêm `.skip`/`.only`/`.todo`, hoặc **thêm bất kỳ khối `try {` nào** (`newTry > oldTry`). Vì vậy mọi ca kiểm thử mới trong `liveTokenService.server.test.ts` và `verify-security-guards.test.ts` chỉ dùng `expect(...).toBe(...)` / `expect(...).toEqual(...)` trực tiếp với `0` khối `try {`.
   - `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` xác nhận `docs/CHANGELOG.md` hiện có `32,610` UTF-8 bytes (`15` headings hiện hành + `258` headings lưu trữ = `273`, trần nghiêm ngặt `< 35,000` bytes tại `scripts/verify-docs.mjs:565`). Bổ sung `1` mục `## 2026-12-31` dài `~800–900` UTF-8 bytes giữ tổng dung lượng ở `~33,450–33,510` bytes (`~1,500` bytes dưới trần `35,000` bytes), không cần xoay vòng `docs/archive/CHANGELOG-legacy.md`.

#### Blast-Radius Analysis (`/blast-radius`)

| Caller                                              | `file:line`                                                         | Tầng (1/2/3) | Cách tham chiếu                 | Usage Pattern                                                                                                                                      | Compatible? (`Yes` / `No` + Reason)                                                                                                              |
| :-------------------------------------------------- | :------------------------------------------------------------------ | :----------: | :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/live/token`                              | `src/app/api/live/token/route.ts:31-32,111,177`                     |     `1`      | `static import`                 | Gọi `sealLiveAuthToken(data.authToken)` khi lưu metadata Redis và `unsealLiveAuthToken(previousClaim.encryptedAuthToken)` khi thu hồi token mồ côi | `Yes` — giữ nguyên chữ ký `(rawToken: string) => string \| undefined` & `(sealed?: string) => string \| undefined` cùng định dạng hex `24:32:2N` |
| `route.test.ts` (Live Token API)                    | `src/app/api/live/token/route.test.ts:54-66`                        |     `1`      | `mock`                          | `vi.mock("@/lib/features/live/liveTokenService.server", ...)` dùng `vi.importActual` và stub `sealLiveAuthToken`/`unsealLiveAuthToken`             | `Yes` — không đổi tên symbol hay kiểu tham số/giá trị trả về; chạy lại trong verification gate                                                   |
| `liveTokenService.server.test.ts`                   | `src/lib/features/live/liveTokenService.server.test.ts:7-9,193-221` |     `1`      | `static import`                 | Kiểm thử round-trip `sealLiveAuthToken` / `unsealLiveAuthToken` trong `TC-REM-M04 & NP-M04-1`                                                      | `Yes` — giữ nguyên assertions cũ (`"a:b:c"` -> `undefined`, round-trip `"tok-secret-123"`) và mở rộng thêm negative probes                       |
| `checkAllowScriptsIntegrity` -> `runSecurityGuards` | `scripts/verify-security-guards.mjs:910-917,1206`                   |   `1`–`2`    | `static import` (internal call) | Quét `.github/workflows/ci.yml` trong `npm run verify` (`verify:security`) và `SG-T09` / `SG-T11`                                                  | `Yes` — `.github/workflows/ci.yml` được cập nhật ở Bước 1 sang `--severity ERROR` trước khi chạy `SG-T11`                                        |
| `verify-security-guards.test.ts`                    | `scripts/verify-security-guards.test.ts:10,375-561,592-625`         |   `1`–`2`    | `static import`                 | Kiểm thử `checkAllowScriptsIntegrity(tempRepo)` (`SG-T09`) và `runSecurityGuards(REPO_ROOT)` (`SG-T11`)                                            | `Yes` — fixtures tạm thời trong `SG-T09` chỉ ghi các dòng lệnh hợp lệ hoặc cố ý vi phạm; mở rộng thêm probes `--severity`                        |

- **Co-Located Tests Affected**:
  - `src/lib/features/live/liveTokenService.server.test.ts` (cập nhật thêm negative probes + chạy kiểm chứng)
  - `src/app/api/live/token/route.test.ts` (mock consumer — chạy kiểm chứng tương thích)
  - `scripts/verify-security-guards.test.ts` (cập nhật thêm `SG-T09` negative/positive probes + chạy kiểm chứng `SG-T11`)

---

### 4. Bảng Verified Versions

| Package / Tool                    | Pinned / Active Version (`package.json` / CI)     | 2026 Contract & Verification Note                                                                                                                                                                                      | Nguồn xác thực                                                                                                                         |
| :-------------------------------- | :------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `opengrep` (`opengrep_linux_x86`) | `v2.2.0` (SHA-256 `c5c4eaa1...73a74`)             | Pure OCaml CLI (`Cmdliner`); `--severity` chỉ nhận `'INFO'`, `'WARNING'`, hoặc `'ERROR'` (phân biệt hoa-thường, có thể lặp nhiều lần); `--error` trả exit `1` khi có finding khớp bộ lọc                               | `[SRC]` `.github/workflows/ci.yml:108-114`, `[URL]` `https://github.com/opengrep/opengrep/releases/tag/v2.2.0`                         |
| `opengrep/opengrep-rules`         | Commit `0f5a85ceab1b82b193d0eaa418784c932d237d68` | Rule `gcm-no-tag-length` (`javascript/lang/security`, `severity: ERROR`, CWE-327) yêu cầu truyền tường minh `{ authTagLength: ... }` vào `createDecipheriv` cho thuật toán `*-gcm`                                     | `[SRC]` `.github/workflows/ci.yml:100-101,118`, `[URL]` `https://github.com/opengrep/opengrep-rules`                                   |
| Node.js Runtime (`node:crypto`)   | `24.x` (`@types/node@^24.10.4`)                   | `CipherGCMOptions` / `DecipherGCMOptions` hỗ trợ `{ authTagLength: 16 }`; `DEP0182` cảnh báo/chặn GCM auth tag không khai báo `authTagLength` tường minh; `Buffer.from(str, "hex")` cắt cụt tại ký tự phi-hex đầu tiên | `[SRC]` `package.json:109,130`, `src/lib/core/encryption.ts:66-68,121-141`, `[URL]` `https://nodejs.org/api/deprecations.html#DEP0182` |
| `vitest`                          | `^4.1.12`                                         | Co-located unit test runner (`npx vitest run <path> --reporter=dot`)                                                                                                                                                   | `[SRC]` `package.json:127`                                                                                                             |
| `typescript`                      | `^5.9.3`                                          | Strict mode (`tsc --noEmit && tsc -p tsconfig.strict-core.json --noEmit`)                                                                                                                                              | `[SRC]` `package.json:18,126`                                                                                                          |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

> Tổng phạm vi chính xác: **`0 [NEW]`**, **`8 [MODIFY]`**, **`0 [DELETE]`** (`CRITIC_REQUIRED: yes` do chạm `src/lib/features/live/liveTokenService.server.ts`).

- `[MODIFY]` `.github/workflows/ci.yml` (dòng `112-122`: xóa `--severity HIGH \` và `--severity CRITICAL \`, giữ `--error \` và `--severity ERROR \`)
- `[MODIFY]` `src/lib/features/live/liveTokenService.server.ts` (dòng `14-50`: thêm `GCM_HEX_RE`, truyền `{ authTagLength: GCM_TAG_BYTES }` vào `crypto.createCipheriv` và `crypto.createDecipheriv`, kiểm tra định dạng hex chính tắc trong `unsealLiveAuthToken`)
- `[MODIFY]` `src/lib/features/live/liveTokenService.server.test.ts` (dòng `193-222`: bổ sung negative probe `NP-M04-2` dùng hàm đảo nibble tất định `flipFirstHex` kiểm tra `unsealLiveAuthToken` từ chối auth tag bị cắt ngắn/sửa đổi, IV/ciphertext bị sửa bit, chuỗi có hậu tố phi-hex, ciphertext rỗng/lẻ ký tự, và sai khóa)
- `[MODIFY]` `scripts/verify-security-guards.mjs` (dòng `864-899`: mở rộng `checkCiWorkflowSupplyChain` bằng bộ quét 2 bước `stripUnquotedInlineComment` + `CI_SEVERITY_TOKEN_RE` + `CI_SEVERITY_ARG_RE` kiểm tra fail-closed mọi cờ `--severity` trong `.github/workflows/ci.yml` thuộc tập `INFO | WARNING | ERROR` dưới mã `SG-09`)
- `[MODIFY]` `scripts/verify-security-guards.test.ts` (dòng `508-561`: bổ sung negative & positive probes trong `SG-T09` cho `--severity CRITICAL`, `--severity=HIGH`, `--severity error`, `--severity \`, `--severity= src/`, `--severity="ERROR"CRITICAL src/`, nháy chưa đóng `--severity "CRITICAL`, và `--severity ERROR`)
- `[MODIFY]` `docs/audits/2026-12-30/08-supply-chain-cicd.md` (dòng `25`: đồng bộ ghi chú khắc phục `D8-F02` sang `--error --severity ERROR` theo enum CLI Opengrep v2.2.0)
- `[MODIFY]` `docs/CHANGELOG.md` (thêm mục `2026-12-31` ở đầu tệp ghi nhận bản vá CI Opengrep `--severity ERROR`, `liveTokenService.server.ts` GCM `authTagLength`, và chốt chặn `SG-09`; giữ tổng dung lượng `< 35,000` bytes)
- `[MODIFY]` `docs/plans/INDEX.md` (đồng bộ tự động qua `node scripts/sync-plans-index.mjs`)

---

### 6. Caller-First Design Sketch

#### A. `.github/workflows/ci.yml` (Opengrep v2.2.0 Scan Step)

```yaml
- name: Install verified Opengrep v2.2.0 and scan
  run: |
    curl -fsSL -o /tmp/opengrep https://github.com/opengrep/opengrep/releases/download/v2.2.0/opengrep_linux_x86
    echo "c5c4eaa125fb86348107e90faedee4fb8dfcd69b02eede3d035a7dd798e73a74  /tmp/opengrep" | sha256sum -c -
    chmod +x /tmp/opengrep
    /tmp/opengrep --version
    /tmp/opengrep scan \
      --error \
      --severity ERROR \
      --config .opengrep-rules/typescript \
      --config .opengrep-rules/javascript/lang/security \
      --exclude '*.test.*' \
      --exclude '*.spec.*' \
      --sarif-output opengrep-sast.sarif \
      src/
```

#### B. `src/lib/features/live/liveTokenService.server.ts` (Explicit GCM `authTagLength` & Strict Hex Envelope)

```typescript
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const GCM_HEX_RE = /^[0-9a-fA-F]+$/;

export function sealLiveAuthToken(rawToken: string): string | undefined {
  const trimmed = rawToken.trim();
  const key = getLazyEncryptionKey();
  if (!trimmed || !key) return undefined;
  const iv = crypto.randomBytes(GCM_IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: GCM_TAG_BYTES,
  });
  const encrypted = Buffer.concat([cipher.update(trimmed, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
}

export function unsealLiveAuthToken(sealed?: string): string | undefined {
  const trimmed = typeof sealed === "string" ? sealed.trim() : "";
  const key = getLazyEncryptionKey();
  if (!trimmed || !key) return undefined;
  const parts = trimmed.split(":");
  if (parts.length !== 3) return undefined;
  try {
    const [ivHex, tagHex, ctHex] = parts;
    if (
      !ivHex ||
      !tagHex ||
      !ctHex ||
      ivHex.length !== GCM_IV_BYTES * 2 ||
      tagHex.length !== GCM_TAG_BYTES * 2 ||
      ctHex.length % 2 !== 0 ||
      !GCM_HEX_RE.test(ivHex) ||
      !GCM_HEX_RE.test(tagHex) ||
      !GCM_HEX_RE.test(ctHex)
    ) {
      return undefined;
    }
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const ct = Buffer.from(ctHex, "hex");
    if (iv.length !== GCM_IV_BYTES || tag.length !== GCM_TAG_BYTES) return undefined;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: GCM_TAG_BYTES,
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch {
    return undefined;
  }
}
```

#### C. `scripts/verify-security-guards.mjs` (`SG-09` Fail-Closed 2-Step Opengrep `--severity` Scanner)

```javascript
const OPENGREP_ALLOWED_SEVERITIES = new Set(["INFO", "WARNING", "ERROR"]);
const CI_SEVERITY_TOKEN_RE = /(?<![\w-])--severity(?=$|[\s=\\#'"])/g;
const CI_SEVERITY_ARG_RE = /^(?:=|\s+)(?:"([^"\\]*)"|'([^']*)'|([^\s\\#'"]+))(?=$|[\s\\])/;

/**
 * Strips an unquoted YAML / POSIX-shell trailing `#` comment on a single line.
 * Tracks single/double quote state (and `\` escapes outside `'...'`) so `#` inside quotes
 * is preserved, and only truncates `#` outside quotes when at index 0 or preceded by whitespace
 * (preventing POSIX mid-word `--severity=ERROR#CRITICAL` from being truncated into `ERROR`).
 *
 * @param {string} line
 * @returns {string}
 */
function stripUnquotedInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let idx = 0; idx < line.length; idx++) {
    const ch = line[idx];
    if (ch === "\\" && !inSingle) {
      idx += 1;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (ch === "#" && !inSingle && !inDouble && (idx === 0 || /\s/.test(line[idx - 1] ?? ""))) {
      return line.slice(0, idx).trimEnd();
    }
  }
  return line;
}

// Inside checkCiWorkflowSupplyChain(repoRoot, errors) per non-comment line:
const codeWithoutComment = stripUnquotedInlineComment(trimmed);
for (const match of codeWithoutComment.matchAll(CI_SEVERITY_TOKEN_RE)) {
  const matchIdx = match.index ?? 0;
  const tail = codeWithoutComment.slice(matchIdx + "--severity".length);
  const argMatch = CI_SEVERITY_ARG_RE.exec(tail);
  if (!argMatch) {
    errors.push({
      rule: "SG-09",
      file: ".github/workflows/ci.yml",
      line: i + 1,
      message:
        "Malformed or empty --severity argument in ci.yml (Opengrep v2.2.0 allows only INFO, WARNING, or ERROR)",
      severity: "error",
    });
    continue;
  }
  const value = argMatch[1] ?? argMatch[2] ?? argMatch[3] ?? "";
  if (!OPENGREP_ALLOWED_SEVERITIES.has(value)) {
    errors.push({
      rule: "SG-09",
      file: ".github/workflows/ci.yml",
      line: i + 1,
      message: `Unsupported --severity value "${value || "<empty>"}" in ci.yml (Opengrep v2.2.0 allows only INFO, WARNING, or ERROR)`,
      severity: "error",
    });
  }
}
```

- **Đặc tính bảo mật fail-closed của bộ quét 2 bước**:
  - **Tuyến tính `O(N)` không hoàn lui (`0` ReDoS)**: `stripUnquotedInlineComment` duyệt đơn `1` lượt qua dòng; `CI_SEVERITY_TOKEN_RE` chỉ khớp chuỗi hằng không có quantifier; `CI_SEVERITY_ARG_RE` neo cứng tại `^` với `3` nhánh phân hoạch rời nhau ở ký tự đầu (`"`, `'`, hoặc `[^\s\\#'"]`).
  - **Triệt tiêu hoàn toàn `3` nhánh fail-open**: khi `CI_SEVERITY_TOKEN_RE` đã bắt trúng token `--severity`, bất kỳ dạng đối số sai quy cách nào — bao gồm cờ trần cuối dòng (`--severity`, `--severity \`), cờ rỗng giữa dòng (`--severity= src/`, `--severity= --config`), ghép chuỗi shell sau dấu nháy (`--severity="ERROR"CRITICAL src/`, `--severity 'INFO'HIGH`), ghép `#` dính liền từ (`--severity=ERROR#CRITICAL`), hoặc nháy mở chưa đóng (`--severity "CRITICAL`) — đều khiến `CI_SEVERITY_ARG_RE.exec(tail)` trả `null` và lập tức đẩy lỗi `SG-09`.
  - **Bảo toàn comment hợp lệ & loại trừ cờ khác**: comment cuối dòng có khoảng trắng phía trước (`--severity ERROR # note about --severity CRITICAL`) được cắt sạch trước khi quét, và `(?<![\w-])` không khớp nhầm các cờ có hậu tố `-severity`.

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [ ] **Bước 1 — Sửa cờ `--severity` của Opengrep v2.2.0 trong `.github/workflows/ci.yml`**:
  1. Chỉnh sửa `.github/workflows/ci.yml:112-122`: xóa hai dòng `--severity HIGH \` và `--severity CRITICAL \`, giữ nguyên `--error \` và `--severity ERROR \`.
  2. Thực hiện bước này đầu tiên để tệp `.github/workflows/ci.yml` trên `REPO_ROOT` tuân thủ enum `INFO | WARNING | ERROR` trước khi kích hoạt chốt chặn `SG-09` ở Bước 3 (`SG-T11` quét trực tiếp `REPO_ROOT`).

- [ ] **Bước 2 — Gia cố AES-256-GCM `authTagLength` & Negative Probes cho `liveTokenService.server.ts`**:
  1. Cập nhật `src/lib/features/live/liveTokenService.server.ts:14-50`: khai báo `const GCM_HEX_RE = /^[0-9a-fA-F]+$/;`, truyền `{ authTagLength: GCM_TAG_BYTES }` vào `crypto.createCipheriv` và `crypto.createDecipheriv`, và kiểm tra độ dài + ký tự hex chính tắc trên `ivHex`, `tagHex`, `ctHex` trong `unsealLiveAuthToken()`.
  2. Cập nhật `src/lib/features/live/liveTokenService.server.test.ts`: thêm ca kiểm thử negative probe (`NP-M04-2`, `0` khối `try {`, chỉ dùng strict `.toBe(...)` / `.toBeUndefined()`) sử dụng hàm đảo nibble tất định `const flipFirstHex = (hex: string): string => (hex[0]?.toLowerCase() === "a" ? "b" : "a") + hex.slice(1);` (`0%` xác suất trùng ngẫu nhiên) để xác minh `unsealLiveAuthToken()` trả `undefined` cho: auth tag bị cắt còn `8` hoặc `12` bytes, auth tag `16` bytes bị đảo nibble đầu qua `flipFirstHex(tagHex)`, IV bị đảo nibble đầu qua `flipFirstHex(ivHex)`, ciphertext bị đảo nibble đầu qua `flipFirstHex(ctHex)`, chuỗi hợp lệ bị nối thêm hậu tố phi-hex (`...zzzz`), ciphertext rỗng hoặc lẻ ký tự hex, chuỗi khác `3` phần, và giải mã bằng `DATA_ENCRYPTION_KEY` khác.
  3. Chạy `npx vitest run src/lib/features/live/liveTokenService.server.test.ts src/app/api/live/token/route.test.ts --reporter=dot`.

- [ ] **Bước 3 — Mở rộng `SG-09` trong `scripts/verify-security-guards.mjs` & `scripts/verify-security-guards.test.ts`**:
  1. Cập nhật `checkCiWorkflowSupplyChain` trong `scripts/verify-security-guards.mjs:864-899` thêm `OPENGREP_ALLOWED_SEVERITIES` (`INFO`, `WARNING`, `ERROR`), `CI_SEVERITY_TOKEN_RE`, `CI_SEVERITY_ARG_RE`, và hàm `stripUnquotedInlineComment(line)`, đẩy lỗi `SG-09` ngay khi `!argMatch` hoặc `!OPENGREP_ALLOWED_SEVERITIES.has(value)`.
  2. Cập nhật `SG-T09` trong `scripts/verify-security-guards.test.ts:508-561` (`0` khối `try {`) bổ sung negative probes cho `opengrep scan --error --severity ERROR --severity CRITICAL \`, `--severity=HIGH`, `--severity error` (chữ thường), `--severity \` (thiếu giá trị cuối dòng), `--severity= src/` (rỗng giữa dòng), `--severity="ERROR"CRITICAL src/` (ghép chuỗi shell sau dấu nháy), và `--severity "CRITICAL` (nháy mở chưa đóng), kèm positive probe cho `--severity INFO --severity WARNING --severity ERROR \` (cùng inline comment `# --severity CRITICAL`).
  3. Chạy `npx vitest run scripts/verify-security-guards.test.ts --reporter=dot` và `node scripts/verify-security-guards.mjs`.

- [ ] **Bước 4 — Đồng bộ báo cáo Audit Mảng 8, `docs/CHANGELOG.md`, `docs/plans/INDEX.md` & Chạy toàn bộ cổng `verify`**:
  1. Cập nhật dòng `25` của `docs/audits/2026-12-30/08-supply-chain-cicd.md` (`D8-F02`) từ `--error --severity ERROR --severity HIGH --severity CRITICAL` sang `--error --severity ERROR`.
  2. Thêm mục `## 2026-12-31` ngắn gọn (`<= 950` UTF-8 bytes) lên đầu `docs/CHANGELOG.md` và xác nhận kích thước tệp `< 35,000` UTF-8 bytes.
  3. Chạy `node scripts/sync-plans-index.mjs` để đồng bộ `docs/plans/INDEX.md`, chạy `npx prettier --write` trên các tệp vừa sửa, sau đó chạy cổng kiểm chứng đầy đủ `npm run verify`.

---

### 8. Test Contract & Invariants

#### Explicit Invariants (`requires` / `ensures`)

- **Invariant 1 — Strict AES-256-GCM 128-bit Tag & Canonical Hex Envelope (`src/lib/features/live/liveTokenService.server.ts`)**:
  - `requires`: `rawToken` là chuỗi đầu vào bất kỳ cho `sealLiveAuthToken(rawToken)`; `sealed` là chuỗi đầu vào tùy chọn chưa tin cậy (`string | undefined`) từ Redis cho `unsealLiveAuthToken(sealed)`; `process.env.DATA_ENCRYPTION_KEY` có thể thiếu, sai định dạng, hoặc là khóa hex `64` ký tự (`32` bytes).
  - `ensures`:
    1. Cả `crypto.createCipheriv` và `crypto.createDecipheriv` đều luôn được khởi tạo với `{ authTagLength: 16 }` (`GCM_TAG_BYTES`), loại bỏ `100%` phát hiện SAST `gcm-no-tag-length` và rủi ro chấp nhận tag ngắn (`DEP0182` / CWE-327).
    2. Với mọi `rawToken` sau `.trim()` khác rỗng và `DATA_ENCRYPTION_KEY` hợp lệ `64` ký tự hex, `sealLiveAuthToken(rawToken)` trả về chuỗi `ivHex:tagHex:ctHex` thỏa `ivHex.length === 24`, `tagHex.length === 32`, `ctHex.length >= 2` (chẵn, thuần hex), và `unsealLiveAuthToken(sealLiveAuthToken(rawToken)) === rawToken.trim()`.
    3. `unsealLiveAuthToken(sealed)` không bao giờ ném ngoại lệ ra ngoài và luôn trả về `undefined` khi: thiếu/sai `DATA_ENCRYPTION_KEY`, `sealed` không tách đúng `3` phần phân cách bởi `:`, bất kỳ phần nào rỗng/lẻ độ dài/chứa ký tự ngoài `[0-9a-fA-F]` (chặn cắt cụt âm thầm của `Buffer.from(..., "hex")`), `iv` khác `12` bytes, `tag` khác `16` bytes, hoặc bất kỳ bit nào của `iv`/`tag`/`ct` (hay khóa giải mã) bị thay đổi.

- **Invariant 2 — Deterministic Fail-Closed Opengrep v2.2.0 `--severity` CLI Contract (`SG-09`, `.github/workflows/ci.yml` & `scripts/verify-security-guards.mjs`)**:
  - `requires`: Nội dung tệp `.github/workflows/ci.yml` trong `repoRoot` được kiểm tra bởi `checkAllowScriptsIntegrity(repoRoot)`.
  - `ensures`: Sau khi cắt phần comment `#` cuối dòng nằm ngoài nháy đơn/kép theo quy tắc từ vựng POSIX `sh` / YAML 1.2 (`stripUnquotedInlineComment`), mọi lần xuất hiện của token cờ độc lập `--severity` khớp `CI_SEVERITY_TOKEN_RE` trên các dòng không phải comment trong `.github/workflows/ci.yml` đều bắt buộc có phần đuôi khớp chặt `CI_SEVERITY_ARG_RE` với giá trị trích xuất thuộc đúng tập phân biệt hoa-thường `{"INFO", "WARNING", "ERROR"}`; mọi trường hợp `!argMatch` (cờ trần `--severity`, `--severity \`, rỗng giữa dòng `--severity= src/`, ghép chuỗi sau nháy `--severity="ERROR"CRITICAL`, ghép `#` giữa từ `--severity=ERROR#CRITICAL`, nháy chưa đóng `--severity "CRITICAL`) hoặc giá trị ngoài tập cho phép (`"CRITICAL"`, `"HIGH"`, `"error"`, `""`, v.v.) đều sinh lỗi `SG-09` (`exitCode === 1`), và trên `REPO_ROOT` sau Bước 1, `runSecurityGuards(REPO_ROOT)` trả `exitCode === 0` với `errors.length === 0`.

#### Test Cases Matrix (Inputs / Outputs / Boundary & Failure Modes)

| Test ID                            | Target File                                             | Input / Scenario                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Expected Output / Assertion                                                                                                                                   |
| :--------------------------------- | :------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TC-REM-M04` (existing regression) | `src/lib/features/live/liveTokenService.server.test.ts` | `sealLiveAuthToken("tok-secret-123")` với `DATA_ENCRYPTION_KEY` `64` hex hợp lệ và khi thiếu `DATA_ENCRYPTION_KEY`                                                                                                                                                                                                                                                                                                                                                                                                                                | Khi thiếu khóa trả `undefined`; khi có khóa trả chuỗi `3` phần hex không chứa `"tok-secret-123"` và `unsealLiveAuthToken(sealed)` trả đúng `"tok-secret-123"` |
| `NP-M04-2` (new negative probe)    | `src/lib/features/live/liveTokenService.server.test.ts` | Biến đổi từ `sealed = ivHex:tagHex:ctHex` hợp lệ với `const flipFirstHex = (hex: string): string => (hex[0]?.toLowerCase() === "a" ? "b" : "a") + hex.slice(1)`: (a) cắt `tagHex` còn `16` hoặc `24` ký tự hex (`8`/`12` bytes), (b) `flipFirstHex(tagHex)` (`0%` trùng ngẫu nhiên), (c) `flipFirstHex(ivHex)`, (d) `flipFirstHex(ctHex)`, (e) nối hậu tố phi-hex `${tagHex}zzzz` hoặc `${ctHex}zz`, (f) `ctHex` rỗng `""` hoặc độ dài lẻ `"abc"`, (g) thêm phần thứ 4 `${sealed}:extra`, (h) đổi sang `DATA_ENCRYPTION_KEY` `64` hex khác        | `unsealLiveAuthToken(...)` trả về `undefined` cho toàn bộ `8` nhóm biến thể độc hại/hỏng mà không ném lỗi (`0` khối `try {`)                                  |
| `SG-T09` (new `--severity` probes) | `scripts/verify-security-guards.test.ts`                | Temp repo có `.github/workflows/ci.yml` chứa: (a) `/tmp/opengrep scan --error --severity ERROR --severity CRITICAL \`, (b) `/tmp/opengrep scan --severity=HIGH src/`, (c) `/tmp/opengrep scan --severity error src/`, (d) `/tmp/opengrep scan --severity \`, (e) `/tmp/opengrep scan --error --severity= src/`, (f) `/tmp/opengrep scan --severity="ERROR"CRITICAL src/`, (g) `/tmp/opengrep scan --severity "CRITICAL`; đối chiếu với (h) `/tmp/opengrep scan --error --severity INFO --severity WARNING --severity ERROR # --severity CRITICAL` | Các ca (a)–(g) đều trả lỗi fail-closed có `rule === "SG-09"` và `file === ".github/workflows/ci.yml"`; ca hợp lệ (h) trả `errors === []`                      |
| `SG-T11` (live repo probe)         | `scripts/verify-security-guards.test.ts`                | `runSecurityGuards(REPO_ROOT)` trên cây thư mục thật sau khi cập nhật `.github/workflows/ci.yml`                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `exitCode === 0` và `errors` bằng `[]`                                                                                                                        |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### Automated Verification Commands (PowerShell 5.1 `;` Syntax)

```powershell
node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-ci-opengrep-severity-and-gcm-tag-plan.md
npx vitest run src/lib/features/live/liveTokenService.server.test.ts src/app/api/live/token/route.test.ts scripts/verify-security-guards.test.ts --reporter=dot
npm run type-check; npm run lint; npm run test:run
node scripts/verify-docs.mjs --strict-shorthand
node scripts/verify-security-guards.mjs
npx prettier --check .github/workflows/ci.yml src/lib/features/live/liveTokenService.server.ts src/lib/features/live/liveTokenService.server.test.ts scripts/verify-security-guards.mjs scripts/verify-security-guards.test.ts docs/audits/2026-12-30/08-supply-chain-cicd.md docs/CHANGELOG.md docs/plans/INDEX.md
```

#### Wiring Probes & Negative Probes

- **Wiring Probe 1 (`AES-256-GCM Explicit authTagLength Parity Across Repo`)**:
  - `git grep -n "createCipheriv\|createDecipheriv" src/` -> xác nhận `100%` lời gọi `"aes-256-gcm"` trên toàn bộ `src/` (`src/lib/core/encryption.ts` và `src/lib/features/live/liveTokenService.server.ts`) đều truyền đối số thứ 4 `{ authTagLength: ... }`.
- **Wiring Probe 2 (`CI Workflow & Audit Report D8-F02 Alignment`)**:
  - `git grep -n -- "--severity" .github/ docs/audits/` -> xác nhận `.github/workflows/ci.yml` và `docs/audits/2026-12-30/08-supply-chain-cicd.md` chỉ còn `--severity ERROR` (`0` kết quả `--severity HIGH` hay `--severity CRITICAL`).
- **Negative Probe 1 (`SG-09 Fails Closed on Unsupported or Malformed Opengrep CLI Severity`)**:
  - Ca `SG-T09` trong `scripts/verify-security-guards.test.ts` chứng minh mọi biến thể `--severity CRITICAL`, `--severity=HIGH`, `--severity error`, `--severity \`, `--severity= src/`, `--severity="ERROR"CRITICAL src/`, và `--severity "CRITICAL` trong `.github/workflows/ci.yml` đều bị chặn fail-closed bởi `SG-09`.
- **Negative Probe 2 (`CHANGELOG Byte Budget & Zero Test Weakening`)**:
  - `node scripts/verify-docs.mjs --strict-shorthand` xác nhận `docs/CHANGELOG.md` nghiêm ngặt `< 35,000` UTF-8 bytes và `0` lỗi liên kết/shorthand.
  - `git diff -- src/lib/features/live/liveTokenService.server.test.ts scripts/verify-security-guards.test.ts` xác nhận chỉ tăng số lượng strict `expect(...).toBe(...)` / `.toEqual(...)`, `0` `.skip`/`.only`, và `0` khối `try {`.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

| Rủi ro / Kịch bản lỗi (Adversarial Timeline)                                                                                                                                                                                     | Tác động                                                                                                                                                                              | Phương án phòng ngừa (Technical Controls)                                                                                                                                                                                                                                                                                                                                 |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Gộp nhiều cờ `--severity` trên một dòng, cờ rỗng giữa dòng (`--severity= src/`), ghép chuỗi shell sau nháy (`--severity="ERROR"CRITICAL`), hoặc nháy chưa đóng (`--severity "CRITICAL`) vượt qua regex đơn bước**           | Cấu hình sai trong tương lai lọt qua `SG-09` cục bộ (fail-open `0` match hoặc khớp sai tiền tố `"ERROR"`) nhưng vẫn làm vỡ GitHub Actions CI với exit code `2`                        | Tách bộ quét `O(N)` thành 2 bước fail-closed: cắt comment `#` ngoài dấu nháy theo quy tắc POSIX `sh` (`stripUnquotedInlineComment`), định vị mọi token cờ bằng `CI_SEVERITY_TOKEN_RE`, rồi bắt buộc phần đuôi khớp `CI_SEVERITY_ARG_RE` có ranh giới kết thúc `(?=$\|[\s\\])` và giá trị thuộc `Set(["INFO", "WARNING", "ERROR"])` (`!argMatch` lập tức đẩy lỗi `SG-09`). |
| **2. Chạy `scripts/verify-security-guards.test.ts` trước khi sửa `.github/workflows/ci.yml`**                                                                                                                                    | `SG-T11` gọi `runSecurityGuards(REPO_ROOT)` quét `.github/workflows/ci.yml` thật và báo lỗi `SG-09` tức thì                                                                           | Quy định rõ thứ tự thực thi: Bước 1 cập nhật `.github/workflows/ci.yml` trước khi Bước 3 mở rộng `checkCiWorkflowSupplyChain` và chạy Vitest.                                                                                                                                                                                                                             |
| **3. `Buffer.from(hex, "hex")` trong Node.js âm thầm bỏ qua hậu tố ký tự phi-hex sau chuỗi hex đủ độ dài (`tagHex + "zzzz"` vẫn giải mã ra `16` bytes), hoặc phép sửa nibble cố định trong test trùng `1/16` với IV ngẫu nhiên** | Chuỗi niêm phong có hậu tố rác phi-hex vượt qua `tag.length === 16` (ciphertext malleability), hoặc `NP-M04-2` bị flaky ngẫu nhiên khi `crypto.randomBytes` sinh đúng nibble thay thế | Kiểm tra tường minh `ivHex.length === 24`, `tagHex.length === 32`, `ctHex.length > 0 && ctHex.length % 2 === 0`, và `/^[0-9a-fA-F]+$/` trước `Buffer.from(..., "hex")`; dùng `flipFirstHex = (hex) => (hex[0]?.toLowerCase() === "a" ? "b" : "a") + hex.slice(1)` trong `NP-M04-2` để đảm bảo `0%` trùng ngẫu nhiên.                                                      |
| **4. Chỉnh sửa tệp `*.test.ts` làm kích hoạt `Test Integrity Guard` hoặc mục mới làm `docs/CHANGELOG.md` vượt trần `35,000` bytes**                                                                                              | Bị chặn `force_ask` bởi `.agents/scripts/code-freeze-guard.js` hoặc làm đỏ `verify-docs.mjs` trong `npm run verify`                                                                   | Không thêm khối `try {` trong test, chỉ cộng thêm strict assertions (`.toBe`/`.toEqual`), và giới hạn mục mới trong `docs/CHANGELOG.md` dưới `950` UTF-8 bytes (`32,610 + 950 = 33,560 < 35,000` bytes).                                                                                                                                                                  |

---

## Audit History

### Audit Run 1

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Timestamp**: 2026-12-31
- **Mode**: Primary Architecture Review (`CRITIC_REQUIRED: yes` — chạm `src/lib/features/live/liveTokenService.server.ts`)
- **Automated Pre-Check (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-ci-opengrep-severity-and-gcm-tag-plan.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (src/lib/features/live/liveTokenService.server.ts)`, `INVARIANTS requires/ensures documented in Test Contract`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `PASS` (`76` files scanned, `0` broken links, `0` legacy/shorthand violations, `docs/CHANGELOG.md` = `32,610` UTF-8 bytes `< 35,000`).
  - `npx vitest run src/lib/features/live/liveTokenService.server.test.ts src/app/api/live/token/route.test.ts scripts/verify-security-guards.test.ts --reporter=dot` ➔ `PASS` (`3` test files, `22/22` tests).
- **Đối chiếu Findings trước đó**: Lượt review đầu tiên (`Revision 1` — không có findings tồn đọng từ vòng trước).

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                              | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Lý do                                                                                                                                                                                                                                                                                                                                 |
| :-: | :--------------- | :-------: | :------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | `RISK_DISMISSED` | `[MINOR]` | `.github/workflows/ci.yml:106-131`                       | `[SRC]` `.github/workflows/ci.yml:112-122` truyền `--severity HIGH \` (`:115`) và `--severity CRITICAL \` (`:116`) vào binary OCaml `opengrep_linux_x86` `v2.2.0`; `[URL]` `Scan_CLI.ml` (`Cmdliner`) chỉ nhận enum phân biệt hoa-thường `'INFO'`, `'WARNING'`, `'ERROR'` và tự ánh xạ rule YAML `CRITICAL`/`HIGH` về `ERROR`; `[CMD]` quét toàn bộ `src/` (loại trừ `*.test.*`, `*.spec.*`) xác nhận chỉ có `liveTokenService.server.ts:28,45` khớp rule mức `ERROR` (`gcm-no-tag-length`), còn `src/app/layout.tsx:54` (`LANGUAGE_BOOTSTRAP_SCRIPT`, khóa AST bởi `SG-01`) và `detect-non-literal-regexp` đều ở mức `WARNING`, và `redis.eval(...)` là lời gọi phương thức `@upstash/redis`. | Gỡ dòng `115-116` và giữ `--error \` + `--severity ERROR \` (`:113-114`) kèm `if: always()` upload SARIF (`:124-131`) xử lý triệt để exit code `2` mà không làm lọt phát hiện `ERROR`/`HIGH`/`CRITICAL` hay báo giả trên `WARNING`.                                                                                                   |
|  2  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/live/liveTokenService.server.ts:23-50` | `[CMD]` `git grep -n -E "createCipher\|createDecipher" src/ scripts/` trả về đúng `5` điểm gọi production (`src/lib/core/encryption.ts:66,139` đã truyền `{ authTagLength: GCM_AUTH_TAG_LENGTH }`, `encryption.ts:168` là CBC legacy, chỉ còn `liveTokenService.server.ts:28,45` thiếu `{ authTagLength }`); `[ADV]` `sealLiveAuthToken()` từ chối `!trimmed` (`:24-26`) nên plaintext luôn `>= 1` byte UTF-8 và `ctHex` hợp lệ luôn có `ctHex.length >= 2` & chẵn, không bao giờ xảy ra ca hợp lệ có `ctHex === ""`.                                                                                                                                                                          | Truyền `{ authTagLength: GCM_TAG_BYTES }` (`16`) ở cả `createCipheriv` và `createDecipheriv` kèm kiểm tra `GCM_HEX_RE` + độ dài chẵn/khác rỗng chặn hoàn toàn `gcm-no-tag-length` (CWE-327 / Node.js `DEP0182`) và hành vi cắt cụt hậu tố phi-hex của `Buffer.from(..., "hex")` mà vẫn giữ tương thích `100%` wire format `24:32:2N`. |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `scripts/verify-security-guards.mjs:864-899`             | `[ADV]` Kiểm thử đối kháng `CI_SEVERITY_FLAG_RE` xác nhận `0` quantifier lồng nhau (`O(N)` mỗi dòng, `0` ReDoS); lớp ký tự phủ định `[^\s\\#'"]+` tách sạch dấu nối dòng `\` trong `--severity ERROR \` lẫn `--severity ERROR\`, đồng thời nhánh `=?(?=\s*(?:\\\|#\|$))` bắt fail-closed cả `--severity \`, `--severity=`, `--severity ""`, `--severity --config`, `--severity CRITICAL`, `--severity=HIGH`, và `--severity error`; `[SRC]` đọc trọn `.github/workflows/ci.yml:1-227` xác nhận không công cụ nào khác dùng cờ `--severity` (`npm audit` dùng `--audit-level=high` tại `:79`, TruffleHog dùng `--results=verified` tại `:71`).                                                  | Chốt chặn `SG-09` dùng `trimmed.matchAll(CI_SEVERITY_FLAG_RE)` chính xác tuyến tính, không có dương tính giả trên các bước YAML khác trong `.github/workflows/ci.yml` và chặn đầy đủ mọi biến thể cờ `--severity` sai hợp đồng Opengrep v2.2.0.                                                                                       |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `scripts/verify-security-guards.test.ts:592-595`         | `[SRC]` `SG-T11` (`scripts/verify-security-guards.test.ts:592-595`) gọi `runSecurityGuards(REPO_ROOT)` -> `checkAllowScriptsIntegrity` (`scripts/verify-security-guards.mjs:1206`) -> `checkCiWorkflowSupplyChain` (`:917`) trực tiếp trên `.github/workflows/ci.yml` của cây thư mục thật; đồng thời `.agents/scripts/code-freeze-guard.js:372-443` (`assessTestIntegrity`) cấm giảm `expect`, cấm `.skip`/`.only`, và cấm tăng khối `try {` trong `*.test.ts`.                                                                                                                                                                                                                               | Kế hoạch đã xếp Bước 1 sửa `.github/workflows/ci.yml` trước khi Bước 3 mở rộng `SG-09` và chạy Vitest, đồng thời thiết kế `NP-M04-2` (`src/lib/features/live/liveTokenService.server.test.ts:193-221`) và `SG-T09` với `0` khối `try {` mới và chỉ cộng thêm strict assertions `.toBe`/`.toEqual`.                                    |
|  5  | `RISK_DISMISSED` | `[MINOR]` | `docs/CHANGELOG.md:1-15`                                 | `[CMD]` `node scripts/verify-docs.mjs --strict-shorthand` đo chính xác `docs/CHANGELOG.md` ở mức `32,610` UTF-8 bytes (`2,389` bytes dưới trần nghiêm ngặt `< 35,000` bytes tại `scripts/verify-docs.mjs:565`, `15` current + `258` legacy = `273` headings).                                                                                                                                                                                                                                                                                                                                                                                                                                  | Giới hạn mục `## 2026-12-31` mới ở mức `<= 950` UTF-8 bytes giữ tổng kích thước `<= 33,560` bytes (`> 1,400` bytes dưới trần `35,000` bytes), an toàn tuyệt đối mà không cần xoay vòng `docs/archive/CHANGELOG-legacy.md`.                                                                                                            |

#### Mental Simulation & Adversarial Summary (`S1..S6`)

- **`S1` (Build, Type-Check, Bundle & Server Boundary)**: `PASS` — `[CMD]` `git grep -n "liveTokenService" src/` xác nhận `src/lib/features/live/liveTokenService.server.ts` chỉ được import bởi `src/app/api/live/token/route.ts:31-33` và các tệp `*.test.ts` (`0` rò rỉ sang client bundle). Đối số thứ 4 `{ authTagLength: GCM_TAG_BYTES }` khớp hoàn toàn chữ ký `CipherGCMOptions` / `DecipherGCMOptions` của `@types/node@^24.10.4` giống `src/lib/core/encryption.ts:66-68,139-141`.
- **`S2` (Lifecycle, Ordering & CI Pipeline)**: `PASS` — `[SRC]` Bước 1 cập nhật `.github/workflows/ci.yml:112-122` trước Bước 3 đảm bảo `SG-T11` (`runSecurityGuards(REPO_ROOT)`) xanh ngay từ lượt chạy đầu tiên. Trên GitHub Actions job `security`, Opengrep v2.2.0 nhận `--error --severity ERROR`, quét xong `src/` với `0` lỗi mức `ERROR` sau Bước 2, xuất `opengrep-sast.sarif`, và bước upload artifact (`if: always()`, `.github/workflows/ci.yml:124-131`) giữ nguyên hành vi lưu trữ SARIF.
- **`S3` (DB / Migration / RLS)**: `N/A` — Không thay đổi schema PostgreSQL, migration SQL, hay chính sách RLS.
- **`S4` (State & Redis Pending Session Compatibility)**: `PASS` — `[SRC]` `src/app/api/live/token/route.ts:111,177` trao đổi metadata khóa tạm Redis qua `sealLiveAuthToken()` / `unsealLiveAuthToken()`. Chuỗi niêm phong `ivHex:tagHex:ctHex` giữ nguyên định dạng hex `24:32:2N` (`12`-byte IV, `16`-byte GCM auth tag), nên các token đã niêm phong hợp lệ trước và sau bản vá giải mã tương thích 100%.
- **`S5` (Security, Crypto Malleability & SAST Defense-in-Depth)**: `PASS` — `[ADV]` Truyền tường minh `{ authTagLength: 16 }` chặn tấn công rút ngắn GCM authentication tag (CWE-327 / `DEP0182` / rule `gcm-no-tag-length`); kiểm tra `GCM_HEX_RE` + độ dài chính xác trên `ivHex`, `tagHex`, `ctHex` trước `Buffer.from(..., "hex")` triệt tiêu kẽ hở cắt cụt ký tự rác phi-hex ở hậu tố chuỗi niêm phong; `SG-09` khóa tĩnh cấu hình `--severity` trong `npm run verify`.
- **`S6` (Governance, Test Integrity & Byte Caps)**: `PASS` — `[CMD]` & `[SRC]` Không chạm `.agents/**` hay `**/AGENTS.md`; `docs/CHANGELOG.md` (`32,610` + `<= 950` `< 35,000` bytes); `0` khối `try {` mới trong `*.test.ts` nên không kích hoạt cảnh báo giả trên `Test Integrity Guard`.

**Kết luận Primary Review**: `0 [BLOCKER]`, `0 [MAJOR]`, `0 [MINOR]` defect (`5` `RISK_DISMISSED`). Chuyển trạng thái sang `Awaiting Critic` để tiến hành lượt **Independent Critic Pass** độc lập không lịch sử hội thoại theo quy trình Tier 2 (`CRITIC_REQUIRED: yes`).

---

### Audit Run 2 (Independent Critic Pass)

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Timestamp**: 2026-12-31
- **Mode**: Fresh Zero-History Independent Critic Pass (`CRITIC_REQUIRED: yes` — chạm `src/lib/features/live/liveTokenService.server.ts`)

CRITIC_VERDICT: DISAGREE_EVIDENCE

- **Automated Pre-Check (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-ci-opengrep-severity-and-gcm-tag-plan.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (src/lib/features/live/liveTokenService.server.ts)`, `INVARIANTS requires/ensures documented in Test Contract`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `PASS` (`76` files scanned, `0` broken links, `0` shorthand/legacy violations, `docs/CHANGELOG.md` = `32,610` UTF-8 bytes `< 35,000`).
  - `npx vitest run src/lib/features/live/liveTokenService.server.test.ts src/app/api/live/token/route.test.ts scripts/verify-security-guards.test.ts --reporter=dot` ➔ `PASS` (`3` test files, `22/22` tests).
  - `git grep -n "createCipher\|createDecipher" src/ scripts/` & `git grep -n -- "--severity" .github/ docs/audits/` ➔ xác nhận độc lập phạm vi `5` điểm gọi cipher production và `2` tệp chứa `--severity HIGH` / `--severity CRITICAL`.
- **Đối chiếu Findings trước đó**:
  - `Audit Run 1` kết luận `0` `DEFECT` (`5` `RISK_DISMISSED`). Qua kiểm thử đối kháng độc lập (`[ADV]`) trên máy trạng thái `RegExp` của `CI_SEVERITY_FLAG_RE`, lượt Critic bác bỏ bằng chứng `RISK_DISMISSED #3` của `Audit Run 1` (`CHƯA SỬA` — phát hiện `1 [MAJOR]` fail-open vi phạm trực tiếp `Invariant 2` tại `scripts/verify-security-guards.mjs:864-899` và `1 [MINOR]` nguy cơ flaky test `1/16` khi lật nibble ngẫu nhiên trong `NP-M04-2`). Các mục `#1`, `#2`, `#4`, `#5` của `Audit Run 1` được xác nhận hợp lệ.

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                     | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :-: | :--------------- | :-------: | :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `DEFECT`         | `[MAJOR]` | `scripts/verify-security-guards.mjs:864-899`                    | `[ADV]` Truy vết NFA của `CI_SEVERITY_FLAG_RE` trong Mục 6.C cho thấy `3` kịch bản fail-open (`0` match hoặc khớp sai tiền tố -> `errors = []`, `exitCode === 0`) vi phạm trực tiếp `Invariant 2` (`ensures` tại Mục 8) và bác bỏ khẳng định fail-closed của `Audit Run 1 #3`: **(a)** Cờ rỗng `--severity=` nằm giữa dòng trước tham số khác (`/tmp/opengrep scan --error --severity= src/` hoặc `--severity= --config ...`): nhánh 1 khớp `=` rồi trượt trên khoảng trắng `' '`, nhánh 2 `=?(?=\s*(?:\\\|#\|$))` trượt lookahead vì sau khoảng trắng là `src/` thay vì `\`/`#`/EOL -> trả về **`0` matches**; **(b)** Ghép chuỗi shell sau dấu nháy (`/tmp/opengrep scan --severity="ERROR"CRITICAL src/` hoặc `--severity 'INFO'HIGH`): `"([^"]*)"` dừng ngay sau dấu `"` đóng mà thiếu ranh giới kết thúc `(?=$\|[\s\\#])`, trích xuất `sevMatch[1] === "ERROR"` thuộc `OPENGREP_ALLOWED_SEVERITIES` -> **lọt qua `SG-09` với `0` lỗi** dù POSIX shell ghép thành `--severity=ERRORCRITICAL` làm vỡ Opengrep v2.2.0 với exit code `2`; **(c)** Dấu nháy mở chưa đóng (`/tmp/opengrep scan --severity "CRITICAL`) -> trượt cả 2 nhánh, trả về **`0` matches**; ngoài ra dòng lệnh hợp lệ có comment cuối dòng `# ... --severity CRITICAL` chưa được cắt phần comment không bọc nháy trước khi quét. | Tách kiểm tra trong `checkCiWorkflowSupplyChain` thành 2 bước tuyến tính `O(N)` không hoàn lui: (1) cắt phần comment `#` cuối dòng nằm ngoài nháy đơn/kép, sau đó tìm **mọi** token cờ độc lập bằng `CI_SEVERITY_TOKEN_RE = /(?<![\w-])--severity(?=$\|[\s=\\#'"])/g`; (2) trên phần chuỗi ngay sau `--severity`, bắt buộc khớp `CI_SEVERITY_ARG_RE = /^(?:=\|\s+)(?:"([^"\\]*)"\|'([^']*)'\|([^\s\\#'"]+))(?=$\|[\s\\#])/` và giá trị trích xuất phải thuộc `OPENGREP_ALLOWED_SEVERITIES` (nếu `!argMatch` hoặc ngoài tập `INFO \| WARNING \| ERROR` thì đẩy lỗi `SG-09`); đồng thời bổ sung negative probes cho `--severity= src/` và `--severity="ERROR"CRITICAL src/` vào `SG-T09` (`scripts/verify-security-guards.test.ts:508-561`). |
|  2  | `DEFECT`         | `[MINOR]` | `src/lib/features/live/liveTokenService.server.test.ts:193-222` | `[SRC]` `sealLiveAuthToken()` (`src/lib/features/live/liveTokenService.server.ts:27`) sinh `iv = crypto.randomBytes(GCM_IV_BYTES)` ngẫu nhiên ở mỗi lần chạy; `[ADV]` trong ca `NP-M04-2` `(b), (c), (d)` ("lật nibble đầu của `tagHex`/`ivHex`/`ctHex`"), nếu thay nibble đầu bằng một ký tự cố định mà không đối chiếu ký tự hiện tại thì mỗi phép thử có xác suất `1/16` (`6.25%`, tổng hợp `3` thành phần là `1 - (15/16)^3 = 17.58%`) trùng đúng nibble gốc và làm test đỏ ngẫu nhiên.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Ghi rõ trong đặc tả `NP-M04-2` hàm đảo nibble tất định `const flipFirstHex = (hex: string) => (hex[0]?.toLowerCase() === "a" ? "b" : "a") + hex.slice(1)` (vẫn giữ `0` khối `try {` và chỉ tăng strict `.toBeUndefined()` theo ràng buộc `.agents/scripts/code-freeze-guard.js:372-443`).                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `.github/workflows/ci.yml:106-131`                              | `[SRC]` `.github/workflows/ci.yml:112-122` hiện truyền `--severity HIGH \` (`:115`) và `--severity CRITICAL \` (`:116`); `[URL]` CLI OCaml `Scan_CLI.ml` của Opengrep `v2.2.0` (`Cmdliner`) chỉ chấp nhận `'INFO' \| 'WARNING' \| 'ERROR'` cho `--severity` (thoát mã `2` với `invalid value 'CRITICAL', expected one of 'INFO', 'WARNING' or 'ERROR'`) trong khi rule YAML `severity: CRITICAL`/`HIGH` được ánh xạ nội bộ về nhóm `ERROR`; `[CMD]` quét toàn bộ sinks trên `src/` (`createHash`, `rejectUnauthorized`, `eval(`, `vm.`, `execSync`, `dangerouslySetInnerHTML`, `createCipheriv`/`createDecipheriv`) xác nhận sau khi vá `liveTokenService.server.ts:28,45` không còn phát hiện mức `ERROR` nào khác trên `src/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Xóa dòng `115-116` và giữ `--error \` + `--severity ERROR \` (`:113-114`) kèm `if: always()` upload SARIF (`:124-131`) và đồng bộ `docs/audits/2026-12-30/08-supply-chain-cicd.md:25` là chính xác.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/live/liveTokenService.server.ts:14-50`        | `[SRC]` Đối chiếu `src/lib/features/live/liveTokenService.server.ts:23-50` với `src/lib/core/encryption.ts:66-68,121-141` và `src/app/api/live/token/route.ts:111,177`; `[URL]` rule `javascript.node-crypto.security.gcm-no-tag-length` (`severity: ERROR`, CWE-327) và Node.js 24 `DEP0182` yêu cầu truyền `{ authTagLength: 16 }` vào `createDecipheriv` cho `aes-256-gcm`; `[ADV]` kiểm tra `GCM_HEX_RE = /^[0-9a-fA-F]+$/` + độ dài `24`/`32`/chẵn khác `0` trước `Buffer.from(..., "hex")` triệt tiêu hành vi cắt cụt hậu tố phi-hex mà không đổi wire format `ivHex:tagHex:ctHex`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Thiết kế mã hóa/giải mã AES-256-GCM trong Mục 6.B an toàn về mật mã, giữ nguyên chữ ký hàm và tương thích ngược `100%` với dữ liệu phiên tạm Redis `live:pending:<userId>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
|  5  | `RISK_DISMISSED` | `[MINOR]` | `scripts/verify-security-guards.test.ts:592-595`                | `[SRC]` `SG-T11` (`scripts/verify-security-guards.test.ts:592-595`) gọi `runSecurityGuards(REPO_ROOT)` quét `.github/workflows/ci.yml` thật; Mục 5 đã khai báo đầy đủ `8 [MODIFY]` tệp khớp toàn bộ phạm vi sửa đổi; `[CMD]` `docs/CHANGELOG.md` (`docs/CHANGELOG.md:1-15`) hiện ở `32,610` UTF-8 bytes (`2,389` bytes dưới ngưỡng `< 35,000` bytes tại `scripts/verify-docs.mjs:565`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Thứ tự Bước 1 trước Bước 3 đảm bảo `SG-T11` không gãy trên `REPO_ROOT`, phạm vi `Plan Scope Guard` khớp `100%`, và mục `CHANGELOG` `<= 950` bytes giữ tổng dung lượng `<= 33,560 < 35,000` bytes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

#### Mental Simulation & Adversarial Summary (`S1..S6`)

- **`S1` (Build, Type-Check, Bundle & Server Boundary)**: `PASS` — `[CMD]` `git grep -n "liveTokenService" src/ tests/ scripts/` xác nhận `src/lib/features/live/liveTokenService.server.ts` chỉ được import tại `src/app/api/live/token/route.ts:31-33` và `2` tệp test (`0` rò rỉ client bundle, tuân thủ `AF-02`/`AF-04`).
- **`S2` (Lifecycle, Ordering & CI Pipeline)**: `PASS` — `[SRC]` Bước 1 sửa `.github/workflows/ci.yml:112-122` trước Bước 3 giữ `SG-T11` (`scripts/verify-security-guards.test.ts:592-595`) xanh trên `REPO_ROOT`; bước upload SARIF (`if: always()`, `.github/workflows/ci.yml:124-131`) không đổi.
- **`S3` (DB / Migration / RLS)**: `N/A` — Không chạm schema PostgreSQL, migration SQL, hay chính sách RLS.
- **`S4` (State & Redis Pending Session Compatibility)**: `PASS` — `[SRC]` `src/app/api/live/token/route.ts:111,177` dùng cùng định dạng hex `24:32:2N`, tương thích hai chiều với token hợp lệ đang lưu ngắn hạn trên Redis.
- **`S5` (Security, Crypto Malleability & SAST Defense-in-Depth)**: `FAIL ([MAJOR] — Finding #1)` — `[ADV]` Phần mật mã GCM (`{ authTagLength: GCM_TAG_BYTES }` + `GCM_HEX_RE`) đạt chuẩn, nhưng regex `CI_SEVERITY_FLAG_RE` trong Mục 6.C để lọt fail-open các dạng `--severity= src/`, `--severity="ERROR"CRITICAL src/`, và `--severity "CRITICAL`, vi phạm hợp đồng `Invariant 2` (`ensures`) của chốt chặn `SG-09`.
- **`S6` (Governance, Test Integrity & Byte Caps)**: `PASS` — `[CMD]` & `[SRC]` `docs/CHANGELOG.md` (`32,610` + `<= 950` `< 35,000` bytes); `0` khối `try {` mới và chỉ cộng thêm strict assertions trong `*.test.ts` (`.agents/scripts/code-freeze-guard.js:372-443`).

**Kết luận Independent Critic Pass**: Phát hiện `1 [MAJOR]` (`Finding #1` — `CI_SEVERITY_FLAG_RE` fail-open vi phạm `Invariant 2`) và `1 [MINOR]` (`Finding #2` — cần đảo nibble tất định trong `NP-M04-2`). Yêu cầu `@planner` cập nhật Mục 6.C, Bước 2–3, và `SG-T09`/`NP-M04-2` sang Revision 2.

---

### Audit Run 3

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High)]`)
- **Timestamp**: 2026-12-31
- **Mode**: Primary Architecture Re-Review trên `Revision: 2` (`CRITIC_REQUIRED: yes` — chạm `src/lib/features/live/liveTokenService.server.ts`)
- **Automated Pre-Check (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-ci-opengrep-severity-and-gcm-tag-plan.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (src/lib/features/live/liveTokenService.server.ts)`, `INVARIANTS requires/ensures documented in Test Contract`.
- **Đối chiếu Findings trước đó (`Audit Run 2`)**:
  1. **`Audit Run 2 — Finding #1` (`[MAJOR]`, `scripts/verify-security-guards.mjs:864-899`)**: **`ĐÃ SỬA`** — `@planner` đã thay regex đơn bước bằng bộ quét 2 bước tuyến tính `O(N)` fail-closed trong Mục 6.C, Bước 3.1–3.2, `Invariant 2`, và bảng `SG-T09`: (1) `stripUnquotedInlineComment(line)` theo dõi trạng thái nháy đơn/kép và ký tự thoát `\` ngoài `'...'`, chỉ cắt `#` không bọc nháy khi ở đầu dòng hoặc đứng ngay sau khoảng trắng (giữ nguyên `#` dính giữa từ kiểu `--severity=ERROR#CRITICAL`); (2) `CI_SEVERITY_TOKEN_RE = /(?<![\w-])--severity(?=$|[\s=\\#'"])/g` bắt mọi token cờ độc lập, sau đó bắt buộc phần đuôi khớp `CI_SEVERITY_ARG_RE = /^(?:=|\s+)(?:"([^"\\]*)"|'([^']*)'|([^\s\\#'"]+))(?=$|[\s\\])/` (không chứa `#` trong lookahead kết thúc) và giá trị thuộc `OPENGREP_ALLOWED_SEVERITIES`. Toàn bộ các biến thể đối kháng (`--severity= src/`, `--severity="ERROR"CRITICAL src/`, `--severity 'INFO'HIGH`, `--severity "CRITICAL`, `--severity=ERROR#CRITICAL`, `--severity\`, `--severity=\`, `--severity="ERROR\"CRITICAL"`, `"--severity=CRITICAL"`) đều trả `!argMatch` hoặc giá trị ngoài tập cho phép và đẩy lỗi `SG-09`.
  2. **`Audit Run 2 — Finding #2` (`[MINOR]`, `src/lib/features/live/liveTokenService.server.test.ts:193-222`)**: **`ĐÃ SỬA`** — `@planner` đã chuẩn hóa hàm đảo nibble tất định `const flipFirstHex = (hex: string): string => (hex[0]?.toLowerCase() === "a" ? "b" : "a") + hex.slice(1)` trong Bước 2.2, bảng `NP-M04-2`, và Mục 10 #3, đảm bảo `100%` byte đầu sau `Buffer.from(..., "hex")` khác giá trị gốc (`0%` xác suất trùng ngẫu nhiên) trong khi giữ nguyên độ dài chẵn và ký tự thuộc `[0-9a-fA-F]` để chạm tới xác thực mật mã `decipher.final()` với `0` khối `try {` mới.

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                     | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Lý do                                                                                                                                                                                        |
| :-: | :--------------- | :-------: | :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` | `[MINOR]` | `scripts/verify-security-guards.mjs:864-899`                    | `[ADV]` Kiểm thử đối kháng bộ quét 2 bước (`stripUnquotedInlineComment` + `CI_SEVERITY_TOKEN_RE` + `CI_SEVERITY_ARG_RE`) trên `12` biên giới từ vựng POSIX `sh` / YAML: (a) dấu nối dòng hợp lệ `--severity ERROR \` và `--severity ERROR\` đều khớp `argMatch[3] === "ERROR"`; (b) inline comment hợp lệ `--severity ERROR # --severity CRITICAL` được cắt tại `#` có khoảng trắng dẫn đầu trước khi quét; (c) mọi biến thể fail-open cũ và biến thể lách mới (`--severity= src/`, `--severity="ERROR"CRITICAL src/`, `--severity "CRITICAL # comment`, `--severity=ERROR#CRITICAL`, `--severity\`, `--severity=\`, `--severity="ERROR\"CRITICAL"`, `"--severity" CRITICAL`) đều khiến `CI_SEVERITY_ARG_RE.exec(tail)` trả `null` và lập tức đẩy lỗi `SG-09` với độ phức tạp `O(N)` (`0` quantifier lồng nhau). | Thiết kế Mục 6.C trong `Revision 2` thỏa mãn trọn vẹn hợp đồng fail-closed của `Invariant 2` và không sinh dương tính giả trên `.github/workflows/ci.yml:1-227`.                             |
|  2  | `RISK_DISMISSED` | `[MINOR]` | `scripts/verify-security-guards.test.ts:508-561`                | `[SRC]` Đối chiếu `SG-T09` (`scripts/verify-security-guards.test.ts:375-561`), `SG-T11` (`:592-595`), và `assessTestIntegrity` (`.agents/scripts/code-freeze-guard.js:372-443`): `SG-T09` bổ sung đủ `7` negative probes `(a)–(g)` và `1` positive probe `(h)` có inline comment `# --severity CRITICAL` bằng strict `.toEqual(["SG-09"])` / `.toEqual([])`, `0` khối `try {` mới, và Bước 1 sửa `.github/workflows/ci.yml` trước khi Bước 3 chạy `SG-T11` trên `REPO_ROOT`.                                                                                                                                                                                                                                                                                                                                     | Độ phủ kiểm thử co-located của `SG-09` khóa chặt toàn bộ các nhánh hỏng đã nêu trong `Audit Run 2` mà không vi phạm `Test Integrity Guard`.                                                  |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/live/liveTokenService.server.test.ts:193-222` | `[ADV]` Với mọi chuỗi hex hợp lệ khác rỗng từ `sealLiveAuthToken()`, `flipFirstHex(hex)` bảo toàn chính xác `hex.length` (`24`, `32`, `2N`) và tập ký tự `[0-9a-fA-F]` nhưng luôn đổi nibble cao của byte thứ nhất (`"a"/"A" -> "b"`, mọi ký tự hex khác `-> "a"`), nên `Buffer.from(flipFirstHex(hex), "hex")[0] !== Buffer.from(hex, "hex")[0]` với xác suất `100%`; đồng thời dùng toán tử 3 ngôi + `.toBeUndefined()` (`0` khối `try {`, không giảm `.toBe`/`.toEqual` sẵn có theo `.agents/scripts/code-freeze-guard.js:424-441`).                                                                                                                                                                                                                                                                          | Triệt tiêu hoàn toàn nguy cơ flaky `1/16` trong `NP-M04-2` đồng thời đảm bảo luồng giải mã thực sự kiểm chứng lỗi xác thực GCM tại `decipher.final()` thay vì chỉ dừng ở bước lọc regex hex. |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/live/liveTokenService.server.ts:14-50`        | `[SRC]` `src/lib/features/live/liveTokenService.server.ts:28,45` truyền `{ authTagLength: GCM_TAG_BYTES }` (`16`) đồng bộ 1:1 với `src/lib/core/encryption.ts:66-68,139-141` và kiểm tra `GCM_HEX_RE` + độ dài trước `Buffer.from(..., "hex")` mà không đổi chữ ký hàm hay wire format `24:32:2N` tại `src/app/api/live/token/route.ts:111,177`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Khắc phục triệt để phát hiện SAST mức `ERROR` (`gcm-no-tag-length`, CWE-327 / `DEP0182`) và kẽ hở cắt cụt hậu tố phi-hex của `Buffer.from`.                                                  |
|  5  | `RISK_DISMISSED` | `[MINOR]` | `.github/workflows/ci.yml:106-131`                              | `[SRC]` Xóa `--severity HIGH \` (`:115`) và `--severity CRITICAL \` (`:116`), giữ `--error \` + `--severity ERROR \` (`:113-114`) và `if: always()` upload SARIF (`:124-131`), đồng bộ `docs/audits/2026-12-30/08-supply-chain-cicd.md:25` và giữ `docs/CHANGELOG.md:1-15` ở `32,610 + <= 950 < 35,000` UTF-8 bytes (`scripts/verify-docs.mjs:565`).                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Khớp chính xác CLI enum `'INFO' \| 'WARNING' \| 'ERROR'` của Opengrep v2.2.0 (`Cmdliner`) và ngân sách tài liệu của dự án.                                                                   |

#### Mental Simulation & Adversarial Summary (`S1..S6`)

- **`S1` (Build, Type-Check, Bundle & Server Boundary)**: `PASS` — `[SRC]` & `[CMD]` `src/lib/features/live/liveTokenService.server.ts` giữ nguyên ranh giới `*.server.ts` (chỉ import tại `src/app/api/live/token/route.ts:31-33` và `2` tệp `*.test.ts`), kiểu `CipherGCMOptions` / `DecipherGCMOptions` tương thích `@types/node@^24.10.4`, và JSDoc `@ts-check` hợp lệ trong `scripts/verify-security-guards.mjs`.
- **`S2` (Lifecycle, Ordering & CI Pipeline)**: `PASS` — `[SRC]` Bước 1 cập nhật `.github/workflows/ci.yml:112-122` trước Bước 3 đảm bảo `SG-T11` (`runSecurityGuards(REPO_ROOT)`) xanh tức thì; Opengrep v2.2.0 trên GitHub Actions chạy với `--error --severity ERROR` không còn thoát sớm với mã `2`.
- **`S3` (DB / Migration / RLS)**: `N/A` — Không thay đổi cơ sở dữ liệu PostgreSQL, migration SQL, hay RLS.
- **`S4` (State & Redis Pending Session Compatibility)**: `PASS` — `[SRC]` Wire format `ivHex:tagHex:ctHex` (`24:32:2N`) trên khóa tạm Redis tại `src/app/api/live/token/route.ts:111,177` không thay đổi.
- **`S5` (Security, Crypto Malleability & SAST Defense-in-Depth)**: `PASS` — `[ADV]` `{ authTagLength: 16 }` + `GCM_HEX_RE` khóa chặt xác thực GCM 128-bit và định dạng hex chính tắc; bộ quét 2 bước `stripUnquotedInlineComment` + `CI_SEVERITY_TOKEN_RE` + `CI_SEVERITY_ARG_RE` trong `SG-09` đóng kín toàn bộ các nhánh fail-open với độ phức tạp tuyến tính `O(N)`.
- **`S6` (Governance, Test Integrity & Byte Caps)**: `PASS` — `[SRC]` & `[CMD]` Toàn bộ `8 [MODIFY]` tệp được khai báo khớp `Plan Scope Guard`; `0` khối `try {` mới trong `*.test.ts` (`assessTestIntegrity` sạch `0` tín hiệu); `docs/CHANGELOG.md` giữ dưới `33,560 < 35,000` UTF-8 bytes.

**Kết luận Primary Re-Review (`Audit Run 3`)**: Toàn bộ `2/2` findings từ `Audit Run 2` (`1 [MAJOR]`, `1 [MINOR]`) đã **`ĐÃ SỬA`** triệt để; hiện còn `0 [BLOCKER]`, `0 [MAJOR]`, `0 [MINOR]` defect (`5` `RISK_DISMISSED`). Chuyển trạng thái sang `Awaiting Critic` để thực hiện lượt **Independent Critic Pass** xác nhận độc lập trên `Revision 2`.

---

### Audit Run 4 (Independent Critic Pass)

- **Reviewer**: Subagent `@reviewer` (`[REVIEWER_MODEL: Gemini 4 Neon (High) (critic)]`)
- **Timestamp**: 2026-12-31
- **Mode**: Fresh Zero-History Independent Critic Pass trên `Revision: 2` (`CRITIC_REQUIRED: yes` — chạm `src/lib/features/live/liveTokenService.server.ts`)

CRITIC_VERDICT: AGREE

- **Automated Pre-Check (`[CMD]`)**:
  - `node scripts/verify-plan.mjs docs/plans/active/2026-12-31-fix-ci-opengrep-severity-and-gcm-tag-plan.md` ➔ `VERIFY_PLAN: PASS (0 failures, 0 warnings)`, `SECTIONS 7/7`, `CRITIC_REQUIRED yes (src/lib/features/live/liveTokenService.server.ts)`, `INVARIANTS requires/ensures documented in Test Contract`, `CRITIC_FLOOR 5 findings with valid file:line`.
  - `node scripts/verify-docs.mjs --strict-shorthand` ➔ `PASS` (`76` files scanned, `0` broken links, `0` legacy/shorthand violations, `docs/CHANGELOG.md` = `32,610` UTF-8 bytes `< 35,000`).
  - `npx vitest run src/lib/features/live/liveTokenService.server.test.ts src/app/api/live/token/route.test.ts scripts/verify-security-guards.test.ts --reporter=dot` ➔ `PASS` (`3` test files, `22/22` tests).
  - `git grep` độc lập trên `src/`, `scripts/`, `tests/`, `.github/`, và `docs/` ➔ xác nhận `5` điểm gọi `createCipheriv`/`createDecipheriv` production, `0` rule SAST mức `ERROR` nào khác trên `src/` ngoài `liveTokenService.server.ts:28,45`, và phạm vi `--severity` khớp đúng kế hoạch.
- **Đối chiếu Findings trước đó (`Audit Run 2`)**:
  1. **`Audit Run 2 — Finding #1` (`[MAJOR]`, `scripts/verify-security-guards.mjs:864-899`)**: **`ĐÃ SỬA`** — Kiểm chứng độc lập máy trạng thái của `stripUnquotedInlineComment` + `CI_SEVERITY_TOKEN_RE` + `CI_SEVERITY_ARG_RE` xác nhận độ phức tạp tuyến tính `O(N)` (`0` quantifier lồng nhau, sạch `no-useless-escape` của `js.configs.recommended` tại `eslint.config.mjs:9` và `// @ts-check` tại `scripts/verify-security-guards.mjs:1`) và chặn fail-closed toàn bộ các ca `--severity CRITICAL`, `--severity=HIGH`, `--severity error`, `--severity \`, `--severity= src/`, `--severity="ERROR"CRITICAL src/`, `--severity "CRITICAL`, `--severity ""`, `--severity --config`, `--severity --severity ERROR`, và `--severity=ERROR#CRITICAL`.
  2. **`Audit Run 2 — Finding #2` (`[MINOR]`, `src/lib/features/live/liveTokenService.server.test.ts:193-222`)**: **`ĐÃ SỬA`** — Hàm `flipFirstHex` đổi tất định nibble cao của byte đầu (`0%` xác suất trùng với `crypto.randomBytes(12)`), giữ nguyên độ dài chẵn và ký tự `[0-9a-fA-F]` để kiểm chứng trực tiếp lỗi xác thực tag tại `decipher.final()` với `0` khối `try {` mới.

#### Critic Findings

|  #  | Loại             |    Mức    | `file:line`                                                     | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Lý do                                                                                                                                                                                                                                                        |
| :-: | :--------------- | :-------: | :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|  1  | `RISK_DISMISSED` | `[MINOR]` | `.github/workflows/ci.yml:110-124`                              | `[SRC]` `.github/workflows/ci.yml:112-122` truyền `--severity HIGH \` (`:115`) và `--severity CRITICAL \` (`:116`) vào `opengrep_linux_x86` `v2.2.0`; `[URL]` `Scan_CLI.ml` của Opengrep `v2.2.0` không có cờ ngắn `-s` và chỉ chấp nhận `'INFO' \| 'WARNING' \| 'ERROR'` cho `--severity` (ánh xạ nội bộ rule YAML `CRITICAL`/`HIGH` về `ERROR`); `[CMD]` quét toàn bộ sinks bảo mật trên `src/` (loại trừ `*.test.*`, `*.spec.*`) xác nhận mọi `createHash` đều dùng `"sha256"`, `ssrfGuard.server.ts:488,649` đặt `rejectUnauthorized: true`, `src/lib/core/encryption.ts:168` (`aes-256-cbc`) không thuộc rule `ecb-cipher`/`gcm-no-tag-length`, và chỉ `liveTokenService.server.ts:28,45` kích hoạt rule `ERROR`. | Gỡ dòng `115-116`, giữ `--error \` + `--severity ERROR \` (`:113-114`) kèm `if: always()` upload SARIF (`:124-131`) và đồng bộ `docs/audits/2026-12-30/08-supply-chain-cicd.md:25` xử lý dứt điểm exit code `2` và đảm bảo lượt quét SAST kế tiếp xanh sạch. |
|  2  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/live/liveTokenService.server.ts:14-52`        | `[SRC]` Đối chiếu `src/lib/features/live/liveTokenService.server.ts:23-50` với `src/lib/core/encryption.ts:66-68,121-141` và `src/app/api/live/token/route.ts:31-32,111,177`; `[ADV]` trước bản vá, `Buffer.from(ctHex + "zz", "hex")` âm thầm cắt bỏ `"zz"` và vẫn giải mã thành công chuỗi `sealed + "zz"`; kiểm tra `!ivHex \|\| !tagHex \|\| !ctHex` + độ dài `24`/`32`/chẵn + `GCM_HEX_RE = /^[0-9a-fA-F]+$/` trước `Buffer.from` cùng `{ authTagLength: GCM_TAG_BYTES }` (`16`) trên cả `createCipheriv` (`:28`) và `createDecipheriv` (`:45`) khóa kín cả CWE-327 / Node.js `DEP0182` lẫn tính dễ uốn hậu tố phi-hex.                                                                                           | Bảo toàn nguyên vẹn chữ ký hàm `(rawToken: string) => string \| undefined` / `(sealed?: string) => string \| undefined` và định dạng hex `24:32:2N` trên Redis `live:pending:<userId>`, đồng thời đáp ứng rule `gcm-no-tag-length`.                          |
|  3  | `RISK_DISMISSED` | `[MINOR]` | `src/lib/features/live/liveTokenService.server.test.ts:190-222` | `[ADV]` & `[SRC]` Đối chiếu `NP-M04-2` với `assessTestIntegrity` (`.agents/scripts/code-freeze-guard.js:372-443`): `flipFirstHex` bảo đảm `Buffer.from(flipFirstHex(hex), "hex")[0] !== Buffer.from(hex, "hex")[0]` với xác suất `100%` trên `tagHex`/`ivHex`/`ctHex`; biến thể `${ctHex}zz` có độ dài chẵn nên kiểm chứng trực tiếp nhánh `!GCM_HEX_RE.test(ctHex)`; toàn bộ assertions chỉ cộng thêm strict matchers với `0` khối `try {` mới và `0` `.skip`/`.only`.                                                                                                                                                                                                                                                | Kiểm thử đơn vị co-located tất định `100%`, bao phủ cả xác thực tag mật mã `128`-bit lẫn kiểm tra phong bì hex và tuân thủ tuyệt đối `Test Integrity Guard`.                                                                                                 |
|  4  | `RISK_DISMISSED` | `[MINOR]` | `scripts/verify-security-guards.mjs:845-905`                    | `[ADV]` Truy vết từng bước `stripUnquotedInlineComment` + `CI_SEVERITY_TOKEN_RE` + `CI_SEVERITY_ARG_RE` trên `16` kịch bản đối kháng: gồm `--severity CRITICAL`, `--severity=HIGH`, `--severity error`, `--severity \`, `--severity= src/`, `--severity="ERROR"CRITICAL src/`, `--severity "CRITICAL`, `--severity=ERROR#CRITICAL`, `--severity ""`, `--severity ''`, `--severity --severity ERROR`, `--severity --config`, `--severity $SEV`, `["--severity", "CRITICAL"]`, và dòng nối `\` cuối dòng (`idx += 1` thoát vòng lặp an toàn không trượt chỉ số), đối chiếu với dòng hợp lệ có `# inline comment` và toàn bộ `.github/workflows/ci.yml:1-227`.                                                            | Bộ quét 2 bước `O(N)` trong `checkCiWorkflowSupplyChain` fail-closed trên mọi biến thể cờ `--severity` sai quy cách, không có ReDoS, không sinh dương tính giả trên comment hợp lệ, và vượt qua cả `// @ts-check` lẫn ESLint `js.configs.recommended`.       |
|  5  | `RISK_DISMISSED` | `[MINOR]` | `scripts/verify-security-guards.test.ts:508-595`                | `[SRC]` & `[CMD]` Đối chiếu `SG-T09` (`:508-561`), `SG-T11` (`:592-595`), `extractDeclaredFilesByTag` (`.agents/scripts/plan-scope.js:301-365`), `scripts/verify-docs.mjs:565`, và `git grep -n -- "--severity" docs/`: Bước 1 sửa `.github/workflows/ci.yml` trước Bước 3 đảm bảo `SG-T11` (`runSecurityGuards(REPO_ROOT)`) xanh ngay lập tức; toàn bộ `8 [MODIFY]` tệp khớp `1:1` với các bước thực thi (`docs/security.md:243` và `docs/CHANGELOG.md:29` là hồ sơ lịch sử đợt D7/D8 đã nêu rõ trong Out of Scope Mục 1); `docs/CHANGELOG.md` (`32,610` + `<= 950` `<= 33,560 < 35,000` bytes).                                                                                                                      | Thứ tự thực thi, phạm vi `Plan Scope Guard`, độ phủ `SG-T09`/`SG-T11`, và ngân sách byte của `docs/CHANGELOG.md` đều nhất quán và không có rủi ro chặn cổng `npm run verify`.                                                                                |

#### Mental Simulation & Adversarial Summary (`S1..S6`)

- **`S1` (Build, Type-Check, Bundle & Server Boundary)**: `PASS` — `[CMD]` & `[SRC]` `src/lib/features/live/liveTokenService.server.ts` chỉ được import bởi `src/app/api/live/token/route.ts:31-32` và `2` tệp `*.test.ts` (`0` rò rỉ client bundle, đạt `AF-02`/`AF-04`); `{ authTagLength: GCM_TAG_BYTES }` tương thích `@types/node@^24.10.4`; mã mới trong `scripts/verify-security-guards.mjs` đạt `// @ts-check` và ESLint `js.configs.recommended`.
- **`S2` (Lifecycle, Ordering & CI Pipeline)**: `PASS` — `[SRC]` Bước 1 sửa `.github/workflows/ci.yml:112-122` trước Bước 3 giúp `SG-T11` (`scripts/verify-security-guards.test.ts:592-595`) xanh ngay trên `REPO_ROOT`; trên GitHub Actions, Opengrep v2.2.0 nhận `--error --severity ERROR`, quét `src/` không còn lỗi `gcm-no-tag-length`, và bước upload SARIF (`if: always()`, `.github/workflows/ci.yml:124-131`) giữ nguyên.
- **`S3` (DB / Migration / RLS)**: `N/A` — Không thay đổi bảng PostgreSQL, migration SQL, hay chính sách RLS.
- **`S4` (State & Redis Pending Session Compatibility)**: `PASS` — `[SRC]` Định dạng wire `ivHex:tagHex:ctHex` (`24:32:2N`) trao đổi qua `src/app/api/live/token/route.ts:111,177` giữ nguyên 100% tương thích hai chiều cho các phiên tạm trên Redis.
- **`S5` (Security, Crypto Malleability & SAST Defense-in-Depth)**: `PASS` — `[ADV]` `{ authTagLength: 16 }` + `GCM_HEX_RE` + kiểm tra độ dài chính xác ngăn chặn cả tấn công rút ngắn GCM tag (CWE-327 / `DEP0182`) lẫn hành vi cắt cụt hậu tố phi-hex của `Buffer.from(..., "hex")`; bộ quét 2 bước `SG-09` khóa tĩnh cấu hình `--severity` theo cơ chế fail-closed tuyến tính `O(N)`.
- **`S6` (Governance, Test Integrity & Byte Caps)**: `PASS` — `[CMD]` & `[SRC]` Khai báo đủ `8 [MODIFY]` tệp trong Mục 5; `0` khối `try {` mới và chỉ tăng strict assertions trong `*.test.ts` (`.agents/scripts/code-freeze-guard.js:372-443`); `docs/CHANGELOG.md` duy trì ở `<= 33,560 < 35,000` UTF-8 bytes (`scripts/verify-docs.mjs:565`).

**Kết luận Independent Critic Pass (`Audit Run 4`)**: `0 [BLOCKER]`, `0 [MAJOR]`, `0 [MINOR]` defect (`5` `RISK_DISMISSED`); xác nhận độc lập `CRITIC_VERDICT: AGREE` và phê duyệt kế hoạch `Revision: 2` để chuyển sang thực thi.

[PLAN_APPROVED]
