import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { vi as viDict } from "@/lib/utils/translations/vi";
import { en as enDict } from "@/lib/utils/translations/en";
import { AssistantBubbleHeader } from "./AssistantBubbleHeader";

let currentLang: "vi" | "en" = "vi";

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: currentLang,
    t: (key: string) => {
      const dict = (currentLang === "vi" ? viDict : enDict) as Record<string, string>;
      return dict[key] ?? key;
    },
  }),
}));

describe("AssistantBubbleHeader", () => {
  beforeEach(() => {
    currentLang = "vi";
  });

  it("renders model label without AutoRoute badge when autoRoute is omitted", () => {
    render(
      <AssistantBubbleHeader
        isLoading={false}
        isStreaming={false}
        isStreamThinking={false}
        modelName="gemini-4-hydrogen"
        modelLabel="Gemini 4 Hydrogen"
      />
    );

    expect(screen.getByText("Gemini 4 Hydrogen")).toBeInTheDocument();
    expect(screen.queryByTestId("auto-route-badge")).not.toBeInTheDocument();
  });

  it("renders bilingual AutoRoute badge with tier and thinking tooltip in VI and EN", () => {
    const { rerender } = render(
      <AssistantBubbleHeader
        isLoading={false}
        isStreaming={true}
        isStreamThinking={false}
        modelName="gemini-4-neon"
        modelLabel="Gemini 4 Neon"
        autoRoute={{
          routedModel: "gemini-4-neon",
          originalModel: "gemini-3.5-flash-lite",
          thinkingLevel: "high",
          tier: "deep_reasoning",
          complexityScore: 2.6,
          confidence: 0.91,
        }}
      />
    );

    const badgeVi = screen.getByTestId("auto-route-badge");
    expect(badgeVi).toHaveTextContent("Auto · Suy luận sâu");
    expect(badgeVi).toHaveAttribute("title", "Định tuyến tự động: Suy luận sâu · Suy luận: high");

    currentLang = "en";
    rerender(
      <AssistantBubbleHeader
        isLoading={false}
        isStreaming={false}
        isStreamThinking={false}
        modelName="gemini-4-neon"
        modelLabel="Gemini 4 Neon"
        autoRoute={{
          routedModel: "gemini-4-neon",
          originalModel: "gemini-3.5-flash-lite",
          tier: "coding",
        }}
      />
    );

    const badgeEn = screen.getByTestId("auto-route-badge");
    expect(badgeEn).toHaveTextContent("Auto · Coding");
    expect(badgeEn).toHaveAttribute("title", "Auto-routed: Coding");
  });
});
