// Speaking import (Paste content / Upload document): a draft → Part 1 question sets, Part 2 cue
// cards and Part 3 discussions, for the preview. Pure functions (no I/O), so the preview and the
// tests use the same parser; the Server Function checks everything again with the shared
// contracts before saving (speaking-import-actions.ts).
//
// The draft is read loosely, the way topics are usually written:
//
//   Part 1: Hometown
//   1. Where is your hometown?
//   2. What do you like about it?
//
//   Part 2: Describe a place you like to visit
//   You should say:
//   - where it is
//   - and explain why you like it
//
//   Part 3: Tourism
//   - Why do people travel abroad?
//
// A "Part 1/2/3" heading (or "Cue card", or a line starting "Describe") starts a topic; the rest of
// the heading line, or else the first line after it, is its theme or task; the following lines are
// its questions or points (numbers and bullets are dropped). A Part 3 belongs to the cue card above it.
import { CueCardForm, Part1Form, speakingPublishCheck } from "@prepora/shared/api/admin-speaking";
import { z } from "zod";

import { type Difficulty, parseTagLine } from "@prepora/shared/api/content-tags";

export type DraftKind = "part1" | "card" | "part3";

export type DraftTopic = {
  kind: DraftKind;
  title: string;
  items: string[];
  /** Line in the draft where it starts (1-based), to point at it in the preview. */
  line: number;
  /** A cue card's reference, for the Part 3 discussions under it ("card-1"…). */
  ref?: string;
  /** A Part 3's cue card in this draft (its ref), or null when the draft has none above it. */
  parentRef?: string | null;
  /** "Difficulty: Hard" under the topic, or before the first heading for all of them. */
  difficulty?: Difficulty;
  /** "Topic: Travel" once the topic has its title (before that, the line is the title). */
  topic?: string;
};

export type SpeakingDraft = { topics: DraftTopic[]; warnings: string[] };

export const kindLabels: Record<DraftKind, string> = { part1: "Part 1 question set", card: "Part 2 cue card", part3: "Part 3 discussion" };

