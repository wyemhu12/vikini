-- Script: scripts/introspect-rls.sql
-- Purpose: Read-only introspection of all public tables RLS, table grants, policies,
--          SECURITY DEFINER functions, storage buckets, extensions, and key indexes.

-- 1. All public tables: RLS flag + anon/authenticated privileges
SELECT
    t.tablename,
    t.rowsecurity,
    has_table_privilege('anon', 'public.' || quote_ident(t.tablename), 'SELECT') AS anon_select,
    has_table_privilege('anon', 'public.' || quote_ident(t.tablename), 'INSERT') AS anon_insert,
    has_table_privilege('anon', 'public.' || quote_ident(t.tablename), 'UPDATE') AS anon_update,
    has_table_privilege('anon', 'public.' || quote_ident(t.tablename), 'DELETE') AS anon_delete,
    has_table_privilege('authenticated', 'public.' || quote_ident(t.tablename), 'SELECT') AS auth_select,
    has_table_privilege('authenticated', 'public.' || quote_ident(t.tablename), 'INSERT') AS auth_insert,
    has_table_privilege('authenticated', 'public.' || quote_ident(t.tablename), 'UPDATE') AS auth_update,
    has_table_privilege('authenticated', 'public.' || quote_ident(t.tablename), 'DELETE') AS auth_delete
FROM pg_tables t
WHERE t.schemaname = 'public'
ORDER BY t.tablename;

-- 2. All RLS policies in schema 'public'
SELECT
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. All SECURITY DEFINER functions in schema 'public'
SELECT
    n.nspname AS schema_name,
    p.proname AS function_name,
    pg_get_function_identity_arguments(p.oid) AS arguments,
    p.proconfig AS function_config,
    has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
FROM pg_proc p
JOIN pg_namespace n ON p.pronamespace = n.oid
WHERE p.prosecdef = true
  AND n.nspname = 'public'
ORDER BY p.proname;

-- 4. Storage buckets privacy and limits
SELECT
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types,
    created_at
FROM storage.buckets
ORDER BY name;

-- 5. Key indexes (files, knowledge_chunks, admin_audit_logs)
SELECT
    tablename,
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('files', 'knowledge_chunks', 'admin_audit_logs', 'messages', 'conversations', 'daily_ai_telemetry_rollups')
ORDER BY tablename, indexname;

-- 6. Extensions (vector, pg_trgm)
SELECT
    e.extname,
    n.nspname AS schema_name,
    e.extversion
FROM pg_extension e
JOIN pg_namespace n ON e.extnamespace = n.oid
WHERE e.extname IN ('vector', 'pg_trgm')
ORDER BY e.extname;
