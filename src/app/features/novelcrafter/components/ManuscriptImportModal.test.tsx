// /app/features/novelcrafter/components/ManuscriptImportModal.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { toast } from "@/lib/store/toastStore";
import ManuscriptImportModal from "./ManuscriptImportModal";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe("ManuscriptImportModal (Phase 8A)", () => {
  it("parses uploaded markdown file, previews auto-split chapters, and submits selected mode", async () => {
    const onConfirmImport = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <ManuscriptImportModal isOpen={true} onClose={onClose} onConfirmImport={onConfirmImport} />
    );

    const fileInput = screen.getByLabelText(
      "novelcrafterImportManuscriptDropzone"
    ) as HTMLInputElement;
    const mdContent = "# Truyện Test\n\n## Chương 1\nNội dung một.\n\n## Chương 2\nNội dung hai.";
    const file = new File([mdContent], "truyen-test.md", { type: "text/markdown" });
    Object.defineProperty(file, "text", { value: async () => mdContent });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByDisplayValue("Truyện Test")).toBeInTheDocument();
      expect(screen.getByText("Chương 1")).toBeInTheDocument();
      expect(screen.getByText("Chương 2")).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "novelcrafterImportManuscriptModeReplace" })
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "novelcrafterImportManuscriptReplaceWarning"
    );

    fireEvent.click(screen.getByText("Chương 2"));
    fireEvent.click(screen.getByRole("button", { name: /novelcrafterImportManuscriptSubmitBtn/ }));

    await waitFor(() => {
      expect(onConfirmImport).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: "replace",
          storyTitle: "Truyện Test",
          chapters: [expect.objectContaining({ title: "Chương 1" })],
        })
      );
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("shows toast.error and does not call toast.success or onClose when onConfirmImport rejects", async () => {
    vi.mocked(toast.error).mockClear();
    vi.mocked(toast.success).mockClear();
    const onConfirmImport = vi.fn().mockRejectedValue(new Error("import failed"));
    const onClose = vi.fn();

    render(
      <ManuscriptImportModal isOpen={true} onClose={onClose} onConfirmImport={onConfirmImport} />
    );

    const fileInput = screen.getByLabelText(
      "novelcrafterImportManuscriptDropzone"
    ) as HTMLInputElement;
    const mdContent = "# Truyện Lỗi\n\n## Chương 1\nNội dung.";
    const file = new File([mdContent], "truyen-loi.md", { type: "text/markdown" });
    Object.defineProperty(file, "text", { value: async () => mdContent });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText("Chương 1")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /novelcrafterImportManuscriptSubmitBtn/ }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("novelcrafterImportManuscriptErrorFailed");
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
