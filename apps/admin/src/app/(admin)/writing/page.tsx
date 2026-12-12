import type { Metadata } from "next";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { type ContentStatus, contentStatusLabels } from "@prepora/shared/api/admin-reading";
import { writingTaskKind, writingTaskKindLabels, writingTaskKinds } from "@prepora/shared/api/admin-writing";
import { Badge } from "@prepora/ui/components/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { ContentTabs, contentTab } from "@/components/content-tabs";
import { statusBadge } from "@/components/reading/status";
import { TaskForm } from "@/components/writing/task-form";
import { WritingImport } from "@/components/writing/writing-import";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/users";

export const metadata: Metadata = { title: "Writing" };

// M6-A1: Writing tasks, every status, grouped by kind (Task 1, Task 2; old General Training letters apart),
// with a form to start a new one. Staff only (the layout checks; RLS lets staff read drafts).
export default async function WritingTasksPage({ searchParams }: PageProps<"/writing">) {
  const tab = contentTab((await searchParams).tab);
  const supabase = await createClient();
  const { data: tasks, error } = await supabase
    .from("writing_tasks")
    .select("id, task_no, test_type, title, status, source, image_url, updated_at, for_mock")
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`writing_tasks failed: ${error.code}`);
  // Practice tasks, or those made for mock tests (?tab=mock; migration 20270114090000).
  const all = tasks ?? [];
  const shown = all.filter((t) => t.for_mock === (tab === "mock"));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <PenLine className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Writing</h1>
          <p className="mt-1 text-muted-foreground">Task 1 reports (with their chart) and Task 2 essay prompts.</p>
        </div>
      </div>

      <ContentTabs base="/writing" tab={tab} counts={{ practice: all.filter((t) => !t.for_mock).length, mock: all.filter((t) => t.for_mock).length }} />

      {tab !== "mock" && <WritingImport />}

      <Card>
        <CardHeader>
          <CardTitle>{tab === "mock" ? "New mock test task" : "New task"}</CardTitle>
          <CardDescription>
            {tab === "mock"
              ? "For mock tests only (Academic Task 1 or Task 2): students never see it in practice. Publish it here, then choose it on the Mock tests page."
              : "It starts as a draft. Students see it only once you publish it."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TaskForm key={tab} forMock={tab === "mock"} />
        </CardContent>
      </Card>

      {writingTaskKinds.map((kind) => {
        const list = shown.filter((t) => writingTaskKind(t) === kind);
        // Retired: only listed while old General Training letters exist.
        if (kind === "t1_general" && list.length === 0) return null;
        return (
          <section key={kind} aria-label={writingTaskKindLabels[kind]} className="flex flex-col gap-4">
            <h2 className="text-h3">{writingTaskKindLabels[kind]}</h2>
            {list.length === 0 ? (
              <p className="text-muted-foreground">No tasks yet.</p>
            ) : (
              <ul className="divide-y divide-border rounded-2xl border border-border" data-testid={`writing-tasks-${kind}`}>
                {list.map((t) => (
                  <li key={t.id}>
                    <Link href={`/writing/${t.id}`} className="flex flex-col gap-1.5 px-4 py-4 hover:bg-secondary/40 sm:flex-row sm:items-center sm:justify-between">
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="font-medium">{t.title}</span>
                        <span className="text-xs text-muted-foreground">
                          {t.test_type === "general" ? "General Training (retired, hidden from students) · " : ""}
                          {kind === "t1_academic" && !t.image_url ? "No image yet · " : ""}
                          updated {formatDateTime(t.updated_at)}
                        </span>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {t.source === "ai" && <Badge variant="outline">AI</Badge>}
                        <Badge variant={statusBadge(t.status as ContentStatus)}>{contentStatusLabels[t.status as ContentStatus]}</Badge>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
