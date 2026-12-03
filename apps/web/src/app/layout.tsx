import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Instrument_Serif } from "next/font/google";
import { Toaster } from "@prepora/ui/components/sonner";
import { CookieNotice } from "@/components/legal/cookie-notice";
import { ServiceWorkerManager } from "@/components/pwa/service-worker";
import "@prepora/ui/globals.css";
import { SITE_URL } from "@/lib/site";

// Fonts: Hanken Grotesk for headings and body (variable, 100–900, with italics),
// Instrument Serif italic for the single accent phrase (Prepora_UI_Design.md).
// next/font self-hosts them at build time: no request to Google at runtime, no layout shift.
// The CSS variables are consumed by packages/ui/src/styles/globals.css.
const hankenGrotesk = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-hanken-grotesk",
  style: ["normal", "italic"],
  display: "swap",
});
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  variable: "--font-instrument-serif",
  weight: "400",
  style: "italic",
  display: "swap",
});

export const metadata: Metadata = {
  // M11-F2: absolute URLs for Open Graph images and canonical links.
  metadataBase: new URL(SITE_URL),
  title: "Prepora — IELTS practice with AI feedback",
  description:
    "Practise IELTS Speaking, Writing, Reading and Listening with instant AI band scores.",
  // M11-F3: iOS home screen icon and title (the manifest covers the other browsers).
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Prepora", statusBarStyle: "default" },
  openGraph: { siteName: "Prepora", type: "website", locale: "en" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // lets bottom sheets respect the iPhone home-indicator safe area
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // The signed-in app's theme script adds `dark` before React hydrates (lib/theme.ts).
      suppressHydrationWarning
      className={`${hankenGrotesk.variable} ${instrumentSerif.variable} h-full scroll-smooth motion-reduce:scroll-auto`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        {children}
        <CookieNotice />
        <ServiceWorkerManager />
        <Toaster />
      </body>
    </html>
  );
}
