// examiner-live contract (M10-C2): POST /functions/v1/examiner-live, signed in, Platinum only.
// Implemented in M10-B3.
//
// The live AI voice examiner runs a full Speaking test (Parts 1–3) as a real conversation on the
// Gemini Live API: it speaks, listens, and follows up on what the student says. Gold and Free
// keep the browser-voice examiner (examiner-turn.ts).
//
//   1. "start": the server checks the plan (premium_voice flag), HOLDS the premium_voice credits
//      (credit_costs: the most a session can cost, see liveVoiceCredits) and returns a SHORT-LIVED Gemini token whose configuration
//      (model, voice, examiner instructions, the session's topics) is locked on the server. The
//      API key never reaches the browser.
//   2. The browser talks to Gemini Live directly with that token. It records each answer from the
//      student's microphone and uploads it to speaking-audio (as today), and keeps the live
//      transcript as LiveTranscriptEvents.
//   3. "stop": the moment the test ends (also sent with keepalive when the page closes). Charges
//      the voice examiner BY TIME, measured on the server (live_started_at → now):
//      liveVoiceCredits(seconds) are kept, the rest of the hold comes back. A session that broke
//      off on our side (connection lost, token expired) gets everything back. Once per session.
//   4. "finish": after the answers have uploaded, saves the transcript on the session. Each part
//      is then scored by score-speaking exactly as today (speaking_p1/p2/p3 credits), only when
//      the whole test was done.
//
// Errors (the shared { error: { code, message, details } } shape):
//   400 validation_failed      malformed body; events out of order; a recording outside the student's folder
//   401 unauthorized           no session
//   402 insufficient_credits   not enough credits for the voice examiner
//   403 feature_not_in_plan    not Platinum (premium_voice off)
//   404 not_found              no such Speaking session (of this student), or no published topics
//   409 conflict               the session isn't a full test, is already finished, or already has a live examiner
//   429 live_minutes_used      fewer than LIVE_MIN_START_SECONDS of this month's live minutes left and
//                              extra minutes are turned off (details: LiveMinutesUsedDetails). With
//                              extra minutes on, the session runs on credits at the extra rate instead.
//   500 internal               Gemini refused the token (credits refunded)
import { z } from "zod";
import { SpeakingAudioPath } from "./score-speaking";

/**
 * Longest live session: the token expires after this. The app runs the test on a 12-minute plan
 * (LIVE_PLAN in apps/web/src/lib/speaking/live.ts) with a visible timer, so it always fits.
 */
export const LIVE_SESSION_MINUTES = 12;
/** Most transcript events one test can send back. */
export const MAX_LIVE_EVENTS = 400;

/**
 * The voice examiner by time: LIVE_VOICE_BASE_CREDITS, plus LIVE_VOICE_CREDITS_PER_BLOCK per started
 * LIVE_VOICE_BLOCK_MINUTES (4 + 4 per 3 minutes since the 2026-12 margin review, so even the included
 * minutes earn more than Gemini Live's worst-case cost).
 */
export const LIVE_VOICE_BASE_CREDITS = 4;
export const LIVE_VOICE_CREDITS_PER_BLOCK = 4;
export const LIVE_VOICE_BLOCK_MINUTES = 3;
/** The most a session can cost (the whole LIVE_SESSION_MINUTES): what "start" holds. */
export const LIVE_VOICE_MAX_CREDITS =
  LIVE_VOICE_BASE_CREDITS + LIVE_VOICE_CREDITS_PER_BLOCK * Math.ceil(LIVE_SESSION_MINUTES / LIVE_VOICE_BLOCK_MINUTES);

/**
 * Extra minutes: once the month's included minutes are used, a session is paid at
 * LIVE_VOICE_EXTRA_BASE_CREDITS + LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK per started block (5 + 5 per
 * 3 minutes), from any credits, top-ups included. It holds LIVE_VOICE_EXTRA_MAX_CREDITS
 * (credit_costs premium_voice_extra; an admin can turn it off, which makes the included minutes a
 * hard limit again). Extra sessions don't use included minutes.
 */
export const LIVE_VOICE_EXTRA_BASE_CREDITS = 5;
export const LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK = 5;
export const LIVE_VOICE_EXTRA_MAX_CREDITS =
  LIVE_VOICE_EXTRA_BASE_CREDITS + LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK * Math.ceil(LIVE_SESSION_MINUTES / LIVE_VOICE_BLOCK_MINUTES);

