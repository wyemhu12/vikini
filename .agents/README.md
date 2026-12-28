# Vikini Multi-Agent Governance Hub (`.agents/`)

Thư mục `.agents/` là trung tâm điều hành, cấu hình và quản trị hệ thống đa tác tử (**Multi-Agent System - MAS**) của dự án **Vikini** (Governance V3 — Google Antigravity 2.0 & Orchestrator `Gemini 4 Neon`).

---

## 1. Kiến Trúc Phối Hợp Đa Tác Tử (MAS Risk-Tier Workflow)

Hệ thống phân định rõ 3 tầng rủi ro để tối ưu tốc độ mà vẫn khóa cứng bề mặt nhạy cảm:

```text
User (PM / QA) ──[Task]──▶ Orchestrator (Gemini 4 Neon High)
                                │
        ┌───────────────────────┼───────────────────────┐
        │ Tier 0 (Fast-Track)   │ Tier 1 (Standard)     │ Tier 2 (High-Risk: Auth, *.server.ts,
        │ UI/i18n <= 60 lines   │ Feature / Bugfix      │ DB Migrations, Chat Stream, .agents/**,
        ▼                       ▼                       │ **/AGENTS.md)
[ edit_file + type-check ] [ Native Plan Mode ]         ▼
                                │             [ @planner <-> @reviewer (max 10 vòng) ]
                                │                       │ CRITIC_REQUIRED yes
                                │                       ▼
                                │             [ Fresh Independent @reviewer Critic ]
                                │                       │ CRITIC_VERDICT: AGREE
                                └───────────┬───────────┘
                                            ▼
                           [ 1-Click User force_ask -> Unfreeze ]
                                            │
                                            ▼
                         [ Executor (Gemini 4 Hydrogen via exit_plan_mode) ]
                                            │
                                            ▼
                    [ PostToolUse Sensor -> Stop Gate -> npm run verify ]
```

### Các Vai Trò Cốt Lõi:

1. **User (Product Manager & QA)**: Đặt yêu cầu, phê duyệt mở khóa qua `force_ask`, nghiệm thu chất lượng (Zero code touch).
2. **Orchestrator (`Gemini 4 Neon (High)`)**: Điều phối luồng chính; giao việc chuẩn (`Tier 1`) qua `exit_plan_mode` cho **`Gemini 4 Hydrogen`**, giao đọc/kiểm tra UI cho `research` / `browser` (`Model: "flash"`), và giữ **Zero-Self-Execution** cho `Tier 2`.
3. **Technical Planner (`@planner`, `model: inherit`)**: Khảo sát mã nguồn cho **Tier 2** và ghi kế hoạch tại `docs/plans/active/` (`node scripts/verify-plan.mjs`).
4. **Independent Reviewer (`@reviewer`, `model: inherit`, `<= 3,800` chars)**: Thẩm định Contract-First độc lập cho **Tier 2** (`CRITIC_VERDICT: AGREE` + `[PLAN_APPROVED]`).
5. **Subagent Nghiệm Thu (`@qa`, `model: inherit`)**: Chỉ chạy On-Demand khi User gọi `@qa` (7 bước + Test Integrity Audit + `[QA_PASSED]`/`[QA_FAILED]`).

---

## 2. Bản Đồ Quy Tắc & Hierarchical `AGENTS.md`

- **Static Prefix `always_on` (`<= 6,000` ký tự tổng cộng, 0 bảng GFM)** — tối ưu Implicit Prefix Cache cho `Gemini 4 Neon (High)`:
  - [00-core.md](./rules/00-core.md) (`<= 2,500` chars, `always_on`): Giao tiếp VI/STE-lite, Vai trò, Tech Stack bất biến, 4 Layers, Core Invariants (`any`/`console.log`/`toast.error()`/`*.test.ts`), Banned Git, Token Efficiency.
  - [01-workflow.md](./rules/01-workflow.md) (`<= 3,500` chars, `always_on`): Risk Tiers 0/1/2, Orchestrator routing, Code Freeze pointers, chỉ thị `read_file` cho 4 `AGENTS.md` con & Skills, Verification Tiers, Visual QA Gate, Triage Loại A/B/C, Debug 3-Strike Circuit Breaker, Governance caps (`16,000` chars / `24,000` UTF-8 bytes/file; `always_on <= 6,000`; agents `<= 10,000`; `@reviewer <= 3,800`).
- **On-Demand Rule (`trigger: model_decision`)**:
  - [02-bilingual-writing.md](./rules/02-bilingual-writing.md): Chuẩn song ngữ VI/EN (`useLanguage()` + Fixed Bilingual UI Glossary) và chuẩn viết kỹ thuật STE-lite cho `docs/**`.
