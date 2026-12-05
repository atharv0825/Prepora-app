import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@prepora/ui/components/button";
import { MockTest, MockWeek } from "@prepora/shared/api/mock-test";
import { MOCK_MINUTES, type MockModule, mockModules } from "@prepora/shared/ielts/mock-test";
import { AbandonMockTest, MockElapsed, StartMockStep } from "@/components/mock/mock-controls";
import { formatDate } from "@/lib/credits";
import { testTypeLabel } from "@/lib/dashboard";
import { validTimeZone } from "@/lib/onboarding";
import { pickPath, routes, speakingPartPath } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";
import { getAccount, getMyCredits } from "@/lib/supabase/session";

export const metadata: Metadata = { title: "Mock test · Prepora", robots: { index: false } };

const TITLES: Record<MockModule, string> = { listening: "Listening", reading: "Reading", writing: "Writing", speaking: "Speaking" };

type Step = { label: string; href: string; note?: string };

/** What to open for a section. Each opens a test the student hasn't done (Pick for me). */
function stepsFor(module: MockModule, opts: { testType: string; platinum: boolean }): Step[] {
  switch (module) {
    case "listening":
      return [{ label: "Take a Listening test", href: pickPath("listening_test"), note: "Choose exam mode: each recording plays once." }];
    case "reading":
      return [{ label: `Take a ${opts.testType} Reading test`, href: pickPath("reading_test") }];
    case "writing":
      return [
        { label: "Task 1 (20 minutes)", href: pickPath("writing_t1") },
        { label: "Task 2 (40 minutes)", href: pickPath("writing_t2") },
      ];
    case "speaking":
      return opts.platinum
        ? [{ label: "Full test with the AI voice examiner", href: routes.speakingLive }]
        : [
            { label: "Part 1", href: pickPath("speaking_p1") },
            { label: "Part 2", href: pickPath("speaking_p2") },
            { label: "Part 3", href: speakingPartPath(2), note: "Open the card you just answered and choose Part 3." },
          ];
  }
}

