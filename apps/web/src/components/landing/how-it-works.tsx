import { routes } from "@/lib/routes";
import { Reveal } from "./reveal";
import { HeroShowcase } from "./showcase/hero-showcase";

const steps = [
  { title: "Set your goal", body: "Tell us your target band, the skill you find hardest and your exam date." },
  { title: "Practise", body: "Take a full test or a single part, on your phone or laptop." },
  { title: "Get an instant band score and fixes", body: "See your band per criterion, what held it back and how to fix it." },
];

/** Numbered steps on the left, the self-playing device demo (phone ↔ laptop) on the right. */
export function HowItWorks() {
  const anchor = routes.howItWorks.split("#")[1];
  return (
    <section id={anchor} className="scroll-mt-16 pt-12 pb-10 sm:pt-16 sm:pb-12">
      <div className="container-page grid items-center gap-14 lg:grid-cols-2 lg:gap-12">
        <div>
          <Reveal from="left" className="max-w-2xl">
            <p className="text-eyebrow text-muted-foreground uppercase">How it works</p>
            <h2 className="mt-3 text-h1">From first answer to band score in minutes.</h2>
          </Reveal>
          <ol className="mt-10 grid gap-6">
            {steps.map((s, i) => (
              <li key={s.title}>
                <Reveal from="left" delay={i * 120} className="flex gap-5 border-t border-foreground/15 pt-5">
                  <span className="font-heading text-4xl font-light tracking-tight">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="flex flex-col gap-2">
                    <h3 className="text-h3">{s.title}</h3>
                    <p className="text-muted-foreground">{s.body}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
        <Reveal from="right" delay={150} className="relative mx-auto w-full max-w-xl lg:max-w-none">
          <HeroShowcase />
        </Reveal>
      </div>
    </section>
  );
}
