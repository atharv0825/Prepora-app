import { type NextRequest, NextResponse } from "next/server";
import { parseReferralCode, REFERRAL_COOKIE, REFERRAL_COOKIE_DAYS } from "@prepora/shared/api/referral";
import { routes } from "@/lib/routes";

// M11.5-F1: a friend's referral link, prepora.site/r/<code>. Keeps the code in a cookie through
// Google sign-up (the auth callback claims it for a brand-new account), then opens the sign-up page
// with a note that they were invited. A code that can't be one just opens the home page.
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = parseReferralCode((await params).code);
  if (!code) return NextResponse.redirect(new URL(routes.home, request.url));
  const response = NextResponse.redirect(new URL(`${routes.signup}?invited=1`, request.url));
  response.cookies.set(REFERRAL_COOKIE, code, {
    path: "/",
    maxAge: REFERRAL_COOKIE_DAYS * 86_400,
    sameSite: "lax",
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
  });
  return response;
}
