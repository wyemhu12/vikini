"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Settings, Loader2, Save, AlertCircle, RotateCcw, Undo2 } from "lucide-react";
import { canonicalizeAllowedModels } from "@/lib/core/modelAccess";
import { normalizeImageBatchLimits, type BatchGenLimitConfig } from "@/lib/core/imageBatchLimits";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { RankConfigCard, type AdminRankConfig } from "./RankConfigCard";
import { RankModelsModal } from "./RankModelsModal";

interface RankConfigManagerProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export default function RankConfigManager({ onDirtyChange }: RankConfigManagerProps) {
  const [configs, setConfigs] = useState<AdminRankConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [editedConfigs, setEditedConfigs] = useState<AdminRankConfig[]>([]);
  const [modelModalRank, setModelModalRank] = useState<string | null>(null);

  const { t } = useLanguage();
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const fetchConfigs = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch("/api/admin/rank-configs", { cache: "no-store" });
      if (!res.ok) throw new Error(tRef.current("adminRankConfigLoadFailed"));
      const json = (await res.json()) as {
        data?: { configs?: AdminRankConfig[] };
        configs?: AdminRankConfig[];
      };
      const data = json.data ?? json;
      const rawConfigs = data.configs ?? [];
      const normalized = rawConfigs.map((cfg) => ({
        ...cfg,
        image_batch_limits: normalizeImageBatchLimits(cfg.image_batch_limits, cfg.rank),
        allowed_models:
          cfg.rank === "not_whitelisted" ? [] : canonicalizeAllowedModels(cfg.allowed_models ?? []),
      }));
      setConfigs(normalized);
      setEditedConfigs(normalized);
    } catch (err: unknown) {
      logger.error("[RankConfigManager] Failed to load rank configs:", err);
      setError(err instanceof Error ? err.message : tRef.current("adminRankConfigLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchConfigs();
  }, [fetchConfigs]);

  const hasChanges = JSON.stringify(configs) !== JSON.stringify(editedConfigs);

  useEffect(() => {
    onDirtyChange?.(hasChanges);
  }, [hasChanges, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const updateConfig = (rank: string, field: string, value: unknown) => {
    if (rank === "not_whitelisted") return;
    setEditedConfigs((prev) =>
      prev.map((c) => {
        if (c.rank !== rank) return c;
        if (field.startsWith("features.")) {
          const featureKey = field.split(".")[1];
          return { ...c, features: { ...c.features, [featureKey]: value } };
        }
        if (field === "allowed_models") {
          return { ...c, allowed_models: canonicalizeAllowedModels(value as string[]) };
        }
        if (field === "image_batch_limits") {
          return { ...c, image_batch_limits: value as BatchGenLimitConfig };
        }
        return { ...c, [field]: value };
      })
    );
  };

  const toggleModel = (rank: string, modelId: string) => {
    const config = editedConfigs.find((c) => c.rank === rank);
    if (!config || config.rank === "not_whitelisted") return;

    const currentModels = canonicalizeAllowedModels(config.allowed_models || []);
    const newModels = currentModels.includes(modelId)
      ? currentModels.filter((m) => m !== modelId)
      : [...currentModels, modelId];

    updateConfig(rank, "allowed_models", newModels);
  };

  const replaceModels = (rank: string, modelIds: string[]) => {
    updateConfig(rank, "allowed_models", modelIds);
  };

  const discardChanges = () => {
    setEditedConfigs(configs);
  };

  const saveConfigs = async () => {
    try {
      setSaving(true);
      const res = await fetch("/api/admin/rank-configs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ configs: editedConfigs }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };

      if (!res.ok) {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error?.message || t("adminConfigsSaveFailed");
        throw new Error(msg);
      }

      await fetchConfigs();
      toast.success(t("adminConfigsSaved"));
    } catch (err: unknown) {
      logger.error("[RankConfigManager] Failed to save rank configs:", err);
      toast.error(err instanceof Error ? err.message : t("adminConfigsSaveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div role="status" className="space-y-4 py-2">
        <span className="sr-only">{t("loadingConfigs")}</span>
        <Skeleton className="h-6 w-56" />
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-44 w-full rounded-lg" />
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
          onClick={() => void fetchConfigs()}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-(--raised) hover:bg-(--raised-hover) text-(--text) border border-(--line) transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("tryAgain")}
        </button>
      </div>
    );
  }

  const currentModalConfig = modelModalRank
    ? editedConfigs.find((c) => c.rank === modelModalRank)
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Settings aria-hidden="true" className="w-5 h-5 text-(--accent)" />
          <h2 className="text-xl font-semibold text-(--text)">{t("globalLimitConfig")}</h2>
        </div>
        <button
          type="button"
          onClick={() => void fetchConfigs()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-(--raised) border border-(--line) text-(--muted) hover:text-(--text) hover:bg-(--raised-hover) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          <RotateCcw aria-hidden="true" className="w-4 h-4" />
          {t("adminRefresh")}
        </button>
      </div>

      <div className="space-y-5">
        {editedConfigs.map((config) => (
          <RankConfigCard
            key={config.rank}
            config={config}
            onUpdateField={updateConfig}
            onOpenModelsModal={setModelModalRank}
          />
        ))}
      </div>

      {/* Sticky Save / Discard Bar */}
      {hasChanges && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-(--surface) border border-(--accent)/40 shadow-lg">
          <span className="text-sm font-medium text-(--accent)">
            {t("adminUnsavedChangesHint")}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={discardChanges}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium bg-(--raised) text-(--text) border border-(--line) hover:bg-(--raised-hover) transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              <Undo2 aria-hidden="true" className="w-4 h-4" />
              {t("adminDiscardChanges")}
            </button>
            <button
              type="button"
              onClick={() => void saveConfigs()}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 bg-(--accent) text-(--on-accent) rounded-lg text-sm font-medium hover:brightness-110 transition-[filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            >
              {saving ? (
                <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="w-4 h-4" />
              )}
              {t("saveChanges")}
            </button>
          </div>
        </div>
      )}

      <RankModelsModal
        rank={modelModalRank}
        allowedModels={currentModalConfig?.allowed_models ?? []}
        onClose={() => setModelModalRank(null)}
        onToggleModel={toggleModel}
        onReplaceModels={replaceModels}
      />
    </div>
  );
}
