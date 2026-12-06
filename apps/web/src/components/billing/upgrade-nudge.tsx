"use client";

import Link from "next/link";
import { ArrowRight, Crown, X } from "lucide-react";
import { cn } from "@prepora/ui/lib/utils";
import { routes } from "@/lib/routes";
import { dismissUpgradeNudge, useUpgradeNudge } from "@/lib/upgrade-nudge";

// Free students: a way to the plans page, as a strip under the header (every app page, like the
// "mock test in progress" one) and as a card on the dashboard. Closing either closes both
// (lib/upgrade-nudge.ts: back after a while, or on a full refresh).

function CloseButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={dismissUpgradeNudge}
      aria-label="Close"
      className={cn(
        "grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      <X className="size-4" aria-hidden />
    </button>
  );
}

/** The strip under the header. */
export function UpgradeBanner() {
  if (!useUpgradeNudge()) return null;
  return (
    <div className="border-b border-foreground/5 bg-secondary/60" data-testid="upgrade-banner">
      <div className="container-page flex min-h-10 items-center justify-between gap-3 py-1 text-sm">
        <span>
          You&apos;re on the Free plan.<span className="hidden sm:inline"> Get 30+ tests in each section, more AI credits and mock tests.</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <Link href={routes.upgrade} className="font-medium underline underline-offset-4">
            See plans
          </Link>
          <CloseButton />
        </span>
      </div>
    </div>
  );
}

/** The dashboard card, in the dashboard's style (rounded card, icon chip, rise-in). */
export function UpgradeCard({ className }: { className?: string }) {
  if (!useUpgradeNudge()) return null;
  return (
    <section
      aria-labelledby="upgrade-heading"
      data-testid="upgrade-card"
      className={cn(
        "relative flex flex-col gap-4 overflow-hidden rounded-3xl border border-primary/25 bg-card p-5 text-card-foreground shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-6",
        className,
      )}
    >
      {/* A soft glow in the far corner (behind the button, away from the grey text: contrast). */}
      <span aria-hidden className="pointer-events-none absolute -right-16 -bottom-20 size-48 animate-drift rounded-full bg-primary/15 blur-3xl" />
      <CloseButton className="absolute top-3 right-3 z-10" />
      <div className="relative flex items-start gap-3 pr-8 sm:pr-0">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground ring-4 ring-primary/20">
          <Crown className="size-4" />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id="upgrade-heading" className="font-medium">
            Ready for more practice?
          </h2>
          <p className="text-sm text-muted-foreground">
            Gold and Platinum open 30+ tests in each section, more AI credits, detailed feedback and full mock tests.
          </p>
        </div>
      </div>
      <div className="relative shrink-0 sm:mr-8">
        <Link
          href={routes.upgrade}
          className="group inline-flex items-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:hover:translate-y-0"
        >
          See plans <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
