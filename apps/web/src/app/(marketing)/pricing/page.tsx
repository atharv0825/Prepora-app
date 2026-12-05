import type { Metadata } from "next";
import Link from "next/link";
import { formatMoney } from "@prepora/shared/api/billing";
import { buttonVariants } from "@prepora/ui/components/button";
import { fetchPlans, fetchPricing } from "@/lib/billing";
import { SECTION_TESTS, TEST_STYLE } from "@/lib/credits";
import { routes } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Plans and pricing · Prepora",
  description: "Everything Prepora sells: monthly plans, 3-month exam packs and AI credit top-ups, with prices in rupees.",
};

// Public, signed out too (payment providers check it): every product with its price in India,
// read from the same prices and plans tables that checkout uses, so the two can't disagree.
export default async function PricingPage() {
  const [plans, pricing] = await Promise.all([fetchPlans(), fetchPricing("IN")]);
  const price = (list: { plan_id: string | null; amount_minor: number; currency: string }[] | undefined, plan: string) => {
    const offer = list?.find((o) => o.plan_id === plan);
    return offer ? formatMoney(offer.amount_minor, offer.currency) : null;
  };
  const paid = plans.filter((p) => p.id !== "free");

  return (
    <div className="container-page flex flex-col gap-12 pt-28 pb-16 sm:pt-36 sm:pb-24">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-h1">Plans and pricing</h1>
        <p className="text-lead text-muted-foreground">
          Prepora is an online IELTS practice service: Speaking, Writing, Reading and Listening practice with AI band scores and
          feedback. Everything is digital; nothing is shipped.
        </p>
      </header>

      <section aria-labelledby="monthly" className="flex flex-col gap-4">
        <h2 id="monthly" className="text-h2">
          Monthly plans
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {plans.map((p) => {
            const amount = p.id === "free" ? formatMoney(0, "INR") : price(pricing?.subscriptions, p.id);
            return (
              <li key={p.id} className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-6">
                <h3 className="text-h3">{p.name}</h3>
                <p>
                  <span className="text-h2 tabular-nums">{amount ?? "—"}</span>
                  <span className="text-muted-foreground">{p.id === "free" ? " forever" : " / month"}</span>
                </p>
                <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
                  <li>
                    {p.limits.monthly_credits} AI credits a month
                    {p.limits.welcome_credits > 0 && ` (+${p.limits.welcome_credits} welcome)`}
                  </li>
                  {SECTION_TESTS[p.id] ? (
                    <li>{SECTION_TESTS[p.id]}</li>
                  ) : (
                    <li>
                      {p.limits.reading_tests} Reading and {p.limits.listening_tests} Listening tests a month
                    </li>
                  )}
                  {SECTION_TESTS[p.id] && <li>{TEST_STYLE}</li>}
                  {p.limits.daily_full_tests > 0 && <li>Band scores and feedback for Reading, Listening, Writing & Speaking</li>}
                  <li>{p.limits.mock_tests > 0 ? `${p.limits.mock_tests} full mock tests a week` : "No full mock tests"}</li>
                  {p.limits.ocr && <li>Handwritten essays from a photo</li>}
                  {p.limits.premium_voice && (
                    <li>Real AI voice examiner for Speaking ({p.limits.live_voice_minutes} min a month)</li>
                  )}
                </ul>
                {p.id !== "free" && <p className="text-sm text-muted-foreground">Paid once for a month. No autopay: pay again when you want another month.</p>}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="packs" className="flex flex-col gap-4">
        <h2 id="packs" className="text-h2">
          3-month exam packs
        </h2>
        <p className="text-muted-foreground">Paid once, no renewal. All the pack&apos;s AI credits are added at the start.</p>
        <ul className="grid gap-4 md:grid-cols-2">
          {paid.map((p) => {
            const offer = pricing?.exam_packs.find((o) => o.plan_id === p.id);
            return (
              <li key={p.id} className="flex flex-col gap-2 rounded-3xl border border-border bg-card p-6">
                <h3 className="text-h3">{p.name} exam pack</h3>
                <p>
                  <span className="text-h2 tabular-nums">{offer ? formatMoney(offer.amount_minor, offer.currency) : "—"}</span>
                  <span className="text-muted-foreground"> for 3 months</span>
                </p>
                <p className="text-sm">
                  {p.name} features for 3 months{offer?.credits ? `, with ${offer.credits} AI credits` : ""}.
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="topups" className="flex max-w-xl flex-col gap-4">
        <h2 id="topups" className="text-h2">
          AI credit top-ups
        </h2>
        <p className="text-muted-foreground">Extra credits on any plan, Free included. Paid once; the credits last 12 months.</p>
        {pricing && pricing.topups.length > 0 ? (
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="py-2 font-medium">
                  Price
                </th>
                <th scope="col" className="py-2 font-medium">
                  AI credits
                </th>
              </tr>
            </thead>
            <tbody>
              {pricing.topups.map((t) => (
                <tr key={t.id} className="border-b border-border">
                  <td className="py-2">{formatMoney(t.amount_minor, t.currency)}</td>
                  <td className="py-2">{t.credits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">Prices couldn&apos;t be loaded. Please refresh the page.</p>
        )}
      </section>

      <section className="flex max-w-2xl flex-col items-start gap-3 text-sm text-muted-foreground">
        <p>
          Prices are in Indian rupees, paid through Razorpay (UPI, cards, netbanking). Outside India you see your local price before
          you pay. See the{" "}
          <Link href={routes.refunds} className="underline underline-offset-4">
            refund and cancellation policy
          </Link>{" "}
          and the{" "}
          <Link href={routes.terms} className="underline underline-offset-4">
            terms of service
          </Link>
          .
        </p>
        <Link href={routes.signup} className={buttonVariants()}>
          Create a free account
        </Link>
      </section>
    </div>
  );
}
