// /app/features/gems/components/GemEditor.test.tsx
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GemEditor from "./GemEditor";
import { useGemStore } from "../stores/useGemStore";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) =>
      ({
        premadeGems: "Gems có sẵn",
        readOnly: "Chỉ đọc",
        createGem: "Tạo Gem",
        editGem: "Sửa Gem",
        selectModel: "Chọn Model",
        saveGem: "Lưu Gem",
        gemName: "Tên Gem",
        selectIcon: "Chọn biểu tượng",
        gemDescription: "Mô tả",
        gemInstructions: "Hướng dẫn",
        gemPlaceholderName: "Ví dụ: Trợ lý lập trình",
        gemPlaceholderDesc: "Mô tả ngắn",
        gemPlaceholderInst: "Chỉ dẫn...",
      })[key] ?? key,
  }),
}));

vi.mock("@/components/ui/IconPicker", () => ({
  default: ({ id, value }: { id?: string; value: string }) => (
    <button id={id} type="button" data-testid="icon-picker">
      {value}
    </button>
  ),
}));

describe("GemEditor (A6-02, A6-05, A6-08)", () => {
  beforeEach(() => {
    useGemStore.setState({ hasDirtyEditor: false });
  });

  it("TC-W3-11 / TC-W3-13: binds labels via htmlFor, adds type='button' + focus-visible:ring-2, localizes readOnly, and resets hasDirtyEditor on unmount", () => {
    const editableGem = {
      id: "gem-1",
      name: "Coder",
      description: "Code helper",
      instructions: "Help with code",
      icon: "Sparkles",
      color: "#6366f1",
      isPremade: false,
    };

    const { rerender, unmount } = render(<GemEditor gem={editableGem} onSave={vi.fn()} />);

    const saveBtn = screen.getByRole("button", { name: "Lưu Gem" });
    expect(saveBtn).toHaveAttribute("type", "button");
    expect(saveBtn.className).toContain("focus-visible:ring-2");

    const nameInput = screen.getByLabelText("Tên Gem");
    expect(screen.getByLabelText("Chọn biểu tượng")).toBeInTheDocument();
    expect(screen.getByLabelText("Mô tả")).toBeInTheDocument();
    expect(screen.getByLabelText("Hướng dẫn")).toBeInTheDocument();

    fireEvent.change(nameInput, { target: { value: "Coder v2" } });
    expect(useGemStore.getState().hasDirtyEditor).toBe(true);

    // Premade read-only title uses localized t("readOnly")
    rerender(<GemEditor gem={{ ...editableGem, isPremade: true }} onSave={vi.fn()} />);
    expect(screen.getByText("Gems có sẵn (Chỉ đọc)")).toBeInTheDocument();

    unmount();
    expect(useGemStore.getState().hasDirtyEditor).toBe(false);
  });
});
