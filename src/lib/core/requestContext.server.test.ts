import { describe, it, expect } from "vitest";
import {
  extractCorrelationFromHeaders,
  getServerRequestContext,
  registerServerLogCorrelation,
  runWithRequestContext,
} from "./requestContext.server";

describe("requestContext.server (D9-F06)", () => {
  it("extracts valid x-request-id and W3C traceparent traceId", () => {
    const headers = new Headers({
      "x-request-id": "req-abc-123",
      traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    });
    expect(extractCorrelationFromHeaders(headers)).toEqual({
      requestId: "req-abc-123",
      traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
    });
  });

  it("replaces unsafe or missing x-request-id with a UUID and drops malformed traceparent", () => {
    const bad = new Headers({
      "x-request-id": "bad id\ninjected",
      traceparent: "not-a-traceparent",
    });
    const ctx = extractCorrelationFromHeaders(bad);
    expect(ctx.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
    expect(ctx.traceId).toBeUndefined();
  });

  it("isolates concurrent async contexts and registers provider safely", async () => {
    expect(getServerRequestContext()).toBeUndefined();

    const [a, b] = await Promise.all([
      runWithRequestContext(new Headers({ "x-request-id": "req-A" }), async () => {
        await Promise.resolve();
        return getServerRequestContext()?.requestId;
      }),
      runWithRequestContext(new Headers({ "x-request-id": "req-B" }), async () => {
        await Promise.resolve();
        return getServerRequestContext()?.requestId;
      }),
    ]);

    expect(a).toBe("req-A");
    expect(b).toBe("req-B");
    expect(getServerRequestContext()).toBeUndefined();

    let capturedProvider: (() => { requestId: string } | undefined) | null = null;
    registerServerLogCorrelation((provider) => {
      capturedProvider = provider;
    });
    expect(typeof capturedProvider).toBe("function");
    runWithRequestContext(new Headers({ "x-request-id": "req-C" }), () => {
      expect(capturedProvider?.()?.requestId).toBe("req-C");
    });
  });
});
