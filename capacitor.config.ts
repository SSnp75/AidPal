import type { CapacitorConfig } from "@capacitor/cli";

// The app is a remote-URL wrapper: the WebView loads the live site, nothing is bundled.
// Set AIDPAL_SITE_URL to point a build at another host (for example a staging site).
const siteUrl = process.env.AIDPAL_SITE_URL?.trim() || "https://aidpal.org";

const config: CapacitorConfig = {
  appId: "org.aidpal.app",
  appName: "AidPal",
  // Local folder with the offline page. Capacitor requires a webDir even with server.url.
  webDir: "mobile/www",
  server: {
    url: siteUrl,
    // Shown when the remote site cannot be reached.
    errorPath: "offline.html",
  },
  plugins: {
    // MainActivity handles the Android back button itself (see android/.../MainActivity.java).
    App: {
      disableBackButtonHandler: true,
    },
  },
};

export default config;
