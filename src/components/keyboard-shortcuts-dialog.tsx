"use client";

import { useEffect, useRef } from "react";
import { Keyboard, X } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import type { MessageKey } from "@/i18n/translations";

export const KEYBOARD_SHORTCUTS: { keys: string; labelKey: MessageKey }[] = [
  { keys: "j / ↓", labelKey: "shortcuts.nextStory" },
  { keys: "k / ↑", labelKey: "shortcuts.previousStory" },
  { keys: "Enter", labelKey: "shortcuts.openSelected" },
  { keys: "← / →", labelKey: "shortcuts.prevNextWhileReading" },
  { keys: "+ / −", labelKey: "shortcuts.textSizeWhileReading" },
  { keys: "o", labelKey: "shortcuts.openOriginal" },
  { keys: "b", labelKey: "shortcuts.bookmarkSelected" },
  { keys: "r", labelKey: "shortcuts.toggleReadSelected" },
  { keys: "h", labelKey: "shortcuts.hideSelected" },
  { keys: "y", labelKey: "shortcuts.copyLinkSelected" },
  { keys: "u", labelKey: "shortcuts.toggleUnreadOnly" },
  { keys: "s", labelKey: "shortcuts.toggleSaved" },
  { keys: "/", labelKey: "shortcuts.searchStories" },
  { keys: "⌘K / Ctrl K", labelKey: "shortcuts.commandPalette" },
  { keys: "?", labelKey: "shortcuts.showHelp" },
  { keys: "Esc", labelKey: "shortcuts.closeHelp" },
];

interface KeyboardShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsDialog({ open, onClose }: KeyboardShortcutsDialogProps) {
  const { t } = useLocale();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-background/60 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="keyboard-shortcuts-title"
        className="w-full max-w-md border bg-card p-5 shadow-lg"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <Keyboard className="size-5 text-orange-500" aria-hidden="true" />
          <h2 id="keyboard-shortcuts-title" className="text-base font-semibold text-foreground">
            {t("shortcuts.title")}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="ml-auto inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            onClick={onClose}
            aria-label={t("shortcuts.close")}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <dl className="space-y-1.5">
          {KEYBOARD_SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between gap-4 text-sm">
              <dt className="text-muted-foreground">{t(s.labelKey)}</dt>
              <dd>
                <kbd className="inline-block rounded border bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-foreground">
                  {s.keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">{t("shortcuts.paused")}</p>
      </div>
    </div>
  );
}
