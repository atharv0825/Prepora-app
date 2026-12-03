"use client";

import { useEffect } from "react";
import { toast } from "@prepora/ui/components/sonner";

// M11-F3: registers /sw.js (offline page) and offers a new version when one is deployed. The new
// worker waits until the student presses Reload, so nothing changes under a test in progress.
// Off in `next dev` (the worker would cache nothing useful and gets in the way of hot reload).

export function ServiceWorkerManager() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    const offer = (waiting: ServiceWorker) => {
      toast("A new version of Prepora is ready", {
        id: "new-version",
        duration: Infinity,
        description: "Reload to use it. Finish a test first if you're in one.",
        action: {
          label: "Reload",
          onClick: () => {
            navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
            waiting.postMessage({ type: "SKIP_WAITING" });
          },
        },
      });
    };

    let registration: ServiceWorkerRegistration | undefined;
    const check = () => void registration?.update().catch(() => {});
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        registration = reg;
        // A new version already waiting (found on an earlier visit), when an older one is in control.
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const next = reg.installing;
          next?.addEventListener("statechange", () => {
            if (next.state === "installed" && navigator.serviceWorker.controller) offer(next);
          });
        });
      })
      .catch((err) => console.warn("service worker registration failed", err));

    // Look for a new version when the student comes back to the tab, and every 30 minutes.
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, 30 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, []);
  return null;
}
