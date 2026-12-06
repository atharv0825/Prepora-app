"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { buttonVariants } from "@prepora/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { cn } from "@prepora/ui/lib/utils";
import { routes } from "@/lib/routes";
import { Reveal } from "./reveal";

// Plan §2.5 (credits, allowances) and §2.7 (India prices): monthly, or a 3-month exam pack
// (public.prices: in_*_month, in_*_exam_pack). The full pricing page has every region.
type Term = "month" | "pack";

const plans: {
  name: string;
  price: string;
  note: string;
  blurb: string;
  features: string[];
  /** The 3-month exam pack: its price, and the first feature line (the credits) in its place. */
  pack?: { price: string; note: string; credits: string };
  variant: "default" | "inverted";
  popular?: boolean;
}[] = [
  {
    name: "Free",
    price: "₹0",
    note: "forever",
    blurb: "Try every module.",
    features: [
      "8 AI credits a month + 10 welcome credits",
      "2 Reading and 2 Listening tests a month",
      "Band score with summary feedback",
    ],
    variant: "default",
  },
  {
    name: "Gold",
    price: "₹299",
    note: "per month",
    pack: { price: "₹799", note: "for 3 months · save ₹98", credits: "300 AI credits for the 3 months" },
    blurb: "For steady weekly practice.",
    features: [
      "100 AI credits a month",
      "30+ tests in each section",
      "IELTS-style tests on many different topics",
      "Band scores and feedback for Reading, Listening, Writing & Speaking",
      "Detailed feedback and model answers",
      "Photo upload for handwritten writing",
      "2 full mock tests a week",
    ],
    variant: "default",
  },
  {
    name: "Platinum",
    price: "₹599",
    note: "per month",
    pack: { price: "₹1,699", note: "for 3 months · save ₹98", credits: "780 AI credits for the 3 months" },
    blurb: "For the final push before your exam.",
    features: [
      "260 AI credits a month",
      "50+ tests in each section",
      "IELTS-style tests on many different topics",
      "Band scores and feedback for Reading, Listening, Writing & Speaking",
      "Real AI voice examiner for Speaking",
      "4 full mock tests a week",
    ],
    variant: "inverted",
    popular: true,
  },
];

/** Plan cards: Free bordered, Platinum light green with "Most popular" (design doc §4). */
export function Pricing() {
  const anchor = routes.pricing.split("#")[1];
  const [term, setTerm] = useState<Term>("month");
  return (
    <section id={anchor} className="scroll-mt-16 pt-12 pb-20 sm:pt-16 sm:pb-28">
      <div className="container-page">
        <Reveal className="max-w-2xl">
          <p className="text-eyebrow text-muted-foreground uppercase">Pricing</p>
          <h2 className="mt-3 text-h1">Start free. Upgrade when your exam gets close.</h2>
        </Reveal>
        <div role="radiogroup" aria-label="How to pay" className="mt-8 inline-flex w-fit rounded-full border border-border bg-card p-1 text-sm">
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
                "rounded-full px-4 py-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                term === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {plans.map((p, i) => {
            const pack = term === "pack" ? p.pack : undefined;
            const features = pack ? [pack.credits, ...p.features.slice(1)] : p.features;
            return (
            <Reveal key={p.name} from="scale" delay={i * 120}>
              <Card variant={p.variant} className="motion-lift h-full">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-xl">
                    {p.name}
                    {p.popular && <Badge variant="outline" className="border-brand-primary bg-brand-primary/15">Most popular</Badge>}
                  </CardTitle>
                  <CardDescription>{p.blurb}</CardDescription>
                  <p className="mt-4">
                    <span className="font-heading text-5xl font-light tracking-tight">{pack?.price ?? p.price}</span>{" "}
                    <span className="text-sm text-muted-foreground">{pack?.note ?? p.note}</span>
                  </p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-6">
                  <ul className="flex flex-col gap-3 text-sm">
                    {features.map((f) => (
                      <li key={f} className="flex gap-2.5">
                        <Check className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={routes.signup}
                    className={cn(
                      buttonVariants({ variant: p.popular ? "default" : "outline" }),
                      "mt-auto w-full",
                    )}
                  >
                    Get started
                  </Link>
                </CardContent>
              </Card>
            </Reveal>
            );
          })}
        </div>
        <p className="mt-6 text-sm text-muted-foreground">
          Prices shown for India. AI scoring uses credits; unused monthly credits don&apos;t roll over.{" "}
          <Link href={routes.pricingPage} className="font-medium text-foreground underline underline-offset-4">
            See all plans, exam packs and top-ups
          </Link>
        </p>
      </div>
    </section>
  );
}
