import { StartFreeCta } from "./start-free-cta";
import { IeltsWord } from "./ielts-word";
import { LoopVideo } from "./loop-video";
import { Reveal } from "./reveal";

/** Full-width light-green band with the closing "Start free" (design doc §4). Also the "Contact" and "#waitlist" anchors. */
export function FinalCta() {
  return (
    <section id="waitlist" data-header-glass className="mint relative scroll-mt-16 overflow-hidden">
      <span id="contact" className="absolute -top-16" aria-hidden />
      {/* Background video under a light-green wash so the headline stays readable. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <LoopVideo src="/videos/dream-uni.mp4" className="size-full" />
        <div className="absolute inset-0 bg-background/50" />
      </div>
      <Reveal from="scale" className="container-page relative flex flex-col items-center gap-8 py-24 text-center sm:py-32">
        <h2 className="max-w-3xl text-display">
          Your target band is <span className="text-accent-serif">closer</span> than you think.
        </h2>
        <p className="max-w-xl text-lead text-muted-foreground">
          Start practising for <IeltsWord /> today, free.
        </p>
        <StartFreeCta align="center" />
      </Reveal>
    </section>
  );
}
