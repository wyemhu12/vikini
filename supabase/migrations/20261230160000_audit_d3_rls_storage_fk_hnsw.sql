-- ============================================================================
-- Migration: 20261230160000_audit_d3_rls_storage_fk_hnsw.sql
-- Purpose (Audit Domain 3: D3-F02..D3-F08):
--   1. D3-F03 & D3-F05: Drop legacy policies (incl. rank_configs), explicitly
--      ENABLE ROW LEVEL SECURITY, REVOKE ALL from PUBLIC/anon/authenticated,
--      and GRANT ALL to service_role on the 8 pre-baseline tables + admin_audit_logs.
--   2. D3-F02, D3-F06, D3-F07: Set `attachments` and `vikini-attachments`
--      buckets to private (public = false), 100 MiB ceiling, safe MIME allowlist
--      (code/active web MIME neutralized to text/plain on upload), and drop any
--      permissive storage.objects policies targeting them.
--   3. D3-F04: Clean orphan rows in public.files (PM-approved), attach FK
--      files_conversation_id_fkey (ON DELETE CASCADE), and add idx_files_message_id.
--   4. D3-F04: Add pgvector 0.8 halfvec(3072) HNSW index on knowledge_chunks
--      and align match_project_knowledge ORDER BY expression (preserving 4-arg
--      arity since D2-F06 has not been applied yet, SECURITY DEFINER, search_path,
--      and service_role-only EXECUTE).
--   5. D3-F08: Install pg_trgm in schema `extensions` and add GIN trigram
--      indexes on admin_audit_logs search columns.
-- ============================================================================

BEGIN;

-- 1. D3-F03 & D3-F05: Explicit RLS + drop legacy policies + REVOKE ALL on 8 pre-baseline tables + admin_audit_logs
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'profiles', 'rank_configs', 'conversations', 'messages',
        'gems', 'gem_versions', 'gem_runs', 'daily_message_counts',
        'admin_audit_logs'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rank_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gem_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gem_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_message_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.profiles, public.rank_configs, public.conversations, public.messages,
  public.gems, public.gem_versions, public.gem_runs, public.daily_message_counts,
  public.admin_audit_logs
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
  public.profiles, public.rank_configs, public.conversations, public.messages,
  public.gems, public.gem_versions, public.gem_runs, public.daily_message_counts,
  public.admin_audit_logs
TO service_role;

-- 2. D3-F02, D3-F06, D3-F07: Private attachments + hardened vikini-attachments (code/web MIME neutralized to text/plain)
UPDATE storage.buckets
SET
  public = false,
  file_size_limit = 104857600,
  allowed_mime_types = ARRAY[
    'image/png','image/jpeg','image/webp','image/gif','image/avif','image/bmp','image/tiff',
    'video/mp4','video/quicktime','video/mov','video/webm','video/x-msvideo','video/x-matroska',
    'audio/mpeg','audio/mp4','audio/wav','audio/ogg','audio/aac','audio/flac',
    'application/pdf','text/plain','text/markdown','text/csv','text/x-python',
    'application/json','application/x-yaml',
    'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip','application/x-tar','application/gzip','application/x-7z-compressed','application/x-rar-compressed'
  ]
WHERE id IN ('attachments', 'vikini-attachments');

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND (
        qual ~* 'bucket_id\s*=\s*''(?:attachments|vikini-attachments)''(?:::[a-z_]+)?'
        OR with_check ~* 'bucket_id\s*=\s*''(?:attachments|vikini-attachments)''(?:::[a-z_]+)?'
      )
      AND (roles && ARRAY['public', 'anon', 'authenticated']::name[])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', r.policyname);
  END LOOP;
END $$;

-- 3. D3-F04: Orphan cleanup (PM-approved) + FK ON DELETE CASCADE + idx_files_message_id
DELETE FROM public.files f
WHERE NOT EXISTS (
  SELECT 1 FROM public.conversations c WHERE c.id = f.conversation_id
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'files_conversation_id_fkey'
      AND conrelid = 'public.files'::regclass
  ) THEN
    ALTER TABLE public.files
      ADD CONSTRAINT files_conversation_id_fkey
      FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_files_message_id
  ON public.files(message_id)
  WHERE message_id IS NOT NULL;

-- 4. D3-F04: HNSW halfvec(3072) index & planner-aligned match_project_knowledge (5-arg arity preserving D2-F06 p_user_id guard)
SET LOCAL search_path = public, extensions;

DROP FUNCTION IF EXISTS public.match_project_knowledge(UUID, VECTOR, DOUBLE PRECISION, INTEGER);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_halfvec_hnsw
  ON public.knowledge_chunks
  USING hnsw ((embedding::halfvec(3072)) halfvec_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE OR REPLACE FUNCTION public.match_project_knowledge(
  p_project_id UUID,
  p_user_id TEXT,
  query_embedding VECTOR(3072),
  match_threshold FLOAT DEFAULT 0.7,
  match_count INT DEFAULT 5
)
RETURNS TABLE (
  id UUID,
  document_id UUID,
  filename TEXT,
  content TEXT,
  metadata JSONB,
  similarity FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR btrim(p_user_id) = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    kc.id,
    kc.document_id,
    kd.filename,
    kc.content,
    kc.metadata,
    (1 - (kc.embedding <=> query_embedding))::FLOAT AS similarity
  FROM public.knowledge_chunks kc
  JOIN public.knowledge_documents kd ON kd.id = kc.document_id
  JOIN public.projects p ON p.id = kc.project_id
  WHERE kc.project_id = p_project_id
    AND p.user_id = p_user_id
    AND kd.status = 'ready'
    AND kc.embedding IS NOT NULL
    AND vector_dims(kc.embedding) = 3072
    AND (1 - (kc.embedding::halfvec(3072) <=> query_embedding::halfvec(3072))) > match_threshold
  ORDER BY kc.embedding::halfvec(3072) <=> query_embedding::halfvec(3072)
  LIMIT match_count;
END;
$$;

REVOKE ALL ON FUNCTION public.match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER)
  TO service_role;

-- 5. D3-F08: pg_trgm GIN indexes for admin_audit_logs ILIKE search (installed in schema extensions)
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX IF NOT EXISTS idx_audit_logs_admin_email_trgm
  ON public.admin_audit_logs USING gin (admin_email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_email_trgm
  ON public.admin_audit_logs USING gin (target_email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_id_trgm
  ON public.admin_audit_logs USING gin (target_id gin_trgm_ops);

COMMIT;
