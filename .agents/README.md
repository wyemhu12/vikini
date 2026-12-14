# Vikini Multi-Agent Governance Hub (`.agents/`)

Thư mục `.agents/` là trung tâm điều hành, cấu hình và quản trị hệ thống đa tác tử (**Multi-Agent System - MAS**) của dự án **Vikini**, tuân thủ nguyên tắc Antigravity 2.0 và quy chuẩn quản trị nghiêm ngặt năm 2026.

---

## 1. Kiến Trúc Phối Hợp Đa Tác Tử (MAS Workflow)

Hệ thống phân định rõ ràng trách nhiệm giữa người dùng và các tác tử chuyên biệt:

```text
User (PM / QA) ──[Task]──▶ Orchestrator (Main Thread / Dispatcher)
                                  │
                        (Zero-Self-Execution)
                                  │
                                  ▼
                  [ Primary Planner: Subagent @planner ]
                  (model: inherit — giữ conversationId khi revise)
                                  │
                      (Uninterrupted Auto-Loop: Tối đa 10 vòng
                       tái sử dụng qua send_message + reactive wakeup)
                                  │
                                  ▼
                  [ Primary Reviewer: Subagent @reviewer ]
                  (Audit Run 1..N + node scripts/verify-plan.mjs)
                                  │
              ┌───────────────────┼───────────────────┐
              │                   │ CRITIC_REQUIRED   │ CRITIC_REQUIRED
              │                   │       yes         │       no
              ▼                   ▼                   ▼
     [CHANGES_REQUESTED]  [AWAITING_CRITIC]    [PLAN_APPROVED]
              │                   │                   │
              │      (Fresh Independent @reviewer     │
              │       — Critic Mode, zero history)    │
              │             ├── DISAGREE ─────────────┼──► (Về @planner)
              │             └── AGREE ────────────────┤
              ▼                                       ▼
    (Gửi lại @planner sửa)                   [ Pre-Flight Gate ]
                                                      │
                                                      ▼
                                             [ Trình PM Duyệt Code ]
                                                      │
                                                      ▼
                                             [ Unfreeze & Triển Khai ]
                                                      │
                                                      ▼
                                             [ npm run verify ]
```

### Các Vai Trò Cốt Lõi:

1. **User (Product Manager & QA)**: Đặt yêu cầu, định hướng sản phẩm, nghiệm thu chất lượng. Không chạm vào mã nguồn (Zero code touch).
2. **Orchestrator (Dispatcher & Lead Developer)**: Điều phối viên luồng chính. Tuyệt đối không tự lập kế hoạch (Zero-Self-Execution), bắt buộc dispatch sang Planner và Lead Reviewer (kết thúc lượt để hệ thống reactive wakeup khi subagent xong, không polling). Sau khi plan được duyệt, Orchestrator đóng vai trò Lead Developer thực thi code và gọi `manage_subagents(kill)` dọn phiên subagent.
3. **Technical Planner (Subagent `@planner`, `model: inherit`)**: Khảo sát codebase (`read_file`, `git grep`, `git ls-files`), tra cứu công nghệ trực tuyến năm 2026, soạn thảo và cập nhật kế hoạch triển khai chi tiết vào `docs/plans/`.
4. **Lead Reviewer (Subagent `@reviewer`, `model: inherit`) & Independent Critic Pass**: Thẩm định độc lập theo Objective, Fail Criteria và Verification Tools (`node scripts/verify-plan.mjs`), đối chiếu 6 kịch bản Mental Simulation (S1–S6), ghi trực tiếp `### Audit Run [X+1]` với tối thiểu 3 mục `#### Critic Findings` (`file:line`), cập nhật `- **Status**: Approved` (hoặc `Awaiting Critic` cho plan chạm Security/Governance/DB trước khi chạy Independent Critic Pass bằng một subagent `@reviewer` mới tinh không chia sẻ lịch sử qua `invoke_subagent`) và cấp thẻ `[PLAN_APPROVED]`.
5. **Subagent Nghiệm Thu Độc Lập (`@qa`)**: Hoạt động On-Demand (khi người dùng gọi `@qa`), thi hành 7 bước nghiệm thu đối chiếu, Verification Gate, Test Integrity Audit và xuất báo cáo `[QA_PASSED]`.

