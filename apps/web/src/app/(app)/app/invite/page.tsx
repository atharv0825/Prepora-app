import type { Metadata } from "next";
import { headers } from "next/headers";
import { MyReferral, referralLink, referralMessage } from "@prepora/shared/api/referral";
import { ShareLink } from "@/components/referral/share-link";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invite friends · Prepora", robots: { index: false } };

// M11.5-F1: the student's referral link and how it's going (get_my_referral makes the code on the
// first visit). Credits for both come after the friend finishes setting up and does a first scored
// practice (M11.5-B1).

const card = "flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card/40 p-6 backdrop-blur-md sm:p-8";

async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "prepora.site";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function InvitePage() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_referral");
  const parsed = error ? null : MyReferral.safeParse(data);
  if (!parsed?.success) {
    if (error) console.error("get_my_referral failed", error.code);
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
        <h1 className="text-h2">Invite friends</h1>
        <p className="text-muted-foreground">Your invite link couldn&apos;t be loaded just now. Please try again.</p>
      </div>
    );
  }
  const r = parsed.data;
  const link = referralLink(await origin(), r.code);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-h2">
          Invite friends, get <span className="text-accent-serif">credits</span>
        </h1>
        <p className="text-muted-foreground">
          {r.enabled
            ? `When a friend signs up with your link, finishes setting up and does their first scored practice, you get ${r.referrer_credits} credits and they get ${r.invitee_credits}. The credits last ${r.credit_days} days.`
            : "Invites are paused for now. Your link still works for sign-up, but no credits are given at the moment."}
        </p>
      </header>

      <section aria-labelledby="link-heading" className={card}>
        <h2 id="link-heading" className="text-h3">
          Your invite link
        </h2>
        <ShareLink link={link} message={referralMessage(link, r.invitee_credits)} />
      </section>

      <section aria-labelledby="stats-heading" className={card}>
        <h2 id="stats-heading" className="text-h3">
          So far
        </h2>
        <dl className="grid grid-cols-3 gap-3" data-testid="referral-stats">
          {[
            ["Friends joined", r.joined],
            ["Did a practice", r.rewarded],
            ["Credits earned", r.credits_earned],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1 rounded-2xl border border-border p-4">
              <dt className="text-sm text-muted-foreground">{k}</dt>
              <dd className="text-3xl font-light tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted-foreground">
          Only new accounts count, once each. Inviting yourself with another email address doesn&apos;t earn credits.
        </p>
      </section>
    </div>
  );
}
