import type { Metadata } from "next";
import Link from "next/link";
import { Mic } from "lucide-react";
import { type ContentStatus, contentStatusLabels } from "@prepora/shared/api/admin-reading";
import { Badge } from "@prepora/ui/components/badge";
import { speakingPublishCheck } from "@prepora/shared/api/admin-speaking";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { statusBadge } from "@/components/reading/status";
import { QuickPublish } from "@/components/speaking/quick-publish";
import { SpeakingImport } from "@/components/speaking/speaking-import";
import { TopicForm } from "@/components/speaking/topic-form";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/users";

export const metadata: Metadata = { title: "Speaking" };

/** Drafts and topics in review can be published straight from the list. */
const publishable = (status: string) => status === "draft" || status === "review";

// Speaking topics, every status: Part 1 question sets on a theme (M8-A1) and Part 2 cue cards with
// how many Part 3 discussions follow each (M7-A1), with forms to start each. Staff only (the layout
// checks; RLS lets staff read drafts).
export default async function SpeakingTopicsPage() {
  const supabase = await createClient();
  const { data: topics, error } = await supabase
    .from("speaking_topics")
    .select("id, part, title, status, source, parent_topic_id, cue_card_points, questions, updated_at")
    .in("part", [1, 2, 3])
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`speaking_topics failed: ${error.code}`);
  const cards = (topics ?? []).filter((t) => t.part === 2);
  const sets = (topics ?? []).filter((t) => t.part === 1);
  const part3 = new Map<string, { total: number; published: number; waiting: number }>();
  for (const t of (topics ?? []).filter((t) => t.part === 3 && t.parent_topic_id)) {
    const c = part3.get(t.parent_topic_id!) ?? { total: 0, published: 0, waiting: 0 };
    part3.set(t.parent_topic_id!, {
      total: c.total + 1,
      published: c.published + (t.status === "published" ? 1 : 0),
      waiting: c.waiting + (publishable(t.status) ? 1 : 0),
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <Mic className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Speaking</h1>
          <p className="mt-1 text-muted-foreground">Part 1 question sets, Part 2 cue cards, and the Part 3 discussions that follow each card.</p>
        </div>
      </div>

      <SpeakingImport cards={cards.filter((t) => t.status !== "archived").map((t) => ({ id: t.id, title: t.title }))} />

      <section aria-labelledby="sets-heading" className="flex flex-col gap-4">
        <h2 id="sets-heading" className="text-h3">
          Part 1 question sets
        </h2>
        <p className="text-sm text-muted-foreground">
          A theme the examiner asks about (work or studies, hometown, hobbies…) and its questions. The examiner asks 4–5 of them, read aloud, and may add one follow-up. The full test needs at least one published set.
        </p>
        {sets.length === 0 ? (
          <p className="text-muted-foreground">No question sets yet.</p>
        ) : (
          <ul className="max-h-[25rem] divide-y divide-border overflow-y-auto rounded-2xl border border-border" tabIndex={0} aria-label="Part 1 question sets" data-testid="speaking-sets">
            {sets.map((t) => (
              <li key={t.id} className="flex items-center gap-3 pr-4 hover:bg-secondary/40">
                <Link href={`/speaking/${t.id}`} className="flex min-w-0 flex-1 flex-col gap-1.5 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium">{t.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {t.questions?.length ?? 0} questions · updated {formatDateTime(t.updated_at)}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    {t.source === "ai" && <Badge variant="outline">AI</Badge>}
                    <Badge variant={statusBadge(t.status as ContentStatus)}>{contentStatusLabels[t.status as ContentStatus]}</Badge>
                  </span>
                </Link>
                {publishable(t.status) && <QuickPublish topicId={t.id} title={t.title} blocked={speakingPublishCheck(t).blocking[0] ?? null} />}
              </li>
            ))}
          </ul>
        )}
        <Card>
          <CardHeader>
            <CardTitle>New question set</CardTitle>
            <CardDescription>It starts as a draft. Students see it only once you publish it.</CardDescription>
          </CardHeader>
          <CardContent>
            <TopicForm kind="part1" />
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>New cue card</CardTitle>
          <CardDescription>It starts as a draft. Students see it only once you publish it.</CardDescription>
        </CardHeader>
        <CardContent>
          <TopicForm kind="card" />
        </CardContent>
      </Card>

      <section aria-labelledby="cards-heading" className="flex flex-col gap-4">
        <h2 id="cards-heading" className="text-h3">
          Cue cards
        </h2>
        {cards.length === 0 ? (
          <p className="text-muted-foreground">No cue cards yet.</p>
        ) : (
          <ul className="max-h-[25rem] divide-y divide-border overflow-y-auto rounded-2xl border border-border" tabIndex={0} aria-label="Cue cards" data-testid="speaking-cards">
            {cards.map((t) => {
              const p3 = part3.get(t.id);
              return (
                <li key={t.id} className="flex items-center gap-3 pr-4 hover:bg-secondary/40">
                  <Link href={`/speaking/${t.id}`} className="flex min-w-0 flex-1 flex-col gap-1.5 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="font-medium">{t.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {t.cue_card_points?.length ?? 0} points · {p3 ? `${p3.total} Part 3 (${p3.published} published)` : "no Part 3 yet"} · updated {formatDateTime(t.updated_at)}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-2">
                      {t.source === "ai" && <Badge variant="outline">AI</Badge>}
                      <Badge variant={statusBadge(t.status as ContentStatus)}>{contentStatusLabels[t.status as ContentStatus]}</Badge>
                    </span>
                  </Link>
                  {publishable(t.status) && <QuickPublish topicId={t.id} title={t.title} blocked={speakingPublishCheck(t).blocking[0] ?? null} part3={p3?.waiting ?? 0} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
