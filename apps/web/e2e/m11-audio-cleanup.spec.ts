import { expect, test } from "@playwright/test";
import { adminClient, localSupabase } from "./support/local-supabase";

// M11-B3 through the real function (cleanup-speaking-audio on the local edge runtime): only the
// scheduled job's secret gets in, and a run leaves recent recordings alone. Which files and
// answers count as expired: supabase/tests/database/m11_speaking_audio_cleanup.test.sql.

const { url } = localSupabase();
const SECRET = "e2e-speaking-audio-cleanup-secret-0000000000"; // .github/workflows/e2e.yml

const run = (secret?: string) =>
  fetch(`${url}/functions/v1/cleanup-speaking-audio`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(secret ? { "x-cleanup-secret": secret } : {}) },
    body: "{}",
  });

test.describe("M11-B3 speaking audio clean-up (API)", () => {
  test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "API test: run once");

  test.beforeAll(async () => {
    let up = false;
    try {
      up = (await fetch(`${url}/functions/v1/health`, { signal: AbortSignal.timeout(5_000) })).ok;
    } catch {
      up = false;
    }
    if (!up && process.env.CI) throw new Error("Edge Functions are not running");
    test.skip(!up, "Edge Functions not running: start them with `supabase functions serve`");
  });

  test("refuses calls without the right secret", async () => {
    expect((await run()).status).toBe(401);
    expect((await run("wrong-secret-wrong-secret-wrong-secret")).status).toBe(401);
  });

  test("a run keeps a recording made today", async () => {
    const db = adminClient();
    const path = `${crypto.randomUUID()}/today.webm`;
    const { error } = await db.storage.from("speaking-audio").upload(path, new Blob(["x"], { type: "audio/webm" }), { contentType: "audio/webm" });
    if (error) throw error;
    try {
      const res = await run(SECRET);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { deleted: number; answers_cleared: number };
      expect(body.deleted).toBeGreaterThanOrEqual(0);
      const folder = path.split("/")[0]!;
      expect((await db.storage.from("speaking-audio").list(folder)).data?.map((f) => f.name)).toEqual(["today.webm"]);
    } finally {
      await db.storage.from("speaking-audio").remove([path]);
    }
  });
});
