"use client";

import React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CHAT_TOOLTIPS, type ChatTooltipId } from "@/lib/features/chat/chatTooltips";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

export interface ChatFeatureTooltipProps {
  id: ChatTooltipId;
  children: React.ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  disabled?: boolean;
}

/**
 * Direct hover/focus tooltip for Chat controls (no `?` icon).
 * Renders title, concise 1-sentence description, and 1 practical example.
 */
export function ChatFeatureTooltip({
  id,
  children,
  side = "top",
  align = "center",
  sideOffset = 6,
  disabled = false,
}: ChatFeatureTooltipProps): React.ReactElement {
  const { t } = useLanguage();
  const spec = CHAT_TOOLTIPS[id];
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  return (
    <Tooltip
      open={disabled ? false : open}
      onOpenChange={(next) => {
        if (!disabled) setOpen(next);
      }}
    >
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipPrimitive.Portal>
        <TooltipContent
          side={side}
          align={align}
          sideOffset={sideOffset}
          className="max-w-64 space-y-1 p-2.5 text-xs shadow-lg"
        >
          <p className="font-semibold text-(--text) leading-snug">{t(spec.titleKey)}</p>
          <p className="text-(--muted) leading-relaxed">{t(spec.descKey)}</p>
          <p className="text-(--faint) leading-relaxed border-t border-(--line) pt-1">
            <span className="font-medium text-(--accent)">{t("chatTipExamplePrefix")}</span>{" "}
            {t(spec.exampleKey)}
          </p>
        </TooltipContent>
      </TooltipPrimitive.Portal>
    </Tooltip>
  );
}
