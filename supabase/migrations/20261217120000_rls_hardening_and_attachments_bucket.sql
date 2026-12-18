-- ============================================================================
-- Migration: 20261217120000_rls_hardening_and_attachments_bucket.sql
-- Purpose (A4-06):
--   1. Enforce deny-by-default RLS (`service_role` only) on projects,
--      knowledge_documents, knowledge_chunks, and files.
--   2. Harden `attachments` bucket (`file_size_limit` + safe `allowed_mime_types`
--      including `video/mov` and `text/plain`, excluding active HTML/SVG/executables)
--      while preserving `public = true` for existing persisted image URLs.
--   3. Remove permissive anon/authenticated policies on storage.objects for `attachments`.
-- ============================================================================

BEGIN;

-- 1. Lock 4 tables to service_role only (idempotent drop of all existing policies)
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('projects', 'knowledge_documents', 'knowledge_chunks', 'files')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.projects, public.knowledge_documents, public.knowledge_chunks, public.files
  FROM PUBLIC, anon, authenticated;

-- 2. Harden attachments bucket without breaking historical public image URLs:
--    enforce 100 MiB ceiling + explicit safe MIME allowlist.
UPDATE storage.buckets
SET
  file_size_limit = 104857600,
  allowed_mime_types = ARRAY[
    'image/png','image/jpeg','image/webp','image/gif','image/avif','image/bmp','image/tiff',
    'video/mp4','video/quicktime','video/mov','video/webm','video/x-msvideo','video/x-matroska',
    'audio/mpeg','audio/mp4','audio/wav','audio/ogg','audio/aac','audio/flac',
    'application/pdf','text/plain','text/markdown','text/csv','text/css',
    'text/typescript','text/tsx','text/jsx','text/javascript','text/x-python',
    'application/json','application/x-yaml',
    'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip','application/x-tar','application/gzip','application/x-7z-compressed','application/x-rar-compressed'
  ]
WHERE id = 'attachments';

-- 3. Drop permissive anon/authenticated storage.objects policies matching exact bucket_id = 'attachments'
--    (never touches distinct buckets such as vikini-attachments).
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND (
        qual ~* 'bucket_id\s*=\s*''attachments''(?:::[a-z_]+)?'
        OR with_check ~* 'bucket_id\s*=\s*''attachments''(?:::[a-z_]+)?'
      )
      AND (roles && ARRAY['public', 'anon', 'authenticated']::name[])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', r.policyname);
  END LOOP;
END $$;

COMMIT;
