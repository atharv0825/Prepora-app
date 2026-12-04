import { Logo } from "@/components/layout/logo";
import { signOut } from "@/lib/account-actions";

// M11-A1: what a student sees instead of the app while maintenance mode is on, or while beta mode
// keeps a new account waiting for its invite. Staff never see these (get_my_app_access).

function Screen({ title, children, testId }: { title: React.ReactNode; children: React.ReactNode; testId: string }) {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center" data-testid={testId}>
      <Logo />
      <h1 className="text-h1 max-w-xl">{title}</h1>
      <div className="max-w-md text-muted-foreground">{children}</div>
      <form action={signOut}>
        <button type="submit" className="cursor-pointer text-sm font-medium underline underline-offset-4">
          Log out
        </button>
      </form>
    </main>
  );
}

export function MaintenanceScreen({ message }: { message: string }) {
  return (
    <Screen title={<>We&apos;ll be right <span className="text-accent-serif">back</span></>} testId="maintenance">
      <p>{message || "Prepora is down for a short update. Your progress is saved; please come back in a little while."}</p>
    </Screen>
  );
}

export function BetaWaitingScreen() {
  return (
    <Screen title={<>You&apos;re on the <span className="text-accent-serif">list</span></>} testId="beta-waiting">
      <p>Prepora is in a private beta right now. We&apos;ll email you an invite as soon as a place opens up; your account is ready for it.</p>
    </Screen>
  );
}
