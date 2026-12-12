import type { Metadata } from "next";
import { Ticket } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { promoSummary } from "@prepora/shared/api/promo";
import { PromoActiveButton, PromoCodeForm, type PromoCountry, type PromoFormValues } from "@/components/promo-forms";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Promo codes" };

// M11.5-A1: create, edit, pause and resume promo codes; uses, credits given and money saved per code.
// Admins only (admin_list_promo_codes checks is_admin()); every change is audited.

type Row = PromoFormValues & { id: string; uses: number; credits_granted: number; saved: Record<string, number>; created_at: string };

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);

function status(r: Row): { label: string; variant: "secondary" | "destructive" | "default" } {
  const now = Date.now();
  if (!r.active) return { label: "Paused", variant: "secondary" };
  if (r.ends_at && Date.parse(r.ends_at) <= now) return { label: "Ended", variant: "secondary" };
  if (r.starts_at && Date.parse(r.starts_at) > now) return { label: "Scheduled", variant: "secondary" };
  if (r.max_uses !== null && r.uses >= r.max_uses) return { label: "Used up", variant: "destructive" };
  return { label: "Live", variant: "default" };
}

export default async function PromoCodesPage() {
  const supabase = await createClient();
  const [{ data, error }, { data: plans }, { data: regions }] = await Promise.all([
    supabase.rpc("admin_list_promo_codes"),
    supabase.from("plans").select("id, name").neq("id", "free").order("id"),
    supabase.from("country_regions").select("country_code, is_enabled"),
  ]);
  if (error) {
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-h2">Promo codes</h1>
        <p className="text-muted-foreground">{error.code === "42501" ? "Only admins can manage promo codes." : "Promo codes couldn't be loaded just now."}</p>
      </div>
    );
  }
  const rows = (data ?? []) as unknown as Row[];
  const planList = (plans ?? []).map((p) => ({ id: p.id as string, name: p.name as string }));
  // The Countries dropdown: every country we know, by name (open ones first in the picker).
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const countryList: PromoCountry[] = (regions ?? [])
    .map((r) => ({ code: r.country_code, name: names.of(r.country_code) ?? r.country_code, open: r.is_enabled }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        <span className="mint grid size-12 place-items-center rounded-2xl border border-border bg-background">
          <Ticket className="size-5" strokeWidth={1.5} aria-hidden />
        </span>
        <div>
          <h1 className="text-h2">Promo codes</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            Credits codes are redeemed by students on the Plans page. Discount codes (percent or amount off) are entered at checkout. A code
            can be limited by product, plan, country, dates and number of uses.
          </p>
        </div>
      </div>

      <section aria-labelledby="new-code" className="flex flex-col gap-4 rounded-2xl border border-border p-5">
        <h2 id="new-code" className="text-h3">
          New code
        </h2>
        <PromoCodeForm plans={planList} countries={countryList} />
      </section>

      <section aria-labelledby="codes" className="flex flex-col gap-3">
        <h2 id="codes" className="text-h3">
          Codes
        </h2>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">No codes yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border">
            {rows.map((r) => {
              const s = status(r);
              const saved = Object.entries(r.saved ?? {}).map(([c, m]) => money(m, c));
              return (
                <li key={r.id} className="flex flex-col gap-3 p-4" data-testid="promo-row">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="font-mono text-base font-semibold">{r.code}</span>
                      <span className="text-sm text-muted-foreground">
                        {promoSummary(r)}
                        {r.description ? ` · ${r.description}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm tabular-nums">
                        {r.uses}
                        {r.max_uses !== null ? ` / ${r.max_uses}` : ""} uses
                        {r.credits_granted > 0 ? ` · ${r.credits_granted} credits given` : ""}
                        {saved.length ? ` · saved ${saved.join(", ")}` : ""}
                      </span>
                      <Badge variant={s.variant}>{s.label}</Badge>
                      <PromoActiveButton id={r.id} active={r.active} />
                    </div>
                  </div>
                  <details>
                    <summary className="cursor-pointer text-sm font-medium">Edit</summary>
                    <div className="pt-4">
                      <PromoCodeForm initial={r} plans={planList} countries={countryList} />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
