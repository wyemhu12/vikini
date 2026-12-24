import { describe, expect, it } from "vitest";
import { en } from "@/lib/utils/translations/en";
import { vi } from "@/lib/utils/translations/vi";
import {
  DEFAULT_NB2_BACKUP_MODEL,
  DEFAULT_NB3_MODEL,
  LEGACY_NB2_FLASH_MODEL,
  OPENUNCENSORED_ASPECT_RATIOS,
  OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS,
} from "./modelCapabilities";
import {
  getUncensoredPromptGuide,
  hasPromptKeyword,
  togglePromptKeyword,
} from "./uncensoredPromptGuide";

describe("uncensoredPromptGuide (TC-UPG-01..03)", () => {
  it("TC-UPG-01: returns null for all Gemini models and valid specs for qwen-image-3-uncensored, chroma, and lustify-v8", () => {
    expect(getUncensoredPromptGuide(DEFAULT_NB3_MODEL)).toBeNull();
    expect(getUncensoredPromptGuide(DEFAULT_NB2_BACKUP_MODEL)).toBeNull();
    expect(getUncensoredPromptGuide(LEGACY_NB2_FLASH_MODEL)).toBeNull();
    expect(getUncensoredPromptGuide("unknown-model")).toBeNull();
    expect(getUncensoredPromptGuide(null)).toBeNull();

    const qwen = getUncensoredPromptGuide("qwen-image-3-uncensored");
    const chroma = getUncensoredPromptGuide("chroma");
    const lustify = getUncensoredPromptGuide("lustify-v8");
    expect(qwen?.modelId).toBe("qwen-image-3-uncensored");
    expect(chroma?.modelId).toBe("chroma");
    expect(lustify?.modelId).toBe("lustify-v8");
    expect(qwen?.keywordGroups).toHaveLength(5);
    expect(chroma?.keywordGroups).toHaveLength(5);
    expect(lustify?.keywordGroups).toHaveLength(5);
    expect(qwen?.samples).toHaveLength(4);
    expect(chroma?.samples).toHaveLength(4);
    expect(lustify?.samples).toHaveLength(4);
  });

  it("TC-UPG-02: toggles keywords cleanly and enforces maxChars limit", () => {
    const addedFirst = togglePromptKeyword("", "raw photo");
    expect(addedFirst).toEqual({ nextPrompt: "raw photo", action: "added" });

    const addedSecond = togglePromptKeyword("Editorial portrait", "shot on 35mm film");
    expect(addedSecond).toEqual({
      nextPrompt: "Editorial portrait, shot on 35mm film",
      action: "added",
    });

    expect(hasPromptKeyword(addedSecond.nextPrompt, "shot on 35mm film")).toBe(true);
    expect(hasPromptKeyword(addedSecond.nextPrompt, "SHOT ON 35MM FILM")).toBe(true);
    expect(hasPromptKeyword("editorial portrait", "trait")).toBe(false);

    const removed = togglePromptKeyword(
      "Editorial portrait, shot on 35mm film, raw photo",
      "shot on 35mm film"
    );
    expect(removed).toEqual({ nextPrompt: "Editorial portrait, raw photo", action: "removed" });

    const trailingComma = togglePromptKeyword("Editorial portrait, ", "85mm portrait lens");
    expect(trailingComma).toEqual({
      nextPrompt: "Editorial portrait, 85mm portrait lens",
      action: "added",
    });

    const nearLimit = "a".repeat(OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS - 3);
    const blocked = togglePromptKeyword(nearLimit, "golden hour sunlight");
    expect(blocked).toEqual({ nextPrompt: nearLimit, action: "limit_exceeded" });
  });

  it("TC-UPG-02b: removes keywords separated by newlines, CRLF, semicolons, and mixed delimiters including duplicates", () => {
    const newlineRemoved = togglePromptKeyword(
      "Editorial portrait\nshot on 35mm film",
      "shot on 35mm film"
    );
    expect(newlineRemoved).toEqual({ nextPrompt: "Editorial portrait", action: "removed" });
    expect(hasPromptKeyword(newlineRemoved.nextPrompt, "shot on 35mm film")).toBe(false);

    const crlfRemoved = togglePromptKeyword(
      "Editorial portrait\r\nshot on 35mm film\r\nraw photo",
      "shot on 35mm film"
    );
    expect(crlfRemoved).toEqual({ nextPrompt: "Editorial portrait\nraw photo", action: "removed" });
    expect(hasPromptKeyword(crlfRemoved.nextPrompt, "shot on 35mm film")).toBe(false);

    const semicolonRemoved = togglePromptKeyword(
      "Portrait; raw photo; golden hour sunlight",
      "raw photo"
    );
    expect(semicolonRemoved).toEqual({
      nextPrompt: "Portrait; golden hour sunlight",
      action: "removed",
    });
    expect(hasPromptKeyword(semicolonRemoved.nextPrompt, "raw photo")).toBe(false);

    const mixedDupesRemoved = togglePromptKeyword(
      "raw photo, editorial portrait; raw photo\n85mm portrait lens, raw photo",
      "raw photo"
    );
    expect(mixedDupesRemoved).toEqual({
      nextPrompt: "editorial portrait\n85mm portrait lens",
      action: "removed",
    });
    expect(hasPromptKeyword(mixedDupesRemoved.nextPrompt, "raw photo")).toBe(false);
  });

  it("TC-UPG-03: verifies every TranslationKey exists in both vi and en and all samples satisfy OpenUncensored limits", () => {
    const ratioSet = new Set<string>(OPENUNCENSORED_ASPECT_RATIOS);
    for (const modelId of ["qwen-image-3-uncensored", "chroma", "lustify-v8"] as const) {
      const guide = getUncensoredPromptGuide(modelId)!;
      const keys = [
        guide.titleKey,
        guide.subtitleKey,
        guide.formulaKey,
        guide.avoidTipKey,
        ...guide.tipKeys,
        ...guide.keywordGroups.map((g) => g.labelKey),
        ...guide.samples.map((s) => s.titleKey),
      ];
      for (const key of keys) {
        expect(en[key], `en.${key}`).toBeTruthy();
        expect(vi[key], `vi.${key}`).toBeTruthy();
      }
      for (const sample of guide.samples) {
        expect(sample.prompt.length).toBeLessThanOrEqual(OPENUNCENSORED_IMAGE_MAX_PROMPT_CHARS);
        expect(ratioSet.has(sample.suggestedAspectRatio)).toBe(true);
      }
    }
  });
});
