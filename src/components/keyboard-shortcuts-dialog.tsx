"use client";

import { useEffect, useRef } from "react";
import { Keyboard, X } from "lucide-react";

export const KEYBOARD_SHORTCUTS: { keys: string; label: string }[] = [
  { keys: "j / ↓", label: "Next story" },
  { keys: "k / ↑", label: "Previous story" },
  { keys: "Enter", label: "Open selected story" },
  { keys: "← / →", label: "Previous / next story while reading" },
  { keys: "+ / −", label: "Text size while reading" },
  { keys: "o", label: "Open original article" },
  { keys: "b", label: "Bookmark selected story" },
  { keys: "r", label: "Toggle read selected story" },
  { keys: "h", label: "Hide / unhide selected story" },
  { keys: "y", label: "Copy link to selected story" },
  { keys: "u", label: "Toggle unread only" },
  { keys: "s", label: "Toggle saved stories" },
  { keys: "/", label: "Search stories" },
  { keys: "⌘K / Ctrl K", label: "Command palette" },
  { keys: "?", label: "Show this help" },
  { keys: "Esc", label: "Close help / clear search" },
];

interface KeyboardShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsDialog({ open, onClose }: KeyboardShortcutsDialogProps) {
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
            Keyboard shortcuts
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="ml-auto inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <dl className="space-y-1.5">
          {KEYBOARD_SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between gap-4 text-sm">
              <dt className="text-muted-foreground">{s.label}</dt>
              <dd>
                <kbd className="inline-block rounded border bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-foreground">
                  {s.keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">Shortcuts pause while you type in the search box.</p>
      </div>
    </div>
  );
}
