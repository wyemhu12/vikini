# docs/security.md

## Supabase & Row Level Security (RLS)

### Current Setup

- **All server-side queries use `service_role` key** via `getSupabaseAdmin()` in `src/lib/core/supabase.server.ts`
- `service_role` key **bypasses RLS** completely
- App handles authorization in application code (checking `userId` before operations)

### RLS Status (Updated 2026-10-12 — Audit Cycle 2)

RLS has been **enabled and hardened** across all tables. Most user data tables have **no SELECT/INSERT/UPDATE/DELETE policies** for `authenticated` or `anon` roles — only `service_role` can access them (server-side authorization model).

In Audit Cycle 2 (2026-10-12), 4 `SECURITY DEFINER` RPC functions and 4 sensitive tables were hardened via migration `20261012000000_rls_security_audit_cycle_2.sql`:

1. `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated` on:
   - `increment_daily_message_count(TEXT, DATE)`
   - `increment_daily_research_count(TEXT, DATE)` _(legacy — không còn code ứng dụng dùng; chờ D1)_
   - `match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER)` (hardened with mandatory `p_user_id` ownership join via `20261230133000_rag_rpc_user_ownership.sql`; preserves `search_path = public, extensions, pg_temp` for pgvector `<=>` operator)
   - `get_project_storage_bytes(UUID, TEXT)` (hardened with mandatory `p_user_id` ownership join via `20261230133000_rag_rpc_user_ownership.sql`)
2. Direct client permissions revoked on `daily_message_counts`, `daily_research_counts` _(legacy)_, `research_tasks` _(legacy)_, and `personas`.

### Web AppSec & AI Security Hardening (2026-12-30 — Domains 1 & 2)

- **Strict Nonce CSP (`src/proxy.ts`, `src/lib/config/csp.ts`, `next.config.ts`)**: Per-request cryptographic nonce CSP (`script-src 'self' 'nonce-...' 'strict-dynamic'`, `worker-src 'self'`, strict `img-src` allowlist without wildcard `https:`) delivered exclusively by `src/proxy.ts` for HTML pages (including prefetch requests); `/api/:path*` uses isolated `default-src 'none'; frame-ancestors 'none'`. `poweredByHeader: false` enabled; NextAuth `trustHost` resolves via `resolveTrustHost()` (non-production `true`; explicit `AUTH_TRUST_HOST=false` kill-switch always `false`; explicit `AUTH_TRUST_HOST=true` `true`; otherwise `Boolean(VERCEL)` or valid pinned HTTPS `AUTH_URL ?? NEXTAUTH_URL` without userinfo).
- **Fail-Closed Auth & Rate Limits (`requireApprovedUser`, `consumeRateLimit`)**: Unified `requireUser()` and resource routes (`gallery`, `gallery/[id]`, `image-studio/svg/[messageId]`, `projects`) onto DB-backed `requireApprovedUser()`; added isolated per-tier `consumeRateLimit()` buckets across 18 route/method groups; replaced unbounded `req.json()` on `chat-stream`, `POST /api/projects`, and `PATCH /api/messages/[id]/tag` with `readBoundedJsonBody()`.
- **Encryption, SSRF & Query Isolation**: Enforced strict AES-256-GCM inside `decryptEncryptedText()` across BYOK, Codex, Prompt Studio, and Trash vaults; replaced PostgREST `.or()` in `gems.ts` with parallel parameterized `.eq()` queries; migrated Google Docs export fetch to DNS-pinned `fetchPinnedHttpsGet()`.
- **RAG, Agentic Tools & Markdown XSS**: Isolated untrusted RAG chunks out of `systemInstruction` into the `user` message with delimiter/XML escaping and `RAG_UNTRUSTED_DATA_GUARD` (plus `RAG_EMPTY_HIT_NOTICE` for zero-hit grounding); gated Anthropic `web_fetch_20250910` behind `enableWebSearch`; capped tool execution at `MAX_TOOL_CALLS_PER_ROUND = 8` with 1:1 protocol parity; blocked external Markdown image auto-fetching via `isAllowedMarkdownImageUrl()` + `SafeMarkdownImage` and wrapped `<a>` links in `sanitizeUrl()`.

Config table `rank_configs` has a read-only policy for authenticated users (legacy table `allowed_mime_types` was dropped in migration 021). Migration `20261210120000_gallery_and_messages_indexes.sql` adds performance indexes only (no new tables, keeping `conversations` & `messages` strictly `service_role`-only under RLS).

> [!WARNING]
> **If you add client-side Supabase calls with `anon` key in the future, you MUST add RLS policies for the affected tables.** Without policies, `anon`/`authenticated` users will get zero access (blocked by RLS, error code 42501).

### Tables with RLS Status

| Table                         | Has Policies | Notes                                                                                                               |
| ----------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| `profiles`                    | ❌           | Access via service_role only                                                                                        |
| `conversations`               | ❌           | Access via service_role only                                                                                        |
| `messages`                    | ❌           | Access via service_role only                                                                                        |
| `files`                       | ❌ (REVOKED) | Deny-by-default, service_role only (20261217120000)                                                                 |
| `gems`                        | ❌           | Access via service_role only                                                                                        |
| `gem_versions`                | ❌           | Access via service_role only                                                                                        |
| `gem_runs`                    | ❌           | Access via service_role only                                                                                        |
| `daily_message_counts`        | ❌ (REVOKED) | Deny-by-default, service_role only (Cycle 2)                                                                        |
| `daily_research_counts`       | ❌ (REVOKED) | Legacy (không còn code ứng dụng dùng; chờ D1) — Deny-by-default, service_role only (Cycle 2)                        |
| `research_tasks`              | ❌ (REVOKED) | Legacy (không còn code ứng dụng dùng; chờ D1) — Deny-by-default, service_role only (Cycle 2)                        |
| `personas`                    | ❌ (REVOKED) | Deny-by-default, service_role only (Cycle 2)                                                                        |
| `admin_audit_logs`            | ❌           | Access via service_role only                                                                                        |
| `temp_user_ranks`             | ❌           | Access via service_role only                                                                                        |
| `projects`                    | ❌ (REVOKED) | Deny-by-default, service_role only (20261217120000)                                                                 |
| `knowledge_documents`         | ❌ (REVOKED) | Deny-by-default, service_role only (20261217120000)                                                                 |
| `knowledge_chunks`            | ❌ (REVOKED) | Deny-by-default, service_role only (20261217120000)                                                                 |
| `rank_configs`                | ✅           | Read-only for authenticated; `image_batch_limits` (20261219220000) has `CHECK` & Admin PATCH fail-closed validation |
| `user_byok_keys`              | ❌ (REVOKED) | Deny-by-default, service_role only (20261218230000, AES-256-GCM encrypted BYOK vault)                               |
| `user_prompt_studio_settings` | ❌ (REVOKED) | Deny-by-default, service_role only (20261223120000, AES-256-GCM encrypted Prompt Studio + CAS version)              |
| `novelcrafter_trash_items`    | ❌ (REVOKED) | Deny-by-default, service_role only (20261223120000, AES-256-GCM 30-day soft-delete Trash Bin)                       |