/**
 * Monthly limit (plans.limits.live_voice_minutes, Platinum 120; 2026-12 margin review). The month is
 * the allowance period: the 1st, UTC. Every session counts, whatever its end. A session may run only
 * as long as the minutes left (the token expires then), and needs at least LIVE_MIN_START_SECONDS.
 */
export const LIVE_MIN_START_SECONDS = 180;
export const LIVE_MINUTES_CODE = "live_minutes_used";
export const LIVE_MINUTES_STATUS = 429;
export const LiveMinutesUsedDetails = z
  .object({ limit_minutes: z.number().int().min(0), used_seconds: z.number().int().min(0), resets_at: z.iso.datetime({ offset: true }) })
  .strict();
export type LiveMinutesUsedDetails = z.infer<typeof LiveMinutesUsedDetails>;

/** get_my_live_voice(): the signed-in student's live minutes this month (the start screen). */
export const LiveVoiceUsage = z
  .object({
    limit_minutes: z.number().int().min(0),
    used_seconds: z.number().int().min(0),
    resets_at: z.string().min(1),
    /** Extra minutes can be bought with credits once the included ones are used. */
    extra_available: z.boolean(),
  })
  .strict();
export type LiveVoiceUsage = z.infer<typeof LiveVoiceUsage>;

/** Seconds of live voice left this month (never below 0). */
export function liveSecondsLeft(u: Pick<LiveVoiceUsage, "limit_minutes" | "used_seconds">): number {
  return Math.max(0, u.limit_minutes * 60 - u.used_seconds);
}

/** Is a new session on extra (paid) minutes? Fewer than LIVE_MIN_START_SECONDS included seconds are left. */
export function liveSessionIsExtra(u: Pick<LiveVoiceUsage, "limit_minutes" | "used_seconds">): boolean {
  return liveSecondsLeft(u) < LIVE_MIN_START_SECONDS;
}

/**
 * Credits kept for a session of `seconds` (at least one block), at the included or the extra rate.
 * Same rule as public.live_voice_credits_for(seconds, extra).
 */
export function liveVoiceCredits(seconds: number, extra = false): number {
  const s = Math.min(Math.max(seconds, 0), LIVE_SESSION_MINUTES * 60);
  const blocks = Math.max(1, Math.ceil(s / (LIVE_VOICE_BLOCK_MINUTES * 60)));
  return extra ? LIVE_VOICE_EXTRA_BASE_CREDITS + LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK * blocks : LIVE_VOICE_BASE_CREDITS + LIVE_VOICE_CREDITS_PER_BLOCK * blocks;
}

/** A typical full live test, for estimates (a full test takes about 11–14 minutes). */
export const LIVE_TYPICAL_TEST_MINUTES = 12;

/**
 * About how many full live tests on extra minutes `credits` pay for: the voice examiner for a
 * typical test at the extra rate plus `scoringCredits` (speaking_p1 + p2 + p3) to score it.
 */
export function liveExtraTestsFor(credits: number, scoringCredits: number): number {
  const perTest = liveVoiceCredits(LIVE_TYPICAL_TEST_MINUTES * 60, true) + Math.max(0, scoringCredits);
  return Math.max(0, Math.floor(credits / perTest));
}

const part = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const atMs = z.number().int().min(0).max(LIVE_SESSION_MINUTES * 60_000);
const text = z.string().trim().min(1).max(5000);

// ── start ───────────────────────────────────────────────────────────────────────────────────
export const ExaminerLiveStartRequest = z
  .object({
    action: z.literal("start"),
    /** A speaking_sessions row of this student, mode full_test, nothing scored yet. */
    session_id: z.uuid(),
  })
  .strict();
export type ExaminerLiveStartRequest = z.infer<typeof ExaminerLiveStartRequest>;

export const ExaminerLiveStartResponse = z
  .object({
    /** Pass back on "finish" (refunds go to this reservation). */
    reservation_id: z.uuid(),
    /** Credits held for the voice examiner (the most a session can cost); the unused part comes back on "finish". */
    credits: z.number().int().min(0),
    /** Short-lived Gemini Live token; its configuration is fixed on the server. */
    token: z.string().min(1),
    expires_at: z.iso.datetime({ offset: true }),
    /** How long this session may run: the minutes left this month, at most LIVE_SESSION_MINUTES. */
    max_seconds: z.number().int().min(1).max(LIVE_SESSION_MINUTES * 60),
    /** Extra minutes (the included ones are used): charged at the extra rate (LIVE_VOICE_EXTRA_*). */
    extra: z.boolean(),
    model: z.string().min(1),
    voice: z.string().min(1),
    /** The topics the examiner uses, so the screen can show the cue card in Part 2. */
    topics: z
      .object({
        part1_topic_id: z.uuid(),
        part2: z.object({ topic_id: z.uuid(), title: z.string().min(1), points: z.array(z.string().min(1)).max(6) }).strict(),
        /** Part 3 discusses the Part 2 card's theme (parent_topic_id). */
        part3_topic_id: z.uuid(),
      })
      .strict(),
  })
  .strict();
