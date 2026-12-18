"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import { useLanguage } from "../../chat/hooks/useLanguage";
import { useGemStore } from "../stores/useGemStore";
import { Gem } from "./GemPreview";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import IconPicker from "@/components/ui/IconPicker";

interface GemEditorProps {
  gem: Gem | null;
  onSave: (gem: Partial<Gem>) => void;
  language?: string;
}

export default function GemEditor({ gem, onSave, language: languageProp }: GemEditorProps) {
  const { language: hookLanguage, t: hookT } = useLanguage();

  // Use prop if provided (Admin), otherwise use hook (normal Gems page)
  const _language = languageProp || hookLanguage;
  // When languageProp matches hook language (or no prop), use hook's t directly
  // Otherwise fall back to key (Admin with different language - rare case)
  const t = hookT;

  const isReadOnly = !!gem?.isPremade;

  const baseId = useId();
  const nameId = `${baseId}-name`;
  const iconId = `${baseId}-icon`;
  const descId = `${baseId}-desc`;
  const instId = `${baseId}-inst`;

  const [dirty, setDirty] = useState(false);
  const setHasDirtyEditor = useGemStore((s) => s.setHasDirtyEditor);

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
  const [instructions, setInstructions] = useState("");
  const [icon, setIcon] = useState("");
  const [color, setColor] = useState("");

  useEffect(() => {
    setId(gem?.id || null);
    setName(gem?.name || "");
    setDescription(gem?.description || "");
    setInstructions(gem?.instructions || gem?.instruction || "");
    setIcon(gem?.icon || "");
    setColor(gem?.color || "");
    setDirty(false);
  }, [gem?.id, gem]);

  const canSave = useMemo(() => {
    if (isReadOnly) return false;
    if (!name.trim()) return false;
    return dirty;
  }, [dirty, isReadOnly, name]);

  const isNew = !gem?.id;

  const title = gem
    ? isReadOnly
      ? `${t("premadeGems")} (${t("readOnly")})`
      : isNew
        ? `${t("createGem") || "Create Gem"}${dirty ? " *" : ""}`
        : `${t("editGem") || "Edit Gem"}${dirty ? " *" : ""}`
    : t("selectModel");

  const handleChange =
    (setter: React.Dispatch<React.SetStateAction<string>>) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setter(e.target.value);
      setDirty(true);
    };

  const save = () => {
    if (!canSave) return;
    onSave?.({
      id: id || undefined, // or handled in parent logic for new gems
      name,
      description,
      instructions,
      icon,
      color,
    });
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-sm font-medium">{title}</div>
        {!isReadOnly && (
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            aria-label={t("saveGem") || "Save"}
            className="rounded-lg bg-(--accent) px-3 py-2 text-sm font-medium text-(--on-accent) transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--ring)"
          >
            {t("saveGem")}
          </button>
        )}
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <label htmlFor={nameId} className="mb-1 block text-xs text-(--muted)">
              {t("gemName")}
            </label>
            <Input
              id={nameId}
              value={name}
              onChange={handleChange(setName)}
              disabled={isReadOnly}
              placeholder={t("gemPlaceholderName")}
              className="w-full bg-(--raised) border-(--line) focus-visible:ring-1 focus-visible:ring-(--accent) text-(--text) px-3 py-2 text-sm disabled:opacity-60"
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
              disabled={isReadOnly}
            />
          </div>
        </div>

        <div>
          <label htmlFor={descId} className="mb-1 block text-xs text-(--muted)">
            {t("gemDescription")}
          </label>
          <Input
            id={descId}
            value={description}
            onChange={handleChange(setDescription)}
            disabled={isReadOnly}
            placeholder={t("gemPlaceholderDesc")}
            className="w-full bg-(--raised) border-(--line) focus-visible:ring-1 focus-visible:ring-(--accent) text-(--text) px-3 py-2 text-sm disabled:opacity-60"
          />
        </div>

        <div>
          <label htmlFor={instId} className="mb-1 block text-xs text-(--muted)">
            {t("gemInstructions")}
          </label>
          <Textarea
            id={instId}
            value={instructions}
            onChange={handleChange(setInstructions)}
            disabled={isReadOnly}
            rows={14}
            placeholder={t("gemPlaceholderInst")}
            className="w-full resize-y bg-(--raised) border-(--line) focus-visible:ring-1 focus-visible:ring-(--accent) text-(--text) px-3 py-2 text-sm leading-6 disabled:opacity-60"
          />
        </div>
      </div>
    </div>
  );
}
