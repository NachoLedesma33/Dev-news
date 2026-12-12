"use client";

import { useEffect } from "react";

// Registers the service worker in production only — a SW in dev would serve
// stale chunks while iterating against the Next dev server.
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Registration failure (private mode, unsupported embed) must not break the app.
    });
  }, []);
  return null;
}