export type ExaminerLiveStartResponse = z.infer<typeof ExaminerLiveStartResponse>;

// ── transcript events ───────────────────────────────────────────────────────────────────────
/** at_ms: milliseconds since the live session started. */
export const LiveTranscriptEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("part_started"), part, at_ms: atMs }).strict(),
  /** What the examiner said (Gemini's output transcription). */
  z.object({ type: z.literal("examiner"), part, text, at_ms: atMs }).strict(),
  /** One answer: its transcription and, once uploaded, its recording. */
  z.object({ type: z.literal("student"), part, text, at_ms: atMs, audio_path: SpeakingAudioPath.optional() }).strict(),
  z
    .object({
      type: z.literal("ended"),
      /** completed / student_ended: charged; connection_lost / expired: refunded. */
      reason: z.enum(["completed", "student_ended", "connection_lost", "expired"]),
      at_ms: atMs,
    })
    .strict(),
]);
export type LiveTranscriptEvent = z.infer<typeof LiveTranscriptEvent>;

/** Did the session break off on our side (so the voice credits come back)? */
export function liveSessionRefunds(reason: Extract<LiveTranscriptEvent, { type: "ended" }>["reason"]): boolean {
  return reason === "connection_lost" || reason === "expired";
}

// ── stop ────────────────────────────────────────────────────────────────────────────────────
const endReason = z.enum(["completed", "student_ended", "connection_lost", "expired"]);

export const ExaminerLiveStopRequest = z
  .object({
    action: z.literal("stop"),
    session_id: z.uuid(),
    reservation_id: z.uuid(),
    reason: endReason,
  })
  .strict();
export type ExaminerLiveStopRequest = z.infer<typeof ExaminerLiveStopRequest>;

export const ExaminerLiveStopResponse = z
  .object({
    /** Seconds the session ran, on the server's clock. */
    seconds: z.number().min(0),
    /** The session broke off on our side: every held credit came back. */
    refunded: z.boolean(),
    credits_refunded: z.number().int().min(0),
    /** Credits kept for the voice examiner (by time; 0 when refunded). */
    credits_charged: z.number().int().min(0),
  })
  .strict();
export type ExaminerLiveStopResponse = z.infer<typeof ExaminerLiveStopResponse>;

// ── finish ──────────────────────────────────────────────────────────────────────────────────
export const ExaminerLiveFinishRequest = z
  .object({
    action: z.literal("finish"),
    session_id: z.uuid(),
    reservation_id: z.uuid(),
    events: z.array(LiveTranscriptEvent).min(1).max(MAX_LIVE_EVENTS),
  })
  .strict()
  .superRefine((r, ctx) => {
    const last = r.events.at(-1);
    if (last?.type !== "ended") ctx.addIssue({ code: "custom", path: ["events"], message: "The last event must be ended" });
    r.events.forEach((e, i) => {
      const prev = r.events[i - 1];
      if (prev && e.at_ms < prev.at_ms) ctx.addIssue({ code: "custom", path: ["events", i, "at_ms"], message: "Events must be in time order" });
      if (e.type === "ended" && i !== r.events.length - 1) ctx.addIssue({ code: "custom", path: ["events", i], message: "Only the last event can be ended" });
      if (prev && "part" in e && "part" in prev && e.part < prev.part) {
        ctx.addIssue({ code: "custom", path: ["events", i, "part"], message: "Parts go 1 → 2 → 3" });
      }
    });
  });
export type ExaminerLiveFinishRequest = z.infer<typeof ExaminerLiveFinishRequest>;

export const ExaminerLiveFinishResponse = z
  .object({
    saved: z.literal(true),
  })
  .strict();
export type ExaminerLiveFinishResponse = z.infer<typeof ExaminerLiveFinishResponse>;

export const ExaminerLiveRequest = z.discriminatedUnion("action", [ExaminerLiveStartRequest, ExaminerLiveStopRequest, ExaminerLiveFinishRequest]);
export type ExaminerLiveRequest = z.infer<typeof ExaminerLiveRequest>;
