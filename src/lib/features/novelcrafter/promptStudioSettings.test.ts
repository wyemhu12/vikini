// /lib/features/novelcrafter/promptStudioSettings.test.ts
import { describe, expect, it } from "vitest";
import { getDefaultContextNodes } from "./promptActions";
import { DEFAULT_PROMPT_DIRECTIVES } from "./promptDirectiveDefaults";
import {
  applyPreset,
  buildStreamPromptOverridePayload,
  createCustomPreset,
  createDefaultPromptStudioSettings,
  deleteCustomPreset,
  exportPromptStudioPresetBundle,
  hasCustomPromptStudioSettings,
  importCustomPreset,
  MAX_CUSTOM_PROMPT_PRESETS,
  MAX_PROMPT_PRESET_BUNDLE_BYTES,
  mergePromptStudioSettings,
  parsePromptStudioPresetBundle,
  resetActionOverride,
  resetAllPromptOverrides,
  sanitizePromptStudioSettings,
  setActionOverride,
  setAiOutputLanguage,
  setShowPromptInspector,
} from "./promptStudioSettings";

describe("promptStudioSettings (ST-01..ST-07)", () => {
  it("ST-01: sanitizePromptStudioSettings drops unknown action keys, strips invalid contextNodes, and repairs activePresetId", () => {
    const raw = {
      version: 1,
      activePresetId: "missing-custom-id",
      overrides: {
        "write:auto": {
          directive: "Custom directive",
          contextNodes: ["preceding_prose", "bogus_node", "preceding_prose"],
        },
        "unknown:action": {
          directive: "Should be dropped",
        },
      },
      customPresets: [],
    };

    const sanitized = sanitizePromptStudioSettings(raw);
    expect(sanitized.activePresetId).toBeNull();
    expect(sanitized.overrides["write:auto"]).toEqual({
      directive: "Custom directive",
      contextNodes: ["preceding_prose"],
    });
    expect(Object.prototype.hasOwnProperty.call(sanitized.overrides, "unknown:action")).toBe(false);
  });

  it("ST-02: setActionOverride removes the entry when directive and contextNodes both match defaults", () => {
    const base = createDefaultPromptStudioSettings();
    const withCustom = setActionOverride(base, "write:auto", {
      directive: "Write with extra suspense.",
    });
    expect(withCustom.overrides["write:auto"]?.directive).toBe("Write with extra suspense.");

    const reverted = setActionOverride(withCustom, "write:auto", {
      directive: DEFAULT_PROMPT_DIRECTIVES["write:auto"],
      contextNodes: [...getDefaultContextNodes("write:auto")],
    });
    expect(reverted.overrides["write:auto"]).toBeUndefined();
  });

  it("ST-03: resetActionOverride removes only the target key and preserves other overrides", () => {
    let state = createDefaultPromptStudioSettings();
    state = setActionOverride(state, "write:auto", { directive: "Custom Auto" });
    state = setActionOverride(state, "write:guided", { directive: "Custom Guided" });

    const afterSingleReset = resetActionOverride(state, "write:auto");
    expect(afterSingleReset.overrides["write:auto"]).toBeUndefined();
    expect(afterSingleReset.overrides["write:guided"]?.directive).toBe("Custom Guided");
  });

  it("ST-04: resetAllPromptOverrides clears all overrides and sets activePresetId=null while keeping customPresets", () => {
    let state = createDefaultPromptStudioSettings();
    state = setActionOverride(state, "write:auto", { directive: "Custom Auto" });
    const created = createCustomPreset(state, "My Preset", 1000, "preset-1");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const afterResetAll = resetAllPromptOverrides(created.settings);
    expect(afterResetAll.overrides).toEqual({});
    expect(afterResetAll.activePresetId).toBeNull();
    expect(afterResetAll.customPresets).toHaveLength(1);
  });

  it("ST-05 & ST-06: createCustomPreset snapshots overrides, enforces 80-char name & 20-preset cap, and deleteCustomPreset clears activePresetId", () => {
    let state = createDefaultPromptStudioSettings();
    state = setActionOverride(state, "write:auto", { directive: "Snapshot Directive" });

    const emptyRes = createCustomPreset(state, "   ");
    expect(emptyRes).toEqual({ ok: false, code: "EMPTY_NAME" });

    const longName = "N".repeat(120);
    const firstRes = createCustomPreset(state, longName, 1000, "preset-0");
    expect(firstRes.ok).toBe(true);
    if (!firstRes.ok) return;
    state = firstRes.settings;
    expect(state.customPresets).toHaveLength(1);
    expect(state.customPresets[0].name).toHaveLength(80);
    expect(state.activePresetId).toBe("preset-0");

    // Duplicate name rejected
    const dupRes = createCustomPreset(state, longName, 1001, "preset-dup");
    expect(dupRes).toEqual({ ok: false, code: "DUPLICATE_NAME" });

    // Fill up to MAX_CUSTOM_PROMPT_PRESETS (20)
    for (let i = 1; i < MAX_CUSTOM_PROMPT_PRESETS; i++) {
      const r = createCustomPreset(state, `Preset ${i}`, 1000 + i, `preset-${i}`);
      expect(r.ok).toBe(true);
      if (r.ok) state = r.settings;
    }
    expect(state.customPresets).toHaveLength(MAX_CUSTOM_PROMPT_PRESETS);
    expect(createCustomPreset(state, "Preset 21", 2000, "preset-21")).toEqual({
      ok: false,
      code: "LIMIT_REACHED",
    });

    // Delete active preset -> activePresetId resets to null
    const activeId = state.activePresetId!;
    const afterDelete = deleteCustomPreset(state, activeId);
    expect(afterDelete.customPresets).toHaveLength(MAX_CUSTOM_PROMPT_PRESETS - 1);
    expect(afterDelete.activePresetId).toBeNull();

    // Apply earlier custom preset
    const applied = applyPreset(afterDelete, "preset-0");
    expect(applied.activePresetId).toBe("preset-0");
    expect(applied.overrides["write:auto"]?.directive).toBe("Snapshot Directive");
  });

  it("ST-07: buildStreamPromptOverridePayload returns {} on default and returns overridden fields when customized", () => {
    const base = createDefaultPromptStudioSettings();
    expect(buildStreamPromptOverridePayload("write:auto", base)).toEqual({});

    const customized = setActionOverride(base, "write:auto", {
      directive: "Custom Auto Directive",
      contextNodes: ["style", "preceding_prose"],
    });
    expect(buildStreamPromptOverridePayload("write:auto", customized)).toEqual({
      promptDirectiveOverride: "Custom Auto Directive",
      contextNodes: ["style", "preceding_prose"],
    });
  });

  it("TC-P3-10: defaults showPromptInspector to false and sanitizes boolean cleanly", () => {
    const def = createDefaultPromptStudioSettings();
    expect(def.showPromptInspector).toBe(false);
    expect(sanitizePromptStudioSettings({ showPromptInspector: "yes" }).showPromptInspector).toBe(
      false
    );
    expect(sanitizePromptStudioSettings({ showPromptInspector: true }).showPromptInspector).toBe(
      true
    );
    expect(setShowPromptInspector(def, true).showPromptInspector).toBe(true);
  });

  it("Phase 8A: exports, parses, rejects invalid/oversize bundles, and deduplicates imported custom presets", () => {
    let state = createDefaultPromptStudioSettings();
    state = setActionOverride(state, "write:auto", { directive: "Dramatic noir tone" });
    const created = createCustomPreset(state, "Noir Pack", 1000, "preset-noir");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const exported = exportPromptStudioPresetBundle(created.settings, {
      presetId: "preset-noir",
      nowIso: "2026-12-23T00:00:00.000Z",
    });
    expect(exported.filename).toBe("Noir-Pack.json");

    const parsed = parsePromptStudioPresetBundle(exported.json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.name).toBe("Noir Pack");
    expect(parsed.overrides["write:auto"]?.directive).toBe("Dramatic noir tone");

    expect(parsePromptStudioPresetBundle("{bad")).toEqual({ ok: false, code: "INVALID_JSON" });
    expect(parsePromptStudioPresetBundle(JSON.stringify({ schemaVersion: 2 }))).toEqual({
      ok: false,
      code: "INVALID_SCHEMA",
    });
    expect(parsePromptStudioPresetBundle("x".repeat(MAX_PROMPT_PRESET_BUNDLE_BYTES + 1))).toEqual({
      ok: false,
      code: "TOO_LARGE",
    });

    const imported = importCustomPreset(
      created.settings,
      parsed.name,
      parsed.overrides,
      2000,
      "preset-noir-2"
    );
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.preset.name).toBe("Noir Pack (2)");
    expect(imported.settings.activePresetId).toBe("preset-noir-2");
    expect(imported.settings.overrides["write:auto"]?.directive).toBe("Dramatic noir tone");
  });

  it("Phase 8B: detects custom settings and merges local + cloud with NFC dedupe, cap 20, and cloud-wins per action", () => {
    const empty = createDefaultPromptStudioSettings();
    expect(hasCustomPromptStudioSettings(empty)).toBe(false);
    expect(empty.aiOutputLanguage).toBe("off");
    expect(hasCustomPromptStudioSettings({ ...empty, showPromptInspector: true })).toBe(true);
    expect(hasCustomPromptStudioSettings({ ...empty, aiOutputLanguage: "vi" })).toBe(true);
    expect(sanitizePromptStudioSettings({ aiOutputLanguage: "fr" }).aiOutputLanguage).toBe("off");
    expect(setAiOutputLanguage(empty, "en").aiOutputLanguage).toBe("en");

    const local = {
      overrides: {
        "write:auto": { directive: "Local write" },
        "rewrite:rephrase": { directive: "Local only rewrite" },
      },
      customPresets: [
        { id: "p-dup", name: "Noir Pack", createdAt: 1, overrides: {} },
        ...Array.from({ length: MAX_CUSTOM_PROMPT_PRESETS }, (_, i) => ({
          id: `local-${i}`,
          name: `Local ${i}`,
          createdAt: i + 10,
          overrides: {},
        })),
      ],
      activePresetId: "local-0",
      showPromptInspector: true,
      aiOutputLanguage: "vi" as const,
    };

    const cloud = {
      overrides: {
        "write:auto": { directive: "Cloud write wins" },
      },
      customPresets: [{ id: "p-cloud-1", name: "noir pack", createdAt: 50, overrides: {} }],
      activePresetId: "p-cloud-1",
      showPromptInspector: false,
      aiOutputLanguage: "off" as const,
    };

    const merged = mergePromptStudioSettings(local, cloud);
    expect(merged.overrides["write:auto"]?.directive).toBe("Cloud write wins");
    expect(merged.overrides["rewrite:rephrase"]?.directive).toBe("Local only rewrite");
    expect(merged.customPresets).toHaveLength(MAX_CUSTOM_PROMPT_PRESETS);
    expect(merged.customPresets[0].id).toBe("p-cloud-1");
    expect(merged.customPresets.some((p) => p.id === "p-dup")).toBe(false);
    expect(merged.activePresetId).toBe("p-cloud-1");
    expect(merged.showPromptInspector).toBe(true);
    expect(merged.aiOutputLanguage).toBe("vi");

    const cloudEn = mergePromptStudioSettings(local, { ...cloud, aiOutputLanguage: "en" });
    expect(cloudEn.aiOutputLanguage).toBe("en");
  });
});
