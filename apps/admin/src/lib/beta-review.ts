// M12-A2: the beta review page's data (admin_beta_review) and the small sums it shows.

export type BetaFunnel = {
  invited: number;
  signed_up: number;
  onboarded: number;
  first_test: number;
  first_ai_result: number;
  paid: number;
};

export type ResultKind = "writing_submission" | "speaking_response" | "speaking_session";

export type BetaReview = {
  days: number;
  since: string;
  funnel: BetaFunnel;
  accuracy: { kind: ResultKind; up: number; down: number }[];
  thumbs_down: {
    id: string;
    kind: ResultKind;
    target_id: string;
    band_shown: number | null;
    reason: "too_high" | "too_low" | "unhelpful" | null;
    note: string | null;
    user_id: string;
    updated_at: string;
  }[];
  notes: { id: string; note: string; page: string | null; screenshot_path: string | null; user_id: string; created_at: string }[];
  ai: { cost_usd: number; credits: number; calls: number; students: number; cost_per_student: number | null; cost_per_credit: number | null };
  revenue: { currency: string; paid_minor: number; payments: number; refunded_minor: number; refunds: number }[];
};

export const PERIODS = [
  { days: 7, label: "Last 7 days" },
  { days: 14, label: "Last 14 days" },
  { days: 30, label: "Last 30 days" },
  { days: 3650, label: "Since launch" },
] as const;

/** ?days= → one of PERIODS (7 when missing or unknown). */
export function periodDays(value: unknown): number {
  const n = Number(value);
  return PERIODS.some((p) => p.days === n) ? n : 7;
}

export const FUNNEL_STEPS: { key: keyof BetaFunnel; label: string }[] = [
  { key: "invited", label: "Invited" },
  { key: "signed_up", label: "Signed up" },
  { key: "onboarded", label: "Onboarded" },
  { key: "first_test", label: "First test" },
  { key: "first_ai_result", label: "First AI result" },
  { key: "paid", label: "Paid" },
];

/** Whole percent of `part` in `whole`, or null when there's nothing to divide by. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/**
 * Each funnel step with its share of the step before (the conversion to watch). "Signed up" is
 * compared with "Invited" only when there were invites; people can also sign up without one.
 */
export function funnelRows(f: BetaFunnel) {
  return FUNNEL_STEPS.map((step, i) => {
    const prev = i > 0 ? f[FUNNEL_STEPS[i - 1]!.key] : null;
    return { ...step, count: f[step.key], ofPrevious: prev === null ? null : percent(f[step.key], prev) };
  });
}

export const KIND_LABEL: Record<ResultKind, string> = {
  writing_submission: "Writing",
  speaking_response: "Speaking part",
  speaking_session: "Speaking test",
};

export const REASON_LABEL: Record<string, string> = { too_high: "Too high", too_low: "Too low", unhelpful: "Feedback was unhelpful" };
