import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useLanguageStore } from "@/lib/store/languageStore";
import TermsPage from "./page";

const BANNED_STYLE =
  /(#[0-9a-fA-F]{3,8}\b|text-white|bg-white|bg-primary|text-muted-foreground|text-\[\d+px\])/;

describe("TermsPage (/terms — D10-F04)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
  });

  it("renders without a nested <main>, keeps single h1 -> h2 hierarchy, and uses Vikini 3.0 tokens", () => {
    const { container } = render(<TermsPage />);

    expect(container.querySelector("main")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText(/permanently deletes/i)).toBeInTheDocument();

    const classes = Array.from(container.querySelectorAll("*")).map(
      (el) => el.getAttribute("class") ?? ""
    );
    expect(classes.filter((c) => BANNED_STYLE.test(c))).toEqual([]);
  });

  it("switches between English and Vietnamese copy", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Terms of Service");

    fireEvent.click(screen.getByRole("button", { name: "Tiếng Việt" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Điều khoản Dịch vụ");
  });
});
