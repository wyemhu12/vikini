-- A1-05: Deduplicate any existing rows sharing (conversation_id, meta->>'clientMessageId')
-- keeping complete/longest/newest row, then enforce uniqueness via partial unique index.
BEGIN;

WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY conversation_id, (meta->>'clientMessageId')
      ORDER BY
        CASE WHEN meta->>'isPartial' = 'true' THEN 1 ELSE 0 END ASC,
        LENGTH(COALESCE(content, '')) DESC,
        created_at DESC,
        id DESC
    ) AS rn
  FROM public.messages
  WHERE (meta->>'clientMessageId') IS NOT NULL
    AND (meta->>'clientMessageId') <> ''
)
DELETE FROM public.messages m
USING ranked r
WHERE m.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conv_client_msg_id_unique
  ON public.messages (conversation_id, (meta->>'clientMessageId'))
  WHERE (meta->>'clientMessageId') IS NOT NULL
    AND (meta->>'clientMessageId') <> '';

COMMIT;
