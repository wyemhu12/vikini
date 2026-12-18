// Consistent date formatting utilities
// Uses Intl.DateTimeFormat for consistent, locale-aware formatting

/**
 * Format a date as a short date string (DD/MM/YYYY or locale equivalent)
 */
export function formatDate(
  date: Date | string | number | null | undefined,
  locale: string = "en-GB"
): string {
  if (!date) return "";

  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";

  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

/**
 * Format a date with time (DD/MM/YYYY HH:MM)
 */
export function formatDateTime(
  date: Date | string | number | null | undefined,
  locale: string = "en-GB"
): string {
  if (!date) return "";

  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";

  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

const rtfCache = new Map<string, Intl.RelativeTimeFormat>();

function getRelativeTimeFormatter(locale: string): Intl.RelativeTimeFormat {
  const normalized = locale === "vi" ? "vi-VN" : locale === "en" ? "en-US" : locale;
  const cached = rtfCache.get(normalized);
  if (cached) return cached;
  let formatter: Intl.RelativeTimeFormat;
  try {
    formatter = new Intl.RelativeTimeFormat(normalized, { numeric: "auto", style: "long" });
  } catch {
    formatter = new Intl.RelativeTimeFormat("en-US", { numeric: "auto", style: "long" });
  }
  if (rtfCache.size < 16) rtfCache.set(normalized, formatter);
  return formatter;
}

/**
 * Format a date as a short display string (e.g., "Jan 17, 2026")
 */
export function formatDateShort(
  date: Date | string | number | null | undefined,
  locale: string = "en-US"
): string {
  if (!date) return "";

  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";

  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  }
}

/**
 * Format a date relative to now using Intl.RelativeTimeFormat (e.g., "2 hours ago", "yesterday").
 * Falls back to formatDateShort for dates 7+ days away.
 */
export function formatRelativeDate(
  date: Date | string | number | null | undefined,
  locale: string = "en",
  now: Date = new Date()
): string {
  if (!date) return "";

  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";

  const diffSeconds = Math.trunc((d.getTime() - now.getTime()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const rtf = getRelativeTimeFormatter(locale);

  if (absSeconds < 60) return rtf.format(0, "second");
  if (absSeconds < 3600) return rtf.format(Math.trunc(diffSeconds / 60), "minute");
  if (absSeconds < 86400) return rtf.format(Math.trunc(diffSeconds / 3600), "hour");
  if (absSeconds < 7 * 86400) return rtf.format(Math.trunc(diffSeconds / 86400), "day");

  return formatDateShort(d, rtf.resolvedOptions().locale);
}
