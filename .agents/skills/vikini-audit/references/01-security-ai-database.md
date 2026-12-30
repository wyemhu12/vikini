# Domains 1–3: AppSec, AI/LLM & Agentic Security, and Database (2025–2026)

Reference for Mode B (Full 2026 10-Domain Audit) in [SKILL.md](../SKILL.md).

## Domain 1: Web AppSec & Framework (OWASP Top 10:2025, ASVS 5.0 L2, Next.js/RSC)

Standards: **OWASP Top 10:2025** (`A01–A10`, SSRF absorbed into `A01`, new `A03` Supply Chain & `A10` Mishandling of Exceptional Conditions), **OWASP ASVS 5.0 Level 2** (`V1–V17`), and Next.js 16 / React 19 security advisories.

- [ ] **Auth & Authorization (`A01`, ASVS `V4`/`V8`/`V9`/`V10`)**: Verify every handler in `src/app/api/**` runs `await auth()` + `UnauthorizedError` (or `requireUser()`) and ownership/role checks independently — never rely solely on `middleware.ts` / `proxy.ts` (`CVE-2025-29927`).
- [ ] **SSRF & External Fetch (`A01`, ASVS `V4`/`V12`)**: Route user-supplied URLs (image refs, Google Docs, remote fetchers) through `ssrfGuard.server.ts` (`rejectUnauthorized: true`, DNS/private-IP blocking).
- [ ] **Validation & Encoding (`A05`, ASVS `V1`/`V2`/`V5`)**: Confirm Zod schema validation on inputs, parameterized queries, and zero unescaped HTML sinks (`SG-01` allows only `LANGUAGE_BOOTSTRAP_SCRIPT` in `src/app/layout.tsx`).
- [ ] **Misconfiguration & Headers (`A02`, ASVS `V3`/`V13`)**: Check CSP, HSTS, `X-Content-Type-Options`, cookie flags (`HttpOnly`, `SameSite`, `Secure`), and `next.config.ts` image optimizer rules.
- [ ] **Exceptional Conditions (`A10`, ASVS `V16`)**: Verify `AppError` handlers fail closed (deny access on unexpected error) and never leak stack traces, SQL errors, or secrets in production responses.
- [ ] **Framework CVEs**: Confirm `next` and `react` patch baselines against latest RSC Flight deserialization & middleware advisories (`CVE-2025-55182` / `CVE-2025-66478`, `CVE-2025-55183`, `CVE-2025-55184`, `CVE-2026-23864`).

## Domain 2: AI, LLM, RAG & Agentic Security (OWASP LLM 2025, ASI01–10, NIST AI 600-1)

Standards: **OWASP Top 10 for LLM Applications 2025** (`LLM01–LLM10`), **OWASP Top 10 for Agentic Applications** (`ASI01–ASI10`), and **NIST AI 600-1 (Generative AI Profile)**.

- [ ] **Prompt Injection (`LLM01`, `ASI01`)**: Verify untrusted inputs (PDF/DOCX/XLSX attachments in `attachmentProcessor.ts`, web results, RAG chunks in `contextBuilder.ts`) are clearly delimited from system instructions.
- [ ] **Sensitive Info & System Prompt (`LLM02`, `LLM07`)**: Check that system prompts, internal tool schemas, API keys, and cross-user PII are never returned or logged to client streams.
- [ ] **Supply Chain & Poisoning (`LLM03`, `LLM04`, `ASI04`, `ASI06`)**: Verify model registries (`src/lib/core/modelRegistry.ts`), RAG ingestion paths, and persistent memory/story state validate integrity before reuse.
- [ ] **Improper Output Handling (`LLM05`)**: Confirm `react-markdown` runs `rehype-raw` strictly before `rehype-sanitize` with a tight schema; verify `xssProtection.ts` blocks `javascript:`, `data:` SVG/HTML, and markdown image exfiltration.
- [ ] **Excessive Agency & Tool Misuse (`LLM06`, `ASI02`, `ASI03`, `ASI05`)**: Audit every tool in `src/app/api/chat-stream/tools/chatTools.server.ts` for strict Zod args, user-scoped authorization (least privilege), no shell/code RCE, and HITL confirmation for destructive writes.
- [ ] **Vector & Embedding Isolation (`LLM08`)**: Audit `src/lib/features/projects/ragContext.server.ts` and `knowledge.server.ts` to ensure every vector similarity RPC filters strictly by `user_id` and `project_id`.
- [ ] **Misinformation & Unbounded Consumption (`LLM09`, `LLM10`, `ASI08`, `ASI10`)**: Check grounding/citation paths and verify hard token/step/loop caps prevent runaway reasoning or tool loops.

## Domain 3: Database, Multi-Tenancy & Supabase RLS (ASVS `V8`/`V14`)

- [ ] **RLS Coverage (`SG-06`)**: Verify `node scripts/verify-security-guards.mjs` passes (`0` tables created without `ENABLE ROW LEVEL SECURITY`, `0` `DISABLE ROW LEVEL SECURITY`) and run `scripts/introspect-rls.sql` against live DB.
- [ ] **Negative Probing**: Run `scripts/verify-rls-negative-probe.ts` confirming `anon` / unauthorized roles receive `401`/`403`/`42501`, and verify User A cannot read/update/delete User B records across conversations, messages, files, projects, and Novelcrafter stories.
- [ ] **`SECURITY DEFINER` & Policies (`SG-07`, `SG-08`)**: Confirm every `SECURITY DEFINER` overload pins `SET search_path = public, pg_temp` (surviving `CREATE OR REPLACE` / `ALTER FUNCTION`), and no `CREATE POLICY` / `ALTER POLICY` uses `USING (true)` or `WITH CHECK (true)` outside sole `TO service_role`.
- [ ] **Service Role & Storage Isolation (`SG-10`)**: Run `node scripts/verify-security-guards.mjs --check-bundle` confirming zero `SUPABASE_SERVICE_ROLE_KEY`, `DATA_ENCRYPTION_KEY`, `sb_secret_`, or `service_role` in `.next/static/`; verify private Storage buckets use short-lived signed URLs scoped to user ownership.
- [ ] **Indexes & Query Plans**: Run `npm run check-tables` and `npm run check-indexes`; inspect `EXPLAIN ANALYZE` on hot queries (`messages`, `conversations`, `knowledge_chunks`) for N+1 or sequential scans.
