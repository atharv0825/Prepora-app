"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { LiveExaminerMascot } from "@/components/speaking/live-examiner-mascot";
import { routes } from "@/lib/routes";

// M10-F2 UI: the voice examiner card on the Speaking page. Platinum clicks the animated examiner
// (or anywhere on the card) and the primary green spills over the whole screen, navbar too, like
// water, then the voice examiner page opens and the green drains away (LiveSplashReveal).

const SPLASH_KEY = "prepora:live-splash";
const SPILL_MS = 450;

const TITLE = "Full test with the AI voice examiner";
const NOTE = "Parts 1, 2 and 3 as one conversation, out loud, like test day. The examiner listens and follows up on what you say.";

/** Click → green spill from `from` over the whole screen → the voice examiner page. */
function useLiveSpill(enabled: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  // Once the page has changed, the spill is done: remove it (the header button stays mounted
  // across pages, so without this the green would cover the new page; LiveSplashReveal drains it).
  const [path, setPath] = useState(pathname);
  if (path !== pathname) {
    setPath(pathname);
    if (origin) setOrigin(null);
  }

  useEffect(() => {
    if (enabled) router.prefetch(routes.speakingLive);
  }, [enabled, router]);

  const start = (from: HTMLElement | null) => {
    if (origin) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return router.push(routes.speakingLive);
    const r = from?.getBoundingClientRect();
    setOrigin(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    sessionStorage.setItem(SPLASH_KEY, "1");
    setTimeout(() => router.push(routes.speakingLive), SPILL_MS);
  };
  const overlay = origin ? createPortal(<Spill x={origin.x} y={origin.y} />, document.body) : null;
  return { start, overlay };
}

/** A tile like the Part 1 / Part 2 cards (GroupCard), centred below them in the same panel. */
export function LiveExaminerLaunch({ platinum }: { platinum: boolean }) {
  const { start, overlay } = useLiveSpill(platinum);
  const mascot = useRef<HTMLSpanElement>(null);

  const inner = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span ref={mascot} className="-m-2 shrink-0 transition-transform duration-300 group-hover:scale-105">
          <LiveExaminerMascot className="size-16" />
        </span>
        <span aria-hidden className="grid size-10 place-items-center rounded-full bg-muted transition-colors group-hover:bg-foreground group-hover:text-background">
          <ArrowUpRight className="size-4" />
        </span>
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-lg font-medium">{TITLE}</span>
        <span className="text-sm text-muted-foreground">{NOTE}</span>
      </span>
      <span className="mt-auto flex min-h-11 flex-wrap items-end justify-between gap-2 border-t border-border pt-4 text-xs">
        <span className="text-muted-foreground">
          <span className="font-medium text-foreground">Parts 1–3</span> · about 11–14 minutes
        </span>
        <span className={platinum ? "rounded-full bg-primary px-2.5 py-1 font-medium text-primary-foreground" : "rounded-full bg-muted px-2.5 py-1 font-medium"}>
          {platinum ? "Start" : "Part of Platinum"}
        </span>
      </span>
    </>
  );
  const cls =
    "group flex h-full w-full flex-col gap-5 rounded-3xl bg-card p-5 text-left text-card-foreground shadow-xs transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-6";

  return (
    <div aria-label="Voice examiner" role="group" className="sm:col-span-2 sm:mx-auto sm:w-[calc(50%-0.5rem)]" data-testid="live-examiner-card">
      {platinum ? (
        <button type="button" onClick={() => start(mascot.current)} className={`${cls} cursor-pointer`}>
          {inner}
        </button>
      ) : (
        <Link href={routes.upgrade} className={cls}>
          {inner}
        </Link>
      )}
      {overlay}
    </div>
  );
}

