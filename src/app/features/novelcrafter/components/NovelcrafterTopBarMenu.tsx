// /app/features/novelcrafter/components/NovelcrafterTopBarMenu.tsx
"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  FileCode2,
  FileJson2,
  FileText,
  Gauge,
  Globe,
  HelpCircle,
  MoreHorizontal,
  Palette,
  PanelLeft,
  Printer,
  ScrollText,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLanguage } from "../../chat/hooks/useLanguage";
import ThemeMenuItems from "../../layout/components/ThemeMenuItems";
import { QuickCheckGuideSection } from "./QuickCheckGuideSection";
import { NovelcrafterInlineHelpRow } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

export interface ManuscriptExportOptions {
  format: "md" | "txt" | "docx" | "epub" | "pdf" | "json";
  includeStoryBible: boolean;
  includeChapterSummaries: boolean;
  authorName?: string;
  dedication?: string;
  selectedChapterIds?: string[];
}

interface NovelcrafterTopBarMenuProps {
  onExportManuscript?: (options: ManuscriptExportOptions) => void;
  onOpenManuscriptExport?: () => void;
  onOpenManuscriptImport?: () => void;
  onImportBackupFile?: (file: File) => void;
  onOpenPromptStudio?: () => void;
  onOpenTrash?: () => void;
  /** Language + theme entries; only on mobile, where the app header (their other home) is not shown. */
  showAppSettings?: boolean;
  /** Mobile-only entries for controls that do not fit the compact top bar. */
  mobileActions?: {
    onOpenAiSettings: () => void;
    onToggleLeftPane: () => void;
    onOpenQuickCheck?: () => void;
  };
}

