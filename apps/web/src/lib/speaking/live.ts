// The live AI voice examiner in the browser (M10-F2): pure helpers, unit-tested. The component
// (components/speaking/live-examiner.tsx) owns the socket, the microphone and the speakers.
//
// Protocol: Gemini Live over a WebSocket, opened with the short-lived token from examiner-live
// (the session's configuration is fixed in the token). Messages are JSON:
//   → {setup}  first; ← {setupComplete}
//   → {realtimeInput: {audio: {data, mimeType: "audio/pcm;rate=16000"}}}  the microphone, 16 kHz PCM
//   → {clientContent: {turns, turnComplete}}  the app's signals (LIVE_CONTROL)
//   ← {serverContent: {modelTurn: {parts: [{inlineData: {data}}]}}}  the examiner's voice, 24 kHz PCM
//   ← {serverContent: {outputTranscription | inputTranscription: {text}, turnComplete, interrupted}}
import type { SpeakingAnswer } from "@prepora/shared/api/score-speaking";
import { LIVE_SESSION_MINUTES, type LiveTranscriptEvent } from "@prepora/shared/api/examiner-live";

export const LIVE_HOST = "wss://generativelanguage.googleapis.com";
export const MIC_RATE = 16_000;
export const VOICE_RATE = 24_000;
/** Parts 1 and 3: answers before the student may move on, and when the app moves on by itself. */
export const LIVE_ANSWERS = { min: 4, max: 5 } as const;
export const PREP_SECONDS = 60;
export const LONG_TURN_SECONDS = 120;
/** Parts 1 and 3: seconds to start answering a question before the examiner moves on ([NO ANSWER]). */
export const ANSWER_WAIT_SECONDS = 10;
/**
 * Parts 1 and 3: the app, not Gemini, says when an answer is over (Gemini's own voice detection
 * took the first pause as the end). Once the student has spoken, this much silence ends the
 * answer; so does "Next question", or ANSWER_MAX_SECONDS of answering.
 */
export const ANSWER_SILENCE_END_SECONDS = 5;
export const ANSWER_MAX_SECONDS = 90;

/**
 * The 12-minute test (LIVE_SESSION_MINUTES), in seconds from the start of the conversation: Part 1
 * moves on to Part 2 at `part1End`, Part 3 ends (the examiner's closing line) at `part3End`, and
 * the test stops at `end` whatever happens. Part 2 is the minute to prepare and up to two to talk.
 */
export const LIVE_PLAN = { part1End: 4 * 60, part3End: LIVE_SESSION_MINUTES * 60 - 30, end: LIVE_SESSION_MINUTES * 60 } as const;

/**
 * Has the student started to answer? Fed the microphone level (levelFromSamples, 0..1) every
 * ~100 ms. It learns the room's steady noise (a fan, a hum: the floor follows the quietest levels)
 * and counts only sound well above it, for at least `holdMs` in total: a voice, not a constant
 * noise or a click. (The examiner's transcription of the student's words can arrive seconds late,
 * so it can't be the only sign.)
 */
export class SpeechStart {
  private floor: number | null = null;
  private loudMs = 0;
  private last: number | null = null;
  private lastVoice: number | null = null;
  constructor(private readonly holdMs = 300, private readonly minLevel = 0.06) {}
  /** True once the student is speaking (and from then on). */
  heard = false;
  feed(level: number, now: number): boolean {
    const dt = this.last == null ? 0 : Math.min(500, Math.max(0, now - this.last));
    this.last = now;
    if (this.floor == null) this.floor = level;
    const loud = level > Math.max(this.minLevel, this.floor * 2 + 0.03);
    // The floor drops at once to a quieter level and rises slowly; hardly at all while it's loud,
    // so a long answer doesn't become the new "quiet" (a noise that stays on is learned in time).
    this.floor = level < this.floor ? level : this.floor + (level - this.floor) * (loud ? 0.002 : 0.02);
    this.loudMs = loud ? this.loudMs + dt : Math.max(0, this.loudMs - dt / 2);
    if (this.loudMs >= this.holdMs) this.heard = true;
    if (loud && this.heard) this.lastVoice = now;
    return this.heard;
  }
  /** Counts the student as speaking from `now` (their words were transcribed, say). */
  hear(now: number) {
    this.heard = true;
    this.lastVoice ??= now;
  }
  /** Milliseconds since the student's voice was last heard (0 before they start). */
  silentFor(now: number): number {
    return this.heard && this.lastVoice != null ? Math.max(0, now - this.lastVoice) : 0;
  }
}

