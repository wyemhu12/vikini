# Implementation Plan: Multi-Hero Long-Scroll `/features` Onboarding Landing Page & First-Login Gate

- **Author**: AI Execution Agent
- **Date**: 2026-12-18
- **Revision**: 1
- **Status**: Completed
- **Sensitive Surfaces**: Không chạm bề mặt nhạy cảm (`CRITIC_REQUIRED no` — chỉ chỉnh UI client, CSS scoped, logic lưu cờ onboarding `localStorage`, co-located unit tests, và bản dịch VI/EN).

---

## Technical Plan

### 1. Objective & Scope

Redesign `/features` into a dedicated, full-bleed **Multi-Hero Long-Scroll Onboarding Landing Page** (Apple Keynote × Linear/Vercel dark obsidian aesthetic) covering all 7 public Vikini capability groups with interactive horizontal sub-feature carousels (`←` / `→`), upgraded dynamic rank telemetry, locked dark obsidian styling with language switcher only (no theme switcher), complete exclusion of Strata Local LLM, and a browser-scoped `localStorage` first-login redirect from `/` to `/features?onboarding=1`.

#### Out of Scope / What We're NOT Doing

- Do not modify `*.server.ts`, NextAuth/auth middleware, Supabase DB migrations, or any `src/app/api/**` routes.
- Do not add a theme switcher or `<AppFrame>` sidebar to `/features`.
- Do not display or promote `Strata Local LLM` anywhere on `/features`.
- Do not hardcode fake pricing (`$0`, `$12`, etc.) in `FeatureLimitsTab.tsx`; keep 100% live data from `/api/features/limits`.
- Do not touch `src/lib/utils/motion.ts` existing preset values.

---

### 2. Verified Versions

| Package                | Installed Range (`package.json`) |
| ---------------------- | -------------------------------- |
| `next`                 | `^16.5.1`                        |
| `react`                | `^19.2.3`                        |
| `framer-motion`        | `^12.23.26`                      |
| `@tailwindcss/postcss` | `^4.1.18`                        |
| `lucide-react`         | `^0.562.0`                       |
| `zustand`              | `^5.0.9`                         |

---

### 3. Skills Loaded

| Skill / Rule                              | Applied Decision                                                                                                                                                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.agents/skills/emil-design-eng/SKILL.md` | Use explicit CSS transition properties (ban `transition-all`), GPU-composited transforms, `active:scale-[0.97]` tactile feedback, `EASE.OUT_STRONG` curve, and `useReducedMotion()` support.                                               |
| `.agents/skills/add-translation/SKILL.md` | Add matching 1:1 camelCase keys to both `src/lib/utils/translations/vi.ts` and `src/lib/utils/translations/en.ts`; consume strictly via `useLanguage()` + `t("key")`.                                                                      |
| `.agents/rules/02-bilingual-writing.md`   | Enforce Fixed Bilingual UI Glossary (`Model`, `Gem`, `Persona`, `Dự án`, `Kho kiến thức`, `Tài liệu`, `Tệp`, `Image Studio`, `Thư viện`, `Novelcrafter`, `Prompt Studio`, `Hồ sơ Truyện`, `Đăng nhập`, `Xếp hạng`) and STE-lite microcopy. |

---

### 4. Assumptions

| #   | Verified Fact                                                                                                                                                                                                         | Evidence                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| A1  | `src/app/features/page.tsx:25-31` currently wraps `FeaturesHubPage` inside `<AppFrame>`. Removing `<AppFrame>` decouples `/features` from the sidebar and theme toggle cleanly.                                       | `src/app/features/page.tsx:1-33`                       |
| A2  | `src/app/features/chat/components/ChatApp.tsx:261-263` gates rendering behind `isAuthLoading`, `!isAuthed`, and `isPendingAccess`. Redirecting after those gates avoids redirecting unauthenticated or pending users. | `src/app/features/chat/components/ChatApp.tsx:257-264` |
| A3  | `src/lib/store/languageStore.ts:18-45` exposes `{ language, setLanguage, t, langs }` via `useLanguage()` with `vi`/`en` support; `LanguageUpdater` persists language changes across routes.                           | `src/lib/store/languageStore.ts:18-45`                 |
| A4  | ESLint (`scripts/vikini-design-lint.mjs:134-160`) forbids raw Tailwind palette classes, arbitrary hex utilities, legacy tokens, sub-12px classes, `uppercase`, and dead shadcn classes in `.ts`/`.tsx`.               | `scripts/vikini-design-lint.mjs:12-160`                |
| A5  | `src/lib/config/theme-config.test.ts:375-408` scans UI files for dead hover, `transition-all`, and `z-50`. Use `hover:bg-(--raised-hover)`, explicit `transition-[...]`, and `z-20`/`z-30`.                           | `src/lib/config/theme-config.test.ts:375-408`          |
| A6  | `src/lib/features/hub/featuresCatalog.ts:26-99` is only imported by `FeaturesOverviewTab.tsx` and `featuresCatalog.test.ts`.                                                                                          | `git grep` scan                                        |
| A7  | `src/app/styles/themes/muc.css:6-19` defines `.theme-muc-dark` tokens (`#0e0f13`, `#15171d`, `#1d2029`, `#2a2e38`, `#8ea6ff`), matching the approved dark obsidian mockup.                                            | `src/app/styles/themes/muc.css:6-19`                   |

