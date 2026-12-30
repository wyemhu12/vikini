"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion, useDragControls, useReducedMotion, type PanInfo } from "framer-motion";
import { X } from "lucide-react";
import { useIsDesktop } from "@/lib/hooks/useIsDesktop";
import { useLanguage } from "@/lib/store/languageStore";
import { cn } from "@/lib/utils/cn";
import { TRANSITION } from "@/lib/utils/motion";
import {
  resolveSheetSide,
  shouldDismissBottomSheet,
  type ResolvedSheetSide,
  type SheetSide,
  type SheetSize,
} from "./sheetGesture";

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetPortal = DialogPrimitive.Portal;

export const SheetOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className = "", ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-(--z-drawer) bg-(--overlay) backdrop-blur-xs data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
));
SheetOverlay.displayName = DialogPrimitive.Overlay.displayName;

export interface SheetContentProps extends React.ComponentPropsWithoutRef<
  typeof DialogPrimitive.Content
> {
  side?: SheetSide;
  size?: SheetSize;
  showDragHandle?: boolean;
  disableSwipeDismiss?: boolean;
  closeLabel?: string;
  hideCloseButton?: boolean;
}

const BASE_SURFACE_CLASSES =
  "fixed z-(--z-drawer) flex flex-col bg-(--surface) text-(--text) shadow-(--shadow-elevated) focus:outline-none";

const STATIC_SIDE_TRANSITION_CLASSES =
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:duration-[220ms] data-[state=closed]:duration-[150ms] animate-ease-drawer";

const SIDE_LAYOUT_CLASSES: Record<ResolvedSheetSide, string> = {
  left: "inset-y-0 left-0 h-full w-[86vw] max-w-[320px] border-r border-(--line)",
  right:
    "inset-y-0 right-0 h-full w-[90vw] max-w-[400px] md:w-[clamp(320px,36vw,520px)] md:max-w-none border-l border-(--line)",
  bottom:
    "inset-x-0 bottom-0 w-full rounded-t-2xl border-t border-(--line) pb-[env(safe-area-inset-bottom)]",
};

const SIDE_MOTION_CLASSES: Record<"left" | "right", string> = {
  left: "data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left",
  right: "data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right",
};

const REDUCED_SIDE_MOTION_CLASSES = "data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0";

const BOTTOM_SIZE_CLASSES: Record<SheetSize, string> = {
  auto: "max-h-[82dvh]",
  half: "max-h-[55dvh]",
  full: "h-[90dvh]",
};

