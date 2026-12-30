"use client";

import { useEffect, useRef } from "react";
import { Map as MapLibreMap, Marker, Popup } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MAP_CONFIG } from "@/lib/map-config";
import type { MapEventRow } from "@/lib/map";

interface Props {
  markers: MapEventRow[];
}

export default function EventsMap({ markers }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new MapLibreMap({
      container,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: [MAP_CONFIG.tileUrl],
            tileSize: MAP_CONFIG.tileSize,
            attribution: MAP_CONFIG.attribution,
          },
        },
        layers: [{ id: "osm", type: "raster", source: "osm" }],
      },
      center: MAP_CONFIG.center,
      zoom: MAP_CONFIG.zoom,
    });

    const added: Marker[] = [];
    for (const m of markers) {
      if (m.latitude === null || m.longitude === null) continue;

      // Build the popup with DOM nodes so the event title is set as text, not HTML.
      const link = document.createElement("a");
      link.href = "/events/" + m.id;
      link.textContent = m.title;
      link.className = "underline";

      const popup = new Popup({ offset: 16 }).setDOMContent(link);
      added.push(
        new Marker()
          .setLngLat([m.longitude, m.latitude])
          .setPopup(popup)
          .addTo(map)
      );
    }

    return () => {
      for (const marker of added) marker.remove();
      map.remove();
    };
  }, [markers]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Map of events"
      className="h-[70vh] w-full rounded-2xl border border-border"
    />
  );
}