### Adding Client-Side Supabase Access

If you need to add browser-side Supabase queries:

1. Create a client-side Supabase client with `anon` key
2. Add RLS policies for each table the client needs to access
3. Example policy for user-owned data:
   ```sql
   CREATE POLICY "Users can access own data" ON public.conversations
     FOR ALL TO authenticated
     USING (user_id = auth.uid()::text);
   ```

## Encryption

All message `content` and `meta.reasoning` are encrypted before storing in DB via AES-256-GCM with mandatory 16-byte authentication tag validation (`authTagLength: 16`, strict hex/byte-length checks, legacy AES-256-CBC decryption support). Encryption in `messages.ts` (`saveMessage`, `upsertMessage`, `encryptMetaReasoning`) is strictly **fail-closed** (`500 ENCRYPTION_ERROR`, never falling back to plaintext), and `validateEnv()` enforces a 64-character hex `DATA_ENCRYPTION_KEY`. See `src/lib/core/encryption.ts`.

## Rate Limiting

Atomic 1-RTT Lua sliding-window rate limiting via shared Upstash Redis singleton (`src/lib/core/redis.server.ts`, `src/lib/core/rateLimit.ts`):

- Rejected requests never call `ZADD` (preventing lockout extension), and Redis network errors fail over to an OOM-capped in-memory store (`MAX_MEM_STORE_ENTRIES = 10000`).
- Authenticated API routes (`/api/gems`, `/api/personas`, image routes) authenticate **before** rate limiting and key by canonical `userId` rather than spoofable `x-forwarded-for`.
- `RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW_SECONDS` are configured as **Coolify Environment Variables** (optional; defaults: `20` requests / `60s`).
- Additional per-rank daily message limits are configured via the Admin Dashboard (`/admin` → Limits tab) and stored in the `rank_configs` DB table.
- **Upstash SDK Security Baseline (Updated 2026-11-30)**: `@upstash/redis` is pinned to `>= 1.41.1` (`package.json`, `package-lock.json`) to remediate Upstash Security Advisories `GHSA-47w4-pcfr-c689` / commit `d1ba5fd` (`encodePathSegment()` rejects `.`/`..` and percent-encodes `subscribe`/`psubscribe` channel segments) and `GHSA-4mjg-j935-75w4` / commit `eaf7774` (`setOwnProperty()` uses `Object.defineProperty` for `__proto__` in hash/KV deserializers), while also picking up `autoPipeline` slot-leak protection (`d36776b`) and default plain-JSON `responseEncoding: false` (`2254796`). Regression probes (`TC-UP-01..03`) run against the real SDK in `src/lib/core/redis.server.test.ts`.

## Hardening Controls (Updated 2026-11-21 — Code Audit Wave 1)

- **DB-Backed Admin & Approval Gates**: All 6 `/api/admin/*` routes call `requireAdminUser()` (`src/lib/features/auth/requireApprovedUser.ts`), verifying `rank === "admin"` and `!is_blocked` directly against `profiles` (fail-closed `503` on DB failure); `PATCH /api/admin/users` forbids self-modification. `/api/local-llm/health` enforces `requireApprovedUser()`, and `getUserTier()` fails closed (`UserBlockedError` / `AccessPendingError`).
- **Blocked Session Teardown**: `auth.ts` strips `id`/`email`/`name`/`image` when `token.blocked` is set, returning `rank: "__blocked__"`, handles `23505` concurrent first sign-in races, and distinguishes deleted (`not_found`) vs transient DB errors (`error`) in `refreshTokenFromDBDetailed()`.
- **Cross-Tenant IDOR & Cache Isolation**: `conversations.ts` verifies ownership/premade status before attaching gems, personas, or projects; `gems.ts` and `personas.ts` enforce defense-in-depth owner/premade checks and parameterized dual-`.eq()` queries; `contextCache.ts` uses SHA-256 keys scoped by `userId`, skips composite caching when RAG chunks are present, and bounds `activeCacheNames` to 500 entries.
- **XSS, Stored File & Cron Safety**: `isValidImageUrl` restricts `data:` URIs to raster base64 only; `openSafeExternalUrl` enforces `http(s)` + `noopener,noreferrer`; `/api/messages` uses a strict allowlist schema without `.passthrough()`; `fileService.server.ts` stores active web MIMEs (`image/svg+xml`, `text/html`, XML) as `text/plain; charset=utf-8` and signs downloads with `{ download: filename }`; `/api/cron/cleanup` compares SHA-256 secret digests with `crypto.timingSafeEqual` and sanitizes 500 errors.

## Hardening Controls (Updated 2026-11-21 — Code Audit Wave 2A)

