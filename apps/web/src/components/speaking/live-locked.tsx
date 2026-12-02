"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { Button, buttonVariants } from "@prepora/ui/components/button";
import { LIVE_SUBTITLE, LIVE_TITLE, LiveHero } from "@/components/speaking/live-examiner";
import { LiveOrb } from "@/components/speaking/live-orb";
import { routes } from "@/lib/routes";

// M10-F2: Free and Gold on the voice examiner page. The examiner's start screen shows blurred in
// the background, with a card on top saying it's part of Platinum; its button opens the plans page.

const still = () => 0;

export function LiveLocked({ plan }: { plan: string }) {
  const planName = plan === "gold" ? "Gold" : "Free";
  return (
    <LiveHero testId="live-locked">
      {/* What Platinum gets, blurred and out of reach. */}
      <div aria-hidden inert className="pointer-events-none flex select-none flex-col items-center gap-5 blur-md">
        <LiveOrb level={still} speaking={false} />
        <h2 className="text-h2">{LIVE_TITLE}</h2>
        <p className="text-muted-foreground">{LIVE_SUBTITLE}</p>
        <Button size="lg" tabIndex={-1}>
          Start the test
        </Button>
      </div>

      <div className="absolute inset-0 grid place-items-center p-4">
        <div
          className="flex w-full max-w-md flex-col items-center gap-4 rounded-3xl border border-foreground/5 bg-card/70 p-6 text-center shadow-lg backdrop-blur-xl sm:p-8"
          data-testid="live-upgrade"
        >
          <span className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground ring-8 ring-primary/15">
            <Lock className="size-6" aria-hidden />
          </span>
          <h1 className="text-h3">The voice examiner is part of Platinum</h1>
          <p className="text-sm text-muted-foreground">
            Take the full Speaking test, Parts 1 to 3, as a real conversation with an AI examiner who listens and follows up. Your {planName} plan doesn&apos;t include
            it; you can still practise each part on its own.
          </p>
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            <Link href={routes.upgrade} className={buttonVariants({ size: "lg" })} data-testid="live-see-plans">
              See Platinum
            </Link>
            <Link href={routes.speaking} className={buttonVariants({ variant: "outline", size: "lg" })}>
              Practise by part
            </Link>
          </div>
        </div>
      </div>
    </LiveHero>
  );
}
