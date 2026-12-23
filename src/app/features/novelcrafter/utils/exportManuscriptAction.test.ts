// /app/features/novelcrafter/utils/exportManuscriptAction.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MODEL } from "@/lib/core/modelRegistry";
import {
  buildStoryBackupJsonBlob,
  MAX_BACKUP_FILE_BYTES,
} from "@/lib/features/novelcrafter/storyBackupJson";
import { createDefaultStoryState } from "@/lib/features/novelcrafter/types";
import type { TranslationKey } from "@/lib/utils/translations";
import { exportManuscriptWithToast, importStoryBackupWithConfirm } from "./exportManuscriptAction";

const mockFormat = vi.fn();
const mockDownload = vi.fn();
const mockBlobDownload = vi.fn();
const mockBuildDocx = vi.fn();
const mockBuildEpub = vi.fn();
const mockOpenPdf = vi.fn();
const mockConfirm = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();
const mockLoggerError = vi.fn();

vi.mock("@/lib/features/novelcrafter/manuscriptExporter", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/features/novelcrafter/manuscriptExporter")>();
  return {
    ...actual,
    formatManuscriptExport: (...args: unknown[]) => mockFormat(...args),
    triggerManuscriptDownload: (...args: unknown[]) => mockDownload(...args),
    triggerBlobDownload: (...args: unknown[]) => mockBlobDownload(...args),
  };
});

vi.mock("@/lib/features/novelcrafter/docxExporter", () => ({
  buildManuscriptDocxBlob: (...args: unknown[]) => mockBuildDocx(...args),
}));

vi.mock("@/lib/features/novelcrafter/epubExporter", () => ({
  buildManuscriptEpubBlob: (...args: unknown[]) => mockBuildEpub(...args),
}));

vi.mock("@/lib/features/novelcrafter/pdfExporter", () => ({
  openPrintableManuscriptPdf: (...args: unknown[]) => mockOpenPdf(...args),
}));

vi.mock("@/lib/store/confirmStore", () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

vi.mock("@/lib/store/toastStore", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
    info: (...args: unknown[]) => mockToastInfo(...args),
  },
}));

vi.mock("@/lib/utils/logger", () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
  },
}));

const identityT = (k: TranslationKey) => k;

describe("exportManuscriptAction (Phase 4 Wave 7 Loại C)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("formats markdown/txt/json/docx/epub exports and triggers download + success toast", async () => {
    mockFormat.mockReturnValueOnce({
      filename: "story.md",
      content: "# Story",
      mimeType: "text/markdown",
    });

    await exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: { format: "md", includeStoryBible: true, includeChapterSummaries: false },
      t: identityT,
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

    mockBuildDocx.mockResolvedValueOnce({
      blob: new Blob(["pk"], { type: "application/octet-stream" }),
      filename: "My-Novel.docx",
      totalWords: 10,
    });
    await exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: { format: "docx", includeStoryBible: true, includeChapterSummaries: true },
      language: "vi",
      t: identityT,
    });
    expect(mockBlobDownload).toHaveBeenCalledWith(expect.any(Blob), "My-Novel.docx");

    mockBuildEpub.mockResolvedValueOnce({
      blob: new Blob(["epub"], { type: "application/epub+zip" }),
      filename: "My-Novel.epub",
      totalWords: 10,
    });
    await exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: { format: "epub", includeStoryBible: false, includeChapterSummaries: false },
      language: "en",
      t: identityT,
    });
    expect(mockBlobDownload).toHaveBeenCalledWith(expect.any(Blob), "My-Novel.epub");

    await exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: { format: "json", includeStoryBible: true, includeChapterSummaries: true },
      t: identityT,
    });
    expect(mockBlobDownload).toHaveBeenCalledWith(expect.any(Blob), "My-Novel.json");

    mockOpenPdf.mockReturnValueOnce({ totalWords: 120, chapterCount: 1 });
    await exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: {
        format: "pdf",
        includeStoryBible: true,
        includeChapterSummaries: false,
        authorName: "Alice",
        dedication: "For readers",
        selectedChapterIds: ["ch-1"],
      },
      language: "en",
      t: identityT,
    });
    expect(mockOpenPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        authorName: "Alice",
        dedication: "For readers",
        selectedChapterIds: ["ch-1"],
      })
    );
    expect(mockToastInfo).toHaveBeenCalledWith("novelcrafterExportPdfReadyToast");
  });

  it("logs error and triggers toast.error when export throws", async () => {
    mockFormat.mockImplementationOnce(() => {
      throw new Error("Blob failed");
    });

    await exportManuscriptWithToast({
      storyTitle: "My Novel",
      storyState: createDefaultStoryState(),
      options: { format: "txt", includeStoryBible: false, includeChapterSummaries: false },
      t: identityT,
    });

    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith("exportFailed");
  });

  it("validates JSON backup import, confirms overwrite, reconciles models, and handles oversize/invalid files", async () => {
    const oversizeFile = {
      size: MAX_BACKUP_FILE_BYTES + 1,
      text: vi.fn(),
    } as unknown as File;
    const oversizeOk = await importStoryBackupWithConfirm({
      file: oversizeFile,
      allowedModelIds: new Set([DEFAULT_MODEL]),
      fallbackModelId: DEFAULT_MODEL,
      onApplyImportedState: vi.fn(),
      t: identityT,
    });
    expect(oversizeOk).toBe(false);
    expect(mockToastError).toHaveBeenCalledWith("novelcrafterImportBackupErrorTooLarge");

    const state = createDefaultStoryState("Chương 1");
    state.selectedModel = "removed-old-model";
    const backup = buildStoryBackupJsonBlob({ storyTitle: "Truyện Mới", storyState: state });
    const validFile = {
      size: backup.content.length,
      text: async () => backup.content,
    } as unknown as File;

    mockConfirm.mockResolvedValueOnce(true);
    const onApply = vi.fn();
    const onRename = vi.fn();
    const ok = await importStoryBackupWithConfirm({
      file: validFile,
      allowedModelIds: new Set([DEFAULT_MODEL]),
      fallbackModelId: DEFAULT_MODEL,
      onApplyImportedState: onApply,
      onRenameTitle: onRename,
      t: identityT,
    });

    expect(ok).toBe(true);
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ variant: "danger" }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ selectedModel: DEFAULT_MODEL }));
    expect(onRename).toHaveBeenCalledWith("Truyện Mới");
    expect(mockToastSuccess).toHaveBeenCalledWith("novelcrafterImportBackupSuccess");
    expect(mockToastInfo).toHaveBeenCalledWith("novelcrafterImportBackupModelsReplaced");
  });
});
