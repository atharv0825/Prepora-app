"use client";

import { useEffect, useRef } from "react";
import { preporaLoaderHtml } from "@/lib/loader/prepora-loader-html";

// The Prepora intro animation over the landing page: shown once per browser session, then it plays
// its exit and fades away. The animation itself is the self-contained document in
// lib/loader/prepora-loader-html.ts, run in a same-origin iframe and driven through its
// window.PreporaLoader API.

const SEEN_KEY = "prepora-intro-seen";
const SHOW_MS = 2400; // how long it loops before the exit (one pass: letters in, pill fills, back)
const GIVE_UP_MS = 7000; // never cover the page longer than this
const FADE_MS = 300;

// Runs while the HTML is parsed, before first paint: a returning visitor this session never sees it.
const hideIfSeen = `try{if(sessionStorage.getItem("${SEEN_KEY}"))document.documentElement.setAttribute("data-intro-seen","")}catch(e){}`;

type LoaderApi = { setProgress: (p: number | null) => void; finish: () => void };
type LoaderWindow = Window & { PreporaLoader?: LoaderApi };

export function IntroSplash() {
  const wrap = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const el = wrap.current;
    const iframe = frame.current;
    if (!el || !iframe) return;
    const root = document.documentElement;
    if (root.hasAttribute("data-intro-seen")) return;
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Storage blocked: it shows on every visit, which is fine.
    }

    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timers: number[] = [];
    let done = false;
    let loaderWin: LoaderWindow | null = null;

    const close = () => {
      if (done) return;
      done = true;
      el.style.opacity = "0";
      timers.push(
        window.setTimeout(() => {
          root.setAttribute("data-intro-seen", "");
          document.body.style.overflow = overflow;
        }, FADE_MS),
      );
    };

    const start = () => {
      const win = iframe.contentWindow as LoaderWindow | null;
      const api = win?.PreporaLoader;
      if (!win || !api) return false;
      loaderWin = win;
      win.addEventListener("prepora-loader:finish", close);
      timers.push(window.setTimeout(() => api.finish(), SHOW_MS));
      return true;
    };

    // The iframe's script may already have run by the time this effect does.
    if (!start()) iframe.addEventListener("load", start, { once: true });
    timers.push(window.setTimeout(close, GIVE_UP_MS));

    return () => {
      timers.forEach(clearTimeout);
      iframe.removeEventListener("load", start);
      loaderWin?.removeEventListener("prepora-loader:finish", close);
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <>
      <style>{`html[data-intro-seen] #intro-splash{display:none}`}</style>
      <script dangerouslySetInnerHTML={{ __html: hideIfSeen }} />
      <div
        id="intro-splash"
        ref={wrap}
        aria-hidden="true"
        className="fixed inset-0 z-[100] bg-white transition-opacity"
        style={{ transitionDuration: `${FADE_MS}ms` }}
      >
        <iframe
          ref={frame}
          title="Prepora"
          srcDoc={preporaLoaderHtml}
          tabIndex={-1}
          className="h-full w-full border-0"
        />
      </div>
    </>
  );
}
