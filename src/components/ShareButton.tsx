"use client";

import { useState } from "react";

interface Props {
  /** Owning group id; the share link targets this group. */
  groupId: string | null;
  /** true for placeholder/sample posts → render inert (no live actions). */
  disabled?: boolean;
}

const btnBase =
  "inline-flex items-center justify-center rounded px-2 py-1.5 min-h-9 min-w-9 min-[992px]:px-1 min-[992px]:py-0.5 min-[992px]:min-h-0 min-[992px]:min-w-0 text-[14px] leading-none text-text-secondary transition-colors hover:text-text-primary disabled:cursor-default disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default function ShareButton({ groupId, disabled = false }: Props) {
  const [copied, setCopied] = useState(false);
  const inert = disabled || !groupId;

  async function onClick() {
    if (inert) return;
    // window/navigator touched only inside the handler so SSR is safe.
    const url = `${window.location.origin}/groups/${groupId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable or denied — never throw.
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={inert}
        aria-label="Copy link to this group"
        className={btnBase}
      >
        <span aria-hidden="true">🔗</span>
        <span>{copied ? "Copied!" : "Share"}</span>
      </button>
      <span role="status" className="sr-only">
        {copied ? "Link copied" : ""}
      </span>
    </>
  );
}
