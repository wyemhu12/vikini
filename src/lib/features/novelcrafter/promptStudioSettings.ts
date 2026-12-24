// /lib/features/novelcrafter/promptStudioSettings.ts
// Pure state, sanitization, preset management, and stream override builder for Prompt Studio

import { normalizeContextNodes, type NovelcrafterContextNode } from "./contextNodes";
import {
  getDefaultContextNodes,
  isPromptActionKey,
  resolveEffectiveContextNodes,
  type NovelcrafterPromptActionKey,
  type PromptActionOverride,
  type PromptOverrideMap,
} from "./promptActions";
import { DEFAULT_PROMPT_DIRECTIVES } from "./promptDirectiveDefaults";
import { BUILT_IN_PROMPT_PRESETS, isBuiltInPresetId } from "./promptStudioPresets";
import { FIELD_MAX_LENGTHS, truncateText } from "./stateLimits";
import {
  NOVELCRAFTER_AI_OUTPUT_LANGUAGES,
  type NovelcrafterAiOutputLanguage,
} from "./storyConstants";

export type { PromptActionOverride, PromptOverrideMap };

export interface PromptStudioCustomPreset {
  id: string;
  name: string;
  createdAt: number;
  overrides: PromptOverrideMap;
}

export interface PromptStudioSettings {
  overrides: PromptOverrideMap;
  customPresets: PromptStudioCustomPreset[];
  activePresetId: string | null;
  showPromptInspector: boolean;
  aiOutputLanguage: NovelcrafterAiOutputLanguage;
}

function isAiOutputLanguage(value: unknown): value is NovelcrafterAiOutputLanguage {
  return (
    typeof value === "string" &&
    (NOVELCRAFTER_AI_OUTPUT_LANGUAGES as readonly string[]).includes(value)
  );
}

export const MAX_CUSTOM_PROMPT_PRESETS = 20 as const;
export const PROMPT_PRESET_BUNDLE_VERSION = 1 as const;
export const MAX_PROMPT_PRESET_BUNDLE_BYTES = 512 * 1024;

export interface PromptStudioPresetBundle {
  schemaVersion: typeof PROMPT_PRESET_BUNDLE_VERSION;
  exportedAt: string;
  preset: {
    name: string;
    overrides: PromptOverrideMap;
  };
}

export type ParsePromptPresetBundleResult =
  | { ok: true; name: string; overrides: PromptOverrideMap }
  | { ok: false; code: "TOO_LARGE" | "INVALID_JSON" | "INVALID_SCHEMA" };

