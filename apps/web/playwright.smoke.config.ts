import { defineConfig, devices } from "@playwright/test";

// M12-I1: the production smoke test. Read-only: public pages, the sign-in page (never signs in),
// robots.txt and the sitemap, the Edge Functions' health endpoint and the admin site's door.
// Nothing is created, nothing is paid. Run after each release (release.yml) or by hand:
//
//   pnpm --filter @prepora/web smoke                                   # https://prepora.site
//   SMOKE_BASE_URL=https://staging.prepora.site pnpm --filter @prepora/web smoke
//
// Optional: SMOKE_HEALTH_URL (…supabase.co/functions/v1/health), SMOKE_ADMIN_URL.

const baseURL = process.env.SMOKE_BASE_URL || "https://prepora.site";

export default defineConfig({
  testDir: "./smoke",
  fullyParallel: true,
  retries: 2, // a cold Worker or a network blip isn't a failed release
  workers: 4,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL,
    // The intro splash and the cookie notice are tested elsewhere; here they'd only cover the page.
    storageState: {
      cookies: [],
      origins: [{ origin: baseURL, localStorage: [{ name: "prepora:cookie-consent", value: "essential" }] }],
    },
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /pages\.smoke\.ts/ },
  ],
  testMatch: /\.smoke\.ts$/,
});
