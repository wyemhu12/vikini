"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Users, Plus, Edit2, Trash2, AlertCircle, RotateCcw, Search } from "lucide-react";
import PersonaEditor from "@/app/features/personas/components/PersonaEditor";
import { DynamicIcon } from "@/components/ui/DynamicIcon";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PersonaForUI } from "@/app/features/personas/components/PersonaPreview";
import type { PersonaTone } from "@/types/persona";
import { useLanguage } from "@/app/features/chat/hooks/useLanguage";
import type { TranslationKey } from "@/lib/utils/translations";
import { toast } from "@/lib/store/toastStore";
import { confirm } from "@/lib/store/confirmStore";
import { logger } from "@/lib/utils/logger";

interface PremadePersona {
  id: string;
  name: string;
  description: string | null;
  tone: PersonaTone;
  use_emojis: boolean;
  use_headers_lists: boolean;
  user_context: string | null;
  custom_instructions: string | null;
  icon: string | null;
  color: string | null;
  is_premade: boolean;
}

const TONE_KEYS: Record<string, TranslationKey> = {
  default: "toneDefault",
  professional: "toneProfessional",
  friendly: "toneFriendly",
  candid: "toneCandid",
  quirky: "toneQuirky",
  efficient: "toneEfficient",
  cynical: "toneCynical",
  lawyer: "toneLawyer",
};

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function getSafeHexColor(color: string | null): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : null;
}

