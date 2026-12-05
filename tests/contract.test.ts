// Contract tests: the frontend copies of shared values must match the Edge Functions (Deno),
// which can't import packages/shared. These read the Deno sources as text and compare.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PINNED_FUNCTION_REGION } from "../packages/shared/src/api/regions";
import { editableProfileFields } from "../packages/shared/src/types/profile";
import { AUTH_PROVIDER } from "../packages/shared/src/constants/auth";
import {
  actionKeys,
  allowanceTypes,
  creditErrorCodes,
  creditErrorStatus,
  gatedFeatures,
  planFeatures,
  planLimitCounts,
} from "../packages/shared/src/api/credits";
import { DAILY_TESTS_CODE, DAILY_TESTS_STATUS } from "../packages/shared/src/api/daily-tests";
import { LIVE_MIN_START_SECONDS, LIVE_MINUTES_CODE, LIVE_MINUTES_STATUS, LIVE_SESSION_MINUTES, LIVE_VOICE_BASE_CREDITS, LIVE_VOICE_BLOCK_MINUTES, LIVE_VOICE_CREDITS_PER_BLOCK, LIVE_VOICE_EXTRA_BASE_CREDITS, LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK, LIVE_VOICE_EXTRA_MAX_CREDITS, LIVE_VOICE_MAX_CREDITS, MAX_LIVE_EVENTS } from "../packages/shared/src/api/examiner-live";
import { MIN_UPGRADE_MINOR, RENEW_DAYS, billingErrorCodes, billingErrorStatus, billingEventActions, packSwitchQuote, packUpgradeQuote } from "../packages/shared/src/api/billing";
import { BILLING_EVENT_ACTIONS, MIN_UPGRADE_MINOR as EDGE_MIN_UPGRADE, RENEW_DAYS as EDGE_RENEW_DAYS, packSwitchQuote as edgeSwitchQuote, packUpgradeQuote as edgeQuote } from "../supabase/functions/_shared/billing_events";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** All migrations in order, as one string. */
const migrations = () =>
  readdirSync(new URL("../supabase/migrations/", import.meta.url))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => read(`supabase/migrations/${f}`))
    .join(String.fromCharCode(10));

/** String literals of a TS union type: `export type Name = | "a" | "b";` */
function unionMembers(source: string, typeName: string): string[] {
  const m = source.match(new RegExp(`export type ${typeName} =([^;]+);`));
  if (!m?.[1]) throw new Error(`type ${typeName} not found`);
  return [...m[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]!).sort();
}