- **Hierarchical `AGENTS.md` (`<= 24,000` UTF-8 bytes/file, bắt buộc `read_file` trước khi sửa subtree)**:
  - [AGENTS.md](../AGENTS.md) (Root): Khối Next.js 16 + con trỏ non-discoverable.
  - [src/app/api/AGENTS.md](../src/app/api/AGENTS.md): Validate → Execute → Respond, `AppError`, Zod, auth, Redis rate limit, `maxDuration` (`800/300/60/30/10`), SSE abort.
  - [src/components/AGENTS.md](../src/components/AGENTS.md): Tokens Vikini 3.0 (`--bg`, `--surface`, `--line`), cấm `--border` & dead shadcn, Visual QA Playwright (`visual-qa-runner.mjs`, `stdio: "ignore"`, `page.screenshot()`, `read_file`).
  - [src/lib/AGENTS.md](../src/lib/AGENTS.md): Layer boundaries AF-01..AF-04 (`tests/architecture/fitness.test.ts`), TS strict, co-located tests, advisory file size caps.
  - [supabase/AGENTS.md](../supabase/AGENTS.md): Naming, RLS, Auto-Apply SQL Migrations (`--remote`, CLI v3+).

---

## 3. Hệ Thống Hooks & Cưỡng Chế (`PreToolUse`, `SessionStart`, `PostToolUse`, `Stop`)

Cấu hình tại [hooks.json](./hooks.json) với 4 sự kiện Antigravity 2.0:

- **`PreToolUse`** ([code-freeze-guard.js](./scripts/code-freeze-guard.js), [guard-paths.js](./scripts/guard-paths.js), [plan-scope.js](./scripts/plan-scope.js), [command-policy.js](./scripts/command-policy.js), [mcp-policy.js](./scripts/mcp-policy.js)): **V3.1 Ask-Once on Plan Approval** — phân cấp `deny` (thoát repo qua symlink, `.git`/`.gemini`) > `force_ask` (secrets `.env*`/`.npmrc`/keys luôn hỏi, MCP có tác dụng phụ, duyệt plan mới liệt kê trước các file guarded, file guarded chưa khai báo hoặc test weakening) > `ask` (ngoài phạm vi active plan) > `allow` (sau khi plan đã được User duyệt `force_ask` 1 lần, mọi file `[NEW]/[MODIFY]/[DELETE]` trong plan — kể cả `TEST_INFRA_FILES`, `PROTECTED_INFRA_FILES` / `**/AGENTS.md`, `.agents/**`, `*.server.*`, auth/proxy, migrations, clean/new tests — đều tự động `allow` không hỏi lặp; cùng Fast-Track và command whitelist).
- **`SessionStart`** ([session-start.js](./scripts/hooks/session-start.js)): Tiêm tóm tắt `<= 5` dòng các plan đang mở trong `docs/plans/active/` + cảnh báo stale `> 3` ngày.
- **`PostToolUse`** ([post-tool-use.js](./scripts/hooks/post-tool-use.js), [verify-state.js](./scripts/hooks/verify-state.js)): Theo dõi trạng thái `dirty` ngoài repo (`DEFAULT_ARTIFACT_ROOTS`), chạy Fast Sensor (DLP secrets, AST `DEAD_SHADCN`, `NO_CONSOLE_LOG`, `NO_EXPLICIT_ANY`), và chỉ xóa `dirty` khi segment cuối sau `;` là lệnh verify hợp lệ.
- **`Stop`** ([stop-gate.js](./scripts/hooks/stop-gate.js)): Nhắc chạy verify tối đa 1 lần mỗi đợt chỉnh sửa (`NO_TOOL_CALL`, `continuationActive !== true`, `fullyIdle !== false`, `remindedEditAt !== lastEditAt`, TTL 30m).

---

## 4. Định Tuyến Model (Gemini 4 Family)

| Vai Trò / Tác Vụ                      | Model & Thinking Level                                        | Cơ Sở                                                     |
| :------------------------------------ | :------------------------------------------------------------ | :-------------------------------------------------------- |
| **Orchestrator / Tier 1–2 Planning**  | `Gemini 4 Neon` (High) / `Gemini 4 Carbon` / `Gemini 4 Argon` | Tổng hợp phụ thuộc đa tệp và lập kế hoạch chính xác       |
| **Tier 2 Independent Critic & `@qa`** | `model: inherit` (`Gemini 4 Neon` High)                       | Giữ nguyên độ sâu phản biện bảo mật, DB, streaming        |
| **Code Execution theo Plan Đã Duyệt** | `Gemini 4 Hydrogen` (qua `exit_plan_mode`)                    | Tốc độ cao, chi phí thấp cho tác vụ đã rõ đặc tả          |
| **Read-Only Multi-File & UI Check**   | `research` / `browser` (`Model: "flash"`)                     | Bảo vệ ngữ cảnh `512K` và thinking budget của phiên chính |
