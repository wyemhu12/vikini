"use client";

import React, { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePersonaStore } from "../stores/usePersonaStore";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { PersonaForUI } from "./PersonaPreview";
import { Settings, Sparkles, UserX } from "lucide-react";
import { toast } from "@/lib/store/toastStore";
import { logger } from "@/lib/utils/logger";
import { DynamicIcon } from "@/components/ui/DynamicIcon";
import { ComposerChip } from "../../chat/components/ComposerChip";

interface PersonaQuickSwitchProps {
  currentPersona: { name: string; icon?: string | null; color?: string | null } | null;
  conversationId: string | null;
  ensureConversationId?: () => Promise<string>;
  onBeforeOpenModal?: () => void;
  /** Prefix the name with "Persona:" (composer chip). The options sheet row already has a title. */
  showPrefix?: boolean;
}

function isAbortError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : (error as { name?: unknown } | null)?.name;
  return name === "AbortError";
}

export default function PersonaQuickSwitch({
  currentPersona,
  conversationId,
  ensureConversationId,
  onBeforeOpenModal,
  showPrefix = true,
}: PersonaQuickSwitchProps) {
  const openPersonaModal = usePersonaStore((s) => s.openPersonaModal);
  const triggerPersonaApplied = usePersonaStore((s) => s.triggerPersonaApplied);
  const { t } = useLanguage();
  const [personas, setPersonas] = useState<PersonaForUI[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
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
    if (requestedRef.current || personas.length > 0) return;

    let cancelled = false;
    requestedRef.current = true;
    setLoading(true);

    fetch("/api/personas")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((json: unknown) => {
        if (cancelled) return;
        const payload =
          typeof json === "object" && json !== null && "data" in json
            ? (json as { data?: { personas?: unknown } }).data
            : (json as { personas?: unknown } | null);
        setPersonas(Array.isArray(payload?.personas) ? (payload.personas as PersonaForUI[]) : []);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        logger.error("[PersonaQuickSwitch] Failed to load personas:", error);
        toast.error(tRef.current("personaLoadFailed"));
        setPersonas([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, personas.length]);

  const applyPersona = async (
    personaId: string | null,
    personaInfo: { name: string; icon: string | null; color: string | null } | null
  ) => {
    if (isApplyingRef.current) return;
    if (!conversationId && personaId === null) {
      if (isMountedRef.current) setOpen(false);
      return;
    }
    if (!conversationId && typeof ensureConversationId !== "function") {
      logger.error(
        "[PersonaQuickSwitch] Cannot apply persona without conversationId or ensureConversationId"
      );
      toast.error(t("personaApplyFailed"));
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
        body: JSON.stringify({ id: targetConversationId, personaId }),
      });
      if (!res.ok) throw new Error("Failed to apply persona");
      triggerPersonaApplied(targetConversationId, personaInfo);
      if (isMountedRef.current) setOpen(false);
    } catch (error: unknown) {
      if (isAbortError(error)) return;
      logger.error("[PersonaQuickSwitch] Failed to apply persona:", error);
      toast.error(t("personaApplyFailed"));
    } finally {
      isApplyingRef.current = false;
      if (isMountedRef.current) setIsApplying(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <ComposerChip
          active={Boolean(currentPersona)}
          aria-haspopup="dialog"
          title={currentPersona ? currentPersona.name : t("selectPersona")}
        >
          {currentPersona ? (
            <DynamicIcon name={currentPersona.icon} className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Sparkles aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="max-w-[140px] truncate">
            {currentPersona
              ? showPrefix
                ? `${t("personaChip")}: ${currentPersona.name}`
                : currentPersona.name
              : t("personaChip")}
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
          ) : personas.length === 0 ? (
            <div className="p-2 text-xs text-(--muted) text-center">{t("personaNoneFound")}</div>
          ) : (
            <div className="space-y-1">
              {currentPersona && (
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={() => applyPersona(null, null)}
                  className="w-full text-left px-2 py-1.5 rounded-md text-xs text-(--danger) hover:bg-(--danger)/10 transition-colors flex items-center gap-2 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none disabled:opacity-50"
                >
                  <UserX className="w-3.5 h-3.5 shrink-0" />
                  <span>{t("personaRemove")}</span>
                </button>
              )}
              {personas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={isApplying}
                  onClick={() =>
                    applyPersona(p.id, {
                      name: p.name,
                      icon: p.icon || null,
                      color: p.color || null,
                    })
                  }
                  className="w-full text-left px-2 py-1.5 rounded-md text-xs text-(--text) hover:bg-(--raised) transition-colors flex items-center gap-2 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none disabled:opacity-50"
                >
                  <span className="text-sm w-4 shrink-0 flex items-center justify-center">
                    <DynamicIcon name={p.icon} className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">{p.name}</span>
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
              openPersonaModal(conversationId, currentPersona?.name ?? null);
            }}
            className="w-full text-center px-2 py-1.5 rounded-md text-xs font-medium bg-(--raised) hover:bg-(--raised-hover) text-(--text) transition-colors flex justify-center items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
          >
            <Settings className="w-3.5 h-3.5" /> {t("managePersonas") || "Manage Personas"}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
