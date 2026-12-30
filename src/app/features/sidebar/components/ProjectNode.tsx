"use client";

import React, { useState, useEffect, useRef } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronRight, Plus, MoreHorizontal, Pencil, Download, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { ProjectWithStats } from "@/types/projects";
import type { FrontendConversation } from "@/app/features/chat/hooks/useConversation";
import { ProjectIcon } from "@/components/features/projects/ProjectIcon";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { downloadConversationById } from "@/lib/utils/download";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

interface ProjectNodeProps {
  /** Project data */
  project: ProjectWithStats;
  /** Conversations belonging to this project */
  conversations: FrontendConversation[];
  /** Currently active conversation ID */
  activeConversationId: string | null;
  /** When the project is selected (opens project view) */
  onSelect: (projectId: string) => void;
  /** When a conversation is selected */
  onSelectConversation: (id: string) => void;
  /** When creating a new chat in this project */
  onNewChat: (projectId: string) => void;
  /** When renaming a conversation */
  onRenameConversation?: (id: string) => void;
  /** When deleting a conversation */
  onDeleteConversation?: (id: string) => void;
}

/**
 * Expandable project node in sidebar with nested conversations
 */
export function ProjectNode({
  project,
  conversations,
  activeConversationId,
  onSelect,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onDeleteConversation,
}: ProjectNodeProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    try {
      const stored = localStorage.getItem(`project-expanded-${project.id}`);
      if (stored !== null) {
        setIsExpanded(stored === "true");
      }
    } catch {
      // Safe fallback when storage is unavailable
    }
  }, [project.id]);

  // Auto-expand if a chat in this project is active (guarded to avoid no-op re-renders)
  useEffect(() => {
    if (activeConversationId && conversations.some((c) => c.id === activeConversationId)) {
      setIsExpanded((prev) => {
        if (prev) return prev; // Already expanded - bail out, no re-render
        try {
          localStorage.setItem(`project-expanded-${project.id}`, "true");
        } catch {
          // Safe fallback when storage is unavailable
        }
        return true;
      });
    }
  }, [activeConversationId, conversations, project.id]);

  const [isExporting, setIsExporting] = useState(false);
  const isExportingRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const toggleExpand = () => {
    const newState = !isExpanded;
    setIsExpanded(newState);
    try {
      localStorage.setItem(`project-expanded-${project.id}`, String(newState));
    } catch {
      // Safe fallback when storage is unavailable
    }
  };

  const handleExport = async (conv: FrontendConversation) => {
    if (isExportingRef.current) return;
    isExportingRef.current = true;
    if (isMountedRef.current) setIsExporting(true);
    try {
      await downloadConversationById(conv.id, conv.title || "conversation");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Unknown error";
      logger.error("[ProjectNode] Export failed:", message);
      toast.error(t("exportFailed") || message, {
        action: { label: t("tryAgain"), onClick: () => void handleExport(conv) },
      });
    } finally {
      isExportingRef.current = false;
      if (isMountedRef.current) setIsExporting(false);
    }
  };

  return (
    <div className="mb-1">
      {/* Project header */}
      <div
        className={cn(
          "flex items-center gap-1 px-2 py-1.5 rounded-lg cursor-pointer group",
          "hover:bg-(--raised) transition-colors",
          isExpanded && "bg-(--raised)/50"
        )}
      >
        {/* Expand chevron */}
        <button
          type="button"
          onClick={toggleExpand}
          className="inline-flex h-9 w-9 md:h-6 md:w-6 items-center justify-center hover:bg-(--raised-hover) rounded shrink-0 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          aria-expanded={isExpanded}
          aria-label={isExpanded ? t("collapse") : t("expand")}
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "h-3.5 w-3.5 text-(--muted) transition-transform duration-150 motion-reduce:transition-none",
              isExpanded && "rotate-90"
            )}
          />
        </button>

        {/* Project icon + name - clicking opens project view */}
        <button
          type="button"
          onClick={() => onSelect(project.id)}
          className="flex items-center gap-2 flex-1 min-w-0 min-h-9 md:min-h-0 text-left rounded-md focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
        >
          <ProjectIcon icon={project.icon} color={project.color} size="sm" />
          <span className="text-sm truncate">{project.name}</span>
        </button>

        {/* Action buttons (always accessible on touch/keyboard; hover on desktop) */}
        <div className="flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNewChat(project.id);
            }}
            className="inline-flex h-9 w-9 md:h-6 md:w-6 items-center justify-center hover:bg-(--raised-hover) rounded text-(--muted) hover:text-(--text) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
            title={t("newChat")}
            aria-label={t("newChat")}
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Nested conversations */}
      {isExpanded && (
        <div className="ml-4 mt-0.5 space-y-0.5 border-l border-(--line)/40 pl-2">
          {conversations.length === 0 ? (
            <div className="px-2 py-2 text-xs text-(--muted)">{t("projectNoChatsYet")}</div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className={cn(
                  "flex items-center group/chat rounded-md",
                  "hover:bg-(--raised) transition-colors",
                  conv.id === activeConversationId && "bg-(--raised) text-(--text)"
                )}
              >
                {/* Chat title - clickable */}
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className={cn(
                    "flex-1 min-w-0 min-h-9 md:min-h-0 px-2 py-1.5 text-sm text-left truncate rounded-md focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                    conv.id === activeConversationId && "font-medium"
                  )}
                >
                  {conv.title || t("newChat")}
                </button>

                {/* Radix Dropdown Menu */}
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <button
                      type="button"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={t("conversationOptions")}
                      className={cn(
                        "inline-flex h-9 w-9 md:h-6 md:w-6 items-center justify-center mr-1 rounded transition-colors focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none",
                        "text-(--muted) hover:text-(--text) hover:bg-(--raised-hover)",
                        "opacity-100 md:opacity-0 md:group-hover/chat:opacity-100 md:group-focus-within/chat:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                      )}
                    >
                      <MoreHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </DropdownMenu.Trigger>

                  <DropdownMenu.Portal>
                    <DropdownMenu.Content
                      className="z-(--z-popover) min-w-48 rounded-xl bg-(--surface)/95 backdrop-blur-xl border border-(--line) shadow-(--shadow-elevated) overflow-hidden ring-1 ring-(--line) py-1.5 origin-(--radix-dropdown-menu-content-transform-origin) data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2"
                      align="end"
                      sideOffset={5}
                    >
                      {onRenameConversation && (
                        <DropdownMenu.Item
                          onClick={() => onRenameConversation(conv.id)}
                          className="flex w-full items-center px-4 py-2.5 text-xs font-bold text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors cursor-pointer outline-none data-highlighted:bg-(--raised) data-highlighted:text-(--text)"
                        >
                          <Pencil className="w-4 h-4 mr-2" />
                          {t("projectRename")}
                        </DropdownMenu.Item>
                      )}

                      <DropdownMenu.Item
                        disabled={isExporting}
                        onClick={() => handleExport(conv)}
                        className="flex w-full items-center px-4 py-2.5 text-xs font-bold text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors cursor-pointer outline-none data-highlighted:bg-(--raised) data-highlighted:text-(--text) disabled:opacity-50"
                      >
                        <Download className="w-4 h-4 mr-2" />
                        {t("projectExport")}
                      </DropdownMenu.Item>

                      {onDeleteConversation && (
                        <>
                          <DropdownMenu.Separator className="h-px bg-(--line) my-1 mx-2" />

                          <DropdownMenu.Item
                            onClick={() => onDeleteConversation(conv.id)}
                            className="flex w-full items-center px-4 py-2.5 text-xs font-bold text-(--danger) hover:text-(--danger) hover:bg-(--danger)/10 transition-colors cursor-pointer outline-none data-highlighted:bg-(--danger)/10 data-highlighted:text-(--danger)"
                          >
                            <Trash2 className="w-4 h-4 mr-2" />
                            {t("projectDelete")}
                          </DropdownMenu.Item>
                        </>
                      )}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default ProjectNode;
