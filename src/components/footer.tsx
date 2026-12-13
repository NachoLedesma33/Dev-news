"use client";

import { useLocale } from "@/components/locale-provider";

const linkClass =
  "rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500";

export function Footer() {
  const { t } = useLocale();

  return (
    <footer className="border-t border-border mt-12">
      <div className="mx-auto max-w-6xl px-4 py-8 text-center text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">Dev-News</p>
        <p className="mx-auto mt-2 max-w-2xl">{t("footer.tagline")}</p>
        <p className="mt-3 text-xs">
          {t("footer.sources")}{" "}
          <a href="https://news.ycombinator.com" target="_blank" rel="noopener noreferrer" className={linkClass}>
            Hacker News
          </a>{" "}
          ·{" "}
          <a href="https://lobste.rs" target="_blank" rel="noopener noreferrer" className={linkClass}>
            Lobsters
          </a>{" "}
          ·{" "}
          <a href="https://dev.to" target="_blank" rel="noopener noreferrer" className={linkClass}>
            DEV.to
          </a>{" "}
          ·{" "}
          <a href="https://github.com" target="_blank" rel="noopener noreferrer" className={linkClass}>
            GitHub Releases
          </a>{" "}
          · {t("footer.rssBlogs")}
        </p>
        <p className="mt-2">
          {t("footer.builtBy")}{" "}
          <a href="https://github.com/NachoLedesma33" target="_blank" rel="noopener noreferrer" className={linkClass}>
            Nacho
          </a>
        </p>
        <p className="mt-3 text-xs">&copy; {new Date().getFullYear()} Dev-News. {t("footer.rights")}</p>
      </div>
    </footer>
  );
}
