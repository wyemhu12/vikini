// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { translations } from "@/lib/utils/translations";

let currentLang: "vi" | "en" = "vi";

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: currentLang,
    t: (key: string) => (translations[currentLang] as Record<string, string>)[key] ?? key,
  }),
}));

import StreamErrorBanner, { resolveStreamErrorMessage } from "./StreamErrorBanner";

describe("StreamErrorBanner OpenUncensored errors (TC-OU-05, NP-06)", () => {
  it("NP-06: displays bilingual OpenUncensored 402 credits error without mentioning OpenRouter", () => {
    currentLang = "vi";
    const { rerender } = render(
      <StreamErrorBanner
        error={{
          code: "OPENUNCENSORED_INSUFFICIENT_CREDITS",
          status: 402,
          message: "Raw message",
        }}
        onDismiss={vi.fn()}
      />
    );

    const alertVi = screen.getByRole("alert");
    expect(alertVi.textContent).toContain("OpenUncensored");
    expect(alertVi.textContent?.toLowerCase()).not.toContain("openrouter");

    currentLang = "en";
    rerender(
      <StreamErrorBanner
        error={{
          code: "OPENUNCENSORED_INSUFFICIENT_CREDITS",
          status: 402,
          message: "Raw message",
        }}
        onDismiss={vi.fn()}
      />
    );

    const alertEn = screen.getByRole("alert");
    expect(alertEn.textContent).toContain("OpenUncensored credit balance");
    expect(alertEn.textContent?.toLowerCase()).not.toContain("openrouter");
  });

  it("renders rate limit title and Retry-After countdown for OPENUNCENSORED_RATE_LIMIT", () => {
    currentLang = "en";
    render(
      <StreamErrorBanner
        error={{
          code: "OPENUNCENSORED_RATE_LIMIT",
          status: 429,
          isRateLimit: true,
          retryAfter: 18,
          message: "Rate limited",
        }}
        onDismiss={vi.fn()}
      />
    );

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(translations.en.rateLimitTitle);
    expect(alert.textContent).toContain("(Retry in 18s)");
  });

  it("maps OPENUNCENSORED_UNAVAILABLE cleanly in both languages", () => {
    const viMsg = resolveStreamErrorMessage(
      { code: "OPENUNCENSORED_UNAVAILABLE", status: 503, message: "503" },
      (k) => (translations.vi as Record<string, string>)[k] ?? k
    );
    const enMsg = resolveStreamErrorMessage(
      { code: "OPENUNCENSORED_UNAVAILABLE", status: 503, message: "503" },
      (k) => (translations.en as Record<string, string>)[k] ?? k
    );

    expect(viMsg).toBe(translations.vi.openUncensoredUnavailable);
    expect(enMsg).toBe(translations.en.openUncensoredUnavailable);
  });

  it("TC-VN-13: maps VENICE_INSUFFICIENT_CREDITS, VENICE_RATE_LIMIT, and VENICE_UNAVAILABLE cleanly in VI/EN", () => {
    currentLang = "vi";
    render(
      <StreamErrorBanner
        error={{
          code: "VENICE_INSUFFICIENT_CREDITS",
          status: 402,
          message: "Raw Venice error",
        }}
        onDismiss={vi.fn()}
      />
    );
    expect(screen.getByRole("alert").textContent).toContain(
      translations.vi.veniceInsufficientCredits
    );

    const viRate = resolveStreamErrorMessage(
      { code: "VENICE_RATE_LIMIT", status: 429, isRateLimit: true, retryAfter: 12, message: "429" },
      (k) => (translations.vi as Record<string, string>)[k] ?? k
    );
    const enRate = resolveStreamErrorMessage(
      { code: "VENICE_RATE_LIMIT", status: 429, isRateLimit: true, retryAfter: 12, message: "429" },
      (k) => (translations.en as Record<string, string>)[k] ?? k
    );
    expect(viRate).toBe(translations.vi.veniceRateLimit);
    expect(enRate).toBe(translations.en.veniceRateLimit);

    const viUnavail = resolveStreamErrorMessage(
      { code: "VENICE_UNAVAILABLE", status: 503, message: "503" },
      (k) => (translations.vi as Record<string, string>)[k] ?? k
    );
    const enUnavail = resolveStreamErrorMessage(
      { code: "VENICE_UNAVAILABLE", status: 503, message: "503" },
      (k) => (translations.en as Record<string, string>)[k] ?? k
    );
    expect(viUnavail).toBe(translations.vi.veniceUnavailable);
    expect(enUnavail).toBe(translations.en.veniceUnavailable);
  });
});
