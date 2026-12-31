# Vikini CoALA Memory Index

> Single-read long-term memory hub (`<= 8,192` UTF-8 bytes). Read this index first during `/debug`, `/post-fix`, `/why`, and `/recall`, then open ONLY the matching `episodes/*.md` or `adr/*.md` file.

---

## 1. Episodic Memory (`docs/memory/episodes/` — Domain Lessons)

| Domain                       | File Globs                                                                                                                 | Key Active Lessons (`status: active`)                                                                                                                                                                                             | Link                                              |
| :--------------------------- | :------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| **Chat, SSE & Live Voice**   | `src/app/api/chat-stream/**`, `src/app/api/live/**`, `src/lib/features/{chat,live,files}/**`, `src/app/features/chat/**`   | Redis Lua locks, `ClientEvent` types, `connectionGenRef`, `abortMessageLoad()`, `data:` upload morphing, `withIdleTimeout` cleanup, `thoughtSignatures`                                                                           | [chat-streaming.md](./episodes/chat-streaming.md) |
| **UI Tokens, Motion & i18n** | `src/app/styles/**`, `src/components/**`, `src/app/features/**/*.tsx`, `src/lib/store/**`, `src/lib/utils/translations/**` | Vikini 3.0 tokens (`border-(--line)`), strict `TranslationKey`, `useShallow` selectors, `wrap-anywhere`, `AlertDialog` focus, TDZ leaf constants                                                                                  | [ui-tokens.md](./episodes/ui-tokens.md)           |
| **Supabase, RLS & Security** | `supabase/**`, `src/app/api/{admin,auth}/**`, `src/lib/core/*.server.ts`, `src/lib/features/{auth,projects}/**`            | Custom DNS `lookup` SSRF pinning, exact bucket MIME match, partial unique `clientMessageId`, Zod v4 `.issues`, PostgREST `PGRST201` FK, OOXML zip-bomb check, email/Google user IDs, HTTPS `AUTH_URL ?? NEXTAUTH_URL` `trustHost` | [supabase-rls.md](./episodes/supabase-rls.md)     |
| **Novelcrafter Studio**      | `src/app/features/novelcrafter/**`, `src/lib/features/novelcrafter/**`, `src/app/api/novelcrafter/**`                      | Tiptap `useLayoutEffect` flush, XML prompt-boundary escape, `409` shrinkage / `500 STORY_STATE_CORRUPTED`, read-only `GET`, `serverVersionRef`, Strata parity, DOM mirror scroll                                                  | [novelcrafter.md](./episodes/novelcrafter.md)     |
| **Image Studio & Media**     | `src/app/api/{generate-image,edit-image*,describe-image,gallery}/**`, `src/{lib,app}/features/image-gen/**`                | Interactions `threshold: "off"`, `maxDuration = 300`, `parseImageApiResponse()`, storage-path edits, raster MIME allowlist, `thought_signature` passthrough                                                                       | [media-images.md](./episodes/media-images.md)     |
| **Governance & Tooling**     | `.agents/**`, `scripts/**`, `.github/workflows/**`, `tests/architecture/**`, `AGENTS.md`                                   | Antigravity `exit 0` JSON contract, `visual-qa-runner.mjs` `stdio: "ignore"`, Cross-OS `toPosix()`, Prettier before verify, 0 tables in `always_on`, `/blast-radius`                                                              | [governance.md](./episodes/governance.md)         |

---

## 2. Semantic Memory (`docs/memory/adr/` — Accepted Architectural Decisions)

- [0001-governance-v3-architecture.md](./adr/0001-governance-v3-architecture.md): Risk Tiers 0/1/2, standard `.agents/`, `force_ask` secrets, 4 Antigravity hooks, `always_on <= 6,000`, `@reviewer <= 3,800`, hierarchical `AGENTS.md`, CoALA Memory.
- [0002-vikini-3-design-tokens.md](./adr/0002-vikini-3-design-tokens.md): Vikini 3.0 Tailwind v4 tokens (`--line`, no `--border`/dead shadcn), `vikini-design/*` ESLint guards, Playwright Visual QA invariants.
- [0003-live-voice-and-streaming-boundaries.md](./adr/0003-live-voice-and-streaming-boundaries.md): Lock-first Live Voice Lua scripts, `maxDuration` (`800/300/60/30/10`), AF-01..AF-04 client/server boundaries.

---

## 3. Recording New Lessons (`/post-fix`) & Historical Archive

- **Add new lessons**: Append `### YYYY-MM-DD: <Title> [status: active]` (`Symptom`, `Root Cause`, `Prevention Rule`) to the matching `episodes/<domain>.md`, then refresh that domain row's highlight above if needed (`<= 8,192` bytes total).
- **Deprecated V2 entries**: Already flagged inside `episodes/*.md` (`[status: deprecated]`) so agents do not apply retired 2.x CSS tokens, Deep Research pollers, or legacy runner assumptions.
- **Full Historical Archive (V1–V2)**: Byte-exact preservation (`179,926` bytes, 88 historical entries) lives at [lessons-learned-v1-v2.md](./archive/lessons-learned-v1-v2.md). Pointer stub: [../lessons-learned.md](../lessons-learned.md).
