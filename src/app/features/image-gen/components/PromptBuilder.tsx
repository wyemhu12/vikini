"use client";

import { useState, useMemo, useCallback } from "react";
import {
  Camera,
  Sun,
  Palette,
  Smile,
  Crosshair,
  ChevronDown,
  ChevronUp,
  Wand2,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { TranslationKey } from "@/lib/utils/translations";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface PromptBuilderProps {
  onBuildPrompt: (prompt: string) => void;
}

interface FieldOption {
  id: string;
  labelKey: TranslationKey;
  icon?: string;
}

const LIGHTING_OPTIONS: FieldOption[] = [
  { id: "natural", labelKey: "pbLightNatural", icon: "" },
  { id: "studio", labelKey: "pbLightStudio", icon: "" },
  { id: "dramatic", labelKey: "pbLightDramatic", icon: "" },
  { id: "neon", labelKey: "pbLightNeon", icon: "" },
  { id: "golden-hour", labelKey: "pbLightGolden", icon: "" },
  { id: "backlit", labelKey: "pbLightBacklit", icon: "" },
  { id: "moonlight", labelKey: "pbLightMoonlight", icon: "" },
];

const CAMERA_OPTIONS: FieldOption[] = [
  { id: "close-up", labelKey: "pbCamCloseup", icon: "" },
  { id: "wide-angle", labelKey: "pbCamWide", icon: "" },
  { id: "aerial", labelKey: "pbCamAerial", icon: "" },
  { id: "macro", labelKey: "pbCamMacro", icon: "" },
  { id: "portrait", labelKey: "pbCamPortrait", icon: "" },
  { id: "fish-eye", labelKey: "pbCamFisheye", icon: "" },
  { id: "low-angle", labelKey: "pbCamLowAngle", icon: "" },
];

const MOOD_OPTIONS: FieldOption[] = [
  { id: "joyful", labelKey: "pbMoodJoyful", icon: "" },
  { id: "dark", labelKey: "pbMoodDark", icon: "" },
  { id: "mysterious", labelKey: "pbMoodMysterious", icon: "" },
  { id: "serene", labelKey: "pbMoodSerene", icon: "" },
  { id: "epic", labelKey: "pbMoodEpic", icon: "" },
  { id: "nostalgic", labelKey: "pbMoodNostalgic", icon: "" },
  { id: "dreamy", labelKey: "pbMoodDreamy", icon: "" },
];

const COLOR_OPTIONS: FieldOption[] = [
  { id: "vibrant", labelKey: "pbColorVibrant", icon: "" },
  { id: "pastel", labelKey: "pbColorPastel", icon: "" },
  { id: "monochrome", labelKey: "pbColorMono", icon: "" },
  { id: "earth-tones", labelKey: "pbColorEarth", icon: "" },
  { id: "neon", labelKey: "pbColorNeon", icon: "" },
  { id: "warm", labelKey: "pbColorWarm", icon: "" },
  { id: "cool", labelKey: "pbColorCool", icon: "" },
];

function ChipSelector({
  options,
  selected,
  onSelect,
  t,
}: {
  options: FieldOption[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  t: (key: TranslationKey) => string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => (
        <button
          key={opt.id}
          onClick={() => onSelect(selected === opt.id ? null : opt.id)}
          className={cn(
            "px-2 py-1 rounded-full text-xs font-medium border transition-colors",
            selected === opt.id
              ? "bg-(--soft) border-(--accent)/40 text-(--accent) ring-1 ring-(--accent)/30"
              : "bg-(--surface) border-(--line) text-(--muted) hover:bg-(--soft) hover:border-(--accent)/20"
          )}
        >
          {opt.icon && <span className="mr-0.5">{opt.icon}</span>}
          {t(opt.labelKey)}
        </button>
      ))}
    </div>
  );
}

