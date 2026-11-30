import type { Metadata } from "next";
import { Boxes, CircleAlert } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { createClient } from "@/lib/supabase/server";
import { lowStockSummary, STOCK_DAILY, STOCK_WARN_DAYS, type StockCounts, stockRows } from "@/lib/content-stock";

export const metadata: Metadata = { title: "Content stock" };

// M10-A1: how many days of NEW full tests the published content gives a Platinum student (4 a day
// in each section), per section and test type; sections under 30 days are flagged. Staff only
// (layout + RLS: staff read every test). Counts only published content.
export default async function ContentStockPage() {
  const supabase = await createClient();
  const count = async (q: PromiseLike<{ count: number | null; error: { code: string } | null }>) => {
    const { count: n, error } = await q;
    if (error) throw new Error(`content stock count failed: ${error.code}`);
    return n ?? 0;
  };
  const head = { count: "exact" as const, head: true };
  const [readingAc, readingGt, listening, t1Ac, t1Gt, t2, p1, p2, p3] = await Promise.all([
    count(supabase.from("reading_tests").select("id", head).eq("status", "published").eq("test_type", "academic")),
    count(supabase.from("reading_tests").select("id", head).eq("status", "published").eq("test_type", "general")),
    count(supabase.from("listening_tests").select("id", head).eq("status", "published")),
    count(supabase.from("writing_tasks").select("id", head).eq("status", "published").eq("task_no", 1).eq("test_type", "academic")),
    count(supabase.from("writing_tasks").select("id", head).eq("status", "published").eq("task_no", 1).eq("test_type", "general")),
    count(supabase.from("writing_tasks").select("id", head).eq("status", "published").eq("task_no", 2)),
    count(supabase.from("speaking_topics").select("id", head).eq("status", "published").eq("part", 1)),
    count(supabase.from("speaking_topics").select("id", head).eq("status", "published").eq("part", 2)),
    count(supabase.from("speaking_topics").select("id", head).eq("status", "published").eq("part", 3)),
  ]);
  const counts: StockCounts = {
    reading: { academic: readingAc, general: readingGt },
    listening,
    writing: { t1Academic: t1Ac, t1General: t1Gt, t2 },
    speaking: { p1, p2, p3 },
  };
  const rows = stockRows(counts);
  const low = lowStockSummary(rows);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <Boxes className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Content stock</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            A Platinum student can start {STOCK_DAILY} new full tests a day in every section. This is how many days of new tests the published content gives them; the scarcest part of a
            section decides. Publish more before a section drops below {STOCK_WARN_DAYS} days.
          </p>
        </div>
      </div>

      {low.length > 0 && (
        <div role="alert" className="flex gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm" data-testid="stock-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <div>
            <p className="font-medium">
              {low.length} {low.length === 1 ? "section is" : "sections are"} under {STOCK_WARN_DAYS} days:
            </p>
            <ul className="mt-1 list-disc pl-5">
              {low.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/40 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Section</th>
              <th className="px-4 py-3 font-medium">Test type</th>
              <th className="px-4 py-3 font-medium">Published</th>
              <th className="px-4 py-3 text-right font-medium">Days of new tests</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={`${r.module}-${r.testType}`} data-testid="stock-row" data-low={r.low}>
                <td className="px-4 py-3 font-medium">{r.module}</td>
                <td className="px-4 py-3">{r.testType === "Both" ? "Academic and General Training" : r.testType}</td>
                <td className="px-4 py-3">
                  {r.pieces.map((p) => `${p.label === "Tests" ? "" : `${p.label}: `}${p.count}`).join(" · ")}
                  {r.limitedBy && <span className="block text-xs text-muted-foreground">Limited by {r.limitedBy}</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="inline-flex items-center gap-2">
                    <span className="text-lg font-semibold tabular-nums">{r.days}</span>
                    {r.low ? <Badge variant="destructive">Low</Badge> : <Badge variant="secondary">OK</Badge>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
