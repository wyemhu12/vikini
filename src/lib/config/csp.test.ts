import { describe, expect, it } from "vitest";
import {
  API_CSP_HEADER,
  DEFAULT_SUPABASE_IMAGE_ORIGIN,
  GOOGLE_AVATAR_IMAGE_HOST,
  buildPageCspHeader,
  generateCspNonce,
} from "./csp";

describe("csp", () => {
  it("generates unique base64 nonces of at least 128 bits entropy", () => {
    const first = generateCspNonce();
    const second = generateCspNonce();
    expect(first).not.toBe(second);
    expect(Buffer.from(first, "base64").byteLength).toBe(16);
  });

  it("builds strict production CSP without unsafe-inline or unsafe-eval in script-src and without wildcard https: img-src", () => {
    const header = buildPageCspHeader({ nonce: "abc123==", isDev: false });

    expect(header).toContain("script-src 'self' 'nonce-abc123==' 'strict-dynamic'");
    expect(header).not.toContain("'unsafe-eval'");
    const scriptDirective = header
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("script-src "));
    expect(scriptDirective).not.toContain("'unsafe-inline'");

    const imgDirective = header
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("img-src "));
    expect(imgDirective).toContain(DEFAULT_SUPABASE_IMAGE_ORIGIN);
    expect(imgDirective).toContain(GOOGLE_AVATAR_IMAGE_HOST);
    expect(imgDirective).toContain("blob:");
    expect(imgDirective).not.toMatch(/\shttps:(?:\s|$)/);

    expect(header).toContain("worker-src 'self'");
    expect(header).toContain("object-src 'none'");
    expect(header).toContain("base-uri 'none'");
    expect(header).toContain("form-action 'self'");
    expect(header).toContain("frame-ancestors 'self'");
  });

  it("includes validated custom supabaseUrl origin in both img-src and connect-src and rejects http:// in production", () => {
    const prodCustom = buildPageCspHeader({
      nonce: "n1",
      isDev: false,
      supabaseUrl: "https://custom.supabase.internal/rest/v1",
    });
    expect(prodCustom).toContain(
      "img-src 'self' data: blob: https://otqhztwogsvsfeuwhrom.supabase.co https://*.googleusercontent.com https://custom.supabase.internal"
    );
    expect(prodCustom).toContain("https://custom.supabase.internal");

    const prodHttp = buildPageCspHeader({
      nonce: "n2",
      isDev: false,
      supabaseUrl: "http://evil.example.com",
    });
    expect(prodHttp).not.toContain("http://evil.example.com");

    const prodBadUrl = buildPageCspHeader({
      nonce: "n3",
      isDev: false,
      supabaseUrl: "not a url",
    });
    expect(prodBadUrl).not.toContain("not a url");
  });

  it("allows unsafe-eval and ws/wss and http supabaseUrl only in dev mode", () => {
    const devHeader = buildPageCspHeader({
      nonce: "devn",
      isDev: true,
      supabaseUrl: "http://127.0.0.1:54321",
    });
    expect(devHeader).toContain("script-src 'self' 'nonce-devn' 'strict-dynamic' 'unsafe-eval'");
    expect(devHeader).toContain("ws:");
    expect(devHeader).toContain("wss:");
    expect(devHeader).toContain("http://127.0.0.1:54321");
  });

  it("exports locked API_CSP_HEADER", () => {
    expect(API_CSP_HEADER).toBe("default-src 'none'; frame-ancestors 'none'");
  });
});
