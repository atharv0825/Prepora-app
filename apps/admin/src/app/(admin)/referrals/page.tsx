import type { Metadata } from "next";
import { UserPlus } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { ReferralRulesForm, ReverseReferralForm } from "@/components/promo-forms";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Referrals" };

// M11.5-A1: the referral rules, and the latest referrals with both emails. "Blocked" (the friend is
// the referrer's own mailbox) and "Capped" (over the monthly cap) are the abuse signals; a rewarded
// referral can be reversed (the unspent credits are taken back; audited).

type Ref = {
  id: string;
  code: string;
  status: "pending" | "rewarded" | "blocked" | "reversed";
  block_reason: string | null;
  capped: boolean;
  referrer_credits: number;
  invitee_credits: number;
  created_at: string;
  rewarded_at: string | null;
  referrer_email: string | null;
  invitee_email: string | null;
  referrer_total: number;
};

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default async function ReferralsPage() {
  const supabase = await createClient();
  const [{ data: rules }, { data, error }] = await Promise.all([
    supabase.from("referral_program").select("enabled, referrer_credits, invitee_credits, credit_days, monthly_cap").single(),
    supabase.rpc("admin_list_referrals", { p_limit: 200 }),
  ]);
  if (error || !rules) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">Referrals</h1>
        <p className="text-muted-foreground">{error?.code === "42501" ? "Only admins can see referrals." : "Referrals couldn't be loaded just now."}</p>
      </div>
    );
  }
  const refs = (data ?? []) as unknown as Ref[];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <UserPlus className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Referrals</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            A friend who signs up with a student&apos;s link earns both of them credits after the friend&apos;s first scored practice.
          </p>
        </div>
      </div>

      <section aria-labelledby="rules" className="flex flex-col gap-4 rounded-2xl border border-border p-5">
        <h2 id="rules" className="text-h3">
          Rules
        </h2>
        <ReferralRulesForm rules={rules} />
      </section>

      <section aria-labelledby="list" className="flex flex-col gap-3">
        <h2 id="list" className="text-h3">
          Latest referrals
        </h2>
        {refs.length === 0 ? (
          <p className="text-muted-foreground">No referrals yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-secondary/40 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Referrer</th>
                  <th className="px-4 py-3 font-medium">Friend</th>
                  <th className="px-4 py-3 font-medium">Joined</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Credits</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {refs.map((r) => (
                  <tr key={r.id} data-testid="referral-row">
                    <td className="px-4 py-3">
                      {r.referrer_email ?? "Deleted account"}
                      <span className="block text-xs text-muted-foreground">
                        {r.code} · {r.referrer_total} referral{r.referrer_total === 1 ? "" : "s"}
                      </span>
                    </td>
                    <td className="px-4 py-3">{r.invitee_email ?? "Deleted account"}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{when(r.created_at)}</td>
                    <td className="px-4 py-3">
                      <span className="flex flex-wrap gap-1">
                        <Badge variant={r.status === "blocked" || r.status === "reversed" ? "destructive" : "secondary"}>
                          {r.status === "blocked" ? (r.block_reason === "same_person" ? "Blocked: same person" : "Blocked: program off") : r.status[0]!.toUpperCase() + r.status.slice(1)}
                        </Badge>
                        {r.capped && <Badge variant="secondary">Capped</Badge>}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                      {r.referrer_credits} / {r.invitee_credits}
                    </td>
                    <td className="px-4 py-3">{r.status === "rewarded" && <ReverseReferralForm id={r.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
