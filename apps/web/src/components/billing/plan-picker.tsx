"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { type Offer, formatMoney } from "@prepora/shared/api/billing";
import type { PlanLimits } from "@prepora/shared/api/credits";
import { Badge } from "@prepora/ui/components/badge";
import { buttonVariants } from "@prepora/ui/components/button";
import { cn } from "@prepora/ui/lib/utils";
import { SECTION_TESTS, TEST_STYLE } from "@/lib/credits";
import { routes } from "@/lib/routes";
import { BuyButton } from "./buy-button";

type Plan = { id: "free" | "gold" | "platinum"; name: string; limits: PlanLimits };
type Term = "month" | "pack";

/** The plan most students pick: labelled "Most popular", with the filled Buy button. */
const POPULAR = "gold";
const RANK: Record<string, number> = { free: 0, gold: 1, platinum: 2 };

/**
 * M9-F1/F2: the three plans side by side, monthly or as a 3-month exam pack, in the student's
 * currency, each paid plan with its Buy button. With a plan already running, the buttons lead to
 * Settings and only offer moves up the ladder: a higher plan or a longer term (monthly → 3-month
 * pack). An exam pack never goes back to monthly.
 */
export function PlanPicker({
  plans,
  monthly,
  packs,
  current,
  running,
  canBuy,
  email,
}: {
  plans: Plan[];
  monthly: Offer[];
  packs: Offer[];
  current: string;
  /** The plan being paid for now, if any. */
  running: { kind: "subscription" | "exam_pack"; plan_id: "gold" | "platinum"; renewable?: boolean } | null;
  canBuy: boolean;
  email: string | null;
}) {
  const [term, setTerm] = useState<Term>("month");
  const offers = term === "month" ? monthly : packs;

  /** What a card offers someone with a running plan: a link to Settings, or nothing. */
  const move = (plan: string): string | null => {
    if (!running || plan === "free") return null;
    const up = RANK[plan]! - RANK[running.plan_id]!;
    if (running.kind === "exam_pack") {
      if (term !== "pack" || up < 0) return null;
      return up === 0 ? "Manage subscription" : "Upgrade in Settings";
    }
    // A lower monthly plan waits until this one ends (paid once, no autopay).
    if (term === "month") return up === 0 ? "Manage subscription" : up > 0 ? "Upgrade in Settings" : null;
    return up >= 0 ? `Get ${plan === "gold" ? "Gold" : "Platinum"} pack in Settings` : null;
  };

  return (
    <div className="flex flex-col gap-5">
      {(monthly.length > 0 || packs.length > 0) && (
        <div role="radiogroup" aria-label="How to pay" className="mx-auto inline-flex w-fit rounded-full border border-border bg-card p-1 text-sm">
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
              data-testid={`term-${value}`}
              className={cn(
                "rounded-full px-4 py-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                term === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <ul className="grid gap-4 md:grid-cols-3" data-testid="plan-cards">
        {plans.map((p) => {
          const offer = offers.find((o) => o.plan_id === p.id);
          const isCurrent = p.id === current;
          // "Your plan" only where the term matches what's being paid for.
          const isRunning = isCurrent && (!running || (running.kind === "exam_pack") === (term === "pack"));
          const link = move(p.id);
          return (
            <li
              key={p.id}
              data-testid={`plan-${p.id}`}
              className={cn(
                "flex flex-col gap-4 rounded-3xl border p-6",
                isRunning ? "border-primary bg-secondary" : p.id === POPULAR ? "border-primary/60 bg-card shadow-sm" : "border-border bg-card",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-h3">{p.name}</h2>
                <span className="flex flex-wrap justify-end gap-1.5">
                  {p.id === POPULAR && (
                    <Badge variant="secondary" data-testid="popular">
                      Most popular
                    </Badge>
                  )}
                  {isRunning && <Badge>Your plan</Badge>}
                </span>
              </div>

              <p className="min-h-14">
                {p.id === "free" ? (
                  <span className="text-h2">Free</span>
                ) : offer ? (
                  <>
                    <span className="text-h2 tabular-nums">{formatMoney(offer.amount_minor, offer.currency)}</span>
                    <span className="text-muted-foreground">{term === "month" ? " / month" : " for 3 months"}</span>
                    <span className="block text-sm text-muted-foreground">Paid once, no autopay</span>
                    {term === "pack" && offer.credits && <span className="block text-sm text-muted-foreground">{offer.credits} AI credits included</span>}
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">Not on sale in your country yet.</span>
                )}
              </p>

              <ul className="flex flex-1 flex-col gap-1.5 text-sm">
                <Feature>
                  <span className="font-medium tabular-nums">{p.limits.monthly_credits}</span> AI credits a month
                  {p.limits.welcome_credits > 0 && ` (+${p.limits.welcome_credits} welcome)`}
                </Feature>
                {SECTION_TESTS[p.id] ? (
                  <Feature>{SECTION_TESTS[p.id]}</Feature>
                ) : (
                  <Feature>
                    {p.limits.reading_tests} Reading and {p.limits.listening_tests} Listening tests a month
                  </Feature>
                )}
                {SECTION_TESTS[p.id] && <Feature>{TEST_STYLE}</Feature>}
                {p.limits.daily_full_tests > 0 && <Feature>Band scores and feedback for Reading, Listening, Writing & Speaking</Feature>}
                <Feature>{p.limits.mock_tests > 0 ? `${p.limits.mock_tests} full mock tests a week` : "No full mock tests"}</Feature>
                {p.limits.ocr && <Feature>Handwritten essays from a photo</Feature>}
                {p.limits.premium_voice && (
                  <Feature>Real AI voice examiner for Speaking ({p.limits.live_voice_minutes} min a month)</Feature>
                )}
              </ul>

              {running?.renewable && running.kind === "subscription" && term === "month" && p.id === running.plan_id && offer && canBuy ? (
                <BuyButton priceId={offer.id} label={`Renew ${p.name} for a month`} email={email} variant="default" testId={`buy-${offer.id}`} discountable={false} />
              ) : running ? (
                link && (
                  <Link href={routes.subscription} className={buttonVariants({ variant: "outline" })}>
                    {link}
                  </Link>
                )
              ) : p.id !== "free" && offer && !isCurrent && canBuy ? (
                <BuyButton
                  priceId={offer.id}
                  label={term === "month" ? `Get ${p.name}` : `Buy ${p.name} exam pack`}
                  email={email}
                  variant={p.id === POPULAR ? "default" : "outline"}
                  testId={`buy-${offer.id}`}
                  discountable={term !== "month"}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Feature({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <span>{children}</span>
    </li>
  );
}
