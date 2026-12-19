# ADR-0001: Vikini Governance V3 Architecture (Antigravity 2.0 & Gemini 4 Neon)

- **Status**: Accepted
- **Date**: 2026-12-18
- **Navigation**: [Memory Index](../INDEX.md) | [Governance Episodes](../episodes/governance.md)

## Context

Vikini Governance V2 relied on heavy `always_on` rules (`<= 28,000` chars), verbose Chain-of-Thought satellite instructions (`~21,839` chars across `@reviewer` + 3 satellites), 122 flat plan files, a single 180 KB `lessons-learned.md`, and a single `PreToolUse` hook with canonical/2-step gaps. V3 realigns governance natively with **Google Antigravity 2.0** and **Orchestrator (`Gemini 4 Neon High` → `Hydrogen` + `flash`)**.

## Decision

1. **Risk-Tiered Plan-Review Loop**: Keep **Tier 0 Fast-Track** (`<= 60` lines UI/i18n CSS; raised from `40` on 2026-12-19), **Tier 1 Native Plan Mode** (`exit_plan_mode` + `docs/plans/active/` + 1-click `force_ask`), and **Tier 2 Independent Critic** (Auth, `*.server.*`, DB migrations, `src/app/api/chat-stream/`, `.agents/**`, `**/AGENTS.md`) requiring fresh zero-history `@reviewer` `CRITIC_VERDICT: AGREE` + `[PLAN_APPROVED]`.
2. **Standard `.agents/` Layout**: Retain `.agents/` directory conventions rather than migrating to a workspace plugin, keeping `.agents/scripts/` and `scripts/` compatibility intact.
3. **Secret Path `force_ask` Guard**: Enforce interactive `force_ask` (`PreToolUse`) on `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `.npmrc`, `service-account*.json`, and `~/.{ssh,aws,supabase,kube}` (`guard-paths.js`, `command-policy.js`, `code-freeze-guard.js`).
4. **4-Event Deterministic Feedback & Fitness Loop**: Wire `SessionStart`, `PreToolUse`, `PostToolUse` (off-repo `DEFAULT_ARTIFACT_ROOTS` tracking + DLP/AST sensors), and `Stop` (6-guard single-reminder gate) in `.agents/hooks.json`, paired with AST architecture fitness tests in `tests/architecture/fitness.test.ts` (AF-01..AF-04).
5. **Static Prefix Rules & Hierarchical `AGENTS.md`**: Cap `always_on` rules (`.agents/rules/00-core.md` + `01-workflow.md`) at `<= 6,000` chars with `0` GFM tables for Neon prefix caching; isolate domain rules in `src/{app/api,components,lib}/AGENTS.md`, `supabase/AGENTS.md`, and `.agents/rules/02-bilingual-writing.md`; compact `@reviewer` to `<= 3,800` chars.
6. **CoALA Memory & Progressive Skills**: Split history into `docs/memory/` (`INDEX.md <= 8,192`B, 6 `episodes/*.md`, 3 `adr/*.md`, byte-exact `archive/lessons-learned-v1-v2.md`) + `docs/lessons-learned.md` pointer stub (`<= 2,048`B), and refactor heavy skills to 1-level `references/*.md`.
7. **V3.1 Ask-Once Plan Approval Gate (2026-12-19)**: `code-freeze-guard.js` now lists all declared guarded files upfront on the single plan-approval `force_ask` prompt, and auto-allows edits to those declared files once approved (while keeping secrets, undeclared guarded files, and test weakening at `force_ask`).

## Consequences & Enforcement

- **Automated Gates**: `.agents/scripts/code-freeze-guard.js`, `.agents/scripts/hooks/*`, `scripts/verify-plan.mjs`, `scripts/verify-docs.mjs`, and `tests/architecture/fitness.test.ts` enforce all V3 invariants in CI and local `npm run verify`.
- **Source Anchors**: [`.agents/hooks.json`](../../../.agents/hooks.json), [`scripts/verify-docs.mjs`](../../../scripts/verify-docs.mjs), [`scripts/verify-plan.mjs`](../../../scripts/verify-plan.mjs), [`tests/architecture/fitness.test.ts`](../../../tests/architecture/fitness.test.ts).
