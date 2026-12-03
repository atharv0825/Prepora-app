// M11-B3: the scheduled jobs' shared secret check.
import { sameSecret } from "./cleanup.ts";

const secret = "s".repeat(40);
const assert = (cond: boolean, msg: string) => {
  if (!cond) throw new Error(msg);
};

Deno.test("sameSecret: only the exact secret passes", () => {
  assert(sameSecret(secret, secret), "the right secret");
  assert(!sameSecret(secret.slice(1), secret), "shorter");
  assert(!sameSecret(secret + "x", secret), "longer");
  assert(!sameSecret("t" + secret.slice(1), secret), "one character different");
  assert(!sameSecret(null, secret), "no header");
  assert(!sameSecret("", secret), "empty header");
});

Deno.test("sameSecret: refuses everything while the secret isn't set or is too short", () => {
  assert(!sameSecret(secret, undefined), "not set");
  assert(!sameSecret("short", "short"), "under 32 characters");
});