---

## 2. Bản Đồ Quy Tắc Quản Trị (Rules Catalog)

Mọi hoạt động trên codebase đều bị ràng buộc bởi 7 bộ quy tắc với giới hạn nghiêm ngặt **<= 16,000 ký tự** và **<= 24,000 UTF-8 bytes** mỗi tệp (3 tệp `always_on` `<= 28,000 ký tự` tổng cộng, tương đương ~54%–70% ngân sách `20,000` tokens `defaultRulesBudget` của Antigravity, kết hợp Progressive Disclosure qua `trigger: glob` và `trigger: model_decision`):

| Quy Tắc | Tên Tệp                                            | Cơ Chế Kích Hoạt (`trigger`)                                              | Trọng Tâm & Ràng Buộc Kỹ Thuật                                                                                                                                           |
| :------ | :------------------------------------------------- | :------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **00**  | [00-core.md](./rules/00-core.md)                   | `always_on`                                                               | Giao thức giao tiếp (Tiếng Việt + STE-lite), Tech Stack bất biến, Core Coding & Testing Invariants, Zero-Self-Execution, kỷ luật git.                                    |
| **01**  | [01-coding.md](./rules/01-coding.md)               | `glob` (`*.ts, *.tsx, *.js, *.mjs, **/*.ts, **/*.tsx, **/*.js, **/*.mjs`) | TypeScript strict (cấm `any`), xử lý lỗi với `toast.error()`, cấu trúc dự án, chuẩn kích thước tệp (150–400 dòng).                                                       |
| **02**  | [02-quality.md](./rules/02-quality.md)             | `always_on`                                                               | Quy trình Pre-Work, Verification Tiers (1-2-3), Test Failure Triage (Type A/B/C), quy chuẩn Governance.                                                                  |
| **03**  | [03-ui.md](./rules/03-ui.md)                       | `glob` (`*.tsx, *.css, **/*.tsx, **/*.css`)                               | Hệ thống Design Tokens, Tailwind v4 arbitrary syntax `bg-(--surface)`, cấm class shadcn chết, Framer Motion.                                                             |
| **04**  | [04-bilingual.md](./rules/04-bilingual.md)         | `model_decision`                                                          | Bắt buộc song ngữ đồng bộ (VI/EN) cho 100% văn bản giao diện, microcopy STE-lite và Fixed Bilingual UI Glossary.                                                         |
| **05**  | [05-plan-review.md](./rules/05-plan-review.md)     | `always_on`                                                               | Cơ chế Code Freeze Guard, Async Subagents (`send_message` / `invoke_subagent`), Independent Critic Pass, Native Plan Mode, Uninterrupted Auto-Loop (tối đa 10 vòng lặp). |
| **06**  | [06-writing-style.md](./rules/06-writing-style.md) | `glob` (`docs/*.md, docs/**/*.md, **/docs/*.md, **/docs/**/*.md`)         | Chuẩn viết STE-lite (VI & EN) cho tài liệu kỹ thuật, kế hoạch, changelog và bài học kinh nghiệm; chống bắt bẻ vụn vặt.                                                   |

---

## 3. Cơ Chế Chốt Chặn Tầng Nền Tảng (Code Freeze Guard)

Hệ thống sử dụng Hook tự động `PreToolUse` tại [code-freeze-guard.js](./scripts/code-freeze-guard.js) được kích hoạt qua [hooks.json](./hooks.json), áp dụng chính sách **Scoped Protection (Phương án 2)** kết hợp **Plan Scope Guard** và **Token-Level Command Whitelist**:

- **Trước khi có `[PLAN_APPROVED]`**:
  - Tự động cho phép (`allow`) ghi vào `docs/**` (chỉ tệp `.md`) và các artifacts lập kế hoạch.
  - Chặn lại và hỏi xác nhận (`ask`) với mọi thao tác ghi vào `src/**` hoặc lệnh ngoài allowlist token-level (`command-policy.js`), trừ Fast-Track Mode §1.1 (`edit_file`/`replace_file_content`, hỗ trợ `args.Edits`, chặn phần tử rỗng và API side-effect trên `.tsx`).
  - Mọi lỗi nội bộ hoặc lỗi parse trong hook đều thoát `exitCode: 0` kèm JSON fail-closed `{"decision":"ask",...}` để tránh cơ chế fail-open của Antigravity 2.0.
