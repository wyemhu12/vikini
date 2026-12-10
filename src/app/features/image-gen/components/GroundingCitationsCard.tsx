"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Globe, Lightbulb } from "lucide-react";
import { sanitizeUrl } from "@/lib/utils/xssProtection";
import type { StudioGroundingMeta } from "@/types/image-gen";

export interface GroundingCitationsCardProps {
  grounding?: StudioGroundingMeta;
  thoughtSummary?: string;
  labels: {
    citationsTitle: string;
    queriesTitle: string;
    thinkingTitle: string;
  };
}

/**
 * Displays validated Google Search grounding citations and collapsible model thought summary.
 */
export function GroundingCitationsCard({
  grounding,
  thoughtSummary,
  labels,
}: GroundingCitationsCardProps) {
  const [showThoughts, setShowThoughts] = useState(false);
  const hasCitations = Boolean(grounding?.citations.length);
  const hasLinks = Boolean(grounding?.suggestionsLinks.length);
  const hasThoughts = Boolean(thoughtSummary?.trim());

  if (!hasCitations && !hasLinks && !hasThoughts) return null;

  return (
    <div className="w-full rounded-xl border border-(--line) bg-(--surface) p-3 space-y-2.5 text-xs">
      {hasCitations && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-(--text)">
            <Globe aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
            {labels.citationsTitle}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {grounding!.citations.map((item) => {
              const safeHref = sanitizeUrl(item.url);
              if (!safeHref || safeHref === "#") return null;
              return (
                <a
                  key={item.url}
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-(--line) bg-(--raised) px-2.5 py-1 text-(--text) hover:border-(--accent) hover:text-(--accent) transition-colors"
                >
                  <span className="max-w-44 truncate">{item.title || item.url}</span>
                  <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
                </a>
              );
            })}
          </div>
        </div>
      )}

      {hasLinks && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-(--muted)">{labels.queriesTitle}:</span>
          {grounding!.suggestionsLinks.map((url) => {
            const safeHref = sanitizeUrl(url);
            if (!safeHref || safeHref === "#") return null;
            return (
              <a
                key={url}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-(--soft) px-2 py-0.5 text-(--accent) hover:underline"
              >
                <span className="max-w-40 truncate">{url}</span>
              </a>
            );
          })}
        </div>
      )}

      {hasThoughts && (
        <div>
          <button
            type="button"
            onClick={() => setShowThoughts((v) => !v)}
            className="inline-flex items-center gap-1.5 font-medium text-(--muted) hover:text-(--text)"
          >
            <Lightbulb aria-hidden="true" className="h-3.5 w-3.5 text-(--accent)" />
            {labels.thinkingTitle}
            {showThoughts ? (
              <ChevronUp aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            )}
          </button>
          {showThoughts && (
            <p className="mt-1.5 rounded-lg bg-(--raised) p-2.5 text-(--muted) whitespace-pre-wrap leading-relaxed">
              {thoughtSummary}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