export const SheetContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  SheetContentProps
>(
  (
    {
      side = "right",
      size = "auto",
      showDragHandle,
      disableSwipeDismiss = false,
      closeLabel,
      hideCloseButton = false,
      className,
      children,
      ...props
    },
    ref
  ) => {
    const { t } = useLanguage();
    const isDesktop = useIsDesktop();
    const prefersReducedMotion = useReducedMotion();
    const dragControls = useDragControls();
    const contentElRef = React.useRef<HTMLDivElement | null>(null);
    const dismissCloseRef = React.useRef<HTMLButtonElement | null>(null);
    const isDraggingRef = React.useRef(false);
    const [isSwipeDismissing, setIsSwipeDismissing] = React.useState(false);

    React.useEffect(() => {
      setIsSwipeDismissing(false);
      return () => {
        isDraggingRef.current = false;
        setIsSwipeDismissing(false);
      };
    }, []);

    const resolvedSide = resolveSheetSide(side, isDesktop);
    const shouldShowDragHandle = showDragHandle ?? resolvedSide === "bottom";
    const enableSwipeDismiss = !disableSwipeDismiss;
    const resolvedCloseLabel = closeLabel ?? t("close");
    const closePositionClass =
      resolvedSide === "bottom" && shouldShowDragHandle ? "top-8 right-3" : "top-3 right-3";

    const handleDragHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!enableSwipeDismiss || !e.isPrimary || e.button > 0 || isDraggingRef.current) return;
      dragControls.start(e);
    };

    const handleDragStart = () => {
      isDraggingRef.current = true;
      setIsSwipeDismissing(false);
    };

    const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      isDraggingRef.current = false;
      const height = contentElRef.current?.getBoundingClientRect().height;
      if (shouldDismissBottomSheet(info, height)) {
        setIsSwipeDismissing(true);
        dismissCloseRef.current?.click();
      }
    };

    const closeButton = !hideCloseButton && (
      <DialogPrimitive.Close
        aria-label={resolvedCloseLabel}
        className={cn(
          "touch-target-44 absolute z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-(--muted) transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 hover:bg-(--raised) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
          closePositionClass
        )}
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </DialogPrimitive.Close>
    );

    if (resolvedSide === "bottom") {
      return (
        <SheetPortal>
          <SheetOverlay />
          <DialogPrimitive.Content ref={ref} asChild {...props}>
            <motion.div
              ref={contentElRef}
              data-sheet-side="bottom"
              data-sheet-size={size}
              className={cn(
                BASE_SURFACE_CLASSES,
                SIDE_LAYOUT_CLASSES.bottom,
                BOTTOM_SIZE_CLASSES[size],
                prefersReducedMotion
                  ? "data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
                  : "data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom animate-ease-drawer",
                className
              )}
              initial={prefersReducedMotion ? { opacity: 0 } : { y: "100%" }}
              animate={prefersReducedMotion ? { opacity: 1 } : { y: 0 }}
              transition={prefersReducedMotion ? TRANSITION.REDUCED_FADE : TRANSITION.DRAWER_OPEN}
              drag={enableSwipeDismiss ? "y" : false}
              dragControls={dragControls}
              dragListener={false}
              dragDirectionLock
              dragConstraints={{ top: 0 }}
              dragElastic={{ top: 0.08, bottom: 1 }}
              dragSnapToOrigin={!isSwipeDismissing}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              {shouldShowDragHandle && (
                <div
                  data-testid="sheet-drag-handle"
                  data-sheet-drag-handle=""
                  aria-hidden="true"
                  onPointerDown={handleDragHandlePointerDown}
                  className={cn(
                    "flex w-full shrink-0 items-center justify-center py-2.5",
                    enableSwipeDismiss && "cursor-grab touch-none active:cursor-grabbing"
                  )}
                >
                  <span className="h-1 w-10 rounded-full bg-(--line)" />
                </div>
              )}
              {children}
              {closeButton}
              <DialogPrimitive.Close asChild>
                <button
                  ref={dismissCloseRef}
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  className="hidden"
                />
              </DialogPrimitive.Close>
            </motion.div>
          </DialogPrimitive.Content>
        </SheetPortal>
      );
    }

    const motionClass = prefersReducedMotion
      ? REDUCED_SIDE_MOTION_CLASSES
      : SIDE_MOTION_CLASSES[resolvedSide];

    return (
      <SheetPortal>
        <SheetOverlay />
        <DialogPrimitive.Content
          ref={ref}
          data-sheet-side={resolvedSide}
          className={cn(
            BASE_SURFACE_CLASSES,
            STATIC_SIDE_TRANSITION_CLASSES,
            SIDE_LAYOUT_CLASSES[resolvedSide],
            motionClass,
            className
          )}
          {...props}
        >
          {children}
          {closeButton}
        </DialogPrimitive.Content>
      </SheetPortal>
    );
  }
);
SheetContent.displayName = DialogPrimitive.Content.displayName;

export function SheetHeader({ className = "", ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`flex flex-col gap-1 border-b border-(--line) px-4 py-3 ${className}`}
      {...props}
    />
  );
}

export const SheetTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className = "", ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={`text-sm font-semibold text-(--text) ${className}`}
    {...props}
  />
));
SheetTitle.displayName = DialogPrimitive.Title.displayName;

export const SheetDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className = "", ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={`text-xs text-(--muted) ${className}`}
    {...props}
  />
));
SheetDescription.displayName = DialogPrimitive.Description.displayName;
