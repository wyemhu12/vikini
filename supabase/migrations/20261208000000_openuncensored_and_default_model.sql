-- Migration: 20261208000000_openuncensored_and_default_model.sql
-- Description: Add profiles.default_model column and update rank_configs for GPT-OSS 120B default + 4 OpenUncensored models.
-- Idempotent & RLS-safe (profiles keeps existing service_role-only RLS).

BEGIN;

-- 1. Add per-user default model preference column on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS default_model TEXT NULL;

-- 2. Update default value for new rank_configs rows so basic/approved tiers always include
--    GPT-OSS 120B (DEFAULT_MODEL) and Gemini 3.5 Flash-Lite (DEFAULT_GEMINI_UTILITY_MODEL)
ALTER TABLE public.rank_configs
  ALTER COLUMN allowed_models SET DEFAULT '["openai/gpt-oss-120b","gemini-3.5-flash-lite"]'::jsonb;

-- 3. Ensure approved ranks (basic, pro, admin) always include openai/gpt-oss-120b and gemini-3.5-flash-lite
UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["openai/gpt-oss-120b"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('basic', 'pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["openai/gpt-oss-120b"]'::jsonb);

UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["gemini-3.5-flash-lite"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('basic', 'pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["gemini-3.5-flash-lite"]'::jsonb);

-- 4. Grant the 4 new OpenUncensored models to pro and admin ranks (idempotent per model ID)
UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["deepseek-v4.1-flash-1017-uncensored-thinking"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["deepseek-v4.1-flash-1017-uncensored-thinking"]'::jsonb);

UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["glm-5.3-uncensored"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["glm-5.3-uncensored"]'::jsonb);

UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["kimi-k3.1-pro-uncensored"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["kimi-k3.1-pro-uncensored"]'::jsonb);

UPDATE public.rank_configs
SET allowed_models = COALESCE(allowed_models, '[]'::jsonb) || '["qwen4-35b-a3b-uncensored"]'::jsonb,
    updated_at = NOW()
WHERE rank IN ('pro', 'admin')
  AND NOT (COALESCE(allowed_models, '[]'::jsonb) @> '["qwen4-35b-a3b-uncensored"]'::jsonb);

-- 5. Remove the 3 retired DeepSeek OpenRouter IDs from allowed_models across all ranks
UPDATE public.rank_configs
SET allowed_models = COALESCE(
      (
        SELECT jsonb_agg(elem)
        FROM jsonb_array_elements(COALESCE(allowed_models, '[]'::jsonb)) AS elem
        WHERE elem #>> '{}' NOT IN (
          'deepseek/deepseek-v4.1-flash',
          'deepseek/deepseek-v4-pro',
          'deepseek/deepseek-v3.2:floor'
        )
      ),
      '[]'::jsonb
    ),
    updated_at = NOW()
WHERE COALESCE(allowed_models, '[]'::jsonb) ?| ARRAY[
  'deepseek/deepseek-v4.1-flash',
  'deepseek/deepseek-v4-pro',
  'deepseek/deepseek-v3.2:floor'
];

COMMIT;
