import { expect, test } from "@playwright/test";

// M12-I1: robots.txt and the sitemap, the Edge Functions' health endpoint, the admin site.

test("robots.txt lets search engines in, and the sitemap lists the public pages", async ({ request, baseURL }) => {
  const robots = await (await request.get("/robots.txt")).text();
  const production = new URL(baseURL!).hostname === "prepora.site";
  // Only production is indexed; every other host says Disallow: / (M11-F2).
  if (production) expect(robots).not.toMatch(/Disallow: \/\s*$/m);
  else expect(robots).toMatch(/Disallow: \/\s*$/m);
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain("/pricing");
});

test("the Edge Functions answer", async ({ request }) => {
  const url = process.env.SMOKE_HEALTH_URL;
  test.skip(!url, "SMOKE_HEALTH_URL not set");
  const res = await request.get(url!);
  expect(res.status()).toBe(200);
  expect(JSON.stringify(await res.json())).toContain('"status":"ok"');
});

test("the admin site answers (behind its sign-in)", async ({ request }) => {
  const url = process.env.SMOKE_ADMIN_URL;
  test.skip(!url, "SMOKE_ADMIN_URL not set");
  // Cloudflare Access may answer with a redirect to its own login: any answer below 500 is up.
  const res = await request.get(`${url}/login`, { maxRedirects: 0 });
  expect(res.status()).toBeLessThan(500);
});
