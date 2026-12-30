// /app/features/novelcrafter/components/ManuscriptTypographyMenu.tsx
"use client";

import React from "react";
import { Pilcrow, ScanText, Target, Type } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type {
  ManuscriptFontFamily,
  ManuscriptFontSize,
  ManuscriptLineHeight,
  ManuscriptTypography,
} from "@/lib/features/novelcrafter/manuscriptTypography";
import { cn } from "@/lib/utils/cn";
import { NovelcrafterInlineHelpRow } from "./NovelcrafterHelpButton";
import { NovelcrafterActionTooltip } from "./NovelcrafterActionTooltip";

interface ManuscriptTypographyMenuProps {
  typography: ManuscriptTypography;
  onChangeTypography: (patch: Partial<ManuscriptTypography>) => void;
}

export default function ManuscriptTypographyMenu({
  typography,
  onChangeTypography,
}: ManuscriptTypographyMenuProps) {
  const { t } = useLanguage();

  const fontFamilies: { value: ManuscriptFontFamily; label: string }[] = [
    { value: "serif", label: t("novelcrafterTypographyFontSerif") },
    { value: "sans", label: t("novelcrafterTypographyFontSans") },
    { value: "mono", label: t("novelcrafterTypographyFontMono") },
  ];

  const fontSizes: ManuscriptFontSize[] = ["sm", "md", "lg", "xl"];

  const lineHeights: { value: ManuscriptLineHeight; label: string }[] = [
    { value: "compact", label: t("novelcrafterTypographyLineCompact") },
    { value: "normal", label: t("novelcrafterTypographyLineNormal") },
    { value: "relaxed", label: t("novelcrafterTypographyLineRelaxed") },
  ];

  const optionBtnClass = (active: boolean) =>
    cn(
      "flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap truncate transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
      active
        ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
        : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
    );

  const activeFontLabel =
    fontFamilies.find((f) => f.value === typography.fontFamily)?.label ?? typography.fontFamily;
  const activeLineLabel =
    lineHeights.find((l) => l.value === typography.lineHeight)?.label ?? typography.lineHeight;

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <Popover>
        <NovelcrafterActionTooltip content={t("ncTipTypography")} side="bottom">
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={t("novelcrafterTypographyBtn")}
              data-testid="manuscript-typography-trigger"
              className="touch-target-44 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-(--line) bg-(--raised) hover:bg-(--raised-hover) text-xs text-(--text) font-medium whitespace-nowrap shrink-0 transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            >
              <Type className="w-3.5 h-3.5 text-(--accent) shrink-0" />
              <span>{activeFontLabel}</span>
              <span className="text-(--muted)">·</span>
              <span className="font-semibold text-(--accent)">
                {typography.fontSize.toUpperCase()}
              </span>
              <span className="hidden sm:inline text-(--muted)">· {activeLineLabel}</span>
            </button>
          </PopoverTrigger>
        </NovelcrafterActionTooltip>
        <PopoverContent
          align="start"
          className="w-[min(300px,calc(100vw-2rem))] p-3.5 space-y-3 bg-(--surface) border-(--line)"
        >
          <NovelcrafterInlineHelpRow
            topicId="typography"
            label={
              <span className="text-xs font-semibold text-(--text)">
                {t("novelcrafterTypographyTitle")}
              </span>
            }
          />

          <div className="space-y-1.5">
            <div className="text-xs text-(--muted)">{t("novelcrafterTypographyFontLabel")}</div>
            <div
              role="radiogroup"
              aria-label={t("novelcrafterTypographyFontLabel")}
              className="flex items-center gap-1.5"
            >
              {fontFamilies.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={typography.fontFamily === item.value}
                  onClick={() => onChangeTypography({ fontFamily: item.value })}
                  className={optionBtnClass(typography.fontFamily === item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-(--muted)">{t("novelcrafterTypographySizeLabel")}</div>
            <div
              role="radiogroup"
              aria-label={t("novelcrafterTypographySizeLabel")}
              className="flex items-center gap-1.5"
            >
              {fontSizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={typography.fontSize === size}
                  onClick={() => onChangeTypography({ fontSize: size })}
                  className={optionBtnClass(typography.fontSize === size)}
                >
                  {size.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-(--muted)">
              {t("novelcrafterTypographyLineHeightLabel")}
            </div>
            <div
              role="radiogroup"
              aria-label={t("novelcrafterTypographyLineHeightLabel")}
              className="flex items-center gap-1.5"
            >
              {lineHeights.map((lh) => (
                <button
                  key={lh.value}
                  type="button"
                  role="radio"
                  aria-checked={typography.lineHeight === lh.value}
                  onClick={() => onChangeTypography({ lineHeight: lh.value })}
                  className={optionBtnClass(typography.lineHeight === lh.value)}
                >
                  {lh.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            aria-pressed={typography.paragraphIndent}
            onClick={() => onChangeTypography({ paragraphIndent: !typography.paragraphIndent })}
            className={cn(
              "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
              typography.paragraphIndent
                ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
                : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <Pilcrow className="w-3.5 h-3.5" />
              <span>{t("novelcrafterTypographyIndentLabel")}</span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={typography.typewriterScroll}
            onClick={() => onChangeTypography({ typewriterScroll: !typography.typewriterScroll })}
            data-testid="typography-typewriter-toggle"
            className={cn(
              "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
              typography.typewriterScroll
                ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
                : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5" />
              <span>{t("novelcrafterTypographyTypewriterLabel")}</span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={typography.activeParagraphFocus}
            onClick={() =>
              onChangeTypography({ activeParagraphFocus: !typography.activeParagraphFocus })
            }
            data-testid="typography-active-focus-toggle"
            className={cn(
              "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
              typography.activeParagraphFocus
                ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
                : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)"
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <ScanText className="w-3.5 h-3.5" />
              <span>{t("novelcrafterTypographyActiveFocusLabel")}</span>
            </span>
          </button>
        </PopoverContent>
      </Popover>

      <div className="hidden 2xl:inline-flex items-center rounded-lg border border-(--line) bg-(--raised) p-0.5 text-xs">
        {fontSizes.map((size) => (
          <button
            key={size}
            type="button"
            aria-pressed={typography.fontSize === size}
            onClick={() => onChangeTypography({ fontSize: size })}
            title={`${t("novelcrafterTypographySizeLabel")}: ${size.toUpperCase()}`}
            className={cn(
              "px-1.5 py-0.5 rounded-md font-medium transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
              typography.fontSize === size
                ? "bg-(--accent)/20 text-(--accent)"
                : "text-(--muted) hover:text-(--text)"
            )}
          >
            {size.toUpperCase()}
          </button>
        ))}
      </div>

      <button
        type="button"
        aria-pressed={typography.paragraphIndent}
        onClick={() => onChangeTypography({ paragraphIndent: !typography.paragraphIndent })}
        title={t("novelcrafterTypographyIndentLabel")}
        aria-label={t("novelcrafterTypographyIndentLabel")}
        className={cn(
          "hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg border text-xs transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
          typography.paragraphIndent
            ? "bg-(--accent)/15 border-(--accent) text-(--accent)"
            : "bg-(--raised) border-(--line) text-(--muted) hover:text-(--text)"
        )}
      >
        <Pilcrow className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
