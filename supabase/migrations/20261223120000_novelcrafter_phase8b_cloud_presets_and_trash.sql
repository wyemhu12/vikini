BEGIN;

-- 1. Cloud Prompt Studio Settings (AES-256-GCM encrypted, deny-by-default RLS)
CREATE TABLE IF NOT EXISTS public.user_prompt_studio_settings (
  user_id TEXT PRIMARY KEY,
  settings_encrypted TEXT NOT NULL CHECK (settings_encrypted ~ '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$'),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_prompt_studio_settings'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_prompt_studio_settings', r.policyname);
  END LOOP;
END $$;

ALTER TABLE public.user_prompt_studio_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_prompt_studio_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_prompt_studio_settings TO service_role;

-- 2. 30-Day Encrypted Soft-Delete Trash Bin (Chapters & Codex)
CREATE TABLE IF NOT EXISTS public.novelcrafter_trash_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('chapter', 'codex')),
  original_item_id TEXT NOT NULL,
  item_subtype TEXT,
  title_encrypted TEXT NOT NULL CHECK (title_encrypted ~ '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$'),
  preview_encrypted TEXT CHECK (preview_encrypted IS NULL OR preview_encrypted ~ '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$'),
  payload_encrypted TEXT NOT NULL CHECK (payload_encrypted ~ '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$'),
  word_count INTEGER NOT NULL DEFAULT 0 CHECK (word_count >= 0),
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days')
);

CREATE INDEX IF NOT EXISTS idx_nc_trash_conv_expires
  ON public.novelcrafter_trash_items(conversation_id, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_nc_trash_expires_at
  ON public.novelcrafter_trash_items(expires_at ASC);

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'novelcrafter_trash_items'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.novelcrafter_trash_items', r.policyname);
  END LOOP;
END $$;

ALTER TABLE public.novelcrafter_trash_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.novelcrafter_trash_items FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.novelcrafter_trash_items TO service_role;

-- 3. Raise nc_patch_chapter_atomic snapshot cap from 5 to 15 (preserving exact signature & lock order)
CREATE OR REPLACE FUNCTION public.nc_patch_chapter_atomic(
  p_conversation_id UUID,
  p_user_id TEXT,
  p_client_chapter_id TEXT,
  p_expected_chapter_version INTEGER,
  p_chapter JSONB,
  p_snapshots JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_convo_id UUID;
  v_story RECORD;
  v_existing_ch RECORD;
  v_next_ch_ver INTEGER;
  v_next_story_ver INTEGER;
  v_next_ch_chars INTEGER;
  v_delta INTEGER;
  v_next_story_chars INTEGER;
  v_snap JSONB;
  v_snap_count INTEGER := 0;
  v_now TIMESTAMPTZ := now();
BEGIN
  -- Step 1: Lock parent conversation & enforce ownership
  SELECT id INTO v_convo_id
  FROM public.conversations
  WHERE id = p_conversation_id
    AND user_id = p_user_id
    AND model = 'vikini-novelcrafter'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  END IF;

  -- Step 2: Lock story row
  SELECT version, content_chars INTO v_story
  FROM public.novelcrafter_stories
  WHERE conversation_id = p_conversation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  END IF;

  -- Step 3: Lock all chapters in fixed ASC order, then inspect target chapter
  PERFORM id
  FROM public.novelcrafter_chapters
  WHERE conversation_id = p_conversation_id
  ORDER BY client_chapter_id ASC
  FOR UPDATE;

  SELECT id, version, content_chars INTO v_existing_ch
  FROM public.novelcrafter_chapters
  WHERE conversation_id = p_conversation_id
    AND client_chapter_id = p_client_chapter_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  END IF;

  IF p_expected_chapter_version < v_existing_ch.version THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'STALE_CHAPTER_STATE',
      'current_chapter_version', v_existing_ch.version,
      'current_story_version', v_story.version
    );
  END IF;

  v_next_ch_ver := v_existing_ch.version + 1;
  v_next_story_ver := v_story.version + 1;
  v_next_ch_chars := GREATEST(0, COALESCE((p_chapter->>'content_chars')::INTEGER, 0));
  v_delta := v_next_ch_chars - v_existing_ch.content_chars;
  v_next_story_chars := GREATEST(0, v_story.content_chars + v_delta);

  UPDATE public.novelcrafter_chapters SET
    title_encrypted = p_chapter->>'title_encrypted',
    act_title_encrypted = p_chapter->>'act_title_encrypted',
    scenes_encrypted = p_chapter->>'scenes_encrypted',
    extra_instructions_encrypted = p_chapter->>'extra_instructions_encrypted',
    summary_encrypted = p_chapter->>'summary_encrypted',
    content_encrypted = p_chapter->>'content_encrypted',
    feedback_items_encrypted = p_chapter->>'feedback_items_encrypted',
    content_digest = p_chapter->>'content_digest',
    version = v_next_ch_ver,
    content_chars = v_next_ch_chars,
    client_updated_at_ms = GREATEST(0, COALESCE((p_chapter->>'client_updated_at_ms')::BIGINT, 0)),
    updated_at = v_now
  WHERE id = v_existing_ch.id;

  UPDATE public.novelcrafter_stories SET
    version = v_next_story_ver,
    content_chars = v_next_story_chars,
    client_updated_at_ms = GREATEST(client_updated_at_ms, COALESCE((p_chapter->>'client_updated_at_ms')::BIGINT, 0)),
    updated_at = v_now
  WHERE conversation_id = p_conversation_id;

  -- p_snapshots IS NULL => leave existing snapshots untouched; '[]' => delete all; non-empty => sync (<= 15)
  IF p_snapshots IS NOT NULL THEN
    DELETE FROM public.novelcrafter_snapshots WHERE chapter_row_id = v_existing_ch.id;
    FOR v_snap IN SELECT value FROM jsonb_array_elements(p_snapshots)
    LOOP
      EXIT WHEN v_snap_count >= 15;
      INSERT INTO public.novelcrafter_snapshots (
        conversation_id,
        chapter_row_id,
        client_chapter_id,
        client_snapshot_id,
        sort_order,
        label_encrypted,
        content_encrypted,
        word_count,
        client_created_at_ms
      )
      VALUES (
        p_conversation_id,
        v_existing_ch.id,
        p_client_chapter_id,
        v_snap->>'client_snapshot_id',
        COALESCE((v_snap->>'sort_order')::INTEGER, v_snap_count),
        v_snap->>'label_encrypted',
        v_snap->>'content_encrypted',
        GREATEST(0, COALESCE((v_snap->>'word_count')::INTEGER, 0)),
        GREATEST(0, COALESCE((v_snap->>'client_created_at_ms')::BIGINT, 0))
      );
      v_snap_count := v_snap_count + 1;
    END LOOP;
  END IF;

  UPDATE public.conversations SET updated_at = v_now WHERE id = p_conversation_id;

  RETURN jsonb_build_object(
    'ok', true,
    'chapterVersion', v_next_ch_ver,
    'storyVersion', v_next_story_ver
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.nc_patch_chapter_atomic(UUID, TEXT, TEXT, INTEGER, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nc_patch_chapter_atomic(UUID, TEXT, TEXT, INTEGER, JSONB, JSONB) TO service_role;

COMMIT;
