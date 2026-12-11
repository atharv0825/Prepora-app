"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { revalidatePath } from "next/cache";
import { inviteEmail, isEmail, parseEmailList } from "@/lib/invite-email";
import { createClient } from "@/lib/supabase/server";

// M12-A1: beta invites. A Server Function is a public endpoint, so it checks its input; the
// database checks the admin (admin_invite_waitlist / admin_record_invite_email: is_admin()).
// Inviting sets waitlist.invited_at first (that's what lets them in), then the email goes out
// through Cloudflare Email Sending (the EMAIL binding, hello@prepora.site only) and its outcome
// is recorded with an audit entry. A failed email leaves the invite in place: press Resend.

export type InviteRequest =
  | { kind: "ids"; ids: number[] }
  | { kind: "next"; count: number; country: string | null }
  | { kind: "emails"; text: string }
  | { kind: "resend"; id: number };

export type InviteResult =
  | { ok: true; invited: number; emailed: number; failed: { email: string; error: string }[] }
  | { ok: false; message: string };

const MAX = 200;

function emailSender(): SendEmail | null {
  try {
    return (getCloudflareContext().env as CloudflareEnv).EMAIL ?? null;
  } catch {
    return null; // next dev / next start: no Cloudflare context, no sender
  }
}

function webUrl(): string {
  try {
    return (getCloudflareContext().env as CloudflareEnv).WEB_URL;
  } catch {
    return "http://localhost:3000"; // next dev / next start: no Cloudflare context
  }
}

const errorText = (err: unknown) => {
  const code = err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : null;
  const message = err instanceof Error ? err.message : String(err);
  return (code ? `${code}: ${message}` : message).slice(0, 300);
};

export async function inviteToBeta(request: InviteRequest): Promise<InviteResult> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, message: "Your session has ended. Sign in again." };

  let ids: number[] = [];
  let emails: string[] = [];
  let resend = false;
  switch (request?.kind) {
    case "ids":
      ids = Array.isArray(request.ids) ? request.ids.filter((n) => Number.isSafeInteger(n) && n > 0) : [];
      break;
    case "resend":
      if (!Number.isSafeInteger(request.id) || request.id <= 0) return { ok: false, message: "Invalid request." };
      ids = [request.id];
      resend = true;
      break;
    case "emails": {
      emails = parseEmailList(typeof request.text === "string" ? request.text : "");
      const bad = emails.filter((e) => !isEmail(e));
      if (bad.length) return { ok: false, message: `Not an email address: ${bad.slice(0, 3).join(", ")}` };
      break;
    }
    case "next": {
      const count = Number.isSafeInteger(request.count) ? Math.min(Math.max(request.count, 1), MAX) : 20;
      const country = typeof request.country === "string" && /^[A-Z]{2}$/.test(request.country) ? request.country : null;
      // Oldest first, not invited yet (RLS: admins read the waitlist).
      let q = supabase.from("waitlist").select("id").is("invited_at", null).order("created_at").order("id").limit(count);
      if (country) q = q.eq("country_code", country);
      const { data, error } = await q;
      if (error) return { ok: false, message: "Couldn't read the waitlist. Please try again." };
      ids = (data ?? []).map((r) => r.id);
      break;
    }
    default:
      return { ok: false, message: "Invalid request." };
  }
  if (ids.length + emails.length === 0) return { ok: false, message: "Nobody to invite." };
  if (ids.length + emails.length > MAX) return { ok: false, message: `At most ${MAX} at a time.` };

  const { data: rows, error } = await supabase.rpc("admin_invite_waitlist", { p_ids: ids, p_emails: emails, p_resend: resend });
  if (error) {
    console.error("admin_invite_waitlist failed", error.code, error.message);
    return { ok: false, message: error.code === "42501" ? "Only admins can send invites." : error.code === "22023" ? error.message : "Couldn't save the invites. Please try again." };
  }

  const sender = emailSender();
  const site = webUrl();
  const failed: { email: string; error: string }[] = [];
  let emailed = 0;
  // One at a time: a beta group is small, and the sender has rate limits.
  for (const row of rows ?? []) {
    let problem: string | null = null;
    if (!sender) problem = "Email sending isn't available here (no EMAIL binding).";
    else {
      try {
        await sender.send(inviteEmail(row.email, site));
      } catch (err) {
        problem = errorText(err);
      }
    }
    if (problem) failed.push({ email: row.email, error: problem });
    else emailed++;
    const { error: recordError } = await supabase.rpc("admin_record_invite_email", { p_id: row.id, p_newly: row.newly_invited, p_error: problem ?? undefined });
    if (recordError) console.error("admin_record_invite_email failed", recordError.code, recordError.message);
  }

  revalidatePath("/waitlist");
  return { ok: true, invited: (rows ?? []).filter((r) => r.newly_invited).length, emailed, failed };
}
