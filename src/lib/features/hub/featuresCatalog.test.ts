import { describe, it, expect } from "vitest";
import {
  FEATURES_CATALOG,
  FEATURES_FAQS,
  PRACTICAL_WORKFLOWS,
  type HeroVisualId,
} from "./featuresCatalog";
import { translations } from "@/lib/utils/translations";

describe("FEATURES_CATALOG", () => {
  it("contains 7 public feature heroes with no strata-local entry and valid VI/EN keys", () => {
    expect(FEATURES_CATALOG).toHaveLength(7);

    const ids = new Set<string>();
    const slideIds = new Set<string>();
    const visualIds = new Set<HeroVisualId>();

    for (const entry of FEATURES_CATALOG) {
      expect(entry.id).not.toBe("strata-local");
      expect(ids.has(entry.id)).toBe(false);
      ids.add(entry.id);
      expect(entry.href.startsWith("/")).toBe(true);
      expect(entry.slides.length).toBeGreaterThanOrEqual(2);

      const heroKeys = [
        entry.titleKey,
        entry.badgeKey,
        entry.headlineKey,
        entry.summaryKey,
        entry.ctaKey,
      ];
      for (const k of heroKeys) {
        expect(translations.vi[k].trim().length).toBeGreaterThan(0);
        expect(translations.en[k].trim().length).toBeGreaterThan(0);
      }

      for (const slide of entry.slides) {
        expect(slideIds.has(slide.id)).toBe(false);
        slideIds.add(slide.id);
        expect(visualIds.has(slide.visualId)).toBe(false);
        visualIds.add(slide.visualId);

        const slideKeys = [slide.tagKey, slide.titleKey, slide.descKey, ...slide.highlightKeys];
        for (const k of slideKeys) {
          expect(translations.vi[k].trim().length).toBeGreaterThan(0);
          expect(translations.en[k].trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("contains valid bilingual practical workflows and FAQs", () => {
    expect(PRACTICAL_WORKFLOWS).toHaveLength(3);
    for (const wf of PRACTICAL_WORKFLOWS) {
      for (const k of [wf.titleKey, wf.chainKey, wf.descKey]) {
        expect(translations.vi[k].trim().length).toBeGreaterThan(0);
        expect(translations.en[k].trim().length).toBeGreaterThan(0);
      }
    }

    expect(FEATURES_FAQS).toHaveLength(4);
    for (const faq of FEATURES_FAQS) {
      for (const k of [faq.questionKey, faq.answerKey]) {
        expect(translations.vi[k].trim().length).toBeGreaterThan(0);
        expect(translations.en[k].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
