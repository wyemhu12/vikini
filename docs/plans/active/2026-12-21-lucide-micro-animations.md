# Implementation Plan: Lucide Micro-Animations (MotionIcon & Pure-CSS Hover Cues)

- **Status**: Completed
- **Date**: 2026-12-21
- **Risk Tier**: Tier 1 — Standard Feature

---

## Technical Plan

### Goal

Keep `lucide-react` as Vikini's sole icon set (100% stroke consistency, zero new dependencies) and add subtle, purpose-driven micro-animations (`120–200ms`, GPU-composited `transform`/`opacity`, full `prefers-reduced-motion` support) across 7 high-value interactive touchpoints via one reusable primitive (`src/components/ui/MotionIcon.tsx`) and 4 pure-CSS hover utilities in `src/app/styles/themes/_shared/animations.css`.

### Verified Versions

- `next@16.5.1`
- `react@19.2.3`
- `framer-motion@12.23.26`
- `lucide-react@0.562.0`
- `tailwindcss@4.1.18`

### Out of Scope (What We're NOT Doing)

- No external animated icon packages (no `react-useanimations`, no `lottie-web`).
- No changes to auth, API routes, database schema/migrations, or `src/lib/utils/translations/{vi,en}.ts`.
- No animation on passive, decorative, high-frequency list icons, or keyboard-shortcut actions.
- No Framer Motion import in `src/app/features/layout/components/HeaderBar.tsx` (uses pure CSS class `vikini-icon-gear` only).

### Skills Loaded & Applied

- `.agents/skills/emil-design-eng/SKILL.md` (and `animation-framework-and-springs.md`, `gestures-performance-a11y.md`): GPU-composited `transform`/`opacity`, strong `ease-out`, `<= 200ms`, `(hover: hover) and (pointer: fine)` media query, `prefers-reduced-motion`.
- `src/components/AGENTS.md`: Vikini 3.0 tokens, no `transition-all`, no `style={{}}`, no arbitrary px widths, Playwright Visual QA.
- `.agents/rules/00-core.md` and `.agents/rules/01-workflow.md`: TS strict (zero `any`), co-located tests, PowerShell 5.1 verification gate.

### Assumptions

- `framer-motion@12.23.26` and Tailwind CSS v4 animations in `src/app/styles/themes/_shared/animations.css` are already active across all routes.
- `useReducedMotion()` works in both jsdom (via `matchMedia`) and browsers.
- `scripts/visual-qa-runner.mjs` runs Playwright against a local `next dev` server with static E2E env vars.

### Implementation Steps

1. `[MODIFY]` `src/app/styles/themes/_shared/animations.css` — Append 4 pure-CSS hover icon cue utilities (`.vikini-icon-gear`, `.vikini-icon-plus-hover`, `.vikini-icon-nudge-right`, `.vikini-icon-spin-hover`) gated behind `@media (prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)`, plus explicit `transition: none; transform: none;` inside `@media (prefers-reduced-motion: reduce)`.
2. `[NEW]` `src/components/ui/MotionIcon.tsx` — Create reusable `"use client"` primitive exporting `IconSwapVariant`, `IconSwap` (GPU-composited full `transform` strings, `AnimatePresence mode="popLayout" initial={false}`, `useReducedMotion()`), and `CopyIconMorph`.
3. `[NEW]` `src/components/ui/MotionIcon.test.tsx` — Add unit tests verifying `IconSwap` variants (`pop`, `check`, `slide`), `aria-hidden="true"`, `CopyIconMorph` state morphing and class props, and `prefers-reduced-motion: reduce` rendering.
4. `[MODIFY]` `src/app/features/chat/components/MessageActions.tsx` — Wire `CopyIconMorph` on Copy action, `vikini-icon-spin-hover` (+ `motion-reduce:animate-none`) on Regenerate icon, and `IconSwap` on TTS Speak action.
5. `[MODIFY]` `src/app/features/chat/components/SmartCode.tsx` — Wire `CopyIconMorph` on code block Copy button.
6. `[MODIFY]` `src/app/features/image-gen/components/DescribeImageView.tsx` — Wire `CopyIconMorph` on Copy button and `vikini-icon-spin-hover` on `RefreshCw` reset button.
7. `[MODIFY]` `src/app/features/image-gen/components/DescribeImageView.test.tsx` — Update `vi.mock("framer-motion", ...)` mock (Loại B) to include `motion.span` and `useReducedMotion: () => false`.
8. `[MODIFY]` `src/app/features/chat/components/ComposerSubmitButton.tsx` — Wrap `Square` / `ImageIcon` / `SendHorizontal` inside `IconSwap` (`variant="pop"`) and add `vikini-icon-nudge-right` on `SendHorizontal`.
9. `[MODIFY]` `src/app/features/chat/components/VoiceButton.tsx` — Wrap `Mic` / `Loader2` inside `IconSwap` (`variant="pop"`), keep listening ping ring outside `IconSwap`, add `motion-reduce:animate-none`, and add press scale feedback.
10. `[MODIFY]` `src/app/features/sidebar/components/AppRail.tsx` — Wrap New Chat `Plus`/`Loader2` (`variant="pop"`, `vikini-icon-plus-hover`) and panel toggle `PanelLeftOpen`/`PanelLeftClose` (`variant="slide"`) inside `IconSwap`, with press scale feedback on New Chat.
11. `[MODIFY]` `src/app/features/sidebar/components/RailMenus.tsx` — Update `RAIL_BUTTON_CLASS` for transform press feedback and add `vikini-icon-gear` on `Settings`.
12. `[MODIFY]` `src/app/features/layout/components/HeaderBar.tsx` — Add `vikini-icon-gear` to both mobile `Settings` icons without importing `MotionIcon` or adding Framer Motion elements.
13. `[MODIFY]` `docs/CHANGELOG.md` — Add concise entry for this change keeping file size `< 35,000` bytes.

### Test Contract

- `src/components/ui/MotionIcon.test.tsx`: `IconSwap` swaps cleanly across `stateKey` changes for `"pop"`, `"check"`, `"slide"` with `aria-hidden="true"`; `CopyIconMorph` renders `Copy` then `Check` with `text-(--success)` and honors custom `copyClassName`/`checkClassName`; `prefers-reduced-motion: reduce` mock renders cleanly.
- Existing tests remain green without weakening assertions: `MessageActions.test.tsx`, `SmartCode.test.tsx`, `ComposerSubmitButton.test.tsx`, `VoiceButton.test.tsx`, `AppRail.test.tsx`, `HeaderBar.test.tsx`, `DescribeImageView.test.tsx`.
- Static guards in `src/lib/config/theme-config.test.ts` remain green (zero `transition-all`, zero dead hovers, zero `lucide-react` namespace imports).

### Verification Plan

1. Targeted unit tests via `npx vitest run ...` covering `MotionIcon.test.tsx`, all modified component tests, and `theme-config.test.ts`.
2. Playwright Visual QA via `node scripts/visual-qa-runner.mjs --script <scratch-script>` capturing Desktop (`1440×900`) and Mobile (`375×812`) in Dark and Light themes, asserting `scrollWidth <= innerWidth`, zero console/page errors, and inspecting every PNG with `read_file`.
3. Full verification gate (PowerShell 5.1): `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`.

[PLAN_APPROVED]
