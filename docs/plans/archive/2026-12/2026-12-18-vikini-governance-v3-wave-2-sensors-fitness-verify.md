# Implementation Plan: Vikini Governance V3 — Wave 2 (Deterministic Feedback Loops, Architecture Fitness Tests & `verify-docs` Integration)

- **Date**: 2026-12-18
- **Author**: Subagent @planner ([PLANNER_MODEL: Gemini 4 (inherit)])
- **Status**: Completed
- **Revision**: 2
- **Target Surface**: `.agents/hooks.json`, `.agents/scripts/hooks/*`, `tests/architecture/*`, `package.json`, `.github/workflows/ci.yml`, `docs/CHANGELOG.md`

---

## Technical Plan

### 1. Mục Tiêu (Goal) & Out of Scope (What We're NOT Doing)

#### Goal

Thiết lập vòng phản hồi tất định (Deterministic Feedback Loops) thuần **Google Antigravity 2.0** cho dự án Vikini nhằm rút ngắn thời gian phát hiện lỗi ngay tại thời điểm sửa file, chặn việc kết thúc phiên khi `src/**` chưa được kiểm chứng, khóa cứng 4 bất biến ranh giới kiến trúc bằng Architecture Fitness Tests, và đưa `scripts/verify-docs.mjs` vào `npm run verify` cùng CI:

1. **Hook `SessionStart`** (`.agents/scripts/hooks/session-start.js`): Đọc nhẹ (`<= 4KB`/file) để nhắc ngắn gọn (`<= 5` dòng, `< 100` tokens) các kế hoạch đang mở trong `docs/plans/active/` (fallback root `docs/plans/YYYY-MM-DD-*.md`), cảnh báo khi plan `Approved` cũ hơn 3 ngày chưa đóng `Completed`.
2. **Hook `PostToolUse`** (`.agents/scripts/hooks/post-tool-use.js`): Theo dõi trạng thái chỉnh sửa `src/**` vào `<artifactDirectoryPath>/scratch/.verify_state.json` (tuyệt đối không ghi vào repo); chạy Fast Sensor (DLP Hardcoded Secrets trên mọi `src/**` non-test; Dead shadcn classes, `console.log(`, và explicit `any` dùng AST `ts.createSourceFile` lazy-loaded + tái sử dụng `findDeadShadcnClasses` từ `scripts/vikini-design-lint.mjs:73-76`, tôn trọng `eslint-disable no-console`); tự động xóa cờ `dirty` khi `run_command` chạy thành công lệnh verify hợp lệ không bị che mã lỗi bởi `;` trên PowerShell 5.1.
3. **Hook `Stop`** (`.agents/scripts/hooks/stop-gate.js`): Chặn kết thúc sớm tối đa 1 lần cho mỗi đợt chỉnh sửa (`decision: "continue"`) khi thỏa đồng thời 6 điều kiện: `terminationReason === "NO_TOOL_CALL"`, `continuationActive !== true`, `fullyIdle !== false`, `dirty === true && editedFiles.length > 0`, `remindedEditAt !== lastEditAt`, và chưa quá hạn TTL 30 phút (`STOP_REMINDER_TTL_MS`).
4. **Architecture Fitness Functions** (`tests/architecture/architectureRules.ts` + `tests/architecture/fitness.test.ts`): Kiểm thử tự động 4 bất biến kiến trúc **AF-01..AF-04** dùng `ts.createSourceFile` từ `typescript` (`package.json:115`) kèm Negative Probes chứng minh luật thực sự bắt lỗi.
5. **Tích hợp `verify-docs.mjs`**: Nối `node scripts/verify-docs.mjs` vào `scripts.verify` (`package.json:27`) và bổ sung step xác minh tài liệu vào `.github/workflows/ci.yml`.

#### Out of Scope (What We're NOT Doing)

- **KHÔNG** viết lại `.agents/rules/*.md` hay sửa prompt của `@reviewer`, `@planner`, `@qa` (thuộc Wave 3).
- **KHÔNG** tạo `src/**/AGENTS.md` (thuộc Wave 3).
- **KHÔNG** tách `docs/lessons-learned.md` hoặc refactor `.agents/skills/**` (thuộc Wave 4).
- **KHÔNG** sửa bất kỳ file mã nguồn ứng dụng nào trong `src/**`.
- **KHÔNG** chỉnh sửa `.agents/scripts/code-freeze-guard.js`, `guard-paths.js`, `plan-scope.js`, `command-policy.js`, `mcp-policy.js`, hoặc xóa `scripts/code-freeze-guard.js`.
- **KHÔNG** tạo thêm file proxy trong `scripts/` cho 3 hook mới (xem mục 3 về quyết định đường dẫn `cwd` thuần Antigravity 2.0).
- **KHÔNG** cài đặt thêm package mới vào `package.json` (`dependencies`/`devDependencies`).
- **KHÔNG** chạy lệnh Git mutating (`git add`, `git commit`, `git push`, ...).

---

### 2. Tài Liệu Cần Tham Chiếu (Pre-Work Reading) & Skills Loaded & Applied

| Tài liệu / Skill đã đọc bằng `read_file`                        | Nội dung cốt lõi đã đối chiếu                                                                        | Quyết định kỹ thuật chịu ảnh hưởng                                                                                                |
| :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| `.agents/rules/00-core.md`                                      | Cấm `any`, cấm `console.log`, cấm git mutating, bắt buộc co-located tests cho `.agents/scripts/`     | Thiết kế Fast Sensor bắt `console.log(` / `any` và tạo đủ `*.test.ts` cạnh mỗi hook script                                        |
| `.agents/rules/01-coding.md`                                    | Target 150–400 dòng/file, hàm `< 50` dòng, TypeScript strict                                         | Tách `verify-state.js` khỏi `post-tool-use.js`/`stop-gate.js` và tách `architectureRules.ts` khỏi `fitness.test.ts`               |
| `.agents/rules/02-quality.md`                                   | Pre-Work Protocol, PowerShell 5.1 `;`, Test Failure Triage                                           | Dùng `;` cho chuỗi lệnh xác minh trên Windows; không hạ chuẩn test                                                                |
| `.agents/rules/05-plan-review.md`                               | Scoped Protection, `CRITIC_REQUIRED yes` cho `.agents/**`, Code Freeze                               | Ghi rõ mọi file `[NEW]`/`[MODIFY]`; kích hoạt Independent Critic Pass                                                             |
| `.agents/skills/vikini-investigate/SKILL.md`                    | Quy trình `/blast-radius` trước khi chạm module chia sẻ                                              | Lập bảng Blast-Radius cho `.agents/hooks.json`, `package.json`, `.github/workflows/ci.yml`, `scripts/vikini-design-lint.mjs`      |
| `.agents/agents/reviewer/evidence-bar.md`                       | Yêu cầu `[SRC]`/`[CMD]`/`[ADV]`/`[URL]`, Wiring Probes, Negative Probes, Risk Control                | Bổ sung bảng Evidence, Adversarial Timelines, Wiring Probes và Negative Probes đầy đủ                                             |
| Antigravity built-in `hooks.md` (dòng 85–188, 255–318, 424–489) | Strict `protojson` camelCase, `cwd` = thư mục chứa `hooks.json`, Flat vs Grouped handlers, fail-open | Cấu trúc Flat cho `SessionStart`/`Stop`, Grouped cho `PostToolUse`, `command: "node scripts/hooks/<name>.js"`, luôn `exitCode: 0` |

---

### 3. Assumptions & Cross-Task Dependencies

#### 3.1 Verified Codebase Evidence & Assumptions

1. **Đường dẫn thực thi hook trong `.agents/hooks.json` (KHÔNG cần proxy `scripts/` mới)**:
   - Theo đặc tả Antigravity 2.0 `hooks.md` (mục _Hook Handler Fields_, dòng 129–131), mọi `command` trong `hooks.json` chạy với working directory (`cwd`) là thư mục chứa `hooks.json` — tức `<repo>/.agents/`.
   - Hiện tại `.agents/hooks.json:9` khai báo `"command": "node scripts/code-freeze-guard.js"`. File `scripts/code-freeze-guard.js:1-6` chỉ là proxy 6 dòng được giữ lại từ commit `d69ba4f` cho tương thích ngược với runner cũ và được bảo vệ bởi `PROTECTED_INFRA_FILES` (`.agents/scripts/code-freeze-guard.js:143`) và test tại `.agents/scripts/code-freeze-guard.test.ts:2701` (`[SRC]`).
   - `.agents/scripts/package.json:1-3` khai báo `{"type": "module"}` nên mọi file `.js` dưới `.agents/scripts/hooks/` chạy ESM nguyên bản trong Node 24 (`[SRC]`).
   - Do đó, 3 hook mới đặt tại `.agents/scripts/hooks/{session-start,post-tool-use,stop-gate}.js` và gọi trực tiếp bằng `"command": "node scripts/hooks/<name>.js"` trong `.agents/hooks.json`. Cách này giảm bề mặt hạ tầng (không tạo thêm file proxy tại `scripts/`), giữ nguyên `scripts/code-freeze-guard.js` và giữ nguyên kiểm tra matcher của `.agents/scripts/code-freeze-guard.test.ts:1484-1492` (`[SRC]`).
2. **TypeScript & ESLint trên `.agents/scripts/hooks/*.js` và `tests/architecture/*.ts`**:
   - `tsconfig.json:4,28,31` bật `allowJs: true` và include `"**/*.ts"`, `"**/*.js"`, do đó mọi `.js` trong `.agents/scripts/hooks/` PHẢI có `// @ts-check` với JSDoc types nghiêm ngặt để `npm run type-check` (`tsc --noEmit`) đạt 0 lỗi (`[SRC]`).
   - `eslint.config.mjs:161` ignore `.agents/**`, nhưng lint toàn bộ `tests/architecture/*.ts` theo strict rules (`@typescript-eslint/no-explicit-any: "error"`, `no-console: "error"`, `@typescript-eslint/no-unused-vars: "error"` tại `eslint.config.mjs:39-71`) (`[SRC]`).
   - `vitest.config.ts:11` chỉ exclude `["tests/e2e/**", "**/node_modules/**", ".claude/worktrees/**"]` (`[SRC]`), nên Vitest tự động phát hiện và chạy cả `.agents/scripts/hooks/*.test.ts` lẫn `tests/architecture/fitness.test.ts` trong `npm run test:run` mà không cần sửa `vitest.config.ts`.
3. **Baseline 0 vi phạm cho 4 bất biến Architecture Fitness (đã khảo sát thực tế)**:
   - **AF-01** (`src/components/ui/**` không import `@/lib/features/` hay `@/app/`): `[CMD]` `git grep -n -E 'lib/features|@/app' -- src/components/ui/` thoát code 1 (0 matches); kiểm tra toàn bộ imports tại `src/components/ui/**` chỉ import `@/components/ui/*`, `@/lib/utils/*`, `@/lib/store/*` (`[CMD]` exit 0).
   - **AF-02** (Client files không import `*.server`, kể cả `import type` / `export type` / `import()`): Phạm vi áp dụng thống nhất gồm mọi file `.ts`/`.tsx` trong `src/**` (bỏ qua `*.test.*`, `*.spec.*`, `*.server.*`, và `src/app/api/**`) có directive prologue `"use client"` (phủ cả `src/app/_components/**`, `src/app/error.tsx`, `src/app/global-error.tsx`, `src/app/features/chat/components/FilePreviewArea.tsx:9`, và 6 client hooks trong `src/lib/features/**` như `src/lib/features/files/useFileUpload.ts:5`) HOẶC nằm dưới `src/components/**`, `src/lib/store/**`, `src/app/features/**`. `[CMD]` `git grep` trên toàn bộ cây client (`src/components/`, `src/lib/store/`, `src/app/_components/`, `src/app/features/`, `src/app/{admin,auth,components,describe,gallery,images,novelcrafter,projects}/`, và 6 client hooks tại `src/lib/features/`) xác nhận **0** import khớp `\.server(?:\.[mc]?[jt]sx?)?$`. Mọi kết quả khớp `.server` chỉ là property access (ví dụ `conflictPrompt.serverChapter` tại `src/app/features/novelcrafter/utils/storyConflictActions.ts:117` hoặc `msg.serverContent` tại `src/lib/features/voice/useSmartDictation.ts:191`).
   - **AF-03** (`src/lib/core/**` non-test files không import ngược lên `@/lib/features/` hay `@/app/`): `[CMD]` `git grep -n -E 'lib/features|@/app|\.\./features' -- src/lib/core/` chỉ tìm thấy 2 file **test** (`src/lib/core/strataClient.test.ts:9` và `src/lib/core/strataQueue.test.ts:3`), và **0** file production non-test! Vì vậy AF-03 áp dụng trên mọi non-test file trong `src/lib/core/**` (bỏ qua `*.test.*`/`*.spec.*`) — sạch 100% không cần ngoại lệ nào trên production code.
   - **AF-04** (`*.server.*` non-test files không chứa directive `"use client"`): `[CMD]` `git grep -n -F 'use client' -- src/lib/core/ src/lib/features/` chỉ trả về 6 client hook files (`useFileUpload.ts`, `useFiles.ts`, `useGlobalFileDropPaste.ts`, `useSmartDictation.ts`, `useSpeechRecognition.ts`, `useSpeechSynthesis.ts`) và `src/app/api/chat-stream/streaming/reasoningStreamHelper.server.ts:1-15` (`[SRC]`) không chứa `"use client"` — sạch 100%.
