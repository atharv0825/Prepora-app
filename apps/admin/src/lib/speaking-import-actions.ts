"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ContentId } from "@prepora/shared/api/admin-reading";
import { Difficulty, Topic as TopicText } from "@prepora/shared/api/content-tags";
import { CueCardForm, cueCardRow, Part1Form, part1Row, Part3Form, part3Row } from "@prepora/shared/api/admin-speaking";
import { type BuilderState, failure, SESSION_ENDED, signedIn } from "./builder-server";

// Speaking import (Paste content / Upload document → preview → Import). Server Functions are public
// endpoints, so this one checks the caller is staff itself, on top of the speaking_topics staff
// policies the writes go through. Every topic is validated with the SAME contracts as the manual
// forms and saved as a draft; nothing is published. The draft text itself is never stored (a
// document is read by extractDraftText, shared with the Reading import).

/** The most topics one import can create. */
const MAX_IMPORT_TOPICS = 60;

/** "Difficulty:" / "Topic:" lines for this topic (2026-12): saved with it. */
const Tags = z.object({ difficulty: Difficulty.optional(), topic: TopicText.optional() }).optional();
type Tags = z.infer<typeof Tags>;
const tagColumns = (t: Tags) => ({ ...(t?.difficulty ? { difficulty: t.difficulty } : {}), ...(t?.topic ? { topic: t.topic } : {}) });

const Topic = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("part1"), title: z.string(), items: z.array(z.string()), tags: Tags }),
  /** `ref`: how the Part 3 discussions below it in the draft point at it. */
  z.object({ kind: z.literal("card"), title: z.string(), items: z.array(z.string()), ref: z.string().max(20), tags: Tags }),
  /** Its cue card: one in this import (`parent_ref`) or one already saved (`parent_topic_id`). */
  z.object({ kind: z.literal("part3"), title: z.string(), items: z.array(z.string()), parent_ref: z.string().max(20).nullable(), parent_topic_id: ContentId.nullable(), tags: Tags }),
]);
const ImportRequest = z.object({ topics: z.array(Topic).min(1).max(MAX_IMPORT_TOPICS) });
export type SpeakingImportRequest = z.input<typeof ImportRequest>;

const KIND_LABEL = { part1: "Part 1 question set", card: "Cue card", part3: "Part 3 discussion" } as const;

/** Saves a previewed import as drafts. Nothing is saved unless every topic is valid. */
export async function importSpeakingTopics(raw: SpeakingImportRequest): Promise<BuilderState> {
  const request = ImportRequest.safeParse(raw);
  if (!request.success) return { ok: false, message: "Invalid import. Reload the page and try again." };
  const { topics } = request.data;

  // The manual forms' validation, topic by topic, with the topic named in the message.
  const refs = new Set(topics.flatMap((t) => (t.kind === "card" ? [t.ref] : [])));
  const cards: { ref: string; row: ReturnType<typeof cueCardRow>; tags: Tags }[] = [];
  const others: ({ kind: "part1"; row: ReturnType<typeof part1Row>; tags: Tags } | { kind: "part3"; title: string; questions: string[]; parent_ref: string | null; parent_topic_id: string | null; tags: Tags })[] = [];
  for (const [i, t] of topics.entries()) {
    const name = `${KIND_LABEL[t.kind]} ${i + 1}${t.title.trim() ? ` ("${t.title.trim().slice(0, 60)}")` : ""}`;
    const fail = (e: z.ZodError) => ({ ok: false as const, message: `${name}: ${e.issues[0]?.message ?? "invalid"}.` });
    if (t.kind === "card") {
      const p = CueCardForm.safeParse({ title: t.title, points: t.items });
      if (!p.success) return fail(p.error);
      cards.push({ ref: t.ref, row: cueCardRow(p.data), tags: t.tags });
    } else if (t.kind === "part1") {
      const p = Part1Form.safeParse({ title: t.title, questions: t.items });
      if (!p.success) return fail(p.error);
      others.push({ kind: "part1", row: part1Row(p.data), tags: t.tags });
    } else {
      const linked = t.parent_ref && refs.has(t.parent_ref) ? null : t.parent_topic_id;
      if (!(t.parent_ref && refs.has(t.parent_ref)) && !linked) return { ok: false, message: `${name}: choose the cue card it follows.` };
      // The parent id isn't known yet for a card in this import; any uuid stands in (same shape).
      const p = Part3Form.safeParse({ title: t.title, questions: t.items, parent_topic_id: linked ?? "00000000-0000-4000-8000-000000000000" });
      if (!p.success) return fail(p.error);
      others.push({ kind: "part3", title: p.data.title, questions: p.data.questions, parent_ref: linked ? null : t.parent_ref, parent_topic_id: linked, tags: t.tags });
    }
  }

  const session = await signedIn();
  if (!session) return SESSION_ENDED;
  const { data: staff, error: staffError } = await session.supabase.rpc("is_staff");
  if (staffError) return failure("check staff role", staffError);
  if (staff !== true) return { ok: false, message: "Only admins and content editors can import." };
  const meta = { source: "admin" as const, status: "draft" as const, created_by: session.userId };

  // Cards first (the Part 3 discussions need their ids), then the rest. If the second step fails,
  // the cards just made are removed again, so an import is all or nothing.
  const ids = new Map<string, string>();
  if (cards.length) {
    const { data, error } = await session.supabase.from("speaking_topics").insert(cards.map((c) => ({ ...c.row, ...tagColumns(c.tags), ...meta }))).select("id");
    if (error) return failure("import cue cards", error);
    if (data?.length !== cards.length) return { ok: false, message: "The cue cards couldn't all be saved. Try again." };
    cards.forEach((c, i) => ids.set(c.ref, data[i]!.id));
  }
  if (others.length) {
    const rows = others.map((o) =>
      o.kind === "part1"
        ? { ...o.row, ...tagColumns(o.tags), ...meta }
        : { ...part3Row({ title: o.title, questions: o.questions, parent_topic_id: o.parent_topic_id ?? ids.get(o.parent_ref!)! }), ...tagColumns(o.tags), ...meta },
    );
    const { error } = await session.supabase.from("speaking_topics").insert(rows);
    if (error) {
      if (ids.size) await session.supabase.from("speaking_topics").delete().in("id", [...ids.values()]);
      return failure("import speaking topics", error);
    }
  }

  revalidatePath("/speaking");
  for (const o of others) if (o.kind === "part3" && o.parent_topic_id) revalidatePath(`/speaking/${o.parent_topic_id}`);
  const count = (k: string, n: number) => (n ? `${n} ${k}${n === 1 ? "" : "s"}` : null);
  const parts = [
    count("Part 1 question set", others.filter((o) => o.kind === "part1").length),
    count("cue card", cards.length),
    count("Part 3 discussion", others.filter((o) => o.kind === "part3").length),
  ].filter(Boolean);
  return { ok: true, message: `Imported ${parts.join(", ")} as drafts. Publish them when they're ready.`, savedAt: Date.now() };
}
