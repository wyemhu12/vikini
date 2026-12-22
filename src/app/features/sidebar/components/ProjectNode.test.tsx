import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ProjectNode } from "./ProjectNode";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { downloadConversationById } from "@/lib/utils/download";
import type { ProjectWithStats } from "@/types/projects";
import type { FrontendConversation } from "@/app/features/chat/hooks/useConversation";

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

vi.mock("@/lib/utils/download", () => ({
  downloadConversationById: vi.fn(),
}));

vi.mock("@radix-ui/react-dropdown-menu", () => ({
  Root: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Trigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Portal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Content: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Item: ({
    children,
    onClick,
    disabled,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  Separator: () => <hr />,
}));

describe("ProjectNode Export (TC-06)", () => {
  const mockProject: ProjectWithStats = {
    id: "proj-1",
    user_id: "user-1",
    name: "Test Project",
    description: null,
    icon: "Folder",
    color: "#60a5fa",
    embedding_model: "gemini-embedding-2",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    conversation_count: 1,
    document_count: 0,
    storage_bytes: 0,
  };

  const mockConversations: FrontendConversation[] = [
    {
      id: "conv-1",
      title: "Conversation 1",
      project_id: "proj-1",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      messages: [],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("calls downloadConversationById and successfully exports", async () => {
    vi.mocked(downloadConversationById).mockResolvedValue(true);

    // Expand project by default
    localStorage.setItem("project-expanded-proj-1", "true");

    render(
      <ProjectNode
        project={mockProject}
        conversations={mockConversations}
        activeConversationId={null}
        onSelect={vi.fn()}
        onSelectConversation={vi.fn()}
        onNewChat={vi.fn()}
        onRenameConversation={vi.fn()}
        onDeleteConversation={vi.fn()}
      />
    );

    // Open dropdown menu
    const menuBtn = screen.getByRole("button", { name: "Conversation options" });
    fireEvent.click(menuBtn);

    // Find export option
    const exportBtn = screen.getByText(/Xuất|Export/i);
    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(downloadConversationById).toHaveBeenCalledWith("conv-1", "Conversation 1");
    });
  });

  it("shows toast.error and logs error when downloadConversationById fails", async () => {
    vi.mocked(downloadConversationById).mockRejectedValue(new Error("Network export timeout"));

    localStorage.setItem("project-expanded-proj-1", "true");

    render(
      <ProjectNode
        project={mockProject}
        conversations={mockConversations}
        activeConversationId={null}
        onSelect={vi.fn()}
        onSelectConversation={vi.fn()}
        onNewChat={vi.fn()}
        onRenameConversation={vi.fn()}
        onDeleteConversation={vi.fn()}
      />
    );

    const menuBtn = screen.getByRole("button", { name: "Conversation options" });
    fireEvent.click(menuBtn);

    const exportBtn = screen.getByText(/Xuất|Export/i);
    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(downloadConversationById).toHaveBeenCalledWith("conv-1", "Conversation 1");
      expect(logger.error).toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalled();
    });
  });

  it("TC-W3-14 (A6-06): survives SecurityError when localStorage.getItem/setItem throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });

    render(
      <ProjectNode
        project={mockProject}
        conversations={mockConversations}
        activeConversationId={null}
        onSelect={vi.fn()}
        onSelectConversation={vi.fn()}
        onNewChat={vi.fn()}
        onRenameConversation={vi.fn()}
        onDeleteConversation={vi.fn()}
      />
    );

    const expandBtn = screen.getByRole("button", { name: "Expand" });
    fireEvent.click(expandBtn);
    expect(screen.getByText("Conversation 1")).toBeInTheDocument();
  });

  it("attaches Retry action to toast.error when export fails and retries download", async () => {
    vi.mocked(downloadConversationById)
      .mockRejectedValueOnce(new Error("Temporary network error"))
      .mockResolvedValueOnce(true);
    localStorage.setItem("project-expanded-proj-1", "true");

    render(
      <ProjectNode
        project={mockProject}
        conversations={mockConversations}
        activeConversationId={null}
        onSelect={vi.fn()}
        onSelectConversation={vi.fn()}
        onNewChat={vi.fn()}
        onRenameConversation={vi.fn()}
        onDeleteConversation={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Conversation options" }));
    fireEvent.click(screen.getByText(/Xuất|Export/i));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          action: expect.objectContaining({ onClick: expect.any(Function) }),
        })
      );
    });

    const retryOptions = vi.mocked(toast.error).mock.calls.at(-1)?.[1] as
      | { action?: { label: string; onClick: () => void } }
      | undefined;
    retryOptions?.action?.onClick();

    await waitFor(() => {
      expect(downloadConversationById).toHaveBeenCalledTimes(2);
    });
  });
});
