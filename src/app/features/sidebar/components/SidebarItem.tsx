// /app/features/sidebar/components/SidebarItem.tsx
"use client";

import React, { memo, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { MoreVertical, Pencil, Trash2, Download, Loader2 } from "lucide-react";
import TitleItem from "@/app/features/chat/components/TitleItem";
import { TRANSITION } from "@/lib/utils/motion";
import { downloadConversationById } from "@/lib/utils/download";
import { toast } from "@/lib/store/toastStore";
import { cn } from "@/lib/utils/cn";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

interface SidebarItemProps {
  conversation: { id: string; title?: string };
  isActive: boolean;
  isDeleting?: boolean;
  onSelect: (id: string) => void;
  onRename: (id: string) => void;
  onDelete: (id: string) => void;
}

function SidebarItem({
  conversation,
  isActive,
  isDeleting = false,
  onSelect,
  onRename,
  onDelete,
}: SidebarItemProps) {
  const c = conversation;
  const { t } = useLanguage();
  const shouldReduce = useReducedMotion();
  const [isDownloading, setIsDownloading] = useState(false);
  const isDownloadingRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const runDownload = async () => {
    if (isDownloadingRef.current) return;
    isDownloadingRef.current = true;
    if (isMountedRef.current) setIsDownloading(true);
    try {
      await downloadConversationById(c.id, c.title || "conversation");
      toast.success(t("downloadComplete"));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t("downloadFailed");
      toast.error(message, {
        action: { label: t("tryAgain"), onClick: () => void runDownload() },
      });
    } finally {
      isDownloadingRef.current = false;
      if (isMountedRef.current) setIsDownloading(false);
    }
  };

  const handleDownloadClick = async (e: React.MouseEvent) => {
    e.preventDefault(); // Prevent closing immediately if needed, but Radix handles this
    await runDownload();
  };

  return (
    <motion.div
      initial={false}
      animate={
        shouldReduce ? { opacity: 1 } : { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" }
      }
      exit={
        shouldReduce
          ? { opacity: 0, transition: TRANSITION.REDUCED_FADE }
          : {
              opacity: 0,
              transform: "translate3d(-32px, 0, 0) scale(0.95)",
              transition: TRANSITION.EXIT_FAST,
            }
      }
      className={cn(
        "relative group w-full px-2 transition-[opacity,scale] duration-150 ease-out",
        isDeleting && "opacity-40 scale-[0.97] pointer-events-none"
      )}
    >
      <button
        className={`relative flex w-full items-center justify-between gap-1.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none ${
          isActive
            ? "text-(--text) font-medium sidebar-accent-active border border-transparent"
            : "text-(--muted) hover:text-(--text) sidebar-accent-bar border border-transparent"
        }`}
        onClick={() => onSelect?.(c.id)}
        type="button"
      >
        <span className="flex-1 flex items-center gap-2 min-w-0 pr-6">
          <TitleItem id={c.id} defaultTitle={c.title} isActive={isActive} />
        </span>
      </button>

      {/* Radix Dropdown */}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className={`absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 md:h-7 md:w-7 items-center justify-center rounded-md hover:bg-(--raised) cursor-pointer transition-opacity duration-200 z-10 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none ${
              isActive
                ? "opacity-100 text-(--text)"
                : "opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 text-(--muted) hover:text-(--text)"
            }`}
            aria-label={c.title ? `${t("optionsFor")} ${c.title}` : t("conversationOptions")}
            onClick={(e) => e.stopPropagation()}
          >
            <MoreVertical aria-hidden="true" className="w-5 h-5" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="z-(--z-popover) min-w-48 rounded-xl bg-(--surface)/95 backdrop-blur-xl border border-(--line) shadow-(--shadow-elevated) overflow-hidden ring-1 ring-(--line) py-1.5 origin-(--radix-dropdown-menu-content-transform-origin) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2"
            align="end"
            sideOffset={5}
          >
            <DropdownMenu.Item
              onClick={(_e) => {
                if (typeof onRename === "function") onRename(c.id);
              }}
              className="flex w-full items-center px-4 py-2.5 text-xs font-bold text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors cursor-pointer outline-none data-highlighted:bg-(--raised) data-highlighted:text-(--text)"
            >
              <Pencil className="w-4 h-4 mr-2" />
              {t("rename")}
            </DropdownMenu.Item>

            <DropdownMenu.Item
              onClick={handleDownloadClick}
              disabled={isDownloading}
              className="flex w-full items-center px-4 py-2.5 text-xs font-bold text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors cursor-pointer outline-none data-highlighted:bg-(--raised) data-highlighted:text-(--text) disabled:opacity-50"
            >
              {isDownloading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Download className="w-4 h-4 mr-2" />
              )}
              {isDownloading ? t("downloading") : t("exportTxt")}
            </DropdownMenu.Item>

            <DropdownMenu.Separator className="h-px bg-(--line) my-1 mx-2" />

            <DropdownMenu.Item
              onClick={(_e) => {
                if (typeof onDelete === "function") onDelete(c.id);
              }}
              className="flex w-full items-center px-4 py-2.5 text-xs font-bold text-(--danger) hover:text-(--danger) hover:bg-(--danger)/10 transition-colors cursor-pointer outline-none data-highlighted:bg-(--danger)/10 data-highlighted:text-(--danger)"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              {t("delete")}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </motion.div>
  );
}

export default memo(SidebarItem);
