"use client";

import { useActionState, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { type AdminMockSet, MOCK_PARTS, type MockPartOptions, mockPlanLabels, mockSetPublishProblems } from "@prepora/shared/api/admin-mock";
import { type ContentStatus, contentStatusLabels } from "@prepora/shared/api/admin-reading";
import { Badge } from "@prepora/ui/components/badge";
import { Button } from "@prepora/ui/components/button";
import { Input } from "@prepora/ui/components/input";
import { toast } from "@prepora/ui/components/sonner";
import type { BuilderState } from "@/lib/builder-server";
import { createMockSet, deleteMockSet, saveMockSet, setMockSetStatus } from "@/lib/mock-set-actions";
import { selectClass, statusBadge } from "../reading/status";
import { submitKeepingInput } from "../form-submit";

export function NewMockSetButton() {
  const [pending, start] = useTransition();
  return (
    <Button
      onClick={() =>
        start(async () => {
          const r = await createMockSet();
          if (r.ok) toast.success(r.message);
          else toast.error(r.message);
        })
      }
      disabled={pending}
      data-testid="new-mock-set"
    >
      <Plus /> {pending ? "Adding…" : "New mock test"}
    </Button>
  );
}

/** One mock test: name, plan, order, the five parts, and its status buttons. */
export function MockSetEditor({ set, options }: { set: AdminMockSet; options: MockPartOptions }) {
  const [state, action, saving] = useActionState(async (prev: BuilderState, form: FormData) => {
    const result = await saveMockSet(prev, form);
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
    return result;
  }, { ok: true, message: "" });
  const errors = state.fieldErrors ?? {};
  const [parts, setParts] = useState<Record<string, string>>(() =>
    Object.fromEntries(MOCK_PARTS.map((p) => [p.key, set[p.key] ?? ""])),
  );
  const dirty = MOCK_PARTS.some((p) => (set[p.key] ?? "") !== parts[p.key]);
  const problems = mockSetPublishProblems(set, options);
  const [pending, start] = useTransition();
  const id = (name: string) => `mock-${set.id}-${name}`;

  function changeStatus(to: ContentStatus) {
    start(async () => {
      const r = await setMockSetStatus(set.id, to);
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    });
  }

  function remove() {
    if (!window.confirm(`Delete "${set.title}"?`)) return;
    start(async () => {
      const r = await deleteMockSet(set.id);
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    });
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-border p-5" aria-label={set.title} data-testid="mock-set">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-h3">
          {set.title}
          <Badge variant={statusBadge(set.status)}>{contentStatusLabels[set.status]}</Badge>
          <Badge variant="outline">{mockPlanLabels[set.min_plan]}</Badge>
        </h2>
        <div className="flex flex-wrap gap-2">
          {set.status !== "published" && (
            <Button
              size="sm"
              onClick={() => changeStatus("published")}
              disabled={pending || dirty || problems.length > 0}
              title={dirty ? "Save first" : problems[0]}
              data-testid="publish-mock-set"
            >
              Publish
            </Button>
          )}
          {set.status === "published" && (
            <Button size="sm" variant="outline" onClick={() => changeStatus("draft")} disabled={pending}>
              Back to draft
            </Button>
          )}
          {set.status !== "archived" && set.status !== "draft" && (
            <Button size="sm" variant="ghost" onClick={() => changeStatus("archived")} disabled={pending}>
              Archive
            </Button>
          )}
          {set.status === "archived" && (
            <Button size="sm" variant="outline" onClick={() => changeStatus("draft")} disabled={pending}>
              Restore as draft
            </Button>
          )}
          {set.status !== "published" && (
            <Button size="sm" variant="ghost" onClick={remove} disabled={pending}>
              Delete
            </Button>
          )}
        </div>
      </div>

      <form onSubmit={submitKeepingInput(action)} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="id" value={set.id} />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Name</span>
          <Input id={id("title")} name="title" defaultValue={set.title} maxLength={200} required className="h-11" aria-invalid={errors.title ? true : undefined} />
          {errors.title && <span className="text-xs text-destructive">{errors.title}</span>}
        </label>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Who can take it</span>
            <select name="min_plan" defaultValue={set.min_plan} className={selectClass}>
              <option value="gold">{mockPlanLabels.gold}</option>
              <option value="platinum">{mockPlanLabels.platinum}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Order</span>
            <Input name="sort_order" type="number" min={1} max={99} defaultValue={set.sort_order} className="h-11" />
          </label>
        </div>

        {MOCK_PARTS.map((part) => (
          <label key={part.key} className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">{part.label}</span>
            <select
              name={part.key}
              value={parts[part.key]}
              onChange={(e) => setParts((p) => ({ ...p, [part.key]: e.target.value }))}
              className={selectClass}
              aria-invalid={errors[part.key] ? true : undefined}
              data-testid={`mock-${part.options}`}
            >
              <option value="">Choose…</option>
              {options[part.options].map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                  {o.published ? "" : o.note ? ` (${o.note})` : " (not published)"}
                </option>
              ))}
            </select>
          </label>
        ))}

        <div className="flex flex-col gap-2 sm:col-span-2">
          <p className="text-xs text-muted-foreground">
            Speaking: Part 1 is any question set; Part 3 is a discussion of this card. Platinum students take all three with the voice examiner.
          </p>
          {set.status !== "published" && problems.length > 0 && !dirty && (
            <ul className="list-disc pl-5 text-sm text-amber-700" data-testid="mock-set-problems">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          {set.status === "published" && (
            <p className="text-xs text-amber-700">Published: changes reach students straight away. Once a student has started it, its parts can&rsquo;t change: add a new mock test instead.</p>
          )}
          <div>
            <Button type="submit" variant="outline" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
