"use server";

import { RateResultInput, SavedRating, SendFeedbackInput } from "@prepora/shared/api/result-feedback";
import { createClient } from "@/lib/supabase/server";

// M12-F3 Server Functions. The database functions check the session and that the result is the
// caller's own; these only validate the input and turn errors into plain words.

export type RateResult = { ok: true; saved: SavedRating } | { ok: false; message: string };

export async function rateResult(input: unknown): Promise<RateResult> {
  const parsed = RateResultInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "That answer couldn't be saved." };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rate_result", {
    p_kind: v.kind,
    p_target_id: v.targetId,
    p_rating: v.rating,
    p_reason: v.reason ?? undefined,
    p_note: v.note ?? undefined,
  });
  if (error) return { ok: false, message: error.code === "42501" ? "Please sign in again." : "That answer couldn't be saved. Please try again." };
  const saved = SavedRating.safeParse(data);
  return saved.success ? { ok: true, saved: saved.data } : { ok: false, message: "That answer couldn't be saved. Please try again." };
}

export type SendFeedback = { ok: true } | { ok: false; message: string };

export async function sendFeedback(input: unknown): Promise<SendFeedback> {
  const parsed = SendFeedbackInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Write a few words first." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_feedback", {
    p_note: v.note,
    p_page: v.page ?? undefined,
    p_screenshot_path: v.screenshotPath ?? undefined,
  });
  if (!error) return { ok: true };
  if (error.code === "P0001") return { ok: false, message: "That's a lot of feedback in one hour. Please try again a bit later." };
  if (error.code === "42501") return { ok: false, message: "Please sign in again." };
  return { ok: false, message: "Your feedback couldn't be sent. Please try again." };
}
