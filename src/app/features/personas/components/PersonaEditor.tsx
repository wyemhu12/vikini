"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import type { TranslationKey } from "@/lib/utils/translations";
import { usePersonaStore } from "../stores/usePersonaStore";
import type { PersonaForUI } from "./PersonaPreview";
import type { PersonaTone } from "@/types/persona";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import IconPicker from "@/components/ui/IconPicker";

interface PersonaEditorProps {
  persona: PersonaForUI | null;
  onSave: (persona: Partial<PersonaForUI>) => void;
}

const getToneOptions = (
  t: (key: TranslationKey) => string
): { value: PersonaTone; label: string; description: string }[] => [
  { value: "default", label: t("toneDefault"), description: t("toneDefaultDesc") },
  { value: "professional", label: t("toneProfessional"), description: t("toneProfessionalDesc") },
  { value: "friendly", label: t("toneFriendly"), description: t("toneFriendlyDesc") },
  { value: "candid", label: t("toneCandid"), description: t("toneCandidDesc") },
  { value: "quirky", label: t("toneQuirky"), description: t("toneQuirkyDesc") },
  { value: "efficient", label: t("toneEfficient"), description: t("toneEfficientDesc") },
  { value: "cynical", label: t("toneCynical"), description: t("toneCynicalDesc") },
  { value: "lawyer", label: t("toneLawyer"), description: t("toneLawyerDesc") },
];

