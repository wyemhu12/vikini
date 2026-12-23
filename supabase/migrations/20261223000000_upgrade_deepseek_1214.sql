-- Migration: 20261223000000_upgrade_deepseek_1214.sql
-- Description: Upgrade DeepSeek V4.1 Flash Uncensored (Thinking) from 1017 to 1214 in rank_configs.allowed_models and profiles.default_model.
-- Idempotent & DML-only (no destructive DDL; preserves existing RLS policies).

BEGIN;

-- 1. Replace legacy 1017 model ID with 1214 in public.rank_configs.allowed_models (deduplicated)
UPDATE public.rank_configs
SET allowed_models = COALESCE(
      (
        SELECT jsonb_agg(DISTINCT mapped)
        FROM (
          SELECT CASE
            WHEN elem #>> '{}' = 'deepseek-v4.1-flash-1017-uncensored-thinking'
              THEN 'deepseek-v4.1-flash-1214-uncensored-thinking'
            ELSE elem #>> '{}'
          END AS mapped
          FROM jsonb_array_elements(COALESCE(allowed_models, '[]'::jsonb)) AS elem
        ) AS sub
      ),
      '[]'::jsonb
    ),
    updated_at = NOW()
WHERE COALESCE(allowed_models, '[]'::jsonb) ? 'deepseek-v4.1-flash-1017-uncensored-thinking';

-- 2. Ensure pro and admin ranks contain deepseek-v4.1-flash-1214-uncensored-thinking (idempotent)
UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["deepseek-v4.1-flash-1214-uncensored-thinking"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["deepseek-v4.1-flash-1214-uncensored-thinking"]'::jsonb);

-- 3. Upgrade user default_model preference from 1017 to 1214
UPDATE public.profiles
SET default_model = 'deepseek-v4.1-flash-1214-uncensored-thinking'
WHERE default_model = 'deepseek-v4.1-flash-1017-uncensored-thinking';

COMMIT;
