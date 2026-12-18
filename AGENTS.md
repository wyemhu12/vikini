<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Vikini Governance Pointers (Non-Discoverable)

- **Verification Gate**: `npm run verify` (PowerShell 5.1: `npm run type-check; npm run lint; npm run test:run; node scripts/verify-docs.mjs --strict-shorthand`).
- **Governance Hub**: `.agents/README.md` (`always_on` rules live in `.agents/rules/{00-core,01-workflow}.md`).
- **Mandatory `read_file` Map Before Subtree Edits** (walk-up only triggers from subtree CWD):
  - `src/app/api/**` ➔ `src/app/api/AGENTS.md`
  - `src/components/**`, `src/app/features/**`, `src/app/admin/**`, `src/app/**/*.tsx`, `src/app/styles/**` ➔ `src/components/AGENTS.md`
  - `src/lib/**` ➔ `src/lib/AGENTS.md`
  - `supabase/**` ➔ `supabase/AGENTS.md`
