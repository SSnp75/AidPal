/** Map tile source and view. This object is the only place the tile URL and attribution are set. */
export const MAP_CONFIG = {
  tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  tileSize: 256,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  center: [0, 20] as [number, number],
  zoom: 1.5,
} as const;
