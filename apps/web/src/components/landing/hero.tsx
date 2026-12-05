import { FeatureStrip } from "./feature-strip";
import { HeroStage } from "./hero-stage";
import { StartFreeCta } from "./start-free-cta";
import "./motion.css";

/**
 * Hero plus the feature cards. The hero fills the first screen with its text centred; the
 * headline and its background video rotate (hero-stage.tsx). The cards start just below the fold
 * and sit exactly half on the video, half below it, at any card height: the grid rows are
 * [hero][1fr][1fr], the cards span the two 1fr rows (so each is half the cards' height) and the
 * video spans the hero row plus the first.
 */
export function Hero() {
  return (
    <HeroStage
      content={
        <>
          <p className="motion-up max-w-2xl text-lead text-muted-foreground [animation-delay:150ms]">
            Speaking, Writing, Reading and Listening, with instant AI band scores and feedback on
            all 4 official criteria.
          </p>
          <StartFreeCta align="center" className="motion-scale [animation-delay:300ms]" />
        </>
      }
      below={<FeatureStrip />}
    />
  );
}