- **Sau khi có `[PLAN_APPROVED]` (`Plan Scope Guard`)**:
  - Chỉ tự động cho phép (`allow`) ghi vào các tệp không nhạy cảm đã được khai báo rõ với nhãn `[NEW]`/`[MODIFY]`/`[DELETE]` trong `## Technical Plan` của bản kế hoạch đang Approved (`plan-scope.js`); mọi tệp ngoài danh sách khai báo đều trả `ask`.
  - **Luôn Luôn Khóa Chặt (`ask`)**: Đối với 6 danh mục tệp nhạy cảm cốt lõi (so khớp không phân biệt hoa thường trên NTFS):
    - Tệp server chứa secret: `*.server.ts`.
    - Tệp cơ sở dữ liệu: `supabase/migrations/`, `*.sql`.
    - Hạ tầng kiểm thử (`TEST_INFRA_FILES`): `vitest.config.ts`, `eslint.config.mjs`, `package.json`, `tsconfig.json`, `.husky/pre-commit`, `.github/workflows/ci.yml`.
    - Hạ tầng harness & cấu hình (`PROTECTED_INFRA_FILES`): `scripts/code-freeze-guard.js`, `.husky/**`, `next.config.ts`, `package-lock.json`, `.npmrc`, `AGENTS.md`.
    - Tệp kiểm thử chịu Test Integrity Guard và cấu hình quản trị `.agents/**`.

---

## 4. Agent Task-to-Model Routing & Antigravity 2.0 Features

Hướng dẫn lựa chọn mô hình trí tuệ nhân tạo tối ưu chi phí và năng lực cho từng nhóm tác vụ của agent theo kiến trúc **Orchestrator–Worker Split** trên **Google Antigravity 2.0**:

### 4.1. Ma Trận Phân Bổ Tác Vụ Sang Model Tier (Gemini 4 Family)

| Nhóm Tác Vụ                                | Khuyến Nghị Model Tier | Mô Hình Cụ Thể (Antigravity 2.0)                                                                      | Cơ Sở Lựa Chọn                                                                                                                                                    |
| :----------------------------------------- | :--------------------: | :---------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lập kế hoạch kiến trúc (Planning)**      |    High / Thinking     | `Gemini 4 Carbon` / `Gemini 4 Argon` / `Gemini 4 Neon` (`@planner`, `model: inherit`)                 | Sử dụng Subagent `@planner` kế thừa model phiên chính để khảo sát codebase (`read_file`, `git grep`), tra cứu tài liệu 2026 và tái dùng phiên qua `send_message`. |
| **Thẩm định & Review (Reviewing)**         |     Premium / Full     | `Gemini 4 Carbon` / `Gemini 4 Argon` / `Gemini 4 Neon` (`@reviewer`, `model: inherit`) + Fresh Critic | Sử dụng Subagent `@reviewer` đối kháng logic S1–S6 độc lập, kết hợp Independent Critic Pass (`invoke_subagent` mới) cho plan nhạy cảm.                            |
| **Nghiệm thu & Săn lỗi độc lập (`@qa`)**   |     Premium / Full     | On-Demand `@qa` (`model: inherit`, ghi nhãn động `[QA_MODEL: <active-model>]`)                        | Nghiệm thu đối chiếu 7 bước, Verification Gate, Test Integrity Audit; báo cáo ghi rõ model thực tế `[QA_MODEL: <active-model>]`.                                  |
| **Phát triển tính năng & Debug phức tạp**  |       Full Model       | `Gemini 4 Carbon` / `Gemini 4 Argon` / `Gemini 4 Neon`                                                | Cần phân tích luồng dữ liệu đa tệp, xử lý race conditions và logic nghiệp vụ phức tạp.                                                                            |
| **Viết Unit Tests & Integration Tests**    |    Balanced / Full     | `Gemini 4 Neon` / `Gemini 4 Argon`                                                                    | Đòi hỏi hiểu sâu boundary conditions, Test Contract và chống specification gaming.                                                                                |
| **Thực thi nhanh, sửa lỗi nhỏ, docs & UI** |    Executor / Light    | `Gemini 4 Hydrogen` (Executor trong Orchestrator Mode)                                                | Tối ưu tốc độ thực thi bước theo plan đã duyệt, format, cập nhật văn bản và kiểm chứng nhanh.                                                                     |

