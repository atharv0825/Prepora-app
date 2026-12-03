import type { MetadataRoute } from "next";
import { routes } from "@/lib/routes";
import { SITE_URL } from "@/lib/site";

// M11-F2: the public pages worth finding in search. The signed-in app (/app) isn't listed.
const PAGES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: routes.home, priority: 1, changeFrequency: "weekly" },
  { path: routes.pricingPage, priority: 0.8, changeFrequency: "monthly" },
  { path: routes.speakingTopics, priority: 0.8, changeFrequency: "weekly" },
  { path: routes.bandCalculator, priority: 0.8, changeFrequency: "yearly" },
  { path: routes.contactPage, priority: 0.4, changeFrequency: "yearly" },
  { path: routes.privacy, priority: 0.3, changeFrequency: "yearly" },
  { path: routes.terms, priority: 0.3, changeFrequency: "yearly" },
  { path: routes.refunds, priority: 0.3, changeFrequency: "yearly" },
  { path: routes.cookies, priority: 0.2, changeFrequency: "yearly" },
  { path: routes.deleteAccount, priority: 0.2, changeFrequency: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({ url: `${SITE_URL}${p.path === "/" ? "" : p.path}`, changeFrequency: p.changeFrequency, priority: p.priority }));
}
