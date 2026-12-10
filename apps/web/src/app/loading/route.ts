import { preporaLoaderHtml } from "@/lib/loader/prepora-loader-html";

// /loading: the Prepora loading / splash animation (web version), as one self-contained HTML
// document. /loading?demo=1 adds controls: loop, simulated loading with real progress, finish
// (the exit into the app icon), light / dark and reduced motion. Not indexed.
export const dynamic = "force-static";

export function GET() {
  return new Response(preporaLoaderHtml, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "x-robots-tag": "noindex, nofollow",
      "cache-control": "public, max-age=300",
    },
  });
}