4. **Baseline `scripts/verify-docs.mjs` & `docs/CHANGELOG.md`**:
   - `[CMD]` `node scripts/verify-docs.mjs` thoát code `0`: 48 files, 0 broken links, 0 legacy refs, 0 shorthand refs, tất cả rules/agents đạt giới hạn, `docs/CHANGELOG.md` hiện `26,571` bytes (`< 35,000` bytes).
   - `.github/workflows/ci.yml:27-34` (`[SRC]`) hiện chạy riêng `npm run type-check`, `npm run lint`, `npm run test:run` (không gọi `npm run verify`). Bổ sung step `node scripts/verify-docs.mjs` vào CI và nối vào `package.json:27` (`npm run verify`) đảm bảo đồng nhất giữa local và Linux CI.

#### 3.2 Blast-Radius & Cross-Task Dependencies

| Module / File chia sẻ                                      | Caller (`file:line`)                                                                                         | Tầng | Cách tham chiếu                        | Compatible?                                                                   |
| :--------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- | :--: | :------------------------------------- | :---------------------------------------------------------------------------- |
| `.agents/hooks.json`                                       | Antigravity 2.0 Hook Runner; `.agents/scripts/code-freeze-guard.test.ts:1484-1492`                           |  1   | JSON config / `fs.readFileSync` test   | **Yes** — giữ nguyên key `"code-freeze-guard"`, chỉ thêm 3 top-level keys mới |
| `scripts/vikini-design-lint.mjs` (`findDeadShadcnClasses`) | `eslint.config.mjs:6,129`; `scripts/vikini-design-lint.test.ts:4`                                            |  1   | static ESM import (read-only)          | **Yes** — không sửa file nguồn, chỉ import từ `post-tool-use.js`              |
| `.agents/scripts/guard-paths.js`                           | `.agents/scripts/code-freeze-guard.js:21-32`; `.agents/scripts/plan-scope.js:8`; `scripts/verify-plan.mjs:6` |  1   | static ESM import (read-only)          | **Yes** — không sửa file nguồn, chỉ tái sử dụng helpers                       |
| `package.json` (`scripts.verify`)                          | Local developer/agent CLI; `.agents/scripts/command-policy.js:503`                                           |  1   | npm script (`cmd /c` Win / `sh` Linux) | **Yes** — `npm run verify` đã nằm sẵn trong allowlist read-only               |
| `.github/workflows/ci.yml`                                 | GitHub Actions (`push`/`pull_request` on `main`, `develop`)                                                  |  1   | Workflow step                          | **Yes** — thêm step cuối `node scripts/verify-docs.mjs`                       |

- **Sensitive Surfaces & Scoped Protection Note**: 13/14 file trong danh sách §5 thuộc bề mặt nhạy cảm của `.agents/scripts/code-freeze-guard.js:130-139,220-228,638-720`:
  - `.agents/hooks.json` và `.agents/scripts/hooks/*` (9 file): Governance Guard (`force_ask`).
  - `tests/architecture/{architectureRules.ts,fitness.test.ts}` (2 file): Test Integrity Guard (`ask`/`force_ask`).
  - `package.json` và `.github/workflows/ci.yml` (2 file): `TEST_INFRA_FILES` (`force_ask`).
  - Chỉ `docs/CHANGELOG.md` nằm trong vùng unfrozen `docs/`. Khi triển khai sau khi kế hoạch được duyệt, mỗi file thuộc 3 nhóm trên sẽ kích hoạt xác nhận người dùng theo đúng chính sách Scoped Protection.
- **Phụ thuộc Wave 1**: Wave 2 dựa trên thư mục `docs/plans/active/`, `docs/plans/INDEX.md`, `findDeadShadcnClasses` (`scripts/vikini-design-lint.mjs:73-76`), và `inspectTargetPath`/`resolveCanonicalPath`/`isSecretPath` (`.agents/scripts/guard-paths.js:158-352`) đã hoàn tất ở Wave 1.
- **Chuẩn bị cho Wave 3/4**: Không khóa cứng nội dung `.agents/rules/*.md` hay agent prompts; giữ `verify-docs.mjs` là cổng kiểm tra tự động cho các wave sau.

---

### 4. Bảng Verified Versions

| Công nghệ / Package          | Phiên bản xác minh      | Nguồn xác minh                                                           | Ghi chú tương thích 2026                                                                                                                                                                                                                                    |
| :--------------------------- | :---------------------- | :----------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Node.js Runtime              | `24.x` (`engines.node`) | `[SRC]` `package.json:118-120`                                           | `[URL]` Node 24 LTS không có flag `atomic` sẵn trong `fs.writeFileSync`; phải ghi file tạm cùng thư mục + `fs.renameSync` + cleanup trong `catch`                                                                                                           |
| Vitest                       | `^4.1.12`               | `[SRC]` `package.json:116`                                               | `[URL]` Vitest 4 (vitest.dev) dùng `projects` thay `vitest.workspace.ts`, giữ default include `\*_/_.{test,spec}.?(c                                                                                                                                        | m)[jt]s?(x)`; `tests/architecture/fitness.test.ts`chạy tự động trong`npm run test:run` |
| TypeScript                   | `^5.9.3`                | `[SRC]` `package.json:115`, `tsconfig.json:4-6`                          | `strict: true`, `allowJs: true`, `noEmit: true` — dùng `// @ts-check` trên `.agents/scripts/hooks/*.js` và dùng `ts.createSourceFile` (parser thuần, không type-check) trong `tests/architecture/architectureRules.ts` + lazy-load trong `post-tool-use.js` |
| ESLint                       | `^9.39.2` (Flat Config) | `[SRC]` `package.json:103`, `eslint.config.mjs:8-168`                    | Kiểm tra `tests/architecture/*.ts` với `@typescript-eslint/no-explicit-any: error` và `no-console: error`                                                                                                                                                   |
| Google Antigravity 2.0 Hooks | `protojson` camelCase   | `[SRC]` Antigravity built-in `hooks.md` (dòng 149–158, 255–318, 424–471) | `SessionStart` & `Stop` dùng Flat array; `PostToolUse` dùng Grouped `{ matcher, hooks }`; unknown keys gây fail-open                                                                                                                                        |

---

### 5. Files Cần Chỉnh Sửa / Tạo Mới

#### Tạo mới (`[NEW]`)

- `[NEW]` `.agents/scripts/hooks/verify-state.js` — Helper đọc/ghi an toàn + atomic cho `<artifactDirectoryPath>/scratch/.verify_state.json`, khóa cứng path validation (chống ghi vào repo, chống symlink escape, chỉ nhận `ARTIFACT_ROOT_REAL` hoặc `allowedRoots` trong test).
- `[NEW]` `.agents/scripts/hooks/verify-state.test.ts` — Co-located unit tests cho `verify-state.js` (happy path, atomic write/corrupt recovery, repo-write rejection, symlink escape, prototype-pollution keys, pruning).
- `[NEW]` `.agents/scripts/hooks/session-start.js` — Hook `SessionStart` đọc `<= 4KB` đầu các plan đang mở tại `docs/plans/active/` (fallback root `docs/plans/YYYY-MM-DD-*.md`), trả `injectSteps` `<= 5` dòng (`< 100` tokens) hoặc `{}`.
- `[NEW]` `.agents/scripts/hooks/session-start.test.ts` — Co-located unit tests + child-process spawn test từ `cwd: .agents/`.
- `[NEW]` `.agents/scripts/hooks/post-tool-use.js` — Hook `PostToolUse` theo dõi `dirty` state, chạy Fast Sensor (`< 200ms`: DLP Secrets, Dead shadcn classes, `console.log(`, `: any` / `as any`), và xóa `dirty` khi `run_command` chạy lệnh verify thành công.
- `[NEW]` `.agents/scripts/hooks/post-tool-use.test.ts` — Co-located unit tests + Negative Probes + child-process spawn test từ `cwd: .agents/`.
- `[NEW]` `.agents/scripts/hooks/stop-gate.js` — Hook `Stop` chặn dừng tối đa 1 lần khi `src/**` còn `dirty` và đủ 4 điều kiện an toàn.
- `[NEW]` `.agents/scripts/hooks/stop-gate.test.ts` — Co-located unit tests + child-process spawn test từ `cwd: .agents/`.
- `[NEW]` `tests/architecture/architectureRules.ts` — Các hàm kiểm tra thuần (pure AST-lite/lexer scanners) cho 4 bất biến kiến trúc AF-01..AF-04 và hàm quét file `src/**`.
- `[NEW]` `tests/architecture/fitness.test.ts` — Suite Vitest kiểm chứng baseline `src/**` (AF-01..AF-04) và suite Negative Probes chứng minh cả 4 luật thực sự bắt lỗi.

#### Chỉnh sửa (`[MODIFY]`)

- `[MODIFY]` `.agents/hooks.json` — Giữ nguyên `"code-freeze-guard"`, bổ sung `"vikini-session-start"` (`SessionStart`), `"vikini-post-tool-use"` (`PostToolUse`), và `"vikini-stop-gate"` (`Stop`).
- `[MODIFY]` `package.json` — Cập nhật `scripts.verify` tại dòng 27 thành `"npm run type-check && npm run lint && npm run test:run && node scripts/verify-docs.mjs"`.
- `[MODIFY]` `.github/workflows/ci.yml` — Bổ sung step `Verify docs & governance` chạy `node scripts/verify-docs.mjs` sau step `Test`.
- `[MODIFY]` `docs/CHANGELOG.md` — Ghi tóm tắt Wave 2 vào đầu file (đảm bảo tổng kích thước `< 35,000` bytes).

---

### 6. Caller-First Design Sketch

#### 6.1 `.agents/hooks.json` Wiring Shape

```json
{
  "code-freeze-guard": {
    "PreToolUse": [
      {
        "matcher": "write_to_file|replace_file_content|multi_replace_file_content|write_file|edit_file|Write|Edit|MultiEdit|run_command|view_file|read_file|Read|Grep|call_mcp_tool",
        "hooks": [
          { "type": "command", "command": "node scripts/code-freeze-guard.js", "timeout": 5 }
        ]
      }
    ]
  },
  "vikini-session-start": {
    "SessionStart": [
      { "type": "command", "command": "node scripts/hooks/session-start.js", "timeout": 5 }
    ]
  },
  "vikini-post-tool-use": {
    "PostToolUse": [
      {
        "matcher": "write_to_file|replace_file_content|multi_replace_file_content|write_file|edit_file|Write|Edit|MultiEdit|run_command",
        "hooks": [
          { "type": "command", "command": "node scripts/hooks/post-tool-use.js", "timeout": 5 }
        ]
      }
    ]
  },
  "vikini-stop-gate": {
    "Stop": [{ "type": "command", "command": "node scripts/hooks/stop-gate.js", "timeout": 5 }]
  }
}
```

#### 6.2 `.agents/scripts/hooks/verify-state.js` Public API

```js
/**
 * @typedef {{
 *   dirty: boolean,
 *   editedFiles: string[],
 *   lastEditAt: number | null,
 *   verifiedAt: number | null,
 *   remindedEditAt: number | null,
 * }} ConversationVerifyState
 * @typedef {{ allowedRoots?: readonly string[], repoRoot?: string, nowMs?: number }} VerifyStateOptions
 */

export const DEFAULT_ARTIFACT_ROOTS = [
  path.resolve(os.homedir(), ".gemini/antigravity/brain"),
  path.resolve(os.homedir(), ".gemini/antigravity/artifacts"),
  path.resolve(os.homedir(), ".gemini/antigravity-cli"),
  path.resolve(os.homedir(), ".gemini/antigravity-ide"),
];
export const STOP_REMINDER_TTL_MS = 30 * 60 * 1000;
export const MAX_EDITED_FILES_PER_CONVERSATION = 50;
export const MAX_TRACKED_CONVERSATIONS = 20;

export function resolveSafeVerifyStatePath(artifactDirectoryPath, options) // -> string | null
export function readConversationVerifyState(artifactDirectoryPath, conversationId, options) // -> ConversationVerifyState | null
export function markConversationDirty(artifactDirectoryPath, conversationId, repoRelativeFile, options) // -> boolean
export function markConversationVerified(artifactDirectoryPath, conversationId, options) // -> boolean
export function markConversationReminded(artifactDirectoryPath, conversationId, editTimestamp, options) // -> boolean
```

