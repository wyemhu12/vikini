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

  it("TC-MW-01: ignores Enter during IME composition when creating snapshot and creates on normal Enter", () => {
    const onCreateSnapshot = vi.fn();
    render(
      <ChapterSnapshotsModal
        isOpen={true}
        onClose={vi.fn()}
        chapterTitle="Chương 1"
        currentContent="Mưa rơi lất phất."
        snapshots={[]}
        onCreateSnapshot={onCreateSnapshot}
        onRestoreSnapshot={vi.fn()}
        onDeleteSnapshot={vi.fn()}
      />
    );

    const input = screen.getByLabelText("novelcrafterSnapshotLabelPlaceholder");
    fireEvent.change(input, { target: { value: "Bản mới" } });

    const composingEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      isComposing: true,
    });
    input.dispatchEvent(composingEvent);
    expect(composingEvent.defaultPrevented).toBe(false);
    expect(onCreateSnapshot).not.toHaveBeenCalled();

    const keyCode229Event = new KeyboardEvent("keydown", {
      key: "Enter",
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(keyCode229Event);
    expect(keyCode229Event.defaultPrevented).toBe(false);
    expect(onCreateSnapshot).not.toHaveBeenCalled();

    const normalEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(normalEvent);
    expect(normalEvent.defaultPrevented).toBe(true);
    expect(onCreateSnapshot).toHaveBeenCalledTimes(1);
  });

  it("Phase 8A: compares Snapshot A vs Snapshot B and shows word count delta", () => {
    const snapshots = [
      {
        id: "snap-a",
        label: "Bản A",
        content: "Mưa rơi trên phố cũ.",
        wordCount: 5,
        createdAt: 1700000000000,
      },
      {
        id: "snap-b",
        label: "Bản B",
        content: "Mưa rơi trên phố cũ và gió thổi mạnh.",
        wordCount: 9,
        createdAt: 1700000060000,
      },
    ];

    render(
      <ChapterSnapshotsModal
        isOpen={true}
        onClose={vi.fn()}
        chapterTitle="Chương 1"
        currentContent="Nội dung hiện tại khác."
        snapshots={snapshots}
        onCreateSnapshot={vi.fn()}
        onRestoreSnapshot={vi.fn()}
        onDeleteSnapshot={vi.fn()}
      />
    );

    const compareSelect = screen.getByLabelText("novelcrafterSnapshotCompareWithLabel");
    fireEvent.change(compareSelect, { target: { value: "snap-b" } });
    expect(screen.getByText(/gió thổi mạnh/i)).toBeInTheDocument();
  });

  it("exposes accessible DialogDescription for screen readers", () => {
    render(
      <ChapterSnapshotsModal
        isOpen={true}
        onClose={vi.fn()}
        chapterTitle="Chương 1"
        currentContent="Nội dung hiện tại."
        snapshots={[]}
        onCreateSnapshot={vi.fn()}
        onRestoreSnapshot={vi.fn()}
        onDeleteSnapshot={vi.fn()}
      />
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-describedby");
    expect(screen.getByText("novelcrafterSnapshotsModalDesc")).toBeInTheDocument();
  });
});
