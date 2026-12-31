BEGIN;

-- 1. D9-F03: Add client forensic metadata columns to admin_audit_logs
ALTER TABLE public.admin_audit_logs ADD COLUMN IF NOT EXISTS ip_address TEXT;
ALTER TABLE public.admin_audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;

-- 2. D9-F04: Enforce append-only immutability on admin_audit_logs (even for service_role)
CREATE OR REPLACE FUNCTION public.prevent_admin_audit_logs_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_logs is append-only: % operation is prohibited', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_logs_immutable ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_admin_audit_logs_mutation();

DROP TRIGGER IF EXISTS trg_admin_audit_logs_no_truncate ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_no_truncate
  BEFORE TRUNCATE ON public.admin_audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_admin_audit_logs_mutation();

-- 3. D10-F06: Replace ON DELETE SET NULL with atomic ON DELETE CASCADE on conversations.project_id
ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_project_id_fkey;
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_project_id_fkey
  FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

-- 4. D9-F01: Observability-only aggregate AI telemetry rollups (zero PII / zero token blocking)
CREATE TABLE IF NOT EXISTS public.daily_ai_telemetry_rollups (
  date DATE NOT NULL,
  feature TEXT NOT NULL,
  model TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'unknown',
  request_count BIGINT NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  error_count BIGINT NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens BIGINT NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cached_input_tokens BIGINT NOT NULL DEFAULT 0 CHECK (cached_input_tokens >= 0),
  estimated_cost_usd NUMERIC(14, 8) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  total_duration_ms BIGINT NOT NULL DEFAULT 0 CHECK (total_duration_ms >= 0),
  total_ttft_ms BIGINT NOT NULL DEFAULT 0 CHECK (total_ttft_ms >= 0),
  ttft_sample_count BIGINT NOT NULL DEFAULT 0 CHECK (ttft_sample_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (date, feature, model)
);

CREATE INDEX IF NOT EXISTS idx_daily_ai_telemetry_rollups_date
  ON public.daily_ai_telemetry_rollups(date DESC);

ALTER TABLE public.daily_ai_telemetry_rollups ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.daily_ai_telemetry_rollups FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.daily_ai_telemetry_rollups TO service_role;

CREATE OR REPLACE FUNCTION public.record_ai_telemetry_rollup(
  p_date DATE,
  p_feature TEXT,
  p_model TEXT,
  p_provider TEXT,
  p_input_tokens BIGINT,
  p_output_tokens BIGINT,
  p_cached_input_tokens BIGINT,
  p_estimated_cost_usd NUMERIC,
  p_duration_ms BIGINT,
  p_ttft_ms BIGINT,
  p_has_ttft BOOLEAN,
  p_is_error BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_feature TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_feature), ''), 'unknown'), 64);
  v_model TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_model), ''), 'unknown'), 120);
  v_provider TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_provider), ''), 'unknown'), 64);
  v_in BIGINT := GREATEST(0, COALESCE(p_input_tokens, 0));
  v_out BIGINT := GREATEST(0, COALESCE(p_output_tokens, 0));
  v_cached BIGINT := GREATEST(0, COALESCE(p_cached_input_tokens, 0));
  v_cost NUMERIC(14, 8) := GREATEST(0, COALESCE(p_estimated_cost_usd, 0));
  v_dur BIGINT := GREATEST(0, COALESCE(p_duration_ms, 0));
  v_ttft BIGINT := CASE WHEN COALESCE(p_has_ttft, false) THEN GREATEST(0, COALESCE(p_ttft_ms, 0)) ELSE 0 END;
  v_ttft_cnt BIGINT := CASE WHEN COALESCE(p_has_ttft, false) THEN 1 ELSE 0 END;
  v_err BIGINT := CASE WHEN COALESCE(p_is_error, false) THEN 1 ELSE 0 END;
BEGIN
  INSERT INTO public.daily_ai_telemetry_rollups (
    date, feature, model, provider,
    request_count, error_count,
    input_tokens, output_tokens, cached_input_tokens,
    estimated_cost_usd, total_duration_ms, total_ttft_ms, ttft_sample_count, updated_at
  )
  VALUES (
    COALESCE(p_date, (NOW() AT TIME ZONE 'UTC')::DATE),
    v_feature, v_model, v_provider,
    1, v_err,
    v_in, v_out, v_cached,
    v_cost, v_dur, v_ttft, v_ttft_cnt, NOW()
  )
  ON CONFLICT (date, feature, model) DO UPDATE SET
    provider = EXCLUDED.provider,
    request_count = public.daily_ai_telemetry_rollups.request_count + 1,
    error_count = public.daily_ai_telemetry_rollups.error_count + EXCLUDED.error_count,
    input_tokens = public.daily_ai_telemetry_rollups.input_tokens + EXCLUDED.input_tokens,
    output_tokens = public.daily_ai_telemetry_rollups.output_tokens + EXCLUDED.output_tokens,
    cached_input_tokens = public.daily_ai_telemetry_rollups.cached_input_tokens + EXCLUDED.cached_input_tokens,
    estimated_cost_usd = public.daily_ai_telemetry_rollups.estimated_cost_usd + EXCLUDED.estimated_cost_usd,
    total_duration_ms = public.daily_ai_telemetry_rollups.total_duration_ms + EXCLUDED.total_duration_ms,
    total_ttft_ms = public.daily_ai_telemetry_rollups.total_ttft_ms + EXCLUDED.total_ttft_ms,
    ttft_sample_count = public.daily_ai_telemetry_rollups.ttft_sample_count + EXCLUDED.ttft_sample_count,
    updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.record_ai_telemetry_rollup(
  DATE, TEXT, TEXT, TEXT, BIGINT, BIGINT, BIGINT, NUMERIC, BIGINT, BIGINT, BOOLEAN, BOOLEAN
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ai_telemetry_rollup(
  DATE, TEXT, TEXT, TEXT, BIGINT, BIGINT, BIGINT, NUMERIC, BIGINT, BIGINT, BOOLEAN, BOOLEAN
) TO service_role;

COMMIT;
