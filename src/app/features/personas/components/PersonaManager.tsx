"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import PersonaList from "./PersonaList";
import PersonaEditor from "./PersonaEditor";
import PersonaPreview, { type PersonaForUI } from "./PersonaPreview";
import { usePersonaStore } from "../stores/usePersonaStore";
import {
  getPersonaEnsureConversationId,
  useHasPersonaEnsureConversationId,
} from "../stores/personaHandlers";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { cn } from "@/lib/utils/cn";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "@/lib/store/toastStore";
import { confirm } from "@/lib/store/confirmStore";
import { logger } from "@/lib/utils/logger";
import type { PersonaTone } from "@/types/persona";

interface PersonaManagerProps {
  inModal?: boolean;
}

function isAbortError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : (error as { name?: unknown } | null)?.name;
  return name === "AbortError";
}

export default function PersonaManager({ inModal = false }: PersonaManagerProps) {
  const sp = useSearchParams();
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;

  const contextConversationId = usePersonaStore((s) => s.contextConversationId);
  const contextPersonaName = usePersonaStore((s) => s.contextPersonaName);
  const hasEnsureConversationId = useHasPersonaEnsureConversationId();
  const closePersonaModal = usePersonaStore((s) => s.closePersonaModal);
  const triggerPersonaApplied = usePersonaStore((s) => s.triggerPersonaApplied);
  const urlConversationId = sp?.get("conversationId");
  const conversationId = contextConversationId || urlConversationId;
  const canEnsureDraft = inModal && hasEnsureConversationId;
  const canApply = Boolean(conversationId || canEnsureDraft);

  const [personas, setPersonas] = useState<PersonaForUI[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [selectedPersonaId, setSelectedPersonaId] = useState<string | null>(null);
  const [editingPersona, setEditingPersona] = useState<PersonaForUI | null>(null);
  const [previewPersona, setPreviewPersona] = useState<PersonaForUI | null>(null);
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

  const personaList = useMemo(() => personas, [personas]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/personas", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        data?: { personas?: PersonaForUI[] };
        personas?: PersonaForUI[];
      };
      const data = json.data || json;
      const rawPersonas = (data as { personas?: PersonaForUI[] })?.personas;
      setPersonas(Array.isArray(rawPersonas) ? rawPersonas : []);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : tRef.current("personaLoadFailed");
      setFetchError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyPersonaToConversation = async (personaId: string | null) => {
    if (isApplyingRef.current) return;
    if (!conversationId && personaId === null) return;
    if (!canApply) {
      setStatus(t("libraryOpenFromChat"));
      return;
    }

    isApplyingRef.current = true;
    setStatus(t("loading") || "Loading...");
    try {
      const ensureConversationId = getPersonaEnsureConversationId();
      const targetConversationId =
        conversationId ||
        (canEnsureDraft && ensureConversationId ? await ensureConversationId() : null);
      if (!targetConversationId) {
        throw new Error("Missing conversationId");
      }

      const res = await fetch("/api/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: targetConversationId, personaId }),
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
        setSelectedPersonaId(personaId);
        setStatus(t("success") || "Success");
      }

      // Find the persona data to pass for optimistic update
      const selectedPersona = personaId ? personas.find((p) => p.id === personaId) : null;
      const personaInfo = selectedPersona
        ? {
            name: selectedPersona.name,
            icon: selectedPersona.icon || null,
            color: selectedPersona.color || null,
          }
        : null;

      // Trigger optimistic update
      triggerPersonaApplied(targetConversationId, personaInfo);

      if (closeTimerRef.current !== null) {
        clearTimeout(closeTimerRef.current);
      }
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        if (isMountedRef.current) {
          closePersonaModal();
        }
      }, 300);
    } catch (e: unknown) {
      if (isAbortError(e)) {
        if (isMountedRef.current) setStatus("");
        return;
      }
      logger.error("[PersonaManager] Failed to apply persona:", e);
      const errorLabel = t("personaApplyFailed");
      if (isMountedRef.current) setStatus(errorLabel);
      toast.error(errorLabel);
    } finally {
      isApplyingRef.current = false;
    }
  };

  const clearPersona = async () => applyPersonaToConversation(null);

  const onCreate = () => {
    setPreviewPersona(null);
    setEditingPersona({
      id: "",
      name: "",
      description: "",
      tone: "default" as PersonaTone,
      useEmojis: true,
      useHeadersLists: true,
      userContext: "",
      customInstructions: "",
      icon: "",
      color: "",
    });
  };

  const onEdit = (persona: PersonaForUI) => setEditingPersona(persona);

  const onDelete = async (persona: PersonaForUI) => {
    const ok = await confirm({
      title: t("personaDeleteConfirm") || "Delete Persona?",
      description:
        t("personaDeleteWarning") ||
        `Are you sure you want to delete "${persona.name}"? This action cannot be undone.`,
      variant: "danger",
      confirmLabel: t("personaDelete") || "Delete",
      cancelLabel: t("cancel") || "Cancel",
    });
    if (!ok) return;

    setStatus(t("loading") || "Loading...");
    try {
      const res = await fetch("/api/personas", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: persona.id }),
      });
      const json = (await res.json()) as { error?: { message?: string } | string };
      if (!res.ok) {
        const errMsg =
          typeof json?.error === "string"
            ? json.error
            : (json?.error as { message?: string })?.message || t("failedDeletePersona");
        throw new Error(errMsg);
      }
      toast.success(t("personaDeleted") || "Persona deleted successfully");
      setStatus("");
      if (editingPersona?.id === persona.id) setEditingPersona(null);
      await refresh();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : t("failedDeletePersona");
      toast.error(message);
      setStatus(message);
    }
  };

  const onSave = async (payload: Partial<PersonaForUI>) => {
    setStatus(t("loading") || "Loading...");
    try {
      const isNew = !payload.id;
      const res = await fetch("/api/personas", {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as {
        data?: { persona?: PersonaForUI };
        persona?: PersonaForUI;
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const errMsg =
          typeof json?.error === "string"
            ? json.error
            : (json?.error as { message?: string })?.message || t("failedSavePersona");
        throw new Error(errMsg);
      }

      setStatus(t("success") || "Success");
      toast.success(
        isNew ? t("personaCreated") || "Persona created!" : t("personaSaved") || "Persona saved!"
      );
      const data = json.data || json;
      setEditingPersona((data as { persona?: PersonaForUI })?.persona || null);
      await refresh();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : t("failedSavePersona");
      toast.error(message);
      setStatus(message);
    }
  };

  const appliedPersonaName = useMemo(() => {
    if (selectedPersonaId) {
      return personas.find((p) => p.id === selectedPersonaId)?.name ?? contextPersonaName;
    }
    return contextPersonaName;
  }, [selectedPersonaId, personas, contextPersonaName]);

  const headerTitle = t("personasTitle") || "Manage Personas";
  const headerDescription =
    conversationId && appliedPersonaName
      ? `${t("personaApplied") || "Active Persona"}: ${appliedPersonaName}`
      : t("personasPageDescription");
  const headerActions = (
    <div className="flex shrink-0 items-center gap-2">
      {!inModal && (
        <Link
          href="/features/gems"
          className="touch-target-44 whitespace-nowrap rounded-lg border border-(--line) bg-(--surface) px-3 py-1.5 text-sm font-medium text-(--text) transition-[background-color,scale] duration-150 ease-out hover:bg-(--raised) active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
        >
          {t("manageGems")}
        </Link>
      )}
      <button
        type="button"
        onClick={onCreate}
        className="touch-target-44 shrink-0 whitespace-nowrap rounded-lg bg-(--accent) px-3 py-1.5 text-sm text-(--on-accent) font-medium hover:brightness-110 transition-[background-color,filter,scale] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
      >
        + {t("personaCreate") || "New Persona"}
      </button>
    </div>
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
            editingPersona || previewPersona
              ? "grid-cols-1 lg:grid-cols-[360px_1fr]"
              : "grid-cols-1"
          )}
        >
          <div className="min-w-0">
            {conversationId && selectedPersonaId && (
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={clearPersona}
                  className="rounded-lg border border-(--line) px-3 py-1.5 text-sm text-(--muted) transition-colors hover:bg-(--raised) hover:text-(--text) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                >
                  {t("personaRemove")}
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

            <PersonaList
              loading={loading}
              canApply={canApply}
              personas={personaList}
              selectedPersonaId={selectedPersonaId}
              onSelect={(persona) => applyPersonaToConversation(persona.id)}
              onPreview={(persona) => {
                setEditingPersona(null);
                setPreviewPersona(persona);
              }}
              onEdit={(persona) => {
                setPreviewPersona(null);
                onEdit(persona);
              }}
              onDelete={onDelete}
            />
          </div>

          {(editingPersona || previewPersona) && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-1">
              {editingPersona ? (
                <div className="rounded-xl border border-(--line) bg-(--surface) p-4 animate-in fade-in slide-in-from-right-4 duration-200">
                  <div className="flex justify-between items-center mb-4">
                    <h2 className="font-medium">{t("personaEdit")}</h2>
                    <button
                      type="button"
                      onClick={() => setEditingPersona(null)}
                      className="text-xs text-(--muted) hover:text-(--text)"
                    >
                      {t("cancel") || "Cancel"}
                    </button>
                  </div>
                  <PersonaEditor persona={editingPersona} onSave={onSave} />
                </div>
              ) : previewPersona ? (
                <div className="rounded-xl border border-(--line) bg-(--raised)/50 h-full">
                  <PersonaPreview persona={previewPersona} />
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
