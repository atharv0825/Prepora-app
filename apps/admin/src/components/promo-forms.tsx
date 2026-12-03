"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@prepora/ui/components/button";
import { Input } from "@prepora/ui/components/input";
import { toast } from "@prepora/ui/components/sonner";
import { type PromoActionState, reverseReferral, savePromoCode, setPromoActive, updateReferralProgram } from "@/lib/promo-actions";

// M11.5-A1: the admin forms for promo codes and referrals.

export type PromoFormValues = {
  id?: string;
  code: string;
  description: string;
  kind: "credits" | "percent" | "fixed";
  credits: number | null;
  credit_days: number | null;
  percent_off: number | null;
  amount_off_minor: number | null;
  currency: string | null;
  product_kinds: string[] | null;
  plan_ids: string[] | null;
  countries: string[] | null;
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  max_per_user: number;
  active: boolean;
};

const EMPTY: PromoFormValues = {
  code: "", description: "", kind: "credits", credits: 25, credit_days: 30, percent_off: null, amount_off_minor: null, currency: "INR",
  product_kinds: null, plan_ids: null, countries: null, starts_at: null, ends_at: null, max_uses: null, max_per_user: 1, active: true,
};

const toLocal = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : "");

function useToastAction(fn: (prev: PromoActionState, form: FormData) => Promise<PromoActionState>) {
  return useActionState(async (prev: PromoActionState, form: FormData) => {
    const r = await fn(prev, form);
    if (r.ok) toast.success(r.message);
    else toast.error(r.message);
    return r;
  }, { ok: true, message: "" });
}

function Field({ label, error, children, hint }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {error ? <span className="text-xs text-destructive">{error}</span> : hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

/** Create a code (no `initial`) or edit one. */
export function PromoCodeForm({ initial, plans }: { initial?: PromoFormValues; plans: { id: string; name: string }[] }) {
  const v = initial ?? EMPTY;
  const [kind, setKind] = useState(v.kind);
  const [state, action, pending] = useToastAction(savePromoCode);
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} key={initial ? undefined : state.savedAt} className="grid gap-4 sm:grid-cols-2" data-testid="promo-form">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <Field label="Code" error={e.code} hint="Letters, digits and dashes; students type it in any case.">
        <Input name="code" defaultValue={v.code} required className="uppercase" maxLength={30} />
      </Field>
      <Field label="Description (admins only)" error={e.description}>
        <Input name="description" defaultValue={v.description} maxLength={200} />
      </Field>
      <Field label="What it gives" error={e.kind}>
        <select name="kind" value={kind} onChange={(ev) => setKind(ev.target.value as PromoFormValues["kind"])} className="h-9 rounded-md border border-input bg-background px-3">
          <option value="credits">Credits</option>
          <option value="percent">Percentage off at checkout</option>
          <option value="fixed">Amount off at checkout</option>
        </select>
      </Field>
      {kind === "credits" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Credits" error={e.credits}>
            <Input name="credits" type="number" min={1} max={10000} defaultValue={v.credits ?? ""} />
          </Field>
          <Field label="Lasting (days)" error={e.credit_days}>
            <Input name="credit_days" type="number" min={1} max={3650} defaultValue={v.credit_days ?? ""} />
          </Field>
        </div>
      )}
      {kind === "percent" && (
        <Field label="Percent off" error={e.percent_off}>
          <Input name="percent_off" type="number" min={1} max={100} defaultValue={v.percent_off ?? ""} />
        </Field>
      )}
      {kind === "fixed" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount off" error={e.amount_off_minor}>
            <Input name="amount_off" type="number" min={0.01} step={0.01} defaultValue={v.amount_off_minor ? v.amount_off_minor / 100 : ""} />
          </Field>
          <Field label="Currency" error={e.currency}>
            <select name="currency" defaultValue={v.currency ?? "INR"} className="h-9 rounded-md border border-input bg-background px-3">
              <option value="INR">INR</option>
              <option value="USD">USD</option>
            </select>
          </Field>
        </div>
      )}
      {kind !== "credits" && (
        <fieldset className="flex flex-col gap-2 text-sm sm:col-span-2">
          <legend className="font-medium">Applies to (none ticked = everything)</legend>
          <div className="flex flex-wrap gap-4">
            {[["subscription", "Monthly plans"], ["exam_pack", "Exam packs"], ["topup", "Top-ups"]].map(([k, label]) => (
              <label key={k} className="flex items-center gap-2">
                <input type="checkbox" name="product_kinds" value={k} defaultChecked={v.product_kinds?.includes(k)} /> {label}
              </label>
            ))}
            {plans.map((p) => (
              <label key={p.id} className="flex items-center gap-2">
                <input type="checkbox" name="plan_ids" value={p.id} defaultChecked={v.plan_ids?.includes(p.id)} /> {p.name} only
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Field label="Countries" error={e.countries} hint="Two-letter codes, e.g. IN, NP. Empty = everywhere.">
        <Input name="countries" defaultValue={v.countries?.join(", ") ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Uses in total" error={e.max_uses} hint="Empty = no limit">
          <Input name="max_uses" type="number" min={1} defaultValue={v.max_uses ?? ""} />
        </Field>
        <Field label="Uses per student" error={e.max_per_user}>
          <Input name="max_per_user" type="number" min={1} max={100} defaultValue={v.max_per_user} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts (UTC)" error={e.starts_at}>
          <Input name="starts_at" type="datetime-local" defaultValue={toLocal(v.starts_at)} />
        </Field>
        <Field label="Ends (UTC)" error={e.ends_at}>
          <Input name="ends_at" type="datetime-local" defaultValue={toLocal(v.ends_at)} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={v.active} /> Active
      </label>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : v.id ? "Save changes" : "Create code"}
        </Button>
      </div>
    </form>
  );
}

export function PromoActiveButton({ id, active }: { id: string; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await setPromoActive(id, !active);
          if (r.ok) toast.success(r.message);
          else toast.error(r.message);
        })
      }
    >
      {active ? "Pause" : "Resume"}
    </Button>
  );
}

