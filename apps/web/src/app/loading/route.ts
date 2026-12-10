import { preporaLoaderHtml } from "@/lib/loader/prepora-loader-html";

// For checking the loader on its own (/loading?demo=1 adds controls). Students see it only as the
// landing page intro (components/landing/intro-splash.tsx).
export const dynamic = "force-static";

export function GET() {
  return new Response(preporaLoaderHtml, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "x-robots-tag": "noindex, nofollow",
      "cache-control": "no-store",
    },
  });
}
