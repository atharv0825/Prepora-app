// POST /functions/v1/admin-end-plan (support, M9-A1). Admins only. Puts a student back on Free,
// whatever they have: the admin panel's Change plan → Free calls this.
//
//   1. Every running monthly subscription paid through Razorpay or Paddle is cancelled at the
//      provider NOW (no refund; refunds are done in the provider's dashboard), then marked
//      cancelled here. The provider's later "cancelled" webhook finds it already ended.
//      Razorpay plan changes not started yet are cancelled too: the booked replacement
//      (replaced_by_provider_id) and any subscription from the student's plan checkouts, so none
//      of them can charge later.
//   2. admin_set_manual_plan(free), called as the admin (so is_admin() and audit_log record who):
//      ends manual plans and exam packs and recomputes profiles.plan.
// If a provider refuses a cancellation, nothing is changed here and the error is returned.

import { z } from "../_shared/deps.ts";
import { errors } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";
import { cancelProviderPlans } from "../_shared/billing_end.ts";

const Input = z.object({ user_id: z.uuid(), note: z.string().trim().min(3).max(500) }).strict();

Deno.serve(createHandler({ name: "admin-end-plan", auth: "required", input: Input }, async ({ input, supabase, admin }) => {
  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin");
  if (roleError) throw roleError;
  if (!isAdmin) throw errors.forbidden("Admins only.");

  // Stops renewals and booked changes at Razorpay / Paddle (_shared/billing_end.ts).
  const cancelled = await cancelProviderPlans(admin(), input.user_id, "admin-end-plan");

  // As the admin: is_admin() check, the rest of the plans ended, profile recomputed, audited.
  const note = cancelled.length ? `${input.note} (cancelled now at the provider: ${cancelled.join(", ")})`.slice(0, 500) : input.note;
  const { data, error: endError } = await supabase.rpc("admin_set_manual_plan", {
    p_user_id: input.user_id,
    p_plan: "free",
    p_days: null as unknown as number,
    p_grant_credits: false,
    p_note: note,
  });
  if (endError) {
    if (endError.code === "P0002") throw errors.notFound("This user no longer exists.");
    throw endError;
  }
  return { plan_after: (data as { plan_after: string }).plan_after, cancelled: cancelled.length };
}));