- **Bất biến bảo mật & chống stale state**:
  - `resolveSafeVerifyStatePath` từ chối mọi `artifactDirectoryPath` không phải absolute path, nằm trong `repoRoot` (`inspectTargetPath().withinRepo`), là `isSymlinkEscape`, thuộc `isSecretPath()`, hoặc canonical path không nằm dưới `allowedRoots` (mặc định là danh sách canonicalized của `DEFAULT_ARTIFACT_ROOTS`, phủ đủ cả 3 thư mục sản phẩm Antigravity theo `hooks.md` dòng 181–188).
  - Kiểm tra cả `scratch/.verify_state.json` sau khi canonicalize không trỏ ra ngoài `allowedRoots` hay vào repo.
  - Không dùng khóa prototype (`__proto__`, `constructor`, `prototype`); luôn dùng `Object.hasOwn` và `Object.create(null)`.
  - `markConversationDirty` cập nhật `lastEditAt = Math.max(nowMs, (prev?.lastEditAt ?? 0) + 1)` (đơn điệu tăng để mọi lần edit mới luôn khác `remindedEditAt`) và reset `remindedEditAt: null`.
  - `markConversationReminded` lưu `remindedEditAt = editTimestamp` để `stop-gate.js` không bao giờ nhắc lại cùng một đợt chỉnh sửa ở Turn 2..N sau khi Antigravity reset `continuationActive` về `false`.
  - `markConversationVerified` đặt `dirty: false, editedFiles: [], verifiedAt: nowMs, remindedEditAt: null`.
  - Ghi atomic bằng file tạm `${stateFile}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}.tmp` + `fs.renameSync` + xóa `.tmp` trong `catch` (fail-safe trả `false`, không throw).

#### 6.3 `.agents/scripts/hooks/session-start.js` Public API

```js
/**
 * @typedef {{ relativePath: string, status: string, datePrefix: string, isStaleApproved: boolean }} OpenPlanSummary
 */

export const PLAN_HEADER_READ_BYTES = 4096;
export const STALE_APPROVED_DAYS = 3;
export const MAX_INJECTED_LINES = 5;

export function readPlanHead(absPath, maxBytes = PLAN_HEADER_READ_BYTES) // -> string (fd open/read/close)
export function parsePlanStatus(headContent) // -> string (e.g. "Ready for Review" | "Approved" | "Completed" | "Unknown")
export function scanOpenPlans(options) // -> OpenPlanSummary[] ({ plansDir?, nowMs? })
export function buildSessionStartOutput(openPlans) // -> {} | { injectSteps: [{ systemMessage: { systemMessage: string } }] }
export function runSessionStartHook(rawStdin, options) // -> { stdout: string, exitCode: 0 }
```

- **Quy tắc quét**:
  - Quét `docs/plans/active/` trước (chỉ regular `.md` files có tiền tố `YYYY-MM-DD-`, bỏ qua `README.md`, `INDEX.md`, `.gitkeep`, subdirs).
  - Nếu `active/` không có file plan hợp lệ, fallback quét root `docs/plans/` (chỉ `YYYY-MM-DD-*.md` regular files).
  - Lọc bỏ các file có `status.toLowerCase() === "completed"`.
  - `isStaleApproved = status.toLowerCase() === "approved"` VÀ `(nowMs - datePrefixUtcMs > 3 * 86_400_000 || nowMs - mtimeMs > 3 * 86_400_000)`.
  - `buildSessionStartOutput`: trả `{}` nếu mảng rỗng; nếu có plan đang mở, tạo thông điệp tối đa `<= 5` dòng, `<= 360` ký tự (`< 100` tokens), hiển thị tối đa 3 plan + dòng tóm tắt `(+N more)` khi nhiều hơn 3.

#### 6.4 `.agents/scripts/hooks/post-tool-use.js` Public API

```js
/**
 * @typedef {{ rule: "DLP_SECRET" | "DEAD_SHADCN" | "NO_CONSOLE_LOG" | "NO_EXPLICIT_ANY", line: number, message: string }} SensorViolation
 * @typedef {{
 *   toolName?: string,
 *   targetFile?: string,
 *   command?: string,
 *   error?: string,
 *   conversationId?: string,
 *   artifactDirectoryPath?: string,
 * }} PostToolInput
 */

export const MAX_SCAN_FILE_BYTES = 512 * 1024;
export const MAX_OUTPUT_LINES = 20;

export function extractPostToolInput(payload) // -> PostToolInput
export function isConsoleLogDisabledAtLine(lines, lineNumber) // -> boolean
export function scanSourceContent(repoRelative, content) // -> SensorViolation[]
export function isVerificationCommand(rawCommand) // -> boolean
export function formatSensorOverwriteResult(repoRelative, violations) // -> string (<= 20 lines)
export function runPostToolUseHook(rawStdin, options) // -> { stdout: string, exitCode: 0 }
```

- **Đặc tả `extractPostToolInput(payload)`** (tương thích `.agents/scripts/code-freeze-guard.js:777,907-942`):
  - Giải bọc 1 lớp JSON string literal bằng `unwrapJsonString` cục bộ.
  - Đọc `toolName` từ `root.toolCall?.name ?? root.tool_name`; `args` từ `root.toolCall?.args ?? root.tool_input ?? {}`.
  - Đọc `targetFile` từ `unwrapJsonString(args.TargetFile ?? args.AbsolutePath ?? args.Path ?? args.file_path ?? args.notebook_path ?? args.path)`.
  - Đọc `command` từ `unwrapJsonString(args.CommandLine ?? args.Command ?? args.command)`.
  - Đọc `error` (coi là failed nếu `typeof root.error === "string" && root.error.trim().length > 0` hoặc `root.error` truthy non-empty).
  - Đọc `conversationId` và `artifactDirectoryPath`.
- **Chốt bảo mật bắt buộc trước khi đọc file từ đĩa**:
  1. Gọi `inspected = inspectTargetPath(targetFile, repoRoot)` từ `.agents/scripts/guard-paths.js:172-218`.
  2. Từ chối ngay (trả `"{}"`, không đọc đĩa, không ghi state) nếu `!inspected || !inspected.withinRepo || inspected.isSymlinkEscape || !inspected.repoRelative`.
  3. Từ chối ngay nếu `isSecretPath(targetFile) || isSecretPath(inspected.repoRelative) || isSecretPath(inspected.canonical)`.
  4. Chỉ tiếp tục nếu `normalizeForCompare(inspected.repoRelative).startsWith("src/")`.
  5. Ghi `dirty: true` qua `markConversationDirty(...)`, sau đó kiểm tra `const stat = fs.statSync(inspected.canonical)`: chỉ gọi `fs.readFileSync(inspected.canonical, "utf8")` khi `stat.isFile() && stat.size <= MAX_SCAN_FILE_BYTES` (`512KB`).
- **Quy tắc Fast Sensor (`scanSourceContent`)**:
  - Bỏ qua toàn bộ sensor nếu `isTestSourceFile(repoRelative)` (`/\.(?:test|spec)\.(?:ts|tsx|js|jsx|mts|cts)$/i` hoặc `/(?:^|\/)__tests__\//i`).
  - **(a) DLP Secret scan** (line-by-line trên raw `content`, cho mọi file `src/**` non-test):
    - `AIzaSy[0-9A-Za-z_-]{20,}`, `sk-ant-[0-9A-Za-z_-]{16,}`, `gsk_[0-9A-Za-z]{20,}`, `sbp_[0-9a-fA-F]{20,}`, `-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----`.
    - Thông báo **TUYỆT ĐỐI không in lại chuỗi secret** (chỉ ghi `DLP_SECRET L<n>` + loại key).
  - **(b) & (c) AST-accurate scan cho `.ts`/`.tsx` non-test** (lazy-load `createRequire(import.meta.url)("typescript")` CHỈ khi thực sự cần quét `.ts`/`.tsx`, nên nhánh `run_command`/non-`src/`/`*.test.*` không load `typescript` và thoát trong ~20ms; fail-safe bỏ qua AST nếu `typescript` không tải được):
    - Parse bằng `ts.createSourceFile(repoRelative, content, ts.ScriptTarget.Latest, true, scriptKind)` (không false positive trên comments, strings, JSX, hay regex literals `/['"`]/`).
    - **Dead shadcn classes (`DEAD_SHADCN`)**: Duyệt AST và **CHỈ** gọi `findDeadShadcnClasses(text)` (`scripts/vikini-design-lint.mjs:73-76`) trên `StringLiteral`, `NoSubstitutionTemplateLiteral`, `TemplateHead`, `TemplateMiddle`, `TemplateTail`, đồng thời bỏ qua `moduleSpecifier` của `ImportDeclaration` và `ExportDeclaration` (khớp 100% hành vi của `scripts/vikini-design-lint.mjs:105-123`).
    - **Cấm `console.log` (`NO_CONSOLE_LOG`)**: Bắt `CallExpression` gọi `console.log(...)`; **tôn trọng directive ESLint** thông qua `isConsoleLogDisabledAtLine(lines, line)` (kiểm tra `/* eslint-disable no-console */` / `/* eslint-disable */` chưa bị `eslint-enable` đóng lại như tại `src/lib/utils/logger.ts:3,84,93,153`, cũng như `eslint-disable-next-line no-console` và `eslint-disable-line no-console`).
    - **Cấm `any` (`NO_EXPLICIT_ANY`)**: Bắt mọi node AST `ts.SyntaxKind.AnyKeyword` (khớp `x: any`, `x as any`, `Array<any>`, `Record<string, any>`, `any[]` với 0 false positive trong comment/string/regex).
- **Quy tắc `isVerificationCommand(rawCommand)` (chống exit-code masking trên PowerShell 5.1)**:
  - Từ chối ngay (`false`) nếu lệnh chứa toán tử unquoted `||`, `|`, `>`, `<`, `` ` ``, `$(`, `\r`, `\n`.
  - Tách lệnh theo top-level `;` (ngoài quotes `'...'`/`"..."`). Nếu có bất kỳ segment rỗng nào ➔ `false`.
  - **Chỉ xét `lastSegment = segments[segments.length - 1]`** (vì PowerShell 5.1 chỉ trả exit code của segment cuối cùng sau `;`, nên `npm run type-check; npm run lint` hay `npm run type-check; echo ok` có thể che lỗi `type-check` và PHẢI trả `false`).
  - Trong `lastSegment`, tách tiếp theo top-level `&&` (ngoài quotes — short-circuit trên cmd/bash/pwsh7). Nếu có bất kỳ `andSeg` rỗng nào ➔ `false`.
  - Trả `true` khi ít nhất 1 `andSeg` của `lastSegment` khớp chính xác danh sách token:
    - `["npm", "run", "verify"]`
    - `["npm", "run", "type-check"]`
    - `["npx", "tsc", "--noEmit"]`
  - `run_command` **LUÔN** trả `"{}"` (không bao giờ trả `overwriteResult`).

#### 6.5 `.agents/scripts/hooks/stop-gate.js` Public API

```js
export const MAX_STOP_REASON_LINES = 5;

export function evaluateStopGate(payload, options) // -> {} | { decision: "continue", reason: string }
export function runStopGateHook(rawStdin, options) // -> { stdout: string, exitCode: 0 }
```

- Chỉ trả `{ decision: "continue", reason }` (`<= 5` dòng) khi đồng thời thỏa **6 điều kiện**:
  1. `payload.terminationReason === "NO_TOOL_CALL"`
  2. `payload.continuationActive !== true`
  3. `payload.fullyIdle !== false`
  4. `readConversationVerifyState(...)` trả về `{ dirty: true, editedFiles, lastEditAt, remindedEditAt }` với `editedFiles.length > 0`
  5. `typeof lastEditAt === "number" && remindedEditAt !== lastEditAt` (chưa nhắc cho đợt chỉnh sửa này — chặn nagging across turns khi `continuationActive` reset ở Turn 2..N!)
  6. `(nowMs - lastEditAt) <= STOP_REMINDER_TTL_MS` (`30` phút — không nhắc trạng thái quá cũ sau khi user bỏ phiên/verify ngoài)
- Khi kích hoạt: gọi `markConversationReminded(artifactDirectoryPath, conversationId, lastEditAt, options)` trước khi trả `{ decision: "continue", reason }`.
- Mọi trường hợp còn lại (bao gồm mọi lỗi parse, `USER_CANCELED`, `ERROR`, `MAX_INVOCATIONS`, thiếu state, `dirty: false`, đã nhắc cho `lastEditAt` này, hoặc quá hạn TTL) ➔ trả `{}` (`exitCode: 0`).

#### 6.6 `tests/architecture/architectureRules.ts` Public API

```ts
export interface ArchitectureViolation {
  rule: "AF-01" | "AF-02" | "AF-03" | "AF-04";
  file: string;
  specifier?: string;
  reason: string;
}

export const SERVER_MODULE_SPECIFIER_RE = /\.server(?:\.[mc]?[jt]sx?)?$/i;

export function extractImportSpecifiers(sourceCode: string, filePath?: string): string[];
export function hasUseClientDirective(sourceCode: string, filePath?: string): boolean;
export function isClientBoundaryFile(repoRelativeFile: string, sourceCode: string): boolean;
export function checkUiLayerViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[];
export function checkClientServerBoundaryViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[];
export function checkCoreUpwardViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[];
export function checkServerUseClientViolations(
  repoRelativeFile: string,
  sourceCode: string
): ArchitectureViolation[];
export function scanSrcArchitectureViolations(srcRoot: string): ArchitectureViolation[];
```

