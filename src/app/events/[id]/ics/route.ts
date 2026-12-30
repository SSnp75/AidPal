import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildEventIcs, eventIcsStatus } from "@/lib/ics";
import { isUUID } from "@/lib/validation";
import type { Event } from "@/types/db";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isUUID(id)) return new NextResponse("Not found", { status: 404 });

  // RLS gates the read. An event the caller cannot read returns null, which
  // gives the same 404 as a missing event.
  const supabase = await createClient();
  const { data: event } = await supabase
    .from("events")
    .select("*")
    .eq("id", id)
    .maybeSingle<Event>();

  if (!event?.starts_at || eventIcsStatus(event) === 404) {
    return new NextResponse("Not found", { status: 404 });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  // Re-assert starts_at as string for IcsEvent. The guard above narrows the property.
  const icsEvent = { ...event, starts_at: event.starts_at };

  return new NextResponse(buildEventIcs(icsEvent, siteUrl, new Date()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="aidpal-event-' + id + '.ics"',
    },
  });
}
