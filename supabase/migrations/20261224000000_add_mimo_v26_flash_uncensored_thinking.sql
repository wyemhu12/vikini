-- Migration: 20261224000000_add_mimo_v26_flash_uncensored_thinking.sql
-- Description: Grant MiMo V2.6 Flash Uncensored (Thinking) to pro and admin ranks in rank_configs.allowed_models.
-- Idempotent & DML-only (no destructive DDL; preserves existing RLS policies).

BEGIN;

UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["mimo-v2.6-flash-uncensored-thinking"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["mimo-v2.6-flash-uncensored-thinking"]'::jsonb);

COMMIT;
