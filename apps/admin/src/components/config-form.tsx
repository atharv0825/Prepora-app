"use client";

import { useActionState } from "react";
import { Button } from "@prepora/ui/components/button";
import { Input } from "@prepora/ui/components/input";
import { toast } from "@prepora/ui/components/sonner";
import { type ConfigState, saveAppConfig } from "@/lib/config-actions";

type Values = {
  maintenance_mode: boolean;
  maintenance_message: string;
  banner_active: boolean;
  banner_text: string;
  banner_tone: "info" | "warning";
  beta_mode: boolean;
};

function Switch({ name, label, hint, defaultChecked }: { name: string; label: string; hint: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 size-4" />
      <span className="flex flex-col">
        <span className="font-medium">{label}</span>
        <span className="text-sm text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

/** M11-A1: maintenance mode, the announcement banner and beta mode, saved together (audited). */
export function ConfigForm({ values }: { values: Values }) {
  const [state, action, pending] = useActionState(async (prev: ConfigState, form: FormData) => {
    const r = await saveAppConfig(prev, form);
    if (r.ok) toast.success(r.message);
    else toast.error(r.message);
    return r;
  }, { ok: true, message: "" });
  const e = state.fieldErrors ?? {};

  return (
    <form action={action} className="flex flex-col gap-6" data-testid="config-form">
      <section className="flex flex-col gap-3 rounded-2xl border border-border p-5">
        <h2 className="text-h3">Maintenance mode</h2>
        <Switch name="maintenance_mode" label="Close the app for students" hint="Students see a “we’ll be right back” page; admins and editors still get in. The public site stays up." defaultChecked={values.maintenance_mode} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Message (optional)</span>
          <Input name="maintenance_message" defaultValue={values.maintenance_message} maxLength={300} placeholder="Back at 6 pm IST" />
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-border p-5">
        <h2 className="text-h3">Announcement banner</h2>
        <Switch name="banner_active" label="Show a banner above the app" hint="One line on every page of the student app." defaultChecked={values.banner_active} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Text</span>
          <Input name="banner_text" defaultValue={values.banner_text} maxLength={200} aria-invalid={Boolean(e.banner_text) || undefined} />
          {e.banner_text && <span className="text-xs text-destructive">{e.banner_text}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Style</span>
          <select name="banner_tone" defaultValue={values.banner_tone} className="h-9 w-48 rounded-md border border-input bg-background px-3">
            <option value="info">Information (green)</option>
            <option value="warning">Warning (amber)</option>
          </select>
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-border p-5">
        <h2 className="text-h3">Beta mode</h2>
        <Switch
          name="beta_mode"
          label="Invite only"
          hint="New accounts need a waitlist invite to use the app; others see “you’re on the list”. Accounts that exist when you turn it on keep working."
          defaultChecked={values.beta_mode}
        />
      </section>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save config"}
        </Button>
      </div>
    </form>
  );
}
