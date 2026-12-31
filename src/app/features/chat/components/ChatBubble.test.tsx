// src/app/features/chat/components/ChatBubble.test.tsx
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import ChatBubble, { type ChatMessage } from "./ChatBubble";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

// Mock next/dynamic
vi.mock("next/dynamic", () => ({
  default: () => {
    return function DynamicComponent() {
      return null;
    };
  },
}));

// Mock useLanguage
vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        me: "ME",
        cancel: "Cancel",
        save: "Save",
        copy: "Copy",
        copied: "Copied",
        edit: "Edit",
        regenerate: "Regenerate",
        delete: "Delete",
        stopSpeaking: "Stop",
        readAloud: "Read aloud",
        thinkingProcess: "Thinking Process",
        thinkingNoResponseContent:
          "Response only contains thinking deliberation without answer content. Please click Regenerate.",
        thinkingNoResponseAlert:
          "The model finished thinking deliberation without producing answer content.",
        thinkingExhaustedNotice:
          "Reasoning process reached token length limit before generating answer content.",
        regenerateWithLowerThinking: "Regenerate with lower thinking",
        aiIsTyping: "AI is typing...",
        describeCopyFailed: "Failed to copy to clipboard",
      };
      return dict[key] || key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

describe("ChatBubble", () => {
  describe("User message rendering", () => {
    const userMsg: ChatMessage = {
      id: "msg-user-1",
      role: "user",
      content: "Hello from the user!",
    };

    it("TC-02: renders user message content without a user avatar", () => {
      render(<ChatBubble message={userMsg} />);

      expect(screen.getByText("Hello from the user!")).toBeInTheDocument();
      expect(screen.queryByText("ME")).toBeNull();
    });

    it("renders edit button for user message", () => {
      const onEdit = vi.fn();
      render(<ChatBubble message={userMsg} onEdit={onEdit} />);

      const editBtn = screen.getByRole("button", { name: /edit/i });
      expect(editBtn).toBeInTheDocument();
    });

    it("TC-02: user bubble uses the raised surface token and no dead classes", () => {
      const { container } = render(<ChatBubble message={userMsg} />);

      const bubbleDiv = container.querySelector(".rounded-2xl");
      expect(bubbleDiv).toBeInTheDocument();
      expect(bubbleDiv).toHaveClass("bg-(--raised)", "px-4", "py-2.5", "text-(--text)");
      expect(bubbleDiv).not.toHaveClass("bg-(--accent)");

      // Verify no dead token classes
      expect(bubbleDiv?.className).not.toContain("bg-(--primary)");
      expect(bubbleDiv?.className).not.toContain("text-(--surface)");
    });

    it("TC-UB-01/TC-UB-03/TC-UB-05/NP-1: constrains long unbroken URLs inside min-w-0/max-w-full flex hierarchy without w-full or px-1 conflict", () => {
      const longUrlMsg: ChatMessage = {
        id: "msg-user-long-url",
        role: "user",
        content:
          "https://www.amazon.com/ANYCUBIC-3D-Printer-Resin-Photopolymer/dp/B07G3663HD/ref=sr_1_1_sspa?dib=eyJ2IjoiMSJ9.sxx4Cn5bQdXqiRmt46-ks34CVvOekf3IRbf8ZgTOPSIXZHKvqcYjn1akgajzZA3GZ6p4qW_hm5GIU_wKpU-pRLwdpN9LqzdnsEV2KWI-W85kRhbHstJIoeiZU__nRO0sY97PRIuGZ0LsNgxw5EOk&sr=8-1",
      };

      const { container } = render(<ChatBubble message={longUrlMsg} />);

      const root = container.firstChild as HTMLElement;
      const capWrapper = root.firstChild as HTMLElement;
      const stackWrapper = capWrapper.firstChild as HTMLElement;
      const bubbleDiv = container.querySelector(".rounded-2xl") as HTMLElement;
      const contentWrapper = bubbleDiv.firstChild as HTMLElement;
      const textSpan = screen.getByText(longUrlMsg.content);

      expect(capWrapper).toHaveClass("min-w-0", "items-end", "max-w-[85%]");
      expect(stackWrapper).toHaveClass("min-w-0", "items-end", "max-w-full");
      expect(bubbleDiv).toHaveClass("min-w-0", "max-w-full", "bg-(--raised)", "px-4", "py-2.5");
      expect(bubbleDiv).not.toHaveClass("px-1");
      expect(bubbleDiv).not.toHaveClass("w-full");
      expect(contentWrapper).toHaveClass(
        "flex",
        "flex-col",
        "w-full",
        "min-w-0",
        "overflow-hidden"
      );
      expect(textSpan).toHaveClass("whitespace-pre-wrap", "wrap-anywhere");
      expect(textSpan).not.toHaveClass("break-words");
      expect(textSpan).not.toHaveClass("break-all");
    });
  });

  describe("Assistant message rendering", () => {
    const assistantMsg: ChatMessage = {
      id: "msg-bot-1",
      role: "assistant",
      content: "# Hello World\n\nThis is assistant markdown response.",
      meta: {
        model: "gemini-2.5-pro",
      },
    };

    it("TC-01: shows the resolved model name above an unbubbled assistant message", () => {
      const { container } = render(
        <ChatBubble message={{ ...assistantMsg, meta: { model: "gemini-2.5-flash" } }} />
      );
      expect(screen.getByText("Gemini 3.5 Flash-Lite modelLegacySuffix")).toBeInTheDocument();
      const content = container.querySelector(".rounded-2xl");
      expect(content).not.toHaveClass("bg-(--accent)");
      expect(content).not.toHaveClass("bg-(--raised)");
    });

    it("TC-03: uses the 28px message rhythm", () => {
      const { container } = render(<ChatBubble message={assistantMsg} />);
      const root = container.firstChild as HTMLElement;
      expect(root).toHaveClass("py-3.5");
      expect(root).not.toHaveClass("py-6");
    });

    it("renders assistant markdown display", () => {
      render(<ChatBubble message={assistantMsg} />);

      expect(screen.getByRole("heading", { level: 2, name: "Hello World" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
      expect(screen.getByText("This is assistant markdown response.")).toBeInTheDocument();
    });

    it("renders thinking block when thought is present", () => {
      const msgWithThought: ChatMessage = {
        id: "msg-bot-thought",
        role: "assistant",
        content: "<thought>Analyzing step 1, step 2.</thought>Final answer is here.",
      };

      render(<ChatBubble message={msgWithThought} />);

      // ThinkingBlock button should be present
      const thinkingBtn = screen.getByRole("button", { name: /thinking process/i });
      expect(thinkingBtn).toBeInTheDocument();

      // Content should render the rest
      expect(screen.getByText("Final answer is here.")).toBeInTheDocument();

      // Expanding thinking block shows inner thought
      fireEvent.click(thinkingBtn);
      expect(screen.getByText("Analyzing step 1, step 2.")).toBeInTheDocument();
    });

    it("renders fallback notice when thought is present but display content is empty", () => {
      const msgWithThoughtOnly: ChatMessage = {
        id: "msg-bot-thought-only",
        role: "assistant",
        content: "<thought>Deliberating only...</thought>",
      };

      render(<ChatBubble message={msgWithThoughtOnly} isStreaming={false} />);

      expect(screen.getByRole("button", { name: /thinking process/i })).toBeInTheDocument();
      expect(
        screen.getByText(
          "The model finished thinking deliberation without producing answer content."
        )
      ).toBeInTheDocument();
    });

    it("does not render recovery notice while streaming with thought only", () => {
      const msgWithThoughtOnly: ChatMessage = {
        id: "msg-bot-thought-only",
        role: "assistant",
        content: "<thought>Deliberating only...</thought>",
      };

      render(<ChatBubble message={msgWithThoughtOnly} isStreaming={true} />);

      expect(
        screen.queryByText(
          "The model finished thinking deliberation without producing answer content."
        )
      ).not.toBeInTheDocument();
    });

    it("parses legacy notice and renders recovery card for historical messages", () => {
      const legacyMsg: ChatMessage = {
        id: "msg-legacy",
        role: "assistant",
        content:
          "<thought>Legacy deliberation</thought>\n\n*(Quá trình suy nghĩ đã đạt giới hạn độ dài token trước khi tạo câu trả lời. Bạn có thể thử chuyển mức suy nghĩ sang Trung bình/Thấp hoặc yêu cầu câu trả lời ngắn gọn hơn.)*",
      };

      render(<ChatBubble message={legacyMsg} isStreaming={false} />);

      expect(
        screen.getByText(
          "Reasoning process reached token length limit before generating answer content."
        )
      ).toBeInTheDocument();
    });

    it("renders actions dock for assistant message", () => {
      const onRegenerate = vi.fn();
      const onDelete = vi.fn();
      const onSpeak = vi.fn();

      render(
        <ChatBubble
          message={assistantMsg}
          canRegenerate={true}
          onRegenerate={onRegenerate}
          onDelete={onDelete}
          onSpeak={onSpeak}
        />
      );

      expect(screen.getByRole("button", { name: /copy/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /regenerate/i })).toBeInTheDocument();
      // Delete lives in the "More actions" menu (Phase 3B, H6)
      expect(
        screen.getByRole("button", { name: /messageMoreActions|more actions/i })
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /read aloud/i })).toBeInTheDocument();

      // Edit button must NOT be present on assistant message
      expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
    });

    it("TC-W2B-06: forwards (safeMessage), (safeMessage, level), and (id, content) via internal wrappers without leaking MouseEvent, and hides Read Aloud when message.id is missing", () => {
      const onRegenerate = vi.fn();
      const onRegenerateLowerThinking = vi.fn();
      const onSpeak = vi.fn();

      const { rerender } = render(
        <ChatBubble
          message={assistantMsg}
          canRegenerate={true}
          onRegenerate={onRegenerate}
          onSpeak={onSpeak}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /regenerate/i }));
      expect(onRegenerate).toHaveBeenCalledTimes(1);
      expect(onRegenerate).toHaveBeenCalledWith(
        expect.objectContaining({ id: "msg-bot-1", role: "assistant" })
      );

      fireEvent.click(screen.getByRole("button", { name: /read aloud/i }));
      expect(onSpeak).toHaveBeenCalledTimes(1);
      expect(onSpeak).toHaveBeenCalledWith("msg-bot-1", assistantMsg.content);

      // EmptyReasoningNotice: regenerate + lower thinking forwards (safeMessage, level)
      const thoughtOnlyMsg: ChatMessage = {
        id: "msg-empty-reason",
        role: "assistant",
        content: "<thought>Reasoning only</thought>",
        meta: { emptyAnswerReason: "length" },
      };
      rerender(
        <ChatBubble
          message={thoughtOnlyMsg}
          isStreaming={false}
          canRegenerate={true}
          lowerThinkingLevel="low"
          onRegenerate={onRegenerate}
          onRegenerateLowerThinking={onRegenerateLowerThinking}
        />
      );
      fireEvent.click(screen.getByRole("button", { name: /regenerate with lower thinking/i }));
      expect(onRegenerateLowerThinking).toHaveBeenCalledWith(
        expect.objectContaining({ id: "msg-empty-reason" }),
        "low"
      );

      // Unsaved message without id hides Read Aloud button even when onSpeak is provided
      rerender(
        <ChatBubble message={{ role: "assistant", content: "Unsaved reply" }} onSpeak={onSpeak} />
      );
      expect(screen.queryByRole("button", { name: /read aloud/i })).not.toBeInTheDocument();
    });

    it("shows typing dots when isLoading is true", () => {
      const emptyAssistantMsg: ChatMessage = {
        id: "msg-bot-empty",
        role: "assistant",
        content: "",
      };

      render(<ChatBubble message={emptyAssistantMsg} isLastAssistant={true} regenerating={true} />);

      expect(screen.getByRole("status", { name: /ai is typing/i })).toBeInTheDocument();
    });

    it("renders token badge when totalTokenCount is provided", () => {
      const msgWithTokens: ChatMessage = {
        id: "msg-tokens",
        role: "assistant",
        content: "Here is the response with tokens.",
        meta: {
          totalTokenCount: 1520,
          promptTokenCount: 500,
          candidatesTokenCount: 1020,
        },
      };

      render(<ChatBubble message={msgWithTokens} />);
      expect(screen.getByText(/1\.5K/)).toBeInTheDocument();
    });

    it("applies text-(--text) to assistant text container and no dead text-primary", () => {
      const { container } = render(<ChatBubble message={assistantMsg} />);

      const botBubble = container.querySelector(".rounded-2xl");
      expect(botBubble).toBeInTheDocument();
      expect(botBubble).toHaveClass("px-1", "w-full", "min-w-0", "max-w-full", "text-(--text)");
      expect(botBubble).not.toHaveClass("bg-(--raised)");
      expect(botBubble?.className.split(" ")).not.toContain("text-primary");
    });
  });

  describe("Edit mode", () => {
    const userMsg: ChatMessage = {
      id: "msg-edit-1",
      role: "user",
      content: "Initial question",
    };

    it("switches to edit mode on edit button click, allows modifying and saving", () => {
      const onEdit = vi.fn();
      render(<ChatBubble message={userMsg} onEdit={onEdit} />);

      // Initially shows user text
      expect(screen.getByText("Initial question")).toBeInTheDocument();

      // Click edit button
      const editBtn = screen.getByRole("button", { name: /edit/i });
      fireEvent.click(editBtn);

      // Textarea should now be visible with initial value
      const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
      expect(textarea).toBeInTheDocument();
      expect(textarea.value).toBe("Initial question");

      // Modify textarea
      fireEvent.change(textarea, { target: { value: "Updated question" } });
      expect(textarea.value).toBe("Updated question");

      // Save edit
      const saveBtn = screen.getByRole("button", { name: /save/i });
      fireEvent.click(saveBtn);

      // onEdit called with message and new content
      expect(onEdit).toHaveBeenCalledTimes(1);
      expect(onEdit).toHaveBeenCalledWith(
        expect.objectContaining({ id: "msg-edit-1", content: "Initial question" }),
        "Updated question"
      );

      // Exits edit mode
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("cancels edit mode without saving when cancel button is clicked", () => {
      const onEdit = vi.fn();
      render(<ChatBubble message={userMsg} onEdit={onEdit} />);

      // Click edit
      fireEvent.click(screen.getByRole("button", { name: /edit/i }));
      const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
      fireEvent.change(textarea, { target: { value: "Changed but cancelled" } });

      // Click cancel
      const cancelBtn = screen.getByRole("button", { name: /cancel/i });
      fireEvent.click(cancelBtn);

      expect(onEdit).not.toHaveBeenCalled();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.getByText("Initial question")).toBeInTheDocument();
    });

    it("does not trigger onEdit if saved content is unchanged", () => {
      const onEdit = vi.fn();
      render(<ChatBubble message={userMsg} onEdit={onEdit} />);

      fireEvent.click(screen.getByRole("button", { name: /edit/i }));
      const saveBtn = screen.getByRole("button", { name: /save/i });
      fireEvent.click(saveBtn);

      expect(onEdit).not.toHaveBeenCalled();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("TC-UB-06: bounds edit container with max-w-full when editing a long unbroken URL", () => {
      const longUrl =
        "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit?usp=sharing&param=" +
        "a".repeat(160);
      const onEdit = vi.fn();

      render(
        <ChatBubble
          message={{ id: "msg-edit-long-url", role: "user", content: longUrl }}
          onEdit={onEdit}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /edit/i }));

      const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
      expect(textarea.value).toBe(longUrl);
      expect(textarea.parentElement).toHaveClass("w-full", "max-w-full");

      const updatedUrl = `${longUrl}&v=2`;
      fireEvent.change(textarea, { target: { value: updatedUrl } });
      fireEvent.click(screen.getByRole("button", { name: /save/i }));

      expect(onEdit).toHaveBeenCalledTimes(1);
      expect(onEdit).toHaveBeenCalledWith(
        expect.objectContaining({ id: "msg-edit-long-url", content: longUrl }),
        updatedUrl
      );
    });
  });

  describe("Clipboard copy error handling (TC-P5-05, NP-4)", () => {
    const assistantMsg: ChatMessage = {
      id: "msg-copy-1",
      role: "assistant",
      content: "Copyable response text",
    };

    afterEach(() => {
      vi.clearAllMocks();
    });

    it("copies content cleanly without calling toast.error on success", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });

      render(<ChatBubble message={assistantMsg} />);
      fireEvent.click(screen.getByRole("button", { name: /copy/i }));

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith("Copyable response text");
      });
      expect(toast.error).not.toHaveBeenCalled();
      expect(logger.error).not.toHaveBeenCalled();
    });

    it("logs error and displays toast.error when clipboard rejects with Error", async () => {
      const writeText = vi.fn().mockRejectedValue(new Error("Permission denied"));
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });

      render(<ChatBubble message={assistantMsg} />);
      fireEvent.click(screen.getByRole("button", { name: /copy/i }));

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(toast.error).toHaveBeenCalledWith("Failed to copy to clipboard");
      });
    });

    it("handles non-Error clipboard rejection safely", async () => {
      const writeText = vi.fn().mockRejectedValue("denied");
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });

      render(<ChatBubble message={assistantMsg} />);
      fireEvent.click(screen.getByRole("button", { name: /copy/i }));

      await waitFor(() => {
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(toast.error).toHaveBeenCalledWith("Failed to copy to clipboard");
      });
    });
  });

  describe("Streaming activity & inline cursor (TC-SU-04)", () => {
    it("renders StreamingActivityBar without duplicate status loader when code_writing is active before display text", () => {
      const msg: ChatMessage = {
        id: "streaming-assistant",
        role: "assistant",
        content: "",
        meta: {
          streamActivity: {
            phase: "code_writing",
            startedAt: Date.now() - 2000,
            updatedAt: Date.now(),
            chars: 1250,
          },
        },
      };

      render(<ChatBubble message={msg} isLastAssistant={true} isStreaming={true} />);

      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.getByTestId("streaming-activity-bar")).toBeInTheDocument();
    });

    it("applies inline streaming CSS class instead of orphan cursor span when responding", () => {
      const msg: ChatMessage = {
        id: "streaming-assistant",
        role: "assistant",
        content: "Streaming sentence",
        meta: {
          streamActivity: {
            phase: "responding",
            startedAt: Date.now(),
            updatedAt: Date.now(),
          },
        },
      };

      const { container } = render(
        <ChatBubble message={msg} isLastAssistant={true} isStreaming={true} />
      );

      expect(container.querySelector(".chat-markdown-streaming")).toBeInTheDocument();
      expect(container.querySelector(".w-0\\.5.h-4")).not.toBeInTheDocument();
    });

    it("preserves standalone TypingDots when regenerating without streaming", () => {
      const msg: ChatMessage = {
        id: "regen-msg",
        role: "assistant",
        content: "",
      };

      render(
        <ChatBubble message={msg} isLastAssistant={true} regenerating={true} isStreaming={false} />
      );

      expect(screen.getAllByRole("status")).toHaveLength(1);
      expect(screen.queryByTestId("streaming-activity-bar")).not.toBeInTheDocument();
    });

    it("TC-06: places TokenBadge in the same horizontal row as MessageActions and falls back for image_gen", () => {
      const msg: ChatMessage = {
        id: "footer-msg",
        role: "assistant",
        content: "Done",
        meta: { totalTokenCount: 1520 },
      };

      const { rerender } = render(<ChatBubble message={msg} isLastAssistant={true} />);
      const copyBtn = screen.getByRole("button", { name: /copy/i });
      const tokenEl = screen.getByText(/1\.5K/);
      const actionsRow = copyBtn.parentElement?.parentElement as HTMLElement;
      expect(actionsRow).toHaveClass("w-full", "justify-between");
      expect(actionsRow).toContainElement(tokenEl);

      // Image generation message hides MessageActions but keeps TokenBadge fallback
      rerender(
        <ChatBubble
          message={{
            ...msg,
            meta: { type: "image_gen", totalTokenCount: 1520, attachment: { url: "/x.png" } },
          }}
          isLastAssistant={true}
        />
      );
      expect(screen.queryByRole("button", { name: /^copy$/i })).toBeNull();
      const fallbackToken = screen.getByText(/1\.5K/);
      expect(fallbackToken).toBeInTheDocument();
      expect(fallbackToken.closest("div.justify-end")).toBeInTheDocument();
    });
  });

  describe("Edit textarea field-sizing: content & JS fallback (TC-MW-04)", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("keeps focus and skips scrollHeight writes when CSS field-sizing: content is supported", () => {
      vi.stubGlobal("CSS", {
        supports: vi.fn(
          (prop: string, val?: string) => prop === "field-sizing" && val === "content"
        ),
      });

      render(
        <ChatBubble message={{ id: "m-fs-1", role: "user", content: "Hello" }} onEdit={vi.fn()} />
      );
      fireEvent.click(screen.getByRole("button", { name: /edit/i }));

      const textarea = screen.getByDisplayValue("Hello") as HTMLTextAreaElement;
      expect(textarea.className).toContain("[field-sizing:content]");
      expect(document.activeElement).toBe(textarea);
      expect(textarea.style.height).toBe("");

      Object.defineProperty(textarea, "scrollHeight", { value: 120, configurable: true });
      fireEvent.change(textarea, { target: { value: "Hello\nWorld" } });
      expect(textarea.style.height).toBe("");
    });

    it("uses JS scrollHeight fallback on open and onChange when CSS.supports is false", () => {
      vi.stubGlobal("CSS", { supports: vi.fn(() => false) });

      render(
        <ChatBubble message={{ id: "m-fs-2", role: "user", content: "Hello" }} onEdit={vi.fn()} />
      );
      fireEvent.click(screen.getByRole("button", { name: /edit/i }));

      const textarea = screen.getByDisplayValue("Hello") as HTMLTextAreaElement;
      expect(document.activeElement).toBe(textarea);

      Object.defineProperty(textarea, "scrollHeight", { value: 128, configurable: true });
      fireEvent.change(textarea, { target: { value: "Hello\nWorld" } });
      expect(textarea.style.height).toBe("128px");
    });

    it("TC-16c: renders inline meta.generatedImages via ImageGenPreview and suppresses EmptyReasoningNotice", () => {
      render(
        <ChatBubble
          message={{
            id: "m-inline-img",
            role: "assistant",
            content: "",
            meta: {
              reasoning: "Planning composition...",
              generatedImages: [
                {
                  url: "https://signed.example/inline.png",
                  storagePath: "u1/c1/gen-inline.png",
                  prompt: "A quiet forest cabin",
                  model: "qwen-image-3-uncensored",
                },
              ],
            },
          }}
          isStreaming={false}
        />
      );

      expect(screen.getByRole("img")).toHaveAttribute("src", "https://signed.example/inline.png");
      expect(
        screen.queryByText(
          "The model finished thinking deliberation without producing answer content."
        )
      ).toBeNull();
    });
  });
});