function sanitizePresetFilename(name: string): string {
  const cleaned = (name || "")
    .normalize("NFC")
    .trim()
    .replace(/[<>:"/\\|?*\p{Cc}]+/gu, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `${cleaned || "prompt-studio-preset"}.json`;
}

function resolveUniquePresetName(
  desiredName: string,
  existingPresets: readonly PromptStudioCustomPreset[]
): string {
  const base = truncateText(desiredName, FIELD_MAX_LENGTHS.promptPresetName).trim();
  const existingLower = new Set(existingPresets.map((p) => p.name.normalize("NFC").toLowerCase()));
  if (!existingLower.has(base.normalize("NFC").toLowerCase())) {
    return base;
  }
  for (let suffix = 2; suffix < 100; suffix += 1) {
    const tail = ` (${suffix})`;
    const maxBase = Math.max(1, FIELD_MAX_LENGTHS.promptPresetName - tail.length);
    const candidate = `${base.slice(0, maxBase).trim()}${tail}`;
    if (!existingLower.has(candidate.normalize("NFC").toLowerCase())) {
      return candidate;
    }
  }
  return base;
}

export function exportPromptStudioPresetBundle(
  settings: PromptStudioSettings,
  options?: { presetId?: string | null; fallbackName?: string; nowIso?: string }
): { json: string; filename: string; name: string } {
  const targetId = options?.presetId ?? settings.activePresetId;
  let name = options?.fallbackName?.trim() || "Prompt Studio Preset";
  let overrides: PromptOverrideMap = cloneOverrideMap(settings.overrides);

  if (targetId && isBuiltInPresetId(targetId)) {
    name = options?.fallbackName?.trim() || targetId;
    overrides = cloneOverrideMap(BUILT_IN_PROMPT_PRESETS[targetId].overrides);
  } else if (targetId) {
    const custom = settings.customPresets.find((p) => p.id === targetId);
    if (custom) {
      name = custom.name;
      overrides = cloneOverrideMap(custom.overrides);
    }
  }

  const bundle: PromptStudioPresetBundle = {
    schemaVersion: PROMPT_PRESET_BUNDLE_VERSION,
    exportedAt: options?.nowIso ?? new Date().toISOString(),
    preset: {
      name: truncateText(name, FIELD_MAX_LENGTHS.promptPresetName).trim() || "Prompt Studio Preset",
      overrides,
    },
  };

  return {
    json: JSON.stringify(bundle, null, 2),
    filename: sanitizePresetFilename(bundle.preset.name),
    name: bundle.preset.name,
  };
}

export function parsePromptStudioPresetBundle(rawJson: string): ParsePromptPresetBundleResult {
  const byteSize =
    typeof TextEncoder !== "undefined"
      ? new TextEncoder().encode(rawJson).byteLength
      : rawJson.length;
  if (byteSize > MAX_PROMPT_PRESET_BUNDLE_BYTES) {
    return { ok: false, code: "TOO_LARGE" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, code: "INVALID_JSON" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, code: "INVALID_SCHEMA" };
  }
  const root = parsed as Record<string, unknown>;
  if (root.schemaVersion !== PROMPT_PRESET_BUNDLE_VERSION) {
    return { ok: false, code: "INVALID_SCHEMA" };
  }
  if (!root.preset || typeof root.preset !== "object" || Array.isArray(root.preset)) {
    return { ok: false, code: "INVALID_SCHEMA" };
  }
  const presetObj = root.preset as Record<string, unknown>;
  const name = truncateText(presetObj.name, FIELD_MAX_LENGTHS.promptPresetName).trim();
  if (!name) {
    return { ok: false, code: "INVALID_SCHEMA" };
  }
  if (
    !presetObj.overrides ||
    typeof presetObj.overrides !== "object" ||
    Array.isArray(presetObj.overrides)
  ) {
    return { ok: false, code: "INVALID_SCHEMA" };
  }
  return {
    ok: true,
    name,
    overrides: sanitizeOverrideMap(presetObj.overrides),
  };
}

export function importCustomPreset(
  settings: PromptStudioSettings,
  rawName: string,
  rawOverrides: PromptOverrideMap,
  nowMs = Date.now(),
  id = `preset-${nowMs}`
): CreateCustomPresetResult {
  const trimmedName = truncateText(rawName, FIELD_MAX_LENGTHS.promptPresetName).trim();
  if (!trimmedName) {
    return { ok: false, code: "EMPTY_NAME" };
  }
  if (settings.customPresets.length >= MAX_CUSTOM_PROMPT_PRESETS) {
    return { ok: false, code: "LIMIT_REACHED" };
  }
  const uniqueName = resolveUniquePresetName(trimmedName, settings.customPresets);
  const overrides = sanitizeOverrideMap(rawOverrides);
  const preset: PromptStudioCustomPreset = {
    id,
    name: uniqueName,
    createdAt: Math.max(0, Math.floor(nowMs)),
    overrides,
  };
  return {
    ok: true,
    preset,
    settings: {
      ...settings,
      overrides: cloneOverrideMap(overrides),
      customPresets: [...settings.customPresets, preset],
      activePresetId: preset.id,
    },
  };
}

export function createDefaultPromptStudioSettings(): PromptStudioSettings {
  return {
    overrides: {},
    customPresets: [],
    activePresetId: null,
    showPromptInspector: false,
    aiOutputLanguage: "off",
  };
}

export function areContextNodesEqual(
  a: readonly NovelcrafterContextNode[],
  b: readonly NovelcrafterContextNode[]
): boolean {
  return a.length === b.length && a.every((node, idx) => node === b[idx]);
}

export function cloneOverrideMap(source: PromptOverrideMap): PromptOverrideMap {
  const result: PromptOverrideMap = {};
  for (const [key, val] of Object.entries(source)) {
    if (!isPromptActionKey(key) || !val) continue;
    result[key] = {
      ...(val.directive !== undefined ? { directive: val.directive } : {}),
      ...(val.contextNodes !== undefined ? { contextNodes: [...val.contextNodes] } : {}),
    };
  }
  return result;
}

export function normalizeActionOverride(
  key: NovelcrafterPromptActionKey,
  raw: unknown
): PromptActionOverride | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;

  let directive: string | undefined;
  if (typeof obj.directive === "string") {
    const clamped = truncateText(obj.directive, FIELD_MAX_LENGTHS.promptDirectiveOverride).trim();
    if (clamped.length > 0 && clamped !== DEFAULT_PROMPT_DIRECTIVES[key]) {
      directive = clamped;
    }
  }

  let contextNodes: NovelcrafterContextNode[] | undefined;
  const normalizedNodes = normalizeContextNodes(obj.contextNodes);
  if (normalizedNodes !== undefined) {
    const effective = resolveEffectiveContextNodes(key, normalizedNodes);
    const defaults = getDefaultContextNodes(key);
    if (!areContextNodesEqual(effective, defaults)) {
      contextNodes = effective;
    }
  }

  if (directive === undefined && contextNodes === undefined) {
    return undefined;
  }

  return {
    ...(directive !== undefined ? { directive } : {}),
    ...(contextNodes !== undefined ? { contextNodes } : {}),
  };
}

export function sanitizeOverrideMap(raw: unknown): PromptOverrideMap {
  if (!raw || typeof raw !== "object") return {};
  const result: PromptOverrideMap = {};
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    if (!isPromptActionKey(rawKey)) continue;
    const normalized = normalizeActionOverride(rawKey, rawVal);
    if (normalized) {
      result[rawKey] = normalized;
    }
  }
  return result;
}

