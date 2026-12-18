import { describe, it, expect } from "vitest";
import { CHAT_TOOLTIPS, type ChatTooltipId } from "./chatTooltips";
import { translations } from "@/lib/utils/translations";

describe("CHAT_TOOLTIPS registry", () => {
  it("maps every Chat tooltip ID to non-empty VI and EN title, description, and example keys", () => {
    const ids = Object.keys(CHAT_TOOLTIPS) as ChatTooltipId[];
    expect(ids.length).toBeGreaterThanOrEqual(20);

    const seenTitleKeys = new Set<string>();
    for (const id of ids) {
      const spec = CHAT_TOOLTIPS[id];
      expect(seenTitleKeys.has(spec.titleKey)).toBe(false);
      seenTitleKeys.add(spec.titleKey);

      for (const key of [spec.titleKey, spec.descKey, spec.exampleKey]) {
        const viVal = translations.vi[key];
        const enVal = translations.en[key];
        expect(typeof viVal).toBe("string");
        expect(typeof enVal).toBe("string");
        expect(viVal.trim().length).toBeGreaterThan(0);
        expect(enVal.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
