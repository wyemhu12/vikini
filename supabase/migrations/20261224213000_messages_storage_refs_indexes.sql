-- Migration: Add partial indexes on public.messages for shared storage reference scans
-- Fixes PostgreSQL 57014 statement timeouts in filterUnreferencedUserStoragePaths().

BEGIN;

CREATE INDEX IF NOT EXISTS idx_messages_storage_refs_conv_id
  ON public.messages (conversation_id, id)
  WHERE meta IS NOT NULL
    AND (
      (meta->'attachment'->>'storagePath' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'sourceAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'layers' IS NOT NULL)
      OR (meta->'generatedImages' IS NOT NULL)
    );

CREATE INDEX IF NOT EXISTS idx_messages_storage_refs_id
  ON public.messages (id)
  WHERE meta IS NOT NULL
    AND (
      (meta->'attachment'->>'storagePath' IS NOT NULL)
      OR (meta->'svgAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'sourceAsset'->>'storagePath' IS NOT NULL)
      OR (meta->'layers' IS NOT NULL)
      OR (meta->'generatedImages' IS NOT NULL)
    );

ANALYZE public.messages;

COMMIT;
