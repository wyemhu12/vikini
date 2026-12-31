import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useLanguageStore } from "@/lib/store/languageStore";
import PrivacyPage from "./page";

const BANNED_STYLE =
  /(#[0-9a-fA-F]{3,8}\b|text-white|bg-white|bg-primary|text-muted-foreground|text-\[\d+px\])/;

describe("PrivacyPage (/privacy — D10-F04)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
  });

  it("renders without a nested <main>, exposes single h1 and h2 sections, and discloses all 8 sub-processors & retention rules", () => {
    const { container } = render(<PrivacyPage />);

    // MainLayout.tsx already wraps children in <main id="main">
    expect(container.querySelector("main")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThanOrEqual(6);

    for (const provider of [
      /Google Gemini/i,
      /Anthropic/i,
      /Groq/i,
      /OpenRouter/i,
      /OpenUncensored/i,
      /Venice AI/i,
      /Supabase/i,
      /Upstash Redis/i,
    ]) {
      expect(screen.getByText(provider)).toBeInTheDocument();
    }

    expect(screen.getByText(/AES-256-GCM/i)).toBeInTheDocument();
    expect(screen.getByText(/30d/i)).toBeInTheDocument();
    expect(screen.getByText(/48h/i)).toBeInTheDocument();
    expect(screen.getByText(/3600s/i)).toBeInTheDocument();

    const classes = Array.from(container.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(classes.filter((c) => BANNED_STYLE.test(c))).toEqual([]);
  });

  it("switches between English and Vietnamese copy", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Privacy Policy");

    fireEvent.click(screen.getByRole("button", { name: "Tiếng Việt" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Chính sách Quyền riêng tư"
    );
  });
});
