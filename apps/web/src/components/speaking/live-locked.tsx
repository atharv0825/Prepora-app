"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { Button, buttonVariants } from "@prepora/ui/components/button";
import { LIVE_SUBTITLE, LIVE_TITLE, LiveHero } from "@/components/speaking/live-examiner";
import { LiveOrb } from "@/components/speaking/live-orb";
import { routes } from "@/lib/routes";

// M10-F2: Free and Gold on the voice examiner page. The examiner's start screen shows blurred in
// the background, with a card on top saying it's part of Platinum; its button opens the plans page.

const still = () => 0;

export function LiveLocked() {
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
          className="relative flex w-full max-w-md flex-col items-center gap-5 rounded-3xl border border-foreground/5 bg-card/70 p-6 pt-10 text-center shadow-lg backdrop-blur-xl sm:p-8 sm:pt-10"
          data-testid="live-upgrade"
        >
          {/* Close: back to the Speaking page. */}
          <Link
            href={routes.speaking}
            aria-label="Close"
            className="absolute top-3 right-3 grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <X className="size-5" aria-hidden />
          </Link>
          <h1 className="text-h3">
            The voice examiner is part of <span className="text-accent-serif">Platinum</span>
          </h1>
          <Link href={routes.upgrade} className={buttonVariants({ size: "lg" })} data-testid="live-see-plans">
            See Platinum
          </Link>
        </div>
      </div>
    </LiveHero>
  );
}
