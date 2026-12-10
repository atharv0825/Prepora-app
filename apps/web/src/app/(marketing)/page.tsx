import type { Metadata } from "next";
import { OPEN_GRAPH } from "@/lib/site";
import { AppGlow } from "@/components/layout/app-glow";
import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { IntroSplash } from "@/components/landing/intro-splash";
import { HowItWorks } from "@/components/landing/how-it-works";
import { ModulesGrid } from "@/components/landing/modules-grid";
import { Pricing } from "@/components/landing/pricing";
import { SampleFeedback } from "@/components/landing/sample-feedback";

// M0-F4 landing page + waitlist. Layout follows Prepora_UI_Design.md. Testimonials are left out
// until real beta users can give them.
export const metadata: Metadata = {
  title: "Prepora — Your AI IELTS coach",
  description:
    "Practise IELTS Speaking, Writing, Reading and Listening with instant AI band scores and feedback on all 4 official criteria. Join the free beta waitlist.",
  openGraph: {
    ...OPEN_GRAPH,
    title: "Prepora — Your AI IELTS coach",
    description:
      "Instant AI band scores for IELTS Speaking, Writing, Reading and Listening. Join the free beta.",
  },
};

export default function HomePage() {
  return (
    <>
      {/* Outside the isolate wrapper so it covers the site header too. */}
      <IntroSplash />
      {/* The app's soft green glow behind every section except the two with background videos
          (hero, final CTA), which cover it. isolate: the glow sits above the body colour. */}
      <div className="relative isolate flex flex-col">
        <AppGlow strength={1.6} />
        <Hero />
        <ModulesGrid />
        <HowItWorks />
        <SampleFeedback />
        <Pricing />
        <FinalCta />
      </div>
    </>
  );
}
