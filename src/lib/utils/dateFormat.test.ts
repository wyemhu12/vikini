import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateShort,
  formatDateTime,
  formatRelativeDate,
} from "./dateFormat";

describe("dateFormat", () => {
  const fixedNow = new Date("2026-12-17T12:00:00.000Z");

  describe("formatDate & formatDateTime & formatDateShort", () => {
    it("returns empty string for null, undefined, empty, or invalid dates", () => {
      expect(formatDate(null)).toBe("");
      expect(formatDate(undefined)).toBe("");
      expect(formatDate("")).toBe("");
      expect(formatDate("not-a-date")).toBe("");
      expect(formatDateTime("not-a-date")).toBe("");
      expect(formatDateShort("not-a-date")).toBe("");
    });

    it("falls back safely to en-US when formatDateShort receives an invalid locale", () => {
      const sample = new Date("2026-12-07T12:00:00.000Z");
      expect(() => formatDateShort(sample, "$$$")).not.toThrow();
      expect(formatDateShort(sample, "$$$")).toBe(formatDateShort(sample, "en-US"));
    });
  });

  describe("formatRelativeDate (Intl.RelativeTimeFormat)", () => {
    it("returns empty string for null, undefined, empty, or invalid input (NP-03)", () => {
      expect(formatRelativeDate(null, "en", fixedNow)).toBe("");
      expect(formatRelativeDate(undefined, "vi", fixedNow)).toBe("");
      expect(formatRelativeDate("", "en", fixedNow)).toBe("");
      expect(formatRelativeDate("not-a-date", "en", fixedNow)).toBe("");
    });

    it("formats relative times < 7 days matching Intl.RelativeTimeFormat in en and vi", () => {
      const enRtf = new Intl.RelativeTimeFormat("en-US", { numeric: "auto", style: "long" });
      const viRtf = new Intl.RelativeTimeFormat("vi-VN", { numeric: "auto", style: "long" });

      const cases: Array<{ offsetMs: number; value: number; unit: Intl.RelativeTimeFormatUnit }> = [
        { offsetMs: -30 * 1000, value: 0, unit: "second" },
        { offsetMs: -5 * 60 * 1000, value: -5, unit: "minute" },
        { offsetMs: -2 * 60 * 60 * 1000, value: -2, unit: "hour" },
        { offsetMs: -1 * 24 * 60 * 60 * 1000, value: -1, unit: "day" },
        { offsetMs: -3 * 24 * 60 * 60 * 1000, value: -3, unit: "day" },
        { offsetMs: 5 * 60 * 1000, value: 5, unit: "minute" },
        { offsetMs: 1 * 24 * 60 * 60 * 1000, value: 1, unit: "day" },
      ];

      for (const c of cases) {
        const target = new Date(fixedNow.getTime() + c.offsetMs);
        expect(formatRelativeDate(target, "en", fixedNow)).toBe(enRtf.format(c.value, c.unit));
        expect(formatRelativeDate(target, "vi", fixedNow)).toBe(viRtf.format(c.value, c.unit));
      }
    });

    it("falls back to formatDateShort for dates >= 7 days away", () => {
      const tenDaysAgo = new Date(fixedNow.getTime() - 10 * 24 * 60 * 60 * 1000);
      expect(formatRelativeDate(tenDaysAgo, "en", fixedNow)).toBe(
        formatDateShort(tenDaysAgo, "en-US")
      );
      expect(formatRelativeDate(tenDaysAgo, "vi", fixedNow)).toBe(
        formatDateShort(tenDaysAgo, "vi-VN")
      );
    });

    it("falls back safely to en-US for invalid locales on both < 7 days and >= 7 days (NP-03)", () => {
      const fiveMinutesAgo = new Date(fixedNow.getTime() - 5 * 60 * 1000);
      const tenDaysAgo = new Date(fixedNow.getTime() - 10 * 24 * 60 * 60 * 1000);

      expect(() => formatRelativeDate(fiveMinutesAgo, "$$$", fixedNow)).not.toThrow();
      expect(formatRelativeDate(fiveMinutesAgo, "$$$", fixedNow)).toBe(
        formatRelativeDate(fiveMinutesAgo, "en", fixedNow)
      );

      expect(() => formatRelativeDate(tenDaysAgo, "$$$", fixedNow)).not.toThrow();
      expect(formatRelativeDate(tenDaysAgo, "$$$", fixedNow)).toBe(
        formatDateShort(tenDaysAgo, "en-US")
      );
    });
  });
});
