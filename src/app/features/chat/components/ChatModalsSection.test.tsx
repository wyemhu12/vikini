import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ChatModalsSection from "./ChatModalsSection";
import { useLanguageStore } from "@/lib/store/languageStore";

vi.mock("@/components/features/projects/ProjectSettingsModal", () => ({
  ProjectSettingsModal: () => null,
}));

vi.mock("@/app/components/EditImagePromptModal", () => ({
  default: () => null,
}));

function buildBaseProps() {
  return {
    showRenameModal: false,
    closeRenameModal: vi.fn(),
    renameValue: "",
    setRenameValue: vi.fn(),
    confirmRename: vi.fn(),
    showDeleteMessageModal: false,
    closeDeleteMessageModal: vi.fn(),
    confirmDeleteMessage: vi.fn(),
    showEditImageModal: false,
    closeEditImageModal: vi.fn(),
    editingImagePrompt: "",
    confirmImageEdit: vi.fn(),
    selectedProjectId: null,
    showProjectSettingsModal: false,
    closeProjectSettingsModal: vi.fn(),
    onCreateProjectChat: vi.fn().mockResolvedValue(undefined),
    onSelectChat: vi.fn(),
  };
}

describe("ChatModalsSection (TC-P5-08)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "en" });
  });

  afterEach(() => {
    useLanguageStore.setState({ language: "en" });
    vi.restoreAllMocks();
  });

  it("renders Rename Modal with localized English labels via useLanguage (no t prop), disables Rename when blank, links hint, and blocks Enter", () => {
    const props = {
      ...buildBaseProps(),
      showRenameModal: true,
      renameValue: "   ",
    };

    render(<ChatModalsSection {...props} />);

    expect(screen.getByRole("heading", { name: "Rename chat" })).toBeInTheDocument();
    const input = screen.getByPlaceholderText("Rename chat");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();

    const renameBtn = screen.getByRole("button", { name: "Rename" });
    expect(renameBtn).toBeDisabled();
    const hintId = renameBtn.getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    expect(document.getElementById(hintId as string)).toHaveTextContent(
      "Enter a new name to rename this conversation."
    );

    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.confirmRename).not.toHaveBeenCalled();
  });

  it("enables Rename and invokes confirmRename when renameValue is non-empty in Vietnamese", () => {
    useLanguageStore.setState({ language: "vi" });
    const props = {
      ...buildBaseProps(),
      showRenameModal: true,
      renameValue: "Cuộc trò chuyện mới",
    };

    render(<ChatModalsSection {...props} />);

    expect(screen.getByRole("heading", { name: "Đổi tên cuộc trò chuyện" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hủy" })).toBeInTheDocument();

    const renameBtn = screen.getByRole("button", { name: "Đổi tên" });
    expect(renameBtn).toBeEnabled();
    expect(renameBtn).not.toHaveAttribute("aria-describedby");
    fireEvent.click(renameBtn);
    expect(props.confirmRename).toHaveBeenCalledTimes(1);
  });

  it("renders Delete Message Modal localized in English and Vietnamese via useLanguage", () => {
    const enProps = {
      ...buildBaseProps(),
      showDeleteMessageModal: true,
    };

    const { rerender } = render(<ChatModalsSection {...enProps} />);

    expect(screen.getByRole("heading", { name: "Delete Conversation" })).toBeInTheDocument();
    expect(
      screen.getByText("Are you sure you want to delete this conversation?")
    ).toBeInTheDocument();
    const enDeleteBtn = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(enDeleteBtn);
    expect(enProps.confirmDeleteMessage).toHaveBeenCalledTimes(1);

    useLanguageStore.setState({ language: "vi" });
    rerender(<ChatModalsSection {...enProps} />);

    expect(screen.getByRole("heading", { name: "Xóa cuộc trò chuyện" })).toBeInTheDocument();
    expect(screen.getByText("Xóa cuộc trò chuyện này?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hủy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Xóa" })).toBeInTheDocument();
  });
});
