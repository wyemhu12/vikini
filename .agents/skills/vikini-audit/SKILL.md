---
name: vikini-audit
description: "MANDATORY when performing a focused code quality, architecture boundary, UI token, or bilingual compliance audit (/audit) on a file or feature area."
---

# Vikini Code Quality & Architecture Audit (`/audit`)

Use this skill to perform a focused code quality, architecture boundary, UI token, or bilingual compliance audit on a specific file, feature area, or pull request scope.

## Audit Steps

1. **Identify scope** — Determine which file(s) or feature area (`src/lib/features/*`, `src/app/features/*`, `src/app/api/*`, `src/components/ui/*`) to audit.

2. **Check coding standards** (from `src/lib/AGENTS.md` and `.agents/rules/00-core.md`):
   - Zero `any` types (`unknown` with type narrowing required)
   - Proper error handling (`toast.error()` on user-initiated actions + `logger.error()`)
   - Co-located unit tests (`*.test.ts`) for logic in `src/lib/core/` and `src/lib/features/`
   - Correct naming conventions and advisory file size limits (UI/hooks/`src/lib/` `<= 800`, API `<= 500`, functions `<= 100` soft guideline; advisory only — exempt translations/types/constants/registries/tests)

3. **Check API patterns** (if API route in `src/app/api/**`):
   - Uses standardized error classes (`AppError`, `UnauthorizedError`, `ValidationError`, etc.) from `src/lib/utils/errors.ts`
   - Follows Validate → Execute → Respond pattern from `.agents/skills/api-patterns/SKILL.md`
   - Uses `await auth()` + `UnauthorizedError` (or `requireUser()`) consistently
   - No raw unformatted error leaks in production

4. **Check UI standards** (if UI component in `src/app/**` or `src/components/**`, from `src/components/AGENTS.md`):
   - Semantic Vikini 3.0 theme tokens (`bg-(--surface)`, `text-(--text)`, `border-(--line)`, etc.), zero legacy `--border` or dead shadcn classes (`bg-background`, `bg-card`, `text-muted-foreground`), no raw hardcoded palette classes
   - Responsive design (mobile-first) and accessible focus/hover states
   - No browser `alert()` or `confirm()`
   - Zero business logic inside `src/components/ui/`

5. **Check bilingual compliance** (if user-facing, from `.agents/rules/02-bilingual-writing.md` and `.agents/skills/add-translation/SKILL.md`):
   - All user-visible text uses `t("key")`
   - Keys exist in both `src/lib/utils/translations/vi.ts` and `src/lib/utils/translations/en.ts`

6. **Check structural & deep-module criteria (`deslop-please` standards)**:
   - **Automated checks (`tests/architecture/fitness.test.ts`)**: Verify `AF-05` (`module-cycle` in `src/lib/**`), `AF-06` (`tangle` cross-feature edges in `src/lib/features/**`), and `AF-07` (`time-in-test` real timers in Vitest files excluding `tests/e2e/`) pass with zero new violations and zero stale baseline entries.
   - **`shallow-module` (manual check in `src/lib/core/` and `src/lib/features/`)**: Flag modules with overly wide public export surfaces or thin pass-through wrappers that expose complexity instead of hiding it behind narrow entry points. Explicitly exempt Next.js App Router conventions in `src/app/` and shared primitives in `src/components/ui/`.
   - **`field-leak` (manual check in `src/lib/store/`, caches, and stream/transport internals)**: Flag direct external reads or mutations of internal state fields across module boundaries instead of narrow domain actions or encapsulated methods.
   - **First-principles refactor guideline**: Resolve root abstraction, ownership, or encapsulation defects instead of applying mechanical band-aids (do not split cohesive files blindly or add empty wrapper layers).

7. **Check for stale patterns & dead code**:
   - Deprecated API usage
   - Unused imports or dead exports (see `.agents/skills/vikini-simplify/SKILL.md`)
   - `console.log` left in code (only `console.warn` / `console.error` or `logger.*` allowed)

8. **Run verification**:

   ```bash
   npm run verify
   ```

9. **Report** — Summarize findings with severity (`Critical`, `Warning`, `Info`) and exact file/line references.

## Exit Criteria (ALL must pass for audit to PASS)

- [ ] Zero `any` types in audited scope (verified by `npm run lint`)
- [ ] All error handlers show `toast.error()` on user-initiated actions
- [ ] All UI text uses `t("key")` — no hardcoded strings
- [ ] No `console.log` statements
- [ ] `AF-05..AF-07` pass with zero new violations and zero stale baseline entries; any `shallow-module` or `field-leak` findings are reported with exact `file:line`
- [ ] Oversized multi-responsibility files (`> 800` UI/hooks/lib or `> 500` API) noted as advisory `[MINOR]` only (never block cohesive or exempt files)
- [ ] `npm run verify` passes with zero errors
