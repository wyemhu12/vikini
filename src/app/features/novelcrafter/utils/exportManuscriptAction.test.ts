import { describe, it, expect, vi, beforeEach } from "vitest";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import { exportManuscriptWithToast } from "./exportManuscriptAction";

const mockFormat = vi.fn();
const mockDownload = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockLoggerError = vi.fn();

vi.mock("@/lib/features/novelcrafter/manuscriptExporter", () => ({
  formatManuscriptExport: (...args: unknown[]) => mockFormat(...args),
  triggerManuscriptDownload: (...args: unknown[]) => mockDownload(...args),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}));

describe("exportManuscriptAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("formats manuscript, triggers download, and shows success toast", () => {
    mockFormat.mockReturnValueOnce({
      filename: "story.md",
      content: "# Story",
      mimeType: "text/markdown",
    });

    exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: { format: "md", includeStoryBible: true, includeChapterSummaries: false },
      t: (k) => k,
    });

    expect(mockFormat).toHaveBeenCalledWith(
      expect.objectContaining({
        storyTitle: "My Novel",
        format: "markdown",
        includeStoryBible: true,
        includeChapterSummaries: false,
      })
    );
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(mockToastSuccess).toHaveBeenCalledWith("novelcrafterExportSuccessToast");
  });

  it("logs error and triggers toast.error when export throws", () => {
    mockFormat.mockImplementationOnce(() => {
      throw new Error("Blob failed");
    });

    exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: { format: "txt", includeStoryBible: false, includeChapterSummaries: false },
      t: (k) => k,
    });

    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith("exportFailed");
  });
});
