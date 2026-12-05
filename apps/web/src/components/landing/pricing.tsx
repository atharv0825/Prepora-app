import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@prepora/ui/components/badge";
import { buttonVariants } from "@prepora/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@prepora/ui/components/card";
import { cn } from "@prepora/ui/lib/utils";
import { routes } from "@/lib/routes";
import { Reveal } from "./reveal";

// Plan §2.5 (credits, allowances) and §2.7 (India prices). Real pricing page with regional
// prices comes in M9.
const plans = [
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
    variant: "default" as const,
  },
  {
    name: "Gold",
    price: "₹299",
    note: "per month",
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
    variant: "default" as const,
  },
  {
    name: "Platinum",
    price: "₹599",
    note: "per month",
    blurb: "For the final push before your exam.",
    features: [
      "260 AI credits a month",
      "50+ tests in each section",
      "IELTS-style tests on many different topics",
      "Band scores and feedback for Reading, Listening, Writing & Speaking",
      "Real AI voice examiner for Speaking",
      "4 full mock tests a week",
    ],
    variant: "inverted" as const,
    popular: true,
  },
];

/** Plan cards: Free bordered, Platinum light green with "Most popular" (design doc §4). */
export function Pricing() {
  const anchor = routes.pricing.split("#")[1];
  return (
    <section id={anchor} className="scroll-mt-16 pt-12 pb-20 sm:pt-16 sm:pb-28">
      <div className="container-page">
        <Reveal className="max-w-2xl">
          <p className="text-eyebrow text-muted-foreground uppercase">Pricing</p>
          <h2 className="mt-3 text-h1">Start free. Upgrade when your exam gets close.</h2>
        </Reveal>
        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {plans.map((p, i) => (
            <Reveal key={p.name} from="scale" delay={i * 120}>
              <Card variant={p.variant} className="motion-lift h-full">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-xl">
                    {p.name}
                    {p.popular && <Badge variant="outline" className="border-brand-primary bg-brand-primary/15">Most popular</Badge>}
                  </CardTitle>
                  <CardDescription>{p.blurb}</CardDescription>
                  <p className="mt-4">
                    <span className="font-heading text-5xl font-light tracking-tight">{p.price}</span>{" "}
                    <span className="text-sm text-muted-foreground">{p.note}</span>
                  </p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-6">
                  <ul className="flex flex-col gap-3 text-sm">
                    {p.features.map((f) => (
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
          ))}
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
