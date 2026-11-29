import type { Metadata } from "next";
import { ReviewLoginForm } from "@/components/auth/review-login-form";

// Password sign-in for the payment provider's test account (supabase/functions/review-login).
// Not linked from anywhere and not indexed; students use /login (Google).
export const metadata: Metadata = { title: "Reviewer sign-in · Prepora", robots: { index: false, follow: false } };

export default function ReviewLoginPage() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div className="flex flex-col gap-3 text-center">
        <h1 className="text-h2">Reviewer sign-in</h1>
        <p className="text-muted-foreground">For payment verification only. Everyone else signs in with Google.</p>
      </div>
      <ReviewLoginForm />
    </div>
  );
}
