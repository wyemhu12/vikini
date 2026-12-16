-- Migration: 20261216180000_novelcrafter_phase4_codex_and_workshop.sql
-- Description: Expand Novelcrafter codex entry_type categories and add encrypted workshop_chat & plot_matrix columns
-- Approved by Phase 4 Plan (2026-12-16)

BEGIN;

-- 1. Expand entry_type CHECK constraint on novelcrafter_codex_entries (idempotent)
ALTER TABLE public.novelcrafter_codex_entries
  DROP CONSTRAINT IF EXISTS novelcrafter_codex_entries_entry_type_check;

ALTER TABLE public.novelcrafter_codex_entries
  ADD CONSTRAINT novelcrafter_codex_entries_entry_type_check
  CHECK (entry_type IN ('character', 'location', 'faction', 'item', 'lore', 'subplot', 'world', 'outline'));

-- 2. Add nullable encrypted Workshop Chat & Plot Matrix columns on novelcrafter_stories
ALTER TABLE public.novelcrafter_stories
  ADD COLUMN IF NOT EXISTS workshop_chat_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS plot_matrix_encrypted TEXT;

-- 3. Update Atomic Save RPC (preserves 8-param signature, lock order, and deny-by-default permissions)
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

  -- Step 4: Upsert story row (including optional encrypted workshop_chat & plot_matrix)
  INSERT INTO public.novelcrafter_stories (
    conversation_id,
    user_id,
    selected_model,
    active_chapter_id,
    is_story_bible_open,
    routing,
    story_bible_encrypted,
    workshop_chat_encrypted,
    plot_matrix_encrypted,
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
    p_story->>'workshop_chat_encrypted',
    p_story->>'plot_matrix_encrypted',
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
    workshop_chat_encrypted = EXCLUDED.workshop_chat_encrypted,
    plot_matrix_encrypted = EXCLUDED.plot_matrix_encrypted,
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

  -- Step 6: Replace codex entries cleanly inside transaction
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

REVOKE EXECUTE ON FUNCTION public.nc_save_story_atomic(UUID, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nc_save_story_atomic(UUID, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, INTEGER) TO service_role;

COMMIT;
