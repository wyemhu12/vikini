"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { CustomDimensions } from "@/lib/features/image-gen/modelCapabilities";
import { validateCustomDimensions } from "@/lib/features/image-gen/studioAccessPolicy";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface CustomDimensionsControlProps {
  value: CustomDimensions | null;
  onChange: (dims: CustomDimensions | null) => void;
  disabled?: boolean;
  disabledReason?: string;
}

/**
 * Custom pixel dimension override inputs (256..8192, aspect ratio <= 8:1).
 */
export function CustomDimensionsControl({
  value,
  onChange,
  disabled = false,
  disabledReason,
}: CustomDimensionsControlProps) {
  const { t } = useLanguage();
  const [widthDraft, setWidthDraft] = useState(value ? String(value.width) : "");
  const [heightDraft, setHeightDraft] = useState(value ? String(value.height) : "");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setWidthDraft(value ? String(value.width) : "");
    setHeightDraft(value ? String(value.height) : "");
    setValidationError(null);
  }, [value]);

  const tryCommit = (nextW: string, nextH: string) => {
    setWidthDraft(nextW);
    setHeightDraft(nextH);

    if (!nextW.trim() && !nextH.trim()) {
      setValidationError(null);
      if (value !== null) onChange(null);
      return;
    }
    if (!nextW.trim() || !nextH.trim()) {
      setValidationError(null);
      return;
    }

    const w = Number.parseInt(nextW, 10);
    const h = Number.parseInt(nextH, 10);
    const check = validateCustomDimensions({ width: w, height: h });
    if (!check.valid) {
      setValidationError(check.reason || t("studioCustomDimInvalid"));
      return;
    }
    setValidationError(null);
    onChange({ width: w, height: h });
  };

  return (
    <section
      className={cn(
        "space-y-1.5 rounded-xl border border-(--line) bg-(--raised)/60 p-2.5",
        disabled && "opacity-55"
      )}
      title={disabled ? disabledReason : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-(--text)">{t("studioCustomDimensions")}</span>
        {(value || widthDraft || heightDraft) && !disabled && (
          <button
            type="button"
            onClick={() => {
              setWidthDraft("");
              setHeightDraft("");
              setValidationError(null);
              onChange(null);
            }}
            aria-label={t("studioCustomDimClear")}
            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-medium text-(--muted) hover:text-(--text)"
          >
            <X aria-hidden="true" className="h-3 w-3" />
            {t("studioCustomDimClear")}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <label className="flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--surface) px-2 py-1">
          <span className="text-xs font-medium text-(--muted)">{t("studioWidthLabel")}</span>
          <input
            type="number"
            inputMode="numeric"
            min={256}
            max={8192}
            disabled={disabled}
            placeholder="1024"
            aria-label={t("studioWidthLabel")}
            value={widthDraft}
            onChange={(e) => tryCommit(e.target.value, heightDraft)}
            className="w-full bg-transparent text-xs text-(--text) focus:outline-none disabled:cursor-not-allowed"
          />
        </label>
        <label className="flex items-center gap-1.5 rounded-lg border border-(--line) bg-(--surface) px-2 py-1">
          <span className="text-xs font-medium text-(--muted)">{t("studioHeightLabel")}</span>
          <input
            type="number"
            inputMode="numeric"
            min={256}
            max={8192}
            disabled={disabled}
            placeholder="1024"
            aria-label={t("studioHeightLabel")}
            value={heightDraft}
            onChange={(e) => tryCommit(widthDraft, e.target.value)}
            className="w-full bg-transparent text-xs text-(--text) focus:outline-none disabled:cursor-not-allowed"
          />
        </label>
      </div>

      {disabled && disabledReason ? (
        <p className="text-xs text-(--muted)">{disabledReason}</p>
      ) : validationError ? (
        <p className="text-xs text-(--danger)">{validationError}</p>
      ) : value ? (
        <p className="text-xs text-(--accent)">{t("studioCustomDimActiveHint")}</p>
      ) : (
        <p className="text-xs text-(--faint)">{t("studioCustomDimHint")}</p>
      )}
    </section>
  );
}
