---
trigger: always_on
description: Risk-tiered planning, Orchestrator routing, Pre-Work child AGENTS.md triggers, and verification gates.
---

# Workflow, Routing & Verification Gates

## Risk Tiers & Antigravity 2.0 Routing

- **Orchestrator (Neon)**: Plan/review on `Gemini 4 Neon (High)` (`inherit`); execute via `exit_plan_mode` (`Hydrogen`); run `research` / `browser` on `Model: "flash"`.
- **Tier 0 — Fast-Track Mode**: Direct `edit_file` (`<= 60` lines, non-empty, no side-effects) on `translations/{vi,en}.ts`, CSS, or client `.tsx`; run `npm run type-check`.
- **Tier 1 — Standard Feature/Bugfix**: Native Plan Mode (`exit_plan_mode`), plan in `docs/plans/active/`, 1-click user `force_ask`.
- **Tier 2 — High-Risk** (Auth, `*.server.ts`, DB migrations, `src/app/api/chat-stream/`, `.agents/**`, `**/AGENTS.md`): **Zero-Self-Execution** via `@planner` ↔ `@reviewer` (max `10 vòng lặp`, `[BLOCKER]`/`[MAJOR]`/`[MINOR]`), fresh zero-history **Independent Critic Pass** (`CRITIC_VERDICT: AGREE` + `[PLAN_APPROVED]`) + user `force_ask`.
- **Code Freeze (`.agents/hooks.json`)**: `PreToolUse` enforces `Scoped Protection` & `Plan Scope Guard` (V3.1: 1-click plan approval unlocks declared guarded files; secrets & test weakening always `force_ask`); pass `Pre-Flight Gate` (`verify-plan.mjs`), close `Status: Completed` to `docs/plans/archive/`. Never auto-invoke `@qa`.

## Mandatory Pre-Work Reading (`read_file` Required)

Antigravity walks up from CWD; before editing a subtree, `read_file` its matching rule & skills:

- `src/app/api/**` ➔ `src/app/api/AGENTS.md` + `.agents/skills/api-patterns/SKILL.md` (`streaming-patterns/SKILL.md` for SSE).
- `src/components/**`, `src/app/features/**`, `src/app/admin/**`, `src/app/**/*.tsx`, `src/app/styles/**` ➔ `src/components/AGENTS.md`.
- `src/lib/**` ➔ `src/lib/AGENTS.md` + `.agents/skills/vikini-investigate/SKILL.md` (before shared edits).
- `supabase/**` ➔ `supabase/AGENTS.md` + `.agents/skills/database-migration/SKILL.md` (Auto-Apply `--linked`).
- UI copy / `docs/**` ➔ `.agents/rules/02-bilingual-writing.md` + `.agents/skills/add-translation/SKILL.md`.
- Debugging ➔ `docs/memory/INDEX.md` + `.agents/skills/vikini-debug/SKILL.md` (`ARCHITECTURAL ALERT: 3 fixes failed` after 3 fails).
- Audits / Cleanup / Features ➔ `.agents/skills/vikini-audit/SKILL.md`, `vikini-simplify/SKILL.md`, `add-feature/SKILL.md`.
- **Skill Precedence Hierarchy**: Vikini `.agents/` rules & skills override plugins.

## Verification, Triage & Governance Caps

- **PowerShell 5.1**: Use `;`: `npm run type-check; npm run lint; npm run test:run`. Run `npm run verify` + update `docs/CHANGELOG.md` (`< 35,000` bytes).
- **Visual QA Gate**: Run Playwright via `node scripts/visual-qa-runner.mjs --script <path>` (`stdio: "ignore"`), capture `page.screenshot()` (Desktop `1440px` & Mobile `375px` × Dark/Light), inspect each PNG via `read_file`.
- **Test Failure Triage**: `Loại A` (fix app), `Loại B` (fix mock), `Loại C` (approved contract change). Ban `.skip`/`.only` or weaker asserts without Loại C.
- **Caps**: Rules `<= 16,000` chars / `<= 24,000` UTF-8 bytes; `always_on <= 6,000` chars (0 tables); agents `<= 10,000` (`@reviewer <= 3,800`).
