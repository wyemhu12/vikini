# UI, Styling & Client Components Guide

> Applies to `src/components/**`, `src/app/features/**`, `src/app/admin/**`, `src/app/**/*.tsx`, and `src/app/styles/**`.

## Design Tokens (Vikini 3.0 — Tailwind CSS v4)

Definitions live in `src/app/styles/themes/_shared/base.css` and `src/app/styles/themes/<family>.css`.

- **Surface & Text**: `bg-(--bg)`, `bg-(--surface)`, `bg-(--raised)`, `text-(--text)`, `text-(--muted)`, `text-(--faint)` (avoid `--faint` on `--raised` in light mode).
- **Border & Brand**: `border-(--line)`, `bg-(--accent) text-(--on-accent)`, `bg-(--soft)`, `ring-(--ring)`, `rounded-(--radius)`, `--danger`, `--success`, `--warning`.
- **BANNED Legacy Tokens (`vikini-design/no-legacy-tokens`)**: `--border`, `--surface-muted`, `--surface-elevated`, `--control-*`, `--text-primary`, `--text-secondary`, `--accent-foreground`.
- **BANNED Dead Shadcn Classes (`vikini-design/no-dead-shadcn-classes`)**: `bg-primary`, `bg-destructive`, `bg-background`, `bg-popover`, `text-muted-foreground`, `border-input`, `ring-ring`, `bg-card`, `bg-muted`. Never use hardcoded hex/`neutral-*`, `w-[500px]`, `z-[9999]`, `style={{}}`, or sub-12px interactive text.
- **Typography & Viewport Units (`vikini-design/no-px-font-size`)**: Ban `text-[...px]` (use Vikini 3.0 tokens `text-xs`/`text-13`/`text-sm`/`text-base`/`text-xl`/`text-2xl`/`text-3xl` or `rem`); use `dvh` over `vh` for modals/sheets/lightboxes/popovers, and avoid bare `100vw` layout overflow (use `w-full` or `calc(100vw-...)`).
- **Modern Plain CSS** (`src/app/styles/**`): For **newly written** plain CSS rules only (do not bulk-rewrite existing stable CSS), prefer **Native CSS Nesting** (`&:hover`, `&:focus-visible`) for state selectors, **Range Media Queries** (`@media (width >= ...)`, `@media (height <= ...)`) for viewport size queries, and `light-dark(<light>, <dark>)` for pure `<color>` shared tokens driven by each theme's explicit `color-scheme` (as in `src/app/styles/themes/_shared/hljs.css`). Keep non-color tokens (e.g. `--shadow-elevated` in `base.css`), the 5 distinct family theme palettes, and blocks parsed by static WCAG regex tests (`theme-config.test.ts`, `xmlPreviewHighlighter.test.ts`) on explicit theme selectors unless updated with their tests in a dedicated task.

## Component, State & Bilingual Discipline

- **Primitives**: Reuse `src/components/ui/` (`AppFrame`, `PageHeader`, `EmptyState`, `Skeleton`, Radix `Dialog`), `toast.error()`, imperative `confirm()` (ban `alert()`/`confirm()`), Lucide icons (`aria-label` on icon buttons), and Framer Motion constants (`DURATION`, `EASE` in `src/lib/utils/motion.ts`).
- **Sheet vs. Dialog**:
  - Use `Sheet` (`side="responsive"` default for inspectors, detail panes, and quick edits where parent context stays visible; desktop right drawer bounded to `320px–40vw` / `520px` max, mobile bottom sheet with discrete `size="auto" | "half" | "full"` presets and swipe-to-dismiss drag handle). Use `Dialog` or imperative `confirm()` for hard-stop flows (destructive confirmations, blocking forms, command palettes).
  - Never draw manual fake drag handles; keep `overflow-hidden` on `SheetContent` and isolate scrollable bodies in `flex-1 min-h-0 overflow-y-auto` so vertical scroll never fights drag-to-dismiss.
  - Inside `isInSheet` panels, size with `flex-1 min-h-0` (no `shrink-0 h-full` or fixed `lg:w-*`) and reserve `pr-12` on headers (or use `hideCloseButton` + explicit `SheetClose`) so `X` never overlaps content or search inputs.
