import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const numberFormatter = new Intl.NumberFormat("en-US");
export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

const relativeFormatter = new Intl.RelativeTimeFormat("en-US", {
  numeric: "always",
  style: "narrow",
});

export function timeAgo(dateStr: string): string {
  if (!dateStr) return "unknown";
  const date = new Date(dateStr.replace(" UTC", "Z"));
  const diffMs = date.getTime() - Date.now();
  if (Number.isNaN(diffMs)) return "unknown";
  const abs = Math.abs(diffMs);
  const mins = Math.round(abs / 60_000);
  if (mins < 60) return relativeFormatter.format(-Math.max(mins, 0), "minute");
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return relativeFormatter.format(-hrs, "hour");
  const days = Math.round(hrs / 24);
  return relativeFormatter.format(-days, "day");
}