---

### 5. Implementation Steps / Các Bước Thực Hiện

1. `[NEW]` `src/lib/features/hub/onboardingStorage.ts` — Implement browser onboarding flag helpers (`FEATURES_ONBOARDING_STORAGE_KEY = "vikini_features_onboarding_seen_v1"`, `hasSeenFeaturesOnboarding`, `markFeaturesOnboardingSeen`, `shouldRedirectToFeaturesOnboarding`, `resetFeaturesOnboardingForTest`). Fail safe (return `true`) when `localStorage` throws to prevent redirect loops and log via `logger.warn`.
2. `[NEW]` `src/lib/features/hub/onboardingStorage.test.ts` — Unit test initial unseen redirect, post-mark suppression, guard flags (`!isAuthed`, `isPendingAccess`, `hasConversationParam`, `isRemixMode`), and `SecurityError` fail-safe behavior.
3. `[MODIFY]` `src/lib/features/hub/featuresCatalog.ts` — Replace the 9-card catalog with 7 public Feature Heroes (removing `strata-local`), each having `badgeKey`, `headlineKey`, `summaryKey`, `ctaKey`, `accentVariant`, `href`, `icon`, and 2–4 horizontal `slides` (`visualId`, `tagKey`, `titleKey`, `descKey`, `highlightKeys`). Export `PRACTICAL_WORKFLOWS` (3 cards) and `FEATURES_FAQS` (4 items).
4. `[MODIFY]` `src/lib/features/hub/featuresCatalog.test.ts` — Update assertions (Loại C) for 7 public feature heroes, absence of `strata-local`, `slides.length >= 2`, valid `/` hrefs, unique IDs, and 100% populated `vi`/`en` keys across heroes, slides, workflows, and FAQs.
5. `[MODIFY]` `src/lib/utils/translations/vi.ts` — Add Vietnamese copy for all landing nav, opening hero, 7 feature heroes, 21 sub-feature slides, carousel controls, workflows, FAQs, final CTA, floating dock, and upgraded limits telemetry keys.
6. `[MODIFY]` `src/lib/utils/translations/en.ts` — Add matching English copy with exact 1:1 key parity.
7. `[NEW]` `src/app/styles/features-landing.css` — Scoped `.features-landing-root` dark obsidian tokens, subtle grid backdrop, per-hero ambient auroras, glass panels/nav/stage/dock/CTA glow, RGBA checkerboard, and GPU-composited ambient keyframes with `prefers-reduced-motion` guard.
8. `[MODIFY]` `src/app/globals.css` — Import `./styles/features-landing.css`.
9. `[MODIFY]` `src/app/features/page.tsx` — Remove `<AppFrame>`; wrap `<FeaturesHubPage />` in `.features-landing-root.theme-muc-dark` full-bleed dark obsidian container with `<ErrorBoundary>` and `<Suspense>`.
10. `[NEW]` `src/app/features/hub/components/OpeningHeroStage.tsx` — Monumental Opening Hero with badge, `<h1>`, dual CTAs, layered 3D-style product stage (Auto Router routing SVG, Vikini Live pulsing orb, Image Studio & Novelcrafter preview cards), 4 metric pills, and quick-jump anchor pills (`#hero-<id>`).
11. `[NEW]` `src/app/features/hub/components/FeatureHeroVisuals.tsx` — Animated dark-glass visual demos for Chat/Auto Router, Vikini Live, Image Studio (including interactive draggable Before/After range slider), and Smart Dictation slides using Vikini semantic tokens only.
12. `[NEW]` `src/app/features/hub/components/FeatureHeroVisualsSecondary.tsx` — Animated dark-glass visual demos for Novelcrafter/Prompt Studio, Gems/Personas/Projects RAG, and Security/BYOK slides using Vikini semantic tokens only.
13. `[NEW]` `src/app/features/hub/components/FeatureHeroSection.tsx` — Full-width Feature Hero block with ambient aurora, scroll reveal (`whileInView`), header + CTA, and accessible horizontal sub-feature carousel (`ArrowLeft`/`ArrowRight` buttons, keyboard navigation, directional Framer Motion `AnimatePresence` transitions, slide counter, pagination pills).
14. `[NEW]` `src/app/features/hub/components/FeaturesBottomSections.tsx` — 3 Practical Workflow cards, 4-item FAQ accordion using `getDisclosureMotionProps(shouldReduce)`, and Final CTA banner.
15. `[MODIFY]` `src/app/features/hub/components/FeaturesOverviewTab.tsx` — Compose `<OpeningHeroStage />`, the 7 `<FeatureHeroSection />` sections, and `<FeaturesBottomSections />`.
16. `[MODIFY]` `src/app/features/hub/components/FeatureLimitsTab.tsx` — Upgrade to dark-glass telemetry usage cards with circular SVG progress rings, elevated Rank comparison cards spotlighting the active rank, and glowing Gemini BYOK unlock banner while preserving loading skeleton, error retry, `EmptyState`, and `SettingsModal`.
17. `[MODIFY]` `src/app/features/hub/components/FeaturesHubPage.tsx` — Call `markFeaturesOnboardingSeen()` on mount and CTA clicks; render sticky glass navbar with brand mark, segmented tab toggle (`Features` / `Limits`), `VI | EN` language switcher ONLY (no theme toggle), and `Enter Vikini →` CTA; add floating bottom-center dock after scrolling past the Opening Hero.
18. `[MODIFY]` `src/app/features/hub/components/FeaturesHubPage.test.tsx` — Update tests (Loại C) to cover the 7 public feature heroes, absence of Strata Local LLM and theme toggle, `VI`/`EN` language switch, horizontal carousel arrow cycling, onboarding seen flag marking, limits tab fetch/render, and error retry state.
19. `[MODIFY]` `src/app/features/chat/components/ChatApp.tsx` — Redirect authenticated, non-pending users visiting `/` without `?id=` or `?remix=` to `/features?onboarding=1` when `!hasSeenFeaturesOnboarding()`, rendering `<ChatLoadingScreen />` during redirect to prevent dashboard flash.
20. `[MODIFY]` `docs/CHANGELOG.md` — Record the new `/features` multi-hero onboarding landing page and first-login browser gate (keeping file `< 35,000` bytes).

