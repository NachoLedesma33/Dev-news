import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { translate, type Locale } from "@/i18n/translations";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Intl formatters are relatively expensive to build, so keep one per locale. */
const numberFormatters = new Map<Locale, Intl.NumberFormat>();
const relativeFormatters = new Map<Locale, Intl.RelativeTimeFormat>();

function numberFormatter(locale: Locale): Intl.NumberFormat {
  let formatter = numberFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale === "es" ? "es-ES" : "en-US");
    numberFormatters.set(locale, formatter);
  }
  return formatter;
}

function relativeFormatter(locale: Locale): Intl.RelativeTimeFormat {
  let formatter = relativeFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(locale === "es" ? "es-ES" : "en-US", {
      numeric: "always",
      style: "narrow",
    });
    relativeFormatters.set(locale, formatter);
  }
  return formatter;
}

export function formatNumber(value: number, locale: Locale = "en"): string {
  return numberFormatter(locale).format(value);
}

export function timeAgo(dateStr: string, locale: Locale = "en"): string {
  const unknown = translate(locale, "time.unknown");
  if (!dateStr) return unknown;
  const date = new Date(dateStr.replace(" UTC", "Z"));
  const diffMs = date.getTime() - Date.now();
  if (Number.isNaN(diffMs)) return unknown;
  const fmt = relativeFormatter(locale);
  const abs = Math.abs(diffMs);
  const mins = Math.round(abs / 60_000);
  if (mins < 60) return fmt.format(-Math.max(mins, 0), "minute");
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return fmt.format(-hrs, "hour");
  const days = Math.round(hrs / 24);
  return fmt.format(-days, "day");
}