- **AST Parsing với `typescript` (`ts.createSourceFile`, `package.json:115`)**:
  - `extractImportSpecifiers`: Duyệt AST lấy toàn bộ module specifiers từ:
    1. `ImportDeclaration` (`import ... from "..."`, `import type ... from "..."`, side-effect `import "..."`)
    2. `ExportDeclaration` có `moduleSpecifier` (`export ... from "..."`, `export * from "..."`, `export type ... from "..."`)
    3. `CallExpression` với `ImportKeyword` (`import("...")`) hoặc `require("...")` khi đối số đầu là string/no-substitution template literal
    4. `ImportTypeNode` (`import("...").Foo`)
    - Loại bỏ hoàn toàn lỗi regex ăn xuyên dòng trên `export const` / `export function` hay string UI chứa chữ `from "..."`.
  - `hasUseClientDirective`: Chỉ duyệt **directive prologue** liên tiếp ở đầu `sourceFile.statements` (`ExpressionStatement` chứa `StringLiteral`); tự động bỏ qua UTF-8 BOM, whitespace, và comments ở đầu file (khớp `src/app/features/chat/components/FilePreviewArea.tsx:9` và `src/lib/features/files/useFileUpload.ts:5`), dừng ngay tại statement đầu tiên không phải directive string literal (tránh false positive khi `*.server.ts` nhắc chuỗi `"use client"` trong thân hàm).
  - `isClientBoundaryFile`: Trả `true` cho mọi file `.ts`/`.tsx` non-test, non-server ngoài `src/app/api/**` nếu `hasUseClientDirective(sourceCode, file)` trả `true` HOẶC đường dẫn thuộc `src/components/**`, `src/lib/store/**`, `src/app/features/**`.
  - **Chính sách AF-02 (`*.server`)**: Cấm **cả value import lẫn `import type` / `export type` / dynamic `import()`** khớp `SERVER_MODULE_SPECIFIER_RE` (`\.server(?:\.[mc]?[jt]sx?)?$`).
  - Giải quyết relative specifiers (`./`, `../`) bằng `path.posix.normalize(path.posix.join(path.posix.dirname(repoRelativeFile), specifier))` để bắt cả đường dẫn tương đối vượt tầng (ví dụ `../../lib/features/...` hoặc `../features/...`).

---

### 7. Các Bước Thực Hiện Tuần Tự (Implementation Steps)

- [ ] **Bước 1 — Shared Verify State Module**: Tạo `.agents/scripts/hooks/verify-state.js` (`// @ts-check`, `< 200` dòng) và `.agents/scripts/hooks/verify-state.test.ts` phủ path validation, atomic write/rename, corrupt-JSON recovery, prototype-pollution guard, và pruning.
- [ ] **Bước 2 — Hook `SessionStart`**: Tạo `.agents/scripts/hooks/session-start.js` (`// @ts-check`, `< 200` dòng) và `.agents/scripts/hooks/session-start.test.ts` (unit + spawn test từ `cwd: .agents/`).
- [ ] **Bước 3 — Hook `PostToolUse`**: Tạo `.agents/scripts/hooks/post-tool-use.js` (`// @ts-check`, `< 300` dòng, tái sử dụng `findDeadShadcnClasses` từ `scripts/vikini-design-lint.mjs` và `inspectTargetPath`/`isSecretPath` từ `../guard-paths.js`) và `.agents/scripts/hooks/post-tool-use.test.ts` (happy path, DLP/dead-shadcn/console.log/any probes, comment/string false-positive tests, `run_command` verification clearing, spawn test từ `cwd: .agents/`).
- [ ] **Bước 4 — Hook `Stop`**: Tạo `.agents/scripts/hooks/stop-gate.js` (`// @ts-check`, `< 150` dòng) và `.agents/scripts/hooks/stop-gate.test.ts` (đủ 4 gate conditions, anti-loop `continuationActive: true`, tất cả `terminationReason` còn lại, spawn test từ `cwd: .agents/`).
- [ ] **Bước 5 — Wiring `.agents/hooks.json`**: Bổ sung 3 hook entries (`vikini-session-start`, `vikini-post-tool-use`, `vikini-stop-gate`) vào `.agents/hooks.json` giữ nguyên 100% `"code-freeze-guard"`. Chạy lại `.agents/scripts/code-freeze-guard.test.ts` xác nhận không regression.
- [ ] **Bước 6 — Architecture Fitness Tests**: Tạo `tests/architecture/architectureRules.ts` (`< 250` dòng, strict TS) và `tests/architecture/fitness.test.ts` kiểm chứng AF-01..AF-04 trên toàn bộ `src/**` cùng Negative Probes + false-positive probes.
- [ ] **Bước 7 — Tích hợp `verify-docs.mjs` vào `npm run verify` & CI**: Cập nhật `package.json:27` và thêm step `node scripts/verify-docs.mjs` vào `.github/workflows/ci.yml`.
- [ ] **Bước 8 — Cập nhật `docs/CHANGELOG.md` & Chạy Full Verification**: Ghi entry Wave 2 vào đầu `docs/CHANGELOG.md` (giữ `< 35,000` bytes), chạy `npm run verify` và toàn bộ wiring/negative probes, sau đó đóng trạng thái plan sang `Completed`.

---

### 8. Test Contract (Hợp Đồng Kiểm Thử Bắt Buộc)

