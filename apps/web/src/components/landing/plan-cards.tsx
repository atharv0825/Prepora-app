"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { buttonVariants } from "@prepora/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { cn } from "@prepora/ui/lib/utils";
import { Reveal } from "./reveal";
import "./motion.css";

// The three plan cards with a Monthly / 3-month exam pack switch, for the landing page's pricing
// section and the /pricing page. Switching replays a short entrance on the price and features.

type Term = "month" | "pack";

export type PlanOffer = { price: string; note: string; features: string[]; footnote?: string };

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
                      {offer.features.map((f, n) => (
                        <li key={f} className="motion-up flex gap-2.5" style={{ animationDelay: `${n * 60}ms`, animationDuration: "0.5s" }}>
                          <Check className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                          {f}
                        </li>
                      ))}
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