/** What the 12-minute plan asks for now: nothing, the next part, the closing line, or the stop. */
export function livePlanStep(elapsedSeconds: number, part: 1 | 2 | 3, endSeconds: number = LIVE_PLAN.end): "none" | "part2" | "close" | "stop" {
  if (elapsedSeconds >= endSeconds) return "stop";
  if (part === 1 && elapsedSeconds >= LIVE_PLAN.part1End) return "part2";
  if (part === 3 && elapsedSeconds >= Math.min(LIVE_PLAN.part3End, endSeconds - 30)) return "close";
  return "none";
}

/** The app's signals (prompts/examiner-live.v3.ts in the Edge Functions explains them to the examiner). */
export const LIVE_CONTROL = {
  part1: "[BEGIN PART 1]",
  part2: "[BEGIN PART 2]",
  prepOver: "[PREPARATION OVER]",
  part3: "[BEGIN PART 3]",
  noAnswer: "[NO ANSWER]",
  end: "[END TEST]",
} as const;

export function liveSocketUrl(token: string, host: string = LIVE_HOST): string {
  return `${host}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(token)}`;
}

export const setupMessage = (model: string) => JSON.stringify({ setup: { model: `models/${model}` } });
/**
 * A note for the examiner's context only: it waits for the next turn instead of starting one
 * (turnComplete false), so the examiner reads it with the answer but doesn't reply to it.
 */
export const contextMessage = (text: string) => JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: false } });

/**
 * The questions the examiner has asked in this part, sent as each answer begins. The examiner's
 * context is kept short (older turns are dropped to save cost), and its instructions don't change,
 * so this note is how it always knows what it has asked: it never asks one again.
 */
export function askedNote(part: 1 | 3, questions: readonly string[]): string {
  const asked = questions.map((q, i) => `${i + 1}. "${questionText(q).replace(/"/g, "'")}"`).join(" ");
  return `[ASKED IN PART ${part}: ${asked}]`;
}

export const controlMessage = (text: string) => JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
export const audioMessage = (base64: string) => JSON.stringify({ realtimeInput: { audio: { data: base64, mimeType: `audio/pcm;rate=${MIC_RATE}` } } });
/** The student's answer starts / ends (the session's own voice detection is off: liveTokenBody). */
export const activityStartMessage = () => JSON.stringify({ realtimeInput: { activityStart: {} } });
export const activityEndMessage = () => JSON.stringify({ realtimeInput: { activityEnd: {} } });

/**
 * What happens to a microphone chunk. Gemini bills every second of audio it hears, so it gets
 * only the answer itself: "send" while the answer is open; "hold" on the student's turn before
 * they start (sent when they do, so the first words aren't lost); otherwise "drop" (the examiner
 * speaking, its voice echoing back, the gap before its next question).
 */
export function micChunk(floor: "examiner" | "student" | "prep" | "long_turn", examinerPlaying: boolean, answerOpen: boolean): "send" | "hold" | "drop" {
  if (floor !== "student" || examinerPlaying) return "drop";
  return answerOpen ? "send" : "hold";
}
/** Chunks held before the answer starts: at most this many seconds of audio. */
export const MIC_HOLD_SECONDS = 15;

export type ServerEvent = {
  setupComplete: boolean;
  /** The examiner's voice: base64 PCM chunks. */
  audio: string[];
  examinerText: string;
  studentText: string;
  turnComplete: boolean;
  interrupted: boolean;
  goAway: boolean;
};

/** One server message, whatever it holds; unknown fields are ignored. */
export function parseServerMessage(raw: string): ServerEvent {
  const out: ServerEvent = { setupComplete: false, audio: [], examinerText: "", studentText: "", turnComplete: false, interrupted: false, goAway: false };
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!m || typeof m !== "object") return out;
  out.setupComplete = "setupComplete" in m;
  out.goAway = "goAway" in m;
  const sc = m.serverContent as
    | {
        modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
        outputTranscription?: { text?: string };
        inputTranscription?: { text?: string };
        turnComplete?: boolean;
        interrupted?: boolean;
      }
    | undefined;
  if (sc) {
    for (const p of sc.modelTurn?.parts ?? []) if (typeof p.inlineData?.data === "string") out.audio.push(p.inlineData.data);
    out.examinerText = sc.outputTranscription?.text ?? "";
    out.studentText = sc.inputTranscription?.text ?? "";
    out.turnComplete = sc.turnComplete === true;
    out.interrupted = sc.interrupted === true;
  }
  return out;
}

