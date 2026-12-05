import { Headphones, Mic, PenLine, TrendingUp } from "lucide-react";
import { cn } from "@prepora/ui/lib/utils";
import { Reveal } from "./reveal";

const features = [
  {
    icon: Mic,
    title: "AI Speaking Examiner",
    body: "Parts 1–3 with a voice examiner. The cue card comes with a 1-minute prep timer.",
    highlight: true,
  },
  {
    icon: PenLine,
    title: "Writing Feedback",
    body: "Type your answer or upload a photo of handwritten work. Get criterion-wise band scores.",
  },
  {
    icon: Headphones,
    title: "Real Test Format",
    body: "Reading and Listening tests with every question type, scored automatically.",
  },
  {
    icon: TrendingUp,
    title: "Track Your Band",
    body: "A progress graph towards your target band and exam date.",
  },
];

/** White panel straddling the bottom of the hero (rendered inside Hero). One column is light green. */
export function FeatureStrip() {
  return (
    <section aria-labelledby="features-heading" className="container-page relative z-10">
      {/* M11-F4: a heading for the section, so the card titles below (h3) don't skip a level after the h1. */}
      <h2 id="features-heading" className="sr-only">
        Features
      </h2>
      <div className="grid gap-2 rounded-3xl border border-border bg-background p-2 shadow-[0_30px_80px_-40px_rgba(8,34,43,0.3)] sm:grid-cols-2 lg:grid-cols-4">
        {features.map(({ icon: Icon, title, body, highlight }, i) => (
          <Reveal key={title} delay={i * 100} className="h-full">
            <div
              className={cn(
                "motion-lift flex h-full flex-col gap-3 rounded-2xl p-6",
                highlight && "mint bg-background text-foreground",
              )}
            >
              <Icon className={cn("size-6", highlight && "text-brand-teal")} strokeWidth={1.5} aria-hidden />
              <h3 className="text-h3">{title}</h3>
              <p className="text-sm text-muted-foreground">{body}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
