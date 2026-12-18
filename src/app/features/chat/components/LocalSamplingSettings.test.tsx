import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import LocalSamplingSettings from "./LocalSamplingSettings";

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    t: (key: string) => key,
  }),
}));

vi.mock("@/lib/features/chat/useStrataSampling", () => ({
  useStrataSampling: () => ({
    sampling: { mode: "default", temperature: 1, topP: 0.95, topK: 40 },
    selectMode: vi.fn(),
    updateCustomParam: vi.fn(),
    resetToDefault: vi.fn(),
  }),
}));

vi.mock("./hooks/useThinkingLevel", () => ({
  getEffectiveThinkingLevel: () => "minimal",
}));

describe("LocalSamplingSettings (TC-REM-m01)", () => {
  it("keeps aria-label and omits duplicate native title on button wrapped by ChatFeatureTooltip", () => {
    render(<LocalSamplingSettings currentModel="gemini-4-hydrogen" thinkingLevel="minimal" />);
    const trigger = screen.getByRole("button", { name: "localSamplingTitle" });
    expect(trigger.getAttribute("title")).toBeNull();
  });
});