| ID               | Thành phần                                           | Input / Kịch bản                                                                                                                                                                                                                                                                                                                                               | Expected Output / Hành vi bắt buộc                                                                                                                                                                                                                                                                             | Boundary & Failure Modes                                                                                                                                                                  |
| :--------------- | :--------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-VS-01**     | `verify-state.js`                                    | `markConversationDirty(safeDir, "conv-1", "src/a.ts")` rồi `readConversationVerifyState`; tiếp theo `markConversationReminded` và `markConversationDirty` lần 2                                                                                                                                                                                                | Ghi thành công vào `<safeDir>/scratch/.verify_state.json`; trả `{ dirty: true, editedFiles: ["src/a.ts"], lastEditAt: number, verifiedAt: null, remindedEditAt: null }`; `markConversationReminded` gán `remindedEditAt === lastEditAt`; edit lần 2 tăng `lastEditAt` đơn điệu và reset `remindedEditAt: null` | Không có file `.tmp` thừa còn sót sau khi ghi xong                                                                                                                                        |
| **TC-VS-02**     | `verify-state.js`                                    | `markConversationVerified(safeDir, "conv-1")`                                                                                                                                                                                                                                                                                                                  | Cập nhật `dirty: false`, `editedFiles: []`, `verifiedAt: number`, `remindedEditAt: null`                                                                                                                                                                                                                       | Không xóa trạng thái của `"conv-2"` khác trong cùng file                                                                                                                                  |
| **TC-VS-03**     | `verify-state.js` (Security)                         | `artifactDirectoryPath` nằm trong `REPO_ROOT`, hoặc ngoài `allowedRoots` (không thuộc `~/.gemini/{antigravity,antigravity-cli,antigravity-ide}`), hoặc symlink trỏ vào repo/`.env`, hoặc `conversationId = "__proto__"`                                                                                                                                        | `resolveSafeVerifyStatePath` trả `null`; `markConversationDirty` trả `false`; **0 byte** ghi ra đĩa                                                                                                                                                                                                            | JSON hỏng trong `.verify_state.json` không throw mà khôi phục state sạch                                                                                                                  |
| **TC-SS-01**     | `session-start.js`                                   | `docs/plans/active/` rỗng và root `docs/plans/` không có plan đang mở (chỉ có `Completed` hoặc `README.md`/`INDEX.md`)                                                                                                                                                                                                                                         | `stdout === "{}"`, `exitCode === 0`                                                                                                                                                                                                                                                                            | Bỏ qua `.gitkeep`, `README.md`, `INDEX.md`, subdirs                                                                                                                                       |
| **TC-SS-02**     | `session-start.js`                                   | 1 plan `Ready for Review` + 1 plan `Approved` cũ `> 3` ngày (`2026-12-10-old.md`, `nowMs = 2026-12-18`)                                                                                                                                                                                                                                                        | Trả `{"injectSteps":[{"systemMessage":{"systemMessage":"..."}}]}`; tổng `<= 5` dòng, `<= 360` ký tự; chứa đường dẫn plan và cảnh báo stale `>3d`                                                                                                                                                               | Không có unknown protojson key; đọc `<= 4096` bytes đầu mỗi file                                                                                                                          |
| **TC-SS-03**     | `session-start.js`                                   | `docs/plans/active/` có 5 plan đang mở; hoặc stdin là JSON hỏng (`"{bad"`)                                                                                                                                                                                                                                                                                     | Trường hợp 5 plan: cắt gọn `<= 5` dòng có `(+2 more)`; trường hợp JSON hỏng: `stdout === "{}"`, `exitCode === 0`                                                                                                                                                                                               | Fail-open tuyệt đối, không throw                                                                                                                                                          |
| **TC-PTU-01**    | `post-tool-use.js`                                   | `edit_file` thành công trên `src/lib/clean.ts` (0 vi phạm) hoặc `src/lib/utils/logger.ts` (có `/* eslint-disable no-console */` + `console.log`)                                                                                                                                                                                                               | Ghi `dirty: true` vào `.verify_state.json`; `stdout === "{}"`, `exitCode === 0` (0 false positive trên `logger.ts` và `eslint-disable-next-line no-console`)                                                                                                                                                   | Không ghi đè tool result gốc khi sạch                                                                                                                                                     |
| **TC-PTU-02**    | `post-tool-use.js` (DLP)                             | `write_file` trên `src/lib/bad.ts` chứa Google (`AIzaSy...`), Anthropic (`sk-ant-...`), Groq (`gsk_...`), Supabase (`sbp_...`), hoặc `-----BEGIN PRIVATE KEY-----`                                                                                                                                                                                             | Trả `{"overwriteResult":"..."}` (`<= 20` dòng) chứa `DLP_SECRET L<line>`; **KHÔNG** chứa chuỗi key thật trong `overwriteResult`                                                                                                                                                                                | Đánh dấu `dirty: true`; không quét `*.test.ts`                                                                                                                                            |
| **TC-PTU-03**    | `post-tool-use.js` (AST Lint/Core Bans)              | `edit_file` trên `src/app/Foo.tsx` chứa `className="bg-card text-muted-foreground"`, `console.log("x")`, `const v: any = 1`, `y as any`, `Record<string, any>`                                                                                                                                                                                                 | Trả `{"overwriteResult":"..."}` (`<= 20` dòng) liệt kê đủ `DEAD_SHADCN`, `NO_CONSOLE_LOG`, `NO_EXPLICIT_ANY` kèm đúng số dòng `L<n>`                                                                                                                                                                           | Comment, string `"console.log(x) : any"`, regex literal `/['"`]/`, và import specifier `"./bg-card"`trả`{}` (0 false positives)                                                           |
| **TC-PTU-04**    | `post-tool-use.js` (Security / Non-src / Size)       | Tool có `error: "failed"`, hoặc sửa `docs/CHANGELOG.md`, hoặc sửa `.env.local`, hoặc symlink escape ra ngoài repo, hoặc file `> 512KB`                                                                                                                                                                                                                         | Không đọc file secret/ngoài repo; trả `"{}"`, `exitCode === 0`                                                                                                                                                                                                                                                 | File `src/foo.test.ts` hoặc file `src/` `> 512KB`: đánh dấu `dirty: true` nhưng bỏ qua Fast Sensor ➔ trả `"{}"`                                                                           |
| **TC-PTU-05**    | `post-tool-use.js` (`run_command`)                   | Thành công với `npm run verify`, `npm run type-check`, `npx tsc --noEmit`, `npm run lint; npm run type-check`, `npm run type-check && npm run lint`                                                                                                                                                                                                            | Đặt `dirty: false` trong `.verify_state.json`; **LUÔN** trả `"{}"`                                                                                                                                                                                                                                             | **Negative Probes (KHÔNG xóa `dirty`)**: `npm run type-check; npm run lint`, `npm run type-check; echo ok`, `npm run type-check \|\| true`, `echo npm run verify`, hoặc `error: "exit 1"` |
| **TC-SG-01**     | `stop-gate.js`                                       | `terminationReason: "NO_TOOL_CALL"`, `continuationActive: false`, `fullyIdle: true`, state `dirty: true` với `editedFiles: ["src/a.ts"]`, `remindedEditAt: null`, `nowMs - lastEditAt <= 30m`                                                                                                                                                                  | Ghi `remindedEditAt = lastEditAt` vào `.verify_state.json` và trả `{"decision":"continue","reason":"..."}` (`<= 5` dòng)                                                                                                                                                                                       | Chỉ có 2 keys `decision` và `reason` (strict protojson)                                                                                                                                   |
| **TC-SG-02**     | `stop-gate.js` (Anti-Loop & Cross-Turn Stale Guards) | Bất kỳ 1 trong các trường hợp: `continuationActive: true`, `fullyIdle: false`, `terminationReason: "USER_CANCELED" \| "ERROR" \| "MAX_INVOCATIONS"`, `dirty: false`, `editedFiles: []`, **Turn 2 sau khi đã nhắc (`remindedEditAt === lastEditAt` dù `continuationActive: false`)**, **quá hạn TTL (`nowMs - lastEditAt > 30m`)**, thiếu file state, JSON hỏng | Trả `"{}"`, `exitCode === 0`                                                                                                                                                                                                                                                                                   | Chống cả vòng lặp trong cùng turn lẫn nagging loop across turns                                                                                                                           |
| **TC-AF-01..04** | `fitness.test.ts`                                    | Quét toàn bộ `src/**` hiện tại cho AF-01, AF-02 (theo `isClientBoundaryFile`), AF-03 (non-test `src/lib/core/**`), AF-04 (non-test `*.server.*`)                                                                                                                                                                                                               | `expect(violations).toEqual([])` cho cả 4 luật                                                                                                                                                                                                                                                                 | AF-02 bao phủ cả `hasUseClientDirective` (`src/app/_components/**`, `src/lib/features/**`) lẫn `src/components/**`, `src/lib/store/**`, `src/app/features/**`                             |
| **TC-AF-NP**     | `fitness.test.ts` (Negative & Precision Probes)      | Fixture vi phạm AF-01..AF-04 (static, `import type`, relative `../`, dynamic `import()`, `export ... from`, `.server.mts`, comment trước `"use client"` trong `*.server.ts`) và fixture hợp lệ (`export const x = "from '@/lib/features/a'"`, `"use client"` trong thân hàm `*.server.ts`, comment, `.serverChapter`)                                          | Mỗi luật bắt đúng `rule` vi phạm (non-empty); mọi fixture hợp lệ trả `[]`                                                                                                                                                                                                                                      | Chứng minh AST `ts.createSourceFile` không ăn xuyên dòng và không false positive                                                                                                          |

---

### 9. Kế Hoạch Kiểm Thử Co-Located & Verification Plan

#### 9.1 Co-Located Unit Tests & Architecture Suite

- `.agents/scripts/hooks/verify-state.test.ts` (cạnh `verify-state.js`)
- `.agents/scripts/hooks/session-start.test.ts` (cạnh `session-start.js`)
- `.agents/scripts/hooks/post-tool-use.test.ts` (cạnh `post-tool-use.js`)
- `.agents/scripts/hooks/stop-gate.test.ts` (cạnh `stop-gate.js`)
- `tests/architecture/fitness.test.ts` (cạnh `architectureRules.ts`)

#### 9.2 Wiring Probes (Bắt buộc theo `evidence-bar.md` §4.5.3)

1. **Hook CLI Wiring Probe (`.agents/` cwd)**: Trong mỗi `*.test.ts` của 3 hook, chạy `spawnSync("node", ["scripts/hooks/<name>.js"], { cwd: path.join(REPO_ROOT, ".agents"), input: JSON.stringify(payload), encoding: "utf8" })` và xác nhận `status === 0` cùng JSON output hợp lệ theo strict protojson.
2. **`.agents/hooks.json` Schema Probe**: Kiểm tra `.agents/hooks.json` parse thành công, giữ nguyên `"code-freeze-guard"`, `SessionStart` và `Stop` là mảng Flat handler objects, `PostToolUse` là mảng Grouped có đủ 9 tool names, và mọi `command` đều trỏ tới file tồn tại dưới `.agents/`.
3. **Vitest Auto-Discovery Probe**: Chạy `npx vitest list tests/architecture/fitness.test.ts .agents/scripts/hooks/ --filesOnly` xác nhận tất cả 5 test files mới được `npm run test:run` tự động chạy.
4. **Full Verify & Docs Gate Probe** (PowerShell 5.1 dùng `;`):
   ```powershell
   npm run type-check; npm run lint; npx vitest run .agents/scripts/ tests/architecture/ scripts/verify-docs.test.ts --reporter=dot; npm run verify
   ```
   Xác nhận `npm run verify` thực thi tuần tự `type-check` → `lint` → `test:run` → `node scripts/verify-docs.mjs` và thoát `0`.

#### 9.3 Negative Probes (Bắt buộc theo `evidence-bar.md` §4.5.3)

1. **PostToolUse Sensor & Verify-Command Negative Probes** (`post-tool-use.test.ts`): Kiểm chứng 5 pattern DLP Secret, Dead shadcn (`bg-card`, `text-muted-foreground`), `console.log(`, `: any` / `as any` đều kích hoạt `overwriteResult` (secret thật bị che hoàn toàn); kiểm chứng `src/lib/utils/logger.ts` (với `/* eslint-disable no-console */`) và regex literal `/['"`]/`trả`{}`; kiểm chứng `npm run type-check; npm run lint`và`npm run type-check; echo ok`**KHÔNG** xóa`dirty`.
2. **Verify-State Boundary Negative Probes** (`verify-state.test.ts`): Kiểm chứng `artifactDirectoryPath` trỏ vào `REPO_ROOT`, `../` traversal, hoặc symlink trỏ vào repo đều bị chặn với `null`/`false` và không tạo file nào trong repo.
3. **Stop Gate Anti-Loop & Cross-Turn Negative Probes** (`stop-gate.test.ts`): Kiểm chứng `continuationActive: true`, `terminationReason: "USER_CANCELED"` / `"ERROR"`, Turn 2 với `remindedEditAt === lastEditAt` dù `continuationActive: false`, và state quá hạn TTL `> 30m` đều trả `{}` dù `.verify_state.json` đang `dirty: true`.
4. **Architecture Fitness Negative Probes** (`tests/architecture/fitness.test.ts`): Kiểm chứng mỗi luật AF-01..AF-04 bắt đúng import/directive vi phạm tổng hợp (alias `@/...`, `import type`, relative `../`, dynamic `import()`, `export ... from`, `.server.mts`, comment trước `"use client"` trong `*.server.ts`) và không false positive trên `export const s = "from '@/lib/features/x'"` hay `"use client"` bên trong thân hàm.

---

### 10. Rủi Ro Tiềm Ẩn & Phương Án Phòng Ngừa

#### 10.1 Adversarial Timelines (Đối kháng đồng thời / TOCTOU / Thất bại)

```text
Cơ chế 1: Concurrent PostToolUse writes vào .verify_state.json
T1: Hai lệnh edit_file chạy gần nhau ghi vào scratch/.verify_state.json
T2: Lần ghi A đang ghi dữ liệu, lần đọc B đọc cùng thời điểm hoặc renameSync gặp transient lock trên Windows
T3: writeVerifyStateAtomic ghi ra file tạm duy nhất (.pid.ts.rand.tmp) rồi renameSync; đọc lỗi parse JSON rơi vào catch và fail-safe trả null
Kết cục: Không bao giờ để lại file .verify_state.json bị cắt dở; hook luôn trả JSON hợp lệ và thoát exitCode 0 -> An toàn

Cơ chế 2: Stop Hook Continuation & Cross-Turn Stale Guard
T1: Turn 1 agent sửa src/a.ts (PostToolUse đặt dirty: true, lastEditAt = t1, remindedEditAt = null) rồi dừng (NO_TOOL_CALL, continuationActive: false)
T2: Stop hook ghi remindedEditAt = t1 rồi trả {"decision":"continue","reason":"..."}; sang Turn 2 user gửi câu hỏi mới khiến Antigravity reset continuationActive = false
T3: Turn 2 dừng -> evaluateStopGate thấy remindedEditAt === lastEditAt (hoặc quá TTL 30m nếu Turn 1 bị USER_CANCELED) -> trả {}
Kết cục: Tối đa 1 lần nhắc cho mỗi đợt edit (cả trong turn lẫn across turns), chỉ kích hoạt lại khi có edit mới -> An toàn

Cơ chế 3: PowerShell 5.1 Exit-Code Masking với chuỗi `;`
T1: Agent sửa src/a.ts gây lỗi TS (dirty: true) rồi chạy `npm run type-check; npm run lint` trên Windows PowerShell 5.1
T2: `type-check` exit 2 nhưng `lint` exit 0 -> toàn bộ `run_command` thoát 0 (`payload.error` rỗng)
T3: isVerificationCommand chỉ xét segment cuối cùng sau `;` (`npm run lint`), không khớp lệnh verify -> giữ nguyên dirty: true
Kết cục: Không bị bypass xóa cờ dirty trên Windows PowerShell 5.1 -> An toàn

Cơ chế 4: Symlink / Path Injection vào artifactDirectoryPath
T1: Payload hook truyền artifactDirectoryPath trỏ vào thư mục trong repo hoặc symlink dẫn ra ngoài DEFAULT_ARTIFACT_ROOTS
T2: PostToolUse gọi markConversationDirty trước khi quét file
T3: resolveSafeVerifyStatePath canonicalize qua inspectTargetPath & resolveCanonicalPath, phát hiện withinRepo || isSymlinkEscape || !withinAllowedRoots -> trả null
Kết cục: Không có file trạng thái nào được tạo trong repo hay đường dẫn trái phép -> An toàn
```

#### 10.2 Risk Register & Technical Controls

| Rủi ro                                                                                                           |     Mức độ     | Technical Control đã gắn `[SRC]` / Verification Probe                                                                                                                                                                                                                                                                                         |
| :--------------------------------------------------------------------------------------------------------------- | :------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1 — Sai schema `protojson` hoặc unknown key khiến Antigravity nuốt output (fail-open im lặng)**               |    **Cao**     | Chỉ emit đúng keys chuẩn Antigravity (`hooks.md` dòng 279–317, 460–470): `{}` / `{ injectSteps }` / `{ overwriteResult }` / `{ decision, reason }`; xác minh bằng `Object.keys()` strict assertions + spawn test trong `session-start.test.ts`, `post-tool-use.test.ts`, `stop-gate.test.ts` (Wiring Probe #1).                               |
| **R2 — Ghi nhầm `.verify_state.json` vào trong repo gây bẩn git tree**                                           |    **Cao**     | `resolveSafeVerifyStatePath` trong `verify-state.js` bắt buộc `inspectTargetPath()` từ `.agents/scripts/guard-paths.js:172-218` (`!withinRepo && !isSymlinkEscape`) + canonical check dưới `DEFAULT_ARTIFACT_ROOTS`; xác minh bằng Negative Probe `TC-VS-03`.                                                                                 |
| **R3 — Lộ chuỗi API key / private key thật vào `overwriteResult` (lưu vào trajectory)**                          |    **Cao**     | `scanSourceContent` trong `post-tool-use.js` chỉ ghi mã luật + số dòng (`DLP_SECRET L<n>`), cấm đưa chuỗi match vào output; xác minh bằng Negative Probe `TC-PTU-02` (`expect(overwriteResult).not.toContain(secretValue)`).                                                                                                                  |
| **R4 — `Stop` hook gây vòng lặp vô hạn, nagging across turns, hoặc chặn `USER_CANCELED` / background subagents** |    **Cao**     | `evaluateStopGate` yêu cầu đồng thời 6 điều kiện (`NO_TOOL_CALL`, `continuationActive !== true`, `fullyIdle !== false`, `dirty && editedFiles.length > 0`, `remindedEditAt !== lastEditAt`, và `nowMs - lastEditAt <= STOP_REMINDER_TTL_MS`) + ghi `markConversationReminded`; xác minh bằng Negative Probe `TC-SG-02`.                       |
| **R5 — False positive của Fast Sensor trên `logger.ts`, comment, string literals, hay regex literals**           | **Trung bình** | Dùng `ts.createSourceFile` (lazy-load trên `.ts`/`.tsx` non-test) quét `DEAD_SHADCN` đúng trên string/template literals như `scripts/vikini-design-lint.mjs:105-123`, tôn trọng `eslint-disable no-console` (`src/lib/utils/logger.ts:3,84,93,153`), và bỏ qua `*.test.*`/`*.spec.*`; xác minh bằng `TC-PTU-01`, `TC-PTU-03`, `TC-PTU-04`.    |
| **R6 — `PostToolUse` ghi đè stdout `run_command` hoặc bị bypass xóa `dirty` qua `;` / `\|\| true`**              | **Trung bình** | Nhánh `run_command` luôn trả `"{}"`; `isVerificationCommand` từ chối `\|\|`/`\|`/`>`/`<`, chỉ xét segment cuối sau `;` (chống PowerShell 5.1 exit-code masking), và khớp chính xác token lệnh verify; xác minh bằng Negative Probe `TC-PTU-05`.                                                                                               |
| **R7 — File `.js` mới gây lỗi `tsc --noEmit` hoặc tải `typescript` làm chậm `run_command`**                      | **Trung bình** | Mọi `.agents/scripts/hooks/*.js` bật `// @ts-check` (`tsconfig.json:4,31`); lazy-load `typescript` chỉ trên nhánh scan `.ts`/`.tsx` non-test (`run_command`/non-`src/` không tải `typescript`); giới hạn đọc `<= 4KB` cho `SessionStart` và `<= 512KB` cho `PostToolUse`; xác minh bằng `npm run type-check` và test `post-tool-use.test.ts`. |
| **R8 — `docs/CHANGELOG.md` vượt ngưỡng `35,000` bytes làm fail `verify-docs.mjs` trong `npm run verify`**        | **Trung bình** | Baseline hiện `26,571` bytes (`[CMD]` `node scripts/verify-docs.mjs`); giữ entry Wave 2 `<= 1,200` bytes và xác minh tự động bằng bước `npm run verify` (chạy `scripts/verify-docs.mjs:395`).                                                                                                                                                 |

---

## Audit History

### Audit Run 1

[REVIEWER_MODEL: Gemini 4 (inherit)]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-vikini-governance-v3-wave-2-sensors-fitness-verify.md` ➔ `exit 0`:
  - `[PASS] SECTIONS 7/7`
  - `35/35 [PASS] LINE_REF`
  - `[INFO] CRITIC_REQUIRED yes (.agents/hooks.json, .agents/scripts/hooks/*)`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`
- Revision 1 (chưa có lỗi cũ từ lượt trước).

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                                                                                  | Bằng chứng      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :-- | :------------- | :------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MAJOR] | `C:/Users/wyemh/.gemini/antigravity/builtin/skills/agy-customizations/docs/hooks.md:436-443`                                                                 | `[SRC]` `[ADV]` | **Stale state across turns trên `Stop` hook**: Theo `hooks.md:440-443`, `continuationActive` chỉ là `true` trong cùng turn và tự reset về `false` khi user gửi tin nhắn mới. `ConversationVerifyState` (§6.2) không lưu mốc đã nhắc (`remindedEditAt`) hoặc TTL, nên sau khi `Stop` hook nhắc 1 lần (hoặc turn kết thúc do `USER_CANCELED`/`ERROR`, hoặc user verify ngoài terminal), trạng thái `dirty: true` còn nguyên khiến mọi lượt hỏi-đáp tiếp theo ở Turn 2..N bị ép `decision: "continue"` lặp lại. Cần thêm trường chống nhắc lặp theo `lastEditAt` (ví dụ `remindedEditAt: number                                                                                                                                                                                                                                                                                                                                                                                                                                                           | null`+`markConversationReminded`) hoặc TTL và test case tương ứng trong `TC-SG-02`. |
| 2   | DEFECT         | [MAJOR] | `package.json:27`, `.agents/scripts/command-policy.js:503`                                                                                                   | `[SRC]` `[ADV]` | **Bypass xóa `dirty` trên Windows PowerShell 5.1 với chuỗi `;`**: Kế hoạch §6.4 và `TC-PTU-05` cho phép `npm run type-check; npm run lint` xóa `dirty: false` khi `payload.error` rỗng. Trên Windows PowerShell 5.1, `;` không dừng khi lệnh đầu thất bại: nếu `npm run type-check` exit 2 nhưng `npm run lint` exit 0, toàn bộ `run_command` thoát `0` (`error` rỗng) và `post-tool-use.js` xóa nhầm cờ `dirty`. Cần siết `isVerificationCommand`: với chuỗi `;`, chỉ xóa `dirty` khi lệnh verify hợp lệ là **segment cuối cùng** (hoặc lệnh đơn / chuỗi short-circuit `&&` không kèm `                                                                                                                                                                                                                                                                                                                                                                                                                                                               |                                                                                     | `, pipe, redirect) và bổ sung Negative Probe cho `npm run type-check; npm run lint`và`npm run type-check; echo ok`trong`TC-PTU-05`. |
| 3   | DEFECT         | [MAJOR] | `src/app/features/chat/components/FilePreviewArea.tsx:9`, `src/lib/features/files/useFileUpload.ts:5`, `package.json:115`                                    | `[SRC]`         | **Lỗi regex `extractImportSpecifiers`, thiếu đặc tả `hasUseClientDirective` và phạm vi AF-02**: (a) Regex §6.6 dùng `(?:import\|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']` sẽ khớp `export function`/`export const` rồi ăn xuyên nhiều dòng tới chữ `from "..."` đầu tiên (bắt nhầm string UI hoặc nuốt mất `import` ở giữa); nên dùng `ts.createSourceFile` từ `typescript` (`package.json:115`, không thêm dependency) hoặc tách riêng pattern re-export `export\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?\|\{[^}]*\})\s+from`. (b) `hasUseClientDirective` chưa đặc tả kiểm tra directive prologue (bỏ BOM/comments ở đầu file, tránh miss `FilePreviewArea.tsx:9` và tránh false positive nếu `*.server.ts` chứa chuỗi `"use client"` trong thân file). (c) Phạm vi AF-02 giữa §3.1 (11 thư mục, thiếu `src/app/_components/`, `src/app/error.tsx`, 6 file `"use client"` trong `src/lib/features/**`) và §8 chưa thống nhất; cần chốt danh sách mục tiêu + quy tắc khớp `\.server(?:\.[mc]?[jt]sx?)?$` và chính sách `import type`. |
| 4   | DEFECT         | [MAJOR] | `src/lib/utils/logger.ts:3,84,93,153`, `scripts/vikini-design-lint.mjs:105-123`, `.agents/scripts/code-freeze-guard.js:777,924-942`                          | `[SRC]`         | **`PostToolUse` Fast Sensor gây false positive trên `logger.ts`, lệch phạm vi `DEAD_SHADCN` và thiếu đặc tả trích xuất/đọc đĩa an toàn**: (a) `src/lib/utils/logger.ts:3` dùng `/* eslint-disable no-console */` và gọi `console.log` tại dòng 84, 93, 153; xóa toàn bộ comments trước khi chạy `NO_CONSOLE_LOG` sẽ kích hoạt `overwriteResult` báo lỗi giả khi sửa `logger.ts`. (b) `scripts/vikini-design-lint.mjs:105-123` chỉ quét `findDeadShadcnClasses` trên string `Literal` và `TemplateElement`, không quét trên toàn bộ `commentFree` (code thô); đồng thời `stripCommentsAndMaskStrings` cần bảo vệ cơ bản trước regex literal chứa dấu nháy (`/['"`]/`). (c) §6.4 chưa đặc tả cách trích xuất `targetFile`/`command`từ`toolCall.args` (`Path`, `TargetFile`, `AbsolutePath`, `file_path`, `CommandLine`, `command`+`unwrapJsonString`) và chốt an toàn trước khi đọc file từ đĩa (`inspectTargetPath`kiểm tra`withinRepo && !isSymlinkEscape && !isSecretPath`, `statSync().isFile() && size <= MAX_SCAN_FILE_BYTES`).                    |
| 5   | DEFECT         | [MINOR] | `C:/Users/wyemh/.gemini/antigravity/builtin/skills/agy-customizations/docs/hooks.md:181-188`, `.agents/scripts/code-freeze-guard.js:130-139,220-228,638-720` | `[SRC]`         | `DEFAULT_ARTIFACT_ROOT` chỉ cho phép `~/.gemini/antigravity/brain`, chưa bao gồm `antigravity-cli/` và `antigravity-ide/` theo `hooks.md:181-188`. Ngoài ra nên ghi chú ở §3.2 rằng 13/14 file kế hoạch (`.agents/**`, `tests/**`, `package.json`, `.github/workflows/ci.yml`) thuộc Sensitive Surfaces (`force_ask`) của `code-freeze-guard.js:638-720`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 6   | RISK_DISMISSED | [MINOR] | `.agents/hooks.json:1-16`, `.agents/scripts/package.json:1-3`, `.agents/scripts/code-freeze-guard.test.ts:1484-1492`                                         | `[SRC]` `[CMD]` | Cấu trúc `.agents/hooks.json` (Flat cho `SessionStart`/`Stop`, Grouped cho `PostToolUse`), đường dẫn `node scripts/hooks/<name>.js` theo `cwd` = `.agents/`, và ESM module từ `.agents/scripts/package.json` đều khớp `hooks.md:85-133` và giữ nguyên matcher 14 tools của `"code-freeze-guard"`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 7   | RISK_DISMISSED | [MINOR] | `.github/workflows/ci.yml:27-34`, `scripts/verify-docs.mjs:381-400`                                                                                          | `[SRC]` `[CMD]` | Baseline `node scripts/verify-docs.mjs` thoát `0` (`docs/CHANGELOG.md` hiện `26,571` bytes `< 35,000` bytes); bổ sung vào `package.json:27` và `.github/workflows/ci.yml` tương thích `command-policy.js:503`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                             | Kết quả | Bằng chứng                                                                          | Chi tiết                                                                                                                                                                                                  |
| :------------------------------ | :-----: | :---------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7)    |  PASS   | `[CMD]` `verify-plan.mjs`                                                           | Đủ 7/7 mục, 35/35 `LINE_REF` khớp, `CRITIC_REQUIRED yes`.                                                                                                                                                 |
| S1: Cold-start & Build          |  PASS   | `[CMD]` `npm run type-check`, `node scripts/verify-docs.mjs`, `npx vitest run`      | Baseline `tsc --noEmit` exit 0, `verify-docs.mjs` exit 0, 196/196 governance tests passed; `tsconfig.json:4,28,31` và `vitest.config.ts:11` khớp.                                                         |
| S2: Runner Lifecycle & Teardown |  FAIL   | `[SRC]` `hooks.md:436-443`, `[ADV]`                                                 | `Stop` hook thiếu chốt chống stale `dirty` across turns (Finding #1); `PostToolUse` `isVerificationCommand` bị bypass khi lệnh verify đứng trước `;` trên PowerShell 5.1 (Finding #2).                    |
| S3: Database & Temporal Logic   |   N/A   | `[SRC]` Plan §5                                                                     | Không chạm Supabase schema, migration, RLS hay truy vấn DB.                                                                                                                                               |
| S4: Cross-Task State Flow       |  FAIL   | `[SRC]` `logger.ts:3,84`, `FilePreviewArea.tsx:9`, `vikini-design-lint.mjs:105-123` | Lỗi regex `extractImportSpecifiers` + thiếu đặc tả `hasUseClientDirective`/AF-02 (Finding #3); false positive `logger.ts` và phạm vi `DEAD_SHADCN` (Finding #4).                                          |
| S5: Security Boundary & Auth    |  FAIL   | `[SRC]` `code-freeze-guard.js:777,924-942`, `guard-paths.js:172-218`                | Chưa đặc tả chốt `withinRepo && !isSymlinkEscape && !isSecretPath` + giới hạn dung lượng trước khi `post-tool-use.js` đọc file từ đĩa và cách extract `toolCall.args` (Finding #4).                       |
| S6: External Resilience & Cap   |   N/A   | `[SRC]` `.agents/hooks.json`                                                        | Không gọi AI provider hay Next.js serverless API; hook CLI đặt `timeout: 5`.                                                                                                                              |
| Domain: Open Inquiry (Vikini)   |  PASS   | `[CMD]` `git grep` trên `src/`                                                      | Đã xác minh trực tiếp baseline 0 vi phạm production cho AF-01..AF-04 (`src/lib/core/strataClient.test.ts:9` và `strataQueue.test.ts:3` đều là test file); không chạm UI text song ngữ hay model registry. |

#### 3. Adversarial Timelines & Commands Executed

```text
Cơ chế A (Đồng thời / Cross-Turn State): Stop Hook sau khi continuationActive reset
T1: Turn 1 agent sửa src/a.ts -> PostToolUse đặt dirty: true, lastEditAt = t1.
T2: Turn 1 dừng (hoặc USER_CANCELED); Stop hook nhắc 1 lần (hoặc bỏ qua), dirty vẫn là true.
T3: Turn 2 user gửi câu hỏi đọc-chỉ -> Antigravity reset continuationActive = false (hooks.md:441); agent trả lời xong -> Stop hook vẫn thấy dirty: true và ép decision: "continue".
Kết cục: Nagging loop across turns trên mọi câu hỏi mới -> Lỗi ([MAJOR], Finding #1).

Cơ chế B (TOCTOU / Exit Code Masking): PowerShell 5.1 `;` trong isVerificationCommand
T1: Agent sửa src/a.ts gây lỗi TypeScript -> dirty: true.
T2: Agent chạy `npm run type-check; npm run lint` trên Windows PowerShell 5.1 -> type-check exit 2, lint exit 0 -> toàn lệnh thoát 0 (`payload.error` rỗng).
T3: PostToolUse tách theo `;`, thấy segment 1 là `npm run type-check` và `error` rỗng -> đặt dirty: false.
Kết cục: Xóa nhầm trạng thái dirty dù type-check thất bại -> Lỗi ([MAJOR], Finding #2).

Cơ chế C (Thất bại giữa chừng & Cleanup): Atomic write `.verify_state.json`
T1: Hai lệnh edit_file ghi đồng thời vào scratch/.verify_state.json.
T2: Rename gặp lỗi tạm thời trên Windows hoặc quá trình ghi dừng giữa chừng.
T3: File tạm `.pid.ts.rand.tmp` được xóa trong catch; hook fail-open trả {} và exit 0.
Kết cục: Không để lại file JSON cắt dở -> An toàn (đã kiểm chứng thiết kế tại §6.2 & §10.1).

Cơ chế D (Môi trường Serverless): N/A — Hook và architecture test chạy cục bộ / GitHub Actions Node 24, không chạy trên Next.js serverless runtime.
```

- **Commands Executed (Allowlist)**:
  1. `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-vikini-governance-v3-wave-2-sensors-fitness-verify.md` ➔ `exit 0` (`SECTIONS 7/7`, `35/35 LINE_REF`, `CRITIC_REQUIRED yes`)
  2. `npm run type-check` ➔ `exit 0`
  3. `node scripts/verify-docs.mjs` ➔ `exit 0` (`48 files`, `0 broken links`, `CHANGELOG 26,571 bytes`)
  4. `npx vitest run .agents/scripts/ scripts/verify-docs.test.ts --reporter=dot` ➔ `exit 0` (`6 passed`, `196 tests passed`)
  5. `npx eslint --print-config tests/setup.ts` ➔ `exit 0` (`@typescript-eslint/no-explicit-any: 2`, `no-console: 2`)
  6. `git grep` baseline probes trên `src/components/ui/`, `src/lib/core/`, `src/lib/features/`, `src/app/`, `src/` (`use client`, `.server`, `console.log`, `: any`, `eslint-disable`, dead shadcn classes) + `git ls-files` + `git status -s`

#### 4. Kết Luận

Yêu cầu `@planner` cập nhật bản kế hoạch (Revision 2) để xử lý triệt để 4 lỗi `[MAJOR]` (Findings #1–#4) và cân nhắc góp ý `[MINOR]` (Finding #5) trước khi thẩm định lại.

[CHANGES_REQUESTED]

---

### Audit Run 2

[REVIEWER_MODEL: Gemini 4 (inherit)]

#### 1. Output verify-plan.mjs & Kiểm Chứng Lỗi Cũ

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-vikini-governance-v3-wave-2-sensors-fitness-verify.md` ➔ `exit 0`:
  - `[PASS] SECTIONS 7/7`
  - `48/48 [PASS] LINE_REF`
  - `[INFO] CRITIC_REQUIRED yes (.agents/hooks.json, .agents/scripts/hooks/*)`
  - `[PASS] CRITIC_FLOOR 6 findings with valid file:line`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`

| Lỗi cũ (Audit Run 1)                                                                                  | Trạng thái | Đối chiếu Revision 2 & Codebase                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :---------------------------------------------------------------------------------------------------- | :--------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finding #1 `[MAJOR]`: Stale state across turns trên `Stop` hook                                       | **ĐÃ SỬA** | §6.2 & §6.5 bổ sung `remindedEditAt`, `STOP_REMINDER_TTL_MS` (30m), `markConversationReminded`, tăng đơn điệu `lastEditAt`, kiểm tra đủ 6 điều kiện và Negative Probe Turn 2 + TTL tại `TC-SG-02` (khớp `hooks.md:436-443`).                                                                                                                                                                                                                                          |
| Finding #2 `[MAJOR]`: Bypass xóa `dirty` qua `;` trên PowerShell 5.1                                  | **ĐÃ SỬA** | §6.4 & `TC-PTU-05` siết `isVerificationCommand` chỉ xét `lastSegment` sau `;` (từ chối `\|\|`, `\|`, `>`, `<`, `` ` ``, `$(`), đồng thời thêm Negative Probe cho `npm run type-check; npm run lint` và `npm run type-check; echo ok`.                                                                                                                                                                                                                                 |
| Finding #3 `[MAJOR]`: Lỗi regex `extractImportSpecifiers`, `hasUseClientDirective`, phạm vi AF-02     | **ĐÃ SỬA** | §6.6 chuyển sang AST `ts.createSourceFile` (`node_modules/typescript/package.json:5,22-23` xác nhận `5.9.3`), kiểm tra directive prologue đầu `sourceFile.statements` (`FilePreviewArea.tsx:9`, `useFileUpload.ts:5`), chốt `isClientBoundaryFile` + `SERVER_MODULE_SPECIFIER_RE` + `import type` và Negative/Precision Probes ở `TC-AF-NP`.                                                                                                                          |
| Finding #4 `[MAJOR]`: False positive `logger.ts`, phạm vi `DEAD_SHADCN`, trích xuất & đọc đĩa an toàn | **ĐÃ SỬA** | §6.4 bổ sung `extractPostToolInput` (`unwrapJsonString` + `Path`/`TargetFile`/`file_path`/`CommandLine` khớp `code-freeze-guard.js:777,907-942`), chuỗi kiểm tra `inspectTargetPath` + `isSecretPath` + `stat.isFile() && size <= 512KB` trước khi đọc đĩa, lazy-load `typescript` quét `DEAD_SHADCN` chỉ trên AST string/template literals (khớp `vikini-design-lint.mjs:105-123`), và `isConsoleLogDisabledAtLine` tôn trọng `src/lib/utils/logger.ts:3,84,93,153`. |
| Finding #5 `[MINOR]`: `DEFAULT_ARTIFACT_ROOTS` & Sensitive Surfaces Note                              | **ĐÃ SỬA** | §6.2 mở rộng `DEFAULT_ARTIFACT_ROOTS` phủ `antigravity`, `antigravity-cli`, `antigravity-ide` (`hooks.md:181-188`); §3.2 ghi chú 13/14 file thuộc `force_ask` của `code-freeze-guard.js:130-139,220-228,638-720`.                                                                                                                                                                                                                                                     |

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                      | Bằng chứng      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :-- | :------------- | :------ | :----------------------------------------------------------------------------------------------- | :-------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `node_modules/typescript/package.json:5,22`                                                      | `[SRC]`         | Một số dòng tóm tắt ở §5 và §7 (Bước 4) vẫn giữ mô tả từ Revision 1 ("< 200ms", "4 điều kiện an toàn" / "4 gate conditions", "pure AST-lite/lexer scanners") thay vì đồng bộ câu chữ theo đặc tả §6 (lazy-load `ts.createSourceFile` trên `.ts`/`.tsx` non-test với `timeout: 5`s và 6 điều kiện `Stop` gate). Không ảnh hưởng đến chữ ký API (§6), Test Contract (§8) hay phạm vi file.                                                              |
| 2   | DEFECT         | [MINOR] | `C:/Users/wyemh/.gemini/antigravity/builtin/skills/agy-customizations/docs/hooks.md:284-289`     | `[SRC]`         | Vì `overwriteResult` thay thế toàn bộ kết quả gốc của tool edit (`hooks.md:284-287`), khi triển khai `formatSensorOverwriteResult` cần ghi rõ ở dòng đầu rằng thao tác ghi/sửa trên `<repoRelative>` đã hoàn tất kèm danh sách vi phạm (`<= 20` dòng) để agent không hiểu nhầm lệnh edit thất bại và thực hiện lặp lại.                                                                                                                               |
| 3   | RISK_DISMISSED | [MINOR] | `node_modules/typescript/package.json:22-23`, `tsconfig.json:4,6,8,31`                           | `[SRC]` `[CMD]` | `createRequire(import.meta.url)("typescript")` trong `.agents/scripts/hooks/post-tool-use.js` resolve ngược cây thư mục tới `node_modules/typescript/lib/typescript.js` độc lập với `cwd: .agents/`, chỉ lazy-load trên nhánh scan `.ts`/`.tsx` non-test nên nhánh `run_command`/non-`src/` không chịu tải compiler; `tsconfig.json` bật `esModuleInterop: true` và `allowJs: true` tương thích `// @ts-check` + JSDoc `typeof import("typescript")`. |
| 4   | RISK_DISMISSED | [MINOR] | `.agents/scripts/guard-paths.js:172-218,332-352`, `.agents/scripts/code-freeze-guard.js:638-720` | `[SRC]` `[CMD]` | Chuỗi kiểm tra trước khi đọc đĩa trong `post-tool-use.js` (`withinRepo && !isSymlinkEscape && !isSecretPath && stat.isFile() && size <= 512KB`) và kiểm soát ghi `.verify_state.json` ngoài repo (`DEFAULT_ARTIFACT_ROOTS`) chặn đọc secret, symlink escape và ghi bẩn git tree.                                                                                                                                                                      |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                             | Kết quả | Bằng chứng                                                                                                           | Chi tiết                                                                                                                                                                                                                                                                   |
| :------------------------------ | :-----: | :------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan Completeness Gate (7/7)    |  PASS   | `[CMD]` `verify-plan.mjs`                                                                                            | Đủ 7/7 mục, 48/48 `LINE_REF` khớp, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR` đạt.                                                                                                                                                                                              |
| S1: Cold-start & Build          |  PASS   | `[CMD]` `npm run type-check`, `node scripts/verify-docs.mjs`, `[SRC]` `node_modules/typescript/package.json:5,22-23` | Baseline `tsc --noEmit` và `verify-docs.mjs` thoát `0`; không thêm dependency mới (`typescript` `5.9.3` sẵn có trong `devDependencies`).                                                                                                                                   |
| S2: Runner Lifecycle & Teardown |  PASS   | `[SRC]` `hooks.md:436-443`, `[ADV]`                                                                                  | 6 điều kiện `Stop` gate + `remindedEditAt` + TTL 30m loại trừ vòng lặp trong turn và nagging across turns; `isVerificationCommand` chỉ xét `lastSegment` sau `;` chống exit-code masking trên PowerShell 5.1; ghi atomic `.tmp` + `renameSync` + dọn `.tmp` trong `catch`. |
| S3: Database & Temporal Logic   |   N/A   | `[SRC]` Plan §5                                                                                                      | Không chạm Supabase schema, migration, RLS hay truy vấn DB.                                                                                                                                                                                                                |
| S4: Cross-Task State Flow       |  PASS   | `[SRC]` `src/lib/utils/logger.ts:3,84,93,153`, `FilePreviewArea.tsx:9`, `scripts/vikini-design-lint.mjs:105-123`     | `ts.createSourceFile` xử lý chính xác AST import/export/directive prologue và string/template literals cho `DEAD_SHADCN`; `isConsoleLogDisabledAtLine` tránh false positive trên `logger.ts`.                                                                              |
| S5: Security Boundary & Auth    |  PASS   | `[SRC]` `.agents/scripts/guard-paths.js:172-218,332-352`, `.agents/scripts/code-freeze-guard.js:638-720,777,907-942` | Khóa đường dẫn `.verify_state.json` ngoài repo dưới `DEFAULT_ARTIFACT_ROOTS`; kiểm tra `withinRepo`/`!isSymlinkEscape`/`!isSecretPath`/`<= 512KB` trước khi đọc đĩa; che chuỗi secret trong `DLP_SECRET`; ghi rõ 13/14 file thuộc Sensitive Surfaces `force_ask`.          |
| S6: External Resilience & Cap   |   N/A   | `[SRC]` `.agents/hooks.json`                                                                                         | Không gọi AI provider hay Next.js serverless API; hook CLI đặt `timeout: 5`s và fail-open `exitCode: 0`.                                                                                                                                                                   |
| Domain: Open Inquiry (Vikini)   |  PASS   | `[CMD]` `git grep` trên `src/` (Audit Run 1)                                                                         | Baseline 0 vi phạm production cho AF-01..AF-04 theo đúng định nghĩa `isClientBoundaryFile`; không chạm UI song ngữ hay model registry.                                                                                                                                     |

#### 3. Adversarial Timelines & Commands Executed

```text
Cơ chế A (Cross-Turn State): Stop Hook với remindedEditAt & TTL
T1: Turn 1 agent sửa src/a.ts -> PostToolUse đặt dirty: true, lastEditAt = t1, remindedEditAt = null.
T2: Turn 1 dừng -> evaluateStopGate ghi remindedEditAt = t1 và trả {"decision":"continue",...}; Turn 2 user hỏi câu mới -> Antigravity reset continuationActive = false (hooks.md:441).
T3: Turn 2 dừng -> evaluateStopGate thấy remindedEditAt === lastEditAt -> trả {}; chỉ kích hoạt lại khi có edit mới (markConversationDirty tăng đơn điệu lastEditAt và reset remindedEditAt = null).
Kết cục: Tối đa 1 lần nhắc cho mỗi đợt edit (cả trong turn lẫn across turns) -> An toàn.

Cơ chế B (PowerShell 5.1 Exit-Code Masking): isVerificationCommand với `;`
T1: Agent sửa src/a.ts gây lỗi TS (dirty: true) và chạy `npm run type-check; npm run lint` trên PowerShell 5.1.
T2: type-check exit 2, lint exit 0 -> toàn bộ run_command thoát 0 (`payload.error` rỗng).
T3: isVerificationCommand tách top-level `;` và chỉ xét lastSegment (`npm run lint`) -> không khớp lệnh verify -> trả false, giữ dirty: true.
Kết cục: Không bị bypass xóa cờ dirty -> An toàn.

Cơ chế C (Symlink / Secret Disk Read & Atomic State): PostToolUse & verify-state.js
T1: Tool payload trỏ targetFile vào symlink tới `.env.local` hoặc artifactDirectoryPath trỏ vào trong repo.
T2: PostToolUse gọi inspectTargetPath + isSecretPath; verify-state.js gọi resolveSafeVerifyStatePath kiểm tra !withinRepo && !isSymlinkEscape && withinAllowedRoots.
T3: Cả hai từ chối ngay trước khi đọc/ghi đĩa -> trả `{}` / `null` và thoát `exitCode: 0`.
Kết cục: 0 byte đọc từ secret, 0 byte ghi vào repo -> An toàn.

Cơ chế D (Môi trường Serverless): N/A — Hook CLI và architecture fitness tests chạy cục bộ / GitHub Actions Node 24.
```

- **Commands Executed (Allowlist — Audit Run 2)**:
  1. `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-vikini-governance-v3-wave-2-sensors-fitness-verify.md` ➔ `exit 0` (`SECTIONS 7/7`, `48/48 LINE_REF`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR` PASS)
  2. Read-only inspection: `node_modules/typescript/package.json:1-100`, `docs/plans/active/2026-12-18-vikini-governance-v3-wave-2-sensors-fitness-verify.md:1-535` (kết hợp baseline `npm run type-check`, `node scripts/verify-docs.mjs`, `npx vitest run .agents/scripts/ scripts/verify-docs.test.ts` đã xác minh ở Audit Run 1 — workspace không có thay đổi mã nguồn).

#### 4. Kết Luận

Toàn bộ 4 lỗi `[MAJOR]` và 1 góp ý `[MINOR]` từ Audit Run 1 đã được xử lý đầy đủ; chỉ còn 2 góp ý `[MINOR]` không chặn phê duyệt. Do `CRITIC_REQUIRED yes` (chạm `.agents/**`), chuyển trạng thái sang `Awaiting Critic` để phiên `@reviewer` độc lập thực hiện **Independent Critic Pass**.

[AWAITING_CRITIC]

---

### Audit Run 3 (Independent Critic Pass)

[REVIEWER_MODEL: Gemini 4 (inherit) (critic)]

CRITIC_VERDICT: AGREE

#### 1. Output verify-plan.mjs & Kiểm Chứng Độc Lập

- `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-vikini-governance-v3-wave-2-sensors-fitness-verify.md` (trước khi ghi Audit Run 3) ➔ `exit 0`:
  - `[PASS] SECTIONS 7/7`
  - `48/48 [PASS] LINE_REF`
  - `[INFO] CRITIC_REQUIRED yes (.agents/hooks.json, .agents/scripts/hooks/*)`
  - `[PASS] CRITIC_FLOOR 3 findings with valid file:line`
  - `VERIFY_PLAN: PASS (0 failures, 0 warnings)`
- Độc lập đối chiếu toàn bộ hợp đồng Antigravity 2.0 Hooks tại `hooks.md` (dòng 1–489), Wave 1 live code (`.agents/hooks.json`, `.agents/scripts/{guard-paths.js,plan-scope.js,command-policy.js,code-freeze-guard.js,code-freeze-guard.test.ts}`, `scripts/{verify-plan.mjs,verify-docs.mjs,vikini-design-lint.mjs,vikini-design-lint.test.ts}`, `package.json`, `.github/workflows/ci.yml`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`) và baseline `src/**`: xác nhận 0 lỗi `[BLOCKER]` và 0 lỗi `[MAJOR]`.

#### Critic Findings

| #   | Loại           | Mức     | `file:line`                                                                                                                                           | Bằng chứng      | Lý do                                                                                                                                                                                                                                                                                                                                                                                                              |
| :-- | :------------- | :------ | :---------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DEFECT         | [MINOR] | `.agents/scripts/plan-scope.js:27,40`                                                                                                                 | `[SRC]`         | Khi triển khai `parsePlanStatus(headContent)` trong `.agents/scripts/hooks/session-start.js` (§6.3), nên hỗ trợ cả `Status` và `Trạng thái` trong 30 dòng đầu (khớp regex `plan-scope.js:27,40`) để plan dùng tiêu đề tiếng Việt trong `docs/plans/active/` không bị phân loại nhầm thành `"Unknown"`.                                                                                                             |
| 2   | DEFECT         | [MINOR] | `eslint.config.mjs:165`, `scripts/vikini-design-lint.mjs:105-124`                                                                                     | `[SRC]`         | File auto-generated `src/types/database.types.ts` hiện được ignore ở `eslint.config.mjs:165`; khi triển khai `scanSourceContent` cho `NO_EXPLICIT_ANY` trên `src/**`, cân nhắc bỏ qua file auto-generated này (nếu có chỉnh sửa từ `db:types`) để tránh cảnh báo không cần thiết, đồng thời giữ dòng đầu `overwriteResult` xác nhận thao tác edit đã hoàn tất (`hooks.md:284-287`).                                |
| 3   | RISK_DISMISSED | [MINOR] | `.agents/hooks.json:1-16`, `.agents/scripts/code-freeze-guard.test.ts:1484-1492`, `.agents/scripts/package.json:1-3`                                  | `[SRC]` `[CMD]` | Đã đối chiếu trực tiếp với Antigravity `hooks.md`: cấu trúc Flat (`SessionStart`, `Stop`) và Grouped (`PostToolUse`), `cwd` = `.agents/` (`node scripts/hooks/<name>.js`), strict `protojson` camelCase (`injectSteps`, `overwriteResult`, `decision`/`reason`), fail-open `exitCode: 0`, và ESM package scope đều chính xác; không làm hỏng matcher 14 tools của `code-freeze-guard` (`201/201` tests passed).    |
| 4   | RISK_DISMISSED | [MINOR] | `src/lib/utils/logger.ts:3,84,93,153`, `src/lib/core/strataClient.test.ts:9`, `src/lib/core/strataQueue.test.ts:3`, `scripts/verify-docs.mjs:381-400` | `[SRC]` `[CMD]` | Độc lập kiểm chứng bằng `git grep`, `npm run type-check`, `npm run lint`, và `node scripts/verify-docs.mjs`: 0 vi phạm baseline production trên `src/**` cho AF-01..AF-04 (2 kết quả ở `src/lib/core/` đều là test file), 0 false positive `console.log` ngoài `logger.ts` (có `/* eslint-disable no-console */` tại dòng 3), và `docs/CHANGELOG.md` hiện `26,571` bytes (`< 35,000` bytes, còn dư `8,429` bytes). |

#### 2. Plan Completeness Gate & Mental Simulation Matrix

| Mục                             | Kết quả | Bằng chứng                                                                                                                                                                                           | Chi tiết                                                                                                                                                                                                                                                                                                                                                                                          |
| :------------------------------ | :-----: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan Completeness Gate (7/7)    |  PASS   | `[CMD]` `verify-plan.mjs`                                                                                                                                                                            | Đủ 7/7 mục, `48/48` `LINE_REF` khớp, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR` PASS.                                                                                                                                                                                                                                                                                                                  |
| S1: Cold-start & Build          |  PASS   | `[CMD]` `npm run type-check`, `npm run lint`, `node scripts/verify-docs.mjs`, `[SRC]` `package.json:27,115-120`, `tsconfig.json:4,24,28,31`                                                          | Baseline `tsc --noEmit` exit `0`, `eslint .` exit `0` (0 errors), `verify-docs.mjs` exit `0`; `typescript` `5.9.3` sẵn trong `devDependencies` (`node_modules/typescript/package.json:5,22-23`), không thêm dependency mới.                                                                                                                                                                       |
| S2: Runner Lifecycle & Teardown |  PASS   | `[SRC]` `hooks.md:424-471`, `.agents/scripts/command-policy.js:503`, `[ADV]`                                                                                                                         | 6 điều kiện `Stop` gate (`NO_TOOL_CALL`, `continuationActive !== true`, `fullyIdle !== false`, `dirty && editedFiles.length > 0`, `remindedEditAt !== lastEditAt`, TTL 30m) chặn cả vòng lặp trong turn lẫn nagging across turns; `isVerificationCommand` chỉ xét `lastSegment` sau `;` chống exit-code masking trên PowerShell 5.1; ghi atomic `.tmp` + `renameSync` + xóa `.tmp` trong `catch`. |
| S3: Database & Temporal Logic   |   N/A   | `[SRC]` Plan §5                                                                                                                                                                                      | Không chạm Supabase schema, SQL migration, RLS hay truy vấn cơ sở dữ liệu.                                                                                                                                                                                                                                                                                                                        |
| S4: Cross-Task State Flow       |  PASS   | `[SRC]` `src/lib/utils/logger.ts:3,84,93,153`, `src/app/features/chat/components/FilePreviewArea.tsx:9`, `src/lib/features/files/useFileUpload.ts:5`, `scripts/vikini-design-lint.mjs:73-76,105-124` | AST `ts.createSourceFile` xử lý đúng directive prologue sau comment đầu file, mọi hình thức import/re-export/dynamic import/`ImportTypeNode`, và `DEAD_SHADCN` trên string/template literals; `isConsoleLogDisabledAtLine` tránh false positive trên `logger.ts`.                                                                                                                                 |
| S5: Security Boundary & Auth    |  PASS   | `[SRC]` `.agents/scripts/guard-paths.js:158-218,332-352`, `.agents/scripts/code-freeze-guard.js:130-149,638-720,777,907-942`                                                                         | Khóa đường dẫn `.verify_state.json` ngoài repo dưới `DEFAULT_ARTIFACT_ROOTS` (phủ `antigravity`, `antigravity-cli`, `antigravity-ide`); kiểm tra `withinRepo && !isSymlinkEscape && !isSecretPath && stat.isFile() && size <= 512KB` trước khi đọc đĩa; không lặp chuỗi secret trong `overwriteResult`; 13/14 file nhạy cảm tuân thủ `force_ask`.                                                 |
| S6: External Resilience & Cap   |   N/A   | `[SRC]` `.agents/hooks.json:1-16`                                                                                                                                                                    | Không gọi AI provider hay Next.js serverless API; mọi hook CLI chạy cục bộ với `timeout: 5`s và fail-open `exitCode: 0`.                                                                                                                                                                                                                                                                          |
| Domain: Open Inquiry (Vikini)   |  PASS   | `[CMD]` `git grep` độc lập trên `src/`                                                                                                                                                               | Xác nhận độc lập 0 vi phạm baseline production cho AF-01..AF-04 (`src/components/ui/`, `src/lib/core/`, client directories & `"use client"` hooks, `*.server.*`); không sửa UI text song ngữ hay model registry.                                                                                                                                                                                  |

#### 3. Adversarial Timelines & Commands Executed

```text
Cơ chế 1 (Đồng thời / Atomic State): Hai PostToolUse ghi đồng thời vào scratch/.verify_state.json
T1: Hai thao tác edit_file chạy liên tiếp gọi markConversationDirty cùng conversationId.
T2: File tạm duy nhất (.pid.ts.rand.tmp) được ghi và renameSync; trường hợp transient lock trên Windows ném lỗi ở renameSync.
T3: catch xóa file .tmp và fail-safe trả false; hook luôn emit JSON hợp lệ và exit 0.
Kết cục: Không để lại file JSON bán phần hoặc khóa cứng vòng lặp agent -> An toàn.

Cơ chế 2 (TOCTOU / Path & Exit-Code Bypass): Symlink escape & PowerShell 5.1 `;` masking
T1: Payload truyền artifactDirectoryPath là symlink trỏ vào repo, hoặc run_command chạy `npm run type-check; npm run lint` (type-check fail exit 2, lint exit 0 -> error rỗng).
T2: verify-state.js canonicalize cả artifactDirectoryPath lẫn scratch/.verify_state.json qua inspectTargetPath + resolveCanonicalPath -> phát hiện withinRepo / outside allowedRoots -> trả null (0 byte ghi).
T3: post-tool-use.js isVerificationCommand tách top-level `;` và chỉ xét lastSegment (`npm run lint`) -> không khớp lệnh verify -> giữ dirty: true.
Kết cục: Chặn cả thoát sandbox lẫn bypass xóa cờ dirty -> An toàn.

Cơ chế 3 (Thất bại giữa chừng / Cross-Turn Stop Loop): Stop hook sau khi continuationActive reset
T1: Turn 1 sửa src/a.ts (dirty: true, lastEditAt = t1); Turn 1 dừng -> Stop hook ghi remindedEditAt = t1 và trả {"decision":"continue",...}.
T2: Turn 2 user gửi câu hỏi mới khiến Antigravity reset continuationActive = false (hooks.md:441); Turn 2 kết thúc mà không sửa code thêm.
T3: evaluateStopGate kiểm tra remindedEditAt === lastEditAt (và TTL 30m) -> trả `{}` (exit 0).
Kết cục: Không phát sinh vòng lặp trong turn hay nagging across turns -> An toàn.

Cơ chế 4 (Môi trường Serverless): N/A — Hook CLI và Vitest architecture tests chạy trên Node 24 cục bộ và GitHub Actions, không chạy trên Next.js serverless runtime.
```

- **Commands Executed (Allowlist — Independent Critic Pass)**:
  1. `node scripts/verify-plan.mjs docs/plans/active/2026-12-18-vikini-governance-v3-wave-2-sensors-fitness-verify.md` ➔ `exit 0` (`SECTIONS 7/7`, `48/48 LINE_REF`, `CRITIC_REQUIRED yes`, `CRITIC_FLOOR` PASS)
  2. `npm run type-check` ➔ `exit 0`
  3. `npm run lint` ➔ `exit 0` (`0 errors`, `1 pre-existing curly warning` tại `studioActionExecution.ts:183`)
  4. `node scripts/verify-docs.mjs` ➔ `exit 0` (`48 files`, `0 broken links`, `CHANGELOG 26,571 bytes`)
  5. `npx vitest run .agents/scripts/ scripts/verify-docs.test.ts scripts/vikini-design-lint.test.ts --reporter=dot` ➔ `exit 0` (`7 passed`, `201 tests passed`)
  6. `npx eslint --print-config tests/setup.ts` ➔ `exit 0` (`@typescript-eslint/no-explicit-any: 2`, `no-console: 2`)
  7. `git status -s`, `git ls-files docs/plans`, `git ls-files -- src/lib/core/`, và chuỗi `git grep` độc lập kiểm chứng baseline AF-01..AF-04, `console.log`, và `eslint-disable` trên `src/`.

#### 4. Kết Luận

Thẩm định độc lập (Independent Critic Pass) xác nhận kế hoạch Wave 2 đạt đầy đủ yêu cầu kỹ thuật, hợp đồng Antigravity 2.0 Hooks, bảo mật đường dẫn và tính tương thích với codebase hiện tại (0 `[BLOCKER]`, 0 `[MAJOR]`, 2 lưu ý triển khai `[MINOR]`). Phê duyệt mở khóa triển khai theo phạm vi khai báo.

[PLAN_APPROVED]
