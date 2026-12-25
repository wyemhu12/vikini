# API Route Handlers Guide (`src/app/api/`)

> Required pre-work skills: `.agents/skills/api-patterns/SKILL.md` (and `.agents/skills/streaming-patterns/SKILL.md` for SSE).

## Route Pattern (Thin Orchestration <= 500 Lines — Advisory)

- **Validate → Execute → Respond**: Keep handlers thin; move domain logic into `src/lib/features/**`. The `<= 500` line limit is advisory only — do not block cohesive handlers; suggest splitting only when exceeding cap AND mixing distinct responsibilities.
- **Auth & Input**: Authenticate first (`auth()` / `requireUser()`), validate request bodies/params with Zod, and isolate admin/secret operations inside `*.server.ts`.
- **Errors & Responses**: Use standardized helpers (`AppError` subclasses + response helpers per `api-patterns/SKILL.md`). Never expose raw internal stack traces to clients.
- **Rate Limiting**: Enforce Upstash Redis limits on AI generation, live voice, and mutation routes.
- **SSE Cleanup**: Always listen to `req.signal.addEventListener("abort", ...)` and tear down upstream streams/locks when clients disconnect.

## Verified `maxDuration` Tiers (Next.js App Router)

Match Vercel/Next.js function timeouts to real workload classes:

- **`800s` (Long SSE Chat Stream)**: `src/app/api/chat-stream/route.ts:6`
- **`600s` (Long Novelcrafter Blueprint / Outline Streams)**: `src/app/api/novelcrafter/stream/route.ts:22`
- **`300s` (Image Studio & Workshop Streams)**: `src/app/api/edit-image/route.ts:36`, `src/app/api/edit-image-multi/route.ts:43`, `src/app/api/generate-image/route.ts:51`, `src/app/api/novelcrafter/workshop-chat/route.ts:6`
- **`180s` (Long Codex Auto-Extract)**: `src/app/api/novelcrafter/codex-extract/route.ts:6`
- **`60s` (Background Jobs, Quick Check & RAG Ingestion)**: `src/app/api/cron/cleanup/route.ts:9`, `src/app/api/novelcrafter/quick-check/route.ts:6`, `src/app/api/projects/[id]/knowledge/route.ts:7`
- **`30s` (Standard AI & Live Endpoints)**: `src/app/api/describe-image/route.ts:18`, `src/app/api/features/limits/route.ts:6`, `src/app/api/live/token/route.ts:6`
- **`10s` (Lightweight Helper)**: `src/app/api/prompt-suggest/route.ts:16`
