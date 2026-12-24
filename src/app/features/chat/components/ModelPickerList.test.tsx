import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";
import ModelPickerList from "./ModelPickerList";
import { useLanguageStore } from "@/lib/store/languageStore";
import { useRecentModelsStore } from "@/lib/store/recentModelsStore";
import { MODEL_IDS } from "@/lib/utils/constants";

function renderList(props: Partial<React.ComponentProps<typeof ModelPickerList>> = {}) {
  const onSelect = vi.fn();
  const utils = render(
    <ModelPickerList
      currentModelId="gemini-3.5-flash-lite"
      isModelAllowed={() => true}
      isLocalVisible={false}
      localStatus="disabled"
      onSelect={onSelect}
      {...props}
    />
  );
  return { onSelect, ...utils };
}

const modelRows = () => screen.getAllByRole("row").filter((r) => r.hasAttribute("data-index"));

const modelNames = () =>
  modelRows().map((r) => r.querySelector("span.text-sm.font-medium")?.textContent ?? "");

describe("ModelPickerList (TC-DM-04, NP-09)", () => {
  beforeEach(() => {
    useLanguageStore.setState({ language: "vi" });
    useRecentModelsStore.setState({ recentModelIds: [] });
  });

  it("TC-07: search + arrow keys + Enter select the highlighted result", () => {
    const { onSelect } = renderList();
    const search = screen.getByRole("combobox", { name: "Tìm model" });
    expect(search).toHaveAttribute("aria-haspopup", "grid");
    fireEvent.change(search, { target: { value: "gemini" } });

    const names = modelNames();
    expect(names.length).toBeGreaterThan(1);
    expect(names.every((n) => n.toLowerCase().includes("gemini"))).toBe(true);

    const rows = modelRows();
    expect(rows[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(modelRows()[1]).toHaveAttribute("aria-selected", "true");
    expect(modelRows()[0]).toHaveAttribute("aria-selected", "false");

    fireEvent.keyDown(search, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toMatch(/^gemini/);
  });

  it("TC-08 & NP-09: locked models put aria-disabled on left gridcell, hide Star button, and block selection", () => {
    const onSetDefaultModel = vi.fn();
    const { onSelect } = renderList({
      isModelAllowed: (id) => !id.startsWith("claude"),
      onSetDefaultModel,
    });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "claude" } });

    const row = modelRows()[0];
    expect(row).not.toHaveAttribute("aria-disabled");
    const cells = within(row).getAllByRole("gridcell");
    expect(cells[0]).toHaveAttribute("aria-disabled", "true");
    expect(within(cells[0]).getByText("Cần nâng hạng")).toBeInTheDocument();
    expect(within(row).queryByRole("button")).toBeNull();

    fireEvent.click(cells[0]);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("TC-09: filter buttons expose aria-pressed and narrow the list", () => {
    renderList();
    const reasoning = screen.getByRole("button", { name: "Suy luận" });
    fireEvent.click(reasoning);
    expect(reasoning).toHaveAttribute("aria-pressed", "true");
    for (const name of ["Tất cả", "Nhanh", "Miễn phí"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.queryByRole("button", { name: "Máy cục bộ" })).toBeNull();
    expect(modelNames()).not.toContain("Gemini 3.5 Flash-Lite");
  });

  it("shows the recent group first and renders empty status outside role=grid when nothing matches", () => {
    useRecentModelsStore.setState({ recentModelIds: ["gemini-4-hydrogen"] });
    renderList();
    const headers = screen.getAllByRole("columnheader");
    expect(headers[0]).toHaveTextContent("Gần đây");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzzz-none" } });
    expect(screen.queryByRole("grid")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Không tìm thấy model phù hợp");
  });

  it("TC-MC-06: renders all brand groups including Kimi, Qwen & MiMo, Free/Paid badges, Default badge, context labels, and Free filter", () => {
    renderList({ effectiveDefaultModelId: MODEL_IDS.GROQ_GPT_OSS_120B });
    const headers = screen.getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toEqual([
      "Gemini",
      "Claude",
      "DeepSeek",
      "Kimi",
      "Qwen",
      "MiMo",
      "Mistral",
      "Grok",
      "GLM",
      "Groq",
    ]);

    const grid = screen.getByRole("grid");
    expect(within(grid).getAllByText("Trả phí").length).toBeGreaterThan(0);
    expect(within(grid).getAllByText("Miễn phí")).toHaveLength(1);
    expect(within(grid).getByText("Mặc định")).toBeInTheDocument();
    expect(within(grid).getAllByText("1M ngữ cảnh").length).toBeGreaterThan(0);
    expect(within(grid).getByText("128K ngữ cảnh")).toBeInTheDocument();
    expect(within(grid).getByText("131K ngữ cảnh")).toBeInTheDocument();

    const firstRow = modelRows()[0];
    const descEl = firstRow.querySelector("p");
    expect(descEl?.className).toContain("line-clamp-2");

    fireEvent.click(screen.getByRole("button", { name: "Miễn phí" }));
    expect(modelNames()).toEqual(["GPT-OSS 120B"]);
  });

  it("TC-DM-04 & NP-09: Star button sets/removes default without selecting or closing picker and keeps WAI-ARIA 1.2 grid invariants", () => {
    const onSetDefaultModel = vi.fn();
    const onClose = vi.fn();
    const { onSelect, container } = renderList({
      defaultModelId: MODEL_IDS.GLM_53_UNCENSORED,
      effectiveDefaultModelId: MODEL_IDS.GLM_53_UNCENSORED,
      onSetDefaultModel,
      onClose,
    });

    // Verify 4 axe-core 4.11.1 WAI-ARIA grid invariants
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    const rowgroups = screen.getAllByRole("rowgroup");
    for (const rg of rowgroups) {
      expect(rg).not.toHaveAttribute("aria-label");
    }
    for (const row of modelRows()) {
      expect(row).not.toHaveAttribute("aria-disabled");
    }
    for (const colHeader of screen.getAllByRole("columnheader")) {
      expect(colHeader).toHaveAttribute("aria-colspan", "2");
    }

    // Active default model Star button toggles off (null)
    const removeStar = screen.getByRole("button", {
      name: "Gỡ mặc định: GLM 5.3 Uncensored",
    });
    expect(removeStar).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(removeStar);
    expect(onSetDefaultModel).toHaveBeenCalledWith(null);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    // Non-default model Star button sets that model as default
    const setStar = screen.getByRole("button", {
      name: "Đặt làm mặc định: Kimi K3.1 Pro Uncensored",
    });
    expect(setStar).toHaveAttribute("aria-pressed", "false");
    fireEvent.keyDown(setStar, { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(setStar);
    expect(onSetDefaultModel).toHaveBeenCalledWith(MODEL_IDS.KIMI_K31_PRO_UNCENSORED);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("TC-CMP-03 & NP-07: renders footer comparison button when onOpenComparison is provided, keeps keyboard isolation and WAI-ARIA 1.2 grid invariants", () => {
    const onOpenComparison = vi.fn();
    const { onSelect, container, rerender } = renderList({ onOpenComparison });

    const compareBtn = screen.getByRole("button", { name: "So sánh & Bảng giá" });
    expect(compareBtn).toBeInTheDocument();
    expect(compareBtn.tagName).toBe("BUTTON");
    expect(compareBtn).toHaveAttribute("type", "button");

    // Enter key on the footer button must NOT select an active row in the grid (NP-07)
    fireEvent.keyDown(compareBtn, { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();

    // Click calls onOpenComparison once without selecting a row
    fireEvent.click(compareBtn);
    expect(onOpenComparison).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();

    // WAI-ARIA 1.2 Grid invariants preserved
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(screen.getByRole("grid")).toBeInTheDocument();

    // When onOpenComparison is omitted, button does not render
    rerender(
      <ModelPickerList
        currentModelId="gemini-3.5-flash-lite"
        isModelAllowed={() => true}
        isLocalVisible={false}
        localStatus="disabled"
        onSelect={onSelect}
      />
    );
    expect(screen.queryByRole("button", { name: "So sánh & Bảng giá" })).toBeNull();
  });
});
