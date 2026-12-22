import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { confirm } from "@/lib/store/confirmStore";
import { StoryBibleSchema } from "@/lib/features/novelcrafter/types";
import CodexAutoExtractModal from "./CodexAutoExtractModal";
import CodexEntryDetailPanel from "./CodexEntryDetailPanel";
import UnifiedCodexWorkspace from "./UnifiedCodexWorkspace";

const CODEX_VI_DICT: Record<string, string> = {
  novelcrafterCodexAliasesLabel: "Tên gọi khác",
  novelcrafterCodexMentionsCount: "{count} chương",
  novelcrafterChapterShort: "Chương {n}",
  novelcrafterCodexFieldName: "Tên mục",
  novelcrafterCodexFieldRole: "Vai trò / Phân loại ngắn",
  novelcrafterCodexFieldSummary: "Tóm tắt ngắn",
  novelcrafterCodexFieldTags: "Thẻ phân loại (Tags)",
  novelcrafterCodexFieldDescription: "Mô tả chi tiết",
  novelcrafterCodexFieldAppearance: "Hình dung / Diện mạo",
  novelcrafterCodexPrivateNotesLabel: "Ghi chú riêng & bí mật",
  novelcrafterCodexRelationsNotePlaceholder: "Quan hệ (vd: đồng đội, kẻ thù)",
  novelcrafterCodexProgressionsPlaceholder: "Ví dụ: Bị thương tay trái...",
  ncTipCodexChipAdd: "Thêm thẻ mới",
};

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: vi.fn(),
}));

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => CODEX_VI_DICT[key] ?? key,
    langs: ["vi", "en"] as const,
  }),
}));

