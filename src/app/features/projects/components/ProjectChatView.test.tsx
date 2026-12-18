import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ProjectChatView } from "./ProjectChatView";
import type { ProjectWithStats } from "@/types/projects";
import type { FrontendConversation } from "@/app/features/chat/hooks/useConversation";
import { formatRelativeDate } from "@/lib/utils/dateFormat";
import { useLanguageStore } from "@/lib/store/languageStore";

const mockProject: ProjectWithStats = {
  id: "proj-1",
  user_id: "u1",
  name: "Sunset Novel",
  description: null,
  color: "#FF8A4C",
  icon: "🌅",
  embedding_model: "gemini-embedding-2",
  document_count: 1,
  conversation_count: 0,
  storage_bytes: 512,
  created_at: "2026-11-11T00:00:00.000Z",
  updated_at: "2026-11-11T00:00:00.000Z",
};

describe("ProjectChatView horizon glow & new chat button (TC-6E-07)", () => {
  it("wraps the new chat button in a mb-8 container with composer-horizon-glow and triggers onNewChat", () => {
    const onNewChat = vi.fn();
    render(
      <ProjectChatView
        project={mockProject}
        conversations={[]}
        onNewChat={onNewChat}
        onSelectConversation={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    const glow = screen.getByTestId("composer-horizon-glow");
    expect(glow).toHaveAttribute("aria-hidden", "true");
    expect(glow.className).toContain("pointer-events-none");
    expect(glow.className).toContain("composer-horizon-glow");
    expect(glow.parentElement?.className).toContain("mb-8");

    const newChatBtn = screen.getByRole("button", { name: /Sunset Novel/i });
    expect(newChatBtn.className).not.toContain("mb-8");
    fireEvent.click(newChatBtn);
    expect(onNewChat).toHaveBeenCalledTimes(1);
  });

  it("TC-MW-05 & TC-MW-06: sorts conversations without mutating input array and renders formatRelativeDate", () => {
    const now = Date.now();
    const olderTime = now - 2 * 60 * 60 * 1000;
    const newerTime = now - 5 * 60 * 1000;
    const conversations: FrontendConversation[] = [
      {
        id: "c-old",
        title: "Older chat",
        createdAt: olderTime,
        updatedAt: olderTime,
        messages: [],
      },
      {
        id: "c-new",
        title: "Newer chat",
        createdAt: newerTime,
        updatedAt: newerTime,
        messages: [],
      },
    ];
    const snapshotIds = conversations.map((c) => c.id);

    render(
      <ProjectChatView
        project={mockProject}
        conversations={conversations}
        onNewChat={vi.fn()}
        onSelectConversation={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    expect(conversations.map((c) => c.id)).toEqual(snapshotIds);
    const buttons = screen.getAllByRole("button", { name: /Newer chat|Older chat/i });
    expect(buttons[0]).toHaveTextContent("Newer chat");
    expect(buttons[1]).toHaveTextContent("Older chat");
    const lang = useLanguageStore.getState().language;
    expect(screen.getByText(formatRelativeDate(newerTime, lang))).toBeInTheDocument();
  });
});
