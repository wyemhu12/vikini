"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import GemList from "./GemList";
import GemEditor from "./GemEditor";
import GemPreview, { Gem } from "./GemPreview";
import { useGemStore } from "../stores/useGemStore";
import { getGemEnsureConversationId, useHasGemEnsureConversationId } from "../stores/gemHandlers";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { toast } from "@/lib/store/toastStore";
import { confirm } from "@/lib/store/confirmStore";
import { logger } from "@/lib/utils/logger";

interface GemManagerProps {
  inModal?: boolean;
}

function isAbortError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : (error as { name?: unknown } | null)?.name;
  return name === "AbortError";
}

export default function GemManager({ inModal = false }: GemManagerProps) {
  const sp = useSearchParams();
  const _router = useRouter();
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;

  // Lấy ID từ store (do Sidebar truyền vào) hoặc từ URL (fallback)
  const contextConversationId = useGemStore((s) => s.contextConversationId);
  const contextGemName = useGemStore((s) => s.contextGemName);
  const hasEnsureConversationId = useHasGemEnsureConversationId();
  const closeGemModal = useGemStore((s) => s.closeGemModal);
  const triggerGemApplied = useGemStore((s) => s.triggerGemApplied);
  const urlConversationId = sp?.get("conversationId");
  const conversationId = contextConversationId || urlConversationId;
  const canEnsureDraft = inModal && hasEnsureConversationId;
  const canApply = Boolean(conversationId || canEnsureDraft);

  const [gems, setGems] = useState<Gem[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [selectedGemId, setSelectedGemId] = useState<string | null>(null);
  const [editingGem, setEditingGem] = useState<Gem | null>(null);
  const [previewGem, setPreviewGem] = useState<Gem | null>(null);
  const [status, setStatus] = useState("");
  const isApplyingRef = useRef(false);
  const isMountedRef = useRef(true);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (closeTimerRef.current !== null) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, []);

  const premade = useMemo(() => gems.filter((g) => g.isPremade), [gems]);
  const mine = useMemo(() => gems.filter((g) => !g.isPremade), [gems]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/gems", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const data = json.data || json;
      setGems(Array.isArray(data?.gems) ? data.gems : []);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : tRef.current("gemLoadFailed");
      setFetchError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyGemToConversation = async (gemId: string | null) => {
    if (isApplyingRef.current) return;
    if (!conversationId && gemId === null) return;
    if (!canApply) {
      setStatus(t("libraryOpenFromChat"));
      return;
    }

    isApplyingRef.current = true;
    setStatus(t("loading") || "Loading...");
    try {
      const ensureConversationId = getGemEnsureConversationId();
      const targetConversationId =
        conversationId ||
        (canEnsureDraft && ensureConversationId ? await ensureConversationId() : null);
      if (!targetConversationId) {
        throw new Error("Missing conversationId");
      }

      const res = await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: targetConversationId, gemId }),
      });

      let json: { error?: { message?: string } | string } | null = null;
      try {
        json = (await res.json()) as { error?: { message?: string } | string };
      } catch {
        json = null;
      }

      if (!res.ok) {
        const errMsg =
          typeof json?.error === "string"
            ? json.error
            : json?.error?.message || `HTTP ${res.status}`;
        throw new Error(errMsg);
      }

      if (isMountedRef.current) {
        setSelectedGemId(gemId);
        setStatus(t("success") || "Success");
      }

      // Find the gem data to pass for optimistic update
      const selectedGem = gemId ? gems.find((g) => g.id === gemId) : null;
      const gemInfo = selectedGem
        ? {
            name: selectedGem.name,
            icon: selectedGem.icon || null,
            color: selectedGem.color || null,
          }
        : null;

      // Trigger optimistic update in ChatApp with gem data
      triggerGemApplied(targetConversationId, gemInfo);

      if (closeTimerRef.current !== null) {
        clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        if (isMountedRef.current) {
          closeGemModal();
        }
      }, 300);
    } catch (e: unknown) {
      if (isAbortError(e)) {
        if (isMountedRef.current) setStatus("");
        return;
      }
      logger.error("[GemManager] Failed to apply gem:", e);
      const errorLabel = t("gemApplyFailed");
      if (isMountedRef.current) setStatus(errorLabel);
      toast.error(errorLabel);
    } finally {
      isApplyingRef.current = false;
    }
  };

  const clearGem = async () => applyGemToConversation(null);

  const onCreate = () => {
    setPreviewGem(null);
    setEditingGem({
      id: "", // new gem has temporary empty id
      name: "",
      description: "",
      instructions: "",
      icon: "",
      color: "",
      isPremade: false,
    } as Gem);
  };

  const onEdit = (gem: Gem) => setEditingGem(gem);

  const onDelete = async (gem: Gem) => {
    const ok = await confirm({
      title: t("gemDeleteConfirm") || "Delete Gem?",
      description:
        t("gemDeleteWarning") ||
        `Are you sure you want to delete "${gem.name}"? This action cannot be undone.`,
      variant: "danger",
      confirmLabel: t("deleteGem") || "Delete",
      cancelLabel: t("cancel") || "Cancel",
    });
    if (!ok) return;

    setStatus(t("loading") || "Loading...");
    try {
      const res = await fetch("/api/gems", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: gem.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || json?.error || t("failedDeleteGem"));
      toast.success(t("gemDeleted") || "Gem deleted successfully");
      setStatus("");
      if (editingGem?.id === gem.id) setEditingGem(null);
      await refresh();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : t("failedDeleteGem");
      toast.error(message);
      setStatus(message);
    }
  };

  const onSave = async (payload: Partial<Gem>) => {
    setStatus(t("loading") || "Loading...");
    try {
      const isNew = !payload.id;
      const res = await fetch("/api/gems", {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || json?.error || t("failedSaveGem"));

      toast.success(t("gemSaved") || "Gem saved successfully");
      setStatus(t("success") || "Success");
      const data = json.data || json;
      setEditingGem(data?.gem || null);
      await refresh();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : t("failedSaveGem");
      toast.error(message);
      setStatus(message);
    }
  };

  const appliedGemName = useMemo(() => {
    if (selectedGemId) {
      return gems.find((g) => g.id === selectedGemId)?.name ?? contextGemName;
    }
    return contextGemName;
  }, [selectedGemId, gems, contextGemName]);

  const headerTitle = t("gemsTitle") || "Gems Manager";
  const headerDescription =
    conversationId && appliedGemName
      ? `${t("appliedGem") || "Applied Gem"}: ${appliedGemName}`
      : t("gemsPageDescription");
  const createButton = (
    <button
      type="button"
      onClick={onCreate}
      className="touch-target-44 shrink-0 whitespace-nowrap rounded-lg bg-(--accent) px-3 py-1.5 text-sm text-(--on-accent) font-medium hover:brightness-110 transition-[background-color,filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
    >
      + {t("createGem") || "New Gem"}
    </button>
  );
  const headerActions = inModal ? (
    createButton
  ) : (
    <>
      <Link
        href="/features/personas"
        className="touch-target-44 whitespace-nowrap rounded-lg border border-(--line) px-3 py-1.5 text-sm text-(--text) font-medium hover:bg-(--raised) transition-[background-color,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
      >
        {t("managePersonas")}
      </Link>
      {createButton}
    </>
  );

  return (
    <div className="flex flex-col h-full bg-transparent text-(--text) overflow-hidden">
      {inModal ? (
        <div className="flex-none pt-6 pb-4 sm:py-4 pl-4 sm:pl-6 pr-14 border-b border-(--line) flex items-center justify-between gap-3 bg-(--surface)/80 backdrop-blur-md sticky top-0 z-10">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg sm:text-xl font-semibold truncate">{headerTitle}</h2>
            <p className="text-xs text-(--muted) truncate max-w-md">{headerDescription}</p>
          </div>
          {headerActions}
        </div>
      ) : (
        <PageHeader
          className="flex-none px-4 md:px-6 pt-4 flex-col sm:flex-row"
          title={headerTitle}
          description={headerDescription}
          actions={headerActions}
        />
      )}

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 md:p-6 custom-scrollbar">
        {status && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 rounded-lg border border-(--line) bg-(--raised) px-3 py-2 text-xs text-(--muted)"
          >
            {status}
          </div>
        )}

        <div
          className={cn(
            "grid gap-6 transition-colors duration-200",
            editingGem || previewGem ? "grid-cols-1 lg:grid-cols-[360px_1fr]" : "grid-cols-1"
          )}
        >
          <div className="min-w-0">
            {conversationId && selectedGemId && (
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={clearGem}
                  className="rounded-lg border border-(--line) px-3 py-1.5 text-sm text-(--muted) transition-colors hover:bg-(--raised) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {t("gemRemove")}
                </button>
              </div>
            )}

            {fetchError && (
              <div
                role="alert"
                className="mb-3 flex items-center gap-2 rounded-lg border border-(--danger)/30 bg-(--danger)/10 px-4 py-2 text-sm text-(--danger)"
              >
                <span className="flex-1">
                  {t("libraryLoadFailed")}: {fetchError}
                </span>
                <button
                  type="button"
                  onClick={refresh}
                  className="rounded-md border border-(--danger)/30 px-2 py-1 font-medium transition-colors hover:bg-(--danger)/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {t("tryAgain")}
                </button>
              </div>
            )}

            {!canApply && <p className="mb-4 text-sm text-(--muted)">{t("libraryOpenFromChat")}</p>}

            <GemList
              loading={loading}
              canApply={canApply}
              premade={premade}
              mine={mine}
              selectedGemId={selectedGemId}
              onSelect={(gem) => applyGemToConversation(gem.id)}
              onPreview={(gem) => {
                setEditingGem(null);
                setPreviewGem(gem);
              }}
              onEdit={(gem) => {
                setPreviewGem(null);
                onEdit(gem);
              }}
              onDelete={onDelete}
            />
          </div>

          {(editingGem || previewGem) && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-1">
              {editingGem ? (
                <div className="rounded-xl border border-(--line) bg-(--surface) p-4 animate-in fade-in slide-in-from-right-4 duration-200">
                  <div className="flex justify-between items-center mb-4">
                    <h2 className="font-medium">{t("editGem")}</h2>
                    <button
                      type="button"
                      onClick={() => setEditingGem(null)}
                      className="text-xs text-(--muted) hover:text-(--text)"
                    >
                      {t("cancel") || "Cancel"}
                    </button>
                  </div>
                  <GemEditor gem={editingGem} onSave={onSave} />
                </div>
              ) : previewGem ? (
                <div className="rounded-xl border border-(--line) bg-(--raised)/50 h-full">
                  <GemPreview gem={previewGem} />
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
