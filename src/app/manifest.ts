import type { MetadataRoute } from "next";

// Web app manifest (served at /manifest.webmanifest by the App Router).
// Makes aidPAL installable: "Add to Home Screen" on Android Chrome and a
// standalone app window when launched from the home screen.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "aidPAL — Community Good, Organized",
    short_name: "aidPAL",
    description:
      "A social network that turns community goodwill into organized action.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#e9eaec",
    theme_color: "#4a5568",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
