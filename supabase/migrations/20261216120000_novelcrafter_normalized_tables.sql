-- Migration: 20261216120000_novelcrafter_normalized_tables.sql
-- Description: Normalized 5-table Novelcrafter encrypted storage, deny-by-default RLS, and atomic concurrency RPCs
-- Approved by Phase 2 Plan (2026-12-16)

BEGIN;

-- 1. Core story table (1:1 with conversations of model = 'vikini-novelcrafter')
CREATE TABLE IF NOT EXISTS public.novelcrafter_stories (
  conversation_id UUID PRIMARY KEY REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  selected_model TEXT NOT NULL,
  active_chapter_id TEXT NOT NULL,
  is_story_bible_open BOOLEAN NOT NULL DEFAULT true,
  routing JSONB NOT NULL DEFAULT '{}'::jsonb,
  story_bible_encrypted TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  migrated_from_messages BOOLEAN NOT NULL DEFAULT false,
  client_updated_at_ms BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_nc_stories_user_updated
  ON public.novelcrafter_stories(user_id, updated_at DESC);

-- 2. Chapters table (supports per-chapter partial saves & optimistic concurrency)
CREATE TABLE IF NOT EXISTS public.novelcrafter_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.novelcrafter_stories(conversation_id) ON DELETE CASCADE,
  client_chapter_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  title_encrypted TEXT NOT NULL,
  act_title_encrypted TEXT,
  scenes_encrypted TEXT NOT NULL,
  extra_instructions_encrypted TEXT NOT NULL,
  summary_encrypted TEXT,
  content_encrypted TEXT NOT NULL,
  feedback_items_encrypted TEXT NOT NULL,
  content_digest TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  client_updated_at_ms BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, client_chapter_id)
);

CREATE INDEX IF NOT EXISTS idx_nc_chapters_conv_sort
  ON public.novelcrafter_chapters(conversation_id, sort_order ASC);

-- 3. Codex entries table (SSOT for characterCards, worldElements, outlineItems)
CREATE TABLE IF NOT EXISTS public.novelcrafter_codex_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.novelcrafter_stories(conversation_id) ON DELETE CASCADE,
  client_entry_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('character', 'world', 'outline')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  visible_to_ai BOOLEAN NOT NULL DEFAULT true,
  always_include BOOLEAN NOT NULL DEFAULT false,
  linked_chapter_id TEXT,
  payload_encrypted TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, entry_type, client_entry_id)
);

CREATE INDEX IF NOT EXISTS idx_nc_codex_conv_type_sort
  ON public.novelcrafter_codex_entries(conversation_id, entry_type, sort_order ASC);

-- 4. Snapshots table (per-chapter versioned snapshots, <= 5 per chapter)
CREATE TABLE IF NOT EXISTS public.novelcrafter_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.novelcrafter_stories(conversation_id) ON DELETE CASCADE,
  chapter_row_id UUID NOT NULL REFERENCES public.novelcrafter_chapters(id) ON DELETE CASCADE,
  client_chapter_id TEXT NOT NULL,
  client_snapshot_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  label_encrypted TEXT,
  content_encrypted TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0 CHECK (word_count >= 0),
  client_created_at_ms BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (chapter_row_id, client_snapshot_id)
);

CREATE INDEX IF NOT EXISTS idx_nc_snapshots_chapter_sort
  ON public.novelcrafter_snapshots(chapter_row_id, sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_nc_snapshots_conv
  ON public.novelcrafter_snapshots(conversation_id);

-- 5. History cards table (AI generation history per story, <= 50 per story)
CREATE TABLE IF NOT EXISTS public.novelcrafter_history_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.novelcrafter_stories(conversation_id) ON DELETE CASCADE,
  client_card_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  feature TEXT NOT NULL,
  sub_slot TEXT,
  sub_label TEXT,
  action_label TEXT,
  bible_target TEXT,
  client_chapter_id TEXT,
  content_encrypted TEXT NOT NULL,
  thinking_encrypted TEXT,
  model TEXT NOT NULL,
  routed_model TEXT,
  finish_reason TEXT,
  gem_name TEXT,
  persona_name TEXT,
  client_created_at_ms BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, client_card_id)
);

CREATE INDEX IF NOT EXISTS idx_nc_history_conv_sort
  ON public.novelcrafter_history_cards(conversation_id, sort_order ASC);

-- 6. Deny-by-Default RLS (service_role only)
ALTER TABLE public.novelcrafter_stories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.novelcrafter_stories FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.novelcrafter_stories TO service_role;

ALTER TABLE public.novelcrafter_chapters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.novelcrafter_chapters FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.novelcrafter_chapters TO service_role;

