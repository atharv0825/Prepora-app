"use client";

import { useState } from "react";
import { Button } from "@prepora/ui/components/button";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { invokeFunction } from "@/lib/supabase/functions";

const field = "rounded-xl border border-border bg-card px-4 py-3 text-base focus-visible:outline-2 focus-visible:outline-ring";

export function ReviewLoginForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const supabase = createClient();
    const { data, error: failed } = await invokeFunction<{ token_hash: string }>(supabase, "review-login", {
      body: { email: String(form.get("email")), password: String(form.get("password")) },
    });
    const signIn = data ? await supabase.auth.verifyOtp({ type: "magiclink", token_hash: data.token_hash }) : null;
    if (!signIn || signIn.error) {
      setPending(false);
      setError(failed?.code === "unauthorized" ? "Wrong email or password." : "Couldn't sign you in. Please try again.");
      return;
    }
    // A full load, so the server sees the new session cookies.
    window.location.assign(routes.app);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Email
        <input name="email" type="email" required autoComplete="username" className={field} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Password
        <input name="password" type="password" required autoComplete="current-password" className={field} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
