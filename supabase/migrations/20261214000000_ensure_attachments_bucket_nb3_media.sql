-- Ensure the `attachments` storage bucket supports NB3 multimodal inputs (images, PDF, Video)
-- without shrinking existing permissive production configuration (`allowed_mime_types = NULL`).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('attachments', 'attachments', true, NULL, NULL)
ON CONFLICT (id) DO UPDATE
SET
  allowed_mime_types = NULL,
  file_size_limit = CASE
    WHEN storage.buckets.file_size_limit IS NOT NULL AND storage.buckets.file_size_limit < 41943040
      THEN 41943040
    ELSE storage.buckets.file_size_limit
  END;
