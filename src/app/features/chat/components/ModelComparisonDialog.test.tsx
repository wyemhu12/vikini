import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MODEL_IDS } from "@/lib/utils/constants";
import { useLanguageStore } from "@/lib/store/languageStore";
import ModelComparisonDialog from "./ModelComparisonDialog";

function renderDialog(props: Partial<React.ComponentProps<typeof ModelComparisonDialog>> = {}) {
  const onOpenChange = vi.fn();
  const onSelectModel = vi.fn();
  const utils = render(
    <ModelComparisonDialog
      open={true}
      onOpenChange={onOpenChange}
      currentModelId={MODEL_IDS.GEMINI_4_NEON}
      isModelAllowed={() => true}
      isLocalVisible={false}
      localStatus="disabled"
      onSelectModel={onSelectModel}
      {...props}
    />
  );
  return { onOpenChange, onSelectModel, ...utils };
}

describe("ModelComparisonDialog (TC-CMP-05, NP-06, NP-10)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "vi" });
  });

  it("TC-CMP-05 & NP-10: renders layout override classes, verified 2026 pricing, tiered Haiku note, starting-rate prefix, Groq limits, and zero uppercase classes", () => {
    renderDialog();

    const dialog = screen.getByRole("dialog", { name: "Bảng giá & So sánh Model" });
    expect(dialog).toBeInTheDocument();
    expect(dialog.className).toContain("flex");
    expect(dialog.className).toContain("flex-col");
    expect(dialog.className).toContain("max-w-6xl");
    expect(dialog.className).toContain("p-0");
    expect(dialog.className).toContain("overflow-hidden");
    expect(dialog.innerHTML).not.toMatch(/\buppercase\b/);

    // Verify 14 cloud models shown when isLocalVisible is false
    expect(screen.getByText("Đang hiển thị 14/14 model")).toBeInTheDocument();

    // Spot check pricing details inside Desktop table rows
    const table = screen.getByRole("table");
    const haikuRow = table.querySelector(`tr[data-model-id="${MODEL_IDS.CLAUDE_HAIKU_55}"]`)!;
    expect(haikuRow).not.toBeNull();
    expect(within(haikuRow as HTMLElement).getByText("$0.10")).toBeInTheDocument();
    expect(within(haikuRow as HTMLElement).getByText("$0.50")).toBeInTheDocument();
    expect(
      within(haikuRow as HTMLElement).getByText(/>100K ngữ cảnh: \$0\.50 in \/ \$2\.50 out/i)
    ).toBeInTheDocument();

    const qwenRow = table.querySelector(
      `tr[data-model-id="${MODEL_IDS.QWEN4_35B_A3B_UNCENSORED}"]`
    )!;
    expect(within(qwenRow as HTMLElement).getByText("$0.024")).toBeInTheDocument();

    const kimiRow = table.querySelector(
      `tr[data-model-id="${MODEL_IDS.KIMI_K31_PRO_UNCENSORED}"]`
    )!;
    expect(within(kimiRow as HTMLElement).getByText("Từ $1.50")).toBeInTheDocument();

    const mimoRow = table.querySelector(
      `tr[data-model-id="${MODEL_IDS.MIMO_V26_FLASH_UNCENSORED}"]`
    )!;
    expect(mimoRow).not.toBeNull();
    expect(within(mimoRow as HTMLElement).getByText("Từ $0.462")).toBeInTheDocument();
    expect(within(mimoRow as HTMLElement).getByText("Từ $1.50")).toBeInTheDocument();
    expect(within(mimoRow as HTMLElement).getByText("Từ $0.15")).toBeInTheDocument();

    const mistralRow = table.querySelector(
      `tr[data-model-id="${MODEL_IDS.VENICE_MISTRAL_UNCENSORED_1_2}"]`
    )!;
    expect(mistralRow).not.toBeNull();
    expect(within(mistralRow as HTMLElement).getByText("$0.20")).toBeInTheDocument();
    expect(within(mistralRow as HTMLElement).getByText("$0.90")).toBeInTheDocument();

    const groqRow = table.querySelector(`tr[data-model-id="${MODEL_IDS.GROQ_GPT_OSS_120B}"]`)!;
    expect(within(groqRow as HTMLElement).getByText(/30 RPM · 1K RPD/i)).toBeInTheDocument();

    // Active model button is disabled and shows "Đang dùng"
    const neonRow = table.querySelector(`tr[data-model-id="${MODEL_IDS.GEMINI_4_NEON}"]`)!;
    const activeBtn = within(neonRow as HTMLElement).getByRole("button", {
      name: "Đang dùng: Gemini 4 Neon",
    });
    expect(activeBtn).toBeDisabled();
  });

  it("TC-CMP-05: supports capability filters, search, sort order, empty state reset, and direct model selection", () => {
    const { onSelectModel, onOpenChange } = renderDialog();

    // Filter by Vision (9 models)
    const visionBtn = screen.getByRole("button", { name: "Hỗ trợ ảnh" });
    fireEvent.click(visionBtn);
    expect(visionBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Đang hiển thị 9/14 model")).toBeInTheDocument();

    // Sort by Input price ascending -> Claude 5.5 Haiku ($0.10) becomes first row
    const sortSelect = screen.getByRole("combobox", { name: "Sắp xếp" });
    fireEvent.change(sortSelect, { target: { value: "input-asc" } });
    const rows = Array.from(screen.getByRole("table").querySelectorAll("tbody tr"));
    expect(rows[0]).toHaveAttribute("data-model-id", MODEL_IDS.CLAUDE_HAIKU_55);

    // Search unmatched -> shows EmptyState with reset button
    const searchInput = screen.getByRole("textbox", {
      name: "Tìm theo tên model, hãng hoặc tác vụ...",
    });
    fireEvent.change(searchInput, { target: { value: "zzz-not-found" } });
    expect(screen.getByText("Không có model phù hợp")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    expect(screen.getByText("Đang hiển thị 14/14 model")).toBeInTheDocument();

    // Select a different allowed model -> invokes onSelectModel & closes dialog
    const table = screen.getByRole("table");
    const hydrogenRow = table.querySelector(`tr[data-model-id="${MODEL_IDS.GEMINI_4_HYDROGEN}"]`)!;
    fireEvent.click(
      within(hydrogenRow as HTMLElement).getByRole("button", { name: "Chọn: Gemini 4 Hydrogen" })
    );
    expect(onSelectModel).toHaveBeenCalledWith(MODEL_IDS.GEMINI_4_HYDROGEN);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("NP-06: blocks selection for locked models and offline strata-local models", () => {
    const { onSelectModel, onOpenChange } = renderDialog({
      isModelAllowed: (id) => id !== MODEL_IDS.CLAUDE_SONNET_55,
      isLocalVisible: true,
      localStatus: "offline",
    });

    const table = screen.getByRole("table");
    const sonnetRow = table.querySelector(`tr[data-model-id="${MODEL_IDS.CLAUDE_SONNET_55}"]`)!;
    const lockedBtn = within(sonnetRow as HTMLElement).getByRole("button", {
      name: "Cần nâng hạng: Claude 5.5 Sonnet",
    });
    expect(lockedBtn).toBeDisabled();
    fireEvent.click(lockedBtn);

    const localRow = table.querySelector(`tr[data-model-id="${MODEL_IDS.STRATA_LOCAL}"]`)!;
    const offlineBtn = within(localRow as HTMLElement).getByRole("button", {
      name: /Máy cục bộ đang tắt/i,
    });
    expect(offlineBtn).toBeDisabled();
    fireEvent.click(offlineBtn);

    expect(onSelectModel).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("renders full English translations when language is 'en'", () => {
    useLanguageStore.setState({ language: "en" });
    renderDialog();

    expect(screen.getByRole("dialog", { name: "Model Pricing & Comparison" })).toBeInTheDocument();
    expect(screen.getByText("Showing 14/14 models")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vision" })).toBeInTheDocument();
  });
});
