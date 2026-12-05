import { LoopVideo } from "./loop-video";
import { StartFreeCta } from "./start-free-cta";
import { IeltsWord } from "./ielts-word";

/** Hero: centred headline over the background video, filling the first screen. Equal top/bottom padding keeps the text centred and clear of the header (top) and the feature cards overlapping the bottom edge. */
export function Hero() {
  return (
    <section className="relative flex min-h-svh flex-col justify-center overflow-hidden py-32 sm:py-36">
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
