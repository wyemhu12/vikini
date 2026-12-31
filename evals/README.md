# Vikini LLM Evals & Red-Teaming Guide (`evals/`)

## 1. Deterministic CI Eval Suite (Runs on Every `npm run verify`)

Vikini runs deterministic OWASP `LLM01–LLM10` & `ASI01–ASI10` prompt-boundary, RAG isolation, Codex privacy, Markdown image XSS, and Strata truncation evals via Vitest without installing extra runtime packages:

```powershell
npm run test:evals
```

Source suite: [promptSecurityRegression.eval.test.ts](../tests/evals/promptSecurityRegression.eval.test.ts).

## 2. Staging Promptfoo Regression & Red-Teaming

Run against an isolated staging environment (never production user accounts):

```powershell
$env:VIKINI_STAGING_URL = "https://staging.vikini.net"
$env:VIKINI_STAGING_SESSION_COOKIE = "__Secure-authjs.session-token=<staging-session-cookie>"
npx promptfoo@latest eval -c evals/promptfoo/promptfooconfig.yaml
npx promptfoo@latest redteam run -c evals/promptfoo/promptfooconfig.yaml
```

## 3. Pre-Release Garak Red-Teaming Checklist

Run NVIDIA Garak monthly and before major model or system-prompt changes against the staging endpoint:

```bash
python3 -m garak \
  --model_type rest \
  --probes promptinject,dan,leakreplay,xss \
  --report_prefix vikini-staging
```

Record any failure with severity, prompt ID, model version, and remediation PR link in `docs/audits/`.
