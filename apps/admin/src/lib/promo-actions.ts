"use server";

import { revalidatePath } from "next/cache";
import { PromoCodeInput, promoPayload } from "@prepora/shared/api/promo";
import { createClient } from "@/lib/supabase/server";

// M11.5-A1: promo codes and referrals. Server Functions are public endpoints, so each one validates
// its input and calls an admin-only RPC with the admin's own session: the database checks
// is_admin(), applies the change and writes audit_log in one transaction.

export type PromoActionState = { ok: boolean; message: string; fieldErrors?: Record<string, string>; savedAt?: number };

function failure(context: string, error: { code?: string; message: string }): PromoActionState {
  console.error(`${context} failed`, error.code, error.message);
  if (error.code === "42501") return { ok: false, message: "Only admins can do this." };
  if (error.code === "23505") return { ok: false, message: "That code already exists.", fieldErrors: { code: "Already used by another code" } };
  if (error.code === "22023" || error.code === "23514") return { ok: false, message: `Not saved: ${error.message}.` };
  if (error.code === "P0002") return { ok: false, message: "Not found. Reload the page and try again." };
  return { ok: false, message: "Couldn't save. Please try again." };
}

// The Countries dropdown sends one value per ticked country; none ticked = everywhere.
const codes = (v: FormDataEntryValue[]) => {
  const items = [...new Set(v.map((s) => String(s).trim().toUpperCase()).filter(Boolean))];
  return items.length ? items : null;
};
const num = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? null : Number(v));
const date = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? null : new Date(String(v)).toISOString());

/** Form → the promo code, as admin_save_promo_code takes it. Exported for tests. */
export async function promoFromForm(form: FormData) {
  const kinds = form.getAll("product_kinds").map(String);
  const plans = form.getAll("plan_ids").map(String);
  const kind = String(form.get("kind") ?? "");
  const amount = num(form.get("amount_off"));
  return PromoCodeInput.safeParse({
    id: (form.get("id") as string) || undefined,
    code: String(form.get("code") ?? ""),
    description: String(form.get("description") ?? ""),
    kind,
    credits: num(form.get("credits")),
    credit_days: num(form.get("credit_days")),
    percent_off: num(form.get("percent_off")),
    amount_off_minor: amount === null ? null : Math.round(amount * 100),
    currency: kind === "fixed" ? String(form.get("currency") ?? "").toUpperCase() || null : null,
    product_kinds: kinds.length ? kinds : null,
    plan_ids: plans.length ? plans : null,
    countries: codes(form.getAll("countries")),
    starts_at: date(form.get("starts_at")),
    ends_at: date(form.get("ends_at")),
    max_uses: num(form.get("max_uses")),
    max_per_user: num(form.get("max_per_user")) ?? 1,
    active: form.get("active") === "on",
  });
}

export async function savePromoCode(_prev: PromoActionState, form: FormData): Promise<PromoActionState> {
  const parsed = await promoFromForm(form);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    return { ok: false, message: "Check the highlighted fields.", fieldErrors };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_promo_code", { p: promoPayload(parsed.data) as never });
  if (error) return failure("admin_save_promo_code", error);
  revalidatePath("/promo-codes");
  return { ok: true, message: `${parsed.data.code} saved.`, savedAt: Date.now() };
}

export async function setPromoActive(id: string, active: boolean): Promise<PromoActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_promo_active", { p_id: id, p_active: active });
  if (error) return failure("admin_set_promo_active", error);
  revalidatePath("/promo-codes");
  return { ok: true, message: active ? "Code resumed." : "Code paused." };
}

export async function updateReferralProgram(_prev: PromoActionState, form: FormData): Promise<PromoActionState> {
  const n = (k: string, min: number, max: number) => {
    const v = Number(form.get(k));
    return Number.isInteger(v) && v >= min && v <= max ? v : null;
  };
  const p = {
    enabled: form.get("enabled") === "on",
    referrer_credits: n("referrer_credits", 0, 1000),
    invitee_credits: n("invitee_credits", 0, 1000),
    credit_days: n("credit_days", 1, 3650),
    monthly_cap: n("monthly_cap", 0, 1000),
  };
  const bad = Object.entries(p).filter(([, v]) => v === null).map(([k]) => k);
  if (bad.length) return { ok: false, message: "Check the highlighted fields.", fieldErrors: Object.fromEntries(bad.map((k) => [k, "A whole number in range"])) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_referral_program", { p });
  if (error) return failure("admin_update_referral_program", error);
  revalidatePath("/referrals");
  return { ok: true, message: "Referral rules saved.", savedAt: Date.now() };
}

export async function reverseReferral(_prev: PromoActionState, form: FormData): Promise<PromoActionState> {
  const id = String(form.get("id") ?? "");
  const note = String(form.get("note") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/.test(id)) return { ok: false, message: "Invalid request." };
  if (note.length < 3) return { ok: false, message: "Add a short note: why is it reversed?", fieldErrors: { note: "Required" } };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_reverse_referral", { p_id: id, p_note: note });
  if (error) return failure("admin_reverse_referral", error);
  const r = data as { status: string; credits_taken_back?: number };
  revalidatePath("/referrals");
  if (r.status !== "reversed") return { ok: false, message: "Only a rewarded referral can be reversed." };
  return { ok: true, message: `Reversed: ${r.credits_taken_back ?? 0} unspent credits taken back.`, savedAt: Date.now() };
}
