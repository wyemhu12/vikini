-- Migration: Atomic PostgreSQL Daily Message Quota RPCs & Non-Negative CHECK Constraint
-- Eliminates check-then-increment TOCTOU race across /api/chat-stream and /api/novelcrafter/*.

BEGIN;

-- 1. Non-destructively heal any unexpected NULL or negative counts before adding CHECK
UPDATE public.daily_message_counts
SET count = 0
WHERE count IS NULL OR count < 0;

-- 2. Enforce non-null, non-negative count invariant scoped strictly to public.daily_message_counts
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'daily_message_counts_count_non_negative_check'
      AND conrelid = 'public.daily_message_counts'::regclass
  ) THEN
    ALTER TABLE public.daily_message_counts
      ADD CONSTRAINT daily_message_counts_count_non_negative_check
      CHECK (count IS NOT NULL AND count >= 0);
  END IF;
END $$;

-- 3. Atomic reserve RPC (READ COMMITTED speculative insert + ON CONFLICT re-evaluation)
CREATE OR REPLACE FUNCTION public.try_consume_daily_message_quota(
  p_user_id TEXT,
  p_date DATE,
  p_limit INTEGER
)
RETURNS TABLE(allowed BOOLEAN, new_count INTEGER, remaining INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id TEXT;
  v_new_count INTEGER;
  v_current INTEGER;
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'p_date is required';
  END IF;

  v_user_id := lower(trim(p_user_id));

  -- Check non-positive limit BEFORE INSERT so limit <= 0 never inserts count = 1
  IF p_limit IS NULL OR p_limit <= 0 THEN
    SELECT COALESCE(d.count, 0) INTO v_current
    FROM public.daily_message_counts d
    WHERE d.user_id = v_user_id AND d.date = p_date;

    RETURN QUERY SELECT FALSE, COALESCE(v_current, 0), 0;
    RETURN;
  END IF;

  INSERT INTO public.daily_message_counts (user_id, date, count)
  VALUES (v_user_id, p_date, 1)
  ON CONFLICT (user_id, date)
  DO UPDATE SET count = COALESCE(public.daily_message_counts.count, 0) + 1
  WHERE COALESCE(public.daily_message_counts.count, 0) < p_limit
  RETURNING public.daily_message_counts.count INTO v_new_count;

  IF FOUND THEN
    RETURN QUERY SELECT TRUE, v_new_count, GREATEST(0, p_limit - v_new_count);
    RETURN;
  END IF;

  SELECT d.count INTO v_current
  FROM public.daily_message_counts d
  WHERE d.user_id = v_user_id AND d.date = p_date;

  RETURN QUERY SELECT FALSE, COALESCE(v_current, p_limit), 0;
END;
$$;

REVOKE ALL ON FUNCTION public.try_consume_daily_message_quota(TEXT, DATE, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_consume_daily_message_quota(TEXT, DATE, INTEGER) TO service_role;

-- 4. Atomic rollback RPC (strictly floored at 0; never inserts phantom rows)
CREATE OR REPLACE FUNCTION public.release_daily_message_quota(
  p_user_id TEXT,
  p_date DATE
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id TEXT;
  v_new_count INTEGER;
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RAISE EXCEPTION 'p_user_id is required';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'p_date is required';
  END IF;

  v_user_id := lower(trim(p_user_id));

  UPDATE public.daily_message_counts
  SET count = GREATEST(0, COALESCE(count, 0) - 1)
  WHERE user_id = v_user_id
    AND date = p_date
    AND COALESCE(count, 0) > 0
  RETURNING count INTO v_new_count;

  RETURN COALESCE(v_new_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.release_daily_message_quota(TEXT, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_daily_message_quota(TEXT, DATE) TO service_role;

COMMIT;
