import { describe, expect, it } from "vitest";
import { classifyMinuteLimit, formatUsedMinutes } from "./limitsFormatting";

describe("limitsFormatting", () => {
  it("classifies -1 as unlimited, <= 0 as locked, and positive values as minutes", () => {
    expect(classifyMinuteLimit(-1)).toEqual({ kind: "unlimited", minutes: -1 });
    expect(classifyMinuteLimit(0)).toEqual({ kind: "locked", minutes: 0 });
    expect(classifyMinuteLimit(-5)).toEqual({ kind: "locked", minutes: 0 });
    expect(classifyMinuteLimit(25)).toEqual({ kind: "minutes", minutes: 25 });
  });

  it("formats elapsed seconds to rounded minutes cleanly", () => {
    expect(formatUsedMinutes(0)).toBe("0");
    expect(formatUsedMinutes(-15)).toBe("0");
    expect(formatUsedMinutes(90)).toBe("1.5");
    expect(formatUsedMinutes(120)).toBe("2");
  });
});
