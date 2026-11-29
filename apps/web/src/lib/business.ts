// The business behind Prepora, shown on the Terms, Privacy, Refunds and Contact pages.
// TODO before submitting to Razorpay or going live: replace every value in [square brackets].
export const business = {
  legalName: "[Business or owner legal name]",
  address: "[Registered address, city, state, PIN, India]",
  supportEmail: "[support email address]",
  supportPhone: "[support phone number]",
  /** Courts named in the Terms. */
  jurisdiction: "[city], India",
} as const;

/** Refund window for a purchase whose credits haven't been used. */
export const REFUND_DAYS = 7;

/** The date shown as "Last updated" on the policy pages. */
export const POLICIES_UPDATED = "29 November 2026";
