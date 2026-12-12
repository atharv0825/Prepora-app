import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@prepora/ui/components/button";
import { MockSets, type MockSetSummary, mockSetState, MockTest, NextMockRelease } from "@prepora/shared/api/mock-test";
import { MOCK_MINUTES } from "@prepora/shared/ielts/mock-test";
import { AbandonMockTest, MockElapsed, StartMockSet } from "@/components/mock/mock-controls";
import { formatDate } from "@/lib/credits";
import { testTypeLabel } from "@/lib/dashboard";
import { validTimeZone } from "@/lib/onboarding";
import { listeningTestPath, readingTestPath, routes, writingTaskPath } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";
import { getAccount, getMyCredits } from "@/lib/supabase/session";

export const metadata: Metadata = { title: "Mock test · Prepora", robots: { index: false } };

// A mock test has no Speaking (2026-12): Listening, Reading and Writing, back to back.
const SECTIONS = ["listening", "reading", "writing"] as const;
type Section = (typeof SECTIONS)[number];
const TITLES: Record<Section, string> = { listening: "Listening", reading: "Reading", writing: "Writing" };
const TOTAL_MINUTES = SECTIONS.reduce((sum, m) => sum + MOCK_MINUTES[m], 0);
const TOTAL = `${Math.floor(TOTAL_MINUTES / 60)} h ${String(TOTAL_MINUTES % 60).padStart(2, "0")} min`;

type Step = { label: string; href: string; note?: string };

/** What to open for a section: the mock test's own tests. */
function stepsFor(module: Section, set: MockSetSummary): Step[] {
  switch (module) {
    case "listening":
      return [{ label: `Listening: ${set.listening.title}`, href: listeningTestPath(set.listening.id), note: "Choose exam mode: each part plays once." }];
    case "reading":
      return [{ label: `Reading: ${set.reading.title}`, href: readingTestPath(set.reading.id), note: "60 minutes for three passages." }];
    case "writing":
      return [
        { label: "Task 1 (20 minutes)", href: writingTaskPath(set.writing_t1.id) },
        { label: "Task 2 (40 minutes)", href: writingTaskPath(set.writing_t2.id) },
      ];
  }
}

/** "Sunday 13 Dec, 6:00 am" in the student's time zone (releases are at 06:00 India time). */
function releaseTime(at: string, timeZone: string | null): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: timeZone ?? "Asia/Kolkata" }).format(new Date(at));
}

