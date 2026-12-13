"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Bookmark, Search, Moon, Sun, Command, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useTheme } from "@/hooks/use-theme";
import { useLocale } from "@/components/locale-provider";
import { LocaleToggle } from "@/components/locale-toggle";

interface NavbarProps {
  showBookmarks: boolean;
  onToggleBookmarks: () => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  bookmarkCount?: number;
  /** When set (home), ⌘K/Ctrl+K toggles the command palette instead of focusing search. */
  onOpenCommandPalette?: () => void;
}

export function Navbar({ showBookmarks, onToggleBookmarks, searchQuery, onSearchChange, bookmarkCount = 0, onOpenCommandPalette }: NavbarProps) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const sw = 1.5;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (onOpenCommandPalette) onOpenCommandPalette();
        else {
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      } else if (e.key === "Escape" && document.activeElement === inputRef.current && searchQuery) {
        onSearchChange("");
        inputRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [searchQuery, onSearchChange, onOpenCommandPalette]);

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-12 max-w-6xl items-center gap-2 px-3 sm:gap-3 sm:px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold font-heading tracking-tight">
          Dev<span className="text-orange-500">news</span>
        </Link>

        <div className="relative ml-auto min-w-0 max-w-md flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={sw} aria-hidden="true" />
          <Input
            ref={inputRef}
            name="q"
            autoComplete="off"
            spellCheck={false}
            placeholder={t("nav.searchPlaceholder")}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-11 min-w-0 pl-9 pr-16 text-base sm:h-9 sm:text-sm"
            aria-label={t("nav.searchLabel")}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => { onSearchChange(""); inputRef.current?.focus(); }}
              className="absolute right-1.5 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              aria-label={t("nav.clearSearch")}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <span className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground/60 bg-muted/50 sm:flex" aria-hidden="true">
              <Command className="size-3" strokeWidth={sw} />K
            </span>
          )}
        </div>

        <LocaleToggle />

        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          className="size-11 shrink-0 sm:size-9"
          aria-label={theme === "dark" ? t("nav.switchToLight") : t("nav.switchToDark")}
        >
          {theme === "dark" ? <Sun className="size-4" strokeWidth={sw} aria-hidden="true" /> : <Moon className="size-4" strokeWidth={sw} aria-hidden="true" />}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleBookmarks}
          className={cn("relative size-11 shrink-0 sm:size-9", showBookmarks && "text-orange-500")}
          aria-pressed={showBookmarks}
          aria-label={showBookmarks ? t("nav.showAllStories") : `${t("nav.showBookmarked")}${bookmarkCount ? ` (${bookmarkCount})` : ""}`}
        >
          <Bookmark className="size-4" strokeWidth={sw} aria-hidden="true" />
          {bookmarkCount > 0 && (
            <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-semibold text-white tabular-nums" aria-hidden="true">
              {bookmarkCount}
            </span>
          )}
        </Button>
      </div>
    </header>
  );
}
