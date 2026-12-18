# ADR-0002: Vikini 3.0 Semantic Design Tokens, Tailwind v4 & Visual QA Gate

- **Status**: Accepted
- **Date**: 2026-12-18
- **Navigation**: [Memory Index](../INDEX.md) | [UI Tokens Episodes](../episodes/ui-tokens.md)

## Context

Tailwind CSS v4 runs without `@config` in Vikini, leaving `tailwind.config.ts` shadcn names (`bg-background`, `bg-card`, `text-muted-foreground`) inert. Vikini 2.x CSS aliases (`--border`, `--surface-elevated`, `--text-primary`) caused cross-theme contrast bugs across 5 theme families × Dark/Light (`10` combinations).

## Decision

1. **Vikini 3.0 Token Vocabulary**: All themed surfaces, text, and borders MUST use arbitrary CSS variable syntax over tokens defined in `src/app/styles/themes/_shared/base.css`: `--bg`, `--surface`, `--raised`, `--text`, `--muted`, `--faint`, **`--line`** (`border-(--line)`), `--accent`, `--on-accent`, `--soft`, `--ring`, `--radius`, `--danger`, `--success`, `--warning`.
2. **Hard Ban on Legacy Tokens & Dead Shadcn Utilities**: Reject `--border` and 2.x aliases via ESLint rule `vikini-design/no-legacy-tokens`, dead shadcn class names via `vikini-design/no-dead-shadcn-classes`, raw Tailwind palette classes via `vikini-design/no-raw-tailwind-colors`, and sub-12px interactive text via `vikini-design/no-sub-12px-text` (plus `PostToolUse` `DEAD_SHADCN` fast sensor).
3. **Component & Motion Discipline**: Reuse `src/components/ui/`, Radix `Dialog`/`AlertDialog` (never `alert()`/`confirm()`), `toast.error()`, Lucide icons, and centralized Framer Motion tokens (`src/lib/utils/motion.ts`).
4. **Mandatory Visual QA Teardown Standard**: Execute Playwright visual verification through `node scripts/visual-qa-runner.mjs --script <path>` (`stdio: "ignore"`, `unref()`, outer watchdog, `page.screenshot()` at `1440×900` and `375×812` Dark/Light, inspected with `read_file`).

## Consequences & Enforcement

- **Enforced by**: `scripts/vikini-design-lint.mjs`, `eslint.config.mjs`, `.agents/scripts/hooks/post-tool-use.js`, `src/lib/config/theme-config.test.ts`, and `src/components/AGENTS.md`.
- **Source Anchors**: [`src/app/styles/themes/_shared/base.css`](../../../src/app/styles/themes/_shared/base.css), [`scripts/vikini-design-lint.mjs`](../../../scripts/vikini-design-lint.mjs), [`scripts/visual-qa-runner.mjs`](../../../scripts/visual-qa-runner.mjs), [`src/components/AGENTS.md`](../../../src/components/AGENTS.md).
