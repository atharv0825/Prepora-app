import { LoopVideo } from "./loop-video";
import { StartFreeCta } from "./start-free-cta";
import { IeltsWord } from "./ielts-word";

/** Hero: centred headline over the background video. Bottom padding leaves room for the feature strip. */
export function Hero() {
  return (
    <section className="relative overflow-hidden pb-24 sm:pb-28">
      {/* Background video; the white wash keeps the headline readable over it. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <LoopVideo src="/videos/hero.mp4" className="size-full" />
        <div className="absolute inset-0 bg-background/70" />
      </div>
      <div className="container-page relative flex min-h-[70svh] animate-fade-up flex-col items-center justify-center gap-6 pt-20 text-center sm:pt-24">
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
