// Which plan opens an item (2026-12): items carry min_plan (Reading/Listening by number and
// difficulty, Writing/Speaking by difficulty: Normal Free, Medium Gold, Hard Platinum). The
// scoring functions refuse an item above the student's plan with 403, like grade-test.
import { HttpError } from "./errors.ts";
import type { DbClient } from "./auth.ts";

const PLAN_RANK: Record<string, number> = { free: 0, gold: 1, platinum: 2 };

/** Does `plan` open an item that needs `minPlan`? Unknown plans count as Free. */
export function planOpens(plan: string | null | undefined, minPlan: string | null | undefined): boolean {
  return (PLAN_RANK[plan ?? "free"] ?? 0) >= (PLAN_RANK[minPlan ?? "free"] ?? 0);
}

/** 403 `forbidden` with { min_plan } when the student's plan doesn't open the item. */
export async function requirePlan(db: DbClient, userId: string, minPlan: string | null | undefined, what = "This topic"): Promise<void> {
  if (planOpens("free", minPlan)) return; // open to everyone: no lookup
  const { data: profile } = await db.from("profiles").select("plan").eq("id", userId).maybeSingle();
  if (!planOpens(profile?.plan, minPlan)) {
    throw new HttpError(403, "forbidden", `${what} is part of a higher plan`, { min_plan: minPlan });
  }
}
