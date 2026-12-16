"use client";

import React, { useMemo } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { FilePlus, Plus, MoreHorizontal, Pencil, Download, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { ProjectWithStats } from "@/types/projects";
import type { FrontendConversation } from "@/app/features/chat/hooks/useConversation";
import { downloadConversationById } from "@/lib/utils/download";
import { toast } from "@/lib/store/toastStore";
import { ProjectIcon } from "@/components/features/projects/ProjectIcon";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";

interface ProjectChatViewProps {
  /** Current project */
  project: ProjectWithStats;
  /** Conversations in this project */
  conversations: FrontendConversation[];
  /** Create new chat in this project */
  onNewChat: () => void;
  /** Select a conversation */
  onSelectConversation: (id: string) => void;
  /** Open project settings/KB page */
  onOpenSettings: () => void;
  /** Rename a conversation */
  onRenameConversation?: (id: string) => void;
  /** Delete a conversation */
  onDeleteConversation?: (id: string) => void;
}

/**
 * Project chat view - ChatGPT-style project landing page
 */
export function ProjectChatView({
  project,
  conversations,
  onNewChat,
  onSelectConversation,
  onOpenSettings,
  onRenameConversation,
  onDeleteConversation,
}: ProjectChatViewProps) {
  const { t, language } = useLanguage();

  // Sort conversations by updatedAt (newest first)
  const sortedConversations = useMemo(() => {
    return [...conversations].sort((a, b) => {
      const aTime = a.updatedAt || a.createdAt || 0;
      const bTime = b.updatedAt || b.createdAt || 0;
      return bTime - aTime;
    });
  }, [conversations]);

  // Format date for display
  const formatDate = (timestamp: number | undefined) => {
    if (!timestamp) return "";
    const date = new Date(timestamp);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return t("projectDateToday");
    if (diffDays === 1) return t("projectDateYesterday");
    if (diffDays < 7) {
      return date.toLocaleDateString(language === "vi" ? "vi-VN" : "en-US", { weekday: "short" });
    }
    return date.toLocaleDateString(language === "vi" ? "vi-VN" : "en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const handleExport = async (conv: FrontendConversation) => {
    try {
      await downloadConversationById(conv.id, conv.title || "conversation");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Export failed";
      toast.error(message);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Main content - ChatGPT style centered layout */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 md:px-8 py-6 md:py-12">
          {/* Project Header - Centered like ChatGPT */}
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <ProjectIcon icon={project.icon} color={project.color} size="lg" />
              <h1 className="text-xl font-semibold">{project.name}</h1>
            </div>

            {/* Add files button - Simple like ChatGPT */}
            <button
              type="button"
              onClick={onOpenSettings}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium",
                "border border-(--line) bg-(--surface)/80 backdrop-blur-sm",
                "hover:bg-(--raised) hover:border-(--line)",
                "transition-colors duration-200 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
              )}
            >
              <FilePlus aria-hidden="true" className="h-4 w-4" />
              {t("projectAddFilesSettings")}
            </button>
          </div>

          {/* New Chat Input - Like ChatGPT input style */}
          <div className="relative mb-8">
            <div
              aria-hidden="true"
              data-testid="composer-horizon-glow"
              className="pointer-events-none absolute -inset-x-6 -inset-y-3 rounded-4xl composer-horizon-glow"
            />
            <button
              type="button"
              onClick={onNewChat}
              className={cn(
                "relative z-10 w-full flex items-center gap-3 px-4 py-4 rounded-2xl",
                "bg-(--surface)/60 backdrop-blur-sm border border-(--line)",
                "hover:border-(--accent)/50 hover:bg-(--surface)/80",
                "transition-colors duration-200 shadow-sm",
                "text-left group"
              )}
            >
              <div
                className={cn(
                  "p-2 rounded-full bg-(--raised) group-hover:bg-(--accent)/20",
                  "transition-colors duration-200"
                )}
              >
                <Plus className="h-4 w-4 text-(--muted) group-hover:text-(--accent)" />
              </div>
              <span className="text-(--muted) group-hover:text-(--text) transition-colors">
                {t("projectNewChatIn")} {project.name}
              </span>
            </button>
          </div>

          {/* Recent conversations list */}
          {sortedConversations.length > 0 && (
            <div className="space-y-1">
              {sortedConversations.map((conv) => (
                <div
                  key={conv.id}
                  className={cn(
                    "flex items-center justify-between rounded-xl",
                    "hover:bg-(--raised)/60 transition-colors duration-200",
                    "group"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex flex-1 min-w-0 items-center justify-between gap-4 px-4 py-3 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                  >
                    {/* Chat title */}
                    <span className="flex-1 min-w-0 font-medium truncate text-(--text) group-hover:text-(--accent) transition-colors">
                      {conv.title || t("newChat")}
                    </span>

                    {/* Date */}
                    <span className="text-xs text-(--muted) shrink-0">
                      {formatDate(conv.updatedAt || conv.createdAt)}
                    </span>
                  </button>

                  {/* Action menu - Radix Dropdown */}
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <button
                        type="button"
                        aria-label={t("chatHeaderMore")}
                        title={t("chatHeaderMore")}
                        className={cn(
                          "mr-2 inline-flex h-9 w-9 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-lg transition-[opacity,color,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)",
                          "text-(--muted) hover:text-(--text) hover:bg-(--raised)",
                          "opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                        )}
                      >
                        <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </DropdownMenu.Trigger>

                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        className="z-(--z-popover) min-w-48 rounded-xl bg-(--surface)/95 backdrop-blur-xl border border-(--line) shadow-(--shadow-elevated) overflow-hidden ring-1 ring-(--line) py-1.5 origin-(--radix-dropdown-menu-content-transform-origin) animate-in fade-in zoom-in-95 duration-200"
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
                          onClick={() => handleExport(conv)}
                          className="flex w-full items-center px-4 py-2.5 text-xs font-bold text-(--muted) hover:text-(--text) hover:bg-(--raised) transition-colors cursor-pointer outline-none data-highlighted:bg-(--raised) data-highlighted:text-(--text)"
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
              ))}
            </div>
          )}

          {/* Empty state */}
          {sortedConversations.length === 0 && (
            <div className="text-center py-16">
              <div
                className={cn(
                  "inline-flex items-center justify-center w-16 h-16 rounded-full mb-4",
                  "bg-(--raised)/60"
                )}
              >
                <ProjectIcon icon={project.icon} color={project.color} size="lg" />
              </div>
              <p className="text-(--muted) mb-1">{t("projectNoChats")}</p>
              <p className="text-sm text-(--muted)">{t("projectStartChat")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ProjectChatView;
