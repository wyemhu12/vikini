// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

describe("next.config.ts security headers", () => {
  it("configures modern security headers without deprecated X-XSS-Protection or COEP", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const headerRules = await nextConfig.headers!();

    const rootRule = headerRules.find((r) => r.source === "/:path*");
    expect(rootRule).toBeDefined();

    const headerMap = new Map(rootRule!.headers.map((h) => [h.key, h.value]));

    // NP-05: Deprecated / risky headers must not be present
    expect(headerMap.has("X-XSS-Protection")).toBe(false);
    expect(headerMap.has("Cross-Origin-Embedder-Policy")).toBe(false);

    // Required modern isolation headers
    expect(headerMap.get("Cross-Origin-Opener-Policy")).toBe("same-origin-allow-popups");
    expect(headerMap.get("Cross-Origin-Resource-Policy")).toBe("same-origin");

    // Preserved core companion headers
    expect(headerMap.get("Strict-Transport-Security")).toContain("max-age=63072000");
    expect(headerMap.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headerMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerMap.get("Permissions-Policy")).toBe(
      "camera=(self), microphone=(self), display-capture=(self), geolocation=()"
    );

    // CSP checks
    const csp = headerMap.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("base-uri 'none'");
    expect(csp).not.toContain("base-uri 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'self'");

    // Preserved static asset cache rules
    const templatesRule = headerRules.find((r) => r.source === "/templates/:path*");
    const stylesRule = headerRules.find((r) => r.source === "/styles/:path*");
    expect(templatesRule?.headers[0]).toEqual({
      key: "Cache-Control",
      value: "public, max-age=604800, stale-while-revalidate=2592000",
    });
    expect(stylesRule?.headers[0]).toEqual({
      key: "Cache-Control",
      value: "public, max-age=604800, stale-while-revalidate=2592000",
    });
  });
});
