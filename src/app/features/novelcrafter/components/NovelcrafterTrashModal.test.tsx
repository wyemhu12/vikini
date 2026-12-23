import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TrashItemSummary } from "@/lib/features/novelcrafter/trashSchemas";
import { vi as viTranslations } from "@/lib/utils/translations/vi";
import NovelcrafterTrashModal from "./NovelcrafterTrashModal";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: keyof typeof viTranslations) => viTranslations[key] ?? key,
    langs: ["vi", "en"] as const,
  }),
}));

const SAMPLE_ITEMS: TrashItemSummary[] = [
  {
    id: "t-1",
    itemType: "chapter",
    originalItemId: "ch-2",
    itemSubtype: "Hồi 1",
    title: "Chương 2: Đêm mưa",
    preview: "Ánh đèn hắt lên con phố cũ.",
    wordCount: 1200,
    deletedAt: "2026-12-23T00:00:00Z",
    expiresAt: "2027-01-22T00:00:00Z",
    remainingDays: 29,
  },
  {
    id: "t-2",
    itemType: "codex",
    originalItemId: "c-1",
    itemSubtype: "character",
    title: "Trần Minh",
    preview: "Thám tử trầm tính.",
    wordCount: 0,
    deletedAt: "2026-12-23T00:00:00Z",
    expiresAt: "2027-01-22T00:00:00Z",
    remainingDays: 30,
  },
];

describe("NovelcrafterTrashModal (Phase 8B)", () => {
  it("renders loading, error with retry, empty, and loaded states with filter and actions", () => {
    const onRetry = vi.fn();
    const onRestore = vi.fn();
    const onPermanentDelete = vi.fn();
    const onEmptyTrash = vi.fn();

    const { rerender } = render(
      <NovelcrafterTrashModal
        open
        onOpenChange={vi.fn()}
        items={[]}
        loading
        error={null}
        busyItemId={null}
        isEmptying={false}
        onRetry={onRetry}
        onRestore={onRestore}
        onPermanentDelete={onPermanentDelete}
        onEmptyTrash={onEmptyTrash}
      />
    );
    expect(screen.getByTestId("nc-trash-loading")).toBeInTheDocument();

    rerender(
      <NovelcrafterTrashModal
        open
        onOpenChange={vi.fn()}
        items={[]}
        loading={false}
        error="Không thể tải thùng rác"
        busyItemId={null}
        isEmptying={false}
        onRetry={onRetry}
        onRestore={onRestore}
        onPermanentDelete={onPermanentDelete}
        onEmptyTrash={onEmptyTrash}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: viTranslations.novelcrafterRetryLoad }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <NovelcrafterTrashModal
        open
        onOpenChange={vi.fn()}
        items={[]}
        loading={false}
        error={null}
        busyItemId={null}
        isEmptying={false}
        onRetry={onRetry}
        onRestore={onRestore}
        onPermanentDelete={onPermanentDelete}
        onEmptyTrash={onEmptyTrash}
      />
    );
    expect(screen.getByTestId("nc-trash-empty")).toBeInTheDocument();

    rerender(
      <NovelcrafterTrashModal
        open
        onOpenChange={vi.fn()}
        items={SAMPLE_ITEMS}
        loading={false}
        error={null}
        busyItemId={null}
        isEmptying={false}
        onRetry={onRetry}
        onRestore={onRestore}
        onPermanentDelete={onPermanentDelete}
        onEmptyTrash={onEmptyTrash}
      />
    );

    expect(screen.getByText("Chương 2: Đêm mưa")).toBeInTheDocument();
    expect(screen.getByText("Trần Minh")).toBeInTheDocument();

    // Filter Codex only
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(viTranslations.novelcrafterTrashFilterCodex) })
    );
    expect(screen.queryByText("Chương 2: Đêm mưa")).not.toBeInTheDocument();
    expect(screen.getByText("Trần Minh")).toBeInTheDocument();

    // Restore & Delete & Empty callbacks
    fireEvent.click(
      screen.getByRole("button", { name: viTranslations.novelcrafterTrashRestoreBtn })
    );
    expect(onRestore).toHaveBeenCalledWith("t-2");

    fireEvent.click(
      screen.getByRole("button", {
        name: `${viTranslations.novelcrafterTrashDeleteBtn}: Trần Minh`,
      })
    );
    expect(onPermanentDelete).toHaveBeenCalledWith("t-2");

    fireEvent.click(screen.getByRole("button", { name: viTranslations.novelcrafterTrashEmptyBtn }));
    expect(onEmptyTrash).toHaveBeenCalledTimes(1);
  });
});