- **OOXML Zip-Bomb DoS & Pure-JS XLSX Guard (`src/lib/core/zipSafety.ts`, `src/lib/features/files/xlsxParser.ts`, `src/lib/features/files/documentParsers.ts`)**: Before passing untrusted `.docx` or `.xlsx` archives into `mammoth` or the bounded pure-JS `jszip` OOXML extractor (`xlsxParser.ts`, replacing unmaintained `exceljs@4.4.0`), `validateZipArchiveSafety()` scans EOCD backwards from `bytes.length - 4`, requires exact EOF comment alignment and `cdOffset + cdSize === eocdOffset` (`extraBytes === 0`, blocking `JSZip` `reader.zero` polyglot prefix-shift), rejects all 6 EOCD ZIP64 sentinels (`0xffff`/`0xffffffff`), multi-disk/mismatched counts, Central Directory `0x0001` extra fields, trailing unparsed CD bytes, `> 1,000` entries, `> 50 MB` total uncompressed size, zero-compressed non-empty entries, and compression ratios `> 100:1`, and enforces per-entry limits across Central Directory, Local File Header (`0x04034b50`), and `0x7075` Unicode Path names. `xlsxParser.ts` caps per-entry XML decompression mid-stream at `16 MiB` (`internalStream("uint8array")` + `helper.pause()`), uses `Map`-only lookups immune to Prototype Pollution, ignores `<col max>`/`<mergeCells>`/`<definedNames>`, and caps extraction at `20` sheets, `2,000` rows/sheet, `100` cols, and `10s`.
- **Raster-Only Image Allowlist (`src/lib/core/ssrfGuard.server.ts`, `edit-image`, `edit-image-multi`)**: Exported `ALLOWED_IMAGE_MIME_TYPES` (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/avif`, `image/bmp`, `image/tiff`) explicitly excluding `image/svg+xml` across SSRF fetches and base64/`data:` image editing endpoints (validating both case-insensitive `data:` prefixes and explicit `imageMimeType` headers alongside `10 MB` decoded / `14 MB` base64 payload caps).
- **Cross-Project Document Isolation & Atomic Mutation Guards (`knowledge.server.ts`, `admin/rank-configs`, `admin/gems`, `storyPersistence.server.ts`)**: `deleteDocument(userId, documentId, projectId?)` scopes deletion with `.eq("project_id", projectId)` when called from `/api/projects/[id]/knowledge`, preventing cross-project document deletion; `PATCH /api/admin/rank-configs` validates every entry upfront before writing any row and invalidates cache in `finally`; `getStoryState()` is strictly read-only and duplicate `story_state` rows are pruned only after a successful CAS `.update()`.
- **Public Google Workspace Resolver Defense (`src/lib/features/chat/googleDocsResolver.server.ts`, `googleDocsUrl.ts`)**: Strict `docs.google.com` URL extraction (blocking spoofed hosts, embedded query URLs, `/d/e/2PACX-` published IDs, and validating `gid`/`tab` regexes with `URLSearchParams`), hop-by-hop `redirect: "manual"` + `credentials: "omit"` enforcement requiring `https:`, port `443`, no userinfo, Google export host allowlist (`docs.google.com`, `drive.google.com`, `drive.usercontent.google.com`, `*.googleusercontent.com`), and `validateSafeUrl()` DNS/IP checks at every hop. Enforces streaming chunk byte caps (`20 MB` Direct / `15 MB` OpenRouter / `25 MB` turn / `15 MB` XLSX / `2 MB` text), magic-byte validation (`%PDF-`, `PK\x03\x04`), `validateZipArchiveSafety()` on XLSX, login-redirect/HTML private-doc detection, prompt-injection delimiter escaping (`<<<GOOGLE_DOC_DATA_START/END>>>`), and idempotent Gemini Files API temp-file cleanup.

## Hardening Controls (Updated 2026-12-08 — OpenUncensored & User Default Model)

- **Fail-Closed User Default Model Mutation (`src/app/api/user/default-model/route.ts`)**: `PATCH /api/user/default-model` executes `requireApprovedUser()` before rate limiting (`consumeRateLimit` keyed by canonical `userId`), validates JSON payloads with Zod v4 (`default_model: string | null`), rejects virtual studio IDs and legacy aliases via `isSelectableChatModelId()`, verifies rank permission via `assertModelAllowedForUser()`, and updates `profiles.default_model` scoped strictly by `.eq("email", userId)` (preserving `service_role`-only RLS on `profiles`).
- **OpenUncensored Credential Redaction (`src/lib/utils/errors.ts`, `src/lib/core/openUncensoredHelpers.ts`)**: `sanitizeError()` redacts `OPENUNCENSORED_API_KEY` and `ou-...` bearer tokens (`/OPENUNCENSORED_API_KEY/gi`, `/\bou-[A-Za-z0-9_-]{6,}\b/g`), and `classifyOpenUncensoredError()` passes unhandled upstream errors through `sanitizeError()` before emitting SSE error payloads.

## Hardening Controls (Updated 2026-12-14 — NB3 Multimodal & Studio Parity)

- **Purpose-Locked Temporary Uploads (`src/lib/features/image-gen/referenceImageStorage.ts`, `src/app/api/generate-image/reference-upload-url/route.ts`)**: Signed upload paths enforce per-purpose regexes (`ref-*` for image/PDF/Video, `base-*` for image only, `mask-*.png` and `markup-*.png` for lossless PNG only) scoped to `${userId}/${conversationId}/`.
- **Magic-Byte & Strict `ftyp` Container Inspection (`src/lib/features/image-gen/mediaMagicBytes.ts`)**: Server download validation checks magic headers (`PNG`, `JPEG`, `WEBP`, `GIF`, `%PDF-`, EBML `WebM`) plus strict ISO BMFF `ftyp` major-brand allowlists (`isom`/`iso2`/`mp41`/`mp42`/`avc1`/`M4V `/`MSNV`/`dash`/`mp71` for MP4, `qt  ` for MOV), rejecting disguised executables, SVG scripts, HEIC/AVIF, or audio-only M4A.
- **CSP-Safe Live SVG Editor (`src/lib/features/image-gen/svgEditorHelpers.ts`, `SvgStageViewer.tsx`)**: Parses and mutates `<g display="none">` and `<text>`/`<tspan>` in memory via `DOMParser`/`XMLSerializer`, runs fixpoint `sanitizeSvgMarkup()`, and renders strictly as `<img src="data:image/svg+xml;base64,...">` (zero `dangerouslySetInnerHTML`) with delayed `Blob` download cleanup.
- **Edit Thread IDOR Check & Resource Cleanup (`editImageValidation.server.ts`, `generate-image/route.ts`, `edit-image-multi/route.ts`, `nb3InteractionsService.server.ts`)**: `resolveParentEditDepth()` verifies `parentMessageId` belongs to the active `conversationId` before incrementing `editDepth`; routes enforce `finally` cleanup for temp Storage paths (`ref-*`, `base-*`, `mask-*`, `markup-*`) and temporary Gemini Files (`ai.files.delete`).

## Hardening Controls (Updated 2026-12-16 — Novelcrafter Studio Phase 1)

- **Approval Gates & Canonical Envelopes (`/api/novelcrafter/state`, `/api/novelcrafter/stream`)**: Both routes pin `runtime = "nodejs"` and `dynamic = "force-dynamic"`, enforce `requireApprovedUser()` before accessing story state or quota, and return canonical `apiResponse.ts` error responses (`409 CONFLICT` with structured `{ previousChars, nextChars }` payload on `DESTRUCTIVE_SAVE_REJECTED`).
- **Model Allowlist & Quota Reuse (`state/route.ts`, `stream/route.ts`, `limits.ts`, `streamQuotaGuard.server.ts`)**: `POST /api/novelcrafter/state` validates every requested model slot via `collectRequestedModels()` against `assertModelAllowedForUser()` (rejecting blank `featureModels` entries with `ValidationError`), and `/api/novelcrafter/stream` passes a single fetched `preloadedLimits` object through to `checkDailyMessageLimit`.
- **Optimistic Version Concurrency & Prompt Escaping (`storyPersistence.server.ts`, `quickCheck.server.ts`)**: `saveStoryState()` rejects stale overwrites with `409 STALE_STORY_STATE` whenever `sanitized.version < existingVersion`, includes `appearance`/`relationships`/`secret` in destructive-save character accounting, and `quickCheck.server.ts` escapes all Story Bible fields, chapter titles, and prose with `escapeXmlPromptText()`.

## Hardening Controls (Updated 2026-12-16 — Novelcrafter Studio Phase 2)

- **Normalized 5-Table RLS & Atomic RPC Locking (`supabase/migrations/20261216120000_novelcrafter_normalized_tables.sql`)**: Enables deny-by-default RLS with `REVOKE ALL FROM PUBLIC, anon, authenticated` across all 5 normalized Novelcrafter tables (`service_role` only). Locks `nc_save_story_atomic` and `nc_patch_chapter_atomic` with `SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE EXECUTE`, strict `conversations.user_id` ownership verification, fixed lock order (`conversations -> stories -> chapters`), per-chapter `version` + `content_digest` guards, and in-transaction `v_delta` destructive-save checks.
- **Fail-Closed AES-256-GCM Storage (`storyEncryption.server.ts`, `legacyStoryStorage.server.ts`)**: Serializes every non-null text column via `JSON.stringify` before `encryptText` (eliminating unencrypted `""`), uses SQL `NULL` only for omitted optional fields, and verifies 3-part GCM format on both write and read (throwing `500 STORY_STATE_CORRUPTED` or `ENCRYPTION_ERROR` instead of degrading to plaintext).
- **Partial Chapter Save Isolation (`PATCH /api/novelcrafter/chapters/[chapterId]`, `chapterPersistence.server.ts`)**: Enforces `requireApprovedUser()`, rate limit (`novelcrafter-chapter-patch:${userId}`), `2 MiB` body cap (`413`, supporting 15-snapshot long chapters), and returns structured `409 STALE_CHAPTER_STATE` (`{ serverChapter, serverStoryVersion }`) or `409 STALE_STORY_STATE` (`{ serverState }`) after ownership checks.

## Hardening Controls (Updated 2026-12-16 — Novelcrafter Studio Phase 4)

- **Auto-Extract & Workshop Chat Endpoint Guards (`/api/novelcrafter/codex-extract`, `/api/novelcrafter/workshop-chat`)**: Both routes pin `runtime = "nodejs"` and `dynamic = "force-dynamic"`, enforce `requireApprovedUser()`, rate limits (`novelcrafter-codex-extract:${userId}`, `novelcrafter-workshop-chat:${userId}`), `2 MiB` body cap (`413`), Zod v4 validation (`MAX_WORKSHOP_SELECTED_CODEX <= 5`), `verifyNovelcrafterConversationOwnership`, Strata local queue admission (`getStrataAdmission`), and quota reservation (`reserveNovelcrafterStreamQuota` / `releaseReservation` on failure or abort).
- **Codex Privacy & Encryption Isolation (`codexContextEngine.ts`, `codexEncryption.server.ts`)**: Blocks `privateNotes` injection into AI XML prompts whenever `privateNotesVisibleToAI !== true`, caps 1-hop relation expansion at `<= 8` entries / `<= 4,000` chars without infinite cycles, excludes `codexEntries` from `story_bible_encrypted` double-encryption, and excludes `workshopMessages` from destructive-save `computeTotalStoryContentChars`.

## Hardening Controls (Updated 2026-12-31 — Domains 9 & 10)

- **RLS Coverage & Append-Only Audit Logs (`20261231120000_audit_d9_immutable_logs_and_ai_telemetry.sql`, `auditLog.ts`)**: All `26/26` `public` tables and `10/10` `SECURITY DEFINER` RPCs are locked to `service_role` only. `public.admin_audit_logs` records `ip_address`, `user_agent` (with `42703` rolling-deploy fallback), and `{ before, after }` diffs on mutating admin routes, logs DB write errors at `error` level (`strict?: boolean` fail-closed option), and blocks `UPDATE`/`DELETE` (`trg_admin_audit_logs_immutable`) plus `TRUNCATE` (`trg_admin_audit_logs_no_truncate`) with `ERRCODE = '55000'` even for `service_role`.
- **Bounded Admin Probe Alerts & Request Correlation (`requireApprovedUser.ts`, `requestContext.server.ts`, `logger.ts`, `performance.ts`)**: All 6 `/api/admin/*` routes, `/api/chat-stream`, `/api/user/{export,account}`, and `/api/projects/[id]` run inside `runWithRequestContext()` (`AsyncLocalStorage` `requestId` / W3C `traceId`). `requireAdminUser({ req, route })` logs anonymized `401`/`403` security events (`ADMIN_UNAUTHORIZED_ACCESS`) and emits `ADMIN_UNAUTHORIZED_BURST` alerts at `>= 5` failures / `60s`, bounded to `MAX_TRACKED_PROBE_ACTORS = 1_024` entries. Production `logger.audit` emits single-line `level: "AUDIT"` JSON to stdout without triggering `errorTracker`, and `PerformanceMonitor` evaluates `200` SSE turns strictly on `ttftMs`.
- **Observability-Only AI Telemetry & Prompt Eval Suite (`genAiTelemetry.ts`, `tests/evals/promptSecurityRegression.eval.test.ts`)**: Emits OpenTelemetry `gen_ai.*` attributes without prompt/email PII (`vikini.user_hash` `usr_<16hex>`) into aggregate `daily_ai_telemetry_rollups` via `record_ai_telemetry_rollup` with zero token limits or request blocking (`D9-F01` PM decision). Deterministic `LLM01–LLM10` / `ASI01–ASI10` security regression evals (`npm run test:evals`) enforce `ASR === 0%`.
- **GDPR Art. 17/20 Account Lifecycle, Legal Disclosures & Mandatory Project Cascade (`userAccountLifecycle.server.ts`, `/api/user/{export,account}`, `/api/admin/users`, `/privacy`, `/terms`, `projects.server.ts`)**: `purgeUserAccountData()` blocks sole-active-admin deletion (`403`), cleans Gemini Files, both Storage buckets (`attachments`, `vikini-attachments`), glob-escaped Redis keys (`batch-gen:*`, `rl:*:*`, `auth:version:*` epoch ms `setex` `31d`), deletes all `23` user-scoped tables with `profiles` last, scrubs email PII on surviving premade `gems`/`gem_versions`, and leaves `admin_audit_logs` intact. `exportUserAccountData()` decrypts user payloads while never selecting `user_byok_keys.encrypted_key` or raw vectors. `conversations_project_id_fkey` uses `ON DELETE CASCADE` and `deleteProject()` unconditionally cascades project conversations before invalidating Redis cache (`D10-F06`). Public bilingual `/privacy` & `/terms` pages disclose all 8 sub-processors, AES-256-GCM at-rest encryption, and `30d`/`48h`/`3600s` retention; Art. 50.1 notices render with `text-(--muted)` across Chat, Image Studio, Novelcrafter, and Live Voice. `D10-F01` (AI image provenance metadata) is closed as `Won't Fix (PM Decision)`.

## Hardening Controls (Updated 2026-12-23 — Novelcrafter Studio Phase 8B)

- **Gemini BYOK Across All 4 Novelcrafter AI Routes (`/api/novelcrafter/{stream,workshop-chat,codex-extract,quick-check}`)**: Resolves `resolveUserByokKey(userId)` strictly at the route layer (zero AF-06 cross-feature edges) only when `isGeminiProviderModel(model)` (fail-closed) or `gemini-decision-1`; skips daily message quota ONLY when `usesGeminiByok === true`; never bypasses `assertModelAllowedForUser`, `consumeRateLimit`, or ownership checks; fails closed on `500 BYOK_VAULT_CORRUPTED`; adds `/AIza[0-9A-Za-z_-]{10,}/g` to `errors.ts` and redacts logs/SSE errors across routes and runners.
- **Encrypted Cloud Prompt Studio Sync (`20261223120000`, `promptStudioPersistence.server.ts`, `/api/novelcrafter/prompt-studio`)**: Encrypts settings via `encryptCodexJsonField` with GCM `CHECK` regex and deny-by-default RLS (`service_role` only), enforces mandatory CAS `expectedVersion >= 0` (`409 STALE_PROMPT_STUDIO_SETTINGS` metadata inside `error`), sets `Cache-Control: no-store`, isolates multi-account `localStorage` via server-computed 16-hex SHA-256 `ownerHash`, and preserves unmigrated legacy v1 presets on initial unauthenticated mount via `isSuppressingLocalPersist`.
- **30-Day Encrypted Trash Bin (`20261223120000`, `trashPersistence.server.ts`, `/api/novelcrafter/trash`)**: Stores deleted Chapters (with up to 15 snapshots) and Codex entries in `public.novelcrafter_trash_items` with AES-256-GCM (`preview_encrypted` nullable for blank items), `2 MiB` payload cap, atomic claim-first `DELETE ... RETURNING *` + rollback re-insert on restore failure, `version: 1` on regenerated colliding chapter IDs, `getEffectiveCodexEntries` legacy preservation, archive-first client deletion, `saveNow()` flush guard on restore, and `/api/cron/cleanup` 30-day purge.
- **Backup JSON Model Reconciliation (`storyBackupJson.ts`)**: Caps JSON backup import at `5 MiB`, validates `StoryBackupEnvelope` v4 with Zod v4, and enforces `reconcileImportedBackupModels()` rejecting `MODEL_IDS.NOVELCRAFTER` and `MODEL_IDS.IMAGE_STUDIO` regardless of empty allowlist.

## Environment Variables & Secrets (Oracle Cloud / Coolify)

> [!IMPORTANT]
> All API keys and secrets are managed exclusively through the **Coolify Dashboard** (`Application → Environment Variables`). Never commit secrets to the repository.

### Security Rules

1. **Literal interpolation & key backup**: Set Coolify `Interpolation` to `Literal` (no `$VARIABLES` expansion) for secrets containing `$`, and back up `DATA_ENCRYPTION_KEY` (64-char hex) in a password manager because rotating it makes existing encrypted Supabase messages and stories unreadable.
2. **Runtime scope, HTTPS origin & `trustHost`**: Keep `Runtime` enabled for server variables and match `NEXTAUTH_URL` (or v5 alias `AUTH_URL`) to the canonical HTTPS origin (`https://www.vikini.net`) because `auth.ts` enforces `__Secure-` / `__Host-` cookies and `resolveTrustHost()` trusts pinned HTTPS `AUTH_URL ?? NEXTAUTH_URL` (without userinfo) on OCI + Coolify. Set `AUTH_TRUST_HOST=true` only behind a trusted reverse proxy when omitting a pinned URL, avoid empty `AUTH_URL=""` (fails closed), and use `AUTH_TRUST_HOST=false` as the explicit kill-switch.
3. **OCI firewall & DNS**: Limit OCI VCN Security List ingress to required ports (`80`, `443`, `22`); keep Cloudflare DNS in `DNS only` mode so Traefik renews Let's Encrypt certificates and long-running AI routes (>100s) avoid Cloudflare proxy timeouts.
4. **Rotation**: Update rotated API keys in Coolify Environment Variables and trigger a Restart or Redeploy.

### What is NOT in Coolify Environment Variables

- **Per-rank limits** (daily messages, file size, features, allowed models) → managed via Admin Dashboard UI → stored in Supabase `rank_configs` table
- **User management** (ranks, block/unblock) → managed via Admin Dashboard UI → stored in Supabase `profiles` table

## Authentication (NextAuth v5)

> [!IMPORTANT]
> Tất cả API routes đều yêu cầu authentication. Mỗi route **PHẢI** gọi `await auth()` để kiểm tra session.

### Cách hoạt động

- Auth config tại `lib/features/auth/auth.ts` — export `{ handlers, auth, signIn, signOut }` từ NextAuth v5
- Mỗi API route gọi `const session = await auth()` và kiểm tra `session?.user?.email`
- Auth routes handler: `app/api/auth/[...nextauth]/route.ts`
- Google OAuth là provider duy nhất

### Public Routes (không yêu cầu auth)

| Route           | Mô tả             |
| --------------- | ----------------- |
| `/auth/signin`  | Trang đăng nhập   |
| `/auth/error`   | Trang lỗi auth    |
| `/auth/signout` | Trang đăng xuất   |
| `/api/auth/*`   | NextAuth handlers |

### Lưu ý khi thêm route mới

- **API routes**: PHẢI gọi `await auth()` từ `@/lib/features/auth/auth` trong mỗi handler
- **Session access**: `const session = await auth(); const email = session?.user?.email`
- **Helper**: Một số routes dùng `requireUser()` helper từ `app/api/conversations/auth.ts`

## Server-Only Files Convention

> [!CAUTION]
> Các file chứa secrets (service_role key, admin credentials) PHẢI đặt tên với suffix `.server.ts` để ngăn bundling vào client.

| File                              | Mô tả                                    |
| --------------------------------- | ---------------------------------------- |
| `src/lib/core/supabase.server.ts` | Supabase admin client (service_role key) |

### Tại sao quan trọng?

- Next.js có thể vô tình bundle server code vào client nếu import sai
- Suffix `.server.ts` giúp:
  1. Next.js tự động ngăn import từ client components
  2. Developer dễ nhận biết file chỉ dùng server-side
  3. Giảm rủi ro leak credentials

## Framework & Runtime Security

### Next.js Security Baseline (Updated 2026-12-14)

- **Version Pin (`package.json`, `package-lock.json`)**: Upgraded `next`, `@next/bundle-analyzer`, and `eslint-config-next` to `16.5.1` (from `next@16.4.0`, `@next/bundle-analyzer@16.3.3`, and `eslint-config-next@16.4.0`), keeping `react@19.2.3`, `react-dom@19.2.3`, and `next-auth@5.0.0-beta.32` unchanged on Node.js `24.x` (`output: "standalone"`).
- **Closed Production Advisories (`npm audit --omit=dev --json`)**: Remediated all 10 `next@16.4.0` advisories (`2` critical: `GHSA-2464-fhr4-w9xw`, `GHSA-673q-mjm6-r5xr`; `1` high: `GHSA-p3m5-59mp-jv5r`; `7` moderate: `GHSA-mfr8-8qww-v76h`, `GHSA-vc7v-qv4w-wrv8`, `GHSA-7qx7-33qx-rqx2`, `GHSA-f3mh-rxg3-f5g2`, `GHSA-pc58-hwjq-p385`, `GHSA-rhh4-g77r-r9qj`, `GHSA-vvgp-ww4w-46vf`), verified fail-closed with `0` remaining advisories on `next` or `@next/*`.
- **Verification & `16.5.x` Patch Readiness**: Passed `npm run type-check`, `npm run lint`, `npm run test:run` (`379` files, `3,039` tests), `npm run build` (Turbopack standalone), and post-build `npm run type-check`, keeping the application on the `16.5.x` minor line ahead of the coordinated `2026-12-15` Next.js security release.

## Hardening Controls (Updated 2026-12-17 — Audit Wave 1B + Wave 2)

- **RLS Deny-by-Default & `attachments` Bucket Whitelist (`supabase/migrations/20261217120000_rls_hardening_and_attachments_bucket.sql`)**: Revoked direct `anon`/`authenticated` table privileges and permissive policies on `projects`, `knowledge_documents`, `knowledge_chunks`, and `files` (`service_role` only). Preserved `attachments.public = true` for legacy URLs while enforcing `file_size_limit = 104857600` (`100 MiB`), explicit 42-MIME whitelist (including `video/mov` and `text/plain`, excluding `text/html` and `image/svg+xml`), normalizing `text/plain; charset=utf-8` uploads to `text/plain`, and dropping permissive `storage.objects` policies scoped strictly to `bucket_id = 'attachments'`.
- **SSRF DNS Pinning Transport (`src/lib/core/ssrfGuard.server.ts`)**: Replaced `fetch()` in `fetchSafeImage()` with `node:http` / `node:https` custom `lookup` pinning the single validated IP + family per hop, passing `Host` header and RFC 6066 `servername` (non-IP literals), destroying rejected/redirect streams immediately, and re-validating every redirect target (max 3 hops).
- **Fail-Closed Auth, Errors, Quotas, Admin & CSP (`gems/route.ts`, `personas/route.ts`, `projects/[id]/*.ts`, `errors.ts`, `batchGenQuota.ts`, `admin/*`, `next.config.ts`)**: Upgraded endpoints to `requireApprovedUser()`, failed closed on 5xx `AppError` in production while redacting secrets in 4xx errors without stripping MIME types, replaced `Object.prototype` lookup in `batchGenQuota.ts` with `Object.hasOwn(..., fallback: not_whitelisted)`, moved `redirect()` outside `try/catch` in `AdminPage`, logged mutations via `logAuditEvent()`, removed `'unsafe-eval'` and wildcard `ws: wss:` from production CSP (adding `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`), and verified `0 Critical, 0 High` in `npm audit --omit=dev --audit-level=high` (`zod ^4.6.7`, `cross-spawn ^7.1.2`, `ws ^8.23.3`, `unzipper ^0.12.5`, `semver ^7.8.6`).
- **Modern Security Headers (`next.config.ts`, `securityHeaders.test.ts` — Updated 2026-12-17)**: Removed deprecated `X-XSS-Protection: 1; mode=block`, enforced `Cross-Origin-Opener-Policy: same-origin-allow-popups` (preserving Google OAuth popups while mitigating cross-origin opener attacks), enforced `Cross-Origin-Resource-Policy: same-origin`, and tightened CSP `base-uri` to `'none'`.

## Hardening Controls (Updated 2026-12-17 — Vikini Live Voice & Dynamic Features Hub)

- **Ephemeral Auth Tokens & Server-Locked Live Setup (`liveTokenService.server.ts`, `livePromptBuilder.server.ts`, `@google/genai@3.11.1`)**: Client browsers NEVER receive server `GEMINI_API_KEY` and cannot override Live `model`, `system_instruction`, or `tools`. Server provisions single-use short-lived Ephemeral Tokens via `interactions.create()` + `interactions.authTokens.create({ expire_time })` (`live_1`, `live_duplex`) or `authTokens.create()` (`dictation`). `redactLiveSecrets()` scrubs leaked `AIza...` keys and `auth_tokens/...` tokens before logging or returning HTTP errors.
- **Lock-First & Single Atomic Lua Pending-Session Ledger (`liveSessionLock.server.ts`, `/api/live/token`, `/api/live/usage`)**: Enforces 1 active session per user (`live:active:<userId>` TTL 120s covering `dictation`, `live_1`, and `live_duplex`), checked before mutating pending state (`409 LIVE_SESSION_ALREADY_ACTIVE` unless `forceTakeover: true`). Tracks server-clock elapsed seconds via one atomic Lua script (`EVAL` on `live:pending:<userId>`, TTL 25h) ignoring any client-supplied duration deltas and failing closed (`503`) in production when Redis is unavailable. `GET /api/features/limits` computes read-only pending estimates without mutating active sessions.
- **Tier B Quotas, RLS & IDOR Protections (`20261217180000_live_voice_quotas_and_usage.sql`, `/api/live/tools`, `/api/live/transcript`)**: Added `daily_live_usage` with RLS enabled and all `PUBLIC`/`anon`/`authenticated` table and RPC (`increment_daily_live_usage`) privileges revoked. `Basic` non-BYOK users are blocked (`403`) from `live_duplex` and `enableVideo`; `/api/live/tools` checks active session + `assertConversationOwner()` before RAG lookup (`searchKnowledge`); `/api/live/transcript` verifies conversation ownership, enforces AES-256-GCM encryption + idempotent `clientMessageId = live:${sessionId}:${idx}`, and Novelcrafter Workshop Live strips `privateNotes` + `visibleToAI: false` Codex entries and aborts cross-story writes on story switch.
- **CSP & Capture Headers (`next.config.ts`)**: Added `wss://generativelanguage.googleapis.com` to production `connect-src` (keeping wildcard `ws:`/`wss:` banned) and `display-capture=(self)` to `Permissions-Policy`.

## Hardening Controls (Updated 2026-12-19 — BYOK Encrypted Server Vault)

- **Server-Only AES-256-GCM Key Vault (`20261218230000_user_byok_keys.sql`, `byokVault.server.ts`, `byokHelpers.ts`, `/api/user/byok`)**: Stores personal Gemini BYOK keys encrypted in `public.user_byok_keys` (composite PK `(user_id, provider)`, `provider IN ('gemini')`, GCM 3-part hex CHECK, `key_hint` 4–32 chars CHECK, deny-by-default RLS with `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT ALL TO service_role`). Encryption is strictly fail-closed (`500 ENCRYPTION_ERROR`). `GET/PUT/DELETE /api/user/byok` enforces `requireApprovedUser()`, rate limiting, bounded JSON parsing (`parseBoundedJson`), Zod v4 validation, and `Cache-Control: no-store` on all 2xx/4xx/5xx responses.
- **Zero Plaintext Browser Keys & Zero Client `x-api-key` (`byokStore.ts`, `SettingsModal.tsx`, `providers.tsx`, 7 `signOut` sites)**: Removed `readStoredApiKey()`, `resolveApiKeyStorageKey()`, and every browser-sent Gemini `x-api-key` header across Image Studio and Live Token clients. Routes (`/api/live/token`, `/api/generate-image`, `/api/edit-image`, `/api/edit-image-multi`, `/api/features/limits`) resolve keys exclusively server-side via `resolveUserByokKey(user.userId)`. Added `LegacyByokCleanup` on mount and atomic `useByokStore.getState().reset()` (clearing `mutationVersion`-guarded client state and purging legacy `localStorage` keys) across all 7 `signOut` sites.
- **Unified Secret Redaction (`byokHelpers.ts`, `liveTokenService.server.ts`, `generate-image/route.ts`)**: Consolidated secret scrubbing into `redactApiSecrets()`, `formatRedactedError()`, and `redactAppError()` (preserving `RateLimitError`/`DatabaseError`/`ExternalServiceError` status metadata such as `429 Retry-After: 60`) across all BYOK/Live/Image endpoints and 422 validation errors.

## Performance Index Maintenance (Updated 2026-12-24)

- **Shared Storage Reference Partial Indexes (`supabase/migrations/20261224213000_messages_storage_refs_indexes.sql`)**: Added two transactional, idempotent partial indexes (`idx_messages_storage_refs_conv_id` and `idx_messages_storage_refs_id`) on `public.messages` matching `SHARED_REF_OR_FILTER` in `src/lib/core/storageCleanup.ts` (`meta IS NOT NULL` + 5 JSONB branches). No schema tables, columns, grants, or RLS policies changed; `public.messages` and `public.conversations` remain `service_role`-only (`rowsecurity = true`).

## Hardening Controls (Updated 2026-12-31 — Audit Domains 7 & 8)

- **Fail-Closed Production Rate Limiting (`src/lib/core/rateLimit.ts`, `src/app/api/chat-stream/tools/chatTools.server.ts`)**: `consumeRateLimit()` defaults to `failClosed: true` and throws `ServiceUnavailableError` (`503 SERVICE_UNAVAILABLE`) in `NODE_ENV === "production"` when Upstash Redis is unconfigured, throws, or returns malformed Lua payloads (preserving RAM fallback for `development`/`test` or explicit `{ failClosed: false }`). All `46/46` API routes map it via `errorFromAppError()`; `chatTools.server.ts` returns `jsonToolError("SERVICE_UNAVAILABLE", ...)` without incrementing `imageCallCount`.
- **Pre-Token Stream Retry & Quota Refund (`src/lib/core/streamRetry.ts`, `src/app/api/chat-stream/chatStreamQuotaLifecycle.ts`, `chatStreamHelpers.ts`, `chatStreamCore.ts`, `route.ts`)**: Added `withPreTokenStreamRetry()` (max `2` retries, full jitter `400ms–4000ms`, `Retry-After <= 10s`, `{429,502,503,504}` + transient network codes) across all `5` cloud chat providers and Novelcrafter (`maxRetries: 0` on every `.create()` round `>= 0`; Strata local GPU excluded). Gemini narrows numeric `status` and blocks `webSearchFallback` after exhausted transient errors. Added lazy `pull()` SSE lifecycle tracking (`createChatQuotaCommitGuard` + `wrapChatStreamForQuotaLifecycle`, passthrough when callbacks omitted) to refund daily message quota exactly once on pre-token errors/aborts. Zero token limits added (`D7-F01`/`D7-F03` `Won't Fix` per PM decision).
- **Shared Dual-Layer Zip-Bomb Guard (`src/lib/core/zipSafety.ts`, `documentParsers.ts`, `manuscriptImporter.ts`)**: Extracted `validateZipArchiveSafety()` (POSIX `.`/`..`/`//` normalization matching `JSZip` `utils.resolve`, `Object.hasOwn` per-entry limits) to `src/lib/core/zipSafety.ts` and re-exported from `documentParsers.ts`. Novelcrafter `.docx` imports enforce **`150 MB`** total archive, **`64 MB`** `word/document.xml` (both Central Directory pre-`JSZip.loadAsync` and post-decompression `async("uint8array")` before `TextDecoder`), **`2,500`** entries, and **`200:1`** ratio.
- **Supply Chain Enforcement & CI Hardening (`.npmrc`, `package.json`, `package-lock.json`, `scripts/verify-security-guards.mjs`, `.github/dependabot.yml`, `.github/workflows/ci.yml`)**: Enabled `ignore-scripts=true` and removed `audit=false` in `.npmrc`; added `npm run rebuild:allowed` (rebuilding only the `5` `APPROVED_ALLOW_SCRIPTS` packages; fresh local clone bootstrap: `npm install; npm run rebuild:allowed; npm run prepare`); pinned exact `"next-auth": "5.0.0-beta.32"`; extended `SG-09` to enforce `.npmrc`, `scripts["rebuild:allowed"]`, and `ci.yml` SHA pinning/`--ignore-scripts=false` bans; added weekly `schedule` (`0 3 * * 1`), Dependabot v2 (`npm` + `github-actions`), blocking Opengrep (`--error --severity ERROR --severity HIGH --severity CRITICAL`), and job-scoped SLSA provenance via `actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab6504dd8 # v4.2.2` gated to `push` + public repos / `vars.ENABLE_SLSA_ATTESTATION == 'true'`.

## Hardening Controls (Updated 2026-12-30 — Audit Domains 3 & 4)

- **25/25 `service_role`-Only RLS & Grants (`supabase/migrations/20261230160000_audit_d3_rls_storage_fk_hnsw.sql`)**: Dropped legacy policies (including `rank_configs` authenticated read), enabled RLS explicitly, and revoked `ALL` from `PUBLIC`, `anon`, and `authenticated` across all 8 pre-baseline tables plus `admin_audit_logs` (`25/25` public tables verified `rowsecurity = true`, `0` client-role table grants). Reconciled `match_project_knowledge` to the 5-arg `p_user_id` ownership-checked signature with `halfvec(3072)` HNSW index and `SET search_path = public, extensions, pg_temp`.
- **Private Storage Buckets & Short-Lived Signed URLs (`src/lib/core/storageSigning.server.ts`, `studioStorageUpload.server.ts`, `fileService.server.ts`, `geminiFiles.server.ts`)**: Set both `attachments` and `vikini-attachments` buckets to `public = false` (`100 MiB`, code/active-web MIMEs removed from bucket allowlists), removed `getPublicUrl()` fallback, lowered signed URL TTL from 10 years to `3600s`, enforced `decodeURIComponent()` + `${userId}/` IDOR checks and separate `{ download: "vikini-layered.svg" }` signing across `/api/conversations`, `/api/gallery`, `/api/gallery/[id]`, and `/api/image-studio/svg/[messageId]`, and neutralized `.js`/`.mjs`/`.cjs`/`.css`/`.ts`/`.tsx`/`.jsx` uploads to `text/plain` + `{ download: filename }`.
- **RLS Negative Probe (`scripts/verify-rls-negative-probe.ts`, `scripts/introspect-rls.sql`)**: Expanded probe coverage to all `25/25` public tables (`GET`/`POST`/`DELETE` using PK-aligned `deleteFilter` for all `7` non-`id` tables) and all `9/9` `SECURITY DEFINER` RPCs (including `p_user_id` on `match_project_knowledge` and `get_project_storage_bytes`).

## Hardening Controls (Updated 2026-12-28 — Vikini P1)

- **Atomic Daily Message Quota RPCs (`supabase/migrations/20261228150000_atomic_daily_message_quota.sql`, `src/lib/core/limits.ts`, `src/app/api/chat-stream/route.ts`, `src/lib/features/novelcrafter/streamQuotaGuard.server.ts`)**: Healed `NULL`/negative rows and enforced `CHECK (count IS NOT NULL AND count >= 0)` (`daily_message_counts_count_non_negative_check`). Added `SECURITY DEFINER` RPCs `try_consume_daily_message_quota(TEXT, DATE, INTEGER)` and `release_daily_message_quota(TEXT, DATE)` (`SET search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE TO service_role`). Enforced `MAX_INT4` (`2_147_483_647`) bound, UTC calendar date validation, fail-closed `503`, and single-flight `releasePromise` rollback across `/api/chat-stream` and `/api/novelcrafter/*` (retiring Redis `nc-stream-inflight`).
- **Compile-Time & Runtime Branded Types (`src/lib/core/brandedTypes.ts`, `encryption.ts`, `ssrfGuard.server.ts`, `batchGenQuota.ts`, `getUserId.ts`)**: Introduced Zod v4 nominal brands (`CanonicalUserId`, `EncryptedText`, `ValidatedSafeUrl`, `PositiveInt`) with 0 KB `zod` leaked into client bundles, strict non-mutating guards, and `decryptEncryptedText()` enforcing server-only + runtime `parseEncryptedText()` checks before decryption (zero plaintext fallback).
- **On-Demand Mutation Testing (`stryker.config.mjs`)**: Added StrykerJS v10 (`@stryker-mutator/vitest-runner`, `tempDirName: "stryker-tmp"`, `concurrency: 2`) targeting 6 core security/quota modules in `src/lib/**` via `npm run test:mutate` (excluded from `npm run verify`).
