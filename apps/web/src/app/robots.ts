import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { appEnvironment } from "@prepora/shared/observability";
import { SITE_URL } from "@/lib/site";

// M11-F2: search engines index the production site only. Staging, previews and local dev say
// "disallow everything" (decided per request from the host, so one build serves both).
export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = ((await headers()).get("host") ?? "").split(":")[0] ?? "";
  if (appEnvironment(host) !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/app", "/api", "/auth", "/review-login"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
