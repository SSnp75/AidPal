import type { SupabaseClient } from "@supabase/supabase-js";
import type { Event } from "@/types/db";

/** Signed URLs for private event covers expire after one hour. */
const COVER_URL_TTL_SECONDS = 60 * 60;

/**
 * Resolve the cover image URL for each event, keyed by event id.
 *
 * Public events keep the public media URL in cover_url. Group and individual
 * events store the private object path in cover_path, which is signed here with
 * the viewer's session, so storage RLS decides who gets a URL. Events the viewer
 * cannot read, or that have no cover, are missing from the map.
 */
export async function resolveEventCovers(
  supabase: SupabaseClient,
  events: Pick<Event, "id" | "cover_url" | "cover_path">[]
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  for (const e of events) {
    if (e.cover_url) urls.set(e.id, e.cover_url);
  }

  const privateEvents = events.filter((e) => e.cover_path && !e.cover_url);
  if (privateEvents.length > 0) {
    const { data } = await supabase.storage
      .from("event-covers")
      .createSignedUrls(
        privateEvents.map((e) => e.cover_path as string),
        COVER_URL_TTL_SECONDS
      );
    (data ?? []).forEach((row, i) => {
      if (row.signedUrl) urls.set(privateEvents[i].id, row.signedUrl);
    });
  }

  return urls;
}