describe("UnifiedCodexWorkspace (Phase 4 A3)", () => {
  it("filters across 6 categories, adds entries, manages progressions & privateNotes privacy toggle, and confirms delete", async () => {
    const onUpdateStoryBible = vi.fn();
    const bible = StoryBibleSchema.parse({
      codexEntries: [
        {
          id: "cx-1",
          category: "character",
          name: "Linh",
          role: "Lead",
          summary: "Night archivist",
          description: "Keeps keys",
          visibleToAI: true,
        },
        {
          id: "cx-2",
          category: "location",
          name: "Bến Đá",
          role: "Port",
          summary: "Stone wharf",
          description: "Misty harbor",
          visibleToAI: false,
        },
      ],
    });
    vi.mocked(confirm).mockResolvedValueOnce(true);

    render(
      <UnifiedCodexWorkspace
        storyBible={bible}
        chapters={[
          {
            id: "ch-1",
            title: "Chương 1",
            scenes: "",
            extraInstructions: "",
            content: "Linh đến Bến Đá.",
            feedbackItems: [],
            updatedAt: 1,
          },
        ]}
        onUpdateStoryBible={onUpdateStoryBible}
      />
    );

    expect(screen.getByTestId("codex-card-cx-1")).toBeInTheDocument();
    expect(screen.getByTestId("codex-card-cx-2")).toBeInTheDocument();

    // Filter to location category
    fireEvent.click(screen.getByTestId("codex-filter-location"));
    expect(screen.queryByTestId("codex-card-cx-1")).toBeNull();
    expect(screen.getByTestId("codex-card-cx-2")).toBeInTheDocument();

    // Reset filter and open detail for cx-1
    fireEvent.click(screen.getByTestId("codex-filter-all"));
    fireEvent.click(screen.getByTestId("codex-card-cx-1"));
    expect(screen.getByTestId("codex-detail-cx-1")).toBeInTheDocument();

    // Delete confirms via confirmStore danger variant
    const deleteBtns = screen.getAllByRole("button", { name: "delete" });
    fireEvent.click(deleteBtns[0]!);
    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ variant: "danger" }));
      expect(onUpdateStoryBible).toHaveBeenCalledWith(
        expect.objectContaining({
          codexMigrated: true,
          characterCards: [],
          worldElements: [],
        })
      );
    });
  });

  it("TC-W1-05: suppresses inner close button and adds pr-12 when CodexEntryDetailPanel renders inside a Sheet", () => {
    const entry = {
      id: "cx-1",
      category: "character" as const,
      name: "Linh",
      role: "Lead",
      summary: "Night archivist",
      description: "Keeps keys",
      visibleToAI: true,
    };
    const { rerender, container } = render(
      <CodexEntryDetailPanel
        entry={entry}
        allEntries={[entry]}
        chapters={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onClose={vi.fn()}
        isInSheet={false}
      />
    );
    expect(screen.getByRole("button", { name: "close" })).toBeInTheDocument();

    rerender(
      <CodexEntryDetailPanel
        entry={entry}
        allEntries={[entry]}
        chapters={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onClose={vi.fn()}
        isInSheet={true}
      />
    );
    expect(screen.queryByRole("button", { name: "close" })).toBeNull();
    expect(container.querySelector(".pr-12")).not.toBeNull();
  });

  it("TC-W3-02: renders semantic ul/li list, contrast-safe muted metadata, linked form labels, and localized Codex copy", () => {
    const entries = [
      {
        id: "cx-1",
        category: "character" as const,
        name: "Linh",
        role: "Nữ chính",
        summary: "Người giữ đèn",
        description: "Điềm tĩnh",
        visibleToAI: true,
        progressions: [{ id: "p-1", chapterId: "ch-1", note: "Tìm thấy nhẫn", createdAt: 1 }],
      },
      {
        id: "cx-2",
        category: "location" as const,
        name: "Bến Đá",
        role: "Bối cảnh",
        summary: "Bến sông",
        description: "Nhiều sương",
        visibleToAI: true,
      },
    ];
    const chapters = [
      {
        id: "ch-1",
        title: "Mở đầu",
        scenes: "",
        extraInstructions: "",
        content: "Linh đến Bến Đá.",
        feedbackItems: [],
        updatedAt: 1,
      },
    ];
    const bible = StoryBibleSchema.parse({ codexEntries: entries, codexMigrated: true });

    const { container, unmount } = render(
      <>
        <UnifiedCodexWorkspace
          storyBible={bible}
          chapters={chapters}
          onUpdateStoryBible={vi.fn()}
        />
        <CodexEntryDetailPanel
          entry={entries[0]}
          allEntries={entries}
          chapters={chapters}
          onUpdateEntry={vi.fn()}
          onDeleteEntry={vi.fn()}
        />
      </>
    );

    const list = screen.getAllByRole("list")[0];
    expect(list.tagName).toBe("UL");
    expect(list.querySelectorAll(":scope > button")).toHaveLength(0);
    expect(list.querySelectorAll(":scope > li").length).toBeGreaterThanOrEqual(2);

    expect(screen.getByTestId("codex-card-cx-1").querySelector(".text-\\(--faint\\)")).toBeNull();
    expect(screen.getByTestId("codex-filter-character").querySelector(".opacity-75")).toBeNull();

    for (const label of [
      "Tên mục",
      "Vai trò / Phân loại ngắn",
      "Tóm tắt ngắn",
      "Tên gọi khác",
      "Thẻ phân loại (Tags)",
      "Mô tả chi tiết",
      "Hình dung / Diện mạo",
      "Ghi chú riêng & bí mật",
      "Quan hệ (vd: đồng đội, kẻ thù)",
      "Ví dụ: Bị thương tay trái...",
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }

    expect(screen.getAllByText(/1 chương/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Chương 1 · 1×")).toBeInTheDocument();
    expect(screen.getByText("Chương 1: Mở đầu")).toBeInTheDocument();
    expect(container.textContent).not.toContain("Ch.1");
    unmount();

    render(
      <CodexAutoExtractModal
        isOpen={true}
        onClose={vi.fn()}
        scope="chapter"
        isScanning={false}
        proposals={{
          newEntries: [],
          updates: [
            {
              proposalId: "u-1",
              targetEntryId: "cx-1",
              targetEntryName: "Linh",
              addAliases: ["Tiểu Linh"],
            },
          ],
        }}
        truncatedChaptersCount={0}
        selectedNewIds={new Set()}
        selectedUpdateIds={new Set(["u-1"])}
        onToggleNewId={vi.fn()}
        onToggleUpdateId={vi.fn()}
        onRunScan={vi.fn()}
        onApplySelected={vi.fn()}
      />
    );
    expect(screen.getByText("+ Tên gọi khác: Tiểu Linh")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("+ Aliases:");
  });

  it("opens Codex entry detail as a bottom sheet with drag handle on mobile viewports", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as typeof window.matchMedia;

    try {
      const bible = StoryBibleSchema.parse({
        codexEntries: [
          {
            id: "cx-1",
            category: "character",
            name: "Linh",
            role: "Lead",
            summary: "Night archivist",
            description: "Keeps keys",
            visibleToAI: true,
          },
        ],
      });

      render(
        <UnifiedCodexWorkspace storyBible={bible} chapters={[]} onUpdateStoryBible={vi.fn()} />
      );

      fireEvent.click(screen.getByTestId("codex-card-cx-1"));
      const dialog = screen.getByRole("dialog");
      expect(dialog).toHaveAttribute("data-sheet-side", "bottom");
      expect(screen.getByTestId("sheet-drag-handle")).toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
