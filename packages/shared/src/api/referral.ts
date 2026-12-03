// Referrals contract (M11.5-C1, B1, F1).
//
//   rpc get_my_referral()     → MyReferral         the student's code (made on first call), the rules, their counts
//   rpc claim_referral(code)  → ClaimReferralResult called by the sign-in callback for a brand-new account
//   GET /r/<code>             web: keeps the code in a cookie through Google sign-up, then /signup?invited=1
import { z } from "zod";

/** 8 characters without 0, O, 1 or I (same as the database check). */
export const REFERRAL_CODE = /^[A-HJ-NP-Z2-9]{8}$/;

/** The cookie that carries a referral code through sign-up. */
export const REFERRAL_COOKIE = "prepora_ref";
export const REFERRAL_COOKIE_DAYS = 7;

export const MyReferral = z.object({
  code: z.string().regex(REFERRAL_CODE),
  enabled: z.boolean(),
  referrer_credits: z.number().int().min(0),
  invitee_credits: z.number().int().min(0),
  credit_days: z.number().int().min(1),
  /** Friends who signed up with the code (blocked ones aren't counted). */
  joined: z.number().int().min(0),
  /** Of those, the ones who did their first scored practice (both sides got credits). */
  rewarded: z.number().int().min(0),
  credits_earned: z.number().int().min(0),
});
export type MyReferral = z.infer<typeof MyReferral>;

export const ClaimReferralResult = z.object({
  status: z.enum(["pending", "blocked", "invalid", "self", "not_new", "already"]),
});
export type ClaimReferralResult = z.infer<typeof ClaimReferralResult>;

/** A code from a URL or what someone typed: upper case, or null when it can't be one. */
export function parseReferralCode(raw: string | null | undefined): string | null {
  const code = (raw ?? "").trim().toUpperCase();
  return REFERRAL_CODE.test(code) ? code : null;
}

/** The link a student shares. */
export const referralLink = (origin: string, code: string) => `${origin.replace(/\/+$/, "")}/r/${code}`;

/** The message for WhatsApp and the share sheet. */
export function referralMessage(link: string, inviteeCredits: number): string {
  return `I'm preparing for IELTS with Prepora: AI band scores for Speaking, Writing, Reading and Listening. Sign up with my link and get ${inviteeCredits} free credits after your first practice: ${link}`;
}
