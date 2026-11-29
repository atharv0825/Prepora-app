// The business behind Prepora, shown on the Terms, Privacy, Refunds and Contact pages.
// Everything here is public.
export const business = {
  legalName: "Atharv Babar",
  address: "Sangli, Maharashtra, India",
  supportEmail: "support@prepora.site",
  /** Courts named in the Terms. */
  jurisdiction: "Sangli, India",
} as const;

/** Refund window for a purchase whose credits haven't been used. */
export const REFUND_DAYS = 7;

/** The date shown as "Last updated" on the policy pages. */
export const POLICIES_UPDATED = "29 November 2026";
