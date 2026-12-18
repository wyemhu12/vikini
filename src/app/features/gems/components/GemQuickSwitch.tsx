"use client";

import React, { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useGemStore } from "../stores/useGemStore";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { Gem } from "./GemPreview";
import { Settings, Sparkles, X } from "lucide-react";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { DynamicIcon } from "@/components/ui/DynamicIcon";
import { ComposerChip } from "../../chat/components/ComposerChip";

interface GemQuickSwitchProps {
  currentGem: { name: string; icon?: string | null; color?: string | null } | null;
  conversationId: string | null;
  ensureConversationId?: () => Promise<string>;
  onBeforeOpenModal?: () => void;
  /** Prefix the name with "Gem:" (composer chip). The options sheet row already has a title. */
  showPrefix?: boolean;
}

function isAbortError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : (error as { name?: unknown } | null)?.name;
  return name === "AbortError";
}

export default function GemQuickSwitch({
  currentGem,
  conversationId,
  ensureConversationId,
  onBeforeOpenModal,
  showPrefix = true,
}: GemQuickSwitchProps) {
  const openGemModal = useGemStore((s) => s.openGemModal);
  const triggerGemApplied = useGemStore((s) => s.triggerGemApplied);
  const { t } = useLanguage();
  const [gems, setGems] = useState<Gem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  // One request per popover opening: an empty or failed result must not refetch on every render.
  const requestedRef = useRef(false);
  const isApplyingRef = useRef(false);
  const isMountedRef = useRef(true);
  const tRef = useRef(t);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    if (!open) {
      requestedRef.current = false;
      return;
    }
    if (requestedRef.current || gems.length > 0) return;

    let cancelled = false;
    requestedRef.current = true;
    setLoading(true);

    fetch("/api/gems")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json: unknown) => {
        if (cancelled) return;
        const payload =
          typeof json === "object" && json !== null && "data" in json
            ? (json as { data?: { gems?: unknown } }).data
            : (json as { gems?: unknown } | null);
        setGems(Array.isArray(payload?.gems) ? (payload.gems as Gem[]) : []);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        logger.error("[GemQuickSwitch] Failed to load gems:", error);
        toast.error(tRef.current("gemLoadFailed"));
        setGems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, gems.length]);

  const applyGem = async (
    gemId: string | null,
    gemInfo: { name: string; icon: string | null; color: string | null } | null
  ) => {
    if (isApplyingRef.current) return;
    if (!conversationId && gemId === null) {
      if (isMountedRef.current) setOpen(false);
      return;
    }
    if (!conversationId && typeof ensureConversationId !== "function") {
      logger.error(
        "[GemQuickSwitch] Cannot apply gem without conversationId or ensureConversationId"
      );
      toast.error(t("gemApplyFailed"));
      return;
    }

    isApplyingRef.current = true;
    if (isMountedRef.current) setIsApplying(true);
    try {
      const targetConversationId = conversationId || (await ensureConversationId!());
      if (!targetConversationId) {
        throw new Error("Missing conversationId");
      }
      const res = await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: targetConversationId, gemId }),
      });
      if (!res.ok) throw new Error("Failed to apply gem");
      triggerGemApplied(targetConversationId, gemInfo);
      if (isMountedRef.current) setOpen(false);
    } catch (error: unknown) {
      if (isAbortError(error)) return;
      logger.error("[GemQuickSwitch] Failed to apply gem:", error);
      toast.error(t("gemApplyFailed"));
    } finally {
      isApplyingRef.current = false;
      if (isMountedRef.current) setIsApplying(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <ComposerChip
          active={Boolean(currentGem)}
          aria-haspopup="dialog"
          title={currentGem ? currentGem.name : t("selectGem")}
        >
          {currentGem ? (
            <DynamicIcon name={currentGem.icon} className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Sparkles aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="max-w-[140px] truncate">
            {currentGem
              ? showPrefix
                ? `${t("gemChip")}: ${currentGem.name}`
                : currentGem.name
              : t("gemChip")}
          </span>
        </ComposerChip>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        sideOffset={8}
        className="w-56 p-2 rounded-xl bg-(--surface)/95 backdrop-blur-md border border-(--line) shadow-xl"
      >
        <div className="max-h-[300px] overflow-y-auto custom-scrollbar mb-2">
          {loading ? (
            <div className="p-2 text-xs text-(--muted) text-center">{t("loading")}</div>
          ) : gems.length === 0 ? (
            <div className="p-2 text-xs text-(--muted) text-center">{t("gemNoneFound")}</div>
          ) : (
            <div className="space-y-1">
              {currentGem && (
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={() => applyGem(null, null)}
                  className="w-full text-left px-2 py-1.5 rounded-md text-xs text-(--danger) hover:bg-(--danger)/10 transition-colors flex items-center gap-2 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none disabled:opacity-50"
                >
                  <X aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  <span>{t("gemRemove")}</span>
                </button>
              )}
              {gems.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  disabled={isApplying}
                  onClick={() =>
                    applyGem(g.id, { name: g.name, icon: g.icon || null, color: g.color || null })
                  }
                  className="w-full text-left px-2 py-1.5 rounded-md text-xs text-(--text) hover:bg-(--raised) transition-colors flex items-center gap-2 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none disabled:opacity-50"
                >
                  <span className="text-sm w-4 shrink-0 flex items-center justify-center">
                    <DynamicIcon name={g.icon} className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">{g.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pt-2 border-t border-(--line)">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onBeforeOpenModal?.();
              openGemModal(conversationId, currentGem?.name ?? null);
            }}
            className="w-full text-center px-2 py-1.5 rounded-md text-xs font-medium bg-(--raised) hover:bg-(--raised-hover) text-(--text) transition-colors flex justify-center items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          >
            <Settings className="w-3.5 h-3.5" /> {t("manageGems") || "Manage GEMs"}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
