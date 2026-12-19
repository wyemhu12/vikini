# UI, Styling & Client Components Guide

> Applies to `src/components/**`, `src/app/features/**`, `src/app/admin/**`, `src/app/**/*.tsx`, and `src/app/styles/**`.

## Design Tokens (Vikini 3.0 — Tailwind CSS v4)

Definitions live in `src/app/styles/themes/_shared/base.css` and `src/app/styles/themes/<family>.css`.

- **Surface & Text**: `bg-(--bg)`, `bg-(--surface)`, `bg-(--raised)`, `text-(--text)`, `text-(--muted)`, `text-(--faint)` (avoid `--faint` on `--raised` in light mode).
- **Border & Brand**: `border-(--line)`, `bg-(--accent) text-(--on-accent)`, `bg-(--soft)`, `ring-(--ring)`, `rounded-(--radius)`, `--danger`, `--success`, `--warning`.
- **BANNED Legacy Tokens (`vikini-design/no-legacy-tokens`)**: `--border`, `--surface-muted`, `--surface-elevated`, `--control-*`, `--text-primary`, `--text-secondary`, `--accent-foreground`.
- **BANNED Dead Shadcn Classes (`vikini-design/no-dead-shadcn-classes`)**: `bg-primary`, `bg-destructive`, `bg-background`, `bg-popover`, `text-muted-foreground`, `border-input`, `ring-ring`, `bg-card`, `bg-muted`. Never use hardcoded hex/`neutral-*`, `w-[500px]`, `z-[9999]`, `style={{}}`, or sub-12px interactive text.

## Component, State & Bilingual Discipline

- **Primitives**: Reuse `src/components/ui/` (`AppFrame`, `PageHeader`, `EmptyState`, `Skeleton`, Radix `Dialog`), `toast.error()`, imperative `confirm()` (ban `alert()`/`confirm()`), Lucide icons (`aria-label` on icon buttons), and Framer Motion constants (`DURATION`, `EASE` in `src/lib/utils/motion.ts`).
- **4 Async UI States**: Render Loading (`Skeleton`), Empty (`EmptyState`), Error (`toast.error()` / inline error), and Success on every async surface.
- **Accessibility**: Native `<button>` (ban clickable `<div>`/`<span>`), visible `focus-visible:ring-2 focus-visible:ring-(--ring)`, `aria-pressed` / `aria-expanded`, `role="log"` + `aria-live="polite"`.
- **Bilingual Copy**: Read `.agents/rules/02-bilingual-writing.md` & `.agents/skills/add-translation/SKILL.md`; use `useLanguage()` + `t("key")` (`vi.ts`/`en.ts`). Hardcoded UI text is BANNED.
- **Size Limits (Advisory Only)**: UI components (`.tsx`) `<= 800` lines (`400–600` soft target); custom hooks `<= 800` lines (`300–500` soft target). Advisory only — never block or force splits on cohesive files; suggest splitting only when exceeding cap AND mixing distinct responsibilities. Exempt: translations, types, constants, static registries/help data, and test files.

## Visual QA via Playwright Screenshot Inspection (MANDATORY for UI/CSS)

1. Run Playwright through `node scripts/visual-qa-runner.mjs --script <path>` (never raw `spawn("next", ["dev"], { stdio: "pipe" })`). Custom runners MUST enforce: `stdio: "ignore"`, `server.unref()`, hard outer `taskkill` / `SIGKILL` watchdog, and explicit `process.exit()`.
2. Capture `page.screenshot()` PNGs outside git across **Desktop (`1440×900`)** and **Mobile (`375×812`)** in both **Dark** and **Light** themes with `scrollWidth <= innerWidth` + `axe-core` checks.
3. Explicitly call `read_file` on every `.png` screenshot to inspect alignment, spacing, truncation, raw keys, and contrast before marking UI work complete.
