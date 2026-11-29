// POST /functions/v1/review-login. A password sign-in for ONE account: the one a payment provider
// (Razorpay) uses to check the checkout. Students sign in with Google only; Supabase's email
// provider stays off, so this opens no other way to sign in or sign up.
//
//   Secrets: REVIEW_LOGIN_EMAIL, REVIEW_LOGIN_PASSWORD (16+ characters; it is the only defence
//   against guessing). Either missing or too short → 404, the feature is off.
//
//   Right email and password → the account is created on first use (India, onboarded, so it sees
//   ₹ prices) and a one-time token_hash is returned; the browser turns it into a session with
//   auth.verifyOtp. Only accounts this function created (app_metadata.review_account) with role
//   'user' can be signed in to: pointing the secret at a real or admin account does nothing.
//
// config.toml: verify_jwt = false (the caller is signed out).

import { z } from "../_shared/deps.ts";
import { errors } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";

const Input = z.object({ email: z.string().max(254), password: z.string().max(200) }).strict();
const MIN_PASSWORD = 16;

/** Compares SHA-256 digests, so the time taken says nothing about the secret. */
async function same(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]!), 0) === 0;
}

Deno.serve(createHandler({ name: "review-login", auth: "none", input: Input }, async ({ input, admin }) => {
  const email = (Deno.env.get("REVIEW_LOGIN_EMAIL") ?? "").trim().toLowerCase();
  const password = Deno.env.get("REVIEW_LOGIN_PASSWORD") ?? "";
  if (!email || password.length < MIN_PASSWORD) throw errors.notFound();

  const [emailOk, passwordOk] = await Promise.all([same(input.email.trim().toLowerCase(), email), same(input.password, password)]);
  if (!emailOk || !passwordOk) throw errors.unauthorized("Wrong email or password");

  const db = admin();
  // Fails when the account already exists, which is the normal case after the first sign-in.
  const { error: createError } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: "Payment Reviewer" },
    app_metadata: { review_account: true },
  });

  const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError) throw createError ?? linkError;
  const user = link.user;
  if (user.app_metadata?.review_account !== true) throw errors.forbidden("This account can't be used for review sign-in");

  const { data: profile, error: profileError } = await db.from("profiles").select("role, test_type").eq("id", user.id).single();
  if (profileError) throw profileError;
  if (profile.role !== "user") throw errors.forbidden("This account can't be used for review sign-in");
  if (!profile.test_type) {
    const { error } = await db.from("profiles").update({ country_code: "IN", test_type: "academic", target_band: 7 }).eq("id", user.id);
    if (error) throw error;
  }

  return { token_hash: link.properties.hashed_token };
}));