/** "⋯ Thêm" menu of the Novelcrafter top bar: Prompt Studio, Quick Check guide, multi-format export, import, language, themes. */
export default function NovelcrafterTopBarMenu({
  onExportManuscript,
  onOpenManuscriptExport,
  onOpenManuscriptImport,
  onImportBackupFile,
  onOpenPromptStudio,
  onOpenTrash,
  showAppSettings = false,
  mobileActions,
}: NovelcrafterTopBarMenuProps) {
  const { t, language, setLanguage } = useLanguage();
  const [includeStoryBible, setIncludeStoryBible] = useState(true);
  const [includeChapterSummaries, setIncludeChapterSummaries] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);

  const openBackupFilePicker = () => {
    if (!onImportBackupFile || typeof document === "undefined") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) onImportBackupFile(file);
    };
    input.click();
  };

  const runExport = (format: ManuscriptExportOptions["format"]) =>
    onExportManuscript?.({ format, includeStoryBible, includeChapterSummaries });

  return (
    <>
      <DropdownMenu>
        <NovelcrafterActionTooltip content={t("ncTipTopBarMoreMenu")} side="bottom">
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t("novelcrafterMoreMenu")}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-(--line) text-(--muted) transition-colors hover:bg-(--raised) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
        </NovelcrafterActionTooltip>
        <DropdownMenuContent align="end" className="w-64">
          {mobileActions && (
            <>
              {mobileActions.onOpenQuickCheck && (
                <DropdownMenuItem
                  onClick={mobileActions.onOpenQuickCheck}
                  className="gap-2 text-sm min-h-11"
                >
                  <Gauge aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                  <span>{t("novelcrafterQuickCheckMobileMenu")}</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={mobileActions.onOpenAiSettings} className="gap-2 text-sm">
                <Settings2 aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                <span>{t("novelcrafterRoutingButton")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={mobileActions.onToggleLeftPane} className="gap-2 text-sm">
                <PanelLeft aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                <span>{t("novelcrafterToggleNavigatorPane")}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          {onOpenPromptStudio ? (
            <DropdownMenuItem onClick={onOpenPromptStudio} className="gap-2 text-sm">
              <ScrollText aria-hidden="true" className="h-4 w-4 text-(--muted)" />
              <span>{t("novelcrafterPromptStudioOpen")}</span>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild className="gap-2 text-sm">
              <Link href="/novelcrafter/prompts">
                <ScrollText aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                <span>{t("novelcrafterPromptStudioOpen")}</span>
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setGuideOpen(true)} className="gap-2 text-sm">
            <HelpCircle aria-hidden="true" className="h-4 w-4 text-(--accent)" />
            <span>{t("novelcrafterQuickCheckGuideMenu")}</span>
          </DropdownMenuItem>
          {onOpenTrash && (
            <DropdownMenuItem onClick={onOpenTrash} className="gap-2 text-sm">
              <Trash2 aria-hidden="true" className="h-4 w-4 text-(--muted)" />
              <span>{t("novelcrafterTrashOpenBtn")}</span>
            </DropdownMenuItem>
          )}

          {onExportManuscript && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-(--muted)">
                {t("novelcrafterExportMenuBtn")}
              </DropdownMenuLabel>
              <NovelcrafterInlineHelpRow topicId="export_backup" className="px-2 py-1" />
              <DropdownMenuCheckboxItem
                checked={includeStoryBible}
                onCheckedChange={(val) => setIncludeStoryBible(Boolean(val))}
                onSelect={(e) => e.preventDefault()}
                className="text-sm"
              >
                {t("novelcrafterExportIncludeBible")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={includeChapterSummaries}
                onCheckedChange={(val) => setIncludeChapterSummaries(Boolean(val))}
                onSelect={(e) => e.preventDefault()}
                className="text-sm"
              >
                {t("novelcrafterExportIncludeSummaries")}
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem onClick={() => runExport("md")} className="gap-2 text-sm">
                <FileCode2 aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                <span>{t("novelcrafterExportMarkdownBtn")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => runExport("txt")} className="gap-2 text-sm">
                <FileText aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                <span>{t("novelcrafterExportPlainTextBtn")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => runExport("docx")} className="gap-2 text-sm">
                <FileText aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                <span>{t("novelcrafterExportFormatDocx")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => runExport("epub")} className="gap-2 text-sm">
                <BookOpen aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                <span>{t("novelcrafterExportFormatEpub")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => runExport("pdf")} className="gap-2 text-sm">
                <Printer aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                <span>{t("novelcrafterExportFormatPdf")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => runExport("json")} className="gap-2 text-sm">
                <FileJson2 aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                <span>{t("novelcrafterExportFormatJson")}</span>
              </DropdownMenuItem>
              {onOpenManuscriptExport && (
                <DropdownMenuItem onClick={onOpenManuscriptExport} className="gap-2 text-sm">
                  <SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                  <span>{t("novelcrafterExportCustomMenuBtn")}</span>
                </DropdownMenuItem>
              )}
            </>
          )}

          {(onImportBackupFile || onOpenManuscriptImport) && (
            <>
              {!onExportManuscript && <DropdownMenuSeparator />}
              {onOpenManuscriptImport && (
                <DropdownMenuItem onClick={onOpenManuscriptImport} className="gap-2 text-sm">
                  <Upload aria-hidden="true" className="h-4 w-4 text-(--accent)" />
                  <span>{t("novelcrafterImportManuscriptMenuBtn")}</span>
                </DropdownMenuItem>
              )}
              {onImportBackupFile && (
                <DropdownMenuItem onClick={openBackupFilePicker} className="gap-2 text-sm">
                  <Upload aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                  <span>{t("novelcrafterImportBackupBtn")}</span>
                </DropdownMenuItem>
              )}
            </>
          )}

          {showAppSettings && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setLanguage(language === "vi" ? "en" : "vi")}
                className="gap-2 text-sm"
              >
                <Globe aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                <span>
                  {t("novelcrafterLanguageSwitch").replace("{lang}", t("currentLanguageName"))}
                </span>
              </DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-2 text-sm">
                  <Palette aria-hidden="true" className="h-4 w-4 text-(--muted)" />
                  <span>{t("themes")}</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-56 max-h-80 overflow-y-auto custom-scrollbar">
                  <ThemeMenuItems />
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="w-full max-w-2xl max-h-[85dvh] flex flex-col gap-0 p-0 overflow-hidden bg-(--surface) border-(--line)">
          <DialogHeader className="shrink-0 border-b border-(--line) pl-5 pr-12 pt-5 pb-3 space-y-1 text-left">
            <DialogTitle className="flex items-center gap-2 min-w-0 text-base font-semibold text-(--text)">
              <HelpCircle aria-hidden="true" className="h-4 w-4 text-(--accent) shrink-0" />
              <span className="truncate">{t("novelcrafterQuickCheckGuideTitle")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-(--muted)">
              {t("novelcrafterQuickCheckSubtitle")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 custom-scrollbar">
            <QuickCheckGuideSection />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
