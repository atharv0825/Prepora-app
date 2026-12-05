// The live AI voice examiner (M10-B3): request schemas (copies of packages/shared/src/api/
// examiner-live.ts, checked by tests/contract.test.ts) and the Gemini Live short-lived token.
//
// Token: POST {Gemini base, v1beta}/auth_tokens with the API key in x-goog-api-key. The body's
// bidiGenerateContentSetup fixes the whole Live session (model, voice, instructions,
// transcription), so the browser can only connect, not reconfigure. The token string is `name`;
// the browser opens the Live WebSocket with it (?access_token=…). One use; new sessions must
// start within NEW_SESSION_SECONDS; it stops working after LIVE_SESSION_MINUTES.
// Model and voice come from GEMINI_LIVE_MODEL / GEMINI_LIVE_VOICE (defaults below), so a model
// rename doesn't need a deploy of code.

import { z } from "./deps.ts";
import { geminiApiBase } from "./ai_gemini.ts";
import { SpeakingAudioPath } from "./speaking_schemas.ts";

export const LIVE_SESSION_MINUTES = 12;
export const MAX_LIVE_EVENTS = 400;
export const NEW_SESSION_SECONDS = 120;
/**
 * The Live context's size in tokens (audio is about 25 tokens a second): compressed at `trigger`
 * down to `target`. Gemini's default (80% of the model's window) is never reached in 12 minutes.
 */
export const LIVE_CONTEXT = { trigger: 8_000, target: 5_000 } as const;
/** By time: 2 credits + 2 per started 3 minutes (copy of packages/shared liveVoiceCredits). */
/**
 * Estimated Gemini Live cost per minute of session, in USD, for the cost report (M11-B5). Gemini
 * Live doesn't return a cost per session, so ai_usage.cost_usd for premium_voice is this × the
 * minutes. Measured, not from the price list: each turn re-reads the whole conversation, so the
 * bill is far above the per-minute audio prices. Google's bill for 2026-12-05: ₹22.52 for 539 s
 * of live sessions (audio in, audio out, text in and out) = ₹2.51 a minute ≈ $0.029 at ₹88. That
 * was before the microphone went out on the student's turn only; measure again and lower this.
 */
export const LIVE_COST_USD_PER_MINUTE = 0.029;

/** Least live time left this month to start a session (copy of packages/shared LIVE_MIN_START_SECONDS). */
export const LIVE_MIN_START_SECONDS = 180;

export const LIVE_VOICE_BASE_CREDITS = 4;
export const LIVE_VOICE_CREDITS_PER_BLOCK = 4;
export const LIVE_VOICE_BLOCK_MINUTES = 3;

/** Extra minutes (the month's included ones used): 5 + 5 per started block. */
export const LIVE_VOICE_EXTRA_BASE_CREDITS = 5;
export const LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK = 5;

export function liveVoiceCredits(seconds: number, extra = false): number {
  const s = Math.min(Math.max(seconds, 0), LIVE_SESSION_MINUTES * 60);
  const blocks = Math.max(1, Math.ceil(s / (LIVE_VOICE_BLOCK_MINUTES * 60)));
  return extra ? LIVE_VOICE_EXTRA_BASE_CREDITS + LIVE_VOICE_EXTRA_CREDITS_PER_BLOCK * blocks : LIVE_VOICE_BASE_CREDITS + LIVE_VOICE_CREDITS_PER_BLOCK * blocks;
}
export const DEFAULT_LIVE_MODEL = "gemini-3.8-live";
export const DEFAULT_LIVE_VOICE = "Kore";

const part = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const atMs = z.number().int().min(0).max(LIVE_SESSION_MINUTES * 60_000);
const text = z.string().trim().min(1).max(5000);

export const LiveTranscriptEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("part_started"), part, at_ms: atMs }).strict(),
  z.object({ type: z.literal("examiner"), part, text, at_ms: atMs }).strict(),
  z.object({ type: z.literal("student"), part, text, at_ms: atMs, audio_path: SpeakingAudioPath.optional() }).strict(),
  z.object({ type: z.literal("ended"), reason: z.enum(["completed", "student_ended", "connection_lost", "expired"]), at_ms: atMs }).strict(),
]);
export type LiveTranscriptEvent = z.infer<typeof LiveTranscriptEvent>;
export type EndReason = Extract<LiveTranscriptEvent, { type: "ended" }>["reason"];

