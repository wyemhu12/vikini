import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatFeatureTooltip } from "./ChatFeatureTooltip";
import { translations } from "@/lib/utils/translations";

vi.mock("@/app/features/chat/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    t: (key: keyof typeof translations.en) => translations.en[key],
  }),
}));

describe("ChatFeatureTooltip", () => {
  it("TC-TIP-01: shows title, description, and example on hover/focus with zero '?' help icons", async () => {
    const user = userEvent.setup();
    render(
      <ChatFeatureTooltip id="webSearch">
        <button type="button">Web</button>
      </ChatFeatureTooltip>
    );

    expect(screen.queryByText("?")).toBeNull();

    const btn = screen.getByRole("button", { name: "Web" });
    await user.hover(btn);

    await waitFor(() => {
      const tooltip = screen.getByRole("tooltip");
      expect(tooltip).toHaveTextContent(translations.en.chatTipWebSearchTitle);
      expect(tooltip).toHaveTextContent(translations.en.chatTipWebSearchDesc);
      expect(tooltip).toHaveTextContent(translations.en.chatTipWebSearchEx);
    });
  });

  it("NP-07: suppresses tooltip when disabled={true}", async () => {
    const user = userEvent.setup();
    render(
      <ChatFeatureTooltip id="webSearch" disabled>
        <button type="button">Web</button>
      </ChatFeatureTooltip>
    );

    await user.hover(screen.getByRole("button", { name: "Web" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("TC-REM-M08 & NP-M08-1: toggles disabled bidirectionally with zero controlled/uncontrolled warnings", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const user = userEvent.setup();

    const { rerender } = render(
      <ChatFeatureTooltip id="webSearch" disabled={false}>
        <button type="button">Web</button>
      </ChatFeatureTooltip>
    );

    await user.hover(screen.getByRole("button", { name: "Web" }));
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeInTheDocument());

    rerender(
      <ChatFeatureTooltip id="webSearch" disabled={true}>
        <button type="button">Web</button>
      </ChatFeatureTooltip>
    );
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

    rerender(
      <ChatFeatureTooltip id="webSearch" disabled={false}>
        <button type="button">Web</button>
      </ChatFeatureTooltip>
    );
    expect(screen.queryByRole("tooltip")).toBeNull();

    const combinedLogs = [...errSpy.mock.calls, ...warnSpy.mock.calls].flat().join(" ");
    expect(combinedLogs).not.toMatch(/uncontrolled to controlled|controlled to uncontrolled/i);
    errSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
