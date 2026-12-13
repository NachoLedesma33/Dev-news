"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/components/locale-provider";

export interface PaletteItem {
  id: string;
  label: string;
  section?: string;
  /** Right-aligned microcopy, e.g. "Current". */
  hint?: string;
  disabled?: boolean;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  items: PaletteItem[];
  onClose: () => void;
}

export function CommandPalette({ open, items, onClose }: CommandPaletteProps) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      inputRef.current?.focus();
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => `${i.section ?? ""} ${i.label}`.toLowerCase().includes(q));
  }, [items, query]);

  useEffect(() => {
    setActive((a) => Math.min(a, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    if (open) itemRefs.current[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  if (!open) return null;

  const runItem = (item: PaletteItem) => {
    if (item.disabled) return;
    onClose();
    item.run();
  };

  const move = (delta: 1 | -1) => {
    if (!filtered.length) return;
    setActive((a) => Math.min(filtered.length - 1, Math.max(0, a + delta)));
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-background/60 backdrop-blur-sm sm:pt-[10vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("palette.dialog")}
        className="w-full max-w-lg border bg-card shadow-lg"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                move(1);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                move(-1);
              } else if (e.key === "Enter") {
                e.preventDefault();
                const item = filtered[active];
                if (item) runItem(item);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder={t("palette.placeholder")}
            aria-label={t("palette.searchLabel")}
            autoComplete="off"
            spellCheck={false}
            className="h-12 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>

        <div className="max-h-[50vh] overflow-y-auto p-1.5" role="listbox" aria-label={t("palette.commands")}>
          {filtered.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">{t("palette.noMatches")}</p>
          ) : (
            filtered.map((item, i) => (
              <div key={item.id}>
                {item.section && (i === 0 || filtered[i - 1].section !== item.section) && (
                  <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {item.section}
                  </p>
                )}
                <button
                  ref={(el) => {
                    itemRefs.current[i] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  disabled={item.disabled}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => runItem(item)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm text-foreground",
                    i === active && "bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300",
                    item.disabled && "opacity-40"
                  )}
                >
                  <span className="truncate">{item.label}</span>
                  {item.hint && <span className="shrink-0 text-xs text-muted-foreground">{item.hint}</span>}
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-3 border-t px-3 py-2 text-[11px] text-muted-foreground">
          <span>
            <kbd className="rounded border bg-muted px-1 font-mono">↑↓</kbd> {t("palette.navigate")}
          </span>
          <span>
            <kbd className="rounded border bg-muted px-1 font-mono">Enter</kbd> {t("palette.select")}
          </span>
          <span>
            <kbd className="rounded border bg-muted px-1 font-mono">Esc</kbd> {t("palette.close")}
          </span>
        </div>
      </div>
    </div>
  );
}