export default function PersonaEditor({ persona, onSave }: PersonaEditorProps) {
  const { t } = useLanguage();
  const toneOptions = useMemo(() => getToneOptions(t), [t]);

  const baseId = useId();
  const nameId = `${baseId}-name`;
  const iconId = `${baseId}-icon`;
  const descId = `${baseId}-desc`;
  const toneLabelId = `${baseId}-tone`;
  const charLabelId = `${baseId}-char`;
  const contextId = `${baseId}-context`;
  const customInstId = `${baseId}-custom-inst`;
  const saveHintId = `${baseId}-save-hint`;

  const [dirty, setDirty] = useState(false);
  const setHasDirtyEditor = usePersonaStore((s) => s.setHasDirtyEditor);

  // Sync dirty state to store for modal close warning and reset on unmount
  useEffect(() => {
    setHasDirtyEditor(dirty);
  }, [dirty, setHasDirtyEditor]);

  useEffect(() => {
    return () => {
      setHasDirtyEditor(false);
    };
  }, [setHasDirtyEditor]);
  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tone, setTone] = useState<PersonaTone>("default");
  const [useEmojis, setUseEmojis] = useState(true);
  const [useHeadersLists, setUseHeadersLists] = useState(true);
  const [userContext, setUserContext] = useState("");
  const [customInstructions, setCustomInstructions] = useState("");
  const [icon, setIcon] = useState("");
  const syncedPersonaKeyRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const personaKey = persona ? persona.id || "__new__" : "__empty__";
    if (syncedPersonaKeyRef.current === personaKey) return;
    syncedPersonaKeyRef.current = personaKey;
    setId(persona?.id || null);
    setName(persona?.name || "");
    setDescription(persona?.description || "");
    setTone(persona?.tone || "default");
    setUseEmojis(persona?.useEmojis ?? true);
    setUseHeadersLists(persona?.useHeadersLists ?? true);
    setUserContext(persona?.userContext || "");
    setCustomInstructions(persona?.customInstructions || "");
    setIcon(persona?.icon || "");
    setDirty(false);
  }, [persona]);

  const canSave = useMemo(() => {
    if (!name.trim()) return false;
    return dirty;
  }, [dirty, name]);

  const saveDisabledReason = !name.trim()
    ? t("personaSaveHintNameRequired")
    : !dirty
      ? t("personaSaveHintNoChanges")
      : null;

  const title = persona?.id
    ? `${t("personaEdit") || "Edit Persona"}${dirty ? " *" : ""}`
    : t("personaCreate") || "Create Persona";

  const handleChange =
    (setter: React.Dispatch<React.SetStateAction<string>>) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setter(e.target.value);
      setDirty(true);
    };

  const save = () => {
    if (!canSave) return;
    onSave?.({
      id: id || undefined,
      name,
      description,
      tone,
      useEmojis,
      useHeadersLists,
      userContext,
      customInstructions,
      icon,
    });
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-sm font-medium">{title}</div>
        <Button
          type="button"
          size="sm"
          onClick={save}
          disabled={!canSave}
          aria-describedby={saveDisabledReason ? saveHintId : undefined}
        >
          {t("personaSave")}
        </Button>
      </div>
      {saveDisabledReason && (
        <p id={saveHintId} className="mb-3 text-xs text-(--muted)">
          {saveDisabledReason}
        </p>
      )}

      <div className="space-y-4">
        {/* Name & Icon */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <label htmlFor={nameId} className="mb-1 block text-xs text-(--muted)">
              {t("personaName") || "Persona Name"}
            </label>
            <Input
              id={nameId}
              value={name}
              onChange={handleChange(setName)}
              placeholder={t("personaPlaceholderName") || "e.g. Code Assistant, Legal Advisor"}
              className="w-full bg-(--raised) border-(--line) focus-visible:ring-2 focus-visible:ring-(--ring) text-(--text) px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={iconId} className="mb-1 block text-xs text-(--muted)">
              {t("selectIcon") || "Icon"}
            </label>
            <IconPicker
              id={iconId}
              value={icon}
              onSelect={(selectedIcon) => {
                setIcon(selectedIcon);
                setDirty(true);
              }}
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label htmlFor={descId} className="mb-1 block text-xs text-(--muted)">
            {t("personaDescription") || "Description"}
          </label>
          <Input
            id={descId}
            value={description}
            onChange={handleChange(setDescription)}
            placeholder={t("personaPlaceholderDesc") || "Brief description of the persona"}
            className="w-full bg-(--raised) border-(--line) focus-visible:ring-2 focus-visible:ring-(--ring) text-(--text) px-3 py-2 text-sm"
          />
        </div>

        {/* Base Style & Tone */}
        <div>
          <span id={toneLabelId} className="mb-2 block text-xs text-(--muted) font-semibold">
            {t("personaTone") || "Base Style & Tone"}
          </span>
          <div
            role="group"
            aria-labelledby={toneLabelId}
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            {toneOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={tone === opt.value}
                onClick={() => {
                  setTone(opt.value);
                  setDirty(true);
                }}
                className={`rounded-lg border px-3 py-2 text-left transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none cursor-pointer ${
                  tone === opt.value
                    ? "border-(--accent) bg-(--accent)/10 text-(--text)"
                    : "border-(--line) bg-(--surface) hover:bg-(--raised) text-(--muted)"
                }`}
              >
                <div className="text-xs font-medium">{opt.label}</div>
                <div className="text-xs text-(--muted) mt-0.5">{opt.description}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Characteristics toggles */}
        <div>
          <span id={charLabelId} className="mb-2 block text-xs text-(--muted) font-semibold">
            {t("personaCharacteristics") || "Characteristics"}
          </span>
          <div role="group" aria-labelledby={charLabelId} className="flex flex-wrap gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useEmojis}
                onChange={(e) => {
                  setUseEmojis(e.target.checked);
                  setDirty(true);
                }}
                className="rounded border-(--line) bg-(--raised) text-(--accent) focus:ring-(--accent)"
              />
              <span className="text-sm text-(--text)">{t("personaUseEmojis") || "Use Emojis"}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useHeadersLists}
                onChange={(e) => {
                  setUseHeadersLists(e.target.checked);
                  setDirty(true);
                }}
                className="rounded border-(--line) bg-(--raised) text-(--accent) focus:ring-(--accent)"
              />
              <span className="text-sm text-(--text)">
                {t("personaUseHeadersLists") || "Headers & Lists"}
              </span>
            </label>
          </div>
        </div>

        {/* User Context */}
        <div>
          <label htmlFor={contextId} className="mb-1 flex justify-between text-xs text-(--muted)">
            <span>{t("personaUserContext") || "What should AI know about you?"}</span>
            <span className={userContext.length > 5000 ? "text-(--danger)" : "text-(--muted)"}>
              {userContext.length} / 5000
            </span>
          </label>
          <Textarea
            id={contextId}
            value={userContext}
            onChange={handleChange(setUserContext)}
            rows={3}
            placeholder={
              t("personaPlaceholderContext") ||
              "e.g. I'm a software engineer working on web apps..."
            }
            className="w-full resize-y bg-(--raised) border-(--line) focus-visible:ring-1 focus-visible:ring-(--accent) text-(--text) px-3 py-2 text-sm leading-6"
          />
        </div>

        {/* Custom Instructions */}
        <div>
          <label
            htmlFor={customInstId}
            className="mb-1 flex justify-between text-xs text-(--muted)"
          >
            <span>{t("personaCustomInstructions") || "Custom Instructions (Rules)"}</span>
            <span
              className={customInstructions.length > 10000 ? "text-(--danger)" : "text-(--muted)"}
            >
              {customInstructions.length} / 10000
            </span>
          </label>
          <Textarea
            id={customInstId}
            value={customInstructions}
            onChange={handleChange(setCustomInstructions)}
            rows={8}
            placeholder={
              t("personaPlaceholderInstructions") ||
              "e.g. Always start with a TL;DR summary, use bullet points for long paragraphs..."
            }
            className="w-full resize-y bg-(--raised) border-(--line) focus-visible:ring-1 focus-visible:ring-(--accent) text-(--text) px-3 py-2 text-sm leading-6"
          />
        </div>
      </div>
    </div>
  );
}
