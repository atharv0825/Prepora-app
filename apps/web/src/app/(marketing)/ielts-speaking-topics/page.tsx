import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@prepora/ui/components/button";
import { routes } from "@/lib/routes";
import { OPEN_GRAPH } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "IELTS Speaking topics: Part 1, Part 2 cue cards and Part 3 · Prepora",
  description:
    "Free list of IELTS Speaking practice topics: Part 1 questions, Part 2 cue cards with their bullet points, and the Part 3 discussion questions for each card.",
  alternates: { canonical: routes.speakingTopics },
  openGraph: { ...OPEN_GRAPH, title: "IELTS Speaking topics · Prepora", url: routes.speakingTopics },
};

// M11-F2: free content page. The published Speaking topics, as students see them in the app
// (anyone may read published topics: RLS "anyone reads published"). New topics appear here as soon
// as they're published.
export const dynamic = "force-dynamic";

type Topic = { id: string; part: number; title: string; cue_card_points: string[] | null; questions: string[] | null; parent_topic_id: string | null };

export default async function SpeakingTopicsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("speaking_topics")
    .select("id, part, title, cue_card_points, questions, parent_topic_id")
    .eq("status", "published")
    .order("title");
  if (error) console.error("speaking topics list failed", error.code, error.message);
  const topics = (data ?? []) as Topic[];
  const part1 = topics.filter((t) => t.part === 1);
  const cards = topics.filter((t) => t.part === 2);
  const part3Of = new Map(topics.filter((t) => t.part === 3 && t.parent_topic_id).map((t) => [t.parent_topic_id!, t]));

  return (
    <div className="container-page flex flex-col gap-12 pt-28 pb-16 sm:pt-36 sm:pb-24">
      <header className="flex max-w-3xl flex-col gap-3">
        <h1 className="text-h1">
          IELTS Speaking <span className="text-accent-serif">topics</span>
        </h1>
        <p className="text-lead text-muted-foreground">
          Practice topics for all three parts of the IELTS Speaking test: short Part 1 questions about you, Part 2 cue cards to talk about
          for up to two minutes, and the Part 3 discussion that follows each card.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href={routes.signup} className={buttonVariants({ size: "lg" })}>
            Practise them out loud, free
          </Link>
          <Link href={routes.bandCalculator} className={buttonVariants({ variant: "outline", size: "lg" })}>
            Band score calculator
          </Link>
        </div>
      </header>

      <section aria-labelledby="part2" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="part2" className="text-h2">
            Part 2 cue cards
          </h2>
          <p className="text-muted-foreground">One minute to prepare, then speak for up to two minutes. Cover each point on the card.</p>
        </div>
        {cards.length === 0 ? (
          <p className="text-muted-foreground">New cue cards are coming soon.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {cards.map((c) => {
              const p3 = part3Of.get(c.id);
              return (
                <li key={c.id} className="flex flex-col gap-3 rounded-3xl border border-foreground/5 bg-card p-5 sm:p-6" data-testid="cue-card">
                  <h3 className="text-lg font-medium">{c.title}</h3>
                  {c.cue_card_points?.length ? (
                    <div className="flex flex-col gap-1.5 text-sm">
                      <p className="text-muted-foreground">You should say:</p>
                      <ul className="flex list-disc flex-col gap-1 pl-5">
                        {c.cue_card_points.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {p3?.questions?.length ? (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium">Part 3 discussion questions</summary>
                      <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-muted-foreground">
                        {p3.questions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="part1" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="part1" className="text-h2">
            Part 1 topics
          </h2>
          <p className="text-muted-foreground">Four or five short questions about familiar things. Answer in two or three sentences each.</p>
        </div>
        {part1.length === 0 ? (
          <p className="text-muted-foreground">New Part 1 topics are coming soon.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {part1.map((t) => (
              <li key={t.id} className="flex flex-col gap-3 rounded-3xl border border-foreground/5 bg-card p-5 sm:p-6">
                <h3 className="text-lg font-medium">{t.title}</h3>
                {t.questions?.length ? (
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
                    {t.questions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col items-start gap-3 rounded-3xl bg-muted p-6 sm:p-8">
        <h2 className="text-h3">Get a band score for your answers</h2>
        <p className="max-w-2xl text-muted-foreground">
          Prepora&apos;s AI examiner asks these questions out loud, listens to your answer and scores it on the four official criteria:
          fluency, vocabulary, grammar and pronunciation.
        </p>
        <Link href={routes.signup} className={buttonVariants()}>
          Start free
        </Link>
      </section>
    </div>
  );
}
