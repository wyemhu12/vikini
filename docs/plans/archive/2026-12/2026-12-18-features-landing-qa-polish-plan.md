# Implementation Plan: `/features` Copy Accuracy, Unnumbered Badges, BYOK FAQ & Dynamic Rank Grid

- **Author**: AI Execution Agent
- **Date**: 2026-12-18
- **Revision**: 1
- **Status**: Completed
- **Sensitive Surfaces**: Không chạm bề mặt nhạy cảm (`CRITIC_REQUIRED no` — chỉ cập nhật bản dịch VI/EN, catalog FAQ, UI client `FeatureLimitsTab.tsx`/`FeatureHeroVisuals.tsx`, co-located unit test, và `docs/CHANGELOG.md`).

---

## Technical Plan

### 1. Objective & Scope

Polish the `/features` onboarding landing page and Limits tab based on user QA screenshots:

1. Remove `"01 • "` .. `"07 • "` numbering prefixes from all 7 hero badges.
2. Correct Hero 1 Slide 2 copy (`ModelComparisonDialog` compares specs/context/pricing/capabilities, not parallel dual-model replies) and update Hero 1 Slide 3 visual + copy to reflect real public Google Docs, Sheets, and Slides support.
3. Add a dedicated 5th FAQ item explaining BYOK (Bring Your Own Key) and current local-browser key handling.
4. Dynamically scale the Rank cards grid in `FeatureLimitsTab.tsx` (3 full-width columns for `Basic`, `Pro`, `Admin` with zero phantom 4th column), remove hollow vertical gap (`flex-1`), and hide the personal local model (`isStrataLocalModel`) from Limits chips and counts.

#### Out of Scope / What We're NOT Doing

- Do not implement Side-by-Side Dual-Model Chat yet (proposed as a separate plan pending user confirmation).
- Do not modify BYOK server routes, encryption vault, or `SettingsModal.tsx` storage behavior in this pass (audit report + options presented for user choice).
- Do not touch `*.server.ts`, DB migrations, or API routes.

---

### 2. Verified Versions

| Package        | Installed Range (`package.json`) |
| -------------- | -------------------------------- |
| `next`         | `^16.5.1`                        |
| `react`        | `^19.2.3`                        |
| `lucide-react` | `^0.562.0`                       |
| `vitest`       | `^4.1.12`                        |

---

### 3. Skills Loaded

| Skill / Rule                              | Applied Decision                                                                                |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `.agents/skills/add-translation/SKILL.md` | Keep exact 1:1 key parity across `vi.ts` and `en.ts`; consume via `useLanguage()` + `t("key")`. |
| `.agents/rules/02-bilingual-writing.md`   | Follow Fixed Bilingual UI Glossary (`Model`, `Xếp hạng`, `Tài liệu`) and STE-lite microcopy.    |

---

### 4. Assumptions

| #   | Verified Fact                                                                                                                                                                                     | Evidence                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| A1  | Hero badges include `"01 • "` .. `"07 • "` prefixes in `vi.ts` and `en.ts`.                                                                                                                       | `src/lib/utils/translations/vi.ts:2727-2745`                       |
| A2  | `ModelComparisonDialog` compares specs/pricing/capabilities rather than streaming dual replies.                                                                                                   | `src/app/features/chat/components/ModelComparisonDialog.tsx:55-92` |
| A3  | `googleDocsUrl.ts` genuinely supports public Google Docs, Sheets, and Slides URLs.                                                                                                                | `src/lib/features/chat/googleDocsUrl.ts:35-201`                    |
| A4  | `limitsPresenter.ts` outputs `basic`, `pro`, and `admin` ranks (3 total), while `src/app/features/hub/components/FeatureLimitsTab.tsx:228` hardcodes `xl:grid-cols-4` and line 247 uses `flex-1`. | `src/app/features/hub/components/FeatureLimitsTab.tsx:228-247`     |
| A5  | `isStrataLocalModel` is exported from `src/lib/core/modelRegistry.ts` and reused by `ModelComparisonDialog.tsx`.                                                                                  | `src/app/features/chat/components/ModelComparisonDialog.tsx:22`    |

---

### 5. Implementation Steps / Các Bước Thực Hiện

1. `[MODIFY]` `src/lib/utils/translations/vi.ts` — Remove `"01 • "`..`"07 • "` from hero badges, fix `slideChatModelsDesc`/`slideChatModelsHl1` to describe spec/pricing comparison accurately, update `slideChatDocsTitle`/`slideChatDocsDesc` to mention Docs, Sheets, and Slides, and add `featuresFaqWhatIsByokQ`/`featuresFaqWhatIsByokA`.
2. `[MODIFY]` `src/lib/utils/translations/en.ts` — Apply exact 1:1 English counterparts for all changed and added keys.
3. `[MODIFY]` `src/lib/features/hub/featuresCatalog.ts` — Insert `faq-what-is-byok` right before `faq-byok` in `FEATURES_FAQS` (5 FAQs total).
4. `[MODIFY]` `src/lib/features/hub/featuresCatalog.test.ts` — Update FAQ length assertion (Loại C) from `4` to `5`.
5. `[MODIFY]` `src/app/features/hub/components/FeatureHeroVisuals.tsx` — Add `Slides` (`Presentation` icon) tile to `GoogleDocsVisual`.
6. `[MODIFY]` `src/app/features/hub/components/FeatureLimitsTab.tsx` — Add `getRankGridClass(count)` (`1`/`2`/`3`/`4+` columns), remove `flex-1` from the quota `<ul>`, and filter `!isStrataLocalModel(model.id)` for chips and counts.
7. `[MODIFY]` `docs/CHANGELOG.md` — Concisely note these polish adjustments inside the existing 2026-12-18 landing page entry so `CHANGELOG.md` stays strictly `< 35,000` bytes.

---

### 6. Test Contract

- `src/lib/features/hub/featuresCatalog.test.ts` (Loại C): verifies 5 bilingual FAQs including `faq-what-is-byok` and valid catalog keys.
- `src/app/features/hub/components/FeaturesHubPage.test.tsx`: continues to pass without weakening assertions.

---

### 7. Verification Plan

1. Run `npx vitest run src/lib/features/hub/featuresCatalog.test.ts src/app/features/hub/components/FeaturesHubPage.test.tsx --reporter=dot`.
2. Run `npm run type-check; npm run lint; node scripts/verify-docs.mjs --strict-shorthand`.
3. Update the scratch Playwright Visual QA script to mock 3 real ranks (`basic`, `pro`, `admin`), run `node scripts/visual-qa-runner.mjs`, and inspect the updated PNG screenshots via `read_file`.
4. Archive this plan to `docs/plans/archive/2026-12/` with `Status: Completed`.

[PLAN_APPROVED]
