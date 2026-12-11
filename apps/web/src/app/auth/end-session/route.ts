import { NextResponse, type NextRequest } from "next/server";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";

// M12-F2: the app found a session Supabase Auth no longer accepts (revoked, user deleted, or
// expired beyond refresh) while its token still looks valid to the middleware's check. Sending
// the student to /login alone would loop (/login → /app → /login). Clearing the auth cookies first
// makes both checks agree: signed out.

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Nothing to sign out of, or Auth unreachable: the cookies are cleared below anyway.
  }
  const response = NextResponse.redirect(new URL(routes.login, request.url));
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) response.cookies.delete(cookie.name);
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
