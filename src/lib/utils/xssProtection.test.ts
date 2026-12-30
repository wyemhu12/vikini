// Test file for xssProtection.ts
import { describe, it, expect, vi } from "vitest";
import {
  isValidUrl,
  isValidImageUrl,
  isAllowedMarkdownImageUrl,
  sanitizeUrl,
  sanitizeImageUrl,
  openSafeExternalUrl,
} from "./xssProtection";

describe("XSS Protection", () => {
  describe("isValidUrl", () => {
    it("should return true for valid HTTPS URLs", () => {
      expect(isValidUrl("https://example.com")).toBe(true);
      expect(isValidUrl("https://example.com/path?query=1")).toBe(true);
      expect(isValidUrl("https://sub.domain.example.com")).toBe(true);
    });

    it("should return true for valid HTTP URLs", () => {
      expect(isValidUrl("http://example.com")).toBe(true);
      expect(isValidUrl("http://localhost:3000")).toBe(true);
    });

    it("should return false for javascript: protocol (XSS attack)", () => {
      expect(isValidUrl("javascript:alert(1)")).toBe(false);
      expect(isValidUrl("javascript:alert('XSS')")).toBe(false);
      expect(isValidUrl("JAVASCRIPT:alert(1)")).toBe(false);
    });

    it("should return false for data: protocol", () => {
      expect(isValidUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    });

    it("should return false for vbscript: protocol", () => {
      expect(isValidUrl("vbscript:msgbox('XSS')")).toBe(false);
    });

    it("should return false for file: protocol", () => {
      expect(isValidUrl("file:///etc/passwd")).toBe(false);
    });

    it("should return false for empty or invalid inputs", () => {
      expect(isValidUrl("")).toBe(false);
      expect(isValidUrl("   ")).toBe(false);
      expect(isValidUrl(null)).toBe(false);
      expect(isValidUrl(undefined)).toBe(false);
      expect(isValidUrl(123)).toBe(false);
      expect(isValidUrl({})).toBe(false);
    });

    it("should return false for malformed URLs", () => {
      expect(isValidUrl("not-a-url")).toBe(false);
      expect(isValidUrl("//example.com")).toBe(false);
    });
  });

  describe("isValidImageUrl", () => {
    it("should return true for valid HTTPS image URLs", () => {
      expect(isValidImageUrl("https://example.com/image.png")).toBe(true);
      expect(isValidImageUrl("https://cdn.example.com/photo.jpg")).toBe(true);
    });

    it("should return true for valid HTTP image URLs", () => {
      expect(isValidImageUrl("http://example.com/image.gif")).toBe(true);
    });

    it("should return true for data: URLs (base64 images)", () => {
      expect(isValidImageUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
      expect(isValidImageUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg=")).toBe(true);
      expect(isValidImageUrl("data:image/webp;base64,UklGRh4=")).toBe(true);
      expect(isValidImageUrl("data:image/gif;base64,R0lGODlh")).toBe(true);
      expect(isValidImageUrl("data:image/avif;base64,AAAAIGZ0eXBhdmlm")).toBe(true);
    });

    it("should reject dangerous data:text/html and data:image/svg+xml payloads (TC-W1-06)", () => {
      expect(isValidImageUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
      expect(isValidImageUrl("data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==")).toBe(
        false
      );
      expect(
        isValidImageUrl("data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+")
      ).toBe(false);
      expect(isValidImageUrl("data:image/svg+xml,<svg onload=alert(1)>")).toBe(false);
      // Stryker-discovered regex anchor probes (missing ^ and missing $)
      expect(isValidImageUrl("data:text/html,data:image/png;base64,iVBORw0KGgo=")).toBe(false);
      expect(isValidImageUrl("data:image/png;base64,iVBORw0KGgo=<script>alert(1)</script>")).toBe(
        false
      );
      expect(isValidImageUrl("data:image/png;base64,!!!")).toBe(false);
    });

    it("should return false for javascript: protocol (XSS attack)", () => {
      expect(isValidImageUrl("javascript:alert(1)")).toBe(false);
      expect(isValidImageUrl("JAVASCRIPT:alert('XSS')")).toBe(false);
    });

    it("should return false for vbscript: protocol", () => {
      expect(isValidImageUrl("vbscript:msgbox('XSS')")).toBe(false);
    });

    it("should return false for empty or invalid inputs", () => {
      expect(isValidImageUrl("")).toBe(false);
      expect(isValidImageUrl("   ")).toBe(false);
      expect(isValidImageUrl(null)).toBe(false);
      expect(isValidImageUrl(undefined)).toBe(false);
    });
  });

  describe("isAllowedMarkdownImageUrl (D2-F03 / NP-09)", () => {
    it("allows safe relative paths, raster base64 data URIs, Supabase origin, and extraOrigins", () => {
      expect(isAllowedMarkdownImageUrl("/features/demo.png")).toBe(true);
      expect(isAllowedMarkdownImageUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
      expect(
        isAllowedMarkdownImageUrl(
          "https://otqhztwogsvsfeuwhrom.supabase.co/storage/v1/object/sign/a.png"
        )
      ).toBe(true);
      expect(
        isAllowedMarkdownImageUrl("https://custom.supabase.internal/img.png", [
          "https://custom.supabase.internal",
        ])
      ).toBe(true);
    });

    it("blocks arbitrary third-party hosts, protocol-relative, backslash bypass, svg, javascript, and control chars", () => {
      expect(isAllowedMarkdownImageUrl("https://attacker.example/px?d=secret")).toBe(false);
      expect(isAllowedMarkdownImageUrl("//evil.com/a.png")).toBe(false);
      expect(isAllowedMarkdownImageUrl("/\\attacker.com/px?d=secret")).toBe(false);
      expect(isAllowedMarkdownImageUrl("/%5Cattacker.com/px?d=secret")).toBe(false);
      expect(isAllowedMarkdownImageUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false);
      expect(isAllowedMarkdownImageUrl("javascript:alert(1)")).toBe(false);
      expect(isAllowedMarkdownImageUrl("/features/ok.png\x00.exe")).toBe(false);
    });
  });

  describe("sanitizeUrl", () => {
    it("should return the URL for valid URLs", () => {
      expect(sanitizeUrl("https://example.com")).toBe("https://example.com");
      expect(sanitizeUrl("  https://example.com/trim  ")).toBe("https://example.com/trim");
      expect(sanitizeUrl("http://localhost:3000")).toBe("http://localhost:3000");
    });

    it("should return # for javascript: protocol", () => {
      expect(sanitizeUrl("javascript:alert(1)")).toBe("#");
    });

    it("should return # for invalid URLs", () => {
      expect(sanitizeUrl("")).toBe("#");
      expect(sanitizeUrl(null)).toBe("#");
      expect(sanitizeUrl("not-a-url")).toBe("#");
    });

    it("should return custom fallback when provided", () => {
      expect(sanitizeUrl("javascript:alert(1)", "/")).toBe("/");
      expect(sanitizeUrl("", "about:blank")).toBe("about:blank");
    });
  });

  describe("sanitizeImageUrl", () => {
    it("should return the URL for valid image URLs", () => {
      expect(sanitizeImageUrl("https://example.com/img.png")).toBe("https://example.com/img.png");
      expect(sanitizeImageUrl("  https://example.com/img.png  ")).toBe(
        "https://example.com/img.png"
      );
      expect(sanitizeImageUrl("data:image/png;base64,abc")).toBe("data:image/png;base64,abc");
      expect(sanitizeImageUrl("  data:image/avif;base64,abc  ")).toBe("data:image/avif;base64,abc");
    });

    it("should return empty string for javascript: protocol", () => {
      expect(sanitizeImageUrl("javascript:alert(1)")).toBe("");
    });

    it("should return empty string for invalid URLs", () => {
      expect(sanitizeImageUrl("")).toBe("");
      expect(sanitizeImageUrl(null)).toBe("");
    });

    it("should return custom fallback when provided", () => {
      expect(sanitizeImageUrl("javascript:alert(1)", "/placeholder.png")).toBe("/placeholder.png");
    });
  });

  describe("openSafeExternalUrl", () => {
    it("opens valid https URLs with noopener,noreferrer and returns true", () => {
      const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
      expect(openSafeExternalUrl("https://example.com/image.png")).toBe(true);
      expect(openSpy).toHaveBeenCalledWith(
        "https://example.com/image.png",
        "_blank",
        "noopener,noreferrer"
      );
      openSpy.mockRestore();
    });

    it("blocks javascript: and data: URLs without calling window.open (TC-W1-06)", () => {
      const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
      expect(openSafeExternalUrl("javascript:alert(1)")).toBe(false);
      expect(openSafeExternalUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
      expect(openSafeExternalUrl("  https://example.com/trimmed  ")).toBe(true);
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(openSpy).toHaveBeenCalledWith(
        "https://example.com/trimmed",
        "_blank",
        "noopener,noreferrer"
      );
      openSpy.mockRestore();
    });

    it("returns false safely when window is undefined (SSR)", () => {
      const originalWindow = globalThis.window;
      vi.stubGlobal("window", undefined);
      expect(openSafeExternalUrl("https://example.com")).toBe(false);
      vi.stubGlobal("window", originalWindow);
    });
  });
});
