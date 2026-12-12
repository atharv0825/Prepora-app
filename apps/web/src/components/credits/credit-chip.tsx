"use client";

import Link from "next/link";
import { cn } from "@prepora/ui/lib/utils";
import { routes } from "@/lib/routes";
import { useCredits } from "./credits-provider";

/** M3-F1: the balance in the signed-in header; links to "Credits & usage". */
export function CreditChip() {
  const { credits } = useCredits();
  const empty = credits !== null && credits.balance === 0;
  return (
    <Link
      href={routes.credits}
      aria-label={credits ? `${credits.balance} credits. Credits and usage` : "Credits and usage"}
      className={cn(
        // Simple: the coin and the number, no pill. Red when there are none left.
        "flex h-11 items-center gap-1.5 rounded-full px-2 text-sm font-medium tabular-nums outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/40",
        empty ? "text-destructive" : "text-foreground/80 hover:text-foreground",
      )}
    >
      <SolidCoins className={cn("size-4", !empty && "text-accent-green")} />
      {credits ? credits.balance : <span>Credits</span>}
    </Link>
  );
}

/** Two solid coins in the current colour (green, or red when empty) with a white "1". */
function SolidCoins({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="15.5" cy="15.5" r="7" fill="currentColor" />
      <circle cx="8.5" cy="8.5" r="7" fill="currentColor" stroke="var(--background)" strokeWidth="1.75" />
      <path d="M7.5 6h1.25v5.25" fill="none" stroke="#fff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