// M10-F3: the full mock test. Listening → Reading → Writing → Speaking, each taken on its usual
// page; this page picks up finished sections by itself (advance_my_mock_test, in order, only
// results from after the start) and shows the overall band at the end. Uses one of the week's
// mock tests (Gold 2, Platinum 4; the week starts Monday in the student's time zone).
export default async function MockTestPage() {
  const account = await getAccount();
  if (!account) return null;
  const timeZone = validTimeZone(account.profile?.timezone);
  const testType = account.profile?.test_type === "general" ? "general" : "academic";
  const supabase = await createClient();

  // This week's mock tests (plans.limits.mock_tests per week; Monday in the student's time zone).
  const { data: weekData } = await supabase.rpc("get_my_mock_week");
  const week = MockWeek.safeParse(weekData).data ?? null;
  const [{ data: advanced, error }, credits, { data: past }, { data: thisWeekRows }] = await Promise.all([
    supabase.rpc("advance_my_mock_test"),
    getMyCredits(),
    supabase
      .from("mock_tests")
      .select("id, test_type, listening_band, reading_band, writing_band, speaking_band, overall_band, finished_at")
      .eq("status", "completed")
      .order("finished_at", { ascending: false })
      .limit(10),
    week
      ? supabase.from("mock_tests").select("id, status, overall_band").gte("started_at", week.week_start).order("started_at", { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);
  if (error) console.error("advance_my_mock_test failed", error.code, error.message);
  const parsed = advanced ? MockTest.safeParse(advanced) : null;
  const current = parsed?.success ? parsed.data : null;

  const plan = credits?.plan ?? account.profile?.plan ?? "free";
  const limit = week?.limit ?? 0;
  const left = week ? Math.max(0, week.limit - week.used) : 0;
  const nextWeek = week ? new Date(week.resets_at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: timeZone ?? "UTC" }) : "";
  const latest = past?.[0];
  const bandOf = (m: MockModule) => (current ? current[`${m}_band`] : null);
  const stage = current ? mockModules.find((m) => bandOf(m) === null) ?? null : null;
  // Gold and Platinum see the sections straight away; the first one's button starts the test.
  const canStart = !current && limit > 0;
  const shownType = current ? current.test_type : testType;
  // Slot n = the n-th mock test started this week; the rest are still available.
  const thisWeek = thisWeekRows ?? [];
  const slots = limit > 0 ? Math.max(limit, thisWeek.length) : 0;
  const currentNo = current ? thisWeek.findIndex((t) => t.id === current.id) + 1 : thisWeek.length + 1;

  return (
    // Centred in the window (like the voice examiner's start screen); longer content just grows.
    <div className="mx-auto flex min-h-[calc(100dvh-13rem)] w-full max-w-4xl flex-col justify-center gap-8 pb-16 sm:min-h-[calc(100dvh-15rem)]">
      <h1 className="sr-only">Full mock test</h1>

      {slots > 0 && (
        <section aria-labelledby="mock-slots-heading" className="flex flex-col gap-3">
          <h2 id="mock-slots-heading" className="text-sm text-muted-foreground">
            This week&apos;s mock tests
          </h2>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="mock-slots">
            {Array.from({ length: slots }, (_, i) => {
              const t = thisWeek[i];
              const isNow = (current && t?.id === current.id) || (!current && canStart && i === thisWeek.length);
              const state = t ? (t.status === "completed" ? "done" : t.status === "in_progress" ? "current" : "stopped") : isNow ? "next" : "available";
              return (
                <li
                  key={i}
                  data-state={state}
                  className={cn(
                    "flex flex-col gap-1 rounded-2xl border p-4",
                    isNow ? "border-primary bg-secondary/40" : "border-foreground/5 bg-card/40 backdrop-blur-md",
                    state === "stopped" && "opacity-60",
                  )}
                >
                  <span className="text-sm font-medium">Mock test {i + 1}</span>
                  {t?.status === "completed" && t.overall_band !== null ? (
                    <span className="flex items-center gap-1.5 text-lg font-semibold tabular-nums">
                      <Check className="size-4 text-primary" aria-hidden />
                      {Number(t.overall_band).toFixed(1)}
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {t?.status === "in_progress" ? "In progress" : t ? "Stopped" : isNow ? "Up next" : "Available"}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {current || canStart ? (
        <section aria-label="Your mock test" className="flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card/40 p-6 backdrop-blur-md sm:p-8" data-testid="mock-current">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-h3">
              {testTypeLabel(shownType)} mock test {slots > 0 && currentNo <= slots ? `${currentNo} of ${slots}` : ""}
            </h2>
            {current ? (
              <p className="text-sm text-muted-foreground">
                Started {formatDate(new Date(current.started_at), timeZone)} · <MockElapsed since={current.started_at} />
              </p>
            ) : (
              <p className="text-sm text-muted-foreground" data-testid="mock-allowance">
                {left} of {limit} mock tests left this week{left === 0 ? `. More on ${nextWeek}` : ""}
              </p>
            )}
          </div>
          {!current && (
            <p className="text-sm text-muted-foreground">
              About 2 h 45 min in all. Take it in one sitting if you can, as on exam day. Starting Listening uses one of this week&apos;s mock tests.
            </p>
          )}
          <ol className="flex flex-col gap-3">
            {mockModules.map((m, i) => {
              const band = bandOf(m);
              const now = current ? stage === m : i === 0;
              const steps = stepsFor(m, { testType: testTypeLabel(shownType) ?? "", platinum: plan === "platinum" });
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
                        {steps.map((s) =>
                          current ? (
                            <Link key={s.label} href={s.href} className={buttonVariants({ size: "sm" })}>
                              {s.label}
                            </Link>
                          ) : (
                            <StartMockStep key={s.label} testType={testType} label={s.label} href={s.href} disabled={left === 0} />
                          ),
                        )}
                      </div>
                      {steps
                        .filter((s) => s.note)
                        .map((s) => (
                          <p key={s.label} className="text-sm text-muted-foreground">
                            {s.note}
                          </p>
                        ))}
                      <p className="text-sm text-muted-foreground">When you finish, come back to this page: it picks up your result.</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {current && <AbandonMockTest id={current.id} />}
        </section>
      ) : (
        <section aria-label="Start" className="flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card/40 p-6 backdrop-blur-md sm:p-8">
          <h2 className="text-h3">{testTypeLabel(testType)} mock test</h2>
          <p className="text-sm text-muted-foreground">
            About 2 h 45 min in all. Take it in one sitting if you can, as on exam day. Each section is a new test you haven&apos;t done.
          </p>
          <p className="text-sm">
            Full mock tests are part of Gold and Platinum.{" "}
            <Link href={routes.upgrade} className="text-accent-serif text-base underline underline-offset-4">
              See plans
            </Link>
          </p>
        </section>
      )}

      {latest && (
        <section aria-label="Results" className="flex flex-col gap-3">
          <h2 className="text-h3">Your results</h2>
          <ul className="flex flex-col divide-y divide-foreground/5 rounded-2xl border border-foreground/5 bg-card/40 backdrop-blur-md">
            {(past ?? []).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm" data-testid="mock-result">
                <span className="flex flex-col">
                  <span className="font-medium">
                    {testTypeLabel(t.test_type)} · {t.finished_at ? formatDate(new Date(t.finished_at), timeZone) : ""}
                  </span>
                  <span className="text-muted-foreground">
                    Listening {Number(t.listening_band).toFixed(1)} · Reading {Number(t.reading_band).toFixed(1)} · Writing {Number(t.writing_band).toFixed(1)} ·
                    Speaking {Number(t.speaking_band).toFixed(1)}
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
            The overall band is the average of the four sections, rounded as IELTS does. Writing counts Task 2 twice as much as Task 1.
          </p>
        </section>
      )}
    </div>
  );
}
