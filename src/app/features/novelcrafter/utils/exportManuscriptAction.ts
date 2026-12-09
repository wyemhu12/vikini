import {
  formatManuscriptExport,
  triggerManuscriptDownload,
} from "@/lib/features/novelcrafter/manuscriptExporter";
import type { NovelcrafterStoryState } from "@/lib/features/novelcrafter/types";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { ManuscriptExportOptions } from "../components/NovelcrafterTopBarMenu";

export function exportManuscriptWithToast(params: {
  storyTitle: string;
  storyState: NovelcrafterStoryState;
  options: ManuscriptExportOptions;
  t: (key: string) => string;
}): void {
  const { storyTitle, storyState, options, t } = params;
  try {
    const payload = formatManuscriptExport({
      storyTitle,
      storyState,
      format: options.format === "md" ? "markdown" : "txt",
      includeStoryBible: options.includeStoryBible,
      includeChapterSummaries: options.includeChapterSummaries,
    });
    triggerManuscriptDownload(payload);
    toast.success(t("novelcrafterExportSuccessToast"));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.error(`[NovelcrafterStudioApp] export manuscript failed: ${message}`);
    toast.error(t("exportFailed") || message);
  }
}
