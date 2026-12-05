"use server";

import { revalidatePath } from "next/cache";
import { routes } from "./routes";
import { createClient } from "./supabase/server";

// M10-F3: start or give up a full mock test (start_mock_test / abandon_mock_test, M10-B4).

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

export async function abandonMockTest(id: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("abandon_mock_test", { p_mock_test_id: id });
  if (error) console.error("abandon mock test failed", error.code, error.message);
  revalidatePath(routes.mock);
}
