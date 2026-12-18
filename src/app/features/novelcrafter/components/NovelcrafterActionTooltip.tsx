// /app/features/novelcrafter/components/NovelcrafterActionTooltip.tsx
"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

const NovelcrafterTooltipProviderContext = createContext(false);

export function useHasNovelcrafterTooltipProvider(): boolean {
  return useContext(NovelcrafterTooltipProviderContext);
}

export interface NovelcrafterTooltipProviderProps {
  delayDuration?: number;
  skipDelayDuration?: number;
  children: React.ReactNode;
}

export function NovelcrafterTooltipProvider({
  delayDuration = 150,
  skipDelayDuration = 300,
  children,
}: NovelcrafterTooltipProviderProps): React.ReactElement {
  return (
    <NovelcrafterTooltipProviderContext.Provider value={true}>
      <TooltipPrimitive.Provider
        delayDuration={delayDuration}
        skipDelayDuration={skipDelayDuration}
      >
        {children}
      </TooltipPrimitive.Provider>
    </NovelcrafterTooltipProviderContext.Provider>
  );
}

export interface NovelcrafterActionTooltipProps {
  content?: string | null;
  children: React.ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  disabled?: boolean;
}

export function isTriggerChildDisabled(node: React.ReactElement): boolean {
  const props = node.props as {
    disabled?: boolean;
    asChild?: boolean;
    children?: React.ReactNode;
  } | null;
  if (props?.disabled) return true;
  if (props?.asChild && React.isValidElement(props.children)) {
    return Boolean((props.children.props as { disabled?: boolean } | null)?.disabled);
  }
  return false;
}

function NovelcrafterActionTooltipInner({
  content,
  children,
  side = "top",
  align = "center",
  sideOffset = 6,
  disabled = false,
}: Omit<NovelcrafterActionTooltipProps, "content"> & { content: string }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const hasProvider = useHasNovelcrafterTooltipProvider();
  const effectiveDisabled = disabled || isTriggerChildDisabled(children);

  useEffect(() => {
    if (effectiveDisabled) {
      setOpen(false);
    }
  }, [effectiveDisabled]);

  const effectiveOpen = effectiveDisabled ? false : open;

  const tree = (
    <TooltipPrimitive.Root
      open={effectiveOpen}
      onOpenChange={(next) => setOpen(effectiveDisabled ? false : next)}
    >
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      {!effectiveDisabled && effectiveOpen && (
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            align={align}
            sideOffset={sideOffset}
            collisionPadding={12}
            className="z-(--z-popover) max-w-[min(260px,calc(100vw-1.5rem))] rounded-lg border border-(--line) bg-(--surface) px-2.5 py-1.5 text-xs font-medium leading-snug text-(--text) shadow-md pointer-events-none select-none animate-in fade-in-0 zoom-in-95"
          >
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      )}
    </TooltipPrimitive.Root>
  );

  return hasProvider ? tree : <NovelcrafterTooltipProvider>{tree}</NovelcrafterTooltipProvider>;
}

/** Unified hover/focus action tooltip wrapping child triggers via asChild with zero extra DOM nodes. */
export function NovelcrafterActionTooltip({
  content,
  children,
  side = "top",
  align = "center",
  sideOffset = 6,
  disabled = false,
}: NovelcrafterActionTooltipProps): React.ReactElement {
  const trimmed = content?.trim() ?? "";
  if (!trimmed) {
    return children;
  }

  return (
    <NovelcrafterActionTooltipInner
      content={trimmed}
      side={side}
      align={align}
      sideOffset={sideOffset}
      disabled={disabled}
    >
      {children}
    </NovelcrafterActionTooltipInner>
  );
}

export default NovelcrafterActionTooltip;
