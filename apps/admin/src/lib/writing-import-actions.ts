"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { WritingTaskForm, writingTaskKinds, writingTaskRow } from "@prepora/shared/api/admin-writing";
import { Difficulty, Topic } from "@prepora/shared/api/content-tags";
import { type BuilderState, failure, SESSION_ENDED, signedIn } from "./builder-server";
import { generalTrainingError } from "./writing-import";

// Writing import (Paste content / Upload document → preview → Import). Server Functions are public
// endpoints, so this one checks the caller is staff itself, on top of the writing_tasks staff
// policies the write goes through. Every task is validated with the SAME contract as the New task
// form and saved as a practice draft; nothing is published. The draft text itself is never stored
// (a document is read by extractDraftText, shared with the Reading import).

/** The most tasks one import can create. */
const MAX_IMPORT_TASKS = 60;

const Task = z.object({
  kind: z.enum(writingTaskKinds),
  title: z.string(),
  prompt: z.string(),
  test: z.enum(["both", "academic", "general"]),
  image_alt: z.string().optional(),
  /** "Difficulty:" / "Topic:" lines for this task: saved with it. */
  tags: z.object({ difficulty: Difficulty.optional(), topic: Topic.optional() }).optional(),
});
const ImportRequest = z.object({ tasks: z.array(Task).min(1).max(MAX_IMPORT_TASKS) });
export type WritingImportRequest = z.input<typeof ImportRequest>;

/** Saves a previewed import as drafts. Nothing is saved unless every task is valid. */
export async function importWritingTasks(raw: WritingImportRequest): Promise<BuilderState> {
  const request = ImportRequest.safeParse(raw);
  if (!request.success) return { ok: false, message: "Invalid import. Reload the page and try again." };

  const rows: (ReturnType<typeof writingTaskRow> & { difficulty?: Difficulty; topic?: string })[] = [];
  for (const [i, t] of request.data.tasks.entries()) {
    const general = generalTrainingError(t);
    if (general) return { ok: false, message: `Task ${i + 1}${t.title.trim() ? ` ("${t.title.trim().slice(0, 60)}")` : ""}: ${general}` };
    const p = WritingTaskForm.safeParse({ kind: t.kind, t2_test_type: t.test, title: t.title, prompt: t.prompt, image_alt: t.kind === "t1_academic" ? (t.image_alt ?? "") : "" });
    if (!p.success) return { ok: false, message: `Task ${i + 1}${t.title.trim() ? ` ("${t.title.trim().slice(0, 60)}")` : ""}: ${p.error.issues[0]?.message ?? "invalid"}.` };
    rows.push({ ...writingTaskRow(p.data), ...(t.tags?.difficulty ? { difficulty: t.tags.difficulty } : {}), ...(t.tags?.topic ? { topic: t.tags.topic } : {}) });
  }

  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const { data: staff, error: staffError } = await session.supabase.rpc("is_staff");
  if (staffError) return failure("check staff role", staffError);
  if (staff !== true) return { ok: false, message: "Only admins and content editors can import." };

  const { error } = await session.supabase
    .from("writing_tasks")
    .insert(rows.map((r) => ({ ...r, for_mock: false, source: "admin" as const, status: "draft" as const, created_by: session.userId })));
  if (error) return failure("import writing tasks", error);

  revalidatePath("/writing");
  const charts = rows.filter((r) => r.task_no === 1 && r.test_type === "academic").length;
  return {
    ok: true,
    message: `Imported ${rows.length} task${rows.length === 1 ? "" : "s"} as drafts.${charts ? ` Upload the chart for ${charts === 1 ? "the Task 1 one" : `the ${charts} Task 1 ones`} before publishing.` : " Publish them when they're ready."}`,
    savedAt: Date.now(),
  };
}