export default function PromptBuilder({ onBuildPrompt }: PromptBuilderProps) {
  const { t } = useLanguage();
  const [subject, setSubject] = useState("");
  const [lighting, setLighting] = useState<string | null>(null);
  const [camera, setCamera] = useState<string | null>(null);
  const [mood, setMood] = useState<string | null>(null);
  const [colorPalette, setColorPalette] = useState<string | null>(null);
  const [expandedSection, setExpandedSection] = useState<string | null>("lighting");

  // Build the final prompt from structured fields
  const builtPrompt = useMemo(() => {
    const parts: string[] = [];

    if (subject.trim()) {
      parts.push(subject.trim());
    }

    if (lighting) {
      const opt = LIGHTING_OPTIONS.find((o) => o.id === lighting);
      if (opt) parts.push(`${t(opt.labelKey)} lighting`);
    }

    if (camera) {
      const opt = CAMERA_OPTIONS.find((o) => o.id === camera);
      if (opt) parts.push(`${t(opt.labelKey)} shot`);
    }

    if (mood) {
      const opt = MOOD_OPTIONS.find((o) => o.id === mood);
      if (opt) parts.push(`${t(opt.labelKey)} mood`);
    }

    if (colorPalette) {
      const opt = COLOR_OPTIONS.find((o) => o.id === colorPalette);
      if (opt) parts.push(`${t(opt.labelKey)} color palette`);
    }

    return parts.join(", ");
  }, [subject, lighting, camera, mood, colorPalette, t]);

  const handleBuild = useCallback(() => {
    if (builtPrompt.trim()) {
      onBuildPrompt(builtPrompt);
    }
  }, [builtPrompt, onBuildPrompt]);

  const toggleSection = (section: string) => {
    setExpandedSection((prev) => (prev === section ? null : section));
  };

  const sections: {
    id: string;
    labelKey: TranslationKey;
    icon: typeof Sun;
    options: FieldOption[];
    value: string | null;
    onChange: (val: string | null) => void;
  }[] = [
    {
      id: "lighting",
      labelKey: "pbLighting",
      icon: Sun,
      options: LIGHTING_OPTIONS,
      value: lighting,
      onChange: setLighting,
    },
    {
      id: "camera",
      labelKey: "pbCamera",
      icon: Camera,
      options: CAMERA_OPTIONS,
      value: camera,
      onChange: setCamera,
    },
    {
      id: "mood",
      labelKey: "pbMood",
      icon: Smile,
      options: MOOD_OPTIONS,
      value: mood,
      onChange: setMood,
    },
    {
      id: "color",
      labelKey: "pbColor",
      icon: Palette,
      options: COLOR_OPTIONS,
      value: colorPalette,
      onChange: setColorPalette,
    },
  ];

  return (
    <div className="space-y-3">
      {/* Subject textarea */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-(--muted) flex items-center gap-1.5">
          <Crosshair className="w-3 h-3" />
          {t("pbSubject")}
        </Label>
        <Textarea
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={t("pbSubjectPlaceholder")}
          className="h-20 resize-none bg-(--surface) border-(--line) text-xs focus-visible:ring-1"
        />
      </div>

      {/* Attribute sections - collapsible */}
      {sections.map((section) => {
        const Icon = section.icon;
        const isExpanded = expandedSection === section.id;
        return (
          <div key={section.id} className="border border-(--line) rounded-lg overflow-hidden">
            <button
              onClick={() => toggleSection(section.id)}
              className="w-full flex items-center justify-between px-3 py-2 bg-(--surface) hover:bg-(--raised) transition-colors"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-(--muted)">
                <Icon className="w-3 h-3" />
                {t(section.labelKey)}
                {section.value &&
                  (() => {
                    const matched = section.options.find((o) => o.id === section.value);
                    return matched ? (
                      <span className="px-1.5 py-0.5 rounded-full bg-(--soft) text-(--accent) text-xs font-medium">
                        {t(matched.labelKey)}
                      </span>
                    ) : null;
                  })()}
              </span>
              {isExpanded ? (
                <ChevronUp className="w-3 h-3 text-(--muted)" />
              ) : (
                <ChevronDown className="w-3 h-3 text-(--muted)" />
              )}
            </button>
            {isExpanded && (
              <div className="px-3 py-2">
                <ChipSelector
                  options={section.options}
                  selected={section.value}
                  onSelect={section.onChange}
                  t={t}
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Preview */}
      {builtPrompt && (
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-(--muted)">{t("pbPreview")}</Label>
          <div className="p-2.5 rounded-lg bg-(--surface) border border-(--line) text-xs text-(--muted) leading-relaxed font-mono">
            &quot;{builtPrompt}&quot;
          </div>
        </div>
      )}

      {/* Build button */}
      <button
        type="button"
        onClick={handleBuild}
        disabled={!builtPrompt.trim()}
        className={cn(
          "w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-[background-color,color,opacity,box-shadow,scale] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
          builtPrompt.trim()
            ? "bg-(--accent) text-(--on-accent) hover:opacity-95 shadow-lg hover:shadow-xl pointer-fine:hover:scale-[1.01] active:scale-[0.97] motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
            : "bg-(--raised) text-(--muted) cursor-not-allowed"
        )}
      >
        <Wand2 className="w-4 h-4" />
        {t("pbBuildPrompt")}
      </button>
    </div>
  );
}
