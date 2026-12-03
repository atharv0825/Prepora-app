// M11-F3: the service worker, served at /sw.js. Generated per build: the version string changes
// with every deploy, so browsers see a new worker and the app can offer "New version available".
//
// What it does, on purpose very little (no stale pages, no stale data):
//   * page loads (navigations) go to the network; with no connection, /offline.html is shown;
//   * everything else (scripts, API calls, Supabase, audio) is left to the browser as usual;
//   * a new version waits until the student chooses Reload (SKIP_WAITING), so a test in progress
//     is never swapped out from under them.

const VERSION = `${process.env.NEXT_PUBLIC_APP_VERSION ?? "0"}-${process.env.NEXT_PUBLIC_COMMIT_SHA ?? "dev"}`;

const worker = `// Prepora service worker ${VERSION}
const CACHE = "prepora-offline-${VERSION}";
const OFFLINE = "/offline.html";
const PRECACHE = [OFFLINE, "/logo.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("prepora-offline-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(
    fetch(req).catch(() => caches.open(CACHE).then((c) => c.match(OFFLINE)).then((r) => r || Response.error())),
  );
});
`;

export const dynamic = "force-static";

export function GET() {
  return new Response(worker, {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      // Always checked for a new version; never kept by a CDN.
      "cache-control": "no-cache, no-store, must-revalidate",
    },
  });
}
