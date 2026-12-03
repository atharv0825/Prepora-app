"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@prepora/ui/components/button";
import { CONSENT_KEY } from "@/lib/cookie-consent";

// M11-F3: "Install Prepora" inside the signed-in app.
//   * Chrome / Edge / Android: the browser's own install dialog (beforeinstallprompt).
//   * Safari on iPhone and iPad: no install API, so a short how-to (Share → Add to Home Screen).
// Not shown when already installed, after "Not now" (for 30 days), or while the cookie notice is
// still open (one card at the bottom at a time).

const DISMISS_KEY = "prepora:install-dismissed";
const DISMISS_DAYS = 30;

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return true;
  }
}

function installed(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function iosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

function cookieChoiceMade(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) !== null;
  } catch {
    return false;
  }
}

export function InstallPrompt() {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    if (installed() || dismissedRecently()) return;
    const onPrompt = (e: Event) => {
      e.preventDefault(); // we show our own card instead of the browser's mini bar
      setEvent(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const t = setTimeout(() => setIos(iosSafari()), 0);
    const onInstalled = () => setEvent(null);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const [hidden, setHidden] = useState(false);
  if (hidden || (!event && !ios) || !cookieChoiceMade()) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    setHidden(true);
  };

  return (
    <div
      role="region"
      aria-label="Install Prepora"
      className="fixed inset-x-3 bottom-3 z-[55] mx-auto flex max-w-md items-start gap-3 rounded-3xl border border-foreground/10 bg-card/90 p-4 text-sm shadow-lg backdrop-blur-xl sm:bottom-5"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      data-testid="install-prompt"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a 40px local icon */}
      <img src="/icons/icon-192.png" alt="" className="size-10 shrink-0 rounded-xl" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="font-medium">Install Prepora</p>
        {event ? (
          <>
            <p className="text-muted-foreground">Open it from your home screen like an app, full screen.</p>
            <Button
              size="sm"
              className="self-start"
              onClick={async () => {
                await event.prompt();
                const { outcome } = await event.userChoice;
                if (outcome === "dismissed") dismiss();
                else setHidden(true);
              }}
            >
              <Download aria-hidden /> Install
            </Button>
          </>
        ) : (
          <p className="text-muted-foreground">
            Tap <Share className="inline size-4 align-text-bottom" aria-label="Share" /> then &quot;Add to Home Screen&quot;.
          </p>
        )}
      </div>
      <button type="button" onClick={dismiss} aria-label="Not now" className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
