import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { type ContentStatus, contentStatusLabels } from "@prepora/shared/api/admin-reading";
import { Badge } from "@prepora/ui/components/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { ContentTabs, contentTab } from "@/components/content-tabs";
import { NewTestForm } from "@/components/reading/new-test-form";
import { TestAccessForm } from "@/components/reading/test-access-form";
import { statusBadge } from "@/components/reading/status";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, titleCase } from "@/lib/users";

export const metadata: Metadata = { title: "Reading" };

// M4-A1: Reading tests, every status, newest first, with a form to start a new one. Staff only
// (the layout checks; RLS lets staff read drafts). Each test opens in the builder.
export default async function ReadingTestsPage({ searchParams }: PageProps<"/reading">) {
  const tab = contentTab((await searchParams).tab);
  const supabase = await createClient();
  const [{ data: tests, error }, { data: questions }, { data: access }] = await Promise.all([
    supabase.from("reading_tests").select("id, title, test_type, status, min_plan, plan_override, source, updated_at, for_mock").order("updated_at", { ascending: false }),
    supabase.from("reading_questions").select("test_id"),
    supabase.from("test_access_rules").select("free_tests, gold_tests").eq("module", "reading").maybeSingle(),
  ]);
  if (error) throw new Error(`reading_tests failed: ${error.code}`);
  const counts = new Map<string, number>();
  for (const q of questions ?? []) counts.set(q.test_id, (counts.get(q.test_id) ?? 0) + 1);
  // Practice tests, or those made for mock tests (?tab=mock; migration 20270114090000).
  const all = tests ?? [];
  const shown = all.filter((t) => t.for_mock === (tab === "mock"));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <BookOpen className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Reading</h1>
          <p className="mt-1 text-muted-foreground">Build tests: 3 passages and up to 40 questions of the 11 IELTS types.</p>
        </div>
      </div>

      <ContentTabs base="/reading" tab={tab} counts={{ practice: all.filter((t) => !t.for_mock).length, mock: all.filter((t) => t.for_mock).length }} />

      {tab === "practice" && (
      <Card>
        <CardHeader>
          <CardTitle>Who can open which test</CardTitle>
          <CardDescription>
            By the test&rsquo;s number (Academic Test 3 or General Training Test 3: each type counts on its own). A test with a plan picked in its Details keeps that plan, for a bonus test or an exception.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TestAccessForm module="reading" freeTests={access?.free_tests ?? 2} goldTests={access ? access.gold_tests : 30} />
        </CardContent>
      </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{tab === "mock" ? "New mock test" : "New test"}</CardTitle>
          <CardDescription>
            {tab === "mock" ? (
              <>
                For mock tests only (Academic Mock Test 1, 2…): students never see it in practice. Build and publish it here, then choose it on the Mock tests page.
              </>
            ) : (
              <>
            It&rsquo;s numbered and named for you (Academic Test 1, 2… or General Training Test 1, 2…) and starts as a draft. Students see it only once you publish it.
              </>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NewTestForm module="reading" forMock={tab === "mock"} />
        </CardContent>
      </Card>

      <section aria-labelledby="tests-heading" className="flex flex-col gap-4">
        <h2 id="tests-heading" className="text-h3">
          Tests
        </h2>
        {shown.length === 0 ? (
          <p className="text-muted-foreground">{tab === "mock" ? "No mock tests yet." : "No tests yet."}</p>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border" data-testid="reading-tests">
            {shown.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/reading/${t.id}`}
                  className="flex flex-col gap-1.5 px-4 py-4 hover:bg-secondary/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium">{t.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {t.test_type === "academic" ? "Academic" : "General Training"} · {counts.get(t.id) ?? 0} questions · updated{" "}
                      {formatDateTime(t.updated_at)}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    {t.source === "ai" && <Badge variant="outline">AI</Badge>}
                    {t.for_mock ? null : t.plan_override ? (
                      <Badge variant="outline" title="Plan picked by hand for this test">
                        {titleCase(t.min_plan)} · set by hand
                      </Badge>
                    ) : (
                      t.min_plan !== "free" && <Badge variant="outline">{titleCase(t.min_plan)}</Badge>
                    )}
                    <Badge variant={statusBadge(t.status as ContentStatus)}>{contentStatusLabels[t.status as ContentStatus]}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
