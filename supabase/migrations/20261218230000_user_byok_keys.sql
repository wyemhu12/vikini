BEGIN;

CREATE TABLE IF NOT EXISTS public.user_byok_keys (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('gemini')),
  encrypted_key TEXT NOT NULL CHECK (encrypted_key ~ '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$'),
  key_hint TEXT NOT NULL CHECK (char_length(key_hint) BETWEEN 4 AND 32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

-- Drop any unexpected policies idempotently to enforce strict deny-by-default RLS
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'user_byok_keys'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_byok_keys', r.policyname);
  END LOOP;
END $$;

ALTER TABLE public.user_byok_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_byok_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_byok_keys TO service_role;

COMMIT;
