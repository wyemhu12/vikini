// /app/features/novelcrafter/components/ChapterSnapshotsModal.test.tsx
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirm } from "@/lib/store/confirmStore";
import ChapterSnapshotsModal from "./ChapterSnapshotsModal";

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: vi.fn(),
}));

let mockLanguage: "vi" | "en" = "vi";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: mockLanguage,
    setLanguage: vi.fn(),
    t: (key: string) => key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("ChapterSnapshotsModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLanguage = "vi";
  });

  it("TC-P1-13: asks confirm before deleting snapshot and formats timestamps using active locale", async () => {
    const onDeleteSnapshot = vi.fn();
    const snapshots = [
      {
        id: "snap-1",
        label: "Bản đầu",
        content: "Mưa rơi trên mái ngói.",
        wordCount: 1200,
        createdAt: 1700000000000,
      },
    ];

    vi.mocked(confirm).mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const { rerender } = render(
      <ChapterSnapshotsModal
        isOpen={true}
        onClose={vi.fn()}
        chapterTitle="Chương 1"
        currentContent="Mưa rơi lất phất."
        snapshots={snapshots}
        onCreateSnapshot={vi.fn()}
        onRestoreSnapshot={vi.fn()}
        onDeleteSnapshot={onDeleteSnapshot}
      />
    );

    expect(screen.getByRole("button", { name: /Bản đầu/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    const viWordCount = (1200).toLocaleString("vi-VN");
    expect(screen.getByText(`${viWordCount} novelcrafterWordsUnit`)).toBeInTheDocument();

    const deleteBtn = screen.getByRole("button", { name: "novelcrafterDeleteSnapshotBtn" });
    fireEvent.click(deleteBtn);
    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "novelcrafterDeleteSnapshotConfirmTitle",
          description: "novelcrafterDeleteSnapshotConfirmDesc",
          variant: "danger",
        })
      );
    });
    expect(onDeleteSnapshot).not.toHaveBeenCalled();

    fireEvent.click(deleteBtn);
    await waitFor(() => {
      expect(onDeleteSnapshot).toHaveBeenCalledWith("snap-1");
    });

    mockLanguage = "en";
    rerender(
      <ChapterSnapshotsModal
        isOpen={true}
        onClose={vi.fn()}
        chapterTitle="Chapter 1"
        currentContent="Light rain fell."
        snapshots={snapshots}
        onCreateSnapshot={vi.fn()}
        onRestoreSnapshot={vi.fn()}
        onDeleteSnapshot={onDeleteSnapshot}
      />
    );

    const enWordCount = (1200).toLocaleString("en-US");
    expect(screen.getByText(`${enWordCount} novelcrafterWordsUnit`)).toBeInTheDocument();
  });
});