---

### 6. Test Contract

- `src/lib/features/hub/onboardingStorage.test.ts`: verifies unseen -> redirect, seen -> skip, deep-link/auth/pending guards, and `localStorage` error fail-safe.
- `src/lib/features/hub/featuresCatalog.test.ts` (Loại C): verifies 7 public heroes, no `strata-local`, `>= 2` slides per hero, valid `/` hrefs, unique IDs, and non-empty VI/EN keys for all heroes/slides/workflows/FAQs.
- `src/app/features/hub/components/FeaturesHubPage.test.tsx` (Loại C): verifies navbar has language switcher and NO theme switcher, hero arrows advance sub-feature slides, Strata Local LLM is absent, onboarding storage flag is marked on mount, limits tab displays dynamic API data, and error alert retries properly.
- `src/lib/config/theme-config.test.ts`: must continue to pass (zero dead hover, zero `transition-all`, zero `z-50`).

---

### 7. Verification Plan

1. Run targeted Vitest suite:
   `npx vitest run src/lib/features/hub/onboardingStorage.test.ts src/lib/features/hub/featuresCatalog.test.ts src/app/features/hub/components/FeaturesHubPage.test.tsx src/lib/config/theme-config.test.ts --reporter=dot`
2. Run full verification gate (PowerShell 5.1):
   `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`
3. Run Playwright Visual QA via `node scripts/visual-qa-runner.mjs --script <scratch-script>` capturing Desktop (`1440×900`) and Mobile (`375×812`) PNGs (Opening Hero, Vikini Live Hero, Image Studio Hero after carousel click, Novelcrafter Hero, Workflows & FAQ, Limits Tab) outside git, checking `scrollWidth <= innerWidth`, interactive controls, no theme toggle, no Strata Local text, and inspecting every PNG with `read_file`.
4. Update `docs/CHANGELOG.md` and archive this plan to `docs/plans/archive/2026-12/`.

[PLAN_APPROVED]
