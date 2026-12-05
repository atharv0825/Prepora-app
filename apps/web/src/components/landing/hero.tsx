import { FeatureStrip } from "./feature-strip";
import { LoopVideo } from "./loop-video";
import { StartFreeCta } from "./start-free-cta";
import { IeltsWord } from "./ielts-word";
import "./motion.css";

/**
 * Hero plus the feature cards. The hero fills the first screen with its text centred; the cards
 * start just below the fold and sit exactly half on the background video, half below it, at any
 * card height. That is done with a grid: rows are [hero][1fr][1fr], the cards span the two 1fr
 * rows (so each row is half the cards' height) and the video spans the hero row plus the first.
 */
export function Hero() {
  return (
    <div className="grid grid-rows-[auto_1fr_1fr]">
      {/* Background video; the white wash keeps the headline readable over it. */}
      <div aria-hidden className="pointer-events-none relative col-start-1 row-start-1 row-end-3 overflow-hidden">
        <LoopVideo src="/videos/hero.mp4" className="absolute inset-0 size-full" />
        <div className="absolute inset-0 bg-background/50" />
      </div>
      <section data-header-glass className="relative col-start-1 row-start-1 flex min-h-svh flex-col justify-center py-32 sm:py-36">
        <div className="container-page flex flex-col items-center gap-6 text-center">
          <h1 className="motion-up max-w-4xl text-display">
            Everything you need to reach <IeltsWord />{" "}
            <span className="text-accent-serif">Band 8+</span>.
          </h1>
          <p className="motion-up max-w-2xl text-lead text-muted-foreground [animation-delay:150ms]">
            Speaking, Writing, Reading and Listening, with instant AI band scores and feedback on
            all 4 official criteria.
          </p>
          <StartFreeCta align="center" className="motion-scale [animation-delay:300ms]" />
        </div>
      </section>
      <div className="relative col-start-1 row-start-2 row-end-4">
        <FeatureStrip />
      </div>
    </div>
  );
}
