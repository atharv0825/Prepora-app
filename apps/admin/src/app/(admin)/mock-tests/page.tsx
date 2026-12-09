import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { AdminMockSet, type MockPartOptions, sundayLabel } from "@prepora/shared/api/admin-mock";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { MockSetEditor, NewMockSetButton } from "@/components/mock/mock-set-editor";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Mock tests" };

// Mock tests built by staff (migrations 20270113090000_mock_test_sets.sql and
// 20270114090000_mock_only_content.sql): each is a fixed mock-only Listening test, Academic
// Reading test, Writing Task 1 and 2 (no Speaking), for Gold (Gold and Platinum students) or
// Platinum only. Students take each once. A draft can be queued for a Sunday: the database
// publishes it at 06:00 India time.
export default async function MockTestsPage() {
  const supabase = await createClient();
  const [sets, listening, reading, writing] = await Promise.all([
    supabase
      .from("mock_test_sets")
      .select("id, title, test_type, min_plan, status, sort_order, listening_test_id, reading_test_id, writing_t1_task_id, writing_t2_task_id, publish_on, published_at, updated_at")
      .order("sort_order")
      .order("created_at"),
    supabase.from("listening_tests").select("id, title, status").eq("for_mock", true).neq("status", "archived").order("test_no"),
    supabase.from("reading_tests").select("id, title, status").eq("for_mock", true).eq("test_type", "academic").neq("status", "archived").order("test_no"),
    supabase.from("writing_tasks").select("id, title, status, task_no, test_type").eq("for_mock", true).neq("status", "archived").order("created_at"),
  ]);
  if (sets.error) throw new Error(`mock_test_sets failed: ${sets.error.code}`);

  const usedBy = new Map<string, string>();
  for (const s of sets.data ?? [])
    for (const part of [s.listening_test_id, s.reading_test_id, s.writing_t1_task_id, s.writing_t2_task_id]) if (part) usedBy.set(part, s.id);
  const option = (t: { id: string; title: string; status: string }) => ({ id: t.id, title: t.title, published: t.status === "published", usedBy: usedBy.get(t.id) });
  const options: MockPartOptions = {
    listening: (listening.data ?? []).map(option),
    reading: (reading.data ?? []).map(option),
    writing_t1: (writing.data ?? []).filter((t) => t.task_no === 1 && t.test_type === "academic").map(option),
    writing_t2: (writing.data ?? []).filter((t) => t.task_no === 2).map(option),
  };
  // India's date (the queue publishes at 06:00 India time).
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const rows = (sets.data ?? []).map((r) => AdminMockSet.parse(r));
  const published = rows.filter((r) => r.status === "published");
  const queued = rows.filter((r) => r.publish_on).sort((a, b) => a.publish_on!.localeCompare(b.publish_on!));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <ListChecks className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Mock tests</h1>
          <p className="mt-1 text-muted-foreground">
            Full mock tests (Listening, Reading, Writing) made from their own content, taken back to back. Gold students get the ones for Gold; Platinum gets them all. Each
            student takes each one once.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>On the student&rsquo;s page</CardTitle>
          <CardDescription data-testid="mock-sets-summary">
            {published.length} published: {published.filter((r) => r.min_plan === "gold").length} for Gold and Platinum,{" "}
            {published.filter((r) => r.min_plan === "platinum").length} for Platinum only. Academic only for now.
            {queued.length > 0 && <> Queued: {queued.map((r) => `${r.title} (${sundayLabel(r.publish_on!)})`).join(", ")}.</>}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            First make the parts in Listening, Reading and Writing, under their Mock tests tab. Then add a mock test here, choose its four parts, and publish it or queue it for a Sunday
            (published at 06:00 India time).
          </p>
          <NewMockSetButton />
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <p className="text-muted-foreground">No mock tests yet. Add one, choose its four parts, then publish it or queue it.</p>
      ) : (
        <div className="flex flex-col gap-6" data-testid="mock-sets">
          {rows.map((set) => (
            <MockSetEditor key={set.id} set={set} options={options} today={today} queued={queued.filter((r) => r.id !== set.id).map((r) => r.publish_on!)} />
          ))}
        </div>
      )}
    </div>
  );
}
