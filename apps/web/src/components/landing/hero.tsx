import { LoopVideo } from "./loop-video";
import { HeroShowcase } from "./showcase/hero-showcase";
import { StartFreeCta } from "./start-free-cta";
import { IeltsWord } from "./ielts-word";

/** White hero, split 55/45 (design doc §2). Bottom padding leaves room for the feature strip. */
export function Hero() {
  return (
    <section className="relative overflow-hidden pb-24 sm:pb-28">
      {/* Background video; the white wash keeps the headline readable over it. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <LoopVideo src="/videos/hero.mp4" className="size-full" />
        <div className="absolute inset-0 bg-background/70" />
      </div>
      <div className="container-page relative grid items-center gap-14 pt-20 sm:pt-24 lg:grid-cols-[55fr_45fr] lg:gap-8">
        {/* Vertically centred against the device (equal space above and below). */}
        <div className="flex animate-fade-up flex-col items-start gap-6">
          <h1 className="text-display">
            Everything you need to reach <IeltsWord />{" "}
            <span className="text-accent-serif">Band 8+</span>.
          </h1>
          <p className="max-w-lg text-lead text-muted-foreground">
            Speaking, Writing, Reading and Listening, with instant AI band scores and feedback on
            all 4 official criteria.
          </p>
          <StartFreeCta />
        </div>

        <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <HeroShowcase />
        </div>
      </div>
    </section>
  );
}
