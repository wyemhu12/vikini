# Domains 7–10: Resilience/FinOps, Supply Chain, Observability & Compliance (2025–2026)

Reference for Mode B (Full 2026 10-Domain Audit) in [SKILL.md](../SKILL.md).

## Domain 7: SSE Streaming Resilience, Fault Tolerance & AI FinOps

Standards: **OWASP LLM10:2025 (Unbounded Consumption)**, **FinOps for AI** (runtime token governance), and **SRE SLO / Error Budgets**.

- [ ] **Two-Dimensional Rate Limiting (RPM + TPM + Quotas)**: Audit Upstash Redis limiters and atomic PostgreSQL RPCs (`daily_message_counts`, `batchGenQuota`, `features/limits`, `streamQuotaGuard.server.ts`). Verify pre-flight input token estimates plus post-stream actual output accounting, failing closed (`503`) on quota store outage.
- [ ] **Abort Propagation & Disconnect Cleanup**: Verify clicking **Stop** or closing the browser triggers `request.signal` (`AbortController`) to cancel upstream Gemini/Claude/OpenAI/Venice streams immediately and triggers single-flight quota rollback on aborted/errored streams (see `.agents/skills/streaming-patterns/SKILL.md`).
- [ ] **Backpressure, Timeouts & Provider Fallback**: Check SSE buffer caps, stall/idle timeouts, `maxDuration` alignment (`src/app/api/AGENTS.md`), and jittered exponential backoff on HTTP `429`/5xx to prevent retry storms and cascading failures.
- [ ] **Parser & Upload DoS (Zip Bomb)**: Audit `jszip`, `exceljs`, `mammoth`, and `pdf-parse` paths in `attachmentProcessor.ts` and `documentParsers.ts` for max byte size, decompression ratio limits, and page/time caps.

## Domain 8: Software Supply Chain & CI/CD Security

Standards: **OWASP A03:2025 (Software Supply Chain Failures)**, **SLSA v1.0** (target L2/L3 provenance), and **CycloneDX / SPDX SBOM**.

- [ ] **Dependency & Script Hygiene (`SG-09`)**: Audit `package.json` `overrides` and `allowScripts` (`verify-security-guards.mjs` enforces the exact approved boolean allowlist with zero wildcards); run `npm audit --omit=dev --audit-level=high`.
- [ ] **Immutable CI Pinning**: Verify `.github/workflows/ci.yml` sets least-privilege `permissions: { contents: read }`, pins every GitHub Action and external rule repo to a 40-char commit SHA (with `# vX.Y.Z` comments), verifies SHA-256 checksums before executing downloaded binaries (Opengrep v2.2.0), and disables unused release permissions (`upload-release-assets: false`).
- [ ] **OSS Security Gates (Zero Paid License)**: Confirm CI runs TruffleHog OSS (`--results=verified`), `npm audit`, CycloneDX SBOM artifact (`anchore/sbom-action`), Opengrep OSS SAST SARIF export, `verify-security-guards.mjs` (`--check-bundle`), and Playwright A11y (`tests/e2e/a11y.spec.ts`).
- [ ] **Secret Hygiene (`SG-04`, `SG-05`, `SG-10`)**: Confirm `.env*` secrets are never committed, never prefixed with `NEXT_PUBLIC_`, and never emitted into `.next/static/` or CI logs.

## Domain 9: Observability, LLM Evals & Audit Logging

Standards: **OpenTelemetry GenAI Semantic Conventions (`gen_ai.*`)**, **OWASP A09:2025 (Security Logging & Alerting Failures)**, and **Trace-Aware CI Evals**.

- [ ] **GenAI Telemetry (`gen_ai.*`)**: Check whether LLM spans/logs capture standardized attributes (`gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, finish reason, TTFT/TPOT, feature attribution) while keeping prompt/completion text opt-in to protect PII.
- [ ] **Regression Evals & Red-Teaming**: Track scheduled or staging runs of prompt regression harnesses (e.g., Promptfoo) for personas, RAG grounding, and Novelcrafter prompts plus automated red-teaming (e.g., Garak) measuring Attack Success Rate (ASR) against `LLM01–LLM10` and `ASI01–ASI10`.
- [ ] **Admin & Security Audit Trail**: Audit `src/app/api/admin/audit-log/route.ts` and sensitive admin actions (rank/role changes, gem/persona edits, blocks) for immutable actor ID, timestamp, action target, before/after diff, and zero sensitive secret logging.
- [ ] **Error Alerting**: Confirm `errorAlerting.server.ts` and `logger.error()` surface auth bypasses, quota failures, and upstream spikes without exposing raw secrets.

## Domain 10: Privacy, Data Protection & AI Regulatory Compliance

Standards: **EU AI Act Article 50** (binding from **August 2, 2026**; marking grace period ending December 2, 2026; penalties up to EUR 15M or 3% global turnover), **ISO/IEC 42001:2023 (AIMS)**, **NIST AI RMF 1.0**, and **GDPR**.

- [ ] **AI Interaction Disclosure (`Art. 50.1`)**: Verify first-interaction UI clearly informs users they are communicating with an AI assistant (never buried inside Terms & Conditions) with hallucination guidance where appropriate.
- [ ] **Synthetic Content Marking (`Art. 50.2`)**: For generated images/media (`generate-image`, `edit-image`, `edit-image-multi`), evaluate machine-readable metadata/watermark support (e.g., C2PA / EXIF / PNG metadata) when serving EU users.
- [ ] **Data Deletion & Lifecycle (GDPR)**: Trace conversation, project, file, and account deletion plus `src/app/api/cron/cleanup/route.ts` to verify synchronized purge across PostgreSQL rows, vector embeddings, Supabase Storage objects, and Redis caches.
- [ ] **Third-Party LLM Data Policies & Minimization**: Confirm provider API tiers disable training on customer data, document PII handling/minimization boundaries, and keep consent/retention records up to date (ISO 42001 alignment).
