import { describe, it, expect } from "vitest";
import { MAP_CONFIG } from "@/lib/map-config";
import { eventMarkers, parseCoordinatePair } from "@/lib/map";

describe("MAP_CONFIG", () => {
  it("has a tile URL with z, x, and y placeholders", () => {
    expect(MAP_CONFIG.tileUrl).toContain("{z}");
    expect(MAP_CONFIG.tileUrl).toContain("{x}");
    expect(MAP_CONFIG.tileUrl).toContain("{y}");
  });

  it("has a non-empty attribution", () => {
    expect(MAP_CONFIG.attribution.trim().length).toBeGreaterThan(0);
  });
});

describe("eventMarkers", () => {
  const base = { title: "Event" };

  it("drops rows with null coordinates", () => {
    const rows = [
      { ...base, id: "a", latitude: 27.7, longitude: 85.3 },
      { ...base, id: "b", latitude: null, longitude: 85.3 },
      { ...base, id: "c", latitude: 27.7, longitude: null },
    ];
    expect(eventMarkers(rows).map((r) => r.id)).toEqual(["a"]);
  });

  it("drops rows with out-of-range coordinates", () => {
    const rows = [
      { ...base, id: "ok-edge", latitude: 90, longitude: -180 },
      { ...base, id: "lat-high", latitude: 90.1, longitude: 0 },
      { ...base, id: "lat-low", latitude: -91, longitude: 0 },
      { ...base, id: "lng-high", latitude: 0, longitude: 180.5 },
    ];
    expect(eventMarkers(rows).map((r) => r.id)).toEqual(["ok-edge"]);
  });
});

describe("parseCoordinatePair", () => {
  it("accepts numeric strings and numbers in range", () => {
    expect(parseCoordinatePair("27.7172", " 85.324 ")).toEqual({
      ok: true,
      latitude: 27.7172,
      longitude: 85.324,
    });
    expect(parseCoordinatePair(-90, 180)).toEqual({ ok: true, latitude: -90, longitude: 180 });
  });

  it("rejects a blank coordinate", () => {
    expect(parseCoordinatePair("", "85")).toMatchObject({ ok: false });
    expect(parseCoordinatePair("27", "   ")).toMatchObject({ ok: false });
    expect(parseCoordinatePair(null, "85")).toMatchObject({ ok: false });
  });

  it("rejects non-numeric values", () => {
    expect(parseCoordinatePair("north", "85")).toMatchObject({ ok: false });
    expect(parseCoordinatePair("27", "1e3x")).toMatchObject({ ok: false });
    expect(parseCoordinatePair("27", new File([], "x"))).toMatchObject({ ok: false });
  });

  it("rejects out-of-range values", () => {
    expect(parseCoordinatePair("91", "0")).toMatchObject({ ok: false });
    expect(parseCoordinatePair("0", "-180.01")).toMatchObject({ ok: false });
  });
});
