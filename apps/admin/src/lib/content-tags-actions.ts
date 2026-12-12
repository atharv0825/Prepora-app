"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ContentTags } from "@prepora/shared/api/content-tags";
import { ContentId } from "@prepora/shared/api/admin-reading";
import { type BuilderState, failure, fieldErrors, SESSION_ENDED, signedIn } from "./builder-server";

// Difficulty and topic of one practice item (2026-12), the same small form in all four builders.
// A Server Function is a public endpoint: it validates its input and writes with the editor's own
// session, so the staff RLS policies decide who may change content.

const ContentTable = z.enum(["reading_tests", "listening_tests", "writing_tasks", "speaking_topics"]);
export type ContentTable = z.infer<typeof ContentTable>;

const builderPath: Record<ContentTable, string> = {
  reading_tests: "/reading",
  listening_tests: "/listening",
  writing_tasks: "/writing",
  speaking_topics: "/speaking",
};

export async function setContentTags(_prev: BuilderState, form: FormData): Promise<BuilderState> {
  const table = ContentTable.safeParse(form.get("table"));
  const id = ContentId.safeParse(form.get("id"));
  if (!table.success || !id.success) return { ok: false, message: "Invalid request." };
  const input = ContentTags.safeParse({ difficulty: form.get("difficulty"), topic: form.get("topic") ?? "" });
  if (!input.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(input.error.issues) };

  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const { data, error } = await session.supabase.from(table.data).update(input.data).eq("id", id.data).select("id");
  if (error) return failure("set difficulty and topic", error);
  if (!data?.length) return { ok: false, message: "Not saved: this item no longer exists, or you can't edit it." };
  revalidatePath(`${builderPath[table.data]}/${id.data}`);
  revalidatePath(builderPath[table.data]);
  return { ok: true, message: "Difficulty and topic saved.", savedAt: Date.now() };
}
