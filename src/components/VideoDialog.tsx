"use client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import OpenOriginalLink from "@/components/OpenOriginalLink";

// The players need scripts and their own origin. allow-same-origin does not give the
// frame access to AidPal, because the frame origin is youtube-nocookie.com or
// player.vimeo.com. No forms, no top navigation.
const SANDBOX = "allow-scripts allow-same-origin allow-popups";
const ALLOW = "autoplay; encrypted-media; picture-in-picture";
const FOCUSABLE =
  'a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';

/**
 * Large modal that shows one video player over the page. It holds focus while open,
 * closes on Escape or a backdrop click, and locks page scroll. The caller mounts it
 * only while the video is active, so closing it means unmounting the iframe.
 * The "Open original" link stays visible under the player.
 */
export default function VideoDialog({
  label,
  src,
  href,
  onClose,
}: {
  label: string;
  src: string;
  href: string;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const outside = !active || !panel.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-text-primary/60 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${label} video player`}
        className="w-full border-border bg-card p-3 shadow-xl sm:w-[min(90vw,1100px)] sm:rounded-lg sm:border sm:p-4"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-text-primary">{label}</span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close video"
            className="flex h-11 w-11 items-center justify-center rounded-md text-2xl leading-none text-text-primary transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span aria-hidden="true">{"\u00D7"}</span>
          </button>
        </div>
        <div className="aspect-video w-full overflow-hidden rounded-md border border-border bg-secondary">
          <iframe
            src={src}
            title={`${label} video player`}
            sandbox={SANDBOX}
            referrerPolicy="strict-origin-when-cross-origin"
            allow={ALLOW}
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
        <div className="mt-2">
          <OpenOriginalLink href={href} />
        </div>
      </div>
    </div>,
    document.body
  );
}
