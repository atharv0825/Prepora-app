// Credits UI (M3-F1…F3). Pure helpers, unit-tested; components render what they return.
// The numbers come from the database (get_my_credits, credit_costs, credit_ledger); nothing here
// decides what a user may spend. spend_credits in the database is the only judge (M3-B1), the
// client checks are only so the confirm dialog can warn before the request.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@prepora/shared/db";
import {
  type AllowanceType,
  CreditBalance,
  type CreditErrorCode,
  type CreditSource,
  type GatedFeature,
  allowanceRemaining,
  creditErrorMessages,
  isCreditErrorCode,
} from "@prepora/shared/api/credits";
import type { ApiErrorBody } from "@prepora/shared/api/errors";
import { PLATINUM_DAILY_TESTS } from "@prepora/shared/api/daily-tests";
import { daysBetween, localDate } from "./onboarding";
import { routes } from "./routes";

type Db = SupabaseClient<Database>;
type LedgerReason = Database["public"]["Enums"]["credit_ledger_reason"];

// ── Loading ─────────────────────────────────────────────────────────────────────────────────
/** The signed-in user's credits (M3-B5), checked against the shared contract. Null on any error. */
export async function fetchMyCredits(supabase: Db): Promise<CreditBalance | null> {
  const { data, error } = await supabase.rpc("get_my_credits");
  if (error) return null;
  const parsed = CreditBalance.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Credit cost and label per action, from credit_costs (public, admin-tunable). */
export type CreditCosts = Record<string, { label: string; credits: number }>;

export async function fetchCreditCosts(supabase: Db): Promise<CreditCosts> {
  const { data } = await supabase.from("credit_costs").select("action_key, label, credits").eq("is_active", true);
  return Object.fromEntries((data ?? []).map((c) => [c.action_key, { label: c.label, credits: c.credits }]));
}

// ── Labels ──────────────────────────────────────────────────────────────────────────────────
export const sourceLabels: Record<CreditSource, string> = {
  monthly: "Monthly credits",
  welcome: "Welcome credits",
  exam_pack: "Exam pack",
  topup: "Top-up",
  admin: "From Prepora support",
  referral: "Referral credits",
  promo: "Promo code",
};

export const allowanceLabels: Record<AllowanceType, { title: string; unit: string }> = {
  reading_tests: { title: "Reading tests", unit: "reading tests" },
  listening_tests: { title: "Listening tests", unit: "listening tests" },
  practice_sessions: { title: "Practice sessions", unit: "practice sessions" },
  mock_tests: { title: "Full mock tests", unit: "mock tests" },
};

export const featureLabels: Record<GatedFeature, string> = {
  ocr: "Photo upload of handwritten answers",
  premium_voice: "The live AI voice examiner",
};

export function creditsText(n: number): string {
  return `${n} ${n === 1 ? "credit" : "credits"}`;
}

// ── Dates ───────────────────────────────────────────────────────────────────────────────────
/** "Never expires", "Expires today", "Expires tomorrow", "Expires in 5 days", "Expires on 3 Jan 2027". */
export function expiryText(expiresAt: string | null, timeZone: string | null, now: Date = new Date()): string {
  if (!expiresAt) return "Never expires";
  const expires = new Date(expiresAt);
  const days = daysBetween(localDate(timeZone, now), localDate(timeZone, expires));
  if (days <= 0) return "Expires today";
  if (days === 1) return "Expires tomorrow";
  if (days <= 14) return `Expires in ${days} days`;
  return `Expires on ${formatDate(expires, timeZone)}`;
}

export function formatDate(date: Date, timeZone: string | null): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timeZone ?? "UTC", day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function formatDateTime(date: Date, timeZone: string | null): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timeZone ?? "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

// ── Summary (header chip, dashboard card, page) ─────────────────────────────────────────────
export type AllowanceMeter = { type: AllowanceType; title: string; used: number; limit: number; remaining: number; included: boolean };

export function allowanceMeters(balance: Pick<CreditBalance, "allowances">): AllowanceMeter[] {
  // Practice sessions were never counted (2026-12): not shown, even from an older server.
  return balance.allowances.filter((a) => a.type !== "practice_sessions").map((a) => ({
    type: a.type,
    title: allowanceLabels[a.type].title,
    used: a.used,
    limit: a.limit,
    remaining: allowanceRemaining(a),
    included: a.limit > 0,
  }));
}

/** Percent (0–100) for a meter; 100 when the limit is 0. */
export function meterPercent(used: number, limit: number): number {
  if (limit <= 0) return 100;
  return Math.min(100, Math.round((used / limit) * 100));
}

/** The bucket that expires next (buckets come soonest-expiry first), if any expires. */
export function nextExpiry(balance: Pick<CreditBalance, "buckets">): { remaining: number; expiresAt: string } | null {
  const b = balance.buckets.find((x) => x.expires_at !== null);
  return b?.expires_at ? { remaining: b.remaining, expiresAt: b.expires_at } : null;
}

// ── History (credit_ledger) ─────────────────────────────────────────────────────────────────
export type LedgerEntry = {
  id: number;
  delta: number;
  reason: LedgerReason;
  action_key: string | null;
  reservation_id: string | null;
  created_at: string;
  bucket: { source: CreditSource } | null;
};

/** HISTORY_LIMIT newest ledger entries (RLS: the user's own), with each entry's bucket source. */
export const HISTORY_LIMIT = 100;

export async function fetchLedger(supabase: Db): Promise<LedgerEntry[] | null> {
  const { data, error } = await supabase
    .from("credit_ledger")
    .select("id, delta, reason, action_key, reservation_id, created_at, bucket:credit_buckets(source)")
    .order("id", { ascending: false })
    .limit(HISTORY_LIMIT);
  return error ? null : data;
}

export type HistoryRow = { key: string; reason: LedgerReason; label: string; delta: number; createdAt: string };

/**
 * One row per event, newest first. A spend can take credits from several buckets (one ledger
 * entry each), and its refund puts them back the same way: those are merged by reservation.
 */
export function historyRows(entries: readonly LedgerEntry[], costs: CreditCosts, liveMinutes?: ReadonlyMap<string, number>): HistoryRow[] {
  const sorted = [...entries].sort((a, b) => b.id - a.id);
  const rows: HistoryRow[] = [];
  const byReservation = new Map<string, HistoryRow>();
  for (const e of sorted) {
    const groupKey = e.reservation_id ? `${e.reason}:${e.reservation_id}` : null;
    const existing = groupKey ? byReservation.get(groupKey) : undefined;
    if (existing) {
      existing.delta += e.delta;
      continue;
    }
    // A live voice examiner session: how many minutes it ran (liveSessionMinutes), on its charge.
    const minutes = e.reason === "spend" && e.reservation_id ? liveMinutes?.get(e.reservation_id) : undefined;
    const label = historyLabel(e, costs) + (minutes !== undefined ? ` · ${minutes} min` : "");
    const row: HistoryRow = { key: groupKey ?? `entry:${e.id}`, reason: e.reason, label, delta: e.delta, createdAt: e.created_at };
    rows.push(row);
    if (groupKey) byReservation.set(groupKey, row);
  }
  return rows;
}

/** Live voice examiner sessions that have stopped, by reservation: the minutes each ran (rounded up, at most its allowed length). */
export type LiveSessionRow = {
  live_reservation_id: string | null;
  live_started_at: string | null;
  live_ended_at: string | null;
  live_max_seconds: number | null;
  live_extra?: boolean;
};

/** Seconds a stopped live session ran, at most its allowed length; null while it's running. */
function liveSessionSeconds(s: LiveSessionRow): number | null {
  if (!s.live_started_at || !s.live_ended_at) return null;
  return Math.min(s.live_max_seconds ?? 1200, Math.max(0, (Date.parse(s.live_ended_at) - Date.parse(s.live_started_at)) / 1000));
}

export function liveSessionMinutes(sessions: readonly LiveSessionRow[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sessions) {
    const seconds = liveSessionSeconds(s);
    if (!s.live_reservation_id || seconds === null) continue;
    out.set(s.live_reservation_id, Math.ceil(seconds / 60));
  }
  return out;
}

/** Extra live minutes (paid with credits) used since `periodStart` (YYYY-MM-DD, UTC): stopped sessions, rounded up. */
export function liveExtraMinutes(sessions: readonly LiveSessionRow[], periodStart: string): number {
  const from = Date.parse(`${periodStart}T00:00:00Z`);
  let seconds = 0;
  for (const s of sessions) {
    if (!s.live_extra || !s.live_started_at || Date.parse(s.live_started_at) < from) continue;
    seconds += liveSessionSeconds(s) ?? 0;
  }
  return Math.ceil(seconds / 60);
}

function historyLabel(e: LedgerEntry, costs: CreditCosts): string {
  const action = e.action_key ? (costs[e.action_key]?.label ?? e.action_key) : "AI feedback";
  const source = e.bucket ? sourceLabels[e.bucket.source] : "Credits";
  switch (e.reason) {
    case "spend":
      return action;
    case "refund":
      return `Refund: ${action}`;
    case "grant":
      // Admin grants (M3-A2): "From Prepora support added" would read oddly.
      return e.bucket?.source === "admin" ? "Credits from Prepora support" : `${source} added`;
    case "expire":
      return `${source} expired`;
    case "admin_adjust":
      return "Adjusted by Prepora support";
  }
}

export function signedCredits(delta: number): string {
  return delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
}

// ── Before spending (M3-F2) ─────────────────────────────────────────────────────────────────
export type CreditCheck =
  | { ok: true; balanceAfter: number }
  | { ok: false; code: "insufficient_credits" | "daily_cap_reached"; details: CreditErrorDetails };

/** Pricing text: how many tests each paid plan has in every section (Reading, Listening, Writing, Speaking). */
export const SECTION_TESTS: Record<string, string> = { gold: "30+ tests in each section", platinum: "50+ tests in each section" };

/** Pricing text for paid plans: what the tests are like. */
export const TEST_STYLE = "IELTS-style tests on many different topics";

/** The actions the daily credit cap covers: Speaking only (public.daily_capped_action). */
export const DAILY_CAPPED_ACTIONS: readonly string[] = ["speaking_p1", "speaking_p2", "speaking_p3", "premium_voice", "premium_voice_extra"];

/** Same order as spend_credits: balance first, then the daily cap (Speaking only). A hint only; the server decides. */
export function checkCost(balance: CreditBalance, credits: number, actionKey?: string): CreditCheck {
  if (credits > balance.balance) {
    return { ok: false, code: "insufficient_credits", details: { action_key: actionKey, credits, balance: balance.balance } };
  }
  if (actionKey && DAILY_CAPPED_ACTIONS.includes(actionKey) && balance.spent_today + credits > balance.daily_cap) {
    return {
      ok: false,
      code: "daily_cap_reached",
      details: { action_key: actionKey, credits, daily_cap: balance.daily_cap, spent_today: balance.spent_today },
    };
  }
  return { ok: true, balanceAfter: balance.balance - credits };
}

// ── Credit errors (M3-F3) ───────────────────────────────────────────────────────────────────
/**
 * What the Edge Functions send with a credit refusal (withCredits, M3-B6: the spend_credits or
 * use_allowance result without ok/code). Everything optional: the dialog works without details.
 */
export const CreditErrorDetails = z
  .object({
    action_key: z.string(),
    credits: z.number(),
    balance: z.number(),
    daily_cap: z.number(),
    spent_today: z.number(),
    feature: z.enum(["ocr", "premium_voice"]),
    type: z.enum(["reading_tests", "listening_tests", "practice_sessions", "mock_tests"]),
    used: z.number(),
    limit: z.number(),
    /** daily_tests_reached (M10-B1). */
    module: z.enum(["reading", "listening", "writing", "speaking"]),
    resets_at: z.string(),
  })
  .partial();
export type CreditErrorDetails = z.infer<typeof CreditErrorDetails>;

export type CreditError = { code: CreditErrorCode; details: CreditErrorDetails };

/** A credit error from an API error body, or null for any other error (handled elsewhere). */
export function toCreditError(error: Pick<ApiErrorBody["error"], "code" | "details"> | null | undefined): CreditError | null {
  if (!error || !isCreditErrorCode(error.code)) return null;
  const details = CreditErrorDetails.safeParse(error.details ?? {});
  return { code: error.code, details: details.success ? details.data : {} };
}

export type CreditErrorAction = { label: string; href: string; primary: boolean };

export type CreditErrorView = { title: string; body: string; detail: string | null; actions: CreditErrorAction[] };

/** Upgrade and top-up go to a placeholder page until billing ships (M9-F3 connects them). */
export function creditErrorView(error: CreditError): CreditErrorView {
  const { title, body } = creditErrorMessages[error.code];
  const d = error.details;
  const upgrade = (primary: boolean): CreditErrorAction => ({ label: "See plans", href: routes.upgrade, primary });
  switch (error.code) {
    case "insufficient_credits":
      return {
        title,
        body,
        detail: d.credits != null && d.balance != null ? `This costs ${creditsText(d.credits)}. You have ${d.balance}.` : null,
        actions: [{ label: "Top up credits", href: routes.topUp, primary: true }, upgrade(false)],
      };
    case "daily_cap_reached":
      return {
        title,
        body,
        detail:
          d.daily_cap != null && d.spent_today != null
            ? `You've used ${d.spent_today} of today's ${creditsText(d.daily_cap)}${d.credits != null ? `, and this costs ${d.credits}` : ""}. Higher plans have a higher daily limit.`
            : "Higher plans have a higher daily limit.",
        actions: [upgrade(false)],
      };
    case "allowance_exceeded":
      return {
        title,
        body,
        detail: d.type && d.limit != null ? `You've used ${d.used ?? d.limit} of ${d.limit} ${allowanceLabels[d.type].unit} this month.` : null,
        actions: [upgrade(true)],
      };
    case "feature_not_in_plan":
      return {
        title,
        body,
        detail: d.feature ? `${featureLabels[d.feature]} isn't included in your plan.` : null,
        actions: [upgrade(true)],
      };
    case "daily_tests_reached": {
      // Gold (fewer than Platinum's 4) is told about Platinum; Platinum just waits for tomorrow.
      const more = d.limit != null && d.limit < PLATINUM_DAILY_TESTS ? ` Platinum gets ${PLATINUM_DAILY_TESTS} a day.` : "";
      const done = d.limit != null ? `You've done ${d.limit} of ${d.limit} today. ` : "";
      const resets = d.resets_at ? `More from ${resetTimeText(d.resets_at)}.` : "More tomorrow.";
      // Platinum is the top plan: nothing to buy. Unknown limit: still offer the plans.
      const top = d.limit != null && d.limit >= PLATINUM_DAILY_TESTS;
      return { title, body, detail: `${done}${resets}${more}`, actions: top ? [] : [upgrade(more !== "")] };
    }
  }
}

/** "midnight" or "5:30 am": when today's new tests come back, in the student's own clock. */
export function resetTimeText(resetsAt: string, timeZone?: string): string {
  const d = new Date(resetsAt);
  if (Number.isNaN(d.getTime())) return "tomorrow";
  const text = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone }).format(d).toLowerCase();
  return text === "12:00 am" ? "midnight" : text;
}