ALTER TABLE public.novelcrafter_codex_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.novelcrafter_codex_entries FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.novelcrafter_codex_entries TO service_role;

ALTER TABLE public.novelcrafter_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.novelcrafter_snapshots FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.novelcrafter_snapshots TO service_role;

ALTER TABLE public.novelcrafter_history_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.novelcrafter_history_cards FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.novelcrafter_history_cards TO service_role;

-- 7. Atomic Save RPC (Lock order: conversations -> novelcrafter_stories -> novelcrafter_chapters ASC)
CREATE OR REPLACE FUNCTION public.nc_save_story_atomic(
  p_conversation_id UUID,
  p_user_id TEXT,
  p_story JSONB,
  p_chapters JSONB,
  p_codex JSONB,
  p_snapshots JSONB,
  p_history JSONB,
  p_expected_version INTEGER
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_convo_id UUID;
  v_story RECORD;
  v_story_exists BOOLEAN := false;
  v_next_story_version INTEGER;
  v_existing_ch RECORD;
  v_ch JSONB;
  v_incoming_by_id JSONB := '{}'::jsonb;
  v_incoming_ch JSONB;
  v_incoming_ch_ids TEXT[] := ARRAY[]::TEXT[];
  v_chapter_row_id UUID;
  v_chapter_versions JSONB := '{}'::jsonb;
  v_chapter_row_ids JSONB := '{}'::jsonb;
  v_next_ch_ver INTEGER;
  v_client_ch_id TEXT;
  v_snap JSONB;
  v_codex JSONB;
  v_card JSONB;
  v_now TIMESTAMPTZ := now();
BEGIN
  -- Step 1: Lock parent conversation & enforce ownership inside SECURITY DEFINER
  SELECT id INTO v_convo_id
  FROM public.conversations
  WHERE id = p_conversation_id
    AND user_id = p_user_id
    AND model = 'vikini-novelcrafter'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  END IF;

  -- Step 2: Lock story row if present
  SELECT version INTO v_story
  FROM public.novelcrafter_stories
  WHERE conversation_id = p_conversation_id
  FOR UPDATE;

  v_story_exists := FOUND;

  IF v_story_exists THEN
    IF p_expected_version IS NULL OR p_expected_version < v_story.version THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'STALE_STORY_STATE',
        'current_version', v_story.version
      );
    END IF;
    v_next_story_version := GREATEST(p_expected_version, v_story.version) + 1;
  ELSE
    v_next_story_version := GREATEST(1, COALESCE((p_story->>'version')::INTEGER, 1));
  END IF;

  -- Index incoming chapters by client_chapter_id
  FOR v_ch IN SELECT value FROM jsonb_array_elements(COALESCE(p_chapters, '[]'::jsonb))
  LOOP
    v_client_ch_id := v_ch->>'client_chapter_id';
    v_incoming_by_id := v_incoming_by_id || jsonb_build_object(v_client_ch_id, v_ch);
    v_incoming_ch_ids := array_append(v_incoming_ch_ids, v_client_ch_id);
  END LOOP;

  -- Step 3: Lock existing chapters in fixed ASC order & check per-chapter version guard
  FOR v_existing_ch IN
    SELECT id, client_chapter_id, version, content_digest
    FROM public.novelcrafter_chapters
    WHERE conversation_id = p_conversation_id
    ORDER BY client_chapter_id ASC
    FOR UPDATE
  LOOP
    v_incoming_ch := v_incoming_by_id -> v_existing_ch.client_chapter_id;
    IF v_incoming_ch IS NOT NULL THEN
      IF v_existing_ch.version > COALESCE((v_incoming_ch->>'expected_version')::INTEGER, 1) THEN
        RETURN jsonb_build_object(
          'ok', false,
          'code', 'STALE_STORY_STATE',
          'current_version', v_story.version
        );
      END IF;
    END IF;
  END LOOP;

  -- Step 4: Upsert story row
  INSERT INTO public.novelcrafter_stories (
    conversation_id,
    user_id,
    selected_model,
    active_chapter_id,
    is_story_bible_open,
    routing,
    story_bible_encrypted,
    version,
    content_chars,
    migrated_from_messages,
    client_updated_at_ms,
    updated_at
  )
  VALUES (
    p_conversation_id,
    p_user_id,
    COALESCE(p_story->>'selected_model', 'gemini-2.5-flash'),
    COALESCE(p_story->>'active_chapter_id', 'ch-1'),
    COALESCE((p_story->>'is_story_bible_open')::BOOLEAN, true),
    COALESCE(p_story->'routing', '{}'::jsonb),
    p_story->>'story_bible_encrypted',
    v_next_story_version,
    GREATEST(0, COALESCE((p_story->>'content_chars')::INTEGER, 0)),
    COALESCE((p_story->>'migrated_from_messages')::BOOLEAN, false),
    GREATEST(0, COALESCE((p_story->>'client_updated_at_ms')::BIGINT, 0)),
    v_now
  )
  ON CONFLICT (conversation_id) DO UPDATE SET
    selected_model = EXCLUDED.selected_model,
    active_chapter_id = EXCLUDED.active_chapter_id,
    is_story_bible_open = EXCLUDED.is_story_bible_open,
    routing = EXCLUDED.routing,
    story_bible_encrypted = EXCLUDED.story_bible_encrypted,
    version = EXCLUDED.version,
    content_chars = EXCLUDED.content_chars,
    migrated_from_messages = public.novelcrafter_stories.migrated_from_messages OR EXCLUDED.migrated_from_messages,
    client_updated_at_ms = EXCLUDED.client_updated_at_ms,
    updated_at = v_now;

  -- Step 5: Delete removed chapters & upsert incoming chapters
  DELETE FROM public.novelcrafter_chapters
  WHERE conversation_id = p_conversation_id
    AND NOT (client_chapter_id = ANY(v_incoming_ch_ids));

  FOR v_ch IN SELECT value FROM jsonb_array_elements(COALESCE(p_chapters, '[]'::jsonb))
  LOOP
    v_client_ch_id := v_ch->>'client_chapter_id';
    SELECT id, version, content_digest INTO v_existing_ch
    FROM public.novelcrafter_chapters
    WHERE conversation_id = p_conversation_id
      AND client_chapter_id = v_client_ch_id;

    IF FOUND THEN
      IF v_existing_ch.content_digest <> (v_ch->>'content_digest') THEN
        v_next_ch_ver := v_existing_ch.version + 1;
      ELSE
        v_next_ch_ver := v_existing_ch.version;
      END IF;
      UPDATE public.novelcrafter_chapters SET
        sort_order = COALESCE((v_ch->>'sort_order')::INTEGER, 0),
        title_encrypted = v_ch->>'title_encrypted',
        act_title_encrypted = v_ch->>'act_title_encrypted',
        scenes_encrypted = v_ch->>'scenes_encrypted',
        extra_instructions_encrypted = v_ch->>'extra_instructions_encrypted',
        summary_encrypted = v_ch->>'summary_encrypted',
        content_encrypted = v_ch->>'content_encrypted',
        feedback_items_encrypted = v_ch->>'feedback_items_encrypted',
        content_digest = v_ch->>'content_digest',
        version = v_next_ch_ver,
        content_chars = GREATEST(0, COALESCE((v_ch->>'content_chars')::INTEGER, 0)),
        client_updated_at_ms = GREATEST(0, COALESCE((v_ch->>'client_updated_at_ms')::BIGINT, 0)),
        updated_at = v_now
      WHERE id = v_existing_ch.id
      RETURNING id INTO v_chapter_row_id;
    ELSE
      v_next_ch_ver := GREATEST(1, COALESCE((v_ch->>'expected_version')::INTEGER, 1));
      INSERT INTO public.novelcrafter_chapters (
        conversation_id,
        client_chapter_id,
        sort_order,
        title_encrypted,
        act_title_encrypted,
        scenes_encrypted,
        extra_instructions_encrypted,
        summary_encrypted,
        content_encrypted,
        feedback_items_encrypted,
        content_digest,
        version,
        content_chars,
        client_updated_at_ms,
        updated_at
      )
      VALUES (
        p_conversation_id,
        v_client_ch_id,
        COALESCE((v_ch->>'sort_order')::INTEGER, 0),
        v_ch->>'title_encrypted',
        v_ch->>'act_title_encrypted',
        v_ch->>'scenes_encrypted',
        v_ch->>'extra_instructions_encrypted',
        v_ch->>'summary_encrypted',
        v_ch->>'content_encrypted',
        v_ch->>'feedback_items_encrypted',
        v_ch->>'content_digest',
        v_next_ch_ver,
        GREATEST(0, COALESCE((v_ch->>'content_chars')::INTEGER, 0)),
        GREATEST(0, COALESCE((v_ch->>'client_updated_at_ms')::BIGINT, 0)),
        v_now
      )
      RETURNING id INTO v_chapter_row_id;
    END IF;

    v_chapter_versions := v_chapter_versions || jsonb_build_object(v_client_ch_id, v_next_ch_ver);
    v_chapter_row_ids := v_chapter_row_ids || jsonb_build_object(v_client_ch_id, v_chapter_row_id::TEXT);
  END LOOP;

  -- Step 6: Replace codex entries cleanly inside transaction (SSOT for structured cards)
  DELETE FROM public.novelcrafter_codex_entries WHERE conversation_id = p_conversation_id;
  FOR v_codex IN SELECT value FROM jsonb_array_elements(COALESCE(p_codex, '[]'::jsonb))
  LOOP
    INSERT INTO public.novelcrafter_codex_entries (
      conversation_id,
      client_entry_id,
      entry_type,
      sort_order,
      visible_to_ai,
      always_include,
      linked_chapter_id,
      payload_encrypted,
      updated_at
    )
    VALUES (
      p_conversation_id,
      v_codex->>'client_entry_id',
      v_codex->>'entry_type',
      COALESCE((v_codex->>'sort_order')::INTEGER, 0),
      COALESCE((v_codex->>'visible_to_ai')::BOOLEAN, true),
      COALESCE((v_codex->>'always_include')::BOOLEAN, false),
      v_codex->>'linked_chapter_id',
      v_codex->>'payload_encrypted',
      v_now
    );
  END LOOP;

  -- Step 7: Replace snapshots cleanly inside transaction
  DELETE FROM public.novelcrafter_snapshots WHERE conversation_id = p_conversation_id;
  FOR v_snap IN SELECT value FROM jsonb_array_elements(COALESCE(p_snapshots, '[]'::jsonb))
  LOOP
    v_client_ch_id := v_snap->>'client_chapter_id';
    IF v_chapter_row_ids ? v_client_ch_id THEN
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
        (v_chapter_row_ids->>v_client_ch_id)::UUID,
        v_client_ch_id,
        v_snap->>'client_snapshot_id',
        COALESCE((v_snap->>'sort_order')::INTEGER, 0),
        v_snap->>'label_encrypted',
        v_snap->>'content_encrypted',
        GREATEST(0, COALESCE((v_snap->>'word_count')::INTEGER, 0)),
        GREATEST(0, COALESCE((v_snap->>'client_created_at_ms')::BIGINT, 0))
      );
    END IF;
  END LOOP;

  -- Step 8: Replace history cards cleanly inside transaction
  DELETE FROM public.novelcrafter_history_cards WHERE conversation_id = p_conversation_id;
  FOR v_card IN SELECT value FROM jsonb_array_elements(COALESCE(p_history, '[]'::jsonb))
  LOOP
    INSERT INTO public.novelcrafter_history_cards (
      conversation_id,
      client_card_id,
      sort_order,
      feature,
      sub_slot,
      sub_label,
      action_label,
      bible_target,
      client_chapter_id,
      content_encrypted,
      thinking_encrypted,
      model,
      routed_model,
      finish_reason,
      gem_name,
      persona_name,
      client_created_at_ms
    )
    VALUES (
      p_conversation_id,
      v_card->>'client_card_id',
      COALESCE((v_card->>'sort_order')::INTEGER, 0),
      v_card->>'feature',
      v_card->>'sub_slot',
      v_card->>'sub_label',
      v_card->>'action_label',
      v_card->>'bible_target',
      v_card->>'client_chapter_id',
      v_card->>'content_encrypted',
      v_card->>'thinking_encrypted',
      COALESCE(v_card->>'model', 'gemini-2.5-flash'),
      v_card->>'routed_model',
      v_card->>'finish_reason',
      v_card->>'gem_name',
      v_card->>'persona_name',
      GREATEST(0, COALESCE((v_card->>'client_created_at_ms')::BIGINT, 0))
    );
  END LOOP;

  -- Step 9: Touch parent conversation updated_at atomically
  UPDATE public.conversations SET updated_at = v_now WHERE id = p_conversation_id;

  RETURN jsonb_build_object(
    'ok', true,
    'version', v_next_story_version,
    'chapterVersions', v_chapter_versions
  );
END;
$$;

-- 8. Atomic Per-Chapter Patch RPC (Lock order: conversations -> novelcrafter_stories -> novelcrafter_chapters ASC)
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

  -- p_snapshots IS NULL => leave existing snapshots untouched; '[]' => delete all; non-empty => sync (<= 5)
  IF p_snapshots IS NOT NULL THEN
    DELETE FROM public.novelcrafter_snapshots WHERE chapter_row_id = v_existing_ch.id;
    FOR v_snap IN SELECT value FROM jsonb_array_elements(p_snapshots)
    LOOP
      EXIT WHEN v_snap_count >= 5;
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

-- 9. Lock RPC execution exclusively to service_role
REVOKE EXECUTE ON FUNCTION public.nc_save_story_atomic(UUID, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nc_save_story_atomic(UUID, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, INTEGER) TO service_role;

REVOKE EXECUTE ON FUNCTION public.nc_patch_chapter_atomic(UUID, TEXT, TEXT, INTEGER, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nc_patch_chapter_atomic(UUID, TEXT, TEXT, INTEGER, JSONB, JSONB) TO service_role;

COMMIT;
