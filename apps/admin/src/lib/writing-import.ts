// Writing import (Paste content / Upload document): a draft → Writing tasks, for the preview. Pure
// functions (no I/O), so the preview and the tests use the same parser; the Server Function checks
// everything again with the New task form's contract before saving (writing-import-actions.ts).
//
// The draft is read loosely, the way tasks are usually written:
//
//   Task 1 Academic: Coffee exports
//   Difficulty: Medium
//   Topic: Business & Work
//   Alt text: A bar chart of coffee exports from three countries, 2000–2020.
//   The chart below shows …
//   Summarise the information … Write at least 150 words.
//
//   Task 2: Working from home
//   Some people believe …
//
// A "Task 1 / Task 2" heading starts a task. The rest of the heading, or a "Title:" line, is its
// title (else the prompt's first words). "Difficulty:", "Topic:" and "Alt text:" lines set those; "Picture brief:" and "Notes
// for the builder" are shown in the preview but not saved (they run to a blank line or the next
// field line, such as "Prompt:"). Every other line is the prompt, as
// students will see it (line breaks and bullets kept).
//
// Prepora is Academic only. General Training is still recognised ("Task 1 General", a Task 1 that
// asks for a letter, "Test: General") so the preview can say it won't be imported, rather than
// saving a letter as an Academic report.
import { z } from "zod";
import { type WritingTaskKind, WritingTaskForm, writingPublishCheck, writingTaskRow } from "@prepora/shared/api/admin-writing";
import { type Difficulty, parseTagLine } from "@prepora/shared/api/content-tags";

export type DraftTask = {
  kind: WritingTaskKind;
  title: string;
  prompt: string;
  /** Task 2 only: which test it's for ("both" = either). */
  test: "both" | "academic" | "general";
  imageAlt?: string;
  /** "Picture brief:" / "Notes for the builder": shown, never saved. */
  notes: string[];
  /** Line in the draft where it starts (1-based), to point at it in the preview. */
  line: number;
  difficulty?: Difficulty;
  topic?: string;
};

export type WritingDraft = { tasks: DraftTask[]; warnings: string[] };

const HEADING = /^(?:writing\s+)?task\s*([12])\b\s*(?:[(\-–—]\s*)?(academic|general(?:\s+training)?|gt)?\s*\)?\s*(?:\((?:report|letter|essay)\)|report|letter|essay)?\s*[:.)\-–—]?\s*(.*)$/i;
const TITLE = /^title\s*[:\-–—]\s*(.*)$/i;
const TEST = /^(?:test|test\s*type|module)\s*[:\-–—]\s*(.*)$/i;
const ALT = /^(?:alt\s*text|image\s*(?:alt|description)|description\s+of\s+the\s+image)\s*[:\-–—]\s*(.*)$/i;
const PROMPT_LABEL = /^(?:prompt|task|question)\s*[:\-–—]\s*(.*)$/i;
const NOTES = /^(?:notes?\s+for\s+the\s+builder|picture\s+brief|image\s+brief|chart\s+data)\b\s*[:\-–—]?\s*(.*)$/i;
const KIND_LINE = /^task\s*type\s*[:\-–—]\s*(.*)$/i;

