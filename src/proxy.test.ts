import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "./proxy";

describe("src/proxy.ts (D1-F02 / WP-02)", () => {
  it("generates unique nonces per request and sets CSP on both request and response headers", () => {
    const req1 = new NextRequest("http://localhost:3000/");
    const req2 = new NextRequest("http://localhost:3000/", {
      headers: { Purpose: "prefetch", "Next-Router-Prefetch": "1" },
    });

    const res1 = proxy(req1);
    const res2 = proxy(req2);

    const csp1 = res1.headers.get("Content-Security-Policy") ?? "";
    const csp2 = res2.headers.get("Content-Security-Policy") ?? "";
    const nonce1 = csp1.match(/'nonce-([^']+)'/)?.[1];
    const nonce2 = csp2.match(/'nonce-([^']+)'/)?.[1];

    expect(nonce1).toBeTruthy();
    expect(nonce2).toBeTruthy();
    expect(nonce1).not.toBe(nonce2);
    expect(csp1).toContain("worker-src 'self'");
    expect(csp1).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp1).not.toMatch(/img-src[^;]*\shttps:(?:\s|;|$)/);

    // Next.js forwards modified request headers via x-middleware-request-*
    expect(res1.headers.get("x-middleware-request-x-nonce")).toBe(nonce1);
    expect(res1.headers.get("x-middleware-request-content-security-policy")).toBe(csp1);
  });

  it("matcher excludes /api, _next/static, _next/image, favicon.ico without prefetch bypasses", () => {
    expect(config.matcher).toEqual(["/((?!api(?:/|$)|_next/static|_next/image|favicon\\.ico).*)"]);
    expect(JSON.stringify(config)).not.toContain("next-router-prefetch");
    expect(JSON.stringify(config)).not.toContain("purpose");
  });
});
