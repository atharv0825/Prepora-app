import Link from "next/link";
import { routes } from "@/lib/routes";
import { CREDITS_HINT, type PlanCardData, PlanCards } from "./plan-cards";
import { Reveal } from "./reveal";

// Plan §2.5 (credits, allowances) and §2.7 (India prices): monthly, or a 3-month exam pack
// (public.prices: in_*_month, in_*_exam_pack). "Get started" opens the full pricing page.
const TESTS = "IELTS-style tests on many different topics";
const SCORES = "Band scores and feedback for Reading, Listening, Writing & Speaking";
const PACK_NOTE = "for 3 months · save ₹98";

const gold = ["30+ tests in each section", TESTS, SCORES, "2 full mock tests a week"];
const platinum = [
  "50+ tests in each section",
  TESTS,
  SCORES,
  "Detailed feedback and model answers",
  "Photo upload for handwritten writing",
  "Real AI voice examiner for Speaking",
  "4 full mock tests a week",
];

const plans: PlanCardData[] = [
  {
    id: "free",
    name: "Free",
    blurb: "Try every module.",
    month: {
      price: "₹0",
      note: "forever",
      features: [{ text: "8 AI credits a month + 10 welcome credits", hint: CREDITS_HINT }, "2 Reading and 2 Listening tests a month", "Band score with summary feedback"],
    },
  },
  {
    id: "gold",
    name: "Gold",
    blurb: "For steady weekly practice.",
    month: { price: "₹299", note: "per month", features: [{ text: "100 AI credits a month", hint: CREDITS_HINT }, ...gold] },
    pack: { price: "₹799", note: PACK_NOTE, features: [{ text: "300 AI credits for the 3 months", hint: CREDITS_HINT }, ...gold] },
  },
  {
    id: "platinum",
    name: "Platinum",
    blurb: "For the final push before your exam.",
    month: { price: "₹599", note: "per month", features: [{ text: "260 AI credits a month", hint: CREDITS_HINT }, ...platinum] },
    pack: { price: "₹1,699", note: PACK_NOTE, features: [{ text: "780 AI credits for the 3 months", hint: CREDITS_HINT }, ...platinum] },
    popular: true,
  },
];

/** Plan cards: Free bordered, Platinum light green with "Most popular" (design doc §4). */
export function Pricing() {
  const anchor = routes.pricing.split("#")[1];
  return (
    <section id={anchor} className="scroll-mt-16 pt-12 pb-20 sm:pt-16 sm:pb-28">
      <div className="container-page flex flex-col gap-8">
        <Reveal className="max-w-2xl">
          <p className="text-eyebrow text-muted-foreground uppercase">Pricing</p>
          <h2 className="mt-3 text-h1">Start free. Upgrade when your exam gets close.</h2>
        </Reveal>
        <PlanCards plans={plans} cta={{ label: "Get started", href: routes.pricingPage }} />
        <p className="text-sm text-muted-foreground">
          Prices shown for India. AI scoring uses credits; unused monthly credits don&apos;t roll over.{" "}
          <Link href={routes.pricingPage} className="font-medium text-foreground underline underline-offset-4">
            See all plans, exam packs and top-ups
          </Link>
        </p>
      </div>
    </section>
  );
}
