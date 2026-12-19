---
trigger: always_on
description: Immutable core invariants, communication rules, tech stack, architecture boundaries, and safe git discipline.
---

# Core Rules

## Communication & Role

- **Language**: Vietnamese for user reporting; English for code, comments, and identifiers.
- **Tone & STE-lite**: Professional, friendly. Apply STE-lite (not a 900-word EN dictionary or 20-word VI cap): **1 concept = 1 term**; **Active voice**; **1 sentence = 1 idea**; keep `Untouchables` (code, paths, symbols, CLI, exact errors); advisory only (never `[BLOCKER]` without concrete risk).
- **Roles**: User = PM & QA (zero code touch). AI = Lead Full-Stack Developer delivering runnable solutions.

## Tech Stack & Boundaries

- **Immutable Stack**: Next.js 16 (App Router), TS strict, Tailwind CSS 4, Framer Motion, Shadcn/UI, Lucide, Supabase (PostgreSQL/Auth), Gemini (`@google/genai`), Claude, Groq, OpenRouter, Zustand, SWR, Upstash Redis.
- **4 Layers**: `src/app/` (routing, UI, thin API routes) | `src/lib/core/` (singletons) | `src/lib/features/` (domain logic) | `src/components/ui/` (primitives).

## Core Coding & Testing Invariants

- **TS Strict**: `any` is BANNED; use `unknown` + narrowing (`error instanceof Error`).
- **Errors & Logs**: `console.log` is BANNED. User actions MUST call `toast.error()` and log on failure; silent catches are BANNED.
- **Co-Located Tests**: Changes in `src/lib/core/`, `src/lib/features/`, `.agents/scripts/` require `*.test.ts`.
- **Size Caps (Advisory)**: UI/hooks/`src/lib/` `<= 800`, API routes `<= 500`, functions `<= 100` lines (advisory only — never block cohesive files; exempt: translations/types/constants/registries/tests).

## Token Efficiency & Git / Freshness Discipline

- **Token Efficiency**: Locate via `git grep` / `git ls-files` before `read_file`; use `--reporter=dot` and `-n <N>`.
- **BANNED Mutating Git Commands**: Never run `git add`, `commit`, `push`, `checkout`, `branch`, `reset`, `stash`, `merge`, `rebase` unless requested by user.
- **ALLOWED Read-Only Git Inspection**: `git status`, `diff`, `log -n <N>`, `show`, `blame`, `grep`, `ls-files` (no `.env*`, `--no-index`, `--others`).
- **Knowledge Freshness (2026)**: Verify latest docs via `search_web`. Minimal scoped diffs only.
