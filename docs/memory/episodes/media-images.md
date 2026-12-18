# Episodic Memory — Image Studio, Gallery & Gemini Media API

- **Domain**: Image Studio Generation/Editing, Gallery Pagination, Gemini Interactions API & Multimodal Part Round-Trip
- **File Globs**: `src/app/api/generate-image/**`, `src/app/api/edit-image/**`, `src/app/api/edit-image-multi/**`, `src/app/api/describe-image/**`, `src/app/api/gallery/**`, `src/lib/features/image-gen/**`, `src/app/features/image-gen/**`
- **Last Synced**: 2026-12-18
- **Navigation**: [Memory Index](../INDEX.md) | [Full Historical Archive](../archive/lessons-learned-v1-v2.md)

---

## Active Lessons (`status: active`)

### 2026-12-10: Gemini Interactions `safety_settings.threshold = "off"` & Storage-Path Multi-Turn Editing `[status: active]`

- **Symptom**: `POST /v1beta/interactions` returned HTTP 400 rejecting `"block_none"`; `GET /api/gallery` timed out (`57014`) on JSONB `.or(...)` filters and URL handoffs raced async quota loads; multi-turn image edit failed when sending raw base64 back and forth or SVG payloads.
- **Root Cause**: `@google/genai` union types include Vertex-only `"block_none"` whereas Developer API `v1beta/interactions` enforces `"off"`; unindexed `.or(...)` scanned large JSONB rows.
- **Prevention Rule**: Always emit `threshold: "off"` (never `"block_none"`) in `interactionsPayloadBuilder.ts`; pass persisted Supabase Storage paths rather than round-tripping multi-MB base64 on multi-turn edits; use raster-only `ALLOWED_IMAGE_MIME_TYPES` (never allow `image/svg+xml`); keep `Studio`/`Gallery` queries indexed and safe from URL-handoff races before async quota hydration. _(Source: Archive L369–379, L512–518, L751–779)_

### 2026-11-21: Vercel `maxDuration = 300`, `parseImageApiResponse()` & `thought_signature` Round-Trip `[status: active]`

- **Symptom**: `gemini-3-pro-image` requests timed out at 60s on Vercel (`504 Gateway Timeout`) and surfaced raw `SyntaxError` JSON parse crashes; multi-turn edits failed with HTTP 400 (`missing a thought_signature`).
- **Root Cause**: Image routes hardcoded `maxDuration = 60` instead of `300`; client callers ran raw `await response.json()` on plain-text 504 gateway bodies; EditPanel forged fake model history turns without `thought_signature`.
- **Prevention Rule**: Keep `export const maxDuration = 300;` on image generation/editing routes (`src/app/api/edit-image/route.ts:36`, `generate-image/route.ts:43`, `edit-image-multi/route.ts:43`); parse all image client API calls with text-first `parseImageApiResponse()`; NEVER fabricate model turns for uploaded source images (send first edit as a user turn and round-trip real `thought_signature` fields). _(Source: Archive L519–525, L1025–1033)_
