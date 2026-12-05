"use client";

import { cn } from "@prepora/ui/lib/utils";
import { useEffect, useRef } from "react";

// The voice examiner's "speaking orb" (M10-F2 UI): a soft green sphere whose colours swirl slowly
// and which swells with the voice that's playing (the examiner's, or the student's microphone).
// `level()` is read every frame (0..1); nothing re-renders, the size goes through a CSS variable.

const css = `
@keyframes orb-spin { to { transform: rotate(360deg) } }
@keyframes orb-drift-a { 0%,100% { transform: translate(-12%, -8%) scale(1) } 50% { transform: translate(10%, 12%) scale(1.15) } }
@keyframes orb-drift-b { 0%,100% { transform: translate(14%, 10%) scale(1.1) } 50% { transform: translate(-10%, -14%) scale(.9) } }
@keyframes orb-morph { 0%,100% { border-radius: 50% 50% 50% 50% } 33% { border-radius: 52% 48% 50% 50% / 48% 52% 48% 52% } 66% { border-radius: 48% 52% 52% 48% / 52% 48% 52% 48% } }
`;

export function LiveOrb({ level, speaking, className }: { level: () => number; speaking: boolean; className?: string }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    let shown = 0;
    const tick = () => {
      const target = Math.min(1, level() * 5);
      shown += (target - shown) * (target > shown ? 0.35 : 0.08); // quick to swell, slow to settle
      el.current?.style.setProperty("--lvl", shown.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [level]);

  const spin = speaking ? "6s" : "14s";
  return (
    <div ref={el} className={cn("relative size-40 transition-[width,height] duration-700 sm:size-48", className)} style={{ ["--lvl" as string]: 0 }} aria-hidden data-testid="live-orb">
      <style>{css}</style>
      {/* halo */}
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background: "radial-gradient(circle, rgba(63,196,140,.55), rgba(63,196,140,0) 70%)",
          filter: "blur(24px)",
          transform: "scale(calc(1.05 + var(--lvl) * .45))",
          opacity: "calc(.5 + var(--lvl) * .5)",
        }}
      />
      {/* sphere */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          borderRadius: "50%",
          transform: "scale(calc(1 + var(--lvl) * .16))",
          animation: "orb-morph 5s ease-in-out infinite",
          boxShadow: "inset 0 -12px 30px rgba(8,34,43,.12)",
        }}
      >
        <div
          className="absolute"
          style={{
            inset: "-30%",
            background: "conic-gradient(from 0deg, #3fc48c, #a7e6c9, #68c1a7, #eafaf0, #37918a, #3fc48c)",
            animation: `orb-spin ${spin} linear infinite`,
            filter: "blur(14px)",
          }}
        />
        <div className="absolute size-3/4 rounded-full" style={{ left: "5%", top: "10%", background: "radial-gradient(circle, rgba(234,250,240,.9), rgba(234,250,240,0) 65%)", animation: "orb-drift-a 7s ease-in-out infinite" }} />
        <div className="absolute size-2/3 rounded-full" style={{ right: "0%", bottom: "0%", background: "radial-gradient(circle, rgba(55,145,138,.7), rgba(55,145,138,0) 65%)", animation: "orb-drift-b 9s ease-in-out infinite" }} />
        <div className="absolute inset-0" style={{ background: "radial-gradient(circle at 32% 26%, rgba(255,255,255,.75), rgba(255,255,255,0) 38%)" }} />
      </div>
    </div>
  );
}