/** The examiner in the header, next to the credits: Platinum gets the spill into the voice examiner; others see the Platinum page. */
export function LiveExaminerNavButton({ platinum }: { platinum: boolean }) {
  const { start, overlay } = useLiveSpill(platinum);
  const pathname = usePathname();
  const here = pathname === routes.speakingLive;
  const label = "Speaking test with the AI voice examiner";
  const cls = "block cursor-pointer rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-ring";
  const icon = <LiveExaminerMascot className="size-10" />;
  return (
    <span className="group relative hidden sm:inline-flex">
      {!platinum || here ? (
        <Link href={routes.speakingLive} aria-label={label} className={cls} data-testid="nav-live-examiner">
          {icon}
        </Link>
      ) : (
        <button type="button" aria-label={label} onClick={(e) => start(e.currentTarget)} className={cls} data-testid="nav-live-examiner">
          {icon}
        </button>
      )}
      {/* Our own tooltip (like the dashboard's), below the header icon. Visual only (the button has
          the label), right-aligned so it never sticks out past the window edge. Hidden on phones. */}
      <span
        aria-hidden
        style={{ top: "calc(100% + 10px)" }}
        className="pointer-events-none invisible absolute right-0 z-50 group-focus-within:visible group-hover:visible translate-y-1 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-background opacity-0 shadow-md transition-all duration-200 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100"
      >
        <span className="absolute -top-1 right-4 size-2 rotate-45 bg-foreground" aria-hidden />
        {platinum ? label : `${label} · Platinum`}
      </span>
      {overlay}
    </span>
  );
}

/** Green liquid growing from (x, y) until it covers the screen; droplets run ahead and merge (goo filter). */
function Spill({ x, y }: { x: number; y: number }) {
  const root = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = root.current;
    if (!svg) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const R = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 60;
    const main = svg.querySelector<SVGCircleElement>("[data-main]")!;
    main.setAttribute("r", String(R));
    main.animate([{ transform: "scale(0)" }, { transform: "scale(1)" }], { duration: SPILL_MS, easing: "cubic-bezier(.55,0,.35,1)", fill: "forwards" });
    svg.querySelectorAll<SVGCircleElement>("[data-drop]").forEach((c, i, all) => {
      const a = (i / all.length) * Math.PI * 2 + Math.random() * 0.5;
      const d = R * (0.35 + Math.random() * 0.4);
      c.setAttribute("r", String(18 + Math.random() * 34));
      c.animate(
        [
          { transform: "translate(0,0) scale(0)" },
          { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(1)` },
        ],
        { duration: SPILL_MS * 0.7, delay: Math.random() * 60, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" },
      );
    });
  }, [x, y]);

  return (
    <svg ref={root} className="pointer-events-auto fixed inset-0 z-[9999] size-full" aria-hidden data-testid="live-spill">
      <defs>
        <filter id="live-goo">
          <feGaussianBlur in="SourceGraphic" stdDeviation="14" />
          <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10" />
        </filter>
      </defs>
      <g filter="url(#live-goo)" fill="var(--primary)">
        <circle data-main cx={x} cy={y} r="0" style={{ transformBox: "fill-box", transformOrigin: "center", transform: "scale(0)" }} />
        {Array.from({ length: 12 }, (_, i) => (
          <circle key={i} data-drop cx={x} cy={y} r="0" style={{ transformBox: "fill-box", transformOrigin: "center", transform: "scale(0)" }} />
        ))}
      </g>
    </svg>
  );
}

/** On the voice examiner page: if we arrived through the spill, start fully green and drain away. */
export function LiveSplashReveal() {
  const [show, setShow] = useState(() => typeof window !== "undefined" && sessionStorage.getItem(SPLASH_KEY) === "1");
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    sessionStorage.removeItem(SPLASH_KEY);
    if (!show || !el.current) return;
    const anim = el.current.animate(
      [
        { clipPath: "circle(150% at 50% 50%)", opacity: 1 },
        { clipPath: "circle(0% at 50% 100%)", opacity: 1 },
      ],
      { duration: 400, delay: 50, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards" },
    );
    anim.onfinish = () => setShow(false);
    return () => anim.cancel();
  }, [show]);
  if (!show) return null;
  return <div ref={el} className="pointer-events-none fixed inset-0 z-[9999] bg-primary" aria-hidden />;
}
