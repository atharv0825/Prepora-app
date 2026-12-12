"use client";

import { useActionState } from "react";
import { DIFFICULTIES, type Difficulty, difficultyLabels, SUGGESTED_TOPICS } from "@prepora/shared/api/content-tags";
import { Button } from "@prepora/ui/components/button";
import { Input } from "@prepora/ui/components/input";
import { toast } from "@prepora/ui/components/sonner";
import type { BuilderState } from "@/lib/builder-server";
import { type ContentTable, setContentTags } from "@/lib/content-tags-actions";
import { submitKeepingInput } from "./form-submit";
import { selectClass } from "./reading/status";

/**
 * Difficulty (Normal / Medium / Hard) and topic of one practice item: what students filter each
 * section by. Topic is free text with common IELTS themes suggested; empty = no topic. An imported
 * draft can set both too ("Difficulty: Hard", "Topic: Environment").
 */
export function ContentTagsForm({ table, id, difficulty, topic }: { table: ContentTable; id: string; difficulty: Difficulty; topic: string | null }) {
  const [state, action, pending] = useActionState(async (prev: BuilderState, form: FormData) => {
    const result = await setContentTags(prev, form);
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
    return result;
  }, { ok: true, message: "" });
  const errors = state.fieldErrors ?? {};
  const field = (name: string) => `${id}-tags-${name}`;

  return (
    <form onSubmit={submitKeepingInput(action)} className="grid gap-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end" aria-label="Difficulty and topic" data-testid="content-tags-form">
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={field("difficulty")} className="text-sm font-medium">
          Difficulty
        </label>
        <select id={field("difficulty")} name="difficulty" defaultValue={difficulty} className={selectClass}>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {difficultyLabels[d]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={field("topic")} className="text-sm font-medium">
          Topic
        </label>
        <Input
          id={field("topic")}
          name="topic"
          defaultValue={topic ?? ""}
          list={field("topics")}
          maxLength={60}
          placeholder="e.g. Environment (optional)"
          aria-invalid={errors.topic ? true : undefined}
          className="h-10"
        />
        <datalist id={field("topics")}>
          {SUGGESTED_TOPICS.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        {errors.topic && <span className="text-xs text-destructive">{errors.topic}</span>}
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
