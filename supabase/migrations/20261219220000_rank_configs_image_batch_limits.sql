-- Migration: Add rank-configurable image_batch_limits JSONB column to public.rank_configs
-- Idempotent, non-destructive, safe CHECK constraint using regex + jsonb_typeof, guarded seed.

BEGIN;

ALTER TABLE public.rank_configs
  ADD COLUMN IF NOT EXISTS image_batch_limits JSONB NOT NULL
  DEFAULT '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rank_configs_image_batch_limits_check'
  ) THEN
    ALTER TABLE public.rank_configs
      ADD CONSTRAINT rank_configs_image_batch_limits_check
      CHECK (
        jsonb_typeof(image_batch_limits) = 'object'
        AND jsonb_typeof(image_batch_limits -> 'maxBatchSize') = 'number'
        AND (image_batch_limits ->> 'maxBatchSize') ~ '^[1-4]$'
        AND jsonb_typeof(image_batch_limits -> 'quotas') = 'object'
      );
  END IF;
END $$;

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb, updated_at = now()
WHERE rank = 'not_whitelisted';

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 2, "quotas": {"2": 10}}'::jsonb, updated_at = now()
WHERE rank = 'basic' AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 3, "quotas": {"2": 10, "3": 10}}'::jsonb, updated_at = now()
WHERE rank = 'pro' AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

UPDATE public.rank_configs
SET image_batch_limits = '{"maxBatchSize": 4, "quotas": {"2": 999, "3": 999, "4": 999}}'::jsonb, updated_at = now()
WHERE rank = 'admin' AND image_batch_limits = '{"maxBatchSize": 1, "quotas": {}}'::jsonb;

COMMIT;
