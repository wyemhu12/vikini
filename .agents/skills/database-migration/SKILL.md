---
name: database-migration
description: "MANDATORY when adding or modifying Supabase database tables, columns, indexes, SQL migrations, or RLS policies."
---

# Database Migration Guide

Read this skill when adding new tables, modifying columns, or adding indexes/functions to the database.

## Step 1: Design Schema

- Check `docs/database-schema.md` for existing tables and relationships
- Avoid breaking changes to existing columns (add new, don't rename/drop)
- Use `TIMESTAMPTZ` (not `TIMESTAMP`) for all date columns
- Use `UUID` primary keys via `gen_random_uuid()`
- Use `TEXT` for string columns (not `VARCHAR`)

## Step 2: Write Migration File

**Location**: `supabase/migrations/YYYYMMDDHHMMSS_description.sql`

**Naming convention**: timestamp + snake_case description

- Example: `20260503170000_add_voice_settings.sql`

**Idempotency rules**:

```sql
-- New tables
CREATE TABLE IF NOT EXISTS my_table (...);

-- New columns
ALTER TABLE my_table ADD COLUMN IF NOT EXISTS new_col TEXT;

-- New indexes
CREATE INDEX IF NOT EXISTS idx_name ON my_table(column);

-- Policies (drop + create for updates)
DROP POLICY IF EXISTS "policy_name" ON my_table;
CREATE POLICY "policy_name" ON my_table ...;
```

## Step 3: Row Level Security (RLS)

Always enable RLS on new tables:

```sql
ALTER TABLE my_table ENABLE ROW LEVEL SECURITY;
```

**Choose the access pattern**:

| Pattern           | When to use                    | Policy needed?    |
| ----------------- | ------------------------------ | ----------------- |
| Service-role only | API routes handle auth in code | No                |
| User-owned data   | Client-side queries possible   | Yes               |
| Read-only config  | Lookup tables                  | Yes (SELECT only) |

**User-owned data policy template**:

```sql
CREATE POLICY "Users manage own data" ON my_table
  FOR ALL TO authenticated
  USING (user_id = auth.jwt() ->> 'email');
```

## Step 4: Indexes

- Add indexes for all FK columns
- Add indexes for columns used in WHERE clauses
- Use partial indexes where applicable:

```sql
-- Only index active records
CREATE INDEX idx_active_items ON items(status) WHERE status = 'active';
```

## Step 5: Update Documentation

**Mandatory** — update ALL of the following:

| Doc                       | What to update                            |
| ------------------------- | ----------------------------------------- |
| `docs/database-schema.md` | ERD diagram + table detail section        |
| `docs/security.md`        | RLS status table                          |
| `docs/contracts.md`       | TypeScript interface (if exposed via API) |
| `docs/CHANGELOG.md`       | Migration entry                           |

## Step 6: Auto-Apply & Verify on Remote Supabase

When a task with `[PLAN_APPROVED]` creates or modifies `supabase/migrations/*.sql`, apply it to the linked remote Supabase database automatically instead of asking the user to run SQL manually.

### 6.1 Pre-Flight & CLI Environment

- Run Supabase CLI commands with `BypassSandbox: true` (the CLI writes `~/.supabase/telemetry.json` and reaches the Supabase Management API).
- Detect CLI version flag: `supabase@2.x` uses `--linked`, while `supabase@3.x+` uses `--remote`.
- Inspect current sync status first:

```powershell
npx supabase migration list
```

### 6.2 Standard Push Flow

Run dry-run before pushing:

```powershell
npx supabase db push --dry-run
npx supabase db push
```

### 6.3 Fallback for `DbPushMissingLocalError` & Safety Guards

If `npx supabase db push --dry-run` fails with `DbPushMissingLocalError` (legacy remote migrations without matching local files):

1. Apply **only** the new migration file(s) sequentially in ascending timestamp order inside transactional blocks (`BEGIN; ... COMMIT;`):
   ```powershell
   npx supabase db query --linked -f supabase/migrations/<timestamp>_<name>.sql
   ```
2. Repair history **one version per command** only for the newly applied version(s):
   ```powershell
   npx supabase migration repair --status applied <timestamp> --linked
   ```
   _(Replace `--linked` with `--remote` if using Supabase CLI v3+.)_

> [!CAUTION]
>
> - **BANNED**: NEVER run `npx supabase db push --include-all` or `npx supabase migration repair --status reverted` against existing legacy migration history.
> - **Destructive SQL Guard**: ALWAYS ask explicit user confirmation before executing destructive production DDL/DML (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, or broad `DELETE`).

### 6.4 Mandatory Post-Apply Verification

1. Confirm the new version(s) appear in both `local` and `remote` columns via `npx supabase migration list`.
2. Run read-only SQL checks via `npx supabase db query --linked "<SQL>"` verifying:
   - Tables exist with `rowsecurity = true` (`pg_tables`) and expected privileges/policies (`pg_policies`, `has_table_privilege`).
   - Added columns (`information_schema.columns`) and updated `CHECK`/FK constraints (`pg_constraint`).
   - Updated `SECURITY DEFINER` RPCs (`pg_proc` `prosecdef = true`, `proconfig` contains `search_path`, `has_function_privilege`).
3. Test queries from API routes or run read-only fail-closed probe against the RPC.