> **Lưu ý kỹ thuật về `model: inherit` và Orchestrator Mode**:
>
> - Trường `model: inherit` trong YAML frontmatter của custom subagent (`.agents/agents/{reviewer,planner,qa}/agent.md`) giúp subagent kế thừa 100% model và mức độ suy luận đang chọn ở phiên chat chính, và ghi nhãn động (`[PLANNER_MODEL: <active-model>]`, `[REVIEWER_MODEL: <active-model>]`, `[QA_MODEL: <active-model>]`).
> - Các custom agent dùng 5 built-in tools chuẩn Antigravity 2.0 (`read_file`, `write_file`, `edit_file`, `run_command`, `search_web`) kèm `commandExecutionPolicy: sandbox`.
> - Trong **Orchestrator Mode** (Native Plan–Execute với `exit_plan_mode`), planner lý luận chọn `@planner` + `@reviewer` hoàn tất `[PLAN_APPROVED]` trước khi bàn giao sang executor nhanh (`Gemini 4 Hydrogen`) triển khai.

### 4.2. Định Tuyến Tính Năng Antigravity 2.0 (Workflows, Swarms & Browser)

- **Async Subagents**: Ưu tiên tái dùng `conversationId` qua `send_message` trong các vòng revise; kết thúc lượt để nhận thông báo nền (cấm polling); gọi `manage_subagents(kill)` sau khi xong (hợp nhất `workspace: "branch"`/`"share"` trước khi kill).
- **Dynamic Workflows (`/run-workflow`)**: Dùng cho tác vụ fan-out nhiều file/module cần đầu ra JSON Schema tất định (audit song ngữ, quét tokens).
- **Swarms (`/swarm`)**: Chỉ dùng khi user kích hoạt `/swarm`; readers/verifiers giữ `workspace: "inherit"`, authors sửa code song song dùng `workspace: "share"` hoặc `"branch"` (và chỉ sửa mã nguồn sau khi có `[PLAN_APPROVED]`).
- **Browser Subagent & `chrome-devtools` MCP**: Hỗ trợ kiểm tra giao diện/a11y/LCP nhanh; vẫn bắt buộc chạy `node scripts/visual-qa-runner.mjs` + Playwright `page.screenshot()` + `read_file` cho Visual QA Gate.

### 4.3. Nguyên Tắc Orchestrator–Worker Split & Nhận Thức Chi Phí (Cost Awareness)

- **Phân tách Orchestrator / Deep Reasoning vs. Fast Worker**: Dùng `Gemini 4 Carbon` / `Argon` / `Neon` cho lập kế hoạch, review và kiểm toán; dùng `Gemini 4 Hydrogen` làm executor thực thi nhanh khi đặc tả đã rõ.
- **Mặc định dùng Full Model khi chưa rõ ràng**: Tính đúng đắn của giải pháp luôn được ưu tiên hơn tiết kiệm chi phí (`Correctness > Cost savings`).
- **Chi phí phát sinh chủ yếu từ vòng lặp retry**: Việc chọn mô hình quá yếu dẫn đến thất bại kiểm thử nhiều lần (fix ➔ verify ➔ fail ➔ fix) sẽ tốn kém token và thời gian gấp nhiều lần so với việc hoàn thành chuẩn xác ngay từ lượt đầu bằng Full Model.
- **Tuyệt đối không dùng mô hình yếu cho phần nhạy cảm**: Các tác vụ liên quan đến bảo mật (Auth, RLS, Crypto, Migration) bắt buộc phải sử dụng Full Model.
