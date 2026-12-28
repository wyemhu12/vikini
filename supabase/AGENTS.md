# Database & Migrations Guide (`supabase/`)

> Required pre-work skill: `.agents/skills/database-migration/SKILL.md` (and `docs/database-schema.md`).

## Migration Authoring & Security Standards

- **File Naming**: Place SQL files in `supabase/migrations/` as `YYYYMMDDHHMMSS_short_description.sql`.
- **Idempotency**: Prefer `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, and `CREATE INDEX IF NOT EXISTS`.
- **Row-Level Security (RLS)**: Enable RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`) on every new user-scoped table with explicit `auth.uid()` policies. Set explicit `SET search_path = public` on security-definer RPCs.
- **Server Isolation**: Never expose `service_role` keys or admin DB helpers to client bundles (`.server.ts` only, verified by AF-02).

## Auto-Apply SQL Migrations (Remote, Supabase CLI v3+)

When an approved plan creates or modifies `supabase/migrations/*.sql`, apply automatically without delegating manual SQL execution to the user:

1. Run `npx supabase migration list --remote`, `npx supabase db push --remote --dry-run`, then `npx supabase db push --remote --yes`.
2. On `DbPushMissingLocalError`, apply new files sequentially via `npx supabase db query --remote --yes -f <file>` and mark each applied with `npx supabase migration repair --status applied <version> --remote --yes`.
3. **Safety Bans**: NEVER pass `--include-all`, NEVER run `migration repair --status reverted` on prior history, and MUST ask user confirmation before destructive DDL (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, broad `DELETE`).
4. **Verification**: Query `pg_tables` / `pg_proc` / `information_schema.columns` via `npx supabase db query --remote --read-only "<SQL>"` and re-run `npx supabase migration list --remote`.
