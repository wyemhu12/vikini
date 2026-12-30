"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Gem, Plus, Edit2, Trash2, AlertCircle, RotateCcw, Search } from "lucide-react";
import GemEditor from "@/app/features/gems/components/GemEditor";
import { DynamicIcon } from "@/components/ui/DynamicIcon";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { toast } from "@/lib/store/toastStore";
import { confirm } from "@/lib/store/confirmStore";
import { logger } from "@/lib/utils/logger";

interface PremadeGem {
  id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  icon: string | null;
  color: string | null;
  is_premade: boolean;
}

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function getSafeHexColor(color: string | null): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : null;
}

export default function GemsManager() {
  const [gems, setGems] = useState<PremadeGem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingGem, setEditingGem] = useState<PremadeGem | null>(null);

  const { t } = useLanguage();
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const fetchGems = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch("/api/admin/gems", { cache: "no-store" });
      if (!res.ok) throw new Error(tRef.current("adminGemsLoadFailed"));
      const json = (await res.json()) as { data?: { gems?: PremadeGem[] }; gems?: PremadeGem[] };
      const data = json.data ?? json;
      setGems(data.gems ?? []);
    } catch (err: unknown) {
      logger.error("[GemsManager] Failed to load gems:", err);
      setError(err instanceof Error ? err.message : tRef.current("adminGemsLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGems();
  }, [fetchGems]);

  const filteredGems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return gems;
    return gems.filter(
      (gem) =>
        gem.name.toLowerCase().includes(q) || (gem.description ?? "").toLowerCase().includes(q)
    );
  }, [gems, searchQuery]);

  const deleteGem = async (gemId: string) => {
    const ok = await confirm({
      title: t("confirmDeleteGem"),
      description: t("adminGemDeleteWarning"),
      variant: "danger",
      confirmLabel: t("deleteGem"),
      cancelLabel: t("cancel"),
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/admin/gems?id=${encodeURIComponent(gemId)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error?.message || t("adminGemDeleteFailed");
        throw new Error(msg);
      }

      toast.success(t("adminGemDeleted"));
      await fetchGems();
    } catch (err: unknown) {
      logger.error("[GemsManager] Failed to delete gem:", err);
      toast.error(err instanceof Error ? err.message : t("adminGemDeleteFailed"));
    }
  };

  const handleSaveGem = async (gemData: Partial<PremadeGem>) => {
    try {
      const method = gemData.id ? "PUT" : "POST";
      const res = await fetch("/api/admin/gems", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(gemData),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error?.message || t("adminGemSaveFailed");
        throw new Error(msg);
      }

      toast.success(t("adminGemSaved"));
      await fetchGems();
      setIsEditorOpen(false);
      setEditingGem(null);
    } catch (err: unknown) {
      logger.error("[GemsManager] Failed to save gem:", err);
      toast.error(err instanceof Error ? err.message : t("adminGemSaveFailed"));
    }
  };

  const openAddModal = () => {
    setEditingGem(null);
    setIsEditorOpen(true);
  };

  const openEditModal = (gem: PremadeGem) => {
    setEditingGem(gem);
    setIsEditorOpen(true);
  };

  if (loading) {
    return (
      <div role="status" className="space-y-4 py-2">
        <span className="sr-only">{t("loadingGems")}</span>
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-(--danger)/10 border border-(--danger)/30 text-(--danger)"
      >
        <div className="flex items-center gap-2">
          <AlertCircle aria-hidden="true" className="w-5 h-5 shrink-0" />
          <span className="text-sm font-medium">{error}</span>
        </div>
        <button
          type="button"
          onClick={() => void fetchGems()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-(--raised) hover:bg-(--raised-hover) text-(--text) border border-(--line) transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("tryAgain")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Gem aria-hidden="true" className="w-5 h-5 text-(--accent)" />
          <h2 className="text-xl font-semibold text-(--text)">{t("globalGemsManagement")}</h2>
          <span className="text-sm text-(--muted)">
            ({filteredGems.length}/{gems.length} {t("gems")})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchGems()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-(--raised) border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <RotateCcw aria-hidden="true" className="w-4 h-4" />
            {t("adminRefresh")}
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-10 bg-(--accent) text-(--on-accent) text-sm font-medium rounded-lg hover:brightness-110 transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            <Plus aria-hidden="true" className="w-4 h-4" />
            {t("addGem")}
          </button>
        </div>
      </div>

      {gems.length > 0 && (
        <div className="relative max-w-md">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-(--faint)"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label={t("adminGemsSearchPlaceholder")}
            placeholder={t("adminGemsSearchPlaceholder")}
            className="w-full pl-9 pr-3 py-2 bg-(--raised) border border-(--line) rounded-lg text-sm text-(--text) placeholder:text-(--faint) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          />
        </div>
      )}

      {gems.length === 0 ? (
        <EmptyState
          icon={<Gem className="w-6 h-6" />}
          title={t("noGlobalGems")}
          action={{ label: t("addGem"), onClick: openAddModal }}
        />
      ) : filteredGems.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title={t("adminGemsNoMatch")}
          action={{ label: t("adminClearFilters"), onClick: () => setSearchQuery("") }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredGems.map((gem) => {
            const safeHex = getSafeHexColor(gem.color);
            return (
              <div
                key={gem.id}
                className="p-4 rounded-xl bg-(--raised) border border-(--line) hover:border-(--accent)/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {safeHex && (
                      <svg viewBox="0 0 12 12" aria-hidden="true" className="w-3 h-3 shrink-0">
                        <circle cx="6" cy="6" r="5" fill={safeHex} />
                      </svg>
                    )}
                    {gem.icon && (
                      <span className="shrink-0 flex items-center justify-center w-7 h-7 rounded-lg bg-(--surface) border border-(--line) text-(--text)">
                        <DynamicIcon name={gem.icon} className="w-4 h-4" />
                      </span>
                    )}
                    <h3 className="font-semibold text-(--text) truncate">{gem.name}</h3>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(gem)}
                      aria-label={`${t("edit")} ${gem.name}`}
                      className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-lg hover:bg-(--raised-hover) text-(--muted) hover:text-(--text) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                      title={t("edit")}
                    >
                      <Edit2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteGem(gem.id)}
                      aria-label={`${t("deleteGem")} ${gem.name}`}
                      className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-lg hover:bg-(--danger)/20 text-(--muted) hover:text-(--danger) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                      title={t("deleteGem")}
                    >
                      <Trash2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {gem.description && (
                  <p className="text-sm text-(--muted) line-clamp-2">{gem.description}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={isEditorOpen} onOpenChange={setIsEditorOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="w-full max-w-2xl overflow-y-auto bg-(--surface) text-(--text) border-(--line) p-6 sm:rounded-xl"
        >
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">
              {editingGem ? t("editGlobalGem") : t("createGlobalGem")}
            </DialogTitle>
          </DialogHeader>

          <div className="max-h-96 overflow-y-auto pr-1">
            <GemEditor
              gem={
                editingGem
                  ? {
                      ...editingGem,
                      id: editingGem.id,
                      name: editingGem.name,
                      description: editingGem.description || undefined,
                      instructions: editingGem.instructions || undefined,
                      icon: editingGem.icon || undefined,
                      color: editingGem.color || undefined,
                      isPremade: false,
                    }
                  : null
              }
              onSave={handleSaveGem}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
