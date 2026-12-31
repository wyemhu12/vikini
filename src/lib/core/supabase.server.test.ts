import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createClientMock = vi.fn(() => ({ __mockSupabase: true }));

vi.mock("@/lib/env", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: createClientMock,
}));

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SERVICE_KEY",
  "SUPABASE_SERVICE_ROLE",
  "SUPABASE_SERVICE",
] as const;

describe("supabase.server (D5-F06)", () => {
  const savedEnv = new Map<string, string | undefined>();

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    for (const k of ENV_KEYS) {
      savedEnv.set(k, process.env[k]);
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      const prev = savedEnv.get(k);
      if (prev === undefined) delete process.env[k];
      else process.env[k] = prev;
    }
  });

  it("throws when Supabase URL or service role key is missing", async () => {
    const { getSupabaseAdmin } = await import("./supabase.server");
    expect(() => getSupabaseAdmin()).toThrow("Missing Supabase URL");

    process.env.SUPABASE_URL = "https://example.supabase.co";
    expect(() => getSupabaseAdmin()).toThrow("Missing Supabase service role key");
  });

  it("creates singleton admin client with persistSession=false and respects env priority", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://primary.supabase.co";
    process.env.SUPABASE_URL = "https://secondary.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "primary-service-key";
    process.env.SUPABASE_SERVICE = "legacy-key";

    const { getSupabaseAdmin, getTypedSupabaseAdmin } = await import("./supabase.server");
    const c1 = getSupabaseAdmin();
    const c2 = getTypedSupabaseAdmin();
    expect(c1).toBe(c2);
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).toHaveBeenCalledWith(
      "https://primary.supabase.co",
      "primary-service-key",
      { auth: { persistSession: false } }
    );
  });
});
