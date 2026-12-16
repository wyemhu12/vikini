import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import ComposerActiveStrip from "./ComposerActiveStrip";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

const mockTriggerGemApplied = vi.fn();
const mockTriggerPersonaApplied = vi.fn();

vi.mock("../hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "vi",
    setLanguage: vi.fn(),
    t: (key: string) => {
      const dict: Record<string, string> = {
        composerActiveStripLabel: "Ngữ cảnh đang bật",
        webSearchToggle: "Tìm web",
        alwaysSearchShort: "Luôn tìm",
        composerTurnOffWebSearch: "Tắt tìm web",
        autoRouterToggle: "Auto",
        composerTurnOffAutoRouter: "Tắt Auto Router",
        gemChip: "Gem",
        gemRemove: "Gỡ Gem",
        gemApplyFailed: "Không thể áp dụng Gem",
        personaChip: "Persona",
        personaRemove: "Gỡ Persona",
        personaApplyFailed: "Không thể áp dụng Persona",
        conflictWarning: "Đang bật cả Gem và Persona.",
        files: "Tệp",
      };
      return dict[key] ?? key;
    },
    langs: ["vi", "en"] as const,
  }),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/utils/logger", () => {
  const mockLogger = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    withContext: () => ({
      error: vi.fn(),
      warn: vi.fn(),
      info: vi.fn(),
    }),
  };
  return { logger: mockLogger };
});

vi.mock("../../gems/stores/useGemStore", () => ({
  useGemStore: {
    getState: () => ({
      triggerGemApplied: mockTriggerGemApplied,
    }),
  },
}));

vi.mock("../../personas/stores/usePersonaStore", () => ({
  usePersonaStore: {
    getState: () => ({
      triggerPersonaApplied: mockTriggerPersonaApplied,
    }),
  },
}));

vi.mock("./FileManagerPanel", () => ({
  default: (props: { isOpen: boolean }) =>
    props.isOpen ? <div data-testid="file-manager-panel" /> : null,
}));

vi.mock("./FileLightbox", () => ({
  default: () => <div data-testid="file-lightbox" />,
}));

type Props = React.ComponentProps<typeof ComposerActiveStrip>;

function makeProps(overrides: Partial<Props> = {}): Props {
  return {
    currentModel: "gemini-4-neon",
    webSearchEnabled: false,
    toggleWebSearch: vi.fn(),
    alwaysSearch: false,
    autoRouterEnabled: false,
    toggleAutoRouter: vi.fn(),
    currentGem: null,
    currentPersona: null,
    conversationId: "conv-1",
    fileCount: 0,
    fileConversationId: "conv-1",
    filesOpen: false,
    onFilesOpenChange: vi.fn(),
    ...overrides,
  };
}

describe("ComposerActiveStrip", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("returns null when all options are off and fileCount is 0 (TC-04a)", () => {
    const { container } = render(<ComposerActiveStrip {...makeProps()} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders all 5 soft pills, conflict warning, and quick-dismiss toggles for Web and Auto (TC-04b)", () => {
    const toggleWebSearch = vi.fn();
    const toggleAutoRouter = vi.fn();
    const { container } = render(
      <ComposerActiveStrip
        {...makeProps({
          webSearchEnabled: true,
          alwaysSearch: true,
          toggleWebSearch,
          autoRouterEnabled: true,
          toggleAutoRouter,
          currentGem: { name: "ENI for Gemini" },
          currentPersona: { name: "Tech Researcher" },
          fileCount: 3,
        })}
      />
    );

    expect(screen.getByText("Tìm web · Luôn tìm")).toBeInTheDocument();
    expect(screen.getByText("Auto")).toBeInTheDocument();
    expect(screen.getByText("Gem: ENI for Gemini")).toBeInTheDocument();
    expect(screen.getByText("Persona: Tech Researcher")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tệp (3)" })).toBeInTheDocument();
    expect(screen.getByLabelText("Đang bật cả Gem và Persona.")).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("border-(--accent)");

    fireEvent.click(screen.getByRole("button", { name: "Tắt tìm web" }));
    fireEvent.click(screen.getByRole("button", { name: "Tắt Auto Router" }));
    expect(toggleWebSearch).toHaveBeenCalledTimes(1);
    expect(toggleAutoRouter).toHaveBeenCalledTimes(1);
  });

  it("quick-removes Gem and Persona via PATCH and prevents double-click race (TC-04c)", async () => {
    let resolvePatch: ((val: unknown) => void) | undefined;
    const fetchMock = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvePatch = resolve;
        })
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <ComposerActiveStrip
        {...makeProps({
          currentGem: { name: "Coder" },
          currentPersona: { name: "Mentor" },
        })}
      />
    );

    const removeGemBtn = screen.getByRole("button", { name: "Gỡ Gem: Coder" });
    fireEvent.click(removeGemBtn);
    fireEvent.click(removeGemBtn);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolvePatch?.({ ok: true, status: 200 });
    await waitFor(() => {
      expect(mockTriggerGemApplied).toHaveBeenCalledWith("conv-1", null);
    });

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
    fireEvent.click(screen.getByRole("button", { name: "Gỡ Persona: Mentor" }));
    await waitFor(() => {
      expect(mockTriggerPersonaApplied).toHaveBeenCalledWith("conv-1", null);
    });
  });

  it("Negative Probe 1: handles HTTP 500 without clearing store, handles null conversationId, and cleans up filesOpen on unmount", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
    global.fetch = fetchMock as unknown as typeof fetch;
    const onFilesOpenChange = vi.fn();

    const { rerender, unmount } = render(
      <ComposerActiveStrip
        {...makeProps({
          currentGem: { name: "Coder" },
          conversationId: "conv-1",
          onFilesOpenChange,
        })}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Gỡ Gem: Coder" }));
    await waitFor(() => {
      expect(logger.error).toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith("Không thể áp dụng Gem");
    });
    expect(mockTriggerGemApplied).not.toHaveBeenCalled();
    expect(screen.getByText("Gem: Coder")).toBeInTheDocument();

    // Missing conversationId
    vi.clearAllMocks();
    rerender(
      <ComposerActiveStrip
        {...makeProps({
          currentPersona: { name: "Mentor" },
          conversationId: null,
          onFilesOpenChange,
        })}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Gỡ Persona: Mentor" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Không thể áp dụng Persona");

    // Unmount resets filesOpen
    unmount();
    expect(onFilesOpenChange).toHaveBeenCalledWith(false);
    consoleErrorSpy.mockRestore();
  });
});
