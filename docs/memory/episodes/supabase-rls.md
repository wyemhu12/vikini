# Episodic Memory — Supabase, PostgreSQL, RLS, Auth & Security Boundaries

- **Domain**: Supabase PostgreSQL, PostgREST, RLS, Auth/RBAC/IDOR, AES-256-GCM, Upstash Redis Lua, SSRF Pinning & Storage
- **File Globs**: `supabase/migrations/**`, `src/app/api/admin/**`, `src/app/api/auth/**`, `src/lib/core/*.server.ts`, `src/lib/features/auth/**`, `src/lib/features/projects/**`
- **Last Synced**: 2026-12-31
- **Navigation**: [Memory Index](../INDEX.md) | [Full Historical Archive](../archive/lessons-learned-v1-v2.md)

---

## Active Lessons (`status: active`)

### 2026-12-31: Production `UntrustedHost` on Self-Hosted Coolify & Misleading `/auth/error?error=Configuration` UX `[status: active]`

- **Symptom**: On OCI + Coolify production (`https://www.vikini.net`), every `/api/auth/*` endpoint threw `[auth][error] UntrustedHost` after commit `30063706` (`D1-F06`); `@auth/core` redirected HTML requests to `/auth/error?error=Configuration`, which displayed `"Access denied"` allowlist copy and triggered failing `/api/auth/{csrf,signout}` calls on `"Back to sign in"`.
- **Root Cause**: `resolveTrustHost()` only checked `AUTH_TRUST_HOST === "true" || Boolean(env.VERCEL) || env.NODE_ENV !== "production"`, omitting pinned HTTPS `AUTH_URL ?? NEXTAUTH_URL` (which `next-auth` enforces via `reqWithEnvURL` and `createActionURL` with `??` nullish coalescing), and `src/app/auth/error/page.tsx` grouped every error except `"blocked"` into the allowlist-denied UI and unconditionally called `signOut()`.
- **Fix**: Exported `hasPinnedHttpsAuthUrl()` (mirroring `env.AUTH_URL ?? env.NEXTAUTH_URL`, rejecting empty strings, non-HTTPS, malformed URLs, and userinfo) and updated `resolveTrustHost()` with an explicit `AUTH_TRUST_HOST=false` kill-switch; split `/auth/error` into 4 bilingual variants (`blocked`, `configuration`, `signin`, `denied`) with direct `router.push("/auth/signin")` bypass on `Configuration`, double-click guard, and `signOut()` `try/catch` fallback (`logger.error` + `toast.error` + `router.push`).
- **Prevention Rule**: Self-hosted Auth.js trust guards MUST honor valid pinned HTTPS `AUTH_URL ?? NEXTAUTH_URL` (using `??`, never `||`) with an explicit `AUTH_TRUST_HOST=false` kill-switch; auth error pages MUST isolate `Configuration` from `AccessDenied` and never require broken `/api/auth/signout` endpoints to return to `/auth/signin`.

### 2026-12-24: `filterUnreferencedUserStoragePaths()` `57014` Statement Timeout & Non-Blocking `after()` Cleanup `[status: active]`

- **Symptom**: `DELETE /api/conversations` took `8976.01ms` with zero UI loading state, logged PostgreSQL `57014: canceling statement due to statement timeout`, and skipped cleaning 9 orphaned Storage files (`Skipping storage cleanup: shared image reference scan incomplete`).
- **Root Cause**: `storageCleanup.ts` ran a 5-branch JSONB `.or(...)` scan without `.not("meta", "is", null)` and without matching partial indexes on `public.messages`, while `deleteConversation()` awaited that scan synchronously inside the HTTP `DELETE` response.
- **Fix**: Added partial indexes `idx_messages_storage_refs_conv_id` and `idx_messages_storage_refs_id` (`20261224213000_messages_storage_refs_indexes.sql`), added `.not("meta", "is", null)` before `.or(SHARED_REF_OR_FILTER)`, invalidated Redis cache synchronously after `conversations.delete()`, deferred post-DB storage cleanup via Next.js 16 `after()` (`scheduleStorageCleanup`), and wired `ConfirmOptions.loadingLabel` + `onConfirm` across all 6 conversation delete call sites.
- **Prevention Rule**: Every PostgREST `.or(...)` filter over JSONB `meta` MUST include `.not("meta", "is", null)` paired with a matching partial index predicate (`->`/`->>` parity), and best-effort post-DB Storage cleanup on Route Handlers should run inside `after()` after synchronous cache invalidation.

