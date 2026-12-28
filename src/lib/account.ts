/** Pure account helpers for the settings pages. No network, no side effects. */

/** True only for a string that equals DELETE once surrounding spaces are removed. */
export function isDeleteConfirmation(raw: unknown): boolean {
  return typeof raw === "string" && raw.trim() === "DELETE";
}

/** File name for the JSON download, using the UTC date. */
export function buildExportFileName(now: Date): string {
  return `aidpal-data-${now.toISOString().slice(0, 10)}.json`;
}

/** 401 when there is no signed-in user id, otherwise 200. */
export function exportStatus(userId: string | null): 401 | 200 {
  return userId ? 200 : 401;
}
