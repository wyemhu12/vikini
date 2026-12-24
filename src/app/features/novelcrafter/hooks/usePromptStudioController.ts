// /app/features/novelcrafter/hooks/usePromptStudioController.ts
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { NovelcrafterContextNode } from "@/lib/features/novelcrafter/contextNodes";
import {
  getDefaultContextNodes,
  getRequiredContextNodes,
  resolveEffectiveContextNodes,
  type NovelcrafterPromptActionKey,
} from "@/lib/features/novelcrafter/promptActions";
import { DEFAULT_PROMPT_DIRECTIVES } from "@/lib/features/novelcrafter/promptDirectiveDefaults";
import {
  buildPromptStudioPreview,
  type PromptStudioPreviewResult,
  type PromptStudioPreviewSource,
} from "@/lib/features/novelcrafter/promptStudioPreview";
import {
  areContextNodesEqual,
  exportPromptStudioPresetBundle,
  MAX_PROMPT_PRESET_BUNDLE_BYTES,
  parsePromptStudioPresetBundle,
} from "@/lib/features/novelcrafter/promptStudioSettings";
import { triggerBlobDownload } from "@/lib/features/novelcrafter/manuscriptExporter";
import {
  ensurePromptStudioHydrated,
  usePromptStudioStore,
} from "@/lib/features/novelcrafter/promptStudioStore";
import { confirm } from "@/lib/store/confirmStore";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";

const controllerLogger = logger.withContext("usePromptStudioController");

