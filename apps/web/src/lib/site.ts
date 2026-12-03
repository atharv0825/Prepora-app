import type { Metadata } from "next";

// The public address of the site (M11-F2): canonical URLs, the sitemap and Open Graph links.
// Staging and previews still say prepora.site here on purpose: robots.txt keeps them out of
// search engines, and shared links should point at the real site.
export const SITE_URL = "https://prepora.site";

/**
 * Open Graph defaults. A page that sets its own `openGraph` replaces the root's entirely, so pages
 * spread these in: `openGraph: { ...OPEN_GRAPH, title, url }`.
 */
export const OPEN_GRAPH = {
  siteName: "Prepora",
  type: "website",
  locale: "en",
  images: [
    {
      url: "/og.png",
      width: 1200,
      height: 630,
      alt: "Prepora: your AI IELTS coach. Instant band scores and feedback for Speaking, Writing, Reading and Listening.",
    },
  ],
} satisfies NonNullable<Metadata["openGraph"]>;
