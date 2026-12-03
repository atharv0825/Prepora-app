import { expect, test } from "@playwright/test";
import { adminClient } from "./support/local-supabase";

// M11-F2: robots.txt (no indexing outside production), the sitemap, the Open Graph image, and
// the two free pages: the Speaking topics list and the band score calculator.

test("robots.txt keeps non-production hosts out; the sitemap lists the public pages", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toMatch(/Disallow: \/\s*$/m); // localhost isn't production

  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["https://prepora.site</loc>", "/ielts-speaking-topics", "/ielts-band-calculator", "/pricing"]) expect(sitemap).toContain(path);
  expect(sitemap).not.toContain("/app");
});

test("pages carry Open Graph tags with an absolute image", async ({ request }) => {
  // What a crawler gets: the HTML itself (browsers get page metadata streamed in later).
  const meta = (html: string, prop: string) => html.match(new RegExp(`<meta property="${prop}" content="([^"]*)"`))?.[1];
  const calc = await (await request.get("/ielts-band-calculator")).text();
  expect(meta(calc, "og:image")).toBe("https://prepora.site/og.png");
  expect(meta(calc, "og:title")).toBe("IELTS band score calculator · Prepora");
  expect(calc).toContain('<link rel="canonical" href="https://prepora.site/ielts-band-calculator"');
  expect((await request.get("/og.png")).ok()).toBe(true);
  // The home page sets its own Open Graph text and still has the image.
  expect(meta(await (await request.get("/")).text(), "og:image")).toBe("https://prepora.site/og.png");
});

test("band score calculator: raw scores to bands, overall rounded the IELTS way", async ({ page }) => {
  await page.goto("/ielts-band-calculator");
  await expect(page.getByTestId("calc-overall")).toHaveText("—");
  await page.getByLabel("Listening: correct answers out of 40").fill("30");
  await page.getByLabel("Reading: correct answers out of 40").fill("30");
  await page.getByLabel("Writing band").selectOption("6.5");
  await page.getByLabel("Speaking band").selectOption("6");
  await expect(page.getByTestId("calc-listening")).toHaveText("7.0");
  await expect(page.getByTestId("calc-reading")).toHaveText("7.0");
  await expect(page.getByTestId("calc-overall")).toHaveText("6.5"); // (7 + 7 + 6.5 + 6) / 4 = 6.625 → 6.5

  // General Training needs more correct answers for the same Reading band.
  await page.getByRole("radio", { name: "General Training" }).click();
  await expect(page.getByTestId("calc-reading")).toHaveText("6.0");
  await page.getByLabel("Speaking band").selectOption("7");
  await expect(page.getByTestId("calc-overall")).toHaveText("6.5"); // 26.5 / 4 = 6.625 → 6.5
  await page.getByLabel("Writing band").selectOption("7");
  await expect(page.getByTestId("calc-overall")).toHaveText("7.0"); // 27 / 4 = 6.75 → 7
});

test("Speaking topics: published cue cards with their points, drafts hidden", async ({ page }) => {
  const db = adminClient();
  const stamp = Date.now();
  const { data: card, error } = await db
    .from("speaking_topics")
    .insert({ part: 2, title: `E2E SEO card ${stamp}`, cue_card_points: ["who it was", "when it happened", "why it mattered"], status: "published" })
    .select("id")
    .single();
  if (error) throw error;
  const { data: draft } = await db.from("speaking_topics").insert({ part: 2, title: `E2E SEO draft ${stamp}`, cue_card_points: ["a", "b", "c"] }).select("id").single();
  try {
    await page.goto("/ielts-speaking-topics");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("IELTS Speaking");
    const shown = page.getByTestId("cue-card").filter({ hasText: `E2E SEO card ${stamp}` });
    await expect(shown).toContainText("when it happened");
    await expect(page.getByText(`E2E SEO draft ${stamp}`)).toHaveCount(0);
  } finally {
    await db.from("speaking_topics").update({ status: "archived" }).in("id", [card.id, draft!.id]);
    await db.from("speaking_topics").delete().in("id", [card.id, draft!.id]);
  }
});

test("the footer links the free tools", async ({ page }) => {
  await page.goto("/");
  const tools = page.getByRole("navigation", { name: "Free tools" });
  await expect(tools.getByRole("link", { name: "Band score calculator" })).toHaveAttribute("href", "/ielts-band-calculator");
  await expect(tools.getByRole("link", { name: "IELTS Speaking topics" })).toHaveAttribute("href", "/ielts-speaking-topics");
});
