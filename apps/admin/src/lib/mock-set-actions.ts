"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MockSetInput, sundayLabel } from "@prepora/shared/api/admin-mock";
import { ContentId, ContentStatus } from "@prepora/shared/api/admin-reading";
import { type BuilderState, failure, fieldErrors, SESSION_ENDED, signedIn } from "./builder-server";

// Mock tests built by staff (migrations 20270113090000_mock_test_sets.sql and
// 20270114090000_mock_only_content.sql). Each Server Function validates its input and writes with
// the editor's own session (staff policies); the database checks each part (mock-only content of
// the right kind, in no other mock test) on save, and that every part is published on queue and
// publish. A queued draft is published by the database's hourly job on its Sunday at 06:00 IST.

const PATH = "/mock-tests";

export async function createMockSet(): Promise<BuilderState> {
  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const { count } = await session.supabase.from("mock_test_sets").select("id", { count: "exact", head: true });
  const n = (count ?? 0) + 1;
  const { error } = await session.supabase.from("mock_test_sets").insert({ title: `Mock test ${n}`, sort_order: Math.min(99, n) });
  if (error) return failure("create mock test", error);
  revalidatePath(PATH);
  return { ok: true, message: `Mock test ${n} added as a draft.` };
}

export async function saveMockSet(_prev: BuilderState, form: FormData): Promise<BuilderState> {
  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const id = ContentId.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "This mock test no longer exists." };
  const input = MockSetInput.safeParse(Object.fromEntries([...form.entries()].filter(([k]) => k !== "id")));
  if (!input.success) return { ok: false, message: "Check the highlighted fields.", fieldErrors: fieldErrors(input.error.issues) };
  const { data, error } = await session.supabase.from("mock_test_sets").update(input.data).eq("id", id.data).select("id");
  if (error) return failure("save mock test", error);
  if (!data?.length) return { ok: false, message: "This mock test no longer exists." };
  revalidatePath(PATH);
  return { ok: true, message: "Saved.", savedAt: Date.now() };
}

export async function setMockSetStatus(setId: string, status: ContentStatus): Promise<BuilderState> {
  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const id = ContentId.safeParse(setId);
  const next = ContentStatus.safeParse(status);
  if (!id.success || !next.success) return { ok: false, message: "Couldn't change the status." };
  const { data, error } = await session.supabase.from("mock_test_sets").update({ status: next.data }).eq("id", id.data).select("id");
  if (error) return failure("mock test status", error);
  if (!data?.length) return { ok: false, message: "This mock test no longer exists." };
  revalidatePath(PATH);
  return { ok: true, message: next.data === "published" ? "Published: students can take it." : `Moved to ${next.data}.` };
}

export async function deleteMockSet(setId: string): Promise<BuilderState> {
  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const id = ContentId.safeParse(setId);
  if (!id.success) return { ok: false, message: "This mock test no longer exists." };
  const { data, error } = await session.supabase.from("mock_test_sets").delete().eq("id", id.data).select("id");
  if (error) {
    if (error.code === "23503") return { ok: false, message: "Students have taken this mock test: archive it instead." };
    return failure("delete mock test", error);
  }
  if (!data?.length) return { ok: false, message: "Only drafts can be deleted: archive a published mock test instead." };
  revalidatePath(PATH);
  return { ok: true, message: "Deleted." };
}

const QueueDate = z.iso.date().nullable();

/** Queue a draft for a Sunday (YYYY-MM-DD), or take it off the queue (null). */
export async function queueMockSet(setId: string, date: string | null): Promise<BuilderState> {
  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const id = ContentId.safeParse(setId);
  const on = QueueDate.safeParse(date);
  if (!id.success || !on.success) return { ok: false, message: "Couldn't queue it: pick a Sunday." };
  const { data, error } = await session.supabase.from("mock_test_sets").update({ publish_on: on.data }).eq("id", id.data).eq("status", "draft").select("id");
  if (error) {
    if (error.code === "23514" && error.message.includes("publish_on")) return { ok: false, message: "Pick a Sunday." };
    return failure("queue mock test", error);
  }
  if (!data?.length) return { ok: false, message: "Only drafts can be queued." };
  revalidatePath(PATH);
  return { ok: true, message: on.data ? `Queued: published on ${sundayLabel(on.data)} at 06:00 (India).` : "Taken off the queue." };
}
