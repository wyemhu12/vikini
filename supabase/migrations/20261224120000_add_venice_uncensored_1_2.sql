-- Migration: 20261224120000_add_venice_uncensored_1_2.sql
-- Description: Grant Mistral Uncensored 1.2 (venice-uncensored-1-2) to pro and admin ranks in rank_configs.allowed_models.
-- Idempotent & DML-only (no destructive DDL; preserves existing RLS policies).

BEGIN;

UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["venice-uncensored-1-2"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["venice-uncensored-1-2"]'::jsonb);

COMMIT;
