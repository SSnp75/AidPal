import Link from "next/link";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import SupabaseNotConfigured from "@/components/SupabaseNotConfigured";
import { eventMarkers, type MapEventRow } from "@/lib/map";
import EventsMapClient from "./EventsMapClient";

const linkClass =
  "underline underline-offset-2 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export default async function EventsMapPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8">
        <SupabaseNotConfigured />
      </div>
    );
  }

  // RLS returns only the events this viewer can read. Anonymous visitors get public events.
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("id,title,latitude,longitude,starts_at,scope")
    .not("latitude", "is", null)
    .not("longitude", "is", null)
    .limit(500)
    .returns<MapEventRow[]>();

  const markers = eventMarkers(data ?? []);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="mb-2 text-2xl font-semibold text-text-primary">Events map</h1>
      <p className="mb-6 text-text-secondary">
        Only events with a location appear on this map.{" "}
        <Link href="/events" className={linkClass}>
          Back to events
        </Link>
      </p>
      <EventsMapClient markers={markers} />
    </div>
  );
}
