# ADR-0003: Live Voice, Streaming `maxDuration` Tiers & Client-Server Boundaries

- **Status**: Accepted
- **Date**: 2026-12-18
- **Navigation**: [Memory Index](../INDEX.md) | [Chat & Streaming Episodes](../episodes/chat-streaming.md) | [Supabase & RLS Episodes](../episodes/supabase-rls.md)

## Context

Multi-provider SSE chat, Gemini Live Voice (`@google/genai ^3.11.1`), Image Studio generation, and Novelcrafter streams share user quotas and Supabase Storage while running across serverless route timeouts. Uncoordinated Redis locks, client imports of `*.server` files, or naive `maxDuration` defaults led to race conditions, timeouts, and security boundary leaks.

## Decision

1. **Lock-First Live Voice Session Lifecycle**: Enforce concurrency, orphan reconciliation, metadata sealing (AES-256-GCM), and conditional releases inside atomic 1-RTT Redis Lua scripts (`src/lib/features/live/liveSessionLockScripts.server.ts`). Pair server-side `assertLiveFeatureAccess` + `@google/genai` `ClientEvent` typing (`input.video.append`) with monotonic client `connectionGenRef` teardown guards (`src/lib/features/live/liveSessionTransport.ts`).
2. **Serverless `maxDuration` Timeout Tiers (`src/app/api/AGENTS.md`)**: Align Next.js App Router timeouts with workload reality: `800s` (`chat-stream`), `300s` (`edit-image`, `edit-image-multi`, `generate-image`, `novelcrafter/stream`, `novelcrafter/workshop-chat`), `60s` (`cron/cleanup`, `novelcrafter/codex-extract`, `projects/[id]/knowledge`), `30s` (`describe-image`, `features/limits`, `live/*`, `novelcrafter/quick-check`), `10s` (`prompt-suggest`).
3. **Strict Layer & Server-Only Isolation (AF-01..AF-04)**: Client boundaries (`src/components/**`, `src/lib/store/**`, `src/app/features/**`, `"use client"` files outside `src/app/api/**`) MUST NOT import `*.server` modules (including `import type`); `*.server.*` files MUST NOT declare `"use client"`; `src/lib/core/**` MUST NOT import upward into features/app; `src/components/ui/**` stays domain-free.

## Consequences & Enforcement

- **Enforced by**: `tests/architecture/fitness.test.ts` (AF-01..AF-04 AST checks on every `npm run test:run`), `.agents/scripts/code-freeze-guard.js` (`*.server.*` & auth `force_ask`), and `src/app/api/AGENTS.md` (`TC-G5`).
- **Source Anchors**: [`src/app/api/chat-stream/route.ts`](../../../src/app/api/chat-stream/route.ts), [`src/app/api/live/token/route.ts`](../../../src/app/api/live/token/route.ts), [`src/lib/features/live/liveSessionLockScripts.server.ts`](../../../src/lib/features/live/liveSessionLockScripts.server.ts), [`tests/architecture/architectureRules.ts`](../../../tests/architecture/architectureRules.ts).
