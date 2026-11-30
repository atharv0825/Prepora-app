import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@prepora/ui/components/button";
import { LiveExaminer } from "@/components/speaking/live-examiner";
import { routes } from "@/lib/routes";
import { getAccount, getCreditCosts } from "@/lib/supabase/session";

export const metadata: Metadata = { title: "Voice examiner · Speaking · Prepora", robots: { index: false } };

// M10-F2: the full Speaking test with the real AI voice examiner. Platinum only (the premium_voice
// flag; examiner-live checks it again). Others see what it is and how to get it.
export default async function LiveExaminerPage() {
  const account = await getAccount();
  if (!account) return null;
  const platinum = account.profile?.plan === "platinum";
  const costs = await getCreditCosts();
  const credits = ["premium_voice", "speaking_p1", "speaking_p2", "speaking_p3"].reduce((sum, k) => sum + (costs?.[k]?.credits ?? 0), 0);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-16">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">Speaking test with the voice examiner</h1>
        <p className="text-muted-foreground">
          A real conversation with an AI examiner: it speaks, listens and follows up, from Part 1 to Part 3.
          {platinum && credits > 0 && ` A full test with its scoring uses ${credits} credits.`}
        </p>
      </div>
      {platinum ? (
        <LiveExaminer userId={account.user.id} />
      ) : (
        <section className="flex flex-col gap-3 rounded-3xl border border-foreground/5 bg-card p-6" data-testid="live-upgrade">
          <p>The real AI voice examiner is part of Platinum. On your plan, practise each part with the examiner reading the questions aloud.</p>
          <div className="flex flex-wrap gap-2">
            <Link href={routes.upgrade} className={buttonVariants()}>
              See Platinum
            </Link>
            <Link href={routes.speaking} className={buttonVariants({ variant: "outline" })}>
              Practise by part
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
