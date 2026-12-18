-- Migration: Tier B Live Voice & Smart Dictation Quotas + Daily Live Usage Tracking
-- Adds per-mode daily minute limits to rank_configs, creates daily_live_usage (service_role RLS),
-- and creates atomic RPC increment_daily_live_usage.

BEGIN;

ALTER TABLE public.rank_configs
  ADD COLUMN IF NOT EXISTS daily_dictation_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_live_1_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_live_duplex_minutes INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rank_configs_daily_dictation_minutes_check'
  ) THEN
    ALTER TABLE public.rank_configs
      ADD CONSTRAINT rank_configs_daily_dictation_minutes_check
      CHECK (daily_dictation_minutes >= -1 AND daily_dictation_minutes <= 1440);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rank_configs_daily_live_1_minutes_check'
  ) THEN
    ALTER TABLE public.rank_configs
      ADD CONSTRAINT rank_configs_daily_live_1_minutes_check
      CHECK (daily_live_1_minutes >= -1 AND daily_live_1_minutes <= 1440);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'rank_configs_daily_live_duplex_minutes_check'
  ) THEN
    ALTER TABLE public.rank_configs
      ADD CONSTRAINT rank_configs_daily_live_duplex_minutes_check
      CHECK (daily_live_duplex_minutes >= -1 AND daily_live_duplex_minutes <= 1440);
  END IF;
END $$;

-- Seed Tier B defaults on approved ranks (merge JSONB flags safely without dropping existing keys)
UPDATE public.rank_configs
SET
  daily_dictation_minutes = 10,
  daily_live_1_minutes = 5,
  daily_live_duplex_minutes = 0,
  features = COALESCE(features, '{}'::jsonb) || '{"live_voice": true, "live_video": false}'::jsonb,
  updated_at = now()
WHERE rank = 'basic';

UPDATE public.rank_configs
SET
  daily_dictation_minutes = 45,
  daily_live_1_minutes = 25,
  daily_live_duplex_minutes = 5,
  features = COALESCE(features, '{}'::jsonb) || '{"live_voice": true, "live_video": true}'::jsonb,
  updated_at = now()
WHERE rank = 'pro';

UPDATE public.rank_configs
SET
  daily_dictation_minutes = -1,
  daily_live_1_minutes = -1,
  daily_live_duplex_minutes = -1,
  features = COALESCE(features, '{}'::jsonb) || '{"live_voice": true, "live_video": true}'::jsonb,
  updated_at = now()
WHERE rank = 'admin';

-- Daily Live Usage table (UTC date, server-side only via service_role)
CREATE TABLE IF NOT EXISTS public.daily_live_usage (
  user_id TEXT NOT NULL,
  date DATE NOT NULL,
  dictation_seconds INTEGER NOT NULL DEFAULT 0 CHECK (dictation_seconds >= 0),
  live_1_seconds INTEGER NOT NULL DEFAULT 0 CHECK (live_1_seconds >= 0),
  live_duplex_seconds INTEGER NOT NULL DEFAULT 0 CHECK (live_duplex_seconds >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, date)
);

CREATE INDEX IF NOT EXISTS idx_daily_live_usage_user_date
  ON public.daily_live_usage (user_id, date);

ALTER TABLE public.daily_live_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.daily_live_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.daily_live_usage TO service_role;

-- Atomic server-side increment RPC for daily live usage
CREATE OR REPLACE FUNCTION public.increment_daily_live_usage(
  p_user_id TEXT,
  p_date DATE,
  p_mode TEXT,
  p_seconds INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  IF p_seconds IS NULL OR p_seconds <= 0 THEN
    RETURN;
  END IF;

  IF p_mode = 'dictation' THEN
    INSERT INTO public.daily_live_usage (user_id, date, dictation_seconds, updated_at)
    VALUES (p_user_id, p_date, p_seconds, now())
    ON CONFLICT (user_id, date)
    DO UPDATE SET
      dictation_seconds = public.daily_live_usage.dictation_seconds + EXCLUDED.dictation_seconds,
      updated_at = now();
  ELSIF p_mode = 'live_1' THEN
    INSERT INTO public.daily_live_usage (user_id, date, live_1_seconds, updated_at)
    VALUES (p_user_id, p_date, p_seconds, now())
    ON CONFLICT (user_id, date)
    DO UPDATE SET
      live_1_seconds = public.daily_live_usage.live_1_seconds + EXCLUDED.live_1_seconds,
      updated_at = now();
  ELSIF p_mode = 'live_duplex' THEN
    INSERT INTO public.daily_live_usage (user_id, date, live_duplex_seconds, updated_at)
    VALUES (p_user_id, p_date, p_seconds, now())
    ON CONFLICT (user_id, date)
    DO UPDATE SET
      live_duplex_seconds = public.daily_live_usage.live_duplex_seconds + EXCLUDED.live_duplex_seconds,
      updated_at = now();
  ELSE
    RAISE EXCEPTION 'Unsupported live mode: %', p_mode;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_daily_live_usage(TEXT, DATE, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_daily_live_usage(TEXT, DATE, TEXT, INTEGER) TO service_role;

COMMIT;
