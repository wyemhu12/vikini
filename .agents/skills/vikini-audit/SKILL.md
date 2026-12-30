---
name: vikini-audit
description: "MANDATORY when performing focused code quality/architecture/UI/bilingual audits (/audit) or full 2026 10-domain AI chat webapp audits (security, LLM/RAG, RLS, CWV/streaming, ISO 25010, WCAG 2.2, FinOps, supply chain, observability, compliance)."
---

# Vikini Audit Skill (`/audit`)

Choose the mode matching the request scope.

## Mode A — Focused Audit (File / Feature / PR)

1. **Identify scope** — Target files in `src/lib/features/*`, `src/app/features/*`, `src/app/api/*`, or `src/components/ui/*`.
2. **Coding standards** (`.agents/rules/00-core.md`, `src/lib/AGENTS.md`): `0` `any` (`unknown` + narrowing), `toast.error()` + `logger.error()` on user actions, co-located `*.test.ts` in `src/lib/core/` and `src/lib/features/`, advisory size caps (`<= 800` UI/hooks/lib, `<= 500` API, `<= 100` fn; exempt translations/types/constants/registries/tests).
3. **API patterns** (`src/app/api/**`, `.agents/skills/api-patterns/SKILL.md`): `AppError` classes, Validate -> Execute -> Respond, `await auth()` + `UnauthorizedError` (or `requireUser()`), zero raw error leaks.
4. **UI standards** (`src/components/AGENTS.md`): Vikini 3.0 tokens (`bg-(--surface)`, `text-(--text)`, `border-(--line)`), zero legacy `--border`/dead shadcn/raw palette classes, responsive + accessible focus/hover, no `alert()`/`confirm()`, pure `src/components/ui/`.
5. **Bilingual compliance** (`.agents/rules/02-bilingual-writing.md`, `.agents/skills/add-translation/SKILL.md`): every UI string uses `t("key")` with 1:1 keys in `vi.ts` and `en.ts`.
6. **Structural criteria**: `tests/architecture/fitness.test.ts` (`AF-05..AF-07`, zero new violations/stale baselines); manual `shallow-module` (`src/lib/core/`, `src/lib/features/`, exempt `src/app/` & `src/components/ui/`) and `field-leak` (`src/lib/store/`, caches, stream internals); fix root causes, not wrapper band-aids.
7. **Stale patterns & dead code**: deprecated APIs, unused imports/exports (`.agents/skills/vikini-simplify/SKILL.md`), zero `console.log`.
8. **Verify**: run `npm run verify` (runs `type-check`, `lint`, `test:run`, `verify-docs.mjs --strict-shorthand`, and `verify-security-guards.mjs`).
9. **Report**: findings by severity (`Critical`, `Warning`, `Info`) with exact `file:line`.

### Mode A Exit Criteria (ALL must pass)

- [ ] Zero `any` types (`npm run lint`)
- [ ] All user-initiated error handlers call `toast.error()`
- [ ] All UI text uses `t("key")`
- [ ] Zero `console.log` statements
- [ ] `AF-05..AF-07` pass; `shallow-module` / `field-leak` reported with `file:line`
- [ ] Oversized multi-responsibility files noted as advisory `[MINOR]` only
- [ ] `npm run verify` passes with zero errors

## Mode B — Full 2026 10-Domain Audit (Pre-Release / Quarterly)

Load only the references needed from `./references/`:

- [Domains 1–3: AppSec, AI/LLM & Agentic, Database RLS](./references/01-security-ai-database.md)
- [Domains 4–6: Performance, Architecture & Tests, A11y/UX/i18n](./references/02-performance-architecture-ux.md)
- [Domains 7–10: Resilience/FinOps, Supply Chain, Observability, Compliance](./references/03-resilience-supplychain-observability-compliance.md)
- [Scoring (CVSS v4.0 + EPSS/KEV), SLA, Closed-Loop & Report Template](./references/04-scoring-and-report-template.md)