/** "in 3 days", "tomorrow", "in 5 hours", "very soon". */
function releaseIn(at: string): string {
  const hours = (new Date(at).getTime() - Date.now()) / 3_600_000;
  if (hours <= 1) return "very soon";
  if (hours < 24) return `in ${Math.round(hours)} hours`;
  const days = Math.round(hours / 24);
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

// M10-F3: the full mock test. Mock tests are built in the admin panel (mock_test_sets) from
// content made only for mock tests, and need Gold or Platinum. Listening → Reading → Writing, each
// taken on its usual page, back to back; this page picks up finished sections by itself
// (advance_my_mock_test, only the mock test's own content) and shows the overall band at the end.
// Each mock test is taken once; a student starts one from its card.
export default async function MockTestPage() {
  const account = await getAccount();
  if (!account) return null;
  const timeZone = validTimeZone(account.profile?.timezone);
  const supabase = await createClient();

  const [{ data: advanced, error }, credits, { data: past }, { data: setsData }, { data: nextData }] = await Promise.all([
    supabase.rpc("advance_my_mock_test"),
    getMyCredits(),
    supabase
      .from("mock_tests")
      .select("id, set_id, test_type, listening_band, reading_band, writing_band, overall_band, finished_at")
      .eq("status", "completed")
      .order("finished_at", { ascending: false })
      .limit(10),
    supabase.rpc("get_my_mock_sets"),
    supabase.rpc("next_mock_set_release"),
  ]);
  if (error) console.error("advance_my_mock_test failed", error.code, error.message);
  const parsed = advanced ? MockTest.safeParse(advanced) : null;
  const current = parsed?.success ? parsed.data : null;
  const sets = MockSets.safeParse(setsData).data ?? [];
  const next = NextMockRelease.safeParse(nextData ?? null).data ?? null;
  const nextLine = next && (
    <p className="text-sm" data-testid="mock-next">
      {next.count > 1 ? `${next.count} new mock tests` : "Next mock test"}: <span className="font-medium">{releaseTime(next.at, timeZone)}</span>
      <span className="text-muted-foreground"> · {releaseIn(next.at)}</span>
    </p>
  );

  const plan = credits?.plan ?? account.profile?.plan ?? "free";
  const bandOf = (m: Section) => (current ? current[`${m}_band`] : null);
  const stage = current ? SECTIONS.find((m) => bandOf(m) === null) ?? null : null;
  const currentSet = current?.set_id ? sets.find((x) => x.id === current.set_id) ?? null : null;
  const setTitle = (id: string | null) => sets.find((x) => x.id === id)?.title ?? null;
  const anyOpen = sets.some((x) => x.open);

  return (
    // Centred in the window (like the voice examiner's start screen); longer content just grows.
    <div className="mx-auto flex min-h-[calc(100dvh-13rem)] w-full max-w-4xl flex-col justify-center gap-8 pb-16 sm:min-h-[calc(100dvh-15rem)]">
      <h1 className="sr-only">Full mock tests</h1>

      {sets.length > 0 && (
        <section aria-labelledby="mock-sets-heading" className="flex flex-col gap-3">
          <h2 id="mock-sets-heading" className="text-sm text-muted-foreground">
            Your mock tests
          </h2>
          <ol className="grid gap-3 sm:grid-cols-2" data-testid="mock-sets">
            {sets.map((set) => {
              const state = mockSetState(set);
              const isNow = current?.set_id === set.id;
              return (
                <li
                  key={set.id}
                  data-state={state}
                  className={cn(
                    "flex flex-col gap-3 rounded-2xl border p-5",
                    isNow ? "border-primary bg-secondary/40" : "border-foreground/5 bg-card/40 backdrop-blur-md",
                    state === "locked" && "opacity-70",
                  )}
                >
                  <div className="flex flex-col gap-1">
                    <span className="font-medium">{set.title}</span>
                    <span className="text-sm text-muted-foreground">
                      Listening · Reading · Writing · about {TOTAL}
                    </span>
                  </div>
                  {state === "completed" && set.mine?.overall_band != null ? (
                    <span className="flex items-center gap-1.5 text-lg font-semibold tabular-nums">
                      <Check className="size-4 text-primary" aria-hidden />
                      {Number(set.mine.overall_band).toFixed(1)}
                    </span>
                  ) : state === "in_progress" ? (
                    <span className="text-sm text-muted-foreground">In progress</span>
                  ) : state === "locked" ? (
                    <Link href={routes.upgrade} className="text-sm underline underline-offset-4">
                      {set.min_plan === "platinum" ? "Platinum" : "Gold and Platinum"}
                    </Link>
                  ) : current ? (
                    <span className="text-sm text-muted-foreground">Finish your mock test in progress first.</span>
                  ) : (
                    <StartMockSet setId={set.id} title={set.title} />
                  )}
                </li>
              );
            })}
          </ol>
          {nextLine}
        </section>
      )}

      {current ? (
        <section aria-label="Your mock test" className="flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card/40 p-6 backdrop-blur-md sm:p-8" data-testid="mock-current">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-h3">{currentSet?.title ?? `${testTypeLabel(current.test_type)} mock test`}</h2>
            <p className="text-sm text-muted-foreground">
              Started {formatDate(new Date(current.started_at), timeZone)} · <MockElapsed since={current.started_at} />
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            Take the sections one after another, as on exam day: about {TOTAL} in all. After each one, come back here (or use the banner at the top) for the next.
          </p>
          <ol className="flex flex-col gap-3">
            {SECTIONS.map((m, i) => {
              const band = bandOf(m);
              const now = stage === m;
              const steps = currentSet ? stepsFor(m, currentSet) : [];
              return (
                <li
                  key={m}
                  data-module={m}
                  data-state={band !== null ? "done" : now ? "current" : "next"}
                  className={cn("flex flex-col gap-3 rounded-2xl border p-4", now ? "border-primary bg-secondary/40" : "border-foreground/5")}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium">
                      {i + 1}. {TITLES[m]} <span className="font-normal text-muted-foreground">· about {MOCK_MINUTES[m]} min</span>
                    </p>
                    {band !== null ? (
                      <span className="flex items-center gap-1.5 text-lg font-semibold tabular-nums">
                        <Check className="size-4 text-primary" aria-hidden />
                        {band.toFixed(1)}
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">{now ? "Now" : "Later"}</span>
                    )}
                  </div>
                  {now && (
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap gap-2">
                        {steps.map((step) => (
                          <Link key={step.label} href={step.href} className={buttonVariants({ size: "sm" })}>
                            {step.label}
                          </Link>
                        ))}
                      </div>
                      {steps
                        .filter((step) => step.note)
                        .map((step) => (
                          <p key={step.label} className="text-sm text-muted-foreground">
                            {step.note}
                          </p>
                        ))}
                      <p className="text-sm text-muted-foreground">When you finish, come back to this page: it picks up your result.</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <AbandonMockTest id={current.id} restartable />
        </section>
      ) : !anyOpen ? (
        <section aria-label="Start" className="flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card/40 p-6 backdrop-blur-md sm:p-8" data-testid="mock-none">
          <h2 className="text-h3">Full mock tests</h2>
          <p className="text-sm text-muted-foreground">
            Listening, Reading and Writing back to back, as on exam day: about {TOTAL}. You get a band for each section and an overall band.
          </p>
          {plan === "free" || sets.length > 0 ? (
            <p className="text-sm">
              Full mock tests are part of Gold and Platinum.{" "}
              <Link href={routes.upgrade} className="text-accent-serif text-base underline underline-offset-4">
                See plans
              </Link>
            </p>
          ) : (
            nextLine ?? <p className="text-sm text-muted-foreground">New mock tests are on their way. Check back soon.</p>
          )}
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          Start a mock test from its card. Listening, Reading and Writing back to back, as on exam day: about {TOTAL}. You can take each mock test once.
        </p>
      )}

      {past && past.length > 0 && (
        <section aria-label="Results" className="flex flex-col gap-3">
          <h2 className="text-h3">Your results</h2>
          <ul className="flex flex-col divide-y divide-foreground/5 rounded-2xl border border-foreground/5 bg-card/40 backdrop-blur-md">
            {past.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm" data-testid="mock-result">
                <span className="flex flex-col">
                  <span className="font-medium">
                    {setTitle(t.set_id) ?? testTypeLabel(t.test_type)} · {t.finished_at ? formatDate(new Date(t.finished_at), timeZone) : ""}
                  </span>
                  <span className="text-muted-foreground">
                    Listening {Number(t.listening_band).toFixed(1)} · Reading {Number(t.reading_band).toFixed(1)} · Writing {Number(t.writing_band).toFixed(1)}
                  </span>
                </span>
                <span className="flex flex-col items-end">
                  <span className="text-2xl font-semibold tabular-nums">{Number(t.overall_band).toFixed(1)}</span>
                  <span className="text-xs text-muted-foreground">overall</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            The overall band is the average of the three sections, rounded as IELTS does. Writing counts Task 2 twice as much as Task 1.
          </p>
        </section>
      )}
    </div>
  );
}
