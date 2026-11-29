import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import NavBar from "@/components/NavBar";
import MobileTabBar from "@/components/MobileTabBar";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "aidPAL — Community Good, Organized",
  description:
    "A social network that turns community goodwill into organized action.",
  // The manifest is linked automatically from src/app/manifest.ts.
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: "/icons/apple-touch-icon.png",
  },
  // iOS home-screen web app: opens full-screen with the right title.
  appleWebApp: {
    capable: true,
    title: "aidPAL",
    statusBarStyle: "default",
  },
};

// viewportFit: "cover" emits viewport-fit=cover so env(safe-area-inset-*)
// resolves on notched devices; progressive enhancement everywhere else.
// themeColor tints the browser/Android address bar to match the slate accent.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#4a5568",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // suppressHydrationWarning: browser extensions (e.g. Weava) inject
    // attributes onto <html>/<body> before React hydrates. This only silences
    // the mismatch check on these two elements; their content is unaffected.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-background text-foreground"
      >
        <NavBar />
        {/* pb-20 on mobile reserves space for the fixed bottom tab bar so the
            last item is never covered; no padding at >=992px (bar hidden). */}
        <main className="w-full flex-1 pb-20 min-[992px]:pb-0">
          {children}
        </main>
        <MobileTabBar />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
