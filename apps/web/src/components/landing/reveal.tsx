"use client";

import { useEffect, useRef } from "react";
import "./motion.css";

type From = "up" | "left" | "right" | "scale";

/**
 * Animates content in when it scrolls into view: up (default), from the left/right, or a small
 * scale-up; `delay` (ms) staggers items in a row. Adds `motion-shown` once in view, which starts
 * child animations such as `.motion-bar`.
 * Server-rendered content is visible by default; it's only hidden once JS is running and the
 * element is still below the fold, so nothing disappears if JS fails. Reduced motion: the global
 * CSS makes the animation instant.
 */
export function Reveal({
  children,
  className,
  from = "up",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  from?: From;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    el.classList.add("opacity-0");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          el.style.animationDelay = `${delay}ms`;
          el.classList.remove("opacity-0");
          el.classList.add(`motion-${from}`, "motion-shown");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [from, delay]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
