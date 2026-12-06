"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Mic, Pause, Play } from "lucide-react";
import { cn } from "@prepora/ui/lib/utils";
import { mmss, typed } from "./showcase/shared";
import "./motion.css";

// Self-playing demos for the landing page's modules section, one per module. Each plays once,
// from the start, while it is the module on stage (module-stage.tsx remounts it each time), on
// screen and the tab is visible, then holds its finished state. Decorative: the module's own text
// says the same thing (aria-hidden).
// Reduced motion: no ticking; each shows its finished state.

const LOOP_MS = 10_000;
const TICK = 50;

export type PreviewProps = { active?: boolean };

function useLoop(active = true, loopMs = LOOP_MS) {
  const ref = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setT(loopMs - 1));
      return () => cancelAnimationFrame(id);
    }
    let visible = false;
    const io = new IntersectionObserver(([e]) => {
      visible = Boolean(e?.isIntersecting);
    });
    if (ref.current) io.observe(ref.current);
    const id = window.setInterval(() => {
      if (visible && !document.hidden) setT((p) => Math.min(p + TICK, loopMs - 1));
    }, TICK);
    return () => {
      window.clearInterval(id);
      io.disconnect();
    };
  }, [active, loopMs]);

  return { ref, t };
}

/** The area every demo sits in: no box of its own, just the demo's white cards on the page. */
function Panel({ children, className, panelRef }: { children: React.ReactNode; className?: string; panelRef: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={panelRef}
      aria-hidden
      className={cn(
        "relative h-[28rem] text-brand-ink select-none",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-brand-mist bg-white px-2.5 py-1 text-[11px] font-medium", className)}>
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Speaking: a voice "blob" that moves with whoever is talking, captions, then the scores.     */
/* ------------------------------------------------------------------------------------------ */

const QUESTION = "Why do you think people enjoy travelling to new places?";
const ANSWER = "I'd say it's mostly curiosity. When you visit somewhere new, you notice things you'd never see at home…";
const SPEAKING_SCORES = [
  ["Fluency", "7.0"],
  ["Vocabulary", "6.5"],
  ["Grammar", "7.0"],
  ["Pronunciation", "7.0"],
] as const;

export function SpeakingPreview({ active }: PreviewProps) {
  const { ref, t } = useLoop(active);
  const examiner = t < 3800;
  const student = t >= 3800 && t < 7600;
  const scored = t >= 7600;
  // A speech-like level: two sines beating against each other, quieter while the student talks.
  const talk = examiner || student;
  const level = talk ? Math.abs(Math.sin(t / 140) * Math.sin(t / 390)) * (examiner ? 1 : 0.6) : 0;

  return (
    <Panel panelRef={ref} className="flex flex-col items-center">
      <div className="flex w-full items-center justify-between">
        <Chip>Speaking · Part 3</Chip>
        <Chip className={cn("transition-colors", student && "border-brand-sea")}>
          <span className={cn("size-1.5 rounded-full", talk ? "animate-pulse bg-brand-sea" : "bg-brand-mist")} />
          {examiner ? "Examiner speaking" : student ? "You're answering" : "Scored"}
        </Chip>
      </div>

      {/* The blob */}
      <div className="relative my-auto grid size-56 place-items-center sm:size-64">
        {talk &&
          [0, 1, 2].map((i) => (
            <span
              key={i}
              className="absolute inset-6 rounded-full border-2 border-brand-primary/70"
              style={{ animation: `ring-out 2.4s ease-out ${i * 0.8}s infinite` }}
            />
          ))}
        <div className="relative size-44 transition-transform duration-100 ease-out sm:size-52" style={{ transform: `scale(${1 + level * 0.2})` }}>
          <span
            className="absolute -inset-6 bg-brand-primary/60 blur-3xl"
            style={{ animation: "blob-morph 7s ease-in-out infinite", borderRadius: "50%" }}
          />
          <span
            className="absolute inset-0"
            style={{
              animation: "blob-morph 7s ease-in-out infinite, blob-spin 18s linear infinite",
              background: student
                ? "radial-gradient(circle at 30% 25%, #eafaf0, #68c1a7 30%, #37918a 60%, #1c5f66)"
                : "radial-gradient(circle at 30% 25%, #ffffff, #4add82 28%, #3fc48c 55%, #0fa467)",
              transition: "background 0.6s",
            }}
          />
          <span className="absolute inset-0 grid place-items-center text-white">
            <Mic className="size-10 drop-shadow-md" strokeWidth={1.8} />
          </span>
        </div>
      </div>

      {/* Caption, then the scores */}
      <div className="relative h-28 w-full">
        <div
          className={cn(
            "absolute inset-0 rounded-2xl border border-brand-mist bg-white p-4 transition-all duration-500",
            scored ? "-translate-y-2 opacity-0" : "opacity-100",
          )}
        >
          <p className="text-[11px] font-medium text-brand-teal">{examiner ? "Examiner" : "You"}</p>
          <p className="mt-1 text-sm leading-snug">
            {examiner ? typed(QUESTION, t, 300, 24) : typed(ANSWER, t, 3900, 30)}
            <span className="ml-px inline-block h-3.5 w-px translate-y-0.5 bg-brand-ink [animation:caret-blink_1s_steps(1)_infinite]" />
          </p>
        </div>
        <div
          className={cn(
            "absolute inset-0 rounded-2xl border border-brand-mist bg-white p-4 transition-all duration-500",
            scored ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
          )}
        >
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] font-medium text-brand-teal">Band score</span>
            <span className="font-heading text-2xl font-light">7.0</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
            {SPEAKING_SCORES.map(([k, v], i) => (
              <span
                key={k}
                className={cn("flex justify-between rounded-lg bg-brand-foam px-2 py-1 transition-all duration-500", scored ? "opacity-100" : "opacity-0")}
                style={{ transitionDelay: scored ? `${200 + i * 120}ms` : "0ms" }}
              >
                <span className="text-brand-teal">{k}</span>
                <span className="font-mono">{v}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Writing: the Task 1 chart draws itself, the report types on a keyboard, then the band.      */
/* ------------------------------------------------------------------------------------------ */

const BARS = [
  { year: "2015", v: 42 },
  { year: "2016", v: 51 },
  { year: "2017", v: 58 },
  { year: "2018", v: 74 },
  { year: "2019", v: 92 },
];
const REPORT =
  "The bar chart compares visitor numbers at a city museum from 2015 to 2019. Overall, visits rose every year and more than doubled over the period.";
const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const TYPE_FROM = 1300;
const TYPE_CPS = 24;

export function WritingPreview({ active }: PreviewProps) {
  const { ref, t } = useLoop(active);
  const drawn = t > 150;
  const text = typed(REPORT, t, TYPE_FROM, TYPE_CPS);
  const typing = text.length > 0 && text.length < REPORT.length;
  const key = typing ? text.at(-1)!.toLowerCase() : "";
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const scored = t >= 8200;
  // The trend line through the bar tops (viewBox 0–100 × 0–100).
  const points = BARS.map((b, i) => `${10 + i * 20},${100 - b.v}`).join(" ");

  return (
    <Panel panelRef={ref} className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Chip>Writing · Task 1</Chip>
        <span className="font-mono text-[11px] text-brand-teal">{mmss(17 * 60 + 40 - t / 1000)} left</span>
      </div>

      {/* The chart */}
      <div className="rounded-2xl border border-brand-mist bg-white p-3">
        <p className="text-[11px] text-brand-teal">Museum visitors (thousands)</p>
        <div className="relative mt-2 h-16">
          <div className="absolute inset-0 flex items-end justify-around gap-3 px-2">
            {BARS.map((b, i) => (
              <div key={b.year} className="flex h-full flex-1 flex-col items-center justify-end">
                <div
                  className="w-full max-w-8 rounded-t-md bg-brand-mint transition-[height] duration-700 ease-out"
                  style={{ height: drawn ? `${b.v}%` : "0%", transitionDelay: drawn ? `${i * 110}ms` : "0ms" }}
                />
              </div>
            ))}
          </div>
          {/* The line draws left to right (a widening clip; dashes break on a stretched SVG). */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible px-2"
            style={{
              clipPath: drawn ? "inset(-10% 0 -10% 0)" : "inset(-10% 100% -10% 0)",
              transition: drawn ? "clip-path 1.1s ease-out 0.7s" : "none",
            }}
          >
            <polyline points={points} fill="none" stroke="#1c5f66" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {BARS.map((b, i) => (
              <circle key={b.year} cx={10 + i * 20} cy={100 - b.v} r="2.2" fill="#1c5f66" />
            ))}
          </svg>
        </div>
        <div className="mt-1 flex justify-around px-2 font-mono text-[10px] text-brand-teal">
          {BARS.map((b) => (
            <span key={b.year}>{b.year}</span>
          ))}
        </div>
      </div>

      {/* The report being typed */}
      <div className="relative rounded-2xl border border-brand-mist bg-white p-3">
        <div className="flex h-[3.75rem] flex-col justify-end overflow-hidden">
          <p className="text-[13px] leading-5">
            {text}
            {!scored && <span className="ml-px inline-block h-3.5 w-px translate-y-0.5 bg-brand-ink [animation:caret-blink_1s_steps(1)_infinite]" />}
          </p>
        </div>
        <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-brand-teal">
          <span>{words} / 150 words</span>
          <span
            className={cn(
              "rounded-full bg-brand-primary px-2 py-0.5 font-sans text-[11px] font-medium text-brand-ink transition-all duration-500",
              scored ? "scale-100 opacity-100" : "scale-75 opacity-0",
            )}
          >
            Band 7.0 · model answer ready
          </span>
        </div>
      </div>

      {/* The keyboard: the key being typed goes down */}
      <div className="mt-auto space-y-1 rounded-2xl bg-brand-deep/90 p-2">
        {KEY_ROWS.map((row, r) => (
          <div key={row} className="flex justify-center gap-1" style={{ paddingInline: `${r * 4}%` }}>
            {[...row].map((k) => (
              <span
                key={k}
                className={cn(
                  "grid h-5 flex-1 place-items-center rounded-md font-mono text-[10px] uppercase transition-all duration-75",
                  key === k ? "translate-y-px bg-brand-primary text-brand-ink" : "bg-white/10 text-white/80 shadow-[0_2px_0_rgb(0_0_0/0.35)]",
                )}
              >
                {k}
              </span>
            ))}
          </div>
        ))}
        <div className="flex justify-center">
          <span
            className={cn(
              "h-4 w-1/2 rounded-md transition-all duration-75",
              key === " " ? "translate-y-px bg-brand-primary" : "bg-white/10 shadow-[0_2px_0_rgb(0_0_0/0.35)]",
            )}
          />
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Reading: a focus line moves through the passage, a phrase gets highlighted, answer picked.  */
/* ------------------------------------------------------------------------------------------ */

const PASSAGE = [
  "Across many cities, empty rooftops and car parks are being turned into vegetable gardens.",
  "Supporters say these spaces bring neighbours together and cut the distance food travels.",
  "Researchers in Singapore found that planted roofs kept buildings up to 4°C cooler in summer.",
  "Critics argue that the harvests are too small to make any real difference to food prices.",
  "Even so, most city councils now include urban farming in their long-term plans.",
];
const MARKED = 2; // the sentence the student highlights
const OPTIONS = ["TRUE", "FALSE", "NOT GIVEN"];

export function ReadingPreview({ active }: PreviewProps) {
  const { ref, t } = useLoop(active);
  const focus = Math.min(PASSAGE.length - 1, Math.floor(t / 1000));
  const marked = t >= 3000;
  const picked = t >= 5600 ? 0 : -1;
  const checked = t >= 7000;
  const answered = 13 + (picked === 0 ? 1 : 0);

  return (
    // Taller on phones, where the passage and the question stack.
    <Panel panelRef={ref} className="flex h-auto flex-col gap-3 sm:h-[28rem]">
      <div className="flex items-center justify-between">
        <Chip>Reading · Passage 2</Chip>
        <span className="font-mono text-[11px] text-brand-teal">{mmss(18 * 60 + 42 - t / 1000)} left</span>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 sm:grid-cols-[1.35fr_1fr]">
        <div className="overflow-hidden rounded-2xl border border-brand-mist bg-white p-4">
          <p className="font-heading text-sm font-medium">The rise of urban farming</p>
          <p className="mt-2 text-[12px] leading-[1.7]">
            {PASSAGE.map((s, i) => (
              <span key={i}>
                <span
                  className="rounded-sm transition-colors duration-300"
                  style={{
                    backgroundImage: "linear-gradient(#3fc48c66, #3fc48c66)",
                    backgroundRepeat: "no-repeat",
                    backgroundSize: i === MARKED && marked ? "100% 100%" : "0% 100%",
                    transition: "background-size 0.9s ease-out, background-color 0.3s",
                    backgroundColor: i === focus && !(i === MARKED && marked) ? "#eafaf0" : "transparent",
                  }}
                >
                  {s}
                </span>{" "}
              </span>
            ))}
          </p>
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-brand-mist bg-white p-4">
          <p className="text-[11px] font-medium text-brand-teal">Question 14</p>
          <p className="text-[13px] leading-snug">Planted roofs can lower building temperatures in summer.</p>
          <div className="mt-1 flex flex-col gap-1.5">
            {OPTIONS.map((o, i) => (
              <span
                key={o}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all duration-300",
                  i === picked ? "border-brand-sea bg-brand-primary/25" : "border-brand-mist",
                )}
              >
                <span className={cn("size-3 rounded-full border-2 transition-colors", i === picked ? "border-brand-teal bg-brand-teal" : "border-brand-mint")} />
                {o}
              </span>
            ))}
          </div>
          <span
            className={cn(
              "mt-auto inline-flex items-center gap-1 self-start rounded-full bg-brand-primary px-2 py-0.5 text-[11px] font-medium transition-all duration-500",
              checked ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
            )}
          >
            <Check className="size-3" strokeWidth={2.5} /> Correct
          </span>
        </div>
      </div>

      {/* Question navigator */}
      <div className="flex items-center gap-1 overflow-hidden">
        {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
          <span
            key={n}
            className={cn(
              "grid h-6 min-w-6 flex-1 place-items-center rounded-md font-mono text-[10px] transition-colors duration-300",
              n < 7 && "max-sm:hidden", // phones: questions 7–16
              n === 14 ? "bg-brand-teal text-white" : n <= answered ? "bg-brand-mist" : "border border-brand-mist bg-white text-brand-teal",
            )}
          >
            {n}
          </span>
        ))}
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Listening: the recording plays along a waveform and the form fills in as you listen.       */
/* ------------------------------------------------------------------------------------------ */

const WAVE = [10, 18, 26, 14, 30, 22, 36, 28, 16, 24, 34, 20, 12, 26, 32, 18, 28, 38, 24, 14, 22, 30, 16, 26, 34, 20, 12, 18, 28, 22, 14, 24];
const FIELDS = [
  { label: "Surname", answer: "Harrison", at: 1200 },
  { label: "Check-in", answer: "14 March", at: 3000 },
  { label: "Room", answer: "double", at: 4800 },
  { label: "Total cost", answer: "£180", at: 6600 },
];
const PLAY_MS = 8600;

export function ListeningPreview({ active }: PreviewProps) {
  const { ref, t } = useLoop(active);
  const playing = t < PLAY_MS;
  const progress = Math.min(1, t / PLAY_MS);
  const head = Math.floor(progress * WAVE.length);

  return (
    <Panel panelRef={ref} className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <Chip>Listening · Section 1</Chip>
        <Chip>UK accent</Chip>
      </div>

      <div className="rounded-2xl border border-brand-mist bg-white p-4">
        <p className="text-[11px] text-brand-teal">Hotel booking · plays once</p>
        <div className="mt-3 flex items-center gap-3">
          <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-brand-primary text-brand-ink">
            {playing && <span className="absolute inset-0 animate-ping rounded-full bg-brand-primary/30" />}
            {playing ? <Pause className="relative size-4" strokeWidth={1.8} /> : <Play className="relative size-4" strokeWidth={1.8} />}
          </span>
          <div className="flex h-10 flex-1 items-center gap-[3px]">
            {WAVE.map((h, i) => (
              <span
                key={i}
                className={cn("flex-1 origin-center rounded-full transition-colors duration-200", i < head ? "bg-brand-sea" : "bg-brand-mist")}
                style={{
                  height: `${h}px`,
                  animation: playing && Math.abs(i - head) < 4 ? `wave-bar ${0.5 + (i % 4) * 0.12}s ease-in-out infinite` : "none",
                }}
              />
            ))}
          </div>
          <span className="font-mono text-[11px] text-brand-teal">{mmss(progress * 214)}</span>
        </div>
      </div>

      <div className="flex-1 rounded-2xl border border-brand-mist bg-white p-4">
        <p className="text-[11px] text-brand-teal">Complete the form. Write ONE WORD AND/OR A NUMBER.</p>
        <ol className="mt-3 space-y-2">
          {FIELDS.map((f, i) => {
            const value = typed(f.answer, t, f.at, 12);
            const done = value.length === f.answer.length;
            return (
              <li key={f.label} className="flex items-center gap-3 text-[12px]">
                <span className="w-4 font-mono text-brand-teal">{i + 1}</span>
                <span className="w-20 text-brand-teal">{f.label}</span>
                <span
                  className={cn(
                    "flex h-8 flex-1 items-center justify-between rounded-lg border px-2.5 font-mono transition-colors duration-300",
                    done ? "border-brand-sea bg-brand-foam" : value ? "border-brand-sea" : "border-brand-mist",
                  )}
                >
                  <span>
                    {value}
                    {value && !done && <span className="ml-px inline-block h-3 w-px translate-y-0.5 bg-brand-ink [animation:caret-blink_1s_steps(1)_infinite]" />}
                  </span>
                  {done && <Check className="size-3.5 text-brand-teal" strokeWidth={2.5} />}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </Panel>
  );
}
