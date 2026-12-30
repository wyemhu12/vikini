import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

describe("Button primitive (TC-BTN-01..04)", () => {
  it("TC-BTN-01: renders native button with touch-target-44, direct children when not loading, and focus-visible ring", () => {
    render(<Button>Save</Button>);

    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn.tagName).toBe("BUTTON");
    expect(btn.className).toContain("touch-target-44");
    expect(btn.className).toContain("relative");
    expect(btn.className).toContain(
      "transition-[background-color,color,border-color,scale,filter]"
    );
    expect(btn.className).toContain(
      "motion-reduce:transition-[background-color,color,border-color,filter]"
    );
    expect(btn.className).toContain("focus-visible:ring-2");
    expect(btn.className).not.toContain("overflow-hidden");
    expect(btn).toBeEnabled();
    expect(btn).not.toHaveAttribute("aria-busy");
    expect(btn).not.toHaveAttribute("data-loading");
    expect(btn.querySelector("span")).toBeNull();
    expect(btn.querySelector("svg")).toBeNull();
  });

  it("TC-BTN-02: preserves accessible name and layout width via opacity-0 wrapper, sets disabled/aria-busy/data-loading, and blocks double-submit when loading", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Create Project
      </Button>
    );

    const btn = screen.getByRole("button", { name: "Create Project" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(btn).toHaveAttribute("data-loading", "");
    expect(btn.className).not.toContain("invisible");

    const labelWrapper = screen.getByText("Create Project");
    expect(labelWrapper.className).toContain("opacity-0");
    expect(labelWrapper.className).toContain("select-none");
    expect(labelWrapper.className).toContain("gap-[inherit]");
    expect(labelWrapper.className).not.toContain("invisible");

    const spinner = btn.querySelector("svg");
    expect(spinner).not.toBeNull();
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(spinner?.getAttribute("class")).toContain("animate-spin");
    expect(spinner?.getAttribute("class")).toContain("motion-reduce:animate-none");

    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(0);
  });

  it("TC-BTN-03: handles asChild safely while loading/disabled without Slot crash, blocks child/parent onClick, forces tabIndex=-1, and prevents caller prop overrides", () => {
    const parentFn = vi.fn();
    const childFn = vi.fn();

    render(
      <Button asChild loading onClick={parentFn} aria-busy={false}>
        <a href="/x" onClick={childFn} tabIndex={0}>
          Open
        </a>
      </Button>
    );

    const link = screen.getByText("Open");
    expect(link.tagName).toBe("A");
    expect(link).toHaveAttribute("aria-busy", "true");
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).toHaveAttribute("data-loading", "");
    expect(link).toHaveAttribute("tabindex", "-1");
    expect(link.className).toContain("pointer-events-none");
    expect(link.className).toContain("opacity-50");
    expect(link.querySelector("svg")).toBeNull();

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    const notCancelled = link.dispatchEvent(event);
    expect(notCancelled).toBe(false);
    expect(parentFn).toHaveBeenCalledTimes(0);
    expect(childFn).toHaveBeenCalledTimes(0);
  });

  it("TC-BTN-04: defines .touch-target-44 under @layer components with @media (pointer: coarse) 44x44px ::after hit area", () => {
    const cssPath = resolve(process.cwd(), "src/app/styles/themes/_shared/utilities.css");
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain("@layer components");
    expect(css).toContain(".touch-target-44");
    expect(css).toContain("@media (pointer: coarse)");
    expect(css).toContain(".touch-target-44::after");
    expect(css).toContain("min-width: 44px;");
    expect(css).toContain("min-height: 44px;");
  });
});
