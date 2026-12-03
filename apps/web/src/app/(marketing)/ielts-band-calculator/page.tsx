import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@prepora/ui/components/button";
import { BandCalculator } from "@/components/tools/band-calculator";
import { routes } from "@/lib/routes";
import { OPEN_GRAPH } from "@/lib/site";

export const metadata: Metadata = {
  title: "IELTS band score calculator: Listening, Reading and overall band · Prepora",
  description:
    "Free IELTS band score calculator. Turn your Listening and Reading raw scores (Academic or General Training) into bands, add Writing and Speaking, and get your overall band, rounded the IELTS way.",
  alternates: { canonical: routes.bandCalculator },
  openGraph: { ...OPEN_GRAPH, title: "IELTS band score calculator · Prepora", url: routes.bandCalculator },
};

// M11-F2: free tool. The conversion and rounding are the app's own (packages/shared/src/ielts).

export default function BandCalculatorPage() {
  return (
    <div className="container-page flex flex-col gap-10 pt-28 pb-16 sm:pt-36 sm:pb-24">
      <header className="flex max-w-3xl flex-col gap-3">
        <h1 className="text-h1">
          IELTS band score <span className="text-accent-serif">calculator</span>
        </h1>
        <p className="text-lead text-muted-foreground">
          Enter your Listening and Reading scores out of 40 and your Writing and Speaking bands to see your overall IELTS band.
        </p>
      </header>

      <BandCalculator />

      <section aria-labelledby="how" className="flex max-w-3xl flex-col gap-3 leading-relaxed">
        <h2 id="how" className="text-h2">
          How the overall band is worked out
        </h2>
        <p>
          The overall band is the average of the four section bands, rounded to the nearest half band. An average ending in .25 rounds up
          to the next half band and one ending in .75 rounds up to the next whole band. For example, 6.5, 6.5, 5.5 and 6.5 average 6.25,
          which is reported as 6.5.
        </p>
        <p>
          Reading is converted differently for Academic and General Training: General Training needs more correct answers for the same
          band. Listening uses the same table for both.
        </p>
      </section>

      <section className="flex flex-col items-start gap-3 rounded-3xl bg-muted p-6 sm:p-8">
        <h2 className="text-h3">Find out your real band</h2>
        <p className="max-w-2xl text-muted-foreground">
          Take full Reading and Listening tests, and get Writing and Speaking scored by AI on the official criteria, with feedback on what
          to improve.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={routes.signup} className={buttonVariants()}>
            Start free
          </Link>
          <Link href={routes.speakingTopics} className={buttonVariants({ variant: "outline" })}>
            IELTS Speaking topics
          </Link>
        </div>
      </section>
    </div>
  );
}
