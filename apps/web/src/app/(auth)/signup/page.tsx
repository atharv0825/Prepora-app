import type { Metadata } from "next";
import Link from "next/link";
import { AuthPanel } from "@/components/auth/auth-panel";
import { nextPath } from "@/lib/auth";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Create your account · Prepora",
  description: "Start practising IELTS with AI feedback. Sign up free with Google.",
};

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const params = await searchParams;
  const next = nextPath(params.next);
  // Signed-in visitors never reach this page: src/middleware.ts sends them on (M1-F2).

  const error = typeof params.error === "string" ? params.error : null;
  // M11.5-F1: came through a friend's referral link (/r/<code>).
  const invited = params.invited === "1";
  const loginHref = next === routes.app ? routes.login : `${routes.login}?next=${encodeURIComponent(next)}`;

  return (
    <AuthPanel
      title={
        <>
          Start practising <span className="text-accent-serif">free</span>
        </>
      }
      description={
        invited
          ? "A friend invited you. Create your account with Google, finish setting up and do your first practice: you both get free credits."
          : "Create your Prepora account with Google. No password to remember."
      }
      next={next}
      error={error}
      footer={
        <>
          Already have an account?{" "}
          <Link href={loginHref} className="font-medium text-foreground underline underline-offset-4">
            Log in
          </Link>
        </>
      }
    >
      <p className="text-center text-xs text-muted-foreground">
        By continuing you agree to our{" "}
        <Link href={routes.terms} className="underline underline-offset-4">
          Terms
        </Link>{" "}
        and{" "}
        <Link href={routes.privacy} className="underline underline-offset-4">
          Privacy Policy
        </Link>
        .
      </p>
    </AuthPanel>
  );
}
