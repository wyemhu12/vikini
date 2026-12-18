// /app/features/personas/components/PersonaPreview.test.tsx
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { vi as viDict } from "@/lib/utils/translations/vi";
import PersonaPreview, { type PersonaForUI } from "./PersonaPreview";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => (viDict as Record<string, string>)[key] ?? key,
  }),
}));

describe("PersonaPreview", () => {
  const fullPersona: PersonaForUI = {
    id: "persona-1",
    name: "Biên tập viên",
    description: "Chuyên rà soát nhịp truyện",
    tone: "professional",
    useEmojis: true,
    useHeadersLists: false,
    userContext: "Đang viết tiểu thuyết trinh thám.",
    customInstructions: "Giữ nhận xét ngắn gọn, đi thẳng vào chi tiết.",
    icon: "pen-tool",
    color: "#10b981",
  };

  it("TC-M4-02: renders semantic <p> captions with zero bare <label> elements when all fields including userContext are present", () => {
    const { container } = render(<PersonaPreview persona={fullPersona} />);

    expect(container.querySelectorAll("label")).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 2, name: "Biên tập viên" })).toBeInTheDocument();
    expect(screen.getByText("Chuyên rà soát nhịp truyện")).toBeInTheDocument();
    expect(screen.getByText("Đang viết tiểu thuyết trinh thám.")).toBeInTheDocument();
    expect(
      screen.getByText("Giữ nhận xét ngắn gọn, đi thẳng vào chi tiết.")
    ).toBeInTheDocument();

    const captions = [
      screen.getByText(viDict.personaDescription),
      screen.getByText(viDict.personaTone),
      screen.getByText(viDict.personaUserContext),
      screen.getByText(viDict.personaCustomInstructions),
    ];
    for (const caption of captions) {
      expect(caption.tagName).toBe("P");
      expect(caption.className).toContain("text-xs");
      expect(caption.className).toContain("font-semibold");
      expect(caption.className).toContain("text-(--muted)");
    }
  });

  it("TC-M4-02: renders fallback text when optional fields are empty and keeps zero <label> tags", () => {
    const { container } = render(
      <PersonaPreview
        persona={{
          ...fullPersona,
          description: "",
          userContext: "",
          customInstructions: "",
        }}
      />
    );

    expect(container.querySelectorAll("label")).toHaveLength(0);
    expect(screen.getByText(viDict.noDescription)).toBeInTheDocument();
    expect(screen.getByText(viDict.noCustomInstructions)).toBeInTheDocument();
    expect(screen.queryByText(viDict.personaUserContext)).toBeNull();
  });

  it("TC-M4-02: renders empty DOM when persona is null", () => {
    const { container } = render(<PersonaPreview persona={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
