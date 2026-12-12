"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { Ticket } from "lucide-react";
import { CreateCheckoutResponse, billingErrorMessages, formatMoney } from "@prepora/shared/api/billing";
import { parsePromoCode, PROMO_CHECKOUT_MESSAGES, PromoQuote } from "@prepora/shared/api/promo";
import { Button } from "@prepora/ui/components/button";
import { toast } from "@prepora/ui/components/sonner";
import { useCredits } from "@/components/credits/credits-provider";
import { closePaddle, openPaddle, openRazorpay } from "@/lib/checkout-providers";
import { PaymentOverlay } from "./payment-overlay";
import { routes } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { invokeFunction } from "@/lib/supabase/functions";

/**
 * M9-F2: Buy → create-checkout → the provider's checkout in the page → the success page, which
 * waits for the webhook. Nothing changes the plan here; closing the checkout just returns.
 * M11.5-B3: `discountable` (exam packs, top-ups) adds "Have a discount code?": the code is checked
 * against this price (quote_promo_code) and sent with the checkout; a code that makes it free is
 * granted at once, no payment window.
 */
export function BuyButton({
  priceId,
  label,
  email,
  variant = "default",
  className,
  testId,
  discountable = false,
}: {
  discountable?: boolean;
  priceId: string;
  label: string;
  email?: string | null;
  variant?: "default" | "outline";
  className?: string;
  testId?: string;
}) {
  const router = useRouter();
  const { refresh } = useCredits();
  const [busy, setBusy] = useState(false);
  const [after, setAfter] = useState<"confirming" | "failed" | null>(null);
  // The discount code applied to THIS price (cleared when the price changes, e.g. the top-up slider).
  const [applied, setApplied] = useState<{ priceId: string; code: string; quote: Extract<PromoQuote, { status: "ok" }> } | null>(null);
  const promo = applied?.priceId === priceId ? applied : null;

  async function buy() {
    setBusy(true);
    // A little before now, so a webhook that beats a slow clock still counts on the success page.
    const since = Date.now() - 2 * 60_000;
    try {
      const res = await invokeFunction<unknown>(createClient(), "create-checkout", {
        body: { price_id: priceId, ...(promo ? { promo_code: promo.code } : {}) },
      });
      if (res.error?.code === "promo_invalid") {
        const why = (res.error.details as { status?: string } | undefined)?.status as keyof typeof PROMO_CHECKOUT_MESSAGES | undefined;
        toast.error(why && PROMO_CHECKOUT_MESSAGES[why] ? PROMO_CHECKOUT_MESSAGES[why] : res.error.message);
        setApplied(null);
        return;
      }
      if (res.error) {
        const known = res.error.code === "price_not_available" || res.error.code === "already_subscribed";
        // conflict: an earlier payment is still being confirmed; its message says so.
        toast.error(
          known
            ? res.error.message || billingErrorMessages[res.error.code as "price_not_available"]
            : res.error.code === "conflict"
              ? res.error.message
              : "Couldn't start checkout. Please try again.",
        );
        if (res.error.code === "already_subscribed") router.push(routes.subscription);
        return;
      }
      const checkout = CreateCheckoutResponse.parse(res.data);
      if (checkout.provider === "free") {
        toast.success(checkout.kind === "topup" ? "Credits added with your code. Nothing to pay." : "Your exam pack is active. Nothing to pay.");
        setApplied(null);
        void refresh();
        router.refresh();
        return;
      }
      const outcome = checkout.provider === "razorpay" ? await openRazorpay(checkout) : await openPaddle(checkout, { email });
      if (outcome === "paid") {
        // Cover the page first, then shut the payment window: no flash of the plans page.
        flushSync(() => setAfter("confirming"));
        closePaddle();
        router.push(`${routes.checkoutDone}?price=${encodeURIComponent(priceId)}&since=${since}`);
      } else if (outcome === "failed") setAfter("failed");
    } catch (err) {
      console.error("checkout failed", err);
      toast.error("Couldn't open the payment window. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const button = (
    <Button type="button" variant={variant} onClick={buy} disabled={busy} className={className} data-testid={testId}>
      {busy ? "Opening checkout…" : promo?.quote.free ? "Get it free" : label}
    </Button>
  );
  const overlay = after && (
    <PaymentOverlay
      state={after}
      onRetry={() => {
        setAfter(null);
        void buy();
      }}
      onClose={() => setAfter(null)}
    />
  );
  if (!discountable)
    return (
      <>
        {button}
        {overlay}
      </>
    );
  return (
    <div className="flex flex-col items-stretch gap-2">
      {button}
      <DiscountCode priceId={priceId} applied={promo} onApply={setApplied} />
      {overlay}
    </div>
  );
}

/** "Have a discount code?" → the code checked against this price → what it does, or why not. */
function DiscountCode({
  priceId,
  applied,
  onApply,
}: {
  priceId: string;
  applied: { code: string; quote: Extract<PromoQuote, { status: "ok" }> } | null;
  onApply: (a: { priceId: string; code: string; quote: Extract<PromoQuote, { status: "ok" }> } | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (applied) {
    const q = applied.quote;
    return (
      <p className="text-sm" role="status" data-testid="discount-applied">
        <span className="font-mono font-medium">{applied.code}</span>:{" "}
        {q.free ? (
          <strong>free with this code</strong>
        ) : (
          <>
            <strong className="tabular-nums">{formatMoney(q.final_minor, q.currency)}</strong>{" "}
            <span className="text-muted-foreground tabular-nums line-through">{formatMoney(q.amount_minor, q.currency)}</span>
          </>
        )}{" "}
        <button type="button" className="cursor-pointer text-muted-foreground underline underline-offset-4" onClick={() => onApply(null)}>
          Remove
        </button>
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex cursor-pointer items-center gap-1.5 self-start text-xs font-medium underline underline-offset-4">
        <Ticket className="size-3.5" aria-hidden /> Have a discount code?
      </button>
    );
  }

  const check = async () => {
    const parsed = parsePromoCode(code);
    if (!parsed) {
      setProblem(PROMO_CHECKOUT_MESSAGES.invalid);
      return;
    }
    setChecking(true);
    setProblem(null);
    const { data, error } = await createClient().rpc("quote_promo_code", { p_code: parsed, p_price_id: priceId });
    setChecking(false);
    const q = error ? null : PromoQuote.safeParse(data);
    if (!q?.success) return setProblem("Couldn't check that code just now. Please try again.");
    if (q.data.status === "ok") onApply({ priceId, code: parsed, quote: q.data });
    else setProblem(PROMO_CHECKOUT_MESSAGES[q.data.status]);
  };

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void check();
      }}
    >
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={`discount-${priceId}`}>
          Discount code
        </label>
        <input
          id={`discount-${priceId}`}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Discount code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={30}
          className="h-9 min-w-0 flex-1 rounded-full border border-border bg-background px-3 text-sm uppercase focus-visible:outline-2 focus-visible:outline-ring"
        />
        <Button type="submit" size="sm" variant="outline" disabled={checking || !code.trim()}>
          {checking ? "…" : "Apply"}
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}