// ── Audio ───────────────────────────────────────────────────────────────────────────────────
/** Down-samples (averaging) and converts to 16-bit little-endian PCM. */
export function toPcm16(input: Float32Array, fromRate: number, toRate: number = MIC_RATE): Int16Array {
  const ratio = fromRate / toRate;
  const length = Math.max(0, Math.floor(input.length / ratio));
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j]!;
    const s = Math.max(-1, Math.min(1, sum / (end - start)));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** base64 16-bit PCM → samples in [-1, 1]. */
export function pcm16ToFloat32(base64: string): Float32Array {
  const bin = atob(base64);
  const n = Math.floor(bin.length / 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    if (v >= 0x8000) v -= 0x10000;
    out[i] = v / 0x8000;
  }
  return out;
}

// ── Answers ─────────────────────────────────────────────────────────────────────────────────
export type LivePart = 1 | 2 | 3;
/** One recorded answer, before and after upload. */
export type LiveAnswer = { part: LivePart; question: string; text: string; seconds: number; blob: Blob; recorderType: string | null; audioPath?: string };

/**
 * The examiner's closing line ("Thank you. That is the end of the Speaking test."): said when the
 * app ends the test, and sometimes by the examiner on its own after Part 3's last question. Either
 * way the test is over: no more answers.
 */
export function isClosingLine(examinerTurn: string): boolean {
  return /\b(that is|that's|this is) the end of the (speaking )?test\b/i.test(examinerTurn.replace(/\s+/g, " "));
}

/** score-speaking keeps a question to 300 characters; the examiner's turn may hold more (a thank-you first). */
export function questionText(examinerTurn: string): string {
  const t = examinerTurn.replace(/\s+/g, " ").trim();
  if (t.length <= 300) return t || "(question)";
  // Keep the end: that's where the question is.
  return `…${t.slice(t.length - 299)}`;
}

export function liveAnswerPath(userId: string, sessionId: string, part: LivePart, n: number, ext: string, nonce: string): string {
  return `${userId}/live-${sessionId.slice(0, 8)}-p${part}-${n}-${nonce}.${ext}`;
}

/** score-speaking answers for Part 1 or 3 (uploaded ones only, at most 5). */
export function partAnswers(answers: readonly LiveAnswer[], part: 1 | 3): SpeakingAnswer[] {
  return answers
    .filter((a) => a.part === part && a.audioPath)
    .slice(0, LIVE_ANSWERS.max)
    .map((a) => ({ question: questionText(a.question), audio_path: a.audioPath!, duration_sec: Math.min(300, Math.max(1, Math.round(a.seconds))) }));
}

/** The transcript events sent to examiner-live "finish" (times from the session's start). */
export class TranscriptLog {
  readonly events: LiveTranscriptEvent[] = [];
  constructor(private readonly startedAt: number) {}
  private at(now: number) {
    const last = this.events.at(-1)?.at_ms ?? 0;
    return Math.max(last, Math.min(LIVE_SESSION_MINUTES * 60_000, Math.round(now - this.startedAt)));
  }
  part(part: LivePart, now = Date.now()) {
    this.events.push({ type: "part_started", part, at_ms: this.at(now) });
  }
  examiner(part: LivePart, text: string, now = Date.now()) {
    const t = text.trim().slice(0, 5000);
    if (t) this.events.push({ type: "examiner", part, text: t, at_ms: this.at(now) });
  }
  /** Returns the event, so its recording's path can be added once uploaded. */
  student(part: LivePart, text: string, now = Date.now()): { audio_path?: string } {
    const t = (text.trim() || "(no transcription)").slice(0, 5000);
    const event: Extract<LiveTranscriptEvent, { type: "student" }> = { type: "student", part, text: t, at_ms: this.at(now) };
    this.events.push(event);
    return event;
  }
  /** The uploaded recording of a student event. */
  attachRecording(event: { audio_path?: string }, path: string) {
    event.audio_path = path;
  }
  end(reason:"completed" | "student_ended" | "connection_lost" | "expired", now = Date.now()) {
    this.events.push({ type: "ended", reason, at_ms: this.at(now) });
    return this.events.slice(-400);
  }
}
