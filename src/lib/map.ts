/** Pure map helpers. No network, no side effects. */
import type { EventScope } from "@/types/db";

export type CoordinatePairResult =
  | { ok: true; latitude: number; longitude: number }
  | { ok: false; error: string };

export interface MapEventRow {
  id: string;
  title: string;
  latitude: number | null;
  longitude: number | null;
  starts_at: string | null;
  scope: EventScope;
}

const DECIMAL_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

// Returns the number for a finite decimal string or number, otherwise null.
function parseDecimal(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!DECIMAL_RE.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function isInRange(n: number, min: number, max: number): boolean {
  return n >= min && n <= max;
}

/** Both coordinates are required. Ranges match the events_coordinates_range SQL check. */
export function parseCoordinatePair(lat: unknown, lng: unknown): CoordinatePairResult {
  const latitude = parseDecimal(lat);
  if (latitude === null || !isInRange(latitude, -90, 90)) {
    return { ok: false, error: "Latitude must be a number between -90 and 90." };
  }
  const longitude = parseDecimal(lng);
  if (longitude === null || !isInRange(longitude, -180, 180)) {
    return { ok: false, error: "Longitude must be a number between -180 and 180." };
  }
  return { ok: true, latitude, longitude };
}

/** Keeps only rows with both coordinates present and in range. */
export function eventMarkers<
  T extends { id: string; title: string; latitude: number | null; longitude: number | null },
>(rows: T[]): T[] {
  return rows.filter(
    (r) =>
      typeof r.latitude === "number" &&
      typeof r.longitude === "number" &&
      isInRange(r.latitude, -90, 90) &&
      isInRange(r.longitude, -180, 180)
  );
}
