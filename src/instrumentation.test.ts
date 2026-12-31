import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { mockTrackProductionError } = vi.hoisted(() => ({
  mockTrackProductionError: vi.fn().mockResolvedValue({
    count: 1,
    alertTriggered: false,
    webhookAttempted: false,
    webhookDelivered: false,
    backend: "memory",
  }),
}));

vi.mock("@/lib/core/errorAlerting.server", () => ({
  createProductionErrorTracker: () => (err: Error, ctx?: string) => {
    void mockTrackProductionError(err, ctx);
  },
  trackProductionError: (...args: unknown[]) => mockTrackProductionError(...args),
}));

import { register, onRequestError } from "./instrumentation";
import {
  getErrorTracker,
  getLogCorrelationContext,
  logger,
  setErrorTracker,
  setLogCorrelationProvider,
} from "@/lib/utils/logger";
import { runWithRequestContext } from "@/lib/core/requestContext.server";

describe("src/instrumentation.ts (TC-SEC-07 / WP-03 / NP-05)", () => {
  const originalNodeEnv = process.env.NODE_ENV;

  function setNodeEnv(value: string) {
    Object.defineProperty(process.env, "NODE_ENV", {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    setErrorTracker(null);
    setLogCorrelationProvider(null);
  });

  afterEach(() => {
    setErrorTracker(null);
    setLogCorrelationProvider(null);
    vi.unstubAllEnvs();
    if (originalNodeEnv !== undefined) {
      setNodeEnv(originalNodeEnv);
    }
  });

  it("registers error tracker only on nodejs runtime and wires logger -> trackProductionError", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    await register();
    expect(getErrorTracker()).toBeNull();
    expect(getLogCorrelationContext()).toBeUndefined();

    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    await register();
    expect(getErrorTracker()).not.toBeNull();
    runWithRequestContext(new Headers({ "x-request-id": "req-inst-1" }), () => {
      expect(getLogCorrelationContext()?.requestId).toBe("req-inst-1");
    });

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      setNodeEnv("production");
      logger.withContext("POST /api/chat-stream").error("db fail");
      expect(mockTrackProductionError).toHaveBeenCalledTimes(1);
      const [err, ctx] = mockTrackProductionError.mock.calls[0] as [Error, string];
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toBe("db fail");
      expect(ctx).toBe("[POST /api/chat-stream]");
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("onRequestError skips non-production / non-nodejs and strips raw headers and request path query", async () => {
    const req = {
      path: "/api/x?token=secret-query-token",
      method: "POST",
      headers: {
        cookie: "__Host-next-auth.session-token=secret-cookie",
        authorization: "Bearer secret-bearer",
      },
    };
    const ctx = {
      routerKind: "App Router" as const,
      routePath: "/api/chat-stream/route",
      routeType: "route" as const,
      revalidateReason: undefined,
    };

    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    setNodeEnv("test");
    await onRequestError(new Error("dev error"), req, ctx);
    expect(mockTrackProductionError).not.toHaveBeenCalled();

    vi.stubEnv("NEXT_RUNTIME", "edge");
    setNodeEnv("production");
    await onRequestError(new Error("edge error"), req, ctx);
    expect(mockTrackProductionError).not.toHaveBeenCalled();

    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    setNodeEnv("production");
    const errWithDigest = Object.assign(new Error("render boom"), { digest: "DIGEST-123" });
    await onRequestError(errWithDigest, req, ctx);

    expect(mockTrackProductionError).toHaveBeenCalledTimes(1);
    const [errArg, ctxArg] = mockTrackProductionError.mock.calls[0] as [Error, string];
    expect(errArg).toBe(errWithDigest);
    expect(ctxArg).toBe("route=/api/chat-stream/route type=route method=POST digest=DIGEST-123");
    expect(ctxArg).not.toContain("secret-cookie");
    expect(ctxArg).not.toContain("secret-bearer");
    expect(ctxArg).not.toContain("secret-query-token");
  });
});