export default function PersonasManager() {
  const [personas, setPersonas] = useState<PremadePersona[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [toneFilter, setToneFilter] = useState<string>("all");

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingPersona, setEditingPersona] = useState<PremadePersona | null>(null);

  const { t } = useLanguage();
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const fetchPersonas = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch("/api/admin/personas", { cache: "no-store" });
      if (!res.ok) throw new Error(tRef.current("adminPersonasLoadFailed"));
      const json = (await res.json()) as {
        data?: { personas?: PremadePersona[] };
        personas?: PremadePersona[];
      };
      const data = json.data ?? json;
      setPersonas(data.personas ?? []);
    } catch (err: unknown) {
      logger.error("[PersonasManager] Failed to load personas:", err);
      setError(err instanceof Error ? err.message : tRef.current("adminPersonasLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPersonas();
  }, [fetchPersonas]);

  const filteredPersonas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return personas.filter((persona) => {
      if (toneFilter !== "all" && persona.tone !== toneFilter) return false;
      if (!q) return true;
      return (
        persona.name.toLowerCase().includes(q) ||
        (persona.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [personas, searchQuery, toneFilter]);

  const deletePersona = async (personaId: string) => {
    const ok = await confirm({
      title: t("confirmDeletePersona"),
      description: t("deletePersonaWarning"),
      variant: "danger",
      confirmLabel: t("personaDelete"),
      cancelLabel: t("cancel"),
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/admin/personas?id=${encodeURIComponent(personaId)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error?.message || t("adminPersonaDeleteFailed");
        throw new Error(msg);
      }

      toast.success(t("adminPersonaDeleted"));
      await fetchPersonas();
    } catch (err: unknown) {
      logger.error("[PersonasManager] Failed to delete persona:", err);
      toast.error(err instanceof Error ? err.message : t("adminPersonaDeleteFailed"));
    }
  };

  const handleSavePersona = async (personaData: Partial<PersonaForUI>) => {
    try {
      const method = personaData.id ? "PUT" : "POST";
      const res = await fetch("/api/admin/personas", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: personaData.id || undefined,
          name: personaData.name,
          description: personaData.description,
          tone: personaData.tone,
          useEmojis: personaData.useEmojis,
          useHeadersLists: personaData.useHeadersLists,
          userContext: personaData.userContext,
          customInstructions: personaData.customInstructions,
          icon: personaData.icon,
          color: personaData.color,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error?.message || t("adminPersonaSaveFailed");
        throw new Error(msg);
      }

      toast.success(t("adminPersonaSaved"));
      await fetchPersonas();
      setIsEditorOpen(false);
      setEditingPersona(null);
    } catch (err: unknown) {
      logger.error("[PersonasManager] Failed to save persona:", err);
      toast.error(err instanceof Error ? err.message : t("adminPersonaSaveFailed"));
    }
  };

  const openAddModal = () => {
    setEditingPersona(null);
    setIsEditorOpen(true);
  };

  const openEditModal = (persona: PremadePersona) => {
    setEditingPersona(persona);
    setIsEditorOpen(true);
  };

  if (loading) {
    return (
      <div role="status" className="space-y-4 py-2">
        <span className="sr-only">{t("loadingPersonas")}</span>
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-9 w-32 rounded-lg" />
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
          onClick={() => void fetchPersonas()}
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
          <Users aria-hidden="true" className="w-5 h-5 text-(--accent)" />
          <h2 className="text-xl font-semibold text-(--text)">{t("globalPersonasManagement")}</h2>
          <span className="text-sm text-(--muted)">
            ({filteredPersonas.length}/{personas.length} {t("personaCount")})
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchPersonas()}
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
            {t("addPersona")}
          </button>
        </div>
      </div>

      {personas.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-(--faint)"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t("adminPersonasSearchPlaceholder")}
              placeholder={t("adminPersonasSearchPlaceholder")}
              className="w-full pl-9 pr-3 py-2 bg-(--raised) border border-(--line) rounded-lg text-sm text-(--text) placeholder:text-(--faint) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
            />
          </div>

          <Select value={toneFilter} onValueChange={setToneFilter}>
            <SelectTrigger className="w-full sm:w-44" aria-label={t("adminPersonasFilterAllTones")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("adminPersonasFilterAllTones")}</SelectItem>
              {Object.entries(TONE_KEYS).map(([toneKey, labelKey]) => (
                <SelectItem key={toneKey} value={toneKey}>
                  {t(labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {personas.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title={t("noGlobalPersonas")}
          action={{ label: t("addPersona"), onClick: openAddModal }}
        />
      ) : filteredPersonas.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title={t("adminPersonasNoMatch")}
          action={{
            label: t("adminClearFilters"),
            onClick: () => {
              setSearchQuery("");
              setToneFilter("all");
            },
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPersonas.map((persona) => {
            const safeHex = getSafeHexColor(persona.color);
            return (
              <div
                key={persona.id}
                className="p-4 rounded-xl bg-(--raised) border border-(--line) hover:border-(--accent)/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {safeHex && (
                      <svg viewBox="0 0 12 12" aria-hidden="true" className="w-3 h-3 shrink-0">
                        <circle cx="6" cy="6" r="5" fill={safeHex} />
                      </svg>
                    )}
                    {persona.icon && (
                      <span className="shrink-0 flex items-center justify-center w-7 h-7 rounded-lg bg-(--surface) border border-(--line) text-(--text)">
                        <DynamicIcon name={persona.icon} className="w-4 h-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-semibold text-(--text) truncate">{persona.name}</h3>
                      <span className="inline-block rounded bg-(--surface) border border-(--line) px-1.5 py-0.5 text-xs text-(--muted)">
                        {TONE_KEYS[persona.tone] ? t(TONE_KEYS[persona.tone]) : persona.tone}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(persona)}
                      aria-label={`${t("edit")} ${persona.name}`}
                      className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-lg hover:bg-(--raised-hover) text-(--muted) hover:text-(--text) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                      title={t("edit")}
                    >
                      <Edit2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deletePersona(persona.id)}
                      aria-label={`${t("personaDelete")} ${persona.name}`}
                      className="inline-flex h-9 w-9 md:h-8 md:w-8 items-center justify-center rounded-lg hover:bg-(--danger)/20 text-(--muted) hover:text-(--danger) transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
                      title={t("personaDelete")}
                    >
                      <Trash2 aria-hidden="true" className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {persona.description && (
                  <p className="text-sm text-(--muted) line-clamp-2">{persona.description}</p>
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
              {editingPersona ? t("editGlobalPersona") : t("createGlobalPersona")}
            </DialogTitle>
          </DialogHeader>

          <div className="max-h-96 overflow-y-auto pr-1">
            <PersonaEditor
              persona={
                editingPersona
                  ? {
                      id: editingPersona.id,
                      name: editingPersona.name,
                      description: editingPersona.description || "",
                      tone: editingPersona.tone || "default",
                      useEmojis: editingPersona.use_emojis ?? true,
                      useHeadersLists: editingPersona.use_headers_lists ?? true,
                      userContext: editingPersona.user_context || "",
                      customInstructions: editingPersona.custom_instructions || "",
                      icon: editingPersona.icon || "",
                      color: editingPersona.color || "",
                    }
                  : null
              }
              onSave={handleSavePersona}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
