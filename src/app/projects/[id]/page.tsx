"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Settings, Trash2, Loader2, MessageSquare, Plus } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import AppFrame from "@/app/features/layout/components/AppFrame";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { KnowledgePanel } from "@/components/features/projects";
import {
  sendKnowledgeUploadXhr,
  type KnowledgeUploadCallbacks,
} from "@/lib/features/projects/knowledgeUploadHelpers";
import { ProjectIcon } from "@/components/features/projects/ProjectIcon";
import { useProjectStore } from "@/lib/store/projectStore";
import { useConversation } from "@/app/features/chat/hooks/useConversation";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import type { KnowledgeDocument, ProjectWithStats } from "@/types/projects";

export default function ProjectPage() {
  const params = useParams();
  const router = useRouter();
  const { t } = useLanguage();
  const projectId = params.id as string;

  const projects = useProjectStore((s) => s.projects);
  const limits = useProjectStore((s) => s.limits);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const fetchProjects = useProjectStore((s) => s.fetchProjects);
  const { getProjectConversations, createConversation, deleteConversation, refreshConversations } =
    useConversation();
  const [project, setProject] = useState<ProjectWithStats | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCreatingChat, setIsCreatingChat] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Get conversations for this project
  const projectConversations = getProjectConversations(projectId);

  const fetchedProjectIdRef = useRef<string | null>(null);

  // Find project from store or fetch once per missing projectId (prevents infinite [] loops)
  useEffect(() => {
    const found = projects.find((p) => p.id === projectId);
    if (found) {
      setProject(found);
    } else if (fetchedProjectIdRef.current !== projectId) {
      fetchedProjectIdRef.current = projectId;
      void fetchProjects();
    }
  }, [projectId, projects, fetchProjects]);

  // Fetch documents
  const fetchDocuments = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/knowledge`);
      const data = await res.json();

      if (!data.success) {
        throw new Error(data.error?.message || t("fetchDocsFailed"));
      }

      setDocuments(Array.isArray(data.data?.documents) ? data.data.documents : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("fetchDocsFailed"));
    } finally {
      setIsLoading(false);
    }
  }, [projectId, t]);

  useEffect(() => {
    if (projectId) {
      void fetchDocuments();
    }
  }, [projectId, fetchDocuments]);

  // Upload document
  const handleUpload = async (
    file: File,
    payload: FormData | string,
    callbacks?: KnowledgeUploadCallbacks
  ) => {
    let truncated = false;
    if (payload instanceof FormData) {
      const uploaded = await sendKnowledgeUploadXhr({
        projectId,
        file,
        formData: payload,
        payloadTooLargeMessage: t("serverPayloadTooLarge"),
        fallbackErrorMessage: t("uploadFailed"),
        onProgress: callbacks?.onProgress,
        onProcessing: callbacks?.onProcessing,
        signal: callbacks?.signal,
      });
      truncated = uploaded.truncated;
    } else {
      const res = await fetch(`/api/projects/${projectId}/knowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          content: payload,
          mimeType: file.type || "text/plain",
        }),
        signal: callbacks?.signal,
      });

      if (res.status === 413) {
        throw new Error(t("serverPayloadTooLarge"));
      }

      let data: { success?: boolean; error?: { message?: string }; data?: { truncated?: boolean } };
      try {
        data = await res.json();
      } catch {
        throw new Error(t("uploadFailed"));
      }

      if (!data.success) {
        throw new Error(data.error?.message || t("uploadFailed"));
      }
      truncated = Boolean(data.data?.truncated);
    }

    // Refresh both document list and project stats (document_count, storage_bytes)
    await Promise.all([fetchDocuments(), fetchProjects()]);

    return { truncated };
  };

  // Delete document
  const handleDeleteDocument = async (documentId: string) => {
    const res = await fetch(`/api/projects/${projectId}/knowledge?documentId=${documentId}`, {
      method: "DELETE",
    });

    const data = await res.json();
    if (!data.success) {
      throw new Error(data.error?.message || t("deleteFailed"));
    }

    // Refresh both document list and project stats (document_count, storage_bytes)
    await Promise.all([fetchDocuments(), fetchProjects()]);
  };

  // Delete project
  const handleDeleteProject = async () => {
    const ok = await confirm({
      title: t("deleteProjectQuestion"),
      description: t("deleteProjectConfirm"),
      variant: "danger",
      confirmLabel: t("modalDeleteButton"),
    });
    if (!ok) return;

    setIsDeleting(true);
    try {
      await deleteProject(projectId);
      await Promise.resolve(refreshConversations?.()).catch((err: unknown) => {
        logger.warn("[ProjectPage] Background refresh failed after project delete:", err);
      });
      router.push("/");
    } catch (err: unknown) {
      logger.error("[ProjectPage] Delete project failed:", err);
      const msg = err instanceof Error ? err.message : t("projectDeleteFailed");
      setError(msg);
      toast.error(t("projectDeleteFailed"));
      setIsDeleting(false);
    }
  };

  if (!project && !isLoading) {
    return (
      <AppFrame title={t("projectNotFound")}>
        <EmptyState
          className="min-h-full justify-center"
          title={t("projectNotFound")}
          action={{ label: t("goBackHome"), href: "/" }}
        />
      </AppFrame>
    );
  }

  return (
    <AppFrame>
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* Breadcrumb */}
        <nav aria-label={t("breadcrumbAria")}>
          <div className="flex items-center gap-1.5 text-xs text-(--muted)">
            <Link href="/" className="hover:text-(--text) transition-colors">
              {t("home") || "Home"}
            </Link>
            <span className="opacity-40">/</span>
            <Link href="/" className="hover:text-(--text) transition-colors">
              {t("projects") || "Projects"}
            </Link>
            <span className="opacity-40">/</span>
            <span className="text-(--text) font-medium truncate max-w-[200px]">
              {project?.name || "..."}
            </span>
          </div>
        </nav>

        <PageHeader
          backHref="/"
          backLabel={t("goBack")}
          title={
            <span className="flex items-center gap-3">
              <ProjectIcon
                icon={project?.icon}
                color={project?.color}
                size="lg"
                className="w-10 h-10 rounded-lg"
              />
              <span className="truncate">{project?.name || t("loading")}</span>
            </span>
          }
          description={project?.description}
          actions={
            <button
              type="button"
              onClick={handleDeleteProject}
              disabled={isDeleting}
              aria-label={t("deleteProject")}
              className={cn(
                "touch-target-44 p-2 rounded-lg transition-[background-color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100",
                "hover:bg-(--danger)/10 text-(--danger)"
              )}
              title={t("deleteProject")}
            >
              {isDeleting ? (
                <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" />
              ) : (
                <Trash2 className="h-5 w-5" />
              )}
            </button>
          }
        />

        {/* Content */}
        <div>
          {error && (
            <div className="mb-6 p-4 rounded-lg bg-(--danger)/10 border border-(--danger)/20 text-(--danger)">
              {error}
            </div>
          )}

          <div className="grid gap-8 md:grid-cols-2">
            {/* Knowledge Base Panel */}
            <div className="min-w-0 bg-(--surface) rounded-xl border border-(--line) overflow-hidden">
              <KnowledgePanel
                projectId={projectId}
                documents={documents}
                storageUsedBytes={project?.storage_bytes || 0}
                storageMaxBytes={limits?.maxStorageBytesPerProject ?? 5 * 1024 * 1024}
                isLoading={isLoading}
                onUpload={handleUpload}
                onDelete={handleDeleteDocument}
                onRefresh={fetchDocuments}
              />
            </div>

            {/* Project Info */}
            <div className="min-w-0 space-y-6">
              {/* Stats */}
              <div className="bg-(--surface) rounded-xl border border-(--line) p-6">
                <h2 className="font-semibold mb-4 flex items-center gap-2">
                  <Settings className="h-4 w-4" />
                  {t("projectInfo")}
                </h2>
                <dl className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-(--muted)">{t("projectDocuments")}</dt>
                    <dd className="font-medium">{project?.document_count || 0}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-(--muted)">{t("projectConversations")}</dt>
                    <dd className="font-medium">{project?.conversation_count || 0}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-(--muted)">{t("projectEmbeddingModel")}</dt>
                    <dd className="font-mono text-xs">{project?.embedding_model || "-"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-(--muted)">{t("projectCreated")}</dt>
                    <dd className="font-medium">
                      {project?.created_at
                        ? new Date(project.created_at).toLocaleDateString()
                        : "-"}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Usage Tips */}
              <div className="bg-(--surface) rounded-xl border border-(--line) p-6">
                <h2 className="font-semibold mb-3">{t("projectHowToUse")}</h2>
                <ul className="text-sm text-(--muted) space-y-2">
                  <li>{t("projectHint1")}</li>
                  <li>{t("projectHint2")}</li>
                  <li>{t("projectHint3")}</li>
                </ul>
              </div>

              {/* Conversations in this project */}
              <div className="bg-(--surface) rounded-xl border border-(--line) p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-semibold flex items-center gap-2">
                    <MessageSquare className="h-4 w-4" />
                    {t("projectConversations")} ({projectConversations.length})
                  </h2>
                  <button
                    type="button"
                    onClick={async () => {
                      setIsCreatingChat(true);
                      try {
                        const conv = await createConversation({
                          title: "",
                          projectId: projectId,
                        });
                        if (conv) {
                          router.push(`/?id=${conv.id}`);
                        }
                      } finally {
                        setIsCreatingChat(false);
                      }
                    }}
                    disabled={isCreatingChat}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium",
                      "bg-(--accent) text-(--on-accent) hover:brightness-110",
                      "transition-colors"
                    )}
                  >
                    {isCreatingChat ? (
                      <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    {t("newChatBtn")}
                  </button>
                </div>

                {projectConversations.length === 0 ? (
                  <p className="text-sm text-(--muted) text-center py-4">
                    {t("noConversationsYet")}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {projectConversations.map((conv) => (
                      <div
                        key={conv.id}
                        className={cn(
                          "flex items-center justify-between rounded-lg",
                          "bg-(--raised) hover:bg-(--raised-hover)",
                          "transition-colors group"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => router.push(`/?id=${conv.id}`)}
                          className="flex items-center gap-3 min-w-0 flex-1 p-3 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                        >
                          <MessageSquare
                            aria-hidden="true"
                            className="h-4 w-4 text-(--muted) shrink-0"
                          />
                          <span className="text-sm truncate">
                            {conv.title || t("newConversation")}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={t("delete")}
                          title={t("delete")}
                          onClick={() => {
                            void confirm({
                              title: t("deleteConversationQuestion"),
                              variant: "danger",
                              confirmLabel: t("modalDeleteButton"),
                              loadingLabel: t("deletingConversation"),
                              onConfirm: async () => {
                                await deleteConversation(conv.id);
                              },
                            });
                          }}
                          className="touch-target-44 shrink-0 mr-1.5 inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-lg text-(--muted) hover:text-(--danger) hover:bg-(--danger)/10 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring) transition-[opacity,color,background-color,scale] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppFrame>
  );
}
