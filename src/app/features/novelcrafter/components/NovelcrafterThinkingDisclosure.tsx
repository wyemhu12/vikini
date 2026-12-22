"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "../../chat/hooks/useLanguage";

export interface NovelcrafterThinkingDisclosureProps {
  content: string;
  defaultOpen?: boolean;
  isStreaming?: boolean;
  className?: string;
}

export function NovelcrafterThinkingDisclosure({
  content,
  defaultOpen = false,
  isStreaming = false,
  className,
}: NovelcrafterThinkingDisclosureProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(defaultOpen);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    if (isStreaming && open && contentRef.current) {
      contentRef.current.scrollTop = contentRef.current.scrollHeight;
    }
  }, [content, isStreaming, open]);

  return (
    <div
      className={cn(
        "rounded-lg border border-(--line) bg-(--raised)/80 px-2.5 py-1.5 text-xs text-(--muted)",
        className
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full inline-flex items-center gap-1.5 text-left font-medium text-(--muted) hover:text-(--text) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) rounded"
      >
        {open ? (
          <ChevronDown aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{t("thinking")}</span>
      </button>
      {open && (
        <div
          id={panelId}
          ref={contentRef}
          className="mt-1.5 border-t border-(--line)/70 pt-1.5 text-xs text-(--muted) italic whitespace-pre-wrap break-words max-h-36 overflow-y-auto custom-scrollbar"
        >
          {content}
        </div>
      )}
    </div>
  );
}
