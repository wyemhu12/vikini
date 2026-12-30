# Domains 4–6: Performance, Architecture & Quality, and Accessibility / UX (2025–2026)

Reference for Mode B (Full 2026 10-Domain Audit) in [SKILL.md](../SKILL.md).

## Domain 4: Web Performance, Core Web Vitals & AI Streaming UX

Standards: **Google Core Web Vitals** (p75 field data: CrUX / RUM) and **LLM Streaming UX Budgets**.

- [ ] **Core Web Vitals (p75)**: Verify `LCP <= 2.5s`, `INP <= 200ms`, and `CLS <= 0.1` across desktop & mobile (simulate 4x–6x CPU throttling in Lighthouse / DevTools).
- [ ] **AI Streaming Latency**: Measure `TTFT` (target `< 300–500ms` depending on prefill/context), `TPOT` / ITL (target `< 30–50ms/token`, ~20–35 tok/s), and `E2EL = TTFT + (Output Tokens - 1) * TPOT` on `src/app/api/chat-stream/route.ts`.
- [ ] **Main-Thread 60fps & Re-Render Storms**: Confirm SSE token bursts batch updates (e.g., `requestAnimationFrame` or memoized markdown/code blocks) so clicking **Stop Generating** stays under `200ms` INP and older messages do not re-render or re-highlight.
- [ ] **Bundle Budget (`SG-11`)**: Check `node scripts/verify-security-guards.mjs --check-bundle` output (advisory warning `> 512 KB`, hard cap `> 1,536 KB` per chunk) and run `npm run analyze` to verify heavy libraries (`recharts`, `exceljs`, `docx`, `tiptap`, `framer-motion`) stay lazy-loaded.
- [ ] **Layout Stability & Motion**: Confirm explicit sizing/containment for incoming chat messages, images, and toolbars (`0` unexpected layout shifts), GPU-composited transforms, and `prefers-reduced-motion` support (see `.agents/skills/review-animations/SKILL.md`).

## Domain 5: Architecture, Code Quality & Test Reliability (ISO/IEC 25010:2023)

Standards: **ISO/IEC 25010:2023** (9 characteristics including **Safety**), **Architecture Fitness Functions**, **Property-Based Testing**, and **Mutation Testing**.

- [ ] **Layer & Contract Fitness**: Verify `tests/architecture/fitness.test.ts` (`AF-01..AF-07`: UI purity, client/server isolation, core upward ban, `"use client"` in `.server.ts`, cycles, cross-feature tangles, real timers in tests) and `tests/architecture/contractsParity.test.ts` pass with `0` stale baselines.
- [ ] **Deep Modules & Encapsulation**: Manually inspect `src/lib/core/`, `src/lib/features/`, `src/lib/store/`, and stream internals for `shallow-module` (wide/pass-through wrappers) and `field-leak` (external mutation of internal state fields); report exact `file:line`.
- [ ] **Type Safety & Core Ratchet**: Confirm `npm run type-check` passes both `tsconfig.json` and `tsconfig.strict-core.json` (`noUncheckedIndexedAccess: true`), `0` `any`, `0` `console.log`, and `0` silent catches.
- [ ] **Test Quality (Beyond Line Coverage)**: Check co-located `*.test.ts` existence, `fast-check` property-based tests on invariants (`sync`, `encryption`, `xss`, `ssrf`, `thinkTags`, `quota`), and on-demand Stryker mutation runs (`npm run test:mutate`, target `>= 75–80%` on critical security/quota/auth modules).
- [ ] **Dead Code & Advisory Size Caps**: Flag dead exports/deprecated APIs (see `.agents/skills/vikini-simplify/SKILL.md`) and note multi-responsibility files `> 800` lines (UI/hooks/`src/lib/`) or `> 500` lines (API routes) as advisory `[MINOR]` only.

## Domain 6: Accessibility (WCAG 2.2 AA / EAA), Design Tokens, i18n & Visual QA

Standards: **WCAG 2.2 Level AA**, **ISO/IEC 40500**, **EN 301 549**, and **European Accessibility Act (EAA, enforced June 28, 2025)**.

- [ ] **Streaming Chat 3-Region A11y**: Confirm chat UI avoids the "Screen Reader Scream" — (1) message log streams silently without `aria-live` on token nodes, (2) a separate `sr-only` `role="status" aria-live="polite" aria-atomic="true"` region announces lifecycle milestones only (_sent_ / _complete_), and (3) composer/Stop/Regenerate controls preserve predictable focus.
- [ ] **Automated & Manual A11y Matrix**: Run `npx playwright test tests/e2e/a11y.spec.ts` (`axe-core` catches ~30–40% of issues); supplement with keyboard-only walkthrough (including `@dnd-kit` drag alternatives per WCAG `2.5.7`), mobile touch targets (`>= 44x44px` / `2.5.8`), `400%` zoom reflow (`1.4.10`), visible focus (`2.4.11`), and screen-reader checks (NVDA/JAWS on Windows, VoiceOver on macOS/iOS, TalkBack on Android).
- [ ] **Vikini 3.0 Design Tokens**: Confirm `npm run lint` (`scripts/vikini-design-lint.mjs`) passes (`0` raw palette utilities, `0` legacy aliases/`--border`, `0` dead shadcn classes, `0` sub-12px/px font utilities), no browser `alert()`/`confirm()`, and pure `src/components/ui/`.
- [ ] **Bilingual Compliance**: Verify every user-visible string uses `t("key")` with 1:1 parity in `src/lib/utils/translations/vi.ts` and `en.ts`, following `.agents/rules/02-bilingual-writing.md` and `.agents/skills/add-translation/SKILL.md`.
- [ ] **Visual QA Gate**: Run Playwright via `node scripts/visual-qa-runner.mjs --script <path>` (`stdio: "ignore"`), capturing Desktop `1440px` & Mobile `375px` across Dark/Light themes, and inspect each PNG via `read_file`.
