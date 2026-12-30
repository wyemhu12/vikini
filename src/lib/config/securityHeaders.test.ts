// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { API_CSP_HEADER } from "./csp";

describe("next.config.ts security headers (Loại C: page CSP moved to src/proxy.ts)", () => {
  it("configures modern security headers, poweredByHeader=false, and isolated /api CSP without duplicate page CSP", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(typeof nextConfig.headers).toBe("function");
    const headerRules = await nextConfig.headers!();

    const rootRule = headerRules.find((r) => r.source === "/:path*");
    expect(rootRule).toBeDefined();

    const headerMap = new Map(rootRule!.headers.map((h) => [h.key, h.value]));

    // NP-05: Deprecated / risky headers must not be present
    expect(headerMap.has("X-XSS-Protection")).toBe(false);
    expect(headerMap.has("Cross-Origin-Embedder-Policy")).toBe(false);
    // D1-F02: Page CSP must NOT be duplicated on /:path* (issued dynamically with nonce by src/proxy.ts)
    expect(headerMap.has("Content-Security-Policy")).toBe(false);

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

    // API CSP rule isolated on /api/:path*
    const apiRule = headerRules.find((r) => r.source === "/api/:path*");
    expect(apiRule?.headers).toEqual([
      {
        key: "Content-Security-Policy",
        value: API_CSP_HEADER,
      },
    ]);

    // Pruned unused remote image hosts (D1-F02)
    const hosts = (nextConfig.images?.remotePatterns ?? []).map((p) => p.hostname);
    expect(hosts).not.toContain("placehold.co");
    expect(hosts).not.toContain("images.unsplash.com");
    expect(hosts).not.toContain("picsum.photos");
    expect(hosts).toContain("otqhztwogsvsfeuwhrom.supabase.co");
    expect(hosts).toContain("**.googleusercontent.com");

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