### 2026-12-17: SSRF Socket DNS Pinning, Bucket MIME Exact Match & `clientMessageId` Idempotency `[status: active]`

- **Symptom**: `fetchSafeImage` checked DNS separately from `fetch()`, leaving a DNS rebinding gap; uploading `.svg` text as `"text/plain; charset=utf-8"` rejected by Supabase exact bucket MIME filter; duplicate `upsertMessage` raced without DB uniqueness; `GET /api/gallery` `.or(...)` JSONB filters hit Postgres `57014` statement timeout.
- **Root Cause**: Unpinned `fetch()`; parameterized MIME headers (`; charset=...`); check-then-insert idempotency; persisting multi-MB base64 `referenceImage` in `messages.meta` JSONB rows.
- **Prevention Rule**: Enforce DNS validation + IP pinning inside `node:http`/`node:https` custom socket `lookup` (`ssrfGuard.server.ts`) and strip IPv6 brackets `[::1]` before `net.isIP()`; strip `; charset=...` parameters when matching Supabase bucket `allowed_mime_types`; strip base64 blobs from `messages.meta` before DB writes; use partial unique DB indexes + `23505` fallback for `clientMessageId` idempotency; match `supabaseAdmin` selects strictly against `src/types/database.types.ts` (avoid `42703` undefined columns). _(Source: Archive L369–401, L780–786, L1044–1068)_

### 2026-11-21: Zod v4 `.issues`, PostgREST `1,000`-Row Cap & `PGRST201` Multi-FK Disambiguation `[status: active]`

- **Symptom**: Zod v4 broke routes reading `.errors[0]`; `/api/admin/stats` truncated silently at 1,000 PostgREST rows; PostgREST threw `PGRST201` on `messages -> conversations` after adding branching FK; unvalidated ZIP `.docx`/`.xlsx` risked zip-bomb DoS; `NODE_ENV === "test"` branches bypassed shared Redis mocks.
- **Root Cause**: JS row counting instead of `head: true`; implicit PostgREST FK join; trusting client IDs/JWT claims without DB checks.
- **Prevention Rule**: Inspect `zodErr.issues[0]` (never `.errors[0]`); use `{ count: "exact", head: true }` and paginate `.in(...)` in 1,000-row chunks; disambiguate multi-FK PostgREST joins explicitly (`conversations!messages_conversation_id_fkey!inner(...)`); validate OOXML buffers through `validateZipArchiveSafety` and raster images via `ALLOWED_IMAGE_MIME_TYPES` (blocking SVG); never embed `NODE_ENV === "test"` in production modules (use `getSharedRedis()` and mock `@/lib/core/redis.server`). _(Source: Archive L402–419, L959–987)_

### 2026-10-01: Multi-Tenant Ownership, AES-GCM `authTagLength`, Math Parser & Google Numeric IDs `[status: active]`

- **Symptom**: Arbitrary storage/message IDs lacked ownership checks; `profiles.id` uses email or Google numeric ID (`/^\d{10,30}$/`), not UUIDs; `auth.uid()` RLS policies mismatched email `user_id` columns on `supabaseAdmin`-backed tables; `calculate` tool used `new Function`.
- **Root Cause**: Assuming UUID auth identifiers (`auth.uid()`), missing storage `${userId}/` prefix checks, and unsafe expression eval.
- **Prevention Rule**: Enforce DB-backed `requireAdminUser()` / `requireApprovedUser()` / `assert*Owned()` and `${userId}/` storage prefix checks (never trust JWT claims alone); pass `{ authTagLength: 16 }` on GCM cipher/decipher; never use `new Function`/`eval` (use deterministic recursive descent parsers); respect email/Google numeric ID shapes in validators; use `getUserProfile` `.or(...)` fallback where needed; follow 5-stage typegen/migration sequence (`Deploy Code -> Apply Migration -> Re-typegen`, `batchEmbedContents` with Content objects `{ role: "user", parts: [{ text }] }`). _(Source: Archive L420–456, L615–640, L714–750)_
