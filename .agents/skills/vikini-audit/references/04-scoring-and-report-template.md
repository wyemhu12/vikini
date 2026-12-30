# Scoring Matrix, SLA Tiers, Closed-Loop Protocol & Report Template

Reference for Mode B (Full 2026 10-Domain Audit) in [SKILL.md](../SKILL.md).

## 1. Risk-Based Scoring Matrix (CVSS v4.0 + EPSS + CISA KEV)

Do not rank solely on raw CVSS Base (`CVSS-B`). Combine **CVSS v4.0 (`CVSS-BTE`: Base + Threat + Environmental)** with exploit probability (**EPSS**) and active exploitation lists (**CISA KEV**).

| Tier   | Severity                 | Criteria (CVSS v4.0 + Context)                                                                                                                               | Remediation SLA                                | Required Closure Evidence                                                                       |
| :----- | :----------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| **P0** | **Emergency / Critical** | `CVSS 9.0–10.0`, or **CISA KEV**, or internet-facing unauthenticated exploit (e.g., RCE, Auth/RLS bypass, leaked `SUPABASE_SERVICE_ROLE_KEY`, unbounded DoW) | **3–14 days** _(24–72h if actively exploited)_ | Hotfix or WAF/compensating control + Negative regression test + independent verification retest |
| **P1** | **High**                 | `CVSS 7.0–8.9` (e.g., LLM Markdown XSS, indirect prompt injection reaching tool args, cross-tenant RAG leak)                                                 | **30 days**                                    | Fix PR + Negative Probe proving PoC fails + verification retest                                 |
| **P2** | **Medium**               | `CVSS 4.0–6.9` (e.g., missing security header, `INP > 200ms` during SSE stream, key WCAG 2.2 AA defect)                                                      | **60–90 days**                                 | Fix in next release cycle + re-measurement (`axe-core`, Lighthouse, bundle report)              |
| **P3** | **Low / Advisory**       | `CVSS 0.1–3.9` or maintainability debt (`shallow-module`, `field-leak`, oversized file `> 800`/`> 500` lines, mild chunk warning)                            | **180 days / Backlog**                         | Technical backlog entry or resolved when next modifying the module                              |

## 2. Closed-Loop Remediation Protocol

Every finding follows four auditable timestamps (`TTR` tracking):

1. **Discovery**: Record exact `file:line`, reproduction PoC/command, affected domain (`D1–D10`), and mapped standard ID (e.g., `ASVS V8`, `LLM05`, `SG-07`, `WCAG 2.4.11`).
2. **Triage**: Eliminate false positives, assign `CVSS-BTE` + EPSS/KEV tier (`P0–P3`), SLA due date, and owner.
3. **Patch**: Implement root-cause fix plus co-located regression test / Negative Probe (never `.skip`/`.only` or weakened assertions). Document formal risk-acceptance sign-off for any SLA exception with compensating controls.
4. **Retest Verified**: Re-run the original PoC/scanner independently to confirm remediation before closing. Never close a finding solely because a PR merged.

## 3. Standard Audit Report Template

Copy and fill this structure for Mode B audits:

```markdown
# Vikini Full 2026 10-Domain Audit Report

- **Date**: YYYY-MM-DD
- **Scope / Commit**: <branch / commit or working tree>
- **Automated Gate Baseline**:
  - `npm run verify`: PASS / FAIL (`type-check`, `lint`, `test:run`, `verify-docs.mjs --strict-shorthand`, `verify-security-guards.mjs`)
  - `node scripts/verify-security-guards.mjs --check-bundle`: PASS / FAIL (largest chunk: `<X> KB`)
  - `npx playwright test tests/e2e/a11y.spec.ts`: `<passed>/<total>`
  - `npm audit --omit=dev --audit-level=high`: `<count>` findings
  - `scripts/verify-rls-negative-probe.ts` / `introspect-rls.sql`: RUN / SKIPPED (reason)

## Executive Summary

| Domain                              | Status (`PASS` / `PARTIAL` / `FAIL` / `N/A`) | P0  | P1  | P2  | P3  | Top Finding |
| :---------------------------------- | :------------------------------------------: | :-: | :-: | :-: | :-: | :---------- |
| D1. Web AppSec & Next.js/RSC        |                                              |     |     |     |     |             |
| D2. AI/LLM, RAG & Agentic           |                                              |     |     |     |     |             |
| D3. Database & Supabase RLS         |                                              |     |     |     |     |             |
| D4. Performance & Streaming UX      |                                              |     |     |     |     |             |
| D5. Architecture & Test Reliability |                                              |     |     |     |     |             |
| D6. A11y (WCAG 2.2), Tokens & i18n  |                                              |     |     |     |     |             |
| D7. SSE Resilience & AI FinOps      |                                              |     |     |     |     |             |
| D8. Supply Chain & CI/CD            |                                              |     |     |     |     |             |
| D9. Observability, Evals & Logging  |                                              |     |     |     |     |             |
| D10. Privacy & AI Compliance        |                                              |     |     |     |     |             |

## Detailed Findings

| ID   | Tier | Domain | Standard | `file:line` | Finding & Evidence | Recommended Fix | SLA | Status |
| :--- | :--: | :----: | :------- | :---------- | :----------------- | :-------------- | :-- | :----- |
| F-01 |  P1  |   D2   | LLM05    | `path:line` | ...                | ...             | 30d | Open   |

## Verified Clean Controls (Positive Evidence)

- List controls verified passing with `[SRC]` / `[CMD]` proof.

## Prioritized Remediation Roadmap

1. **Immediate (P0, 3–14d)**: ...
2. **Short-term (P1, 30d)**: ...
3. **Next Release (P2, 60–90d)**: ...
4. **Backlog (P3, 180d)**: ...
```
