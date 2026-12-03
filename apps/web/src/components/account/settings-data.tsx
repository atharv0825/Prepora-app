"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { toast } from "@prepora/ui/components/sonner";
import { DELETE_ACCOUNT_CONFIRM, type DeleteAccountResponse, exportFileName } from "@prepora/shared/api/account";
import { Button } from "@prepora/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@prepora/ui/components/dialog";
import { resetUser } from "@/lib/analytics";
import { createClient } from "@/lib/supabase/client";
import { invokeFunction } from "@/lib/supabase/functions";

// Settings → Your data (M11-F5, on M11-B1): download everything as JSON (export_my_data), and
// delete the account for good (delete-account, after typing DELETE).

/** Download a copy of your data: one JSON file. */
export function ExportData() {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const { data, error } = await createClient().rpc("export_my_data");
      if (error) throw error;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFileName(new Date());
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error("export_my_data failed", err);
      toast.error("Couldn't prepare your data. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" onClick={() => void download()} disabled={busy} className="self-start">
      <Download aria-hidden /> {busy ? "Preparing…" : "Download my data"}
    </Button>
  );
}

/** Delete the account: a dialog where the student types DELETE. */
export function DeleteAccount({ hasPlan, isAdmin }: { hasPlan: boolean; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (isAdmin) {
    return <p className="text-sm text-muted-foreground">Admin accounts can&apos;t be deleted here. Ask another admin to remove yours.</p>;
  }

  const confirm = async () => {
    setBusy(true);
    setMessage(null);
    const supabase = createClient();
    const r = await invokeFunction<DeleteAccountResponse>(supabase, "delete-account", { body: { confirm: DELETE_ACCOUNT_CONFIRM } });
    if (r.error) {
      setBusy(false);
      setMessage(r.error.message);
      return;
    }
    // The account is gone: forget it in analytics and on this device, then the home page.
    resetUser();
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    // A full page load on purpose: nothing of the deleted account stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/?account=deleted");
  };

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)} className="self-start" data-testid="delete-account">
        <Trash2 aria-hidden /> Delete my account
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (busy) return;
          setOpen(o);
          if (!o) {
            setTyped("");
            setMessage(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This can&apos;t be undone. Your profile, results, essays, recordings, photos and credits are deleted.
              {hasPlan && " Your plan stops at once: it won't renew, and the time and credits left on it are lost."} Payment records are kept,
              without your name, because the law requires it.
            </DialogDescription>
          </DialogHeader>
          <label className="flex flex-col gap-1.5 text-sm">
            <span>
              Type <span className="font-semibold">{DELETE_ACCOUNT_CONFIRM}</span> to confirm
            </span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="h-10 rounded-full border border-border bg-background px-4 text-base focus-visible:outline-2 focus-visible:outline-ring"
              data-testid="delete-confirm"
            />
          </label>
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" disabled={busy} />}>Keep my account</DialogClose>
            <Button variant="destructive" disabled={typed !== DELETE_ACCOUNT_CONFIRM || busy} onClick={() => void confirm()}>
              {busy ? "Deleting…" : "Delete for good"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
