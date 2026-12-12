import "server-only";
import { type ResultKind, SavedRating } from "@prepora/shared/api/result-feedback";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

/** The student's own rating of one result (M12-F3), or null. RLS returns only their rows. */
export async function savedRating(supabase: Db, kind: ResultKind, targetId: string): Promise<SavedRating | null> {
  const { data } = await supabase.from("result_feedback").select("rating, reason, note").eq("kind", kind).eq("target_id", targetId).maybeSingle();
  const parsed = SavedRating.safeParse(data);
  return parsed.success ? parsed.data : null;
}