describe("frontend ↔ Edge Function contract", () => {
  it("pinned region matches supabase/functions/_shared/region.ts", () => {
    const region = read("supabase/functions/_shared/region.ts").match(
      /PINNED_REGION = Deno\.env\.get\("PINNED_REGION"\) \?\? "([a-z0-9-]+)"/,
    )?.[1];
    expect(region).toBe(PINNED_FUNCTION_REGION);
  });

  it("API error codes match supabase/functions/_shared/errors.ts", () => {
    const edge = unionMembers(read("supabase/functions/_shared/errors.ts"), "ErrorCode");
    const web = unionMembers(read("packages/shared/src/api/errors.ts"), "ApiErrorCode");
    expect(web).toEqual(edge);
    expect(edge.length).toBeGreaterThan(5);
  });

  it("action keys (M3-B6) match supabase/functions/_shared/credits.ts", () => {
    const block = read("supabase/functions/_shared/credits.ts").match(/export const ACTION_KEYS = \[([^\]]+)\]/)?.[1] ?? "";
    const edge = [...block.matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]);
    expect(edge).toEqual([...actionKeys]);
  });

  it("credit error statuses (M3-C3) match the errors.* helpers", () => {
    const edge = read("supabase/functions/_shared/errors.ts");
    for (const code of creditErrorCodes) {
      const status = edge.match(new RegExp(`new HttpError\\((\\d{3}), "${code}"`))?.[1];
      expect(Number(status), code).toBe(creditErrorStatus[code]);
    }
  });

  it("the daily tests status (M10-C1) matches errors.dailyTestsReached", () => {
    const edge = read("supabase/functions/_shared/errors.ts");
    const status = edge.match(new RegExp(`new HttpError\\((\\d{3}), "${DAILY_TESTS_CODE}"`))?.[1];
    expect(Number(status)).toBe(DAILY_TESTS_STATUS);
  });

  it("live examiner limits (M10-C2) match supabase/functions/_shared/live.ts", () => {
    const edge = read("supabase/functions/_shared/live.ts");
    expect(Number(edge.match(/LIVE_SESSION_MINUTES = (\d+)/)?.[1])).toBe(LIVE_SESSION_MINUTES);
    expect(Number(edge.match(/MAX_LIVE_EVENTS = (\d+)/)?.[1])).toBe(MAX_LIVE_EVENTS);
    expect(Number(edge.match(/LIVE_VOICE_BASE_CREDITS = (\d+)/)?.[1])).toBe(LIVE_VOICE_BASE_CREDITS);
    expect(Number(edge.match(/LIVE_VOICE_BLOCK_MINUTES = (\d+)/)?.[1])).toBe(LIVE_VOICE_BLOCK_MINUTES);
    expect(Number(edge.match(/LIVE_VOICE_CREDITS_PER_BLOCK = (\d+)/)?.[1])).toBe(LIVE_VOICE_CREDITS_PER_BLOCK);
    expect(Number(edge.match(/LIVE_VOICE_EXTRA_BASE_CREDITS = (\d+)/)?.[1])).toBe(LIVE_VOICE_EXTRA_BASE_CREDITS);
    expect(Number(edge.match(/LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK = (\d+)/)?.[1])).toBe(LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK);
    expect(Number(edge.match(/LIVE_MIN_START_SECONDS = (\d+)/)?.[1])).toBe(LIVE_MIN_START_SECONDS);
    const errs = read("supabase/functions/_shared/errors.ts");
    expect(Number(errs.match(new RegExp(`new HttpError\\((\\d{3}), "${LIVE_MINUTES_CODE}"`))?.[1])).toBe(LIVE_MINUTES_STATUS);
    for (const reason of ["completed", "student_ended", "connection_lost", "expired"]) expect(edge).toContain(`"${reason}"`);
  });

  it("voice examiner by time (M10) matches the SQL: live_voice_credits and the premium_voice hold", () => {
    // The latest migration that defines it (4 + 4 per block, 12 minutes since 2027-01).
    const sql = read("supabase/migrations/20270106090000_live_test_twelve_minutes.sql");
    const blocks = (LIVE_VOICE_MAX_CREDITS - LIVE_VOICE_BASE_CREDITS) / LIVE_VOICE_CREDITS_PER_BLOCK;
    expect(sql).toContain(`select ${LIVE_VOICE_BASE_CREDITS} + ${LIVE_VOICE_CREDITS_PER_BLOCK} * least(${blocks}, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), ${LIVE_SESSION_MINUTES * 60}) / ${LIVE_VOICE_BLOCK_MINUTES * 60}.0)`);
    expect(sql).toMatch(new RegExp(`set credits = ${LIVE_VOICE_MAX_CREDITS},`));
  });

  it("extra live minutes match the SQL: the extra rate and the premium_voice_extra hold", () => {
    const sql = read("supabase/migrations/20270107090000_live_extra_five_per_block.sql");
    const blocks = (LIVE_VOICE_EXTRA_MAX_CREDITS - LIVE_VOICE_EXTRA_BASE_CREDITS) / LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK;
    expect(sql).toContain(`then ${LIVE_VOICE_EXTRA_BASE_CREDITS} + ${LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK} * least(${blocks}, greatest(1, ceil(least(greatest(coalesce(p_seconds, 0), 0), ${LIVE_SESSION_MINUTES * 60}) / ${LIVE_VOICE_BLOCK_MINUTES * 60}.0)`);
    expect(sql).toMatch(new RegExp(`set credits = ${LIVE_VOICE_EXTRA_MAX_CREDITS}\\nwhere action_key = 'premium_voice_extra'`));
  });

  it("billing error statuses (M9-C2) match the errors.* helpers", () => {
    const edge = read("supabase/functions/_shared/errors.ts");
    for (const code of billingErrorCodes) {
      const status = edge.match(new RegExp(`new HttpError\\((\\d{3}), "${code}"`))?.[1];
      expect(Number(status), code).toBe(billingErrorStatus[code]);
    }
  });

  it("webhook event mapping (M9-C2) matches supabase/functions/_shared/billing_events.ts", () => {
    expect(BILLING_EVENT_ACTIONS).toEqual(billingEventActions);
  });

  it("exam pack upgrade quotes match supabase/functions/_shared/billing_events.ts", () => {
    expect(EDGE_MIN_UPGRADE).toBe(MIN_UPGRADE_MINOR);
    expect(EDGE_RENEW_DAYS).toBe(RENEW_DAYS);
    const start = "2027-01-01T00:00:00Z";
    const end = "2027-04-01T00:00:00Z";
    for (const days of [0, 1, 17.5, 45, 89, 90, 120]) {
      const q = { fromAmountMinor: 1099, toAmountMinor: 2199, fromCredits: 300, toCredits: 660, start, end, now: Date.parse(start) + days * 86_400_000 };
      expect(edgeQuote(q)).toEqual(packUpgradeQuote(q));
    }
  });

  it("monthly → exam pack quotes match, and take the unused days off the pack", () => {
    const start = "2027-01-01T00:00:00Z";
    const end = "2027-01-31T00:00:00Z";
    for (const days of [0, 1, 15, 29.5, 30, 40]) {
      const q = { paidMinor: 29900, packAmountMinor: 79900, start, end, now: Date.parse(start) + days * 86_400_000 };
      expect(edgeSwitchQuote(q)).toEqual(packSwitchQuote(q));
    }
    const half = packSwitchQuote({ paidMinor: 30000, packAmountMinor: 79900, start, end, now: Date.parse(start) + 15 * 86_400_000 });
    expect(half).toEqual({ amount_minor: 64900, credit_minor: 15000, days_left: 15 });
  });
});

