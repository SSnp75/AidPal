// Formats organizer counts for display, e.g. "Members: 4 · Moderators: 1".
// Entries appear in the key order of `counts`, so callers control the order by how they build
// the object. Keys are capitalized for display. A non-empty `label` is placed before the
// entries as "Label: ...".
export function formatCountsLine(
  label: string,
  counts: Record<string, number>,
  separator = " · "
): string {
  const body = Object.entries(counts)
    .map(([key, value]) => `${key.charAt(0).toUpperCase()}${key.slice(1)}: ${value}`)
    .join(separator);
  return label ? `${label}: ${body}` : body;
}
