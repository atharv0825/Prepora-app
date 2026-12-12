import { redirect } from "next/navigation";
import { AccountMenu } from "@/components/account/account-menu";
import { UserAnalytics } from "@/components/account/user-analytics";
import { CreditChip } from "@/components/credits/credit-chip";
import { CreditsProvider } from "@/components/credits/credits-provider";
import { LeaveGuardProvider } from "@/components/leave-guard";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { Logo } from "@/components/layout/logo";
import { AppGlow } from "@/components/layout/app-glow";
import { AppMobileNav, AppNav } from "@/components/layout/app-nav";
import { MockBanner } from "@/components/mock/mock-banner";
import { UpgradeBanner } from "@/components/billing/upgrade-nudge";
import { AnnouncementBanner } from "@/components/layout/announcement-banner";
import { BetaWaitingScreen, MaintenanceScreen } from "@/components/layout/app-gate";
import { getAppConfig, getMyAppAccess } from "@/lib/app-config";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { routes } from "@/lib/routes";
import { themeScript } from "@/lib/theme";
import { getAccount, getCreditCosts, getMyCredits } from "@/lib/supabase/session";

// Signed-in shell (M1-F3): logo + account menu. src/middleware.ts already guards /app/*; this
// check is the second line of defence and loads the account for the menu.
// UserAnalytics identifies the user in PostHog and Sentry (M1-F4).
// CreditsProvider (M3-F2) holds the balance for the header chip and useCredits() below it.
// Dark mode: the inline script sets the theme before anything paints; ThemeProvider keeps it in
// sync with the account menu's Appearance choice (lib/theme.ts).
export default async function AppLayout({ children }: LayoutProps<"/app">) {
  // All at once: costs, config and access don't need the user, and credits shares getAccount's
  // cached Auth check, so a page waits for two database round trips here instead of three.
  const [account, credits, costs, config, access] = await Promise.all([getAccount(), getMyCredits(), getCreditCosts(), getAppConfig(), getMyAppAccess()]);
  if (!account) redirect(routes.endSession);
  // M11-A1: maintenance mode and beta mode keep students out (staff always get in).
  if (access?.maintenance) return <MaintenanceScreen message={access.message} />;
  if (access?.beta_waiting) return <BetaWaitingScreen />;

  return (
    <>
      {/* Sets dark mode before anything below paints. A fixed string from lib/theme.ts. */}
      <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      <ThemeProvider>
        <CreditsProvider initialCredits={credits} costs={costs}>
          <LeaveGuardProvider>
          {/* isolate: the background glow sits behind the page but above the body colour. */}
          <div className="relative isolate flex min-h-dvh flex-1 flex-col">
            <AppGlow />
            <UserAnalytics
              userId={account.user.id}
              person={{
                plan: account.profile?.plan ?? "free",
                country_code: account.profile?.country_code ?? undefined,
                // Onboarding answers (M2-F2), for segmenting by weakest skill / goal.
                weakest_skill: account.profile?.weakest_skill ?? undefined,
                target_band: account.profile?.target_band ?? undefined,
                exam_date: account.profile?.exam_date ?? undefined,
              }}
            />
            <AnnouncementBanner banner={config?.banner ?? null} />
            <header className="sticky top-0 z-40 border-b border-foreground/5 bg-background/80 backdrop-blur-xl">
              <div className="container-page flex h-16 items-center justify-between">
                <Logo />
                <AppNav />
                <div className="flex items-center gap-2 sm:gap-3">
                  <CreditChip />
                  <AccountMenu name={account.name} email={account.email} avatarUrl={account.avatarUrl} />
                  <AppMobileNav />
                </div>
              </div>
            </header>
            <MockBanner />
            {/* Free students: a way to the plans (closes together with the dashboard's card). */}
            {(account.profile?.plan ?? "free") === "free" && <UpgradeBanner />}
            <main id="main" className="container-page flex flex-1 flex-col py-10 sm:py-14">
              {children}
            </main>
            <InstallPrompt />
          </div>
          </LeaveGuardProvider>
        </CreditsProvider>
      </ThemeProvider>
    </>
  );
}