const HEADING = /^(?:part|section)\s*([123])\b\s*[:.)\-–—]?\s*(.*)$/i;
const CARD_HEADING = /^(?:cue\s*card|candidate\s*task\s*card|topic\s*card)\b\s*[:.\-–—]?\s*(.*)$/i;
const DESCRIBE = /^describe\b/i;
const SHOULD_SAY = /^you\s+should\s+say\b\s*:?\s*/i;
/** Labels before the theme on a heading line: "Part 3 – Discussion: Tourism", "Part 1 Topic: Hometown". */
const TITLE_LABEL = /^(?:(?:individual\s+)?long\s+turn|cue\s*card|discussion(?:\s+topics?)?|introduction(?:\s+and\s+interview)?|interview|topic|theme)\b\s*[:.\-–—]?\s*/i;
/** Lines that are only labels ("Questions:", "Follow-up questions"). */
const LABEL_ONLY = /^(?:(?:follow[-\s]?up\s+)?questions?|points?|you\s+should\s+say)\s*:?$/i;
const BULLET = /^(?:[-*•–·]+|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/i;

/** Markdown and list marks off a line: "## **Part 1:** Hometown" → "Part 1: Hometown". */
function clean(raw: string): string {
  return raw
    .replace(/^\s*#{1,6}\s+/, "")
    .replace(/\*\*|__/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const item = (s: string) => s.replace(BULLET, "").trim();
const label = (s: string) => s.replace(TITLE_LABEL, "").trim();

export function parseSpeakingDraft(source: string): SpeakingDraft {
  const topics: DraftTopic[] = [];
  const warnings: string[] = [];
  let current: DraftTopic | null = null;
  let cards = 0;
  let skipped = 0;
  let lastCard: string | null = null;
  /** Tag lines before the first heading: for every topic that doesn't set its own. */
  const defaults: { difficulty?: Difficulty; topic?: string } = {};

  const begin = (kind: DraftKind, title: string, line: number) => {
    current = { kind, title: "", items: [], line };
    if (kind === "card") {
      current.ref = `card-${++cards}`;
      lastCard = current.ref;
    }
    if (kind === "part3") current.parentRef = lastCard;
    topics.push(current);
    setTitle(title);
  };
  // A card's task may carry its "You should say:" on the same line.
  const setTitle = (title: string) => {
    if (!current || !title) return;
    const [task, rest] = title.split(/\byou\s+should\s+say\b\s*:?/i);
    current.title = (task ?? "").trim().replace(/[.:]$/, "").trim() || current.title;
    if (rest?.trim()) current.items.push(...rest.split(/\s*;\s*/).map(item).filter(Boolean));
  };

  source.split(/\r?\n/).forEach((raw, i) => {
    const line = clean(raw);
    const n = i + 1;
    if (!line) return;

    const heading = line.match(HEADING);
    if (heading) {
      const part = Number(heading[1]);
      begin(part === 1 ? "part1" : part === 2 ? "card" : "part3", label(heading[2] ?? ""), n);
      return;
    }
    const cardHeading = line.match(CARD_HEADING);
    if (cardHeading) {
      // "Part 2" then "Cue card:" on the next line is one card, not two.
      const open = current as DraftTopic | null;
      if (open?.kind === "card" && !open.title && !open.items.length) setTitle(label(cardHeading[1] ?? ""));
      else begin("card", label(cardHeading[1] ?? ""), n);
      return;
    }
    if (DESCRIBE.test(line)) {
      const open = current as DraftTopic | null;
      if (open?.kind === "card" && !open.title) setTitle(line);
      else begin("card", line, n);
      return;
    }
    const tag = parseTagLine(line);
    if (tag && !("topic" in tag && current && !(current as DraftTopic).title)) {
      if ("invalid" in tag) warnings.push(`Line ${n}: ${tag.invalid}`);
      else Object.assign((current as DraftTopic | null) ?? defaults, tag);
      return;
    }
    if (!current) {
      skipped++;
      return;
    }
    const open = current as DraftTopic;
    if (SHOULD_SAY.test(line)) {
      const rest = line.replace(SHOULD_SAY, "");
      if (rest) open.items.push(...rest.split(/\s*;\s*/).map(item).filter(Boolean));
      return;
    }
    if (LABEL_ONLY.test(line)) return;
    const text = item(line);
    if (!text) return;
    // The theme, when the heading didn't give one: the first line that isn't a question.
    if (!open.title && !open.items.length && (open.kind === "card" || !text.endsWith("?"))) {
      setTitle(label(text));
      return;
    }
    open.items.push(text);
  });

  if (skipped) warnings.push(`${skipped} line${skipped === 1 ? "" : "s"} before the first "Part 1", "Part 2" or "Part 3" heading ${skipped === 1 ? "was" : "were"} skipped.`);
  if (!topics.length) warnings.push('No topics found. Start each one with a heading such as "Part 1: Hometown", "Part 2: Describe…" or "Part 3: Tourism".');
  for (const t of topics) {
    t.difficulty ??= defaults.difficulty;
    t.topic ??= defaults.topic;
    if (!t.difficulty) delete t.difficulty;
    if (!t.topic) delete t.topic;
  }
  return { topics, warnings };
}

/** What blocks importing a topic (first problem), and what's worth a look. Same rules as the forms. */
export function checkDraftTopic(t: Pick<DraftTopic, "kind" | "title" | "items">, hasParent: boolean): { error: string | null; warnings: string[] } {
  const first = (r: { success: boolean; error?: z.ZodError }) => (r.success ? null : (r.error!.issues[0]?.message ?? "Check this topic."));
  let error: string | null;
  if (t.kind === "card") error = first(CueCardForm.safeParse({ title: t.title, points: t.items }));
  else error = first(Part1Form.safeParse({ title: t.title, questions: t.items })) ?? (t.kind === "part3" && !hasParent ? "Choose the cue card it follows." : null);
  // The publish checklist's warnings (and its blocking rules, which only matter at publishing).
  const check = speakingPublishCheck({
    part: t.kind === "part1" ? 1 : t.kind === "card" ? 2 : 3,
    title: t.title,
    cue_card_points: t.kind === "card" ? t.items : null,
    questions: t.kind === "card" ? null : t.items,
    parent_status: "published",
  });
  return { error, warnings: [...check.blocking, ...check.warnings] };
}
