import type { Metadata } from "next";
import { LiveVoiceUsage } from "@prepora/shared/api/examiner-live";
import { MockSets } from "@prepora/shared/api/mock-test";
import { AllowanceList, BalanceCard, BucketList, CreditsUnavailable, HistoryList } from "@/components/credits/credits-usage";
import { fetchLedger, historyRows, liveExtraMinutes, liveSessionMinutes } from "@/lib/credits";
import { validTimeZone } from "@/lib/onboarding";
import { createClient } from "@/lib/supabase/server";
import { getAccount, getCreditCosts, getMyCredits } from "@/lib/supabase/session";
import "@/components/credits/credits-page.css";

export const metadata: Metadata = { title: "Credits & usage · Prepora", robots: { index: false } };

// "Credits & usage" (M3-F1): balance and today's limit, credits by bucket with expiry, monthly
// test allowances (and Platinum live voice minutes) and the history from credit_ledger. All read through RLS (the user's own rows)
// and get_my_credits (M3-B5). The layout checks the session.
// Three cards in a row with the history below; a long history scrolls inside its card.
export default async function CreditsPage() {
  const account = await getAccount();
  if (!account) return null; // the layout redirects first
  const timeZone = validTimeZone(account.profile?.timezone);
  const supabase = await createClient();
  const [credits, costs, ledger, liveData, liveSessions, mockData] = await Promise.all([
    getMyCredits(),
    getCreditCosts(),
    fetchLedger(supabase),
    // Platinum: this month's live voice examiner minutes (a meter with the test allowances).
    account.profile?.plan === "platinum" ? supabase.rpc("get_my_live_voice").then((r) => r.data) : Promise.resolve(null),
    // Live voice examiner sessions, so their history rows say how many minutes they ran.
    supabase
      .from("speaking_sessions")
      .select("live_reservation_id, live_started_at, live_ended_at, live_max_seconds, live_extra")
      .not("live_reservation_id", "is", null)
      .order("live_started_at", { ascending: false })
      .limit(100)
      .then((r) => r.data ?? []),
    // Mock tests built in the admin panel: how many of the student's are taken.
    supabase.rpc("get_my_mock_sets").then((r) => r.data),
  ]);
  const sets = MockSets.safeParse(mockData).data?.filter((s) => s.open) ?? null;
  const mockTaken = sets ? { taken: sets.filter((s) => s.mine?.status === "completed").length, total: sets.length } : null;
  const live = LiveVoiceUsage.safeParse(liveData).data ?? null;

  return (
    <div className="cu-page">
      <div className="cu-head">
        <h1 className="text-h2">Credits &amp; usage</h1>
      </div>

      {credits ? (
        <>
          <div className="cu-row">
            <BalanceCard credits={credits} />
            <BucketList credits={credits} timeZone={timeZone} />
            <AllowanceList credits={credits} live={live} extraMinutes={liveExtraMinutes(liveSessions, credits.period_start)} mockTaken={mockTaken} />
          </div>
          <HistoryList rows={ledger ? historyRows(ledger, costs, liveSessionMinutes(liveSessions)) : []} timeZone={timeZone} />
        </>
      ) : (
        <CreditsUnavailable />
      )}
    </div>
  );
}
