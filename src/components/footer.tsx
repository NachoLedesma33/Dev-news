const linkClass =
  "rounded-sm underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500";

export function Footer() {
  return (
    <footer className="border-t border-border mt-12">
      <div className="mx-auto max-w-6xl px-4 py-8 text-center text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">Dev-News</p>
        <p className="mx-auto mt-2 max-w-2xl">
          Developer news from Hacker News, Lobsters, DEV.to, GitHub Releases and RSS blogs — read articles and
          discussions in-app, filter by date, track what you have read, hide stories you don&apos;t want to see, spot
          what&apos;s new since your last visit and filter to just those, continue where you left off, tag and organize
          saved stories, share and export saved stories, navigate with the
          keyboard (press ? for shortcuts, ⌘K for commands), jump between stories while reading with ← →, resize
          reading text, and load more as you go.
        </p>
        <p className="mt-3 text-xs">
          Sources:{" "}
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
          · RSS blogs
        </p>
        <p className="mt-2">
          Built by{" "}
          <a href="https://github.com/NachoLedesma33" target="_blank" rel="noopener noreferrer" className={linkClass}>
            Nacho
          </a>
        </p>
        <p className="mt-3 text-xs">&copy; {new Date().getFullYear()} Dev-News. All rights reserved.</p>
      </div>
    </footer>
  );
}
