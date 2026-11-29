"use client";

import { useEffect } from "react";

/**
 * Registers the offline-fallback service worker (public/sw.js).
 * Production only, so local `next dev` is never affected. Silently does
 * nothing in browsers without service worker support.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Registration failure is non-fatal; the site works without it.
    });
  }, []);
  return null;
}
