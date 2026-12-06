"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { Button, buttonVariants } from "@prepora/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@prepora/ui/components/dialog";
import { routes } from "@/lib/routes";

// A test outside the student's plan: "Unlock with Gold" and a way to the plans page.
//   * LockedTestButton: the locked card's main target; opens the popup instead of the test.
//   * UpgradeDialog open: when a locked test is opened by its link (the test page).

/** The popup. `closeHref`: where "Not now" goes when there's nothing behind it to return to. */
export function UpgradeDialog({ plan, title, open, onOpenChange, closeHref }: { plan: string; title?: string; open: boolean; onOpenChange: (open: boolean) => void; closeHref?: string }) {
  const router = useRouter();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next && closeHref) router.push(closeHref);
      }}
    >
      <DialogContent data-testid="upgrade-dialog">
        <DialogHeader>
          <span aria-hidden className="mb-1 grid size-10 place-items-center rounded-full bg-secondary">
            <Lock className="size-4" />
          </span>
          <DialogTitle>Unlock {title ?? "this test"} with {plan}</DialogTitle>
          <DialogDescription>
            This test is part of the {plan} plan. Upgrade to take it, along with every other test in {plan}.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Not now</DialogClose>
          <Link href={routes.upgrade} className={buttonVariants()} data-testid="upgrade-see-plans">
            See plans
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The locked card's main target: looks like its link, opens the popup. */
export function LockedTestButton({ plan, title, label, className, children }: { plan: string; title: string; label: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={label} aria-haspopup="dialog" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      <UpgradeDialog plan={plan} title={title} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Opened by its link: the popup shows at once; "Not now" goes back to the module's tests. */
export function LockedTestPrompt({ plan, backHref }: { plan: string; backHref: string }) {
  const [open, setOpen] = useState(true);
  return <UpgradeDialog plan={plan} open={open} onOpenChange={setOpen} closeHref={backHref} />;
}
