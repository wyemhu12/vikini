# Business Logic & Core Libraries Guide (`src/lib/`)

> Before editing shared modules in `src/lib/core/` or `src/lib/features/`, run `/blast-radius` per `.agents/skills/vikini-investigate/SKILL.md`.

## Automated Layer Boundaries (Enforced by `tests/architecture/fitness.test.ts`)

- **AF-01**: `src/components/ui/**` cannot import `@/lib/features/` or `@/app/`.
- **AF-02**: Client boundary modules (`src/components/**`, `src/lib/store/**`, `src/app/features/**`, and `"use client"` files outside `src/app/api/**`) cannot import `*.server` (including `import type`).
- **AF-03**: Non-test `src/lib/core/**` cannot import upward into `src/lib/features/` or `src/app/`.
- **AF-04**: Non-test `*.server.*` files cannot declare `"use client"`.
- **AF-05**: Non-test `src/lib/**` modules cannot introduce new runtime value-import cycles outside `ALLOWED_LIB_VALUE_CYCLES`, and resolved baseline entries must be pruned (`staleEntries === []`).
- **AF-06**: Non-test `src/lib/features/**` modules cannot introduce new cross-feature import edges outside `ALLOWED_CROSS_FEATURE_EDGES`, and resolved baseline entries must be pruned (`staleEntries === []`).
- **AF-07**: Vitest files under `src/` and `tests/` (excluding `tests/e2e/`) cannot call real `setTimeout`/`setInterval` without `useFakeTimers()` outside `TIME_IN_TEST_BASELINE`, and resolved baseline entries must be pruned (`staleEntries === []`).

## TypeScript Strictness, Testing & Modularity

- **TS Discipline**: Strict `.ts`/`.tsx` only; prefer `interface` for object shapes; `any` is BANNED everywhere — use `unknown` + narrowing (`error instanceof Error`). Centralize constants in `src/lib/utils/constants.ts`.
- **Error Feedback**: Never swallow catches silently. Surface user-action failures with `toast.error()` and log via `logger.error()`.
- **Infra Hook Separation**: Infrastructure hooks (`useSpeechRecognition`, `useWebSocket`, audio/transport hooks) MUST NOT import i18n or UI stores; return typed error codes/errors for callers to translate.
- **Co-Located Unit Tests (MANDATORY)**: Every logic file added or modified in `src/lib/core/` or `src/lib/features/` MUST have a co-located `*.test.ts` testing happy path and error cases.
- **Size Limits (Advisory Only)**: Core/feature modules `<= 800` lines (`300–600` soft target); custom hooks `<= 800` lines (`300–500` soft target); functions `<= 100` lines soft guideline (split when branching/nesting gets deep). Advisory only — never block or force artificial splits on cohesive single-responsibility files; suggest splitting only when exceeding cap AND mixing distinct responsibilities. Exempt: translation (`vi.ts`, `en.ts`), type (`*.d.ts`, `src/types/**`), constant (`constants.ts`), static registry/help data (`modelRegistry.ts`, `helpTopics.ts`), and test (`*.test.ts(x)`, `*.spec.ts(x)`) files.