describe("credits contract (M3-C3) ↔ database", () => {
  it("plan limit keys match the latest plan_limits_valid()", () => {
    const fn = [...migrations().matchAll(/create (?:or replace )?function public\.plan_limits_valid[\s\S]+?\$\$;/g)].at(-1)?.[0] ?? "";
    const arrays = [...fn.matchAll(/unnest\(array\[([^\]]+)\]\)/g)].map((m) =>
      [...m[1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]!),
    );
    expect(arrays).toEqual([[...planLimitCounts], [...planFeatures]]);
  });

  it("action keys and their required features match the credit_costs seed", () => {
    // Every migration that adds actions (the M3-C2 seed, then e.g. premium_voice_extra).
    const seed = [...migrations().matchAll(/insert into public\.credit_costs[\s\S]+?on conflict/g)].map((m) => m[0]).join(" ");
    // Actions a later migration removed (M10-C2: the gen_* ones) don't count.
    const removed = new Set(
      [...migrations().matchAll(/delete from public\.credit_costs[^;]*?action_key in \(([^)]+)\)/g)].flatMap((m) =>
        [...m[1]!.matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]!),
      ),
    );
    const rows = [...seed.matchAll(/\('([a-z0-9_]+)',\s*'[^']*',\s*\d+,\s*(?:null|'([a-z_]+)')/g)].filter((r) => !removed.has(r[1]!));
    expect(rows.map((r) => r[1]).sort()).toEqual([...actionKeys].sort());
    const features = [...new Set(rows.map((r) => r[2]).filter(Boolean))].sort();
    expect(features).toEqual([...gatedFeatures].sort());
  });

  it("allowance types match the usage_allowance columns and plans.limits counts", () => {
    const table = migrations().match(/create table public\.usage_allowance \(([\s\S]+?)\n\);/)?.[1] ?? "";
    const used = [...table.matchAll(/^\s+([a-z_]+)_used integer/gm)].map((m) => m[1]);
    expect(used).toEqual([...allowanceTypes]);
    for (const type of allowanceTypes) expect(planLimitCounts).toContain(type);
  });
});

describe("frontend ↔ database contract", () => {
  it("editable profile fields match the column grants across all migrations", () => {
    const sql = readdirSync(new URL("../supabase/migrations/", import.meta.url))
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => read(`supabase/migrations/${f}`))
      .join(String.fromCharCode(10));
    // Grants add up (M1-C1: name/country/timezone, M2-C1: onboarding fields). A column-level
    // revoke would need real tracking here, so fail loudly if one ever appears.
    expect(sql).not.toMatch(/revoke update \([^)]*\) on table public\.profiles/i);
    const grants = [
      ...sql.matchAll(/grant update \(([^)]+)\) on table public\.profiles to authenticated/gi),
    ];
    expect(grants.length).toBeGreaterThan(0);
    const granted = [...new Set(grants.flatMap((g) => g[1]!.split(",").map((c) => c.trim())))].sort();
    expect(granted).toEqual([...editableProfileFields].sort());
    expect(granted).not.toContain("role");
    expect(granted).not.toContain("plan");
  });
});

describe("frontend ↔ Supabase Auth config", () => {
  const toml = read("supabase/config.toml").replace(/\r\n/g, String.fromCharCode(10));
  /** Body of a `[table]` in config.toml, up to the next table. */
  const table = (name: string) =>
    toml.split(new RegExp(`^\\[${name.replace(/\./g, "\\.")}\\]$`, "m"))[1]?.split(/^\[/m)[0] ?? "";

  it("sign-up is open (Google creates accounts)", () => {
    expect(table("auth")).toMatch(/^enable_signup = true$/m);
  });

  it("the email provider is off: no OTP, magic link or password sign-in", () => {
    expect(table("auth.email")).toMatch(/^enable_signup = false$/m);
    expect(toml).not.toMatch(/^\[auth\.email\.template\./m);
  });

  it(`${AUTH_PROVIDER} is enabled and its secret comes from the environment`, () => {
    const google = table(`auth.external.${AUTH_PROVIDER}`);
    expect(google).toMatch(/^enabled = true$/m);
    expect(google).toMatch(/^secret = "env\(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET\)"$/m);
  });

  it("no other sign-in method is enabled", () => {
    const enabled = [...toml.matchAll(/^\[auth\.(external\.[a-z_]+|web3\.[a-z]+|sms)\]$/gm)]
      .filter((m) => /^enabled = true$/m.test(table(`auth.${m[1]}`)))
      .map((m) => m[1]);
    expect(enabled).toEqual([`external.${AUTH_PROVIDER}`]);
    expect(toml).toMatch(/^enable_anonymous_sign_ins = false$/m);
  });
});
