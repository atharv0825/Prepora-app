// M11-B3: the shared secret check for scheduled jobs (pg_cron → pg_net → an Edge Function). No
// imports, so it's unit-tested as is.

/** Constant-time comparison of two strings (no early exit on the first different character). */
export function sameSecret(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 32) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
