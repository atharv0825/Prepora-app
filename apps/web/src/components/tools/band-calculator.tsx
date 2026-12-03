"use client";

import { useState } from "react";
import { overallBand, readingBand, type TestType } from "@prepora/shared/ielts/bands";
import { listeningBand } from "@prepora/shared/ielts/listening";

// M11-F2: the free band score calculator. Listening and Reading turn a raw score out of 40 into a
// band with the same tables the app grades with (packages/shared/src/ielts); Writing and Speaking
// are entered as bands. The overall band is their average, rounded the IELTS way.

const BANDS = Array.from({ length: 19 }, (_, i) => i / 2); // 0, 0.5 … 9

const fieldClass =
  "h-11 w-full rounded-full border border-border bg-background px-4 text-base tabular-nums focus-visible:outline-2 focus-visible:outline-ring";

function RawInput({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={40}
        placeholder="0–40"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={fieldClass}
      />
    </label>
  );
}

function BandSelect({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
        <option value="">Choose a band</option>
        {BANDS.map((b) => (
          <option key={b} value={b}>
            {b.toFixed(1)}
          </option>
        ))}
      </select>
    </label>
  );
}

const raw = (v: string) => {
  const n = Number(v);
  return v.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 40 ? n : null;
};

export function BandCalculator() {
  const [testType, setTestType] = useState<TestType>("academic");
  const [listening, setListening] = useState("");
  const [reading, setReading] = useState("");
  const [writing, setWriting] = useState("");
  const [speaking, setSpeaking] = useState("");

  const l = raw(listening);
  const r = raw(reading);
  const bands = {
    listening: l === null ? null : listeningBand(l),
    reading: r === null ? null : readingBand(testType, r),
    writing: writing === "" ? null : Number(writing),
    speaking: speaking === "" ? null : Number(speaking),
  };
  const all = Object.values(bands);
  const overall = all.every((b) => b !== null) ? overallBand(all as number[]) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <form className="flex flex-col gap-5 rounded-3xl border border-foreground/5 bg-card p-5 sm:p-6" onSubmit={(e) => e.preventDefault()}>
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-medium">Test</legend>
          <div className="flex gap-2" role="radiogroup" aria-label="Test">
            {(["academic", "general"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={testType === t}
                onClick={() => setTestType(t)}
                className={`h-10 cursor-pointer rounded-full border px-5 text-sm font-medium transition-colors ${testType === t ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted"}`}
              >
                {t === "academic" ? "Academic" : "General Training"}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <RawInput id="calc-listening" label="Listening: correct answers out of 40" value={listening} onChange={setListening} />
          <RawInput id="calc-reading" label="Reading: correct answers out of 40" value={reading} onChange={setReading} />
          <BandSelect id="calc-writing" label="Writing band" value={writing} onChange={setWriting} />
          <BandSelect id="calc-speaking" label="Speaking band" value={speaking} onChange={setSpeaking} />
        </div>
        <p className="text-xs text-muted-foreground">
          Listening and Reading use the commonly published IELTS conversion tables. IELTS adjusts the exact boundaries slightly for each
          test version, so treat the result as an estimate.
        </p>
      </form>

      <section aria-label="Your bands" aria-live="polite" className="flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card p-5 sm:p-6" data-testid="calc-result">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {(["listening", "reading", "writing", "speaking"] as const).map((k) => (
            <div key={k} className="flex flex-col rounded-2xl border border-border p-3">
              <dt className="text-muted-foreground capitalize">{k}</dt>
              <dd className="text-2xl font-light tabular-nums" data-testid={`calc-${k}`}>
                {bands[k] === null ? "—" : bands[k]!.toFixed(1)}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex items-end justify-between gap-3 border-t border-border pt-4">
          <span className="text-sm text-muted-foreground">Overall band</span>
          <span className="text-5xl leading-none font-light tabular-nums" data-testid="calc-overall">
            {overall === null ? "—" : overall.toFixed(1)}
          </span>
        </div>
        {overall === null && <p className="text-xs text-muted-foreground">Fill in all four to see your overall band.</p>}
      </section>
    </div>
  );
}