export function ReferralRulesForm({ rules }: { rules: { enabled: boolean; referrer_credits: number; invitee_credits: number; credit_days: number; monthly_cap: number } }) {
  const [state, action, pending] = useToastAction(updateReferralProgram);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-5" data-testid="referral-rules">
      <Field label="Referrer gets (credits)" error={e.referrer_credits}>
        <Input name="referrer_credits" type="number" min={0} max={1000} defaultValue={rules.referrer_credits} />
      </Field>
      <Field label="Friend gets (credits)" error={e.invitee_credits}>
        <Input name="invitee_credits" type="number" min={0} max={1000} defaultValue={rules.invitee_credits} />
      </Field>
      <Field label="Credits last (days)" error={e.credit_days}>
        <Input name="credit_days" type="number" min={1} max={3650} defaultValue={rules.credit_days} />
      </Field>
      <Field label="Rewards per referrer a month" error={e.monthly_cap}>
        <Input name="monthly_cap" type="number" min={0} max={1000} defaultValue={rules.monthly_cap} />
      </Field>
      <div className="flex flex-col justify-end gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="enabled" defaultChecked={rules.enabled} /> Program on
        </label>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save rules"}
        </Button>
      </div>
    </form>
  );
}

export function ReverseReferralForm({ id }: { id: string }) {
  const [state, action, pending] = useToastAction(reverseReferral);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="sr-only" htmlFor={`note-${id}`}>
        Why reverse it?
      </label>
      <Input id={`note-${id}`} name="note" placeholder="Why? (audited)" className="h-8 w-40" aria-invalid={Boolean(state.fieldErrors?.note) || undefined} />
      <Button type="submit" size="sm" variant="destructive" disabled={pending}>
        Reverse
      </Button>
    </form>
  );
}
