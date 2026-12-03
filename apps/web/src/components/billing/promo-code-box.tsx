"use client";

import { useState } from "react";
import { Ticket } from "lucide-react";
import { parsePromoCode, PROMO_MESSAGES, RedeemPromoResult } from "@prepora/shared/api/promo";
import { Button } from "@prepora/ui/components/button";
import { useCredits } from "@/components/credits/credits-provider";
import { createClient } from "@/lib/supabase/client";

// M11.5-F2: "Have a promo code?" on the Plans page. A credits code is redeemed here (the credits
// show in the balance at once); a discount code is for checkout and says so.

export function PromoCodeBox() {
  const { refresh } = useCredits();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex cursor-pointer items-center gap-2 self-start text-sm font-medium underline underline-offset-4">
        <Ticket className="size-4" aria-hidden /> Have a promo code?
      </button>
    );
  }

  const redeem = async () => {
    const parsed = parsePromoCode(code);
    if (!parsed) {
      setResult({ ok: false, text: PROMO_MESSAGES.invalid });
      return;
    }
    setBusy(true);
    setResult(null);
    const { data, error } = await createClient().rpc("redeem_promo_code", { p_code: parsed });
    setBusy(false);
    const r = error ? null : RedeemPromoResult.safeParse(data);
    if (!r?.success) {
      setResult({ ok: false, text: "Couldn't check that code just now. Please try again." });
      return;
    }
    if (r.data.status === "redeemed") {
      const until = new Date(r.data.expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      setResult({ ok: true, text: `${r.data.credits} credits added. They last until ${until}.` });
      setCode("");
      void refresh();
    } else {
      setResult({ ok: false, text: PROMO_MESSAGES[r.data.status] });
    }
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void redeem();
      }}
      data-testid="promo-box"
    >
      <label htmlFor="promo-code" className="text-sm font-medium">
        Promo code
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="promo-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={30}
          className="h-10 w-48 rounded-full border border-border bg-background px-4 text-base uppercase focus-visible:outline-2 focus-visible:outline-ring"
        />
        <Button type="submit" size="sm" className="h-10" disabled={busy || !code.trim()}>
          {busy ? "Checking…" : "Apply"}
        </Button>
      </div>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-accent-green" : "text-sm text-destructive"}>
          {result.text}
        </p>
      )}
    </form>
  );
}
