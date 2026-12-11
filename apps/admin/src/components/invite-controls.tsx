"use client";

import { useState, useTransition } from "react";
import { Mail, Send, UserPlus } from "lucide-react";
import { Button } from "@prepora/ui/components/button";
import { Input } from "@prepora/ui/components/input";
import { Textarea } from "@prepora/ui/components/textarea";
import { toast } from "@prepora/ui/components/sonner";
import { type InviteRequest, type InviteResult, inviteToBeta } from "@/lib/invite-actions";

// M12-A1: the invite controls on admin → Waitlist. Each press invites first (that's what lets the
// person in), then emails; a failed email is listed so it can be resent.

/** The form the table's checkboxes belong to ("Invite selected"). */
export const INVITE_FORM_ID = "invite-selected";

function report(result: InviteResult): boolean {
  if (!result.ok) {
    toast.error(result.message);
    return false;
  }
  const parts = [`${result.invited} invited`, `${result.emailed} emailed`];
  if (result.failed.length) {
    toast.warning(`${parts.join(", ")}. Email failed for ${result.failed.map((f) => f.email).join(", ")}: ${result.failed[0]!.error}`, { duration: 15_000 });
  } else toast.success(`${parts.join(", ")}.`);
  return true;
}

function useInvite() {
  const [pending, start] = useTransition();
  const send = (req: InviteRequest, done?: () => void) =>
    start(async () => {
      if (report(await inviteToBeta(req))) done?.();
    });
  return { pending, send };
}

const selectClass = "h-11 rounded-full border border-input bg-background px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40";

export function InvitePanel({ countries, defaultCountry }: { countries: { code: string; label: string }[]; defaultCountry: string | null }) {
  const { pending, send } = useInvite();
  const [count, setCount] = useState(20);
  const [country, setCountry] = useState(defaultCountry ?? "");
  const [emails, setEmails] = useState("");

  return (
    <section aria-labelledby="invite-heading" className="grid gap-4 rounded-2xl border border-border p-4 lg:grid-cols-2" data-testid="invite-panel">
      <h2 id="invite-heading" className="sr-only">
        Invite to the beta
      </h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (confirm(`Invite and email the next ${count} people${country ? ` from ${countries.find((c) => c.code === country)?.label ?? country}` : ""}?`)) {
            send({ kind: "next", count, country: country || null });
          }
        }}
      >
        <p className="text-sm font-medium">Invite the next people on the list (oldest first)</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1.5 text-sm">
            How many
            <Input type="number" min={1} max={200} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} className="w-24" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Country
            <select value={country} onChange={(e) => setCountry(e.target.value)} className={selectClass}>
              <option value="">Any country</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={pending}>
            <UserPlus /> {pending ? "Inviting…" : "Invite"}
          </Button>
        </div>
      </form>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          send({ kind: "emails", text: emails }, () => setEmails(""));
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Invite by email (people not on the list)
          <Textarea value={emails} onChange={(e) => setEmails(e.target.value)} rows={2} placeholder="one@example.com, two@example.com" />
        </label>
        <Button type="submit" variant="outline" className="self-start" disabled={pending || !emails.trim()}>
          <Mail /> Invite by email
        </Button>
      </form>
    </section>
  );
}

/** Submits the table's checked rows. */
export function InviteSelectedButton() {
  const { pending, send } = useInvite();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => {
        const form = document.getElementById(INVITE_FORM_ID) as HTMLFormElement | null;
        const ids = form ? new FormData(form).getAll("id").map(Number) : [];
        if (!ids.length) return toast.error("Tick the people to invite first.");
        send({ kind: "ids", ids }, () => form?.reset());
      }}
    >
      <UserPlus /> {pending ? "Inviting…" : "Invite selected"}
    </Button>
  );
}

export function ResendButton({ id, email }: { id: number; email: string }) {
  const { pending, send } = useInvite();
  return (
    <Button type="button" variant="ghost" size="sm" disabled={pending} aria-label={`Resend the invite to ${email}`} onClick={() => send({ kind: "resend", id })}>
      <Send /> {pending ? "Sending…" : "Resend"}
    </Button>
  );
}
