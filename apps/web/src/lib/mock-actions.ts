"use server";

import { revalidatePath } from "next/cache";
import { StartMockSetResult } from "@prepora/shared/api/mock-test";
import { routes } from "./routes";
import { createClient } from "./supabase/server";

// M10-F3: start or give up a full mock test (start_mock_set / abandon_mock_test). Mock tests are
// built in the admin panel (mock_test_sets); start_mock_test is the old free-form start.

export async function startMockTest(testType: "academic" | "general"): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_mock_test", { p_test_type: testType });
  if (error) {
    console.error("start mock test failed", error.code, error.message);
    return { ok: false, message: "Couldn't start the mock test. Please try again." };
  }
  const result = data as { ok: boolean; code?: string; used?: number; limit?: number };
  if (!result.ok) {
    if (result.code === "allowance_exceeded") {
      return {
        ok: false,
        message: result.limit ? `You've used this week's ${result.limit} mock tests. New ones on Monday.` : "Full mock tests are part of Gold and Platinum.",
      };
    }
    if (result.code === "conflict") return { ok: true, message: "You already have a mock test in progress." };
    return { ok: false, message: "Couldn't start the mock test. Please try again." };
  }
  revalidatePath(routes.mock);
  return { ok: true, message: "Your mock test has started." };
}

/** Start one of the admin-built mock tests (once each; the plan it needs; one at a time). */
export async function startMockSet(setId: string): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_mock_set", { p_set_id: setId });
  const result = StartMockSetResult.safeParse(data);
  if (error || !result.success) {
    console.error("start mock set failed", error?.code, error?.message);
    return { ok: false, message: "Couldn't start the mock test. Please try again." };
  }
  revalidatePath(routes.mock);
  const r = result.data;
  if (r.ok) return { ok: true, message: "Your mock test has started." };
  if (r.code === "plan_required") return { ok: false, message: r.plan === "platinum" ? "This mock test is part of Platinum." : "Mock tests are part of Gold and Platinum." };
  if (r.code === "conflict") return { ok: false, message: "Finish or give up the mock test you're taking first." };
  return { ok: false, message: "You've taken this mock test already." };
}

export async function abandonMockTest(id: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("abandon_mock_test", { p_mock_test_id: id });
  if (error) console.error("abandon mock test failed", error.code, error.message);
  revalidatePath(routes.mock);
}
