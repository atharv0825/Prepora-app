import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { AdminMockSet, type MockPartOptions } from "@prepora/shared/api/admin-mock";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { MockSetEditor, NewMockSetButton } from "@/components/mock/mock-set-editor";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Mock tests" };

// Mock tests built by staff (migration 20270113090000_mock_test_sets.sql): each is a fixed
// Listening test, Academic Reading test, Writing Task 1 and 2 and a Speaking Part 2 cue card,
// for Gold (Gold and Platinum students) or Platinum only. Students take each once.
export default async function MockTestsPage() {
  const supabase = await createClient();
  const [sets, listening, reading, writing, speaking] = await Promise.all([
    supabase
      .from("mock_test_sets")
      .select("id, title, test_type, min_plan, status, sort_order, listening_test_id, reading_test_id, writing_t1_task_id, writing_t2_task_id, speaking_card_id, published_at, updated_at")
      .order("sort_order")
      .order("created_at"),
    supabase.from("listening_tests").select("id, title, status").neq("status", "archived").order("title"),
    supabase.from("reading_tests").select("id, title, status").eq("test_type", "academic").neq("status", "archived").order("title"),
    supabase.from("writing_tasks").select("id, title, status, task_no, test_type").neq("status", "archived").order("title"),
    supabase.from("speaking_topics").select("id, title, status, part, parent_topic_id").in("part", [2, 3]).neq("status", "archived").order("title"),
  ]);
  if (sets.error) throw new Error(`mock_test_sets failed: ${sets.error.code}`);

  const discussed = new Set((speaking.data ?? []).filter((t) => t.part === 3 && t.status === "published").map((t) => t.parent_topic_id));
  const options: MockPartOptions = {
    listening: (listening.data ?? []).map((t) => ({ id: t.id, title: t.title, published: t.status === "published" })),
    reading: (reading.data ?? []).map((t) => ({ id: t.id, title: t.title, published: t.status === "published" })),
    writing_t1: (writing.data ?? [])
      .filter((t) => t.task_no === 1 && t.test_type === "academic")
      .map((t) => ({ id: t.id, title: t.title, published: t.status === "published" })),
    writing_t2: (writing.data ?? []).filter((t) => t.task_no === 2).map((t) => ({ id: t.id, title: t.title, published: t.status === "published" })),
    speaking_card: (speaking.data ?? [])
      .filter((t) => t.part === 2)
      .map((t) => ({
        id: t.id,
        title: t.title,
        published: t.status === "published" && discussed.has(t.id),
        note: t.status === "published" && !discussed.has(t.id) ? "no Part 3" : undefined,
      })),
  };
  const rows = (sets.data ?? []).map((r) => AdminMockSet.parse(r));
  const published = rows.filter((r) => r.status === "published");

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <ListChecks className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Mock tests</h1>
          <p className="mt-1 text-muted-foreground">
            Full mock tests with fixed content, taken back to back. Gold students get the ones for Gold; Platinum gets them all. Each student takes each one once.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>On the student&rsquo;s page</CardTitle>
          <CardDescription data-testid="mock-sets-summary">
            {published.length} published: {published.filter((r) => r.min_plan === "gold").length} for Gold and Platinum,{" "}
            {published.filter((r) => r.min_plan === "platinum").length} for Platinum only. Academic only for now.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NewMockSetButton />
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <p className="text-muted-foreground">No mock tests yet. Add one, choose its five parts, then publish it.</p>
      ) : (
        <div className="flex flex-col gap-6" data-testid="mock-sets">
          {rows.map((set) => (
            <MockSetEditor key={set.id} set={set} options={options} />
          ))}
        </div>
      )}
    </div>
  );
}
