// M11-B4: security review guards for the code (the database ones: supabase/tests/database/m11_security.test.sql).
//   * The apps and shared packages never mention the Supabase secret / service role key: only Edge
//     Functions (supabase/functions) hold it, from their own environment.
//   * Only these NEXT_PUBLIC_ variables exist (they're built into the browser code, so each must be safe
//     to publish). A new one has to be added here on purpose.
//   * Private files reach the browser only through signed URLs, never getPublicUrl on a private bucket.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["apps/web/src", "apps/admin/src", "packages/shared/src", "packages/ui/src"];
const PUBLIC_VARS = [
  "NEXT_PUBLIC_APP_VERSION",
  "NEXT_PUBLIC_COMMIT_SHA",
  "NEXT_PUBLIC_POSTHOG_HOST",
  "NEXT_PUBLIC_POSTHOG_KEY",
  "NEXT_PUBLIC_SENTRY_DSN",
  "NEXT_PUBLIC_SENTRY_RELEASE",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
];
const PRIVATE_BUCKETS = ["speaking-audio", "writing-photos"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const sources = ROOTS.flatMap(files).map((path) => ({ path: path.replaceAll("\\", "/"), text: readFileSync(path, "utf8") }));

describe("security guards (M11-B4)", () => {
  it("reads the app sources", () => {
    expect(sources.length).toBeGreaterThan(100);
  });

  it("no app code mentions the Supabase secret or service role key", () => {
    const hits = sources.filter((s) => /SUPABASE_SECRET_KEY|SERVICE_ROLE|service_role|sb_secret_/.test(s.text)).map((s) => s.path);
    expect(hits).toEqual([]);
  });

  it("only the known, safe-to-publish NEXT_PUBLIC_ variables are used", () => {
    const used = new Set(sources.flatMap((s) => s.text.match(/NEXT_PUBLIC_[A-Z0-9_]+/g) ?? []));
    expect([...used].filter((v) => !PUBLIC_VARS.includes(v)).sort()).toEqual([]);
  });

  it("private buckets are never read through public URLs", () => {
    const hits = sources.filter((s) => PRIVATE_BUCKETS.some((b) => new RegExp(`from\\(["'\`]${b}["'\`]\\)[\\s\\S]{0,80}getPublicUrl`).test(s.text))).map((s) => s.path);
    expect(hits).toEqual([]);
  });
});
