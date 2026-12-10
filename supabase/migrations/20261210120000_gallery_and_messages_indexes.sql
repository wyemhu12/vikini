-- Migration: Add composite and partial indexes for gallery & conversation list queries
-- Fixes PostgreSQL 57014 statement timeouts on GET /api/gallery and slow GET /api/conversations.

BEGIN;

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON public.conversations (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created_at
  ON public.messages (conversation_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_messages_gallery_created_at
  ON public.messages (created_at DESC, id DESC)
  WHERE meta IS NOT NULL
    AND (
      (meta->>'type' = 'image_gen')
      OR (meta->>'type' = 'image_edit')
      OR (meta->>'imageUrl' IS NOT NULL)
      OR (meta->'attachment'->>'url' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS idx_messages_gallery_conv_created
  ON public.messages (conversation_id, created_at DESC, id DESC)
  WHERE meta IS NOT NULL
    AND (
      (meta->>'type' = 'image_gen')
      OR (meta->>'type' = 'image_edit')
      OR (meta->>'imageUrl' IS NOT NULL)
      OR (meta->'attachment'->>'url' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
    );

ANALYZE public.conversations;
ANALYZE public.messages;

COMMIT;
