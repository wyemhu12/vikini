# Episodic Memory — Antigravity 2.0 Hooks, Visual QA, CI & Prettier Discipline

- **Domain**: Agent Governance, PreToolUse/PostToolUse/Stop Hooks, Visual QA Playwright Runner, CI & Prettier/`lint-staged`
- **File Globs**: `.agents/**`, `scripts/**`, `.github/workflows/**`, `tests/architecture/**`, `AGENTS.md`
- **Last Synced**: 2026-12-18
- **Navigation**: [Memory Index](../INDEX.md) | [Full Historical Archive](../archive/lessons-learned-v1-v2.md)

---

## Active Lessons (`status: active`)

### 2026-12-13: Antigravity 2.0 Hook `exit 0` Protocol & Multi-Edit Schema `[status: active]`

- **Symptom**: Workspace hooks exiting non-zero failed open in Antigravity 2.0; `extractInput()` missed PascalCase `args.Edits` (`Target`/`Replacement`) and partial-empty edits.
- **Root Cause**: Antigravity 2.0 ignores non-zero stderr without failing closed unless `exitCode === 0` + valid `protojson` is written to `stdout`.
- **Prevention Rule**: Every `PreToolUse` hook MUST catch errors fail-closed (`{"decision":"ask"}`) and exit `0`; lifecycle hooks (`SessionStart`/`PostToolUse`/`Stop`) fail-open with valid camelCase `protojson` and exit `0`; validate shell commands with positive per-token allowlists (`command-policy.js`, never `\S+` blacklists). _(Source: Archive L471–477, L867–884)_

### 2026-11-22: Playwright Visual QA Anti-Hang Teardown, Cross-OS Paths & Windows Drive Casing `[status: active]`

- **Symptom**: Windows Visual QA hung 53 minutes waiting on `next dev` grandchild `stdio: "pipe"`; Linux CI failed on Windows backslash paths and `[::1]` DNS vs `::1`; lowercase `c:\...` CLI launch caused Webpack duplicated `LayoutRouterContext`.
- **Root Cause**: `next dev` forks `start-server.js` inheriting open pipes; OS-dependent `path` vs `path.win32`/`path.posix`; case-sensitive Webpack module keys.
- **Prevention Rule**: Run Playwright Visual QA ONLY via `node scripts/visual-qa-runner.mjs --script <path>` (`stdio: "ignore"`, `unref()`, `taskkill /F /T /PID`, hard watchdog, `process.exit()`); normalize relative paths with `toPosix()` and handle `win32`/`linux` explicitly; use canonical uppercase drive letters (`C:\...`) on Windows. _(Source: Archive L494–507, L1001–1008)_

### 2026-11-21: Prettier/`lint-staged` Table Padding, Line Expansion & Clean CI Reads `[status: active]`

- **Symptom**: `lint-staged` `prettier --write` expanded compact `useCallback` arrays (`TC-13 > 350L`), shifted line numbers (`TC-G5`), and padded Markdown tables past rule char caps; unconditional `fs.readFileSync` on gitignored local configs broke Linux CI.
- **Root Cause**: Measuring limits before Prettier formatted files; using multi-column GFM tables in character-capped `always_on` rules.
- **Prevention Rule**: NEVER use Markdown tables inside `always_on` rules (`verify-docs.mjs` enforces `0` GFM tables and `<= 6,000` total chars); avoid manual line-packing to beat size limits; run `npx prettier --write` + `npx prettier --check` on touched files BEFORE `npm run verify`; check `fs.existsSync()` before reading optional gitignored configs in tests; always trace dynamic imports, DI callbacks, import aliases, and `vi.mock()` tests during `/blast-radius`; never edit shared files in parallel sessions without integrated verification. _(Source: Archive L297–303, L867–899, L923–936, L988–994, L1073–1079)_

### 2026-12-30: Seed Features Onboarding Flag in E2E `mockAuthenticatedSession` `[status: active]`

- **Symptom**: Playwright `tests/e2e/a11y.spec.ts:118` (`mobile composer options sheet`) timed out after `120s` waiting for `getByRole("button", { name: /^(Tùy chọn|Options)/ })`.
- **Root Cause**: `ChatApp.tsx` redirects authenticated visitors on `/` to `/features?onboarding=1` when `localStorage.getItem("vikini_features_onboarding_seen_v1") !== "1"`, and `mockAuthenticatedSession()` never seeded that flag.
- **Fix**: Seed `FEATURES_ONBOARDING_STORAGE_KEY = "1"` via `page.addInitScript()` in `tests/e2e/helpers/mock-session.ts` (`options.skipOnboarding ?? true`).
- **Prevention Rule**: Shared E2E auth helpers MUST seed client-side onboarding/gate flags that redirect away from `/` unless the spec explicitly opts out.

---

## Deprecated / Superseded Lessons (`status: deprecated`)

| Original Date & Topic                                                                                                                                             |    Status    | Why Superseded                                                                                                                                                                                                                                      | Archive Link                                              |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| `2026-10-24` / `2026-10-25` / `2026-10-27`: Legacy runner hooks, `.claude/settings.local.json`, V2 rule filenames & old budgets (`28,000` / `18,000` / `< 7,500`) | `deprecated` | Claude CLI artifacts removed; Vikini Governance V3 enforces `always_on <= 6,000`, `@reviewer <= 3,800`, 4 Antigravity 2.0 hooks, and hierarchical `AGENTS.md`. See [0001-governance-v3-architecture.md](../adr/0001-governance-v3-architecture.md). | [L867–899, L923–929](../archive/lessons-learned-v1-v2.md) |
