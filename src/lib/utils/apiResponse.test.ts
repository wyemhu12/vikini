import { describe, it, expect, vi, afterEach } from "vitest";
import { success, error, errorFromAppError, rateLimitError } from "./apiResponse";
import {
  AppError,
  DatabaseError,
  ExternalServiceError,
  ValidationError,
  RateLimitError,
  ForbiddenError,
} from "./errors";

describe("apiResponse", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("success returns envelope with Cache-Control: no-store", async () => {
    const res = success({ ok: true }, 201);
    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ success: true, data: { ok: true } });
  });

  it("errorFromAppError does NOT double-sanitize AppError messages in production (TC-W1-07)", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const res = errorFromAppError(
      new ValidationError("Invalid email: a@b.com from Gemini at /api/test")
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({
      success: false,
      error: {
        message: "Invalid email: a@b.com from Gemini at /api/test",
        code: "VALIDATION_ERROR",
      },
    });
  });

  it("errorFromAppError preserves Retry-After header and retryAfterSeconds for RateLimitError", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const res = errorFromAppError(new RateLimitError("Slow down", 45));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("45");
    const body = await res.json();
    expect(body).toEqual({
      success: false,
      error: {
        message: "Slow down",
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: 45,
      },
    });
  });

  it("error() prevents metadata from overwriting canonical message or code fields", async () => {
    const res = error("Original error", 400, "CUSTOM_CODE", {
      message: "hijack",
      code: "EVIL",
      extra: 123,
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({
      success: false,
      error: {
        extra: 123,
        message: "Original error",
        code: "CUSTOM_CODE",
      },
    });
  });

  it("errorFromAppError handles ForbiddenError with 403 status", async () => {
    const res = errorFromAppError(new ForbiddenError("Access denied"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      success: false,
      error: { message: "Access denied", code: "FORBIDDEN" },
    });
  });

  it("rateLimitError returns 429 with Retry-After header", async () => {
    const res = rateLimitError("Too many", 30);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
  });

  it("TC-A4-02 / NP-02: sanitizes 5xx DatabaseError & ExternalServiceError in production while keeping 4xx MIME errors", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const dbRes = errorFromAppError(
      new DatabaseError("DETAIL: key (email)=(a@b.com) violates constraint")
    );
    expect(dbRes.status).toBe(500);
    const dbBody = await dbRes.json();
    expect(dbBody.error.message).toBe("Database operation failed.");
    expect(JSON.stringify(dbBody)).not.toContain("DETAIL");
    expect(JSON.stringify(dbBody)).not.toContain("a@b.com");

    const extRes = errorFromAppError(new ExternalServiceError("Gemini", "upstream secret=foo"));
    expect(extRes.status).toBe(502);
    const extBody = await extRes.json();
    expect(extBody.error.message).toBe("External service temporarily unavailable.");

    const app500 = errorFromAppError(new AppError("raw stack dump", 500));
    expect(app500.status).toBe(500);
    expect((await app500.json()).error.message).toBe(
      "An internal error occurred. Please try again later."
    );

    const mimeRes = errorFromAppError(new ValidationError("Unsupported MIME type: image/png"));
    expect(mimeRes.status).toBe(400);
    expect((await mimeRes.json()).error.message).toBe("Unsupported MIME type: image/png");
  });
});
