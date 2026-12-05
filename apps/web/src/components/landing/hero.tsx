import { LoopVideo } from "./loop-video";
import { StartFreeCta } from "./start-free-cta";
import { IeltsWord } from "./ielts-word";

/**
 * Hero: centred headline over the background video. It is taller than the screen by the feature
 * cards' overlap (8rem / 12rem, about half the cards' height on desktop), so the cards straddle its
 * bottom edge just below the fold. The extra bottom padding equals that overlap, which keeps the
 * text centred on the first screen.
 */
export function Hero() {
  return (
    <section className="relative flex min-h-[calc(100svh+8rem)] flex-col justify-center overflow-hidden pt-32 pb-64 sm:min-h-[calc(100svh+12rem)] sm:pt-36 sm:pb-84">
      {/* Background video; the white wash keeps the headline readable over it. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <LoopVideo src="/videos/hero.mp4" className="size-full" />
        <div className="absolute inset-0 bg-background/70" />
      </div>
      <div className="container-page relative flex animate-fade-up flex-col items-center gap-6 text-center">
        <h1 className="max-w-4xl text-display">
          Everything you need to reach <IeltsWord />{" "}
          <span className="text-accent-serif">Band 8+</span>.
        </h1>
        <p className="max-w-2xl text-lead text-muted-foreground">
          Speaking, Writing, Reading and Listening, with instant AI band scores and feedback on all 4
          official criteria.
        </p>
        <StartFreeCta align="center" />
      </div>
    </section>
  );
}
