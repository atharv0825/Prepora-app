"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Check, Info } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { buttonVariants } from "@prepora/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { cn } from "@prepora/ui/lib/utils";
import { Reveal } from "./reveal";
import "./motion.css";

// The three plan cards with a Monthly / 3-month exam pack switch, for the landing page's pricing
// section and the /pricing page. Switching replays a short entrance on the price and features.

type Term = "month" | "pack";

/** A feature line; with a hint, it explains itself on hover, focus or tap. */
export type PlanFeature = string | { text: string; hint: string };

export type PlanOffer = { price: string; note: string; features: PlanFeature[]; footnote?: string };

/** What AI credits are, for the credits line on every plan. */
export const CREDITS_HINT =
  "AI credits pay for AI scoring. You need them for Speaking practice on every plan: each answer the AI scores uses a few. Top-ups add more at any time.";

export type PlanCardData = {
  id: string;
  name: string;
  blurb: string;
  month: PlanOffer;
  /** The 3-month exam pack; a plan without one (Free) shows its monthly offer either way. */
  pack?: PlanOffer;
  popular?: boolean;
};

/** `center`: the Monthly / exam pack switch centred above the cards (the /pricing page). */
export function PlanCards({ plans, cta, center = false }: { plans: PlanCardData[]; cta: { label: string; href: string }; center?: boolean }) {
  const [term, setTerm] = useState<Term>("month");
  const hasPacks = plans.some((p) => p.pack);

  return (
    <div className="flex flex-col gap-8">
      {hasPacks && (
        <div role="radiogroup" aria-label="How to pay" className={cn("inline-flex w-fit rounded-full border border-border bg-card p-1 text-sm shadow-sm", center && "self-center")}>
          {(
            [
              ["month", "Monthly"],
              ["pack", "3-month exam pack"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={term === value}
              onClick={() => setTerm(value)}
              data-testid={`pricing-term-${value}`}
              className={cn(
                "rounded-full px-4 py-2 font-medium transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                term === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <ul className="grid gap-4 lg:grid-cols-3" data-testid="pricing-plans">
        {plans.map((p, i) => {
          const offer = (term === "pack" && p.pack) || p.month;
          return (
            <li key={p.id}>
              <Reveal from="scale" delay={i * 120} className="h-full">
                <Card variant={p.popular ? "inverted" : "default"} className={cn("motion-lift relative h-full overflow-hidden", p.popular && "ring-1 ring-brand-primary/40")}>
                  {p.popular && (
                    // A slow glow behind the popular card's corner.
                    <span aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-48 animate-drift rounded-full bg-brand-primary/25 blur-3xl" />
                  )}
                  <CardHeader className="relative">
                    <CardTitle className="flex items-center gap-2 text-xl">
                      {p.name}
                      {p.popular && <Badge variant="outline" className="border-brand-primary bg-brand-primary/15">Most popular</Badge>}
                    </CardTitle>
                    <CardDescription>{p.blurb}</CardDescription>
                    {/* key: a new term replays the entrance. */}
                    <p key={`${p.id}-${term}-price`} className="motion-scale mt-4">
                      <span className="font-heading text-5xl font-light tracking-tight tabular-nums">{offer.price}</span>{" "}
                      <span className="text-sm text-muted-foreground">{offer.note}</span>
                    </p>
                  </CardHeader>
                  <CardContent className="relative flex flex-1 flex-col gap-6">
                    <ul key={`${p.id}-${term}-features`} className="flex flex-col gap-3 text-sm">
                      {offer.features.map((f, n) => {
                        const text = typeof f === "string" ? f : f.text;
                        return (
                          // A line with a hint sits above the next lines (each animated line is its own layer), so
                          // its bubble isn't covered.
                          <li key={text} className={cn("motion-up flex gap-2.5", typeof f !== "string" && "relative z-10")} style={{ animationDelay: `${n * 60}ms`, animationDuration: "0.5s" }}>
                            <Check className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                            {typeof f === "string" ? f : <Hint text={f.text} hint={f.hint} />}
                          </li>
                        );
                      })}
                    </ul>
                    <div className="mt-auto flex flex-col gap-3">
                      {offer.footnote && <p className="text-xs text-muted-foreground">{offer.footnote}</p>}
                      <Link
                        href={cta.href}
                        data-testid={`pricing-cta-${p.id}`}
                        className={cn(buttonVariants({ variant: p.popular ? "default" : "outline" }), "w-full")}
                      >
                        {cta.label}
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </Reveal>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * A feature with an explanation: dotted underline and an info icon; the bubble opens on hover,
 * on keyboard focus and on tap (a tap focuses the button). Below the line, inside the card.
 */
function Hint({ text, hint }: { text: string; hint: string }) {
  const id = useId();
  return (
    <span className="group relative">
      <button
        type="button"
        aria-describedby={id}
        className="inline-flex cursor-help items-center gap-1 text-left underline decoration-dotted decoration-1 underline-offset-4 outline-none focus-visible:rounded focus-visible:outline-2 focus-visible:outline-ring"
      >
        {text}
        <Info className="size-3.5 shrink-0 opacity-60" strokeWidth={1.75} aria-hidden />
      </button>
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none invisible absolute top-full left-0 z-20 mt-2 w-64 translate-y-1 rounded-2xl border border-border bg-card p-3 text-xs leading-relaxed text-card-foreground opacity-0 shadow-xl transition-all duration-200 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100"
      >
        {hint}
      </span>
    </span>
  );
}
