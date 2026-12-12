// M12-A1: the beta invite email. Pure (no I/O) so it can be tested; sent by invite-actions.ts
// through Cloudflare Email Sending from hello@prepora.site.

export const INVITE_FROM = { email: "hello@prepora.site", name: "Prepora" } as const;

export const INVITE_SUBJECT = "You're invited to the Prepora beta";

/** Comma, space, semicolon or newline separated → unique lower-case addresses (no validation). */
export function parseEmailList(input: string): string[] {
  const seen = new Set<string>();
  for (const part of input.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    if (email) seen.add(email);
  }
  return [...seen];
}

export function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The sign-in link: the site's /login (Google sign-in, the only way in). */
export function inviteLink(webUrl: string): string {
  return `${webUrl.replace(/\/+$/, "")}/login?invite=1`;
}

export function inviteEmail(to: string, webUrl: string) {
  const link = inviteLink(webUrl);
  const text = [
    "Hi,",
    "",
    "Your place in the Prepora beta is ready. Prepora helps you prepare for IELTS with full practice tests and instant AI feedback on your Writing and Speaking.",
    "",
    `Sign in with Google using this email address (${to}):`,
    link,
    "",
    "It's a beta, so things may break. If something feels wrong, use \"Send feedback\" in the account menu or just reply to this email.",
    "",
    "Good luck with your preparation,",
    "The Prepora team",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px;">
      <tr><td>
        <p style="margin:0 0 16px;font-size:22px;font-weight:700;">You're in.</p>
        <p style="margin:0 0 16px;font-size:16px;line-height:1.5;">Your place in the Prepora beta is ready. Prepora helps you prepare for IELTS with full practice tests and instant AI feedback on your Writing and Speaking.</p>
        <p style="margin:0 0 24px;font-size:16px;line-height:1.5;">Sign in with Google using this email address (<strong>${escapeHtml(to)}</strong>).</p>
        <p style="margin:0 0 24px;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px;">Sign in to Prepora</a></p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#4b5563;">It's a beta, so things may break. If something feels wrong, use "Send feedback" in the account menu or just reply to this email.</p>
        <p style="margin:0;font-size:14px;color:#4b5563;">Good luck with your preparation,<br />The Prepora team</p>
      </td></tr>
    </table>
  </body>
</html>`;

  return { to, from: INVITE_FROM, replyTo: INVITE_FROM.email, subject: INVITE_SUBJECT, text, html };
}