export function sanitizePromptStudioSettings(raw: unknown): PromptStudioSettings {
  if (!raw || typeof raw !== "object") {
    return createDefaultPromptStudioSettings();
  }
  const root = raw as Record<string, unknown>;
  const overrides = sanitizeOverrideMap(root.overrides);

  const rawPresets = Array.isArray(root.customPresets) ? root.customPresets : [];
  const customPresets: PromptStudioCustomPreset[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();

  for (
    let i = 0;
    i < rawPresets.length && customPresets.length < MAX_CUSTOM_PROMPT_PRESETS;
    i += 1
  ) {
    const entry = rawPresets[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const name = truncateText(obj.name, FIELD_MAX_LENGTHS.promptPresetName).trim();
    if (!name) continue;
    const lowerName = name.normalize("NFC").toLowerCase();
    if (seenNames.has(lowerName)) continue;

    const id = truncateText(obj.id, 100, `preset-${i + 1}`).trim() || `preset-${i + 1}`;
    if (seenIds.has(id) || isBuiltInPresetId(id)) continue;

    seenIds.add(id);
    seenNames.add(lowerName);

    const createdAt =
      typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt) && obj.createdAt >= 0
        ? Math.floor(obj.createdAt)
        : 0;

    customPresets.push({
      id,
      name,
      createdAt,
      overrides: sanitizeOverrideMap(obj.overrides),
    });
  }

  const rawActiveId = typeof root.activePresetId === "string" ? root.activePresetId.trim() : "";
  const isValidActive =
    Boolean(rawActiveId) &&
    (isBuiltInPresetId(rawActiveId) || customPresets.some((p) => p.id === rawActiveId));

  const showPromptInspector =
    typeof root.showPromptInspector === "boolean" ? root.showPromptInspector : false;
  const aiOutputLanguage: NovelcrafterAiOutputLanguage = isAiOutputLanguage(root.aiOutputLanguage)
    ? root.aiOutputLanguage
    : "off";

  return {
    overrides,
    customPresets,
    activePresetId: isValidActive ? rawActiveId : null,
    showPromptInspector,
    aiOutputLanguage,
  };
}

export function setActionOverride(
  settings: PromptStudioSettings,
  key: NovelcrafterPromptActionKey,
  next: PromptActionOverride
): PromptStudioSettings {
  const normalized = normalizeActionOverride(key, next);
  const nextOverrides: PromptOverrideMap = { ...settings.overrides };
  if (normalized) {
    nextOverrides[key] = normalized;
  } else {
    delete nextOverrides[key];
  }
  return {
    ...settings,
    overrides: nextOverrides,
  };
}

export function resetActionOverride(
  settings: PromptStudioSettings,
  key: NovelcrafterPromptActionKey
): PromptStudioSettings {
  if (!settings.overrides[key]) return settings;
  const nextOverrides: PromptOverrideMap = { ...settings.overrides };
  delete nextOverrides[key];
  return {
    ...settings,
    overrides: nextOverrides,
  };
}

export function resetAllPromptOverrides(settings: PromptStudioSettings): PromptStudioSettings {
  return {
    ...settings,
    overrides: {},
    activePresetId: null,
  };
}

export type CreateCustomPresetResult =
  | { ok: true; settings: PromptStudioSettings; preset: PromptStudioCustomPreset }
  | { ok: false; code: "EMPTY_NAME" | "LIMIT_REACHED" | "DUPLICATE_NAME" };

export function createCustomPreset(
  settings: PromptStudioSettings,
  rawName: string,
  nowMs = Date.now(),
  id = `preset-${nowMs}`
): CreateCustomPresetResult {
  const name = truncateText(rawName, FIELD_MAX_LENGTHS.promptPresetName).trim();
  if (!name) {
    return { ok: false, code: "EMPTY_NAME" };
  }
  if (settings.customPresets.length >= MAX_CUSTOM_PROMPT_PRESETS) {
    return { ok: false, code: "LIMIT_REACHED" };
  }
  const normalizedName = name.normalize("NFC").toLowerCase();
  const hasDuplicate = settings.customPresets.some(
    (p) => p.name.normalize("NFC").toLowerCase() === normalizedName
  );
  if (hasDuplicate) {
    return { ok: false, code: "DUPLICATE_NAME" };
  }

  const preset: PromptStudioCustomPreset = {
    id,
    name,
    createdAt: Math.max(0, Math.floor(nowMs)),
    overrides: cloneOverrideMap(settings.overrides),
  };

  return {
    ok: true,
    preset,
    settings: {
      ...settings,
      customPresets: [...settings.customPresets, preset],
      activePresetId: preset.id,
    },
  };
}

export function deleteCustomPreset(
  settings: PromptStudioSettings,
  presetId: string
): PromptStudioSettings {
  const nextCustom = settings.customPresets.filter((p) => p.id !== presetId);
  if (nextCustom.length === settings.customPresets.length) {
    return settings;
  }
  return {
    ...settings,
    customPresets: nextCustom,
    activePresetId: settings.activePresetId === presetId ? null : settings.activePresetId,
  };
}

export function applyPreset(
  settings: PromptStudioSettings,
  presetId: string
): PromptStudioSettings {
  if (isBuiltInPresetId(presetId)) {
    const builtIn = BUILT_IN_PROMPT_PRESETS[presetId];
    return {
      ...settings,
      overrides: cloneOverrideMap(builtIn.overrides),
      activePresetId: presetId,
    };
  }
  const found = settings.customPresets.find((p) => p.id === presetId);
  if (!found) {
    return settings;
  }
  return {
    ...settings,
    overrides: cloneOverrideMap(found.overrides),
    activePresetId: found.id,
  };
}

export function setShowPromptInspector(
  settings: PromptStudioSettings,
  enabled: boolean
): PromptStudioSettings {
  return {
    ...settings,
    showPromptInspector: Boolean(enabled),
  };
}

export function setAiOutputLanguage(
  settings: PromptStudioSettings,
  language: NovelcrafterAiOutputLanguage
): PromptStudioSettings {
  return {
    ...settings,
    aiOutputLanguage: isAiOutputLanguage(language) ? language : "off",
  };
}

export function hasCustomPromptStudioSettings(settings: PromptStudioSettings): boolean {
  return (
    Object.keys(settings.overrides).length > 0 ||
    settings.customPresets.length > 0 ||
    settings.activePresetId !== null ||
    settings.showPromptInspector === true ||
    settings.aiOutputLanguage !== "off"
  );
}

/**
 * Merges local and cloud Prompt Studio settings without losing custom presets on first sync.
 * - Action overrides: cloud wins per key; local-only keys are preserved.
 * - Custom presets: union with NFC case-insensitive name & ID deduplication, capped at 20.
 * - activePresetId & showPromptInspector: prefer cloud when customized, otherwise preserve local.
 */
export function mergePromptStudioSettings(
  local: PromptStudioSettings,
  cloud: PromptStudioSettings
): PromptStudioSettings {
  const safeLocal = sanitizePromptStudioSettings(local);
  const safeCloud = sanitizePromptStudioSettings(cloud);

  const mergedOverrides: PromptOverrideMap = {
    ...cloneOverrideMap(safeLocal.overrides),
    ...cloneOverrideMap(safeCloud.overrides),
  };

  const mergedPresets: PromptStudioCustomPreset[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();

  for (const preset of [...safeCloud.customPresets, ...safeLocal.customPresets]) {
    if (mergedPresets.length >= MAX_CUSTOM_PROMPT_PRESETS) break;
    const lowerName = preset.name.normalize("NFC").toLowerCase();
    if (seenIds.has(preset.id) || seenNames.has(lowerName) || isBuiltInPresetId(preset.id)) {
      continue;
    }
    seenIds.add(preset.id);
    seenNames.add(lowerName);
    mergedPresets.push({
      ...preset,
      overrides: cloneOverrideMap(preset.overrides),
    });
  }

  const candidateActive = safeCloud.activePresetId ?? safeLocal.activePresetId;
  const activePresetId =
    candidateActive &&
    (isBuiltInPresetId(candidateActive) || mergedPresets.some((p) => p.id === candidateActive))
      ? candidateActive
      : null;

  return sanitizePromptStudioSettings({
    overrides: mergedOverrides,
    customPresets: mergedPresets,
    activePresetId,
    showPromptInspector: safeCloud.showPromptInspector || safeLocal.showPromptInspector,
    aiOutputLanguage:
      safeCloud.aiOutputLanguage !== "off"
        ? safeCloud.aiOutputLanguage
        : safeLocal.aiOutputLanguage,
  });
}

export interface StreamPromptOverridePayload {
  promptDirectiveOverride?: string;
  contextNodes?: NovelcrafterContextNode[];
}

export function buildStreamPromptOverridePayload(
  key: NovelcrafterPromptActionKey | null,
  settings: PromptStudioSettings
): StreamPromptOverridePayload {
  if (!key) return {};
  const entry = settings.overrides[key];
  if (!entry) return {};
  return {
    ...(entry.directive ? { promptDirectiveOverride: entry.directive } : {}),
    ...(entry.contextNodes ? { contextNodes: [...entry.contextNodes] } : {}),
  };
}
