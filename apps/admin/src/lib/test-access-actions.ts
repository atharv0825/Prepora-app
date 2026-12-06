"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

// Which tests each plan opens, by number (migration 20270110090000): Free tests 1..free_tests,
// Gold 1..gold_tests (empty = all), Platinum all. Admins only (admin_set_test_access checks and
// audits); the tests' plans are worked out again in the same transaction.

export type AccessState = { ok: boolean; message: string; fieldErrors?: Record<string, string> };

const count = z.coerce.number({ error: "Enter a number" }).int("Enter a whole number").min(0, "0 or more").max(10000, "10000 at most");
const Limits = z
  .object({
    module: z.enum(["reading", "listening"]),
    free_tests: count,
    // Empty: Gold opens every test.
    gold_tests: z.preprocess((v) => (v === "" || v == null ? null : v), count.nullable()),
  })
  .refine((l) => l.gold_tests === null || l.gold_tests >= l.free_tests, { message: "Gold should open at least as many tests as Free", path: ["gold_tests"] });

export async function saveTestAccess(_prev: AccessState, form: FormData): Promise<AccessState> {
  const parsed = Limits.safeParse({ module: form.get("module"), free_tests: form.get("free_tests"), gold_tests: form.get("gold_tests") });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0] ?? "form")] ??= i.message;
    return { ok: false, message: "Check the highlighted fields.", fieldErrors };
  }
  const { module, free_tests, gold_tests } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_test_access", { p_module: module, p_free_tests: free_tests, p_gold_tests: gold_tests as number });
  if (error) {
    console.error("admin_set_test_access failed", error.code, error.message);
    return { ok: false, message: error.code === "42501" ? "Only admins can change this." : "Couldn't save. Please try again." };
  }
  revalidatePath(`/${module}`);
  return { ok: true, message: "Saved. Each test's plan follows the new limits." };
}
