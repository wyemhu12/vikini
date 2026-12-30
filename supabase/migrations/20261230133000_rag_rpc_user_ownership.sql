BEGIN;

DROP FUNCTION IF EXISTS public.match_project_knowledge(UUID, VECTOR, DOUBLE PRECISION, INTEGER);
DROP FUNCTION IF EXISTS public.get_project_storage_bytes(UUID);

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
    1 - (kc.embedding <=> query_embedding) AS similarity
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

REVOKE ALL ON FUNCTION public.match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_project_knowledge(UUID, TEXT, VECTOR(3072), DOUBLE PRECISION, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.get_project_storage_bytes(
  p_project_id UUID,
  p_user_id TEXT
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  total_bytes BIGINT;
BEGIN
  IF p_user_id IS NULL OR btrim(p_user_id) = '' THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(SUM(kd.size_bytes), 0) INTO total_bytes
  FROM public.knowledge_documents kd
  JOIN public.projects p ON p.id = kd.project_id
  WHERE kd.project_id = p_project_id
    AND p.user_id = p_user_id;

  RETURN COALESCE(total_bytes, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.get_project_storage_bytes(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_project_storage_bytes(UUID, TEXT) TO service_role;

COMMIT;
