# Task Implementation Plans (`docs/plans/`)

Thư mục này lưu trữ các bản kế hoạch thực thi (Implementation Plans) cho dự án **Vikini**.

## Cấu Trúc Thư Mục

- **Mục lục tự động**: Xem toàn bộ danh sách kế hoạch đang mở và đã lưu trữ tại [INDEX.md](./INDEX.md) (tạo bởi `scripts/sync-plans-index.mjs`).
- **Kế hoạch đang hoạt động**: Đặt tại `./active/` (định dạng `YYYY-MM-DD-<task-name>-plan.md`).
- **Kế hoạch lịch sử**: Lưu trữ theo tháng tại `./archive/` (`YYYY-MM/`).

## Chu Trình Plan - Review - Revise Loop (Risk Tiers)

- **Tier 1 (Standard Feature / Bugfix)**: Khởi tạo qua Native Plan Mode (`exit_plan_mode`) vào `./active/` và mở khóa qua 1-click user `force_ask`.
- **Tier 2 (High-Risk: Auth, `*.server.ts`, DB Migrations, Chat Stream, `.agents/**`, `**/AGENTS.md`)**: Khởi tạo bởi `@planner` và thẩm định bởi Lead Reviewer (`@reviewer`, kèm Independent Critic Pass khi `CRITIC_REQUIRED yes`) trước khi thực thi (xem [01-workflow.md](../../.agents/rules/01-workflow.md)).
