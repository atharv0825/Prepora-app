import { StartFreeCta } from "./start-free-cta";

/** Full-width light-green band with the closing "Start free" (design doc §4). Also the "Contact" and "#waitlist" anchors. */
export function FinalCta() {
  return (
    <section id="waitlist" className="mint relative scroll-mt-16 overflow-hidden">
      <span id="contact" className="absolute -top-16" aria-hidden />
      <div aria-hidden className="bg-grid pointer-events-none absolute inset-0 rotate-180" />
      <div className="container-page relative flex flex-col items-center gap-8 py-24 text-center sm:py-32">
        <h2 className="max-w-3xl text-display">
          Your target band is <span className="text-accent-serif">closer</span> than you think.
        </h2>
        <p className="max-w-xl text-lead text-muted-foreground">
          Start practising for <strong className="font-semibold text-foreground">IELTS</strong> today,
          free.
        </p>
        <StartFreeCta align="center" />
      </div>
    </section>
  );
}
