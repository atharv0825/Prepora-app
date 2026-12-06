"use client";

import { useActionState } from "react";
import { Button } from "@prepora/ui/components/button";
import { Input } from "@prepora/ui/components/input";
import { toast } from "@prepora/ui/components/sonner";
import { type AccessState, saveTestAccess } from "@/lib/test-access-actions";
import { submitKeepingInput } from "../form-submit";

/**
 * Which tests each plan opens, by number: Free tests 1..N, Gold 1..M (empty = all), Platinum all.
 * A test with a plan picked by hand (its Details) keeps that plan. Admins only (the server checks).
 */
export function TestAccessForm({ module, freeTests, goldTests }: { module: "reading" | "listening"; freeTests: number; goldTests: number | null }) {
  const [state, action, pending] = useActionState(
    async (prev: AccessState, form: FormData) => {
      const result = await saveTestAccess(prev, form);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      return result;
    },
    { ok: true, message: "" },
  );
  const errors = state.fieldErrors ?? {};
  return (
    <form onSubmit={submitKeepingInput(action)} className="grid gap-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end" aria-label="Plan access by test number">
      <input type="hidden" name="module" value={module} />
      <Limit name="free_tests" label="Free: tests 1 to" value={freeTests} error={errors.free_tests} required />
      <Limit name="gold_tests" label="Gold: tests 1 to" value={goldTests} error={errors.gold_tests} placeholder="All" />
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Platinum</span>
        <span className="flex h-11 items-center text-sm text-muted-foreground">Every test</span>
      </div>
      <Button type="submit" disabled={pending} className="h-11">
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}

function Limit({ name, label, value, error, required, placeholder }: { name: string; label: string; value: number | null; error?: string; required?: boolean; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`access-${name}`} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={`access-${name}`}
        name={name}
        type="number"
        min={0}
        max={10000}
        required={required}
        placeholder={placeholder}
        defaultValue={value ?? ""}
        aria-invalid={error ? true : undefined}
        className="h-11"
      />
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
