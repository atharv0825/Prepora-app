"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@prepora/ui/lib/utils";
import { ListeningPreview, ReadingPreview, SpeakingPreview, WritingPreview } from "./module-previews";

const modules = [
  {
    title: "Speaking",
    body: "Interview, cue card and discussion with an AI examiner, in the real test format.",
    points: [
      "All three parts, with cue cards and preparation time",
      "Band score on fluency, vocabulary, grammar and pronunciation",
      "A live AI voice examiner that follows up, on Platinum",
    ],
    Preview: SpeakingPreview,
    video: "/videos/module-speaking.mp4",
    demoMs: 10_000, // when its demo has finished (scores shown)
  },
  {
    title: "Writing",
    body: "Task 1 reports and letters, Task 2 essays, written against the real time limits.",
    points: [
      "Charts, graphs and letters for Task 1; opinion and discussion essays for Task 2",
      "Band score on all four official criteria",
      "Photos of handwritten pages, corrections and model answers on Platinum",
    ],
    Preview: WritingPreview,
    video: "/videos/module-writing.mp4",
    demoMs: 9_000,
  },
  {
    title: "Reading",
    body: "Three passages per test, in the computer-delivered split-screen layout.",
    points: [
      "All 11 question types, from True / False / Not Given to matching headings",
      "Highlight the passage and jump between questions",
      "Marked the moment you finish, with your band",
    ],
    Preview: ReadingPreview,
    video: "/videos/module-reading.mp4",
    demoMs: 7_500,
  },
  {
    title: "Listening",
    body: "Four sections and 40 questions, with UK, Australian and US accents.",
    points: [
      "Fill in forms, notes and tables while the recording plays",
      "Exam mode plays each recording once, like test day",
      "Marked instantly, with your band",
    ],
    Preview: ListeningPreview,
    video: "/videos/module-listening.mp4",
    demoMs: 8_800,
  },
];

const N = modules.length;

/**
 * A module's background film: muted, looping, faded into the page at the edges. Plays only while
 * its module is on (and loads only then); hidden for reduced motion.
 */
function StageVideo({ src, on }: { src: string; on: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [seen, setSeen] = useState(on);
  if (on && !seen) setSeen(true); // load from the first time it comes on

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (on) {
      v.currentTime = 0;
      v.play().catch(() => {});
      return;
    }
    const id = window.setTimeout(() => v.pause(), 1000); // after the fade out
    return () => window.clearTimeout(id);
  }, [on]);

  // Not on the page at all before its first turn: an empty <video> never loads, and tools that
  // wait for media (axe, for one) would wait on it.
  if (!seen) return null;
  return (
    <video
      ref={ref}
      muted
      loop
      playsInline
      preload="auto"
      src={src}
      className={cn(
        "absolute inset-0 size-full object-cover transition-opacity duration-1000 motion-reduce:hidden",
        on ? "opacity-50" : "opacity-0",
      )}
    />
  );
}
/** How long a finished demo stays before the next module comes in. */
const HOLD_MS = 3_000;
const TICK = 100;

/**
 * The four modules, one at a time: the demo on one side (alternating sides) and what the module
 * does on the other. Each demo plays through, stays 3 s, and the next module slides in. Arrows at
 * the sides (invisible until hovered or focused; swipe on phones) move back and forward.
 * The clock only runs while the section is on screen and the tab is visible; reduced motion:
 * no automatic change.
 */
export function ModuleStage() {
  const root = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // The films load only once the section is near the screen (not with the page).
  const [near, setNear] = useState(false);
  const elapsed = useRef(0);
  const touchX = useRef<number | null>(null);

  const go = (step: number) => {
    elapsed.current = 0;
    setIndex((i) => (i + step + N) % N);
  };

  useEffect(() => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px 0px" },
    );
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
    });
    if (root.current) io.observe(root.current);
    const id = window.setInterval(() => {
      if (!visible || document.hidden) return;
      elapsed.current += TICK;
      if (elapsed.current >= modules[index]!.demoMs + HOLD_MS) {
        elapsed.current = 0;
        setIndex((i) => (i + 1) % N);
      }
    }, TICK);
    return () => {
      window.clearInterval(id);
      io.disconnect();
    };
  }, [index]);

  const arrow =
    "absolute top-1/2 z-10 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-brand-teal opacity-0 transition-opacity duration-300 hover:bg-brand-foam hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring group-hover:opacity-60";

  return (
    <div
      ref={root}
      role="region"
      aria-roledescription="carousel"
      aria-label="Modules"
      className="group relative isolate mt-14"
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        const end = e.changedTouches[0]?.clientX;
        touchX.current = null;
        if (start == null || end == null || Math.abs(end - start) < 50) return;
        go(end < start ? 1 : -1);
      }}
    >
      {/* The current module's film behind the stage, fading out at every edge. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-6 -inset-y-12 -z-10 sm:-inset-x-16"
        style={{
          maskImage: "radial-gradient(ellipse 50% 50% at center, black 50%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(ellipse 50% 50% at center, black 50%, transparent 100%)",
        }}
      >
        {modules.map((m, i) => (
          <StageVideo key={m.title} src={m.video} on={near && i === index} />
        ))}
      </div>

      {/* All four in one grid cell: the tallest sets the height, only the current one shows. */}
      <div className="grid">
        {modules.map(({ title, body, points, Preview }, i) => {
          const on = i === index;
          const flip = i % 2 === 1; // demo on the right
          return (
            <article
              key={title}
              aria-hidden={on ? undefined : true}
              className={cn(
                "col-start-1 row-start-1 grid min-w-0 grid-cols-1 items-center gap-8 *:min-w-0 md:grid-cols-2 md:gap-14 lg:gap-20",
                !on && "pointer-events-none",
              )}
            >
              <div
                className={cn(
                  "transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]",
                  flip && "md:order-2",
                  !on && "scale-90 opacity-0",
                  !on && (flip ? "translate-x-4 md:translate-x-24" : "-translate-x-4 md:-translate-x-24"), // small on phones: no sideways scroll
                )}
              >
                {/* Remounted each time it comes on, so its demo starts from the beginning. */}
                <Preview key={on ? "on" : "off"} active={on} />
              </div>
              <div
                className={cn(
                  "transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]",
                  on ? "delay-150" : "translate-y-10 opacity-0",
                )}
              >
                <h3 className="text-h2">{title}</h3>
                <p className="mt-3 text-lg text-muted-foreground">{body}</p>
                <ul className="mt-6 space-y-3">
                  {points.map((p) => (
                    <li key={p} className="flex gap-3">
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand-foam text-brand-teal ring-1 ring-brand-mist">
                        <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                      </span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>

      <button type="button" aria-label="Previous module" onClick={() => go(-1)} className={cn(arrow, "-left-3 lg:-left-14")}>
        <ChevronLeft className="size-6" aria-hidden />
      </button>
      <button type="button" aria-label="Next module" onClick={() => go(1)} className={cn(arrow, "-right-3 lg:-right-14")}>
        <ChevronRight className="size-6" aria-hidden />
      </button>
    </div>
  );
}
