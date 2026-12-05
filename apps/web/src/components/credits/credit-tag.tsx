"use client";

import { Coins } from "lucide-react";
import { creditsText } from "@/lib/credits";
import { useCredits } from "./credits-provider";

/**
 * The credits an action costs, shown inside the button that starts it ("Get my band score · 🪙 4"),
 * instead of a cost line under it. `credits` overrides the credit_costs value (e.g. an estimate
 * for the voice examiner, prefixed "~"). Nothing is shown while the cost is unknown or 0.
 */
export function CreditTag({ actionKey, credits, approx = false }: { actionKey?: string; credits?: number; approx?: boolean }) {
  const { costs } = useCredits();
  const n = credits ?? (actionKey ? costs[actionKey]?.credits : undefined);
  if (!n) return null;
  return (
    <span className="ml-1 inline-flex items-center gap-1 tabular-nums opacity-80" aria-label={`${approx ? "about " : ""}${creditsText(n)}`} data-testid="credit-tag">
      <span aria-hidden>·</span>
      <Coins className="size-4" aria-hidden />
      <span aria-hidden>
        {approx ? "~" : ""}
        {n}
      </span>
    </span>
  );
}
