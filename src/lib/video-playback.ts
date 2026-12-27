import { useSyncExternalStore } from "react";

/**
 * Shared state for the one embedded video that is playing. Each VideoEmbed passes
 * its own instance id. Starting a video replaces the active one, and closing it
 * clears the state. The store is client-only; the server never sets an id.
 */
let activeId: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): string | null {
  return activeId;
}

function getServerSnapshot(): string | null {
  return null;
}

function setActive(id: string | null): void {
  if (activeId === id) return;
  activeId = id;
  for (const listener of listeners) listener();
}

/** Makes id the active video. Any previously active video stops. */
export function startVideo(id: string): void {
  setActive(id);
}

/** Clears the active video, but only when id is the one that is active. */
export function stopVideo(id: string): void {
  if (activeId === id) setActive(null);
}

/** Returns the active video's instance id, or null when nothing is playing. */
export function useActiveVideo(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
