import { describe, it, expect } from "vitest";
import { FEATURES_CATALOG } from "./featuresCatalog";
import { translations } from "@/lib/utils/translations";

describe("FEATURES_CATALOG", () => {
  it("contains 9 feature groups with valid VI/EN keys and examples", () => {
    expect(FEATURES_CATALOG).toHaveLength(9);

    const ids = new Set<string>();
    for (const entry of FEATURES_CATALOG) {
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      expect(entry.href.startsWith("/")).toBe(true);

      const keys = [entry.titleKey, entry.summaryKey, ...entry.exampleKeys];
      for (const k of keys) {
        expect(translations.vi[k].trim().length).toBeGreaterThan(0);
        expect(translations.en[k].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
