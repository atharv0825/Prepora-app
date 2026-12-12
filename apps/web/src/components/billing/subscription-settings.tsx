"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { MIN_UPGRADE_MINOR, ProviderCheckout, RENEW_DAYS, type Offer, formatMoney, packSwitchQuote, packUpgradeQuote } from "@prepora/shared/api/billing";
import { Badge } from "@prepora/ui/components/badge";
import { Button, buttonVariants } from "@prepora/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@prepora/ui/components/dialog";
import { toast } from "@prepora/ui/components/sonner";
import type { MySubscription } from "@/lib/billing";
import { closePaddle, openPaddle, openRazorpay } from "@/lib/checkout-providers";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { invokeFunction } from "@/lib/supabase/functions";
import { PaymentOverlay } from "./payment-overlay";

const NAME = { free: "Free", gold: "Gold", platinum: "Platinum" } as const;
const RANK = { free: 0, gold: 1, platinum: 2 } as const;

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

type Quote = { amount_minor: number; credits: number; days_left: number };
type Confirm =
  | { kind: "month"; offer: Offer; quote: Quote }
  | { kind: "pack"; offer: Offer; quote: Quote }
  | { kind: "switch"; offer: Offer; quote: ReturnType<typeof packSwitchQuote> }
  | null;

/**
 * M9-F3: "Manage subscription" in Settings. Everything is paid once (no autopay): shows the
 * running plan and when it ends. A monthly plan can be paid for again in its last week (on Plans),
 * upgraded to a higher plan for the time left, or moved to a 3-month pack; an exam pack can be
 * upgraded to a higher plan's pack for the days left. Each is a one-time payment in the
 * provider's checkout (manage-subscription, M9-B5). Plans given by support just show their end.
 */
