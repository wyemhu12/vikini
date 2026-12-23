// /app/features/novelcrafter/utils/exportManuscriptAction.ts
import { buildManuscriptDocxBlob } from "@/lib/features/novelcrafter/docxExporter";
import { buildManuscriptEpubBlob } from "@/lib/features/novelcrafter/epubExporter";
import {
  formatManuscriptExport,
  triggerBlobDownload,
  triggerManuscriptDownload,
} from "@/lib/features/novelcrafter/manuscriptExporter";
import { openPrintableManuscriptPdf } from "@/lib/features/novelcrafter/pdfExporter";
import {
  MAX_BACKUP_FILE_BYTES,
  buildStoryBackupJsonBlob,
  parseAndValidateStoryBackupJson,
  reconcileImportedBackupModels,
} from "@/lib/features/novelcrafter/storyBackupJson";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { TranslationKey } from "@/lib/utils/translations";
import type { ManuscriptExportOptions } from "../components/NovelcrafterTopBarMenu";

export async function exportManuscriptWithToast(params: {
  storyTitle: string;
  storyState: NovelcrafterStoryState;
  options: ManuscriptExportOptions;
  language?: "vi" | "en";
  t: (key: TranslationKey) => string;
}): Promise<void> {
  const { storyTitle, storyState, options, language = "vi", t } = params;
  try {
    if (options.format === "md" || options.format === "txt") {
      const payload = formatManuscriptExport({
        storyTitle,
        storyState,
        format: options.format === "md" ? "markdown" : "txt",
        includeStoryBible: options.includeStoryBible,
        includeChapterSummaries: options.includeChapterSummaries,
        authorName: options.authorName,
        dedication: options.dedication,
        selectedChapterIds: options.selectedChapterIds,
      });
      triggerManuscriptDownload(payload);
      toast.success(t("novelcrafterExportSuccessToast"));
      return;
    }

    if (options.format === "json") {
      const backup = buildStoryBackupJsonBlob({ storyTitle, storyState });
      triggerBlobDownload(backup.blob, backup.filename);
      toast.success(t("novelcrafterExportSuccessToast"));
      return;
    }

    if (options.format === "pdf") {
      openPrintableManuscriptPdf({
        storyTitle,
        storyState,
        includeStoryBible: options.includeStoryBible,
        includeChapterSummaries: options.includeChapterSummaries,
        language,
        authorName: options.authorName,
        dedication: options.dedication,
        selectedChapterIds: options.selectedChapterIds,
      });
      toast.info(t("novelcrafterExportPdfReadyToast"));
      return;
    }

    if (options.format === "docx") {
      const docxRes = await buildManuscriptDocxBlob({
        storyTitle,
        storyState,
        includeStoryBible: options.includeStoryBible,
        includeChapterSummaries: options.includeChapterSummaries,
        language,
        authorName: options.authorName,
        dedication: options.dedication,
        selectedChapterIds: options.selectedChapterIds,
      });
      triggerBlobDownload(docxRes.blob, docxRes.filename);
      toast.success(t("novelcrafterExportSuccessToast"));
      return;
    }

    const epubRes = await buildManuscriptEpubBlob({
      storyTitle,
      storyState,
      includeStoryBible: options.includeStoryBible,
      includeChapterSummaries: options.includeChapterSummaries,
      language,
      authorName: options.authorName,
      dedication: options.dedication,
      selectedChapterIds: options.selectedChapterIds,
    });
    triggerBlobDownload(epubRes.blob, epubRes.filename);
    toast.success(t("novelcrafterExportSuccessToast"));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.error(`[NovelcrafterStudioApp] export manuscript failed: ${message}`);
    toast.error(t("exportFailed") || message);
  }
}

export async function importStoryBackupWithConfirm(params: {
  file: File;
  allowedModelIds: ReadonlySet<string>;
  fallbackModelId: string;
  onApplyImportedState: (nextState: NovelcrafterStoryState) => Promise<void> | void;
  onRenameTitle?: (newTitle: string) => Promise<void> | void;
  t: (key: TranslationKey) => string;
}): Promise<boolean> {
  const { file, allowedModelIds, fallbackModelId, onApplyImportedState, onRenameTitle, t } = params;
  try {
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      toast.error(t("novelcrafterImportBackupErrorTooLarge"));
      return false;
    }

    const rawText = await file.text();
    const parsed = parseAndValidateStoryBackupJson(rawText);
    if (!parsed.ok) {
      const key =
        parsed.code === "FILE_TOO_LARGE"
          ? "novelcrafterImportBackupErrorTooLarge"
          : "novelcrafterImportBackupErrorInvalid";
      toast.error(t(key));
      return false;
    }

    const confirmed = await confirm({
      title: t("novelcrafterImportBackupConfirmTitle"),
      description: t("novelcrafterImportBackupConfirmDesc")
        .replace("{chapters}", String(parsed.stats.chapters))
        .replace("{codex}", String(parsed.stats.codex))
        .replace("{words}", parsed.stats.words.toLocaleString()),
      variant: "danger",
    });
    if (!confirmed) return false;

    const reconciled = reconcileImportedBackupModels(
      parsed.envelope.state,
      allowedModelIds,
      fallbackModelId
    );
    await onApplyImportedState(reconciled.state);
    if (parsed.envelope.storyTitle.trim() && onRenameTitle) {
      await onRenameTitle(parsed.envelope.storyTitle.trim());
    }
    toast.success(t("novelcrafterImportBackupSuccess"));
    if (reconciled.replacedModels.length > 0) {
      toast.info(t("novelcrafterImportBackupModelsReplaced"));
    }
    return true;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.error(`[NovelcrafterStudioApp] import backup failed: ${message}`);
    toast.error(t("novelcrafterImportBackupErrorInvalid"));
    return false;
  }
}
