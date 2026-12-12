"use client";

import { LoaderCircle, XCircle } from "lucide-react";
import { Button } from "@prepora/ui/components/button";

/**
 * Covers the page the moment the payment window finishes, so the student goes straight from the
 * provider's checkout to "Confirming…" (then the success page) or "didn't go through", never
 * back to the plans page in between. "confirming" matches CheckoutWaiter's waiting screen.
 */
export function PaymentOverlay({ state, onRetry, onClose }: { state: "confirming" | "failed"; onRetry?: () => void; onClose?: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background px-6" role={state === "failed" ? "alertdialog" : "status"} aria-live="polite" data-testid={`payment-${state}`}>
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        {state === "confirming" ? (
          <>
            <LoaderCircle className="size-10 animate-spin text-primary" aria-hidden />
            <h1 className="text-h2">Confirming your payment…</h1>
            <p className="text-muted-foreground">Payment received. This takes a few seconds. Please keep this page open.</p>
          </>
        ) : (
          <>
            <XCircle className="size-10 text-destructive" aria-hidden />
            <h1 className="text-h2">Payment didn&apos;t go through</h1>
            <p className="text-muted-foreground">No money was taken. You can try again, or use a different card or payment method.</p>
            <div className="flex gap-3">
              {onRetry && <Button onClick={onRetry}>Try again</Button>}
              <Button variant="outline" onClick={onClose}>
                Back
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