export function SubscriptionSettings({
  plan,
  subscription,
  monthly,
  packs,
}: {
  plan: keyof typeof NAME;
  subscription: MySubscription | null;
  monthly: Offer[];
  packs: Offer[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [after, setAfter] = useState<"confirming" | "failed" | null>(null);

  /** Paddle's billing portal (invoices). */
  async function portal() {
    setBusy(true);
    const res = await invokeFunction<{ url?: string }>(createClient(), "manage-subscription", { body: { action: "portal" } });
    setBusy(false);
    if (res.error) {
      toast.error(res.error.code === "internal" ? "Couldn't reach the payment provider. Please try again." : res.error.message);
      return;
    }
    if (res.data?.url) window.open(res.data.url, "_blank", "noopener");
  }

  /** An upgrade or a move to a pack: manage-subscription returns a checkout; pay it like a purchase. */
  async function upgradePack(offer: Offer) {
    setBusy(true);
    const since = Date.now() - 2 * 60_000;
    try {
      const res = await invokeFunction<{ checkout?: unknown }>(createClient(), "manage-subscription", { body: { action: "change_plan", price_id: offer.id } });
      if (res.error) {
        toast.error(res.error.code === "internal" ? "Couldn't reach the payment provider. Please try again." : res.error.message);
        return;
      }
      const checkout = ProviderCheckout.parse(res.data?.checkout);
      setConfirm(null);
      const outcome = checkout.provider === "razorpay" ? await openRazorpay(checkout) : await openPaddle(checkout);
      if (outcome === "paid") {
        flushSync(() => setAfter("confirming"));
        closePaddle();
        router.push(`${routes.checkoutDone}?price=${encodeURIComponent(offer.id)}&since=${since}`);
      } else if (outcome === "failed") setAfter("failed");
    } catch (err) {
      console.error("pack upgrade failed", err);
      toast.error("Couldn't open the payment window. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!subscription) {
    return (
      <Shell>
        <p className="text-sm">
          You&apos;re on <strong>{NAME[plan]}</strong>.
        </p>
        <Link href={routes.upgrade} className={buttonVariants({ size: "sm" })} data-testid="see-plans">
          See plans
        </Link>
      </Shell>
    );
  }

  const s = subscription;
  const monthlyPlan = s.kind === "subscription" && (s.provider === "razorpay" || s.provider === "paddle");
  // Upgrades only: a lower plan waits until this one ends.
  const monthUpgrades = monthlyPlan ? monthly.filter((o) => o.plan_id && RANK[o.plan_id] > RANK[s.plan_id]) : [];
  const renewable = s.renewable;
  // Paid again early, a monthly plan covers more than one month.
  const months = Math.max(1, Math.round((Date.parse(s.current_period_end) - Date.parse(s.current_period_start)) / (30.44 * 86_400_000)));
  const monthQuoteFor = (o: Offer): Quote =>
    packUpgradeQuote({
      fromAmountMinor: (monthly.find((m) => m.id === s.price_id)?.amount_minor ?? s.amount_minor ?? 0) * months,
      toAmountMinor: o.amount_minor * months,
      fromCredits: 0,
      toCredits: 0,
      start: s.current_period_start,
      end: s.current_period_end,
    });
  const paidPack = s.kind === "exam_pack" && (s.provider === "razorpay" || s.provider === "paddle");
  const packUpgrades = paidPack ? packs.filter((o) => o.plan_id && RANK[o.plan_id] > RANK[s.plan_id]) : [];
  // Monthly → 3-month pack: the same plan for longer, or a higher one. Not over a booked change.
  const packSwitches = monthlyPlan && !s.scheduled_plan_id ? packs.filter((o) => o.plan_id && RANK[o.plan_id] >= RANK[s.plan_id]) : [];
  const switchQuoteFor = (o: Offer) =>
    packSwitchQuote({
      paidMinor: s.status === "active" ? (s.amount_minor ?? 0) * (monthlyPlan ? months : 1) : 0,
      packAmountMinor: o.amount_minor,
      start: s.current_period_start,
      end: s.current_period_end,
    });
  const quoteFor = (o: Offer): Quote =>
    packUpgradeQuote({
      fromAmountMinor: s.amount_minor ?? 0,
      toAmountMinor: o.amount_minor,
      fromCredits: s.price_credits ?? 0,
      toCredits: o.credits ?? 0,
      start: s.current_period_start,
      end: s.current_period_end,
    });

  return (
    <Shell>
      <div className="flex flex-col gap-2" data-testid="subscription-status">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <strong>{NAME[s.plan_id]}</strong>
          <span className="text-muted-foreground">{s.kind === "exam_pack" ? "3-month exam pack" : s.provider === "manual" ? "given by support" : "monthly"}</span>
          {s.amount_minor !== null && s.currency && s.kind === "subscription" && (
            <span className="text-muted-foreground">· {formatMoney(s.amount_minor, s.currency)} a month</span>
          )}
          {s.status === "past_due" && <Badge variant="destructive">Payment failed</Badge>}
        </p>
        <p className="text-sm text-muted-foreground">
          {s.status === "past_due"
            ? `Your last renewal didn't go through. ${s.provider === "paddle" ? "Update your payment method in billing" : "Razorpay will retry your payment"}; you keep ${NAME[s.plan_id]} for a few days meanwhile.`
            : monthlyPlan
              ? `Paid until ${day(s.current_period_end)}, then you're back on Free. There's no autopay: ${renewable ? "pay for another month now to keep it." : `you can pay for another month in its last ${RENEW_DAYS} days.`}`
              : `Ends on ${day(s.current_period_end)}, then you're back on Free. It won't renew.${packUpgrades.length > 0 ? " You can upgrade it for the days left." : ""}`}
        </p>
        {s.scheduled_plan_id && s.scheduled_plan_id !== s.plan_id && !s.cancel_at_period_end && (
          <p className="text-sm text-muted-foreground" data-testid="scheduled-change">
            Changes to {NAME[s.scheduled_plan_id]} on {day(s.current_period_end)}.
          </p>
        )}
      </div>

      {packUpgrades.length > 0 && s.status === "active" && (
        <div className="flex flex-wrap gap-2">
          {packUpgrades.map((o) => (
            <Button
              key={o.id}
              size="sm"
              disabled={busy}
              // The quote depends on today's date: taken when the button is pressed.
              onClick={() => setConfirm({ kind: "pack", offer: o, quote: quoteFor(o) })}
              data-testid={`upgrade-pack-to-${o.plan_id}`}
            >
              Upgrade to {NAME[o.plan_id!]}
            </Button>
          ))}
        </div>
      )}

      {monthlyPlan && s.status === "active" && (
        <div className="flex flex-wrap gap-2">
          {renewable && (
            <Link href={routes.upgrade} className={buttonVariants({ size: "sm" })} data-testid="renew-month">
              Pay for another month
            </Link>
          )}
          {monthUpgrades.map((o) => (
            <Button
              key={o.id}
              size="sm"
              variant="outline"
              disabled={busy}
              // The quote depends on today's date: taken when the button is pressed.
              onClick={() => setConfirm({ kind: "month", offer: o, quote: monthQuoteFor(o) })}
              data-testid={`change-to-${o.plan_id}`}
            >
              Upgrade to {NAME[o.plan_id!]}
            </Button>
          ))}
          {s.provider === "paddle" && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void portal()}>
              Billing &amp; invoices <ExternalLink aria-hidden />
            </Button>
          )}
        </div>
      )}

      {packSwitches.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {packSwitches.map((o) => (
            <Button
              key={o.id}
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirm({ kind: "switch", offer: o, quote: switchQuoteFor(o) })}
              data-testid={`switch-to-${o.plan_id}-pack`}
            >
              Get {NAME[o.plan_id!]} 3-month pack
            </Button>
          ))}
        </div>
      )}

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          {confirm?.kind === "month" && (
            <>
              <DialogHeader>
                <DialogTitle>Upgrade to {NAME[confirm.offer.plan_id!]}?</DialogTitle>
                <DialogDescription>
                  {confirm.quote.amount_minor < MIN_UPGRADE_MINOR
                    ? "Your plan ends too soon to upgrade it."
                    : `${NAME[confirm.offer.plan_id!]} from now until ${day(s.current_period_end)}, the same end date. For the ${confirm.quote.days_left} days left you pay ${formatMoney(confirm.quote.amount_minor, confirm.offer.currency)} once.`}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" />}>Not now</DialogClose>
                {confirm.quote.amount_minor >= MIN_UPGRADE_MINOR && (
                  <Button type="button" disabled={busy} onClick={() => upgradePack(confirm.offer)} data-testid="confirm-month-upgrade">
                    {busy ? "Opening checkout…" : `Pay ${formatMoney(confirm.quote.amount_minor, confirm.offer.currency)}`}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
          {confirm?.kind === "switch" && (
            <>
              <DialogHeader>
                <DialogTitle>Get the {NAME[confirm.offer.plan_id!]} 3-month pack?</DialogTitle>
                <DialogDescription>
                  It starts now and runs for 3 months, and your monthly plan stops. {formatMoney(confirm.quote.credit_minor, confirm.offer.currency)} for
                  the unused part of this month comes off the price: you pay {formatMoney(confirm.quote.amount_minor, confirm.offer.currency)} once
                  {confirm.offer.credits ? ` and get ${confirm.offer.credits} AI credits` : ""}.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" />}>Not now</DialogClose>
                <Button type="button" disabled={busy} onClick={() => upgradePack(confirm.offer)} data-testid="confirm-pack-switch">
                  {busy ? "Opening checkout…" : `Pay ${formatMoney(confirm.quote.amount_minor, confirm.offer.currency)}`}
                </Button>
              </DialogFooter>
            </>
          )}
          {confirm?.kind === "pack" && (
            <>
              <DialogHeader>
                <DialogTitle>Upgrade your pack to {NAME[confirm.offer.plan_id!]}?</DialogTitle>
                <DialogDescription>
                  {confirm.quote.amount_minor < MIN_UPGRADE_MINOR
                    ? "Your pack ends too soon to upgrade it."
                    : `${NAME[confirm.offer.plan_id!]} from now until ${day(s.current_period_end)}, the same end date. For the ${confirm.quote.days_left} days left you pay ${formatMoney(confirm.quote.amount_minor, confirm.offer.currency)} once and get ${confirm.quote.credits} extra credits straight away.`}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" />}>Not now</DialogClose>
                {confirm.quote.amount_minor >= MIN_UPGRADE_MINOR && (
                  <Button type="button" disabled={busy} onClick={() => upgradePack(confirm.offer)} data-testid="confirm-pack-upgrade">
                    {busy ? "Opening checkout…" : `Pay ${formatMoney(confirm.quote.amount_minor, confirm.offer.currency)}`}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      {after && <PaymentOverlay state={after} onClose={() => setAfter(null)} />}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section id="subscription" aria-labelledby="subscription-heading" className="pf-card pf-sub scroll-mt-24">
      <h2 id="subscription-heading" className="text-h3">
        Subscription
      </h2>
      {children}
    </section>
  );
}
