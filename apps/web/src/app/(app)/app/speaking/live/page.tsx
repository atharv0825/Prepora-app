import type { Metadata } from "next";
import { LiveExaminer } from "@/components/speaking/live-examiner";
import { LiveSplashReveal } from "@/components/speaking/live-examiner-launch";
import { LiveLocked } from "@/components/speaking/live-locked";
import { LiveVoiceUsage } from "@prepora/shared/api/examiner-live";
import { getAccount, getCreditCosts } from "@/lib/supabase/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Voice examiner · Speaking · Prepora", robots: { index: false } };

// M10-F2: the full Speaking test with the real AI voice examiner. Platinum only (the premium_voice
// flag; examiner-live checks it again). Free and Gold see the start screen blurred behind a
// "part of Platinum" card that opens the plans page.
export default async function LiveExaminerPage() {
  const account = await getAccount();
  if (!account) return null;
  const plan = account.profile?.plan ?? "free";
  const costs = await getCreditCosts();
  // Scoring the three parts; the voice examiner itself is charged by time (shown on the start screen).
  const credits = ["speaking_p1", "speaking_p2", "speaking_p3"].reduce((sum, k) => sum + (costs?.[k]?.credits ?? 0), 0);
  // This month's live minutes (plans.limits.live_voice_minutes), for the start screen.
  let usage: LiveVoiceUsage | null = null;
  if (plan === "platinum") {
    const supabase = await createClient();
    const { data } = await supabase.rpc("get_my_live_voice");
    const parsed = LiveVoiceUsage.safeParse(data);
    usage = parsed.success ? parsed.data : null;
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 pb-16">
      <LiveSplashReveal />
      {plan === "platinum" ? <LiveExaminer userId={account.user.id} credits={credits} usage={usage} /> : <LiveLocked />}
    </div>
  );
}
