// POST /functions/v1/delete-account (M11-B1). Contract: packages/shared/src/api/account.ts
// (DeleteAccountRequest → DeleteAccountResponse). The signed-in student deletes their account for
// good. In this order, so a failure part-way can simply be tried again:
//
//   1. Anything that could still charge them is stopped at Razorpay / Paddle (_shared/billing_end.ts).
//      If a provider refuses, nothing is deleted and the student is told to contact support (409).
//   2. account_delete_prepare: the plans still running here are ended, their payment webhooks
//      anonymised, their waitlist entry removed.
//   3. Their files: speaking-audio/, writing-photos/ and feedback-screenshots/ {user_id}/….
//   4. The auth user is deleted; the database removes the rest (on delete cascade) and keeps the
//      payment records without the user (on delete set null). See 20261222090000_account_deletion_export.sql.
//
// Admins can't delete their own account here (another admin removes it), so an admin can't lock
// everyone out by accident.

import { z } from "../_shared/deps.ts";
import type { DbClient } from "../_shared/auth.ts";
import { errors, HttpError } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";
import { RATE_LIMITS } from "../_shared/rate_limit.ts";
import { cancelProviderPlans } from "../_shared/billing_end.ts";

// Same as DeleteAccountRequest (packages/shared/src/api/account.ts).
const Input = z.object({ confirm: z.literal("DELETE") }).strict();

/** The private buckets that hold a student's own files, one folder per user. */
export const USER_BUCKETS = ["speaking-audio", "writing-photos", "feedback-screenshots"] as const;
const PAGE = 1000;

/** Removes every file in {bucket}/{userId}/; returns how many. */
async function removeFolder(db: DbClient, bucket: string, userId: string): Promise<number> {
  let removed = 0;
  // Each round lists what's left and removes it; a folder of a few hundred files is one round.
  for (let round = 0; round < 50; round++) {
    const { data, error } = await db.storage.from(bucket).list(userId, { limit: PAGE });
    if (error) throw error;
    const paths = data.filter((f) => f.name && f.id).map((f) => `${userId}/${f.name}`);
    if (paths.length === 0) return removed;
    const { error: rmError } = await db.storage.from(bucket).remove(paths);
    if (rmError) throw rmError;
    removed += paths.length;
  }
  throw errors.internal("Too many files to remove in one go. Try again.");
}

Deno.serve(createHandler({ name: "delete-account", rateLimit: RATE_LIMITS.deleteAccount, auth: "required", input: Input }, async ({ user, admin }) => {
  const db = admin();
  const me = user!;

  const { data: profile, error: profileError } = await db.from("profiles").select("role").eq("id", me.id).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.role === "admin") throw errors.forbidden("Admin accounts are removed by another admin.");

  let cancelled: string[];
  try {
    cancelled = await cancelProviderPlans(db, me.id, "delete-account");
  } catch (err) {
    if (err instanceof HttpError && err.status === 409) {
      throw errors.conflict("We couldn't stop your plan's renewal just now, so nothing was deleted. Try again later or contact support.");
    }
    throw err;
  }

  const { error: prepError } = await db.rpc("account_delete_prepare", { p_user_id: me.id });
  if (prepError) throw prepError;

  let files = 0;
  for (const bucket of USER_BUCKETS) files += await removeFolder(db, bucket, me.id);

  const { error: deleteError } = await db.auth.admin.deleteUser(me.id);
  if (deleteError) throw deleteError;

  console.log(`[delete-account] deleted ${me.id}: ${cancelled.length} provider plan(s) cancelled, ${files} file(s) removed`);
  return { deleted: true as const, plans_cancelled: cancelled.length, files_removed: files };
}));
