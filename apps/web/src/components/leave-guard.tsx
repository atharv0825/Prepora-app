"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@prepora/ui/components/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@prepora/ui/components/dialog";

// "Leave the test?" before leaving a test in progress. A test screen turns it on with
// useLeaveGuard(active, { description }); the provider (in the app layout) then:
//   * asks with the browser's own prompt before the tab is closed, reloaded or sent to another site
//     (beforeunload: browsers show their own wording, not ours);
//   * stops clicks on links inside the app (header, menu, "← Speaking"…) and asks in a dialog: Stay,
//     or Leave (the screen's onLeave runs first, then the page opens).
// The browser's Back button isn't stopped: the App Router has no way to cancel it.

export type LeaveGuardOptions = {
  title?: string;
  /** What leaving means for this test (what's kept, what's lost). */
  description: string;
  /** Runs when the student confirms leaving, before the next page opens (e.g. stop a live session). */
  onLeave?: () => void;
};

type Registry = { set: (id: symbol, guard: LeaveGuardOptions | null) => void };
const Context = createContext<Registry | null>(null);

export function LeaveGuardProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const guards = useRef(new Map<symbol, LeaveGuardOptions>());
  const [asking, setAsking] = useState<{ href: string; guard: LeaveGuardOptions } | null>(null);
  const set = useCallback<Registry["set"]>((id, guard) => {
    if (guard) guards.current.set(id, guard);
    else guards.current.delete(id);
  }, []);
  const [registry] = useState<Registry>(() => ({ set }));

  useEffect(() => {
    // The most recently turned-on guard speaks for the page.
    const current = () => [...guards.current.values()].at(-1) ?? null;
    const onClick = (e: MouseEvent) => {
      const guard = current();
      if (!guard || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      if ((a.target && a.target !== "_self") || a.hasAttribute("download") || a.closest("[data-leave-guard-ignore]")) return;
      const url = new URL(a.href, window.location.href);
      // Another site: the browser's own prompt (beforeunload) asks.
      if (url.origin !== window.location.origin) return;
      // The same page (a #section link, the tab already open): nothing is left.
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setAsking({ href: `${url.pathname}${url.search}${url.hash}`, guard });
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (!current()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    // Capture phase: before next/link's own click handler navigates.
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);

  function leave() {
    if (!asking) return;
    const { href, guard } = asking;
    guards.current.clear(); // the test screen is going away; don't ask again on the way out
    setAsking(null);
    guard.onLeave?.();
    router.push(href);
  }

  return (
    <Context.Provider value={registry}>
      {children}
      <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent data-testid="leave-guard" data-leave-guard-ignore>
          <DialogHeader>
            <DialogTitle>{asking?.guard.title ?? "Leave the test?"}</DialogTitle>
            <DialogDescription>{asking?.guard.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Stay in the test</DialogClose>
            <Button variant="destructive" onClick={leave}>
              Leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Context.Provider>
  );
}

/** Ask before leaving while `active` (a test in progress). Outside the provider it does nothing. */
export function useLeaveGuard(active: boolean, options: LeaveGuardOptions) {
  const registry = useContext(Context);
  const [id] = useState(() => Symbol("leave-guard"));
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const { title, description } = options;
  useEffect(() => {
    if (!registry) return;
    registry.set(id, active ? { title, description, onLeave: () => latest.current.onLeave?.() } : null);
    return () => registry.set(id, null);
  }, [registry, id, active, title, description]);
}
