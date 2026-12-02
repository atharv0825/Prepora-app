import type { Metadata } from "next";
import { STREAK_CALENDAR_DAYS } from "@prepora/shared/api/streak";
import { LifetimeProgress } from "@/components/account/lifetime-progress";
import { ProfileCard } from "@/components/account/profile-card";
import { ProfileStreak } from "@/components/account/profile-streak";
import { SubscriptionSettings } from "@/components/billing/subscription-settings";
import { fetchMySubscription, fetchPricing } from "@/lib/billing";
import { getAccount, getMyDashboard, getMyStreak } from "@/lib/supabase/session";
import "@/components/account/profile.css";

export const metadata: Metadata = { title: "Profile · Prepora", robots: { index: false } };

// Profile page (M1-F3). Three cards side by side: who you are; practice streak with a 12-week
// calendar (M8.5-F2); lifetime progress per module. Below them, the subscription (M9-F3: change
// plan, Paddle billing portal; routes.subscription links here).
export default async function ProfilePage() {
  const [account, streak, stats] = await Promise.all([getAccount(), getMyStreak(STREAK_CALENDAR_DAYS), getMyDashboard()]);
  if (!account) return null; // the layout redirects first
  const [subscription, pricing] = await Promise.all([fetchMySubscription(), fetchPricing(account.profile?.country_code)]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 pb-12">
      <h1 className="text-h2">Your profile</h1>

      <div className="pf-grid">
        <ProfileCard name={account.name} email={account.email} avatarUrl={account.avatarUrl} canEdit={Boolean(account.profile)} />

        <ProfileStreak streak={streak} />
        <LifetimeProgress stats={stats} />
      </div>

      <SubscriptionSettings plan={account.profile?.plan ?? "free"} subscription={subscription} monthly={pricing?.subscriptions ?? []} packs={pricing?.exam_packs ?? []} />
    </div>
  );
}
