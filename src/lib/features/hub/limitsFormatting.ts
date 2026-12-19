// /lib/features/hub/limitsFormatting.ts
// Pure, client-safe quota classification and formatting helpers for Features Hub Limits UI.

export type FormattedQuotaKind = "unlimited" | "locked" | "minutes";

export function classifyMinuteLimit(minutes: number): {
  kind: FormattedQuotaKind;
  minutes: number;
} {
  if (minutes === -1) return { kind: "unlimited", minutes: -1 };
  if (minutes <= 0) return { kind: "locked", minutes: 0 };
  return { kind: "minutes", minutes };
}

export function formatUsedMinutes(seconds: number): string {
  const mins = Math.round((Math.max(0, seconds) / 60) * 10) / 10;
  return Number.isInteger(mins) ? String(mins) : mins.toFixed(1);
}
