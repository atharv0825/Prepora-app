// Promo codes contract (M11.5-C1, B2, F2, A1).
//
//   rpc redeem_promo_code(code)     → RedeemPromoResult   a credits code, in the app (Plans page)
//   admin: admin_list_promo_codes() → PromoCodeRow[]; admin_save_promo_code(PromoCodeInput) → id;
//          admin_set_promo_active(id, active)
// Discount codes (percent / fixed) are applied at checkout (M11.5-B3).
import { z } from "zod";

export const PROMO_CODE = /^[A-Z0-9][A-Z0-9-]{2,29}$/;
export const PromoKind = z.enum(["credits", "percent", "fixed"]);
export type PromoKind = z.infer<typeof PromoKind>;

export const PromoProblem = z.enum(["invalid", "paused", "not_started", "expired", "used_up", "already_used", "not_in_country", "checkout_only"]);
export type PromoProblem = z.infer<typeof PromoProblem>;

export const RedeemPromoResult = z.union([
  z.object({ status: z.literal("redeemed"), credits: z.number().int().positive(), expires_at: z.string() }),
  z.object({ status: PromoProblem }),
]);
export type RedeemPromoResult = z.infer<typeof RedeemPromoResult>;

/** What the student reads for each answer. */
export const PROMO_MESSAGES: Record<PromoProblem, string> = {
  invalid: "That code doesn't exist. Check the spelling.",
  paused: "That code isn't active right now.",
  not_started: "That code can't be used yet.",
  expired: "That code has expired.",
  used_up: "That code has been used up.",
  already_used: "You've already used that code.",
  not_in_country: "That code isn't available in your country.",
  checkout_only: "That's a discount code: enter it at checkout when you buy a plan or credits.",
};

// ── Checkout (M11.5-B3) ─────────────────────────────────────────────────────────────────────────
export const PromoQuote = z.union([
  z.object({
    status: z.literal("ok"),
    code: z.string(),
    price_id: z.string(),
    currency: z.string(),
    amount_minor: z.number().int(),
    discount_minor: z.number().int(),
    final_minor: z.number().int(),
    free: z.boolean(),
  }),
  z.object({ status: z.union([PromoProblem, z.literal("credits_code"), z.literal("not_for_product")]) }),
]);
export type PromoQuote = z.infer<typeof PromoQuote>;

/** Why a code can't be used at checkout, for the student. */
export const PROMO_CHECKOUT_MESSAGES: Record<Exclude<PromoQuote["status"], "ok">, string> = {
  ...PROMO_MESSAGES,
  checkout_only: PROMO_MESSAGES.checkout_only,
  credits_code: "That code gives credits: use it under \"Have a promo code?\" on this page.",
  not_for_product: "That code can't be used for this purchase. Discount codes work on exam packs and top-ups.",
};

/** A code as typed: upper case, or null when it can't be one. */
export function parsePromoCode(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toUpperCase();
  return PROMO_CODE.test(code) ? code : null;
}

// ── Admin ───────────────────────────────────────────────────────────────────────────────────────
const optionalInt = (min: number, max: number) => z.number().int().min(min).max(max).nullable().optional();

export const PromoCodeInput = z
  .object({
    id: z.uuid().optional(),
    code: z.string().trim().toUpperCase().regex(PROMO_CODE, "3–30 letters, digits or dashes"),
    description: z.string().trim().max(200).default(""),
    kind: PromoKind,
    credits: optionalInt(1, 10000),
    credit_days: optionalInt(1, 3650),
    percent_off: optionalInt(1, 100),
    amount_off_minor: optionalInt(1, 100_000_000),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
    product_kinds: z.array(z.enum(["subscription", "exam_pack", "topup"])).min(1).nullable().optional(),
    plan_ids: z.array(z.string()).min(1).nullable().optional(),
    countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).nullable().optional(),
    starts_at: z.string().nullable().optional(),
    ends_at: z.string().nullable().optional(),
    max_uses: optionalInt(1, 10_000_000),
    max_per_user: z.number().int().min(1).max(100).default(1),
    active: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    const need = (ok: boolean, path: string, message: string) => ok || ctx.addIssue({ code: "custom", path: [path], message });
    if (v.kind === "credits") {
      need(v.credits != null, "credits", "How many credits?");
      need(v.credit_days != null, "credit_days", "How many days do the credits last?");
    }
    if (v.kind === "percent") need(v.percent_off != null, "percent_off", "What percentage off?");
    if (v.kind === "fixed") {
      need(v.amount_off_minor != null, "amount_off_minor", "How much off?");
      need(v.currency != null, "currency", "In which currency?");
    }
    if (v.starts_at && v.ends_at) need(new Date(v.ends_at) > new Date(v.starts_at), "ends_at", "The end must be after the start.");
  });
export type PromoCodeInput = z.infer<typeof PromoCodeInput>;

/** Only the fields that belong to the kind are sent (the database checks the same). */
export function promoPayload(v: PromoCodeInput): Record<string, unknown> {
  return {
    ...v,
    credits: v.kind === "credits" ? v.credits : null,
    credit_days: v.kind === "credits" ? v.credit_days : null,
    percent_off: v.kind === "percent" ? v.percent_off : null,
    amount_off_minor: v.kind === "fixed" ? v.amount_off_minor : null,
    currency: v.kind === "fixed" ? v.currency : null,
    product_kinds: v.kind === "credits" ? null : (v.product_kinds ?? null),
    plan_ids: v.kind === "credits" ? null : (v.plan_ids ?? null),
  };
}

/** "25 credits for 30 days", "10% off", "₹100 off". */
export function promoSummary(p: { kind: PromoKind; credits?: number | null; credit_days?: number | null; percent_off?: number | null; amount_off_minor?: number | null; currency?: string | null }): string {
  if (p.kind === "credits") return `${p.credits} credits for ${p.credit_days} days`;
  if (p.kind === "percent") return `${p.percent_off}% off`;
  const amount = (p.amount_off_minor ?? 0) / 100;
  return `${new Intl.NumberFormat("en-IN", { style: "currency", currency: p.currency ?? "INR", minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount)} off`;
}
