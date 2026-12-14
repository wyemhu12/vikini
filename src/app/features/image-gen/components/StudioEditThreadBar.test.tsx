import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import type { StudioImageRecord } from "@/types/image-gen";
import { StudioEditThreadBar } from "./StudioEditThreadBar";

vi.mock("../../chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    t: (k: string) =>
      (
        ({
          studioThreadOriginal: "Original",
          studioThreadEditStep: "Edit #{step}",
          studioThreadBranch: "Branch {index}",
          studioContinueTurn: "Continue Thread",
        }) as Record<string, string>
      )[k] ?? k,
  }),
}));

function makeRecord(id: string): StudioImageRecord {
  return { id, url: `https://example.com/${id}.png`, prompt: `Prompt ${id}` };
}

describe("StudioEditThreadBar", () => {
  it("renders lineage breadcrumbs, child branches, and fires selection + continue toggle", () => {
    const img0 = makeRecord("img-0");
    const img1 = makeRecord("img-1");
    const img2 = makeRecord("img-2");
    const branch = makeRecord("img-2b");
    const onSelectThreadImage = vi.fn();
    const onToggleContinueEditTurn = vi.fn();

    render(
      <StudioEditThreadBar
        lineage={{
          chain: [
            { image: img0, depth: 0, isCurrent: false },
            { image: img1, depth: 1, isCurrent: false },
            { image: img2, depth: 2, isCurrent: true },
          ],
          childBranches: [branch],
        }}
        isEditMode={true}
        continueEditTurn={true}
        onToggleContinueEditTurn={onToggleContinueEditTurn}
        onSelectThreadImage={onSelectThreadImage}
      />
    );

    const edit2Btn = screen.getByRole("button", { name: "Edit #2" });
    expect(edit2Btn).toHaveAttribute("aria-current", "step");

    fireEvent.click(screen.getByRole("button", { name: "Original" }));
    expect(onSelectThreadImage).toHaveBeenCalledWith(img0);

    fireEvent.click(screen.getByRole("button", { name: "Branch 1" }));
    expect(onSelectThreadImage).toHaveBeenCalledWith(branch);

    const contBtn = screen.getByRole("button", { name: "Continue Thread" });
    expect(contBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(contBtn);
    expect(onToggleContinueEditTurn).toHaveBeenCalledOnce();
  });
});