export function liveSessionRefunds(reason: EndReason): boolean {
  return reason === "connection_lost" || reason === "expired";
}

const Start = z.object({ action: z.literal("start"), session_id: z.uuid() }).strict();
const Stop = z
  .object({
    action: z.literal("stop"),
    session_id: z.uuid(),
    reservation_id: z.uuid(),
    reason: z.enum(["completed", "student_ended", "connection_lost", "expired"]),
  })
  .strict();
const Finish = z
  .object({
    action: z.literal("finish"),
    session_id: z.uuid(),
    reservation_id: z.uuid(),
    events: z.array(LiveTranscriptEvent).min(1).max(MAX_LIVE_EVENTS),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.events.at(-1)?.type !== "ended") ctx.addIssue({ code: "custom", path: ["events"], message: "The last event must be ended" });
    r.events.forEach((e, i) => {
      const prev = r.events[i - 1];
      if (prev && e.at_ms < prev.at_ms) ctx.addIssue({ code: "custom", path: ["events", i, "at_ms"], message: "Events must be in time order" });
      if (e.type === "ended" && i !== r.events.length - 1) ctx.addIssue({ code: "custom", path: ["events", i], message: "Only the last event can be ended" });
      if (prev && "part" in e && "part" in prev && e.part < prev.part) ctx.addIssue({ code: "custom", path: ["events", i, "part"], message: "Parts go 1 → 2 → 3" });
    });
  });
export const ExaminerLiveInput = z.discriminatedUnion("action", [Start, Stop, Finish]);
export type ExaminerLiveInput = z.infer<typeof ExaminerLiveInput>;

export interface LiveConfig {
  apiKey: string;
  model: string;
  voice: string;
}

/** The live settings from the environment, or null when GEMINI_API_KEY isn't set. */
export function liveConfig(): LiveConfig | null {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return null;
  return {
    apiKey,
    model: Deno.env.get("GEMINI_LIVE_MODEL") || DEFAULT_LIVE_MODEL,
    voice: Deno.env.get("GEMINI_LIVE_VOICE") || DEFAULT_LIVE_VOICE,
  };
}

/**
 * The token request body: everything about the session is fixed here. The token expires after
 * `maxSeconds` (the student's live minutes left this month, at most LIVE_SESSION_MINUTES).
 */
export function liveTokenBody(cfg: Pick<LiveConfig, "model" | "voice">, instructions: string, now: Date, maxSeconds = LIVE_SESSION_MINUTES * 60) {
  const seconds = Math.min(Math.max(1, Math.floor(maxSeconds)), LIVE_SESSION_MINUTES * 60);
  return {
    uses: 1,
    expireTime: new Date(now.getTime() + seconds * 1000).toISOString(),
    newSessionExpireTime: new Date(now.getTime() + NEW_SESSION_SECONDS * 1000).toISOString(),
    bidiGenerateContentSetup: {
      model: `models/${cfg.model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voice } } },
        temperature: 0.6,
      },
      systemInstruction: { parts: [{ text: instructions }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // The app says when an answer starts and ends (activityStart / activityEnd): Gemini's own
      // voice detection took the student's first pause as the end and cut the answer short.
      realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
      // Each turn is billed on the whole context so far, so the test's earliest turns are dropped
      // once it reaches LIVE_CONTEXT.trigger tokens, back to LIVE_CONTEXT.target (about the last
      // 2-3 minutes of talk; the instructions, with every topic and question, always stay).
      // Compression also lifts the audio-only session limit.
      contextWindowCompression: { triggerTokens: LIVE_CONTEXT.trigger, slidingWindow: { targetTokens: LIVE_CONTEXT.target } },
    },
  };
}

/** Creates the short-lived token. Throws on any failure (the caller refunds). */
export async function createLiveToken(
  cfg: LiveConfig,
  instructions: string,
  now: Date = new Date(),
  fetchFn: typeof fetch = fetch,
  maxSeconds = LIVE_SESSION_MINUTES * 60,
): Promise<{ token: string; expiresAt: string }> {
  const body = liveTokenBody(cfg, instructions, now, maxSeconds);
  const res = await fetchFn(`${geminiApiBase()}/auth_tokens`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Gemini auth_tokens: HTTP ${res.status}`);
  const data = await res.json().catch(() => null) as { name?: unknown } | null;
  if (typeof data?.name !== "string" || !data.name) throw new Error("Gemini auth_tokens: no token in the reply");
  return { token: data.name, expiresAt: body.expireTime };
}
