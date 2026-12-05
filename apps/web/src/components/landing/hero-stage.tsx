"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@prepora/ui/lib/utils";
import { IeltsWord } from "./ielts-word";

// Each slide is a headline with its own background video. A slide lasts as long as its video:
// when the video ends, the headline and video crossfade to the next slide, and after the last
// slide the loop goes back to the first. If a video can't play (autoplay blocked), the slide moves
// on after FALLBACK_MS instead.
const FALLBACK_MS = 8000;

const slides: { video: string; line: ReactNode }[] = [
  {
    video: "/videos/hero.mp4",
    line: (
      <>
        Everything you need to reach <IeltsWord />{" "}
        <span className="text-accent-serif">Band 8+</span>.
      </>
    ),
  },
  {
    video: "/videos/graduate.mp4",
    line: (
      <>
        We help you get your dream band and your{" "}
        <span className="text-accent-serif">dream university</span>.
      </>
    ),
  },
];

/** The rotating hero background: one muted video per slide, crossfading; `onEnd` advances. */
export function HeroVideos({ index, onEnd }: { index: number; onEnd: () => void }) {
  const refs = useRef<(HTMLVideoElement | null)[]>([]);

  // Only the visible slide's video plays. The others stop once they have faded out (1s) and
  // rewind, so each slide starts its video from the beginning.
  useEffect(() => {
    let fallback = 0;
    refs.current[index]?.play().catch(() => {
      fallback = window.setTimeout(onEnd, FALLBACK_MS);
    });
    const t = window.setTimeout(() => {
      refs.current.forEach((v, i) => {
        if (v && i !== index) {
          v.pause();
          v.currentTime = 0;
        }
      });
    }, 1000);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(fallback);
    };
  }, [index, onEnd]);

  return slides.map((s, i) => (
    <video
      key={s.video}
      ref={(el) => {
        refs.current[i] = el;
      }}
      aria-hidden
      autoPlay={i === 0}
      muted
      playsInline
      onEnded={i === index ? onEnd : undefined}
      preload="auto"
      className={cn(
        "absolute inset-0 size-full object-cover transition-opacity duration-1000 motion-reduce:hidden",
        i === index ? "opacity-100" : "opacity-0",
      )}
    >
      <source src={s.video} type="video/mp4" />
    </video>
  ));
}

/**
 * The rotating headline. All lines share one grid cell; the heading's height follows the visible
 * line (measured, and re-measured on resize) and animates, so the subtitle and button glide up or
 * down instead of leaving the gap of the tallest line. Before measuring (server render) it is the
 * natural height of the tallest line.
 */
export function HeroLines({ index }: { index: number }) {
  const lines = useRef<(HTMLSpanElement | null)[]>([]);
  const [height, setHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = lines.current[index];
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index]);

  return (
    <h1
      className="motion-up grid max-w-4xl overflow-hidden text-display transition-[height] duration-700 ease-out"
      style={height ? { height } : undefined}
    >
      {slides.map((s, i) => (
        <span
          key={i}
          ref={(el) => {
            lines.current[i] = el;
          }}
          aria-hidden={i !== index}
          className={cn(
            "col-start-1 row-start-1 self-start transition-[opacity,transform] duration-700 ease-out",
            i === index ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
          )}
        >
          {s.line}
        </span>
      ))}
    </h1>
  );
}

/**
 * The hero (see hero.tsx for the grid): owns the slide index, so the headline and its background
 * video change together, each slide lasting as long as its video. With prefers-reduced-motion the
 * first slide stays. `content` (subtitle + button) and `below` (feature cards) are rendered
 * on the server and passed in.
 */
export function HeroStage({ content, below }: { content: ReactNode; below: ReactNode }) {
  const [index, setIndex] = useState(0);
  const next = useCallback(() => {
    // Reduced motion: the videos are hidden and the first slide stays.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setIndex((i) => (i + 1) % slides.length);
  }, []);

  return (
    <div className="grid grid-rows-[auto_1fr_1fr]">
      {/* Background videos; the white wash keeps the headline readable over them. */}
      <div aria-hidden className="pointer-events-none relative col-start-1 row-start-1 row-end-3 overflow-hidden">
        <HeroVideos index={index} onEnd={next} />
        <div className="absolute inset-0 bg-background/50" />
      </div>
      <section
        data-header-glass
        className="relative col-start-1 row-start-1 flex min-h-svh flex-col justify-center py-32 sm:py-36"
      >
        <div className="container-page flex flex-col items-center gap-6 text-center">
          <HeroLines index={index} />
          {content}
        </div>
      </section>
      <div className="relative col-start-1 row-start-2 row-end-4">{below}</div>
    </div>
  );
}
