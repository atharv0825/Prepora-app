"use client";

import { useSyncExternalStore } from "react";

// Whether this browser holds a Supabase session cookie (sb-<ref>-auth-token, maybe split into
// .0/.1 chunks). @supabase/ssr keeps it readable by scripts, so the public header can show
// "Dashboard" without loading the Supabase client. It's a hint, not a check: if the session has
// expired, /app sends the person to the login page as usual.
const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/;

const subscribe = () => () => {};
const readCookie = () => SESSION_COOKIE.test(document.cookie);
// The server renders the signed-out header; the browser switches after hydration.
const onServer = () => false;

export function useSignedIn(): boolean {
  return useSyncExternalStore(subscribe, readCookie, onServer);
}
