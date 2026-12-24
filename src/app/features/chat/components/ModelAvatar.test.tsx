// src/app/features/chat/components/ModelAvatar.test.tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { ModelAvatar } from "./ModelAvatar";

describe("ModelAvatar", () => {
  it("renders text 'AI' when modelName is undefined", () => {
    render(<ModelAvatar />);
    expect(screen.getByText("AI")).toBeDefined();
  });

  it("renders Gemini brand logo with multi-stop gradient", () => {
    const { container } = render(<ModelAvatar modelName="gemini-2.5-pro" />);
    const grad = container.querySelector("linearGradient");
    expect(grad).toBeDefined();
    expect(grad?.id).toContain("gemini-grad");
    const stops = container.querySelectorAll("stop");
    expect(stops.length).toBe(4);
  });

  it("renders Claude brand logo with terracotta gradient", () => {
    const { container } = render(<ModelAvatar modelName="claude-3-7-sonnet" />);
    const grad = container.querySelector("linearGradient");
    expect(grad).toBeDefined();
    expect(grad?.id).toContain("claude-grad");
  });

  it("renders DeepSeek brand logo with ocean cyan gradient", () => {
    const { container } = render(<ModelAvatar modelName="deepseek/deepseek-v4" />);
    const grad = container.querySelector("linearGradient");
    expect(grad).toBeDefined();
    expect(grad?.id).toContain("deepseek-grad");
  });

  it("renders OpenAI brand logo with emerald gradient", () => {
    const { container } = render(<ModelAvatar modelName="gpt-4o" />);
    const grad = container.querySelector("linearGradient");
    expect(grad).toBeDefined();
    expect(grad?.id).toContain("openai-grad");
  });

  it("renders Groq/Llama fast inference logo with flame gradient", () => {
    const { container } = render(<ModelAvatar modelName="groq/llama-3.3-70b" />);
    const grad = container.querySelector("linearGradient");
    expect(grad).toBeDefined();
    expect(grad?.id).toContain("fast-grad");
  });

  it("renders Generic AI Brain logo for unknown models", () => {
    const { container } = render(<ModelAvatar modelName="custom-unknown-model" />);
    const grad = container.querySelector("linearGradient");
    expect(grad).toBeDefined();
    expect(grad?.id).toContain("brain-grad");
  });

  it("ensures unique gradient IDs across multiple instances via React.useId()", () => {
    const { container } = render(
      <div>
        <ModelAvatar modelName="gemini-2.5-flash" />
        <ModelAvatar modelName="gemini-2.5-flash" />
      </div>
    );
    const grads = container.querySelectorAll("linearGradient");
    expect(grads.length).toBe(2);
    expect(grads[0].id).not.toBe(grads[1].id);
  });

  it("renders GLM/Z.ai brand logo with sapphire-to-cyan gradient", () => {
    const { container } = render(<ModelAvatar modelName="GLM 5.2" />);
    const grad = container.querySelector("linearGradient");
    expect(grad).toBeDefined();
    expect(grad?.id).toContain("glm-grad");
    const logo = container.querySelector('[data-testid="glm-logo"]');
    expect(logo).toBeDefined();
  });

  it("3D TC-03: provider logos are decorative (aria-hidden, no role=img)", () => {
    for (const modelName of [
      "gemini-3.8-flash",
      "claude-sonnet-4.5",
      "deepseek-v4-flash",
      "gpt-5",
      "groq/llama",
      "z-ai/glm-5.2",
      "deepseek-v4.1-flash-1214-uncensored-thinking",
      "deepseek-v4.1-flash-1017-uncensored-thinking",
      "glm-5.3-uncensored",
      "kimi-k3.1-pro-uncensored",
      "qwen4-35b-a3b-uncensored",
      "MiMo V2.6 Flash Uncensored (Thinking)",
      "Mistral Uncensored 1.2",
      "venice-uncensored-1-2",
      "unknown-model",
    ]) {
      const { container, unmount } = render(<ModelAvatar modelName={modelName} />);
      const svg = container.querySelector("svg");
      expect(svg, modelName).not.toBeNull();
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("focusable", "false");
      expect(svg).not.toHaveAttribute("role");
      expect(screen.queryAllByRole("img")).toHaveLength(0);
      unmount();
    }
  });

  it("renders dedicated Lucide Moon, Sparkles, and Zap icons for Kimi, Qwen, and MiMo OpenUncensored models", () => {
    const kimi = render(<ModelAvatar modelName="Kimi K3.1 Pro Uncensored" />);
    const kimiSvg = kimi.container.querySelector('[data-testid="kimi-logo"]');
    expect(kimiSvg).not.toBeNull();
    expect(kimiSvg).toHaveAttribute("aria-hidden", "true");
    expect(kimiSvg).toHaveAttribute("focusable", "false");
    kimi.unmount();

    const qwen = render(<ModelAvatar modelName="Qwen4 35B A3B Uncensored" />);
    const qwenSvg = qwen.container.querySelector('[data-testid="qwen-logo"]');
    expect(qwenSvg).not.toBeNull();
    expect(qwenSvg).toHaveAttribute("aria-hidden", "true");
    expect(qwenSvg).toHaveAttribute("focusable", "false");
    qwen.unmount();

    const mimo = render(<ModelAvatar modelName="MiMo V2.6 Flash Uncensored (Thinking)" />);
    const mimoSvg = mimo.container.querySelector('[data-testid="mimo-logo"]');
    expect(mimoSvg).not.toBeNull();
    expect(mimoSvg).toHaveAttribute("aria-hidden", "true");
    expect(mimoSvg).toHaveAttribute("focusable", "false");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    mimo.unmount();

    const mistral = render(<ModelAvatar modelName="Mistral Uncensored 1.2" />);
    const mistralSvg = mistral.container.querySelector('[data-testid="mistral-logo"]');
    expect(mistralSvg).not.toBeNull();
    expect(mistralSvg).toHaveAttribute("aria-hidden", "true");
    expect(mistralSvg).toHaveAttribute("focusable", "false");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    mistral.unmount();
  });
});
