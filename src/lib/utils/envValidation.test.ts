import { describe, it, expect, afterEach, vi } from "vitest";
import { validateEnv, validateEnvSafe } from "./envValidation";
import { logger } from "./logger";

const VALID_HEX_KEY = "0123456789abcdef".repeat(4);

function stubValidEnv(overrides: Record<string, string | undefined> = {}) {
  const base: Record<string, string> = {
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
    NEXTAUTH_SECRET: "nextauth-secret",
    GOOGLE_CLIENT_ID: "google-client-id",
    GOOGLE_CLIENT_SECRET: "google-client-secret",
    GEMINI_API_KEY: "gemini-api-key",
    DATA_ENCRYPTION_KEY: VALID_HEX_KEY,
  };

  const merged = { ...base, ...overrides };
  for (const [key, value] of Object.entries(merged)) {
    vi.stubEnv(key, value ?? "");
  }
}

describe("envValidation (TC-W1-02)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("passes with valid required environment variables and 64-char hex DATA_ENCRYPTION_KEY", () => {
    stubValidEnv();
    const env = validateEnv();
    expect(env.dataEncryptionKey).toBe(VALID_HEX_KEY);
    expect(validateEnvSafe()).toBe(true);
  });

  it("rejects DATA_ENCRYPTION_KEY that is only 32 characters (non-hex or short)", () => {
    stubValidEnv({ DATA_ENCRYPTION_KEY: "a".repeat(32) });
    expect(() => validateEnv()).toThrow(/DATA_ENCRYPTION_KEY must be a 64-character hex string/);
    expect(validateEnvSafe()).toBe(false);
  });

  it("rejects DATA_ENCRYPTION_KEY that is 64 non-hex characters", () => {
    stubValidEnv({ DATA_ENCRYPTION_KEY: "z".repeat(64) });
    expect(() => validateEnv()).toThrow(/DATA_ENCRYPTION_KEY must be a 64-character hex string/);
  });

  it("throws formatted error message listing missing required variables", () => {
    stubValidEnv({ GEMINI_API_KEY: "", GOOGLE_API_KEY: "" });
    expect(() => validateEnv()).toThrow(/Missing or invalid required environment variables/);
  });

  it("accepts optional OPENUNCENSORED_API_KEY and VENICE_API_KEY and returns trimmed values", () => {
    stubValidEnv({
      OPENUNCENSORED_API_KEY: "  ou-live-key-99  ",
      VENICE_API_KEY: "  VENICE-live-key-77  ",
    });
    const env = validateEnv();
    expect(env.openUncensoredApiKey).toBe("ou-live-key-99");
    expect(env.veniceApiKey).toBe("VENICE-live-key-77");
  });

  it("TC-SEC-04: accepts valid optional ERROR_ALERT_* vars and ignores empty strings", () => {
    stubValidEnv({
      ERROR_ALERT_WEBHOOK_URL: "  https://api.telegram.org/bot123:abc/sendMessage?chat_id=42  ",
      ERROR_ALERT_THRESHOLD: "  25 ",
      ERROR_ALERT_WINDOW_SECONDS: "600",
      ERROR_ALERT_COOLDOWN_SECONDS: "900",
    });
    const env = validateEnv();
    expect(env.errorAlertWebhookUrl).toBe(
      "https://api.telegram.org/bot123:abc/sendMessage?chat_id=42"
    );
    expect(env.errorAlertThreshold).toBe("25");
    expect(env.errorAlertWindowSeconds).toBe("600");
    expect(env.errorAlertCooldownSeconds).toBe("900");

    stubValidEnv({
      ERROR_ALERT_WEBHOOK_URL: "   ",
      ERROR_ALERT_THRESHOLD: "",
      ERROR_ALERT_WINDOW_SECONDS: "",
      ERROR_ALERT_COOLDOWN_SECONDS: "",
    });
    const emptyEnv = validateEnv();
    expect(emptyEnv.errorAlertWebhookUrl).toBeUndefined();
    expect(emptyEnv.errorAlertThreshold).toBeUndefined();
    expect(emptyEnv.errorAlertWindowSeconds).toBeUndefined();
    expect(emptyEnv.errorAlertCooldownSeconds).toBeUndefined();
  });

  it("TC-SEC-04: degrades invalid optional ERROR_ALERT_* vars to undefined without throwing or leaking raw URLs", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const secretUrl = "http://hooks.example.com/secret-token-xyz";
    const telegramNoChat = "https://api.telegram.org/bot999:TOPSECRET/sendMessage";
    const userinfoUrl = "https://user:pass@hooks.slack.com/services/A/B/C";

    try {
      for (const badUrl of [secretUrl, telegramNoChat, userinfoUrl]) {
        stubValidEnv({
          ERROR_ALERT_WEBHOOK_URL: badUrl,
          ERROR_ALERT_THRESHOLD: "0",
          ERROR_ALERT_WINDOW_SECONDS: "-5",
          ERROR_ALERT_COOLDOWN_SECONDS: "abc",
        });
        const env = validateEnv();
        expect(env.errorAlertWebhookUrl).toBeUndefined();
        expect(env.errorAlertThreshold).toBeUndefined();
        expect(env.errorAlertWindowSeconds).toBeUndefined();
        expect(env.errorAlertCooldownSeconds).toBeUndefined();
      }

      const allWarnings = warnSpy.mock.calls.flat().map(String).join(" ");
      expect(allWarnings).not.toContain("secret-token-xyz");
      expect(allWarnings).not.toContain("TOPSECRET");
      expect(allWarnings).not.toContain("user:pass");
      expect(logger).toBeDefined();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("accepts optional AUTH_TRUST_HOST without failing cold start", () => {
    stubValidEnv({ AUTH_TRUST_HOST: "true" });
    expect(validateEnv().authTrustHost).toBe("true");
    stubValidEnv({ AUTH_TRUST_HOST: "unexpected-value" });
    expect(validateEnv().authTrustHost).toBe("unexpected-value");
    delete process.env.AUTH_TRUST_HOST;
    expect(validateEnv().authTrustHost).toBeUndefined();
  });
});
