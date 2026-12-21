# Implementation Plan: Fix CI Guards (`TC-12`, `TC-13`), ESLint `curly` Warnings & `lint-staged` Ordering

- **Date**: 2026-12-21
- **Status**: Completed
- **Risk Tier**: Tier 1 (Standard Feature/Bugfix)

## Summary

Fix all GitHub Actions CI failures and lint warnings reported on commit `15f322b`:

1. `TC-13` (`theme-config.test.ts:477`): `UserManager.tsx` is 812 lines (> `MAX_USER_MANAGER_LINES = 800`). Extract `UserBulkActionsBar.tsx` and `UserManagerControls.tsx` (`UserManagerSkeleton` + `UserFilterToolbar`).
2. `TC-12` (`theme-config.test.ts:388`): Replace `transition-all` with explicit `transition-[left,top,width,height]` in `StudioAndNovelVisuals.tsx:119`.
3. ESLint `curly` warnings: Add curly braces to multi-line `if` statements in `useSmartDictation.ts:99-102` and `UserManager.tsx:330-331` (plus line 303 for consistency).
4. `lint-staged` ordering conflict: Update `package.json` `lint-staged` for `*.{ts,tsx,js,jsx}` to `["prettier --write", "eslint --fix", "prettier --write"]`.

## Declared Files

- `[NEW]` `src/app/admin/components/UserBulkActionsBar.tsx`
- `[NEW]` `src/app/admin/components/UserManagerControls.tsx`
- `[MODIFY]` `src/app/admin/components/UserManager.tsx`
- `[MODIFY]` `src/app/features/hub/components/visuals/StudioAndNovelVisuals.tsx`
- `[MODIFY]` `src/lib/features/voice/useSmartDictation.ts`
- `[MODIFY]` `package.json`
- `[MODIFY]` `docs/CHANGELOG.md`

## Verification

- `npx prettier --write` on all changed code files.
- `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`

[PLAN_APPROVED]
