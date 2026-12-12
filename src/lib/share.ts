export type ShareResult = "shared" | "copied" | "failed";

export function storyUrl(id: string): string {
  return `${window.location.origin}/item/${encodeURIComponent(id)}`;
}

/**
 * Share a story by its internal detail link: native share sheet on touch devices
 * (coarse pointer), otherwise clipboard copy (with a textarea fallback for
 * non-secure contexts) — desktop share sheets reject too often to be the default.
 */
export async function shareStory(id: string, title?: string): Promise<ShareResult> {
  const url = storyUrl(id);

  const coarsePointer =
    typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  if (coarsePointer && typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: title ?? "Dev News story", url });
      return "shared";
    } catch {
      // User dismissed the sheet or share is unavailable — do not fall through to clipboard noise.
      return "failed";
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    // Clipboard API needs a secure context + permission; textarea copy is the fallback.
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = url;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok ? "copied" : "failed";
  } catch {
    return "failed";
  }
}
