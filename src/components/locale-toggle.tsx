"use client";

import { useLocale } from "@/components/locale-provider";
import { Button } from "@/components/ui/button";
import { LOCALE_LABELS, LOCALE_NAMES } from "@/i18n/translations";

/**
 * Single compact button that flips between the two languages. Shows the
 * current language and announces the target one to assistive tech.
 */
export function LocaleToggle() {
  const { locale, setLocale, t } = useLocale();
  const next = locale === "en" ? "es" : "en";
  const label = `${t("nav.languageToggle")}: ${LOCALE_NAMES[next]}`;

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setLocale(next)}
      className="size-11 shrink-0 text-[11px] font-semibold tracking-wide sm:size-9"
      aria-label={label}
      title={label}
      aria-live="polite"
    >
      <span aria-hidden="true">{LOCALE_LABELS[locale]}</span>
    </Button>
  );
}
