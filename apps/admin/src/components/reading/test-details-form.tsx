"use client";

import { useActionState } from "react";
import { plans } from "@prepora/shared/types/profile";
import { Button } from "@prepora/ui/components/button";
import { Input } from "@prepora/ui/components/input";
import { toast } from "@prepora/ui/components/sonner";
import { createListeningTest, updateListeningTest } from "@/lib/listening-actions";
import { type BuilderState, createReadingTest, updateReadingTest } from "@/lib/reading-actions";
import { titleCase } from "@/lib/users";
import { submitKeepingInput } from "../form-submit";
import { selectClass } from "./status";

type Details = { title: string; test_type?: "academic" | "general"; min_plan: string; plan_override: string | null };

/**
 * Title, Academic / General Training (Reading only: Listening is one test for both), and who can
 * open it: by the test's number (the default: Free tests 1–2, Gold 1–30, Platinum all, set on the
 * Reading / Listening page), or a plan picked by hand for this one test, e.g. a bonus test open
 * to Free. Without a test id it creates a new draft and opens it in the builder.
 *
 * A new test has no Title field: the database numbers it and names it ("Academic Test 3",
 * for Listening too). It can be renamed afterwards in the builder.
 */
export function TestDetailsForm({
  module = "reading",
  testId,
  details,
  forMock = false,
}: {
  module?: "reading" | "listening";
  testId?: string;
  details?: Details;
  /** A mock-only test (Academic; no plan: the mock test decides who takes it). */
  forMock?: boolean;
}) {
  const [state, action, pending] = useActionState(async (prev: BuilderState, form: FormData) => {
    const result =
      module === "reading"
        ? testId
          ? await updateReadingTest(prev, form)
          : await createReadingTest(prev, form)
        : testId
          ? await updateListeningTest(prev, form)
          : await createListeningTest(prev, form);
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
    return result;
  }, { ok: true, message: "" });
  const errors = state.fieldErrors ?? {};
  const id = (name: string) => `${testId ?? "new"}-${name}`;
  const askTitle = Boolean(testId);
  // Reading's new form: Type, Plan, button. Listening's: Plan, button (2fr / auto, an existing class).
  const cols = forMock
    ? askTitle
      ? "sm:grid-cols-[2fr_auto]"
      : "sm:grid-cols-[auto]"
    : module === "reading"
      ? askTitle
        ? "sm:grid-cols-[2fr_1fr_1fr_auto]"
        : "sm:grid-cols-[2fr_1fr_auto]"
      : askTitle
        ? "sm:grid-cols-[2fr_1fr_auto]"
        : "sm:grid-cols-[2fr_auto]";

  return (
    <form onSubmit={submitKeepingInput(action)} className={`grid gap-4 sm:items-end ${cols}`} aria-label="Test details">
      {testId && <input type="hidden" name="test_id" value={testId} />}
      {forMock && (
        <>
          <input type="hidden" name="for_mock" value="1" />
          <input type="hidden" name="plan_override" value="" />
          {module === "reading" && <input type="hidden" name="test_type" value={details?.test_type ?? "academic"} />}
        </>
      )}
      {askTitle && (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id("title")} className="text-sm font-medium">
          Title
        </label>
        <Input
          id={id("title")}
          name="title"
          required
          maxLength={200}
          defaultValue={details?.title}
          placeholder={forMock ? "Mock Test 3" : "Academic Test 3"}
          aria-invalid={errors.title ? true : undefined}
          className="h-11"
        />
        {errors.title && <span className="text-xs text-destructive">{errors.title}</span>}
      </div>
      )}
      {module === "reading" && !forMock && (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id("type")} className="text-sm font-medium">
          Type
        </label>
        <select id={id("type")} name="test_type" defaultValue={details?.test_type ?? "academic"} className={selectClass}>
          <option value="academic">Academic</option>
          <option value="general">General Training</option>
        </select>
      </div>
      )}
      {!forMock && (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id("plan")} className="text-sm font-medium">
          Who can open it
        </label>
        <select id={id("plan")} name="plan_override" defaultValue={details?.plan_override ?? ""} className={selectClass}>
          <option value="">By test number{details && !details.plan_override ? ` (${titleCase(details.min_plan)})` : ""}</option>
          {plans.map((p) => (
            <option key={p} value={p}>
              {titleCase(p)} and up, set by hand
            </option>
          ))}
        </select>
      </div>
      )}
      <Button type="submit" disabled={pending} className="h-11">
        {pending ? "Saving…" : testId ? "Save details" : forMock ? "Create mock test" : "Create test"}
      </Button>
    </form>
  );
}
