// How a generated Listening recording will run, for the section builder: the announcer lines, the
// speech, and where the student's player stops for reading time. Built from the same plan the
// generator uses (supabase/functions/_shared/listening_tts.ts), so what the editor sees is what
// gets generated. Unit-tested in listening-outline.test.ts.
import {
  ANNOUNCER_KEY,
  PAUSE_LINE,
  parseSpeakerTurns,
  planSectionAudio,
  READING_PAUSE_SEC,
  sectionQuestions,
} from "../../../../supabase/functions/_shared/listening_tts";

export type OutlineStep =
  | { kind: "announcer"; text: string }
  | { kind: "speech"; turns: number }
  | { kind: "pause"; seconds: number; pause: "preview" | "mid"; from_q: number; to_q: number };

export type Outline = { steps: OutlineStep[]; warnings: string[]; split: boolean };

/** The words of an SSML segment: tags dropped, entities read back. */
export function ssmlText(input: string): string {
  return input
    .replace(/<[^>]+>/g, "")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

/** null when there's nothing to outline yet (no transcript, or the plan has an error). */
export function recordingOutline(transcript: string, section: number, voices?: Record<string, string>): Outline | null {
  const r = planSectionAudio({ transcript, section, voices });
  if (!r.ok) return null;
  const { plan } = r;

  const steps: OutlineStep[] = [];
  plan.segments.forEach((seg, i) => {
    if (seg.key === ANNOUNCER_KEY) steps.push({ kind: "announcer", text: ssmlText(seg.input) });
    else {
      const last = steps.at(-1);
      if (last?.kind === "speech") last.turns += 1;
      else steps.push({ kind: "speech", turns: 1 });
    }
    for (const p of plan.pauses.filter((x) => x.afterSegment === i))
      steps.push({ kind: "pause", seconds: p.seconds, pause: p.kind, from_q: p.from_q, to_q: p.to_q });
  });

  const warnings: string[] = [];
  const marks = transcript.split(/\r?\n/).filter((l) => PAUSE_LINE.test(l)).length;
  const parsed = parseSpeakerTurns(transcript);
  const split = parsed.pauseAt !== null;
  const { from, to } = sectionQuestions(section);
  if (marks === 0)
    warnings.push(
      `No [PAUSE] line: after the first ${READING_PAUSE_SEC} seconds of reading, the recording plays straight through (questions ${from}–${to}). The real test stops halfway: add [PAUSE] on its own line there.`,
    );
  else if (!split) warnings.push("[PAUSE] needs speech before and after it: it's ignored at the very start or end.");
  if (marks > 1) warnings.push(`${marks} [PAUSE] lines: only the first is used. A part stops once halfway.`);
  if (split && !parsed.questionsBeforePause.some((q) => q >= from && q < to))
    warnings.push(
      `No (Q…) markers before [PAUSE]: the split is after question ${from + 4}. To set it, end the line that answers a question with its number, e.g. (Q${from + 3}): the split comes after the highest one before [PAUSE].`,
    );
  return { steps, warnings, split };
}

/** 12.4 → "0:12". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
