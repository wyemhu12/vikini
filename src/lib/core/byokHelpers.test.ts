import { describe, it, expect, beforeEach, vi } from "vitest";
import { AppError, DatabaseError, ExternalServiceError, RateLimitError } from "@/lib/utils/errors";
import {
  LEGACY_BYOK_LOCAL_STORAGE_KEYS,
  formatRedactedError,
  maskGeminiApiKey,
  purgeLegacyLocalByokKeys,
  redactApiSecrets,
  redactAppError,
  validateGeminiApiKeyFormat,
} from "./byokHelpers";

describe("byokHelpers (TC-BYOK-01)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("validates Gemini API key format strictly", () => {
    expect(validateGeminiApiKeyFormat("AIzaSyValidKeyValue1234567890abcd")).toBe(true);
    expect(validateGeminiApiKeyFormat("AIzaShort")).toBe(false);
    expect(validateGeminiApiKeyFormat("sk-not-a-gemini-key-12345678901234")).toBe(false);
    expect(validateGeminiApiKeyFormat("AIzaSyContainsSpace 1234567890abcd")).toBe(false);
    expect(validateGeminiApiKeyFormat("AIzaSyContainsNewline\n1234567890ab")).toBe(false);
  });

  it("masks Gemini API keys to prefix and last 4 characters", () => {
    expect(maskGeminiApiKey("AIzaSyExampleSecretKey9x2Q")).toBe("AIza...9x2Q");
    expect(maskGeminiApiKey("short")).toBe("AIza...****");
  });

  it("redacts API keys, auth tokens, bearer headers, query params, and header values", () => {
    const raw =
      "Error calling https://api.test?key=AIzaSySecretKey12345678&x=1 auth_tokens/abc.123 Bearer tok_999 x-goog-api-key: rawSecretVal";
    const redacted = redactApiSecrets(raw);
    expect(redacted).not.toContain("AIzaSySecretKey12345678");
    expect(redacted).not.toContain("abc.123");
    expect(redacted).not.toContain("tok_999");
    expect(redacted).not.toContain("rawSecretVal");
    expect(redacted).toContain("[REDACTED_API_KEY]");
    expect(redacted).toContain("auth_tokens/[REDACTED]");
    expect(redacted).toContain("Bearer [REDACTED]");
    expect(formatRedactedError(new Error("https://api.test?key=secret_123"))).toContain(
      "key=[REDACTED_API_KEY]"
    );
  });

  it("redactAppError returns clean instances unchanged and preserves error subclasses", () => {
    const clean = new RateLimitError("Too many requests", 42);
    expect(redactAppError(clean)).toBe(clean);

    const leakedRl = new RateLimitError("Quota hit for AIzaSySecretKey987654321", 37);
    const safeRl = redactAppError(leakedRl);
    expect(safeRl).toBeInstanceOf(RateLimitError);
    expect((safeRl as RateLimitError).retryAfterSeconds).toBe(37);
    expect(safeRl.message).not.toContain("AIzaSySecretKey987654321");

    const leakedDb = new DatabaseError("Failed with AIzaSySecretDbKey123456", new Error("orig"));
    const safeDb = redactAppError(leakedDb);
    expect(safeDb).toBeInstanceOf(DatabaseError);
    expect((safeDb as DatabaseError).originalError).toBeNull();
    expect(safeDb.message).not.toContain("AIzaSySecretDbKey123456");

    const leakedExt = new ExternalServiceError("Gemini", "AIzaSySecretExtKey123456 rejected", 502);
    const safeExt = redactAppError(leakedExt);
    expect(safeExt).toBeInstanceOf(ExternalServiceError);
    expect(safeExt.message).toBe("Gemini: [REDACTED_API_KEY] rejected");
    expect(safeExt.statusCode).toBe(502);

    const leakedBase = new AppError("Bad AIzaSySecretBaseKey123456", 400, "BAD_REQ");
    const safeBase = redactAppError(leakedBase);
    expect(safeBase).toBeInstanceOf(AppError);
    expect(safeBase.statusCode).toBe(400);
    expect(safeBase.code).toBe("BAD_REQ");
    expect(safeBase.message).toBe("Bad [REDACTED_API_KEY]");
  });

  it("purges all legacy localStorage keys and ignores storage errors safely", () => {
    for (const k of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      window.localStorage.setItem(k, "legacy-secret");
    }
    purgeLegacyLocalByokKeys();
    for (const k of LEGACY_BYOK_LOCAL_STORAGE_KEYS) {
      expect(window.localStorage.getItem(k)).toBeNull();
    }

    vi.stubGlobal("localStorage", {
      removeItem: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
    expect(() => purgeLegacyLocalByokKeys()).not.toThrow();
  });
});
