"use client";

import dynamic from "next/dynamic";
import type { MapEventRow } from "@/lib/map";

// MapLibre needs the browser, so the map module is never server-rendered.
const EventsMap = dynamic(() => import("./EventsMap"), {
  ssr: false,
  loading: () => <p className="text-text-secondary">Loading map...</p>,
});

export default function EventsMapClient({ markers }: { markers: MapEventRow[] }) {
  return <EventsMap markers={markers} />;
}