/** Markdown off a line, keeping its list mark: "## **Task 2:** Work" → "Task 2: Work". */
function clean(raw: string): string {
  return raw
    .replace(/^\s*#{1,6}\s+/, "")
    .replace(/\*\*|__/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function testOf(text: string): DraftTask["test"] | null {
  if (/both|either|all/i.test(text)) return "both";
  if (/general|gt\b/i.test(text)) return "general";
  if (/academic/i.test(text)) return "academic";
  return null;
}

/** A title from the prompt when the draft gives none: its first sentence, shortened. */
function titleFromPrompt(prompt: string): string {
  const first = prompt.split(/\n/)[0]!.split(/(?<=[.?!])\s/)[0]!.trim();
  return first.length > 80 ? `${first.slice(0, 77).trimEnd()}…` : first;
}

export function parseWritingDraft(source: string): WritingDraft {
  const tasks: DraftTask[] = [];
  const warnings: string[] = [];
  let current: (DraftTask & { lines: string[]; kindSet: boolean }) | null = null;
  const all: (DraftTask & { lines: string[]; kindSet: boolean })[] = [];
  /** Tag lines before the first heading: for every task that doesn't set its own. */
  const defaults: { difficulty?: Difficulty; topic?: string } = {};
  let notes = false;
  let skipped = 0;

  const kindFrom = (no: number, variant: string | undefined): { kind: WritingTaskKind; set: boolean } =>
    no === 2 ? { kind: "t2", set: true } : variant ? { kind: /^g/i.test(variant) ? "t1_general" : "t1_academic", set: true } : { kind: "t1_academic", set: false };

  source.split(/\r?\n/).forEach((raw, i) => {
    const line = clean(raw);
    const n = i + 1;

    const heading = line.match(HEADING);
    if (heading) {
      const { kind, set } = kindFrom(Number(heading[1]), heading[2]);
      current = { kind, kindSet: set, title: (heading[3] ?? "").replace(/^[:.\-–—]\s*/, "").trim(), prompt: "", test: "both", notes: [], line: n, lines: [] };
      all.push(current);
      notes = false;
      return;
    }
    if (!line) {
      // A blank line ends a picture brief or notes.
      if (current && !notes) current.lines.push("");
      notes = false;
      return;
    }
    const tag = parseTagLine(line);
    if (tag) {
      if ("invalid" in tag) warnings.push(`Line ${n}: ${tag.invalid}`);
      else Object.assign(current ?? defaults, tag);
      notes = false;
      return;
    }
    if (!current) {
      skipped++;
      return;
    }
    const open = current as DraftTask & { lines: string[]; kindSet: boolean };
    const note = line.match(NOTES);
    if (note) {
      notes = true;
      if (note[1]) open.notes.push(note[1]);
      return;
    }
    const title = line.match(TITLE);
    if (title) {
      open.title = title[1]!.trim();
      notes = false;
      return;
    }
    const kindLine = line.match(KIND_LINE);
    if (kindLine) {
      const v = kindLine[1]!;
      if (/2|essay/i.test(v)) open.kind = "t2";
      else open.kind = /general|letter|gt\b/i.test(v) ? "t1_general" : "t1_academic";
      open.kindSet = true;
      notes = false;
      return;
    }
    const test = line.match(TEST);
    if (test) {
      const t = testOf(test[1]!);
      if (t) open.test = t;
      else warnings.push(`Line ${n}: "Test:" should say Academic (or leave it out).`);
      notes = false;
      return;
    }
    const alt = line.match(ALT);
    if (alt) {
      open.imageAlt = alt[1]!.trim();
      notes = false;
      return;
    }
    const label = line.match(PROMPT_LABEL);
    if (notes && !label) {
      open.notes.push(line);
      return;
    }
    notes = false;
    open.lines.push(label && open.lines.every((l) => !l) ? label[1]!.trim() : line);
  });

  for (const t of all) {
    const prompt = t.lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    // A Task 1 that didn't say which: a letter is General Training, anything else Academic.
    const kind = t.kindSet || t.kind === "t2" ? t.kind : /\bletter\b|^dear\b/im.test(prompt) ? "t1_general" : "t1_academic";
    const task: DraftTask = { kind, title: t.title || titleFromPrompt(prompt), prompt, test: kind === "t2" ? t.test : "both", notes: t.notes, line: t.line };
    if (kind === "t1_academic" && t.imageAlt) task.imageAlt = t.imageAlt;
    const difficulty = t.difficulty ?? defaults.difficulty;
    const topic = t.topic ?? defaults.topic;
    if (difficulty) task.difficulty = difficulty;
    if (topic) task.topic = topic;
    tasks.push(task);
  }

  if (skipped) warnings.push(`${skipped} line${skipped === 1 ? "" : "s"} before the first "Task 1" or "Task 2" heading ${skipped === 1 ? "was" : "were"} skipped.`);
  if (!tasks.length) warnings.push('No tasks found. Start each one with a heading such as "Task 1 Academic: Coffee exports" or "Task 2: Working from home".');
  return { tasks, warnings };
}

/** The New task form's input for a draft task (the import saves exactly what the form would). */
export function draftTaskForm(t: Pick<DraftTask, "kind" | "title" | "prompt" | "test" | "imageAlt">) {
  return { kind: t.kind, t2_test_type: t.test, title: t.title, prompt: t.prompt, image_alt: t.kind === "t1_academic" ? (t.imageAlt ?? "") : "" };
}

/** Why a draft task can't be imported because it's General Training (Prepora is Academic only). */
export function generalTrainingError(t: Pick<DraftTask, "kind" | "test">): string | null {
  if (t.kind === "t1_general") return "General Training letters aren't offered (Prepora is Academic only). Remove this task or write a Task 1 report instead.";
  if (t.test === "general") return 'General Training essays aren\'t offered (Prepora is Academic only). Remove the "Test:" line.';
  return null;
}

/** What blocks importing a task (first problem), and what's worth a look before publishing. */
export function checkDraftTask(t: Pick<DraftTask, "kind" | "title" | "prompt" | "test" | "imageAlt">): { error: string | null; warnings: string[] } {
  const general = generalTrainingError(t);
  if (general) return { error: general, warnings: [] };
  const parsed = WritingTaskForm.safeParse(draftTaskForm(t));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check this task.", warnings: [] };
  const row = writingTaskRow(parsed.data as z.output<typeof WritingTaskForm>);
  const check = writingPublishCheck({ ...row, image_url: null });
  // The chart is uploaded after importing, on the task's page.
  const blocking = check.blocking.map((b) => (t.kind === "t1_academic" && /^Upload the chart/.test(b) ? "After importing, upload the chart on the task's page (needed to publish)." : b));
  return { error: null, warnings: [...blocking, ...check.warnings] };
}
