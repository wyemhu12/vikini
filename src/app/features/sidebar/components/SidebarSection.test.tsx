// /app/features/sidebar/components/SidebarSection.test.tsx
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarSection } from "./SidebarSection";

describe("SidebarSection (A6-06, TC-W3-14)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("hydrates expanded state from localStorage inside useEffect and persists toggles safely", () => {
    localStorage.setItem("sidebar-section-projects", "false");

    render(
      <SidebarSection label="Projects" storageKey="projects" defaultExpanded={true}>
        <div>Project list body</div>
      </SidebarSection>
    );

    const toggleBtn = screen.getByRole("button", { name: /Projects/i });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(localStorage.getItem("sidebar-section-projects")).toBe("true");
  });

  it("survives SecurityError when localStorage.getItem or setItem throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });

    render(
      <SidebarSection label="Chats" storageKey="chats" defaultExpanded={true}>
        <div>Chat items</div>
      </SidebarSection>
    );

    const toggleBtn = screen.getByRole("button", { name: /Chats/i });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
  });
});