export function usePromptStudioController(previewSource?: PromptStudioPreviewSource) {
  const { t } = useLanguage();
  const settings = usePromptStudioStore((s) => s.settings);
  const persistErrorAt = usePromptStudioStore((s) => s.persistErrorAt);
  const cloudSyncStatus = usePromptStudioStore((s) => s.cloudSyncStatus);
  const cloudSyncErrorAt = usePromptStudioStore((s) => s.cloudSyncErrorAt);
  const setActionOverride = usePromptStudioStore((s) => s.setActionOverride);
  const resetActionOverride = usePromptStudioStore((s) => s.resetActionOverride);
  const resetAllOverrides = usePromptStudioStore((s) => s.resetAllOverrides);
  const applyPreset = usePromptStudioStore((s) => s.applyPreset);
  const createCustomPreset = usePromptStudioStore((s) => s.createCustomPreset);
  const importCustomPreset = usePromptStudioStore((s) => s.importCustomPreset);
  const deleteCustomPreset = usePromptStudioStore((s) => s.deleteCustomPreset);

  const [isHydrated, setIsHydrated] = useState(false);
  const [selectedKey, setSelectedKey] = useState<NovelcrafterPromptActionKey>("bible:draft");
  const [draftDirective, setDraftDirective] = useState<string>(
    DEFAULT_PROMPT_DIRECTIVES["bible:draft"]
  );
  const [draftNodes, setDraftNodes] = useState<NovelcrafterContextNode[]>(() => [
    ...getDefaultContextNodes("bible:draft"),
  ]);

  useEffect(() => {
    let active = true;
    void ensurePromptStudioHydrated().then(() => {
      if (active) setIsHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (persistErrorAt) {
      controllerLogger.error("Prompt Studio storage persist failed at:", persistErrorAt);
      toast.error(t("novelcrafterPromptStudioPersistFailed"));
    }
  }, [persistErrorAt, t]);

  useEffect(() => {
    if (cloudSyncErrorAt) {
      controllerLogger.error("Prompt Studio cloud sync failed at:", cloudSyncErrorAt);
      toast.error(t("novelcrafterPromptStudioCloudSyncFailed"));
    }
  }, [cloudSyncErrorAt, t]);

  const savedOverride = settings.overrides[selectedKey];
  const savedDirective = savedOverride?.directive ?? DEFAULT_PROMPT_DIRECTIVES[selectedKey];
  const savedNodes = useMemo(
    () => resolveEffectiveContextNodes(selectedKey, savedOverride?.contextNodes),
    [selectedKey, savedOverride?.contextNodes]
  );

  useEffect(() => {
    setDraftDirective(savedDirective);
    setDraftNodes(savedNodes);
  }, [selectedKey, savedDirective, savedNodes]);

  const requiredNodes = useMemo(() => getRequiredContextNodes(selectedKey), [selectedKey]);

  const effectiveDraftNodes = useMemo(
    () => resolveEffectiveContextNodes(selectedKey, draftNodes),
    [selectedKey, draftNodes]
  );

  const isDirty = useMemo(() => {
    const trimmedDraft = draftDirective.trim() || DEFAULT_PROMPT_DIRECTIVES[selectedKey];
    if (trimmedDraft !== savedDirective) return true;
    return !areContextNodesEqual(effectiveDraftNodes, savedNodes);
  }, [draftDirective, effectiveDraftNodes, savedDirective, savedNodes, selectedKey]);

  const isActionCustomized = useCallback(
    (key: NovelcrafterPromptActionKey): boolean => Boolean(settings.overrides[key]),
    [settings.overrides]
  );

  const previewResult: PromptStudioPreviewResult = useMemo(
    () =>
      buildPromptStudioPreview(
        selectedKey,
        {
          directive: draftDirective,
          contextNodes: effectiveDraftNodes,
        },
        previewSource,
        settings.aiOutputLanguage
      ),
    [selectedKey, draftDirective, effectiveDraftNodes, previewSource, settings.aiOutputLanguage]
  );

  const toggleNode = useCallback(
    (node: NovelcrafterContextNode) => {
      if (requiredNodes.includes(node)) return;
      setDraftNodes((prev) => {
        const next = prev.includes(node) ? prev.filter((n) => n !== node) : [...prev, node];
        return resolveEffectiveContextNodes(selectedKey, next);
      });
    },
    [requiredNodes, selectedKey]
  );

  const saveDraft = useCallback(() => {
    setActionOverride(selectedKey, {
      directive: draftDirective,
      contextNodes: effectiveDraftNodes,
    });
    if (!usePromptStudioStore.getState().persistErrorAt) {
      toast.success(t("novelcrafterPromptStudioSaved"));
    }
  }, [draftDirective, effectiveDraftNodes, selectedKey, setActionOverride, t]);

  const resetCurrentAction = useCallback(() => {
    resetActionOverride(selectedKey);
    setDraftDirective(DEFAULT_PROMPT_DIRECTIVES[selectedKey]);
    setDraftNodes([...getDefaultContextNodes(selectedKey)]);
    if (!usePromptStudioStore.getState().persistErrorAt) {
      toast.success(t("novelcrafterPromptStudioResetActionDone"));
    }
  }, [resetActionOverride, selectedKey, t]);

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      applyPreset(presetId);
      if (!usePromptStudioStore.getState().persistErrorAt) {
        toast.success(t("novelcrafterPromptStudioPresetApplied"));
      }
    },
    [applyPreset, t]
  );

  const handleSaveAsPreset = useCallback(
    (name: string): boolean => {
      const res = createCustomPreset(name);
      if (!res.ok) {
        const msgKey =
          res.code === "EMPTY_NAME"
            ? "novelcrafterPromptStudioPresetNameEmpty"
            : res.code === "LIMIT_REACHED"
              ? "novelcrafterPromptStudioPresetLimitReached"
              : "novelcrafterPromptStudioPresetDuplicateName";
        controllerLogger.error("Failed to create custom preset:", res.code);
        toast.error(t(msgKey));
        return false;
      }
      if (!usePromptStudioStore.getState().persistErrorAt) {
        toast.success(t("novelcrafterPromptStudioPresetSaved"));
      }
      return true;
    },
    [createCustomPreset, t]
  );

  const handleDeletePreset = useCallback(
    async (presetId: string) => {
      const ok = await confirm({
        title: t("novelcrafterPromptStudioPresetDelete"),
        description: t("novelcrafterPromptStudioPresetDeleteConfirm"),
        variant: "danger",
      });
      if (!ok) return;
      deleteCustomPreset(presetId);
      if (!usePromptStudioStore.getState().persistErrorAt) {
        toast.success(t("novelcrafterPromptStudioPresetDeleted"));
      }
    },
    [deleteCustomPreset, t]
  );

  const handleResetAll = useCallback(async () => {
    const ok = await confirm({
      title: t("novelcrafterPromptStudioResetAll"),
      description: t("novelcrafterPromptStudioResetAllConfirm"),
      variant: "danger",
    });
    if (!ok) return;
    resetAllOverrides();
    if (!usePromptStudioStore.getState().persistErrorAt) {
      toast.success(t("novelcrafterPromptStudioResetAllDone"));
    }
  }, [resetAllOverrides, t]);

  const handleExportPresetJson = useCallback(() => {
    try {
      const exported = exportPromptStudioPresetBundle(settings, {
        presetId: settings.activePresetId,
        fallbackName: "Prompt Studio Preset",
      });
      triggerBlobDownload(
        new Blob([exported.json], { type: "application/json;charset=utf-8" }),
        exported.filename
      );
      toast.success(t("novelcrafterPromptStudioPresetExported"));
    } catch (err: unknown) {
      controllerLogger.error("Failed to export Prompt Studio preset:", err);
      toast.error(t("novelcrafterPromptStudioPresetImportInvalid"));
    }
  }, [settings, t]);

  const handleImportPresetJson = useCallback(
    async (file: File) => {
      try {
        if (file.size > MAX_PROMPT_PRESET_BUNDLE_BYTES) {
          toast.error(t("novelcrafterPromptStudioPresetImportTooLarge"));
          return;
        }
        const raw = await file.text();
        const parsed = parsePromptStudioPresetBundle(raw);
        if (!parsed.ok) {
          toast.error(
            t(
              parsed.code === "TOO_LARGE"
                ? "novelcrafterPromptStudioPresetImportTooLarge"
                : "novelcrafterPromptStudioPresetImportInvalid"
            )
          );
          return;
        }
        const res = importCustomPreset(parsed.name, parsed.overrides);
        if (!res.ok) {
          const msgKey =
            res.code === "LIMIT_REACHED"
              ? "novelcrafterPromptStudioPresetLimitReached"
              : "novelcrafterPromptStudioPresetImportInvalid";
          toast.error(t(msgKey));
          return;
        }
        if (!usePromptStudioStore.getState().persistErrorAt) {
          toast.success(
            t("novelcrafterPromptStudioPresetImported").replace("{name}", res.preset.name)
          );
        }
      } catch (err: unknown) {
        controllerLogger.error("Failed to import Prompt Studio preset:", err);
        toast.error(t("novelcrafterPromptStudioPresetImportInvalid"));
      }
    },
    [importCustomPreset, t]
  );

  const confirmDiscardDirtyDraft = useCallback(async (): Promise<boolean> => {
    if (!isDirty) return true;
    return confirm({
      title: t("novelcrafterPromptStudioDirtyTitle"),
      description: t("novelcrafterPromptStudioDirtyDesc"),
      variant: "default",
    });
  }, [isDirty, t]);

  const requestSelectKey = useCallback(
    async (nextKey: NovelcrafterPromptActionKey) => {
      if (nextKey === selectedKey) return;
      if (!isDirty) {
        setSelectedKey(nextKey);
        return;
      }
      const ok = await confirmDiscardDirtyDraft();
      if (ok) setSelectedKey(nextKey);
    },
    [confirmDiscardDirtyDraft, isDirty, selectedKey]
  );

  return {
    isHydrated,
    cloudSyncStatus,
    settings,
    selectedKey,
    setSelectedKey,
    requestSelectKey,
    confirmDiscardDirtyDraft,
    draftDirective,
    setDraftDirective,
    draftNodes: effectiveDraftNodes,
    requiredNodes,
    isDirty,
    isActionCustomized,
    previewResult,
    toggleNode,
    saveDraft,
    resetCurrentAction,
    handleApplyPreset,
    handleSaveAsPreset,
    handleDeletePreset,
    handleExportPresetJson,
    handleImportPresetJson,
    handleResetAll,
  };
}

export type PromptStudioController = ReturnType<typeof usePromptStudioController>;