- **Toast Standards**:
  - Omit short `duration`; auto reading-time (`4s+1s/10w`, `+1s` error, `7s` action floor, `10s` cap; `0` sticky).
  - Single `<ToastContainer />` (`MainLayout.tsx`): `MAX_VISIBLE_TOASTS = 3`, non-action `×N` dedupe, eviction timer cleanup.
  - Pass `action` (`t("tryAgain")` + `isMountedRef` retries; `t("undo")` reversible client); keep `confirm()` for DB deletes.
  - Keep `alert`/`assertive` (`error`/`warning`), `status`/`polite` (`success`/`info`), `aria-atomic="true"`, hover/focus/mount `document.hidden` pause, overlay-safe `Escape`, `120ms` `.toast-exit` (`prefers-reduced-motion`), pointer swipe (no `style={{}}`).
- **Button Standards**:
  - Reuse `Button` (`src/components/ui/button.tsx`) with one primary CTA per form/dialog and a 1–3 word verb matching intent (ban `OK`/`Submit`).
  - Pass `loading={isPending}` on async submits (`disabled`, `aria-busy`, width-preserving `opacity-0` label + centered `Loader2` `motion-reduce:animate-none`; `asChild` never injects siblings into `Slot`).
  - Keep `.touch-target-44` (`44×44px` `::after` on `pointer: coarse` in `utilities.css`) unclipped (no `overflow-hidden`; `>= 8px` gap).
  - Link disabled form CTA prerequisites via `aria-describedby` (`text-xs text-(--muted)`) or use submit-time `role="alert"` validation.
- **4 Async UI States**: Render Loading (`Skeleton`), Empty (`EmptyState`), Error (`toast.error()` / inline error), and Success on every async surface.
- **Accessibility**: Native `<button>` (ban clickable `<div>`/`<span>`), visible `focus-visible:ring-2 focus-visible:ring-(--ring)`, `aria-pressed` / `aria-expanded`, and 3-region streaming A11y (`role="log" aria-live="off"` for completed history, active streaming bubble outside `role="log"` with `aria-busy="true"`, and a dedicated `sr-only` milestone announcer).
- **Bilingual Copy**: Read `.agents/rules/02-bilingual-writing.md` & `.agents/skills/add-translation/SKILL.md`; use `useLanguage()` + `t("key")` (`vi.ts`/`en.ts`). Hardcoded UI text is BANNED.
- **Size Limits (Advisory Only)**: UI components (`.tsx`) `<= 800` lines (`400–600` soft target); custom hooks `<= 800` lines (`300–500` soft target). Advisory only — never block or force splits on cohesive files; suggest splitting only when exceeding cap AND mixing distinct responsibilities. Exempt: translations, types, constants, static registries/help data, and test files.

## Visual QA via Playwright Screenshot Inspection (MANDATORY for UI/CSS)

1. Run Playwright through `node scripts/visual-qa-runner.mjs --script <path>` (never raw `spawn("next", ["dev"], { stdio: "pipe" })`). Custom runners MUST enforce: `stdio: "ignore"`, `server.unref()`, hard outer `taskkill` / `SIGKILL` watchdog, and explicit `process.exit()`.
2. Capture `page.screenshot()` PNGs outside git across **Desktop (`1440×900`)** and **Mobile (`375×812`)** in both **Dark** and **Light** themes with `scrollWidth <= innerWidth` + `axe-core` checks.
3. Explicitly call `read_file` on every `.png` screenshot to inspect alignment, spacing, truncation, raw keys, and contrast before marking UI work complete.
