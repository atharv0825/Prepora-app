// Unit tests for planOpens (2026-12). Run (Deno 2, from supabase/functions): deno test --frozen _shared/
import { planOpens } from "./plan_access.ts";

function assertEquals(actual: unknown, expected: unknown, msg = "") {
  if (actual !== expected) throw new Error(`${msg}\n  actual:   ${actual}\n  expected: ${expected}`);
}

Deno.test("planOpens: Free < Gold < Platinum", () => {
  assertEquals(planOpens("free", "free"), true, "free/free");
  assertEquals(planOpens("free", "gold"), false, "free/gold");
  assertEquals(planOpens("gold", "gold"), true, "gold/gold");
  assertEquals(planOpens("gold", "platinum"), false, "gold/platinum");
  assertEquals(planOpens("platinum", "platinum"), true, "platinum/platinum");
  assertEquals(planOpens(null, "free"), true, "none/free");
  assertEquals(planOpens(undefined, "gold"), false, "none/gold");
});
