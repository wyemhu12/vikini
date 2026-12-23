import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ChatImageModelSelector } from "./ChatImageModelSelector";

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    t: (key: string) => {
      const dict: Record<string, string> = {
        chatImageModelSelectLabel: "Chọn model tạo ảnh",
        imageModelDescLustifyV8: "photorealistic / uncensored",
        imageModelDescChroma: "general / uncensored",
        studioLockedProAdminOnlyReason: "Chỉ dành cho hạng Pro hoặc Admin",
        studioLockedNb3Reason: "Cần Pro hoặc Gemini BYOK",
      };
      return dict[key] ?? key;
    },
  }),
}));

describe("ChatImageModelSelector", () => {
  it("keeps Lustify v8 and Chroma locked for basic user with Gemini BYOK while unlocking NB3", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <ChatImageModelSelector
        value="gemini-nano-banana-3"
        onChange={onChange}
        accessCtx={{ rank: "basic", hasByokKey: true }}
      />
    );

    await user.click(screen.getByRole("button", { name: "Chọn model tạo ảnh" }));

    expect(screen.getByText("photorealistic / uncensored")).toBeInTheDocument();
    expect(screen.getByText("general / uncensored")).toBeInTheDocument();

    const lustifyBtn = screen.getByRole("button", { name: /Lustify v8/i });
    const chromaBtn = screen.getByRole("button", { name: /Chroma/i });
    const nb3Btn = screen.getByRole("button", { name: /Nano Banana 3/i });

    expect(lustifyBtn).toBeDisabled();
    expect(chromaBtn).toBeDisabled();
    expect(nb3Btn).toBeEnabled();

    await user.click(lustifyBtn);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("allows pro user without BYOK to select Lustify v8 and Chroma", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <ChatImageModelSelector
        value="gemini-nano-banana-2.1"
        onChange={onChange}
        accessCtx={{ rank: "pro", hasByokKey: false }}
      />
    );

    await user.click(screen.getByRole("button", { name: "Chọn model tạo ảnh" }));

    const chromaBtn = screen.getByRole("button", { name: /Chroma/i });
    expect(chromaBtn).toBeEnabled();
    await user.click(chromaBtn);

    expect(onChange).toHaveBeenCalledWith("chroma");
  });
});
