import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, Coins, CreditCard, Sparkles } from "lucide-react";
import { formatMoney } from "@prepora/shared/api/billing";
import { buttonVariants } from "@prepora/ui/components/button";
import { CREDITS_HINT, PlanCards, type PlanCardData } from "@/components/landing/plan-cards";
import { Reveal } from "@/components/landing/reveal";
import { fetchPlans, fetchPricing } from "@/lib/billing";
import { SECTION_TESTS, TEST_STYLE } from "@/lib/credits";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Plans and pricing · Prepora",
  description: "Everything Prepora sells: monthly plans, 3-month exam packs and AI credit top-ups, with prices in rupees.",
};

const BLURBS: Record<string, string> = {
  free: "Try every module.",
  gold: "For steady weekly practice.",
  platinum: "For the final push before your exam.",
};

const FACTS = [
  { icon: CalendarCheck, title: "No autopay", text: "Pay once for a month or 3 months. Nothing renews by itself." },
  { icon: CreditCard, title: "Pay your way", text: "UPI, cards and netbanking, through Razorpay." },
  { icon: Coins, title: "Credits that last", text: "Top-up credits stay for 12 months, on any plan." },
  { icon: Sparkles, title: "Start free", text: "Every module, with welcome credits. No card needed." },
];

// Public, signed out too (payment providers check it): every product with its price in India,
// read from the same prices and plans tables that checkout uses, so the two can't disagree.
export default async function PricingPage() {
  const [plans, pricing] = await Promise.all([fetchPlans(), fetchPricing("IN")]);
  const find = (list: { plan_id: string | null; amount_minor: number; currency: string; credits?: number | null }[] | undefined, plan: string) =>
    list?.find((o) => o.plan_id === plan);

  const cards: PlanCardData[] = plans.map((p) => {
    // What the plan gives besides its credits. Model answers and photo upload are listed with
    // Platinum, as on the landing page.
    const top = p.id === "platinum";
    const rest = [
      ...(SECTION_TESTS[p.id] ? [SECTION_TESTS[p.id]!, TEST_STYLE] : [`${p.limits.reading_tests} Reading and ${p.limits.listening_tests} Listening tests a month`]),
      p.limits.daily_full_tests > 0 ? "Band scores and feedback for Reading, Listening, Writing & Speaking" : "Band score with summary feedback",
      ...(top ? ["Detailed feedback and model answers"] : []),
      ...(top && p.limits.ocr ? ["Photo upload for handwritten writing"] : []),
      ...(p.limits.premium_voice ? [`Real AI voice examiner for Speaking (${p.limits.live_voice_minutes} min a month)`] : []),
      ...(p.limits.mock_tests > 0 ? [`${p.limits.mock_tests} full mock tests a week`] : []),
    ];
    const credits = `${p.limits.monthly_credits} AI credits a month${p.limits.welcome_credits > 0 ? ` + ${p.limits.welcome_credits} welcome credits` : ""}`;
    const month = find(pricing?.subscriptions, p.id);
    const pack = find(pricing?.exam_packs, p.id);
    const saving = month && pack ? month.amount_minor * 3 - pack.amount_minor : 0;
    return {
      id: p.id,
      name: p.name,
      blurb: BLURBS[p.id] ?? "",
      popular: top,
      month: {
        price: p.id === "free" ? formatMoney(0, "INR") : month ? formatMoney(month.amount_minor, month.currency) : "—",
        note: p.id === "free" ? "forever" : "per month",
        features: [{ text: credits, hint: CREDITS_HINT }, ...rest],
        footnote: p.id === "free" ? undefined : "Paid once for a month. No autopay: pay again when you want another month.",
      },
      pack: pack
        ? {
            price: formatMoney(pack.amount_minor, pack.currency),
            note: `for 3 months${saving > 0 ? ` · save ${formatMoney(saving, pack.currency)}` : ""}`,
            features: [{ text: `${pack.credits ?? p.limits.monthly_credits * 3} AI credits for the 3 months, added at the start`, hint: CREDITS_HINT }, ...rest],
            footnote: "Paid once for 3 months. No renewal.",
          }
        : undefined,
    };
  });

  return (
    <div className="relative overflow-hidden">
      {/* Soft drifting glows behind the heading. They start well below the header: under the
          logo they'd lower its contrast (a11y check). */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[44rem]">
        <span className="absolute top-48 left-[6%] size-96 animate-drift rounded-full bg-brand-primary/20 blur-3xl" />
        <span className="absolute top-64 right-[4%] size-80 animate-drift rounded-full bg-brand-primary/10 blur-3xl [animation-delay:-3s]" />
      </div>

      <div className="container-page relative flex flex-col gap-20 pt-28 pb-16 sm:pt-36 sm:pb-24">
        <header className="flex flex-col items-center gap-4 text-center">
          <p className="motion-up text-eyebrow text-muted-foreground uppercase">Plans and pricing</p>
          <h1 className="motion-up max-w-3xl text-display [animation-delay:100ms]">
            Practise for your band, <span className="text-accent-serif">your way</span>.
          </h1>
          <p className="motion-up max-w-2xl text-lead text-muted-foreground [animation-delay:200ms]">
            Prepora is an online IELTS practice service: Speaking, Writing, Reading and Listening practice with AI band scores and
            feedback. Everything is digital; nothing is shipped.
          </p>
        </header>

        <section aria-label="Plans">
          <PlanCards plans={cards} cta={{ label: "Get started", href: routes.signup }} center />
        </section>

        <section aria-label="Why Prepora" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FACTS.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={i * 100}>
              <div className="motion-lift flex h-full flex-col gap-3 rounded-3xl border border-border bg-card p-6">
                <span aria-hidden className="grid size-10 place-items-center rounded-full bg-brand-primary/15">
                  <Icon className="size-4" strokeWidth={1.5} />
                </span>
                <h2 className="font-medium">{title}</h2>
                <p className="text-sm text-muted-foreground">{text}</p>
              </div>
            </Reveal>
          ))}
        </section>

        <section aria-labelledby="topups" className="flex flex-col gap-6">
          <Reveal className="flex flex-col gap-2">
            <h2 id="topups" className="text-h2">
              AI credit top-ups
            </h2>
            <p className="text-muted-foreground">Extra credits on any plan, Free included. Paid once; the credits last 12 months.</p>
          </Reveal>
          {pricing && pricing.topups.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="pricing-topups">
              {pricing.topups.map((t, i) => (
                <li key={t.id}>
                  <Reveal from="scale" delay={i * 120} className="h-full">
                    <div className="motion-lift flex h-full items-end justify-between gap-4 rounded-3xl border border-border bg-card p-6">
                      <p>
                        <span className="font-heading text-4xl font-light tracking-tight tabular-nums">{t.credits}</span>
                        <span className="text-sm text-muted-foreground"> AI credits</span>
                      </p>
                      <p className="text-h3 tabular-nums">{formatMoney(t.amount_minor, t.currency)}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Prices couldn&apos;t be loaded. Please refresh the page.</p>
          )}
        </section>

        <Reveal from="scale">
          <section aria-label="Get started" className="mint relative flex flex-col items-center gap-6 overflow-hidden rounded-[2rem] border border-border px-6 py-16 text-center">
            <span aria-hidden className="pointer-events-none absolute -bottom-24 left-1/2 size-96 -translate-x-1/2 animate-drift rounded-full bg-brand-primary/25 blur-3xl" />
            <h2 className="relative max-w-2xl text-h1">
              Your target band is <span className="text-accent-serif">closer</span> than you think.
            </h2>
            <p className="relative max-w-xl text-muted-foreground">Start free today. Upgrade only when your exam gets close.</p>
            <Link href={routes.signup} className={`${buttonVariants({ size: "lg" })} relative`} data-testid="pricing-get-started">
              Get started
            </Link>
          </section>
        </Reveal>

        <p className="max-w-2xl text-sm text-muted-foreground">
          Prices are in Indian rupees, paid through Razorpay (UPI, cards, netbanking). Outside India you see your local price before you
          pay. See the{" "}
          <Link href={routes.refunds} className="underline underline-offset-4">
            refund and cancellation policy
          </Link>{" "}
          and the{" "}
          <Link href={routes.terms} className="underline underline-offset-4">
            terms of service
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
