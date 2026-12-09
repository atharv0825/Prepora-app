// POST /functions/v1/examiner-live (M10-B3). Contract: packages/shared/src/api/examiner-live.ts.
//
// The live AI voice examiner for a full Speaking test, Platinum only (the premium_voice flag).
//   start:  the student's own full_test session, nothing scored and no live examiner yet. Picks
//           topics (new to the student where possible): a Part 1 set, a Part 2 card that has a
//           Part 3 discussion, and that discussion. Charges premium_voice, then asks Gemini for a
//           short-lived token whose whole configuration, including the instructions that keep the
//           examiner on the IELTS test only (prompts/examiner-live.v3.ts), is fixed here. Any
//           failure after charging refunds. Monthly minutes: plans.limits.live_voice_minutes; the
//           token expires when they run out (live_max_seconds, at most 12 minutes). With fewer than
//           LIVE_MIN_START_SECONDS left the session runs on extra minutes instead: charged
//           premium_voice_extra (the extra rate, 5 + 5 per 3 minutes, any credits) for up to 12 minutes, live_extra set.
//           If an admin turned premium_voice_extra off, it refuses (429 live_minutes_used).
//   stop:   the moment the test ends (the page also sends it with keepalive when it closes).
//           Stamps live_ended_at and charges the voice examiner by time: liveVoiceCredits(seconds
//           from live_started_at, on this server's clock, never the browser's) are kept and the
//           rest of the hold comes back (settle_credits). A session that broke off on our side
//           (connection lost, token expired) refunds everything. Once per session.
//   finish: after the answers have uploaded, saves the transcript events on the session. Each part is then scored
//           by score-speaking as usual (which also counts the daily tests, M10-B1).

import { errors, HttpError } from "../_shared/errors.ts";
import type { DbClient } from "../_shared/auth.ts";
import type { Json } from "../_shared/db.ts";
import { createHandler } from "../_shared/handler.ts";
import { RATE_LIMITS } from "../_shared/rate_limit.ts";
import { refusalError } from "../_shared/credits.ts";
import { createLiveToken, ExaminerLiveInput, LIVE_COST_USD_PER_MINUTE, LIVE_MIN_START_SECONDS, LIVE_SESSION_MINUTES, liveConfig, liveSessionRefunds, liveVoiceCredits } from "../_shared/live.ts";
import { buildLiveInstructions, VERSION } from "../_shared/prompts/examiner-live.v3.ts";

type Topic = { id: string; part: number; title: string; questions: string[] | null; cue_card_points: string[] | null; parent_topic_id: string | null };

/** A random item, preferring ones the student hasn't done. */
function pick<T extends { id: string }>(items: T[], done: Set<string>): T | undefined {
  const fresh = items.filter((t) => !done.has(t.id));
  const from = fresh.length ? fresh : items;
  return from[Math.floor(Math.random() * from.length)];
}

/** The cue card of the student's staff-built mock test in progress, if any. */
async function mockTestCard(db: DbClient, userId: string): Promise<string | null> {
  const { data: mock } = await db.from("mock_tests").select("set_id").eq("user_id", userId).eq("status", "in_progress").maybeSingle();
  if (!mock?.set_id) return null;
  const { data: set } = await db.from("mock_test_sets").select("speaking_card_id").eq("id", mock.set_id).maybeSingle();
  return set?.speaking_card_id ?? null;
}

async function chooseTopics(db: DbClient, userId: string) {
  const { data: topics, error } = await db
    .from("speaking_topics")
    .select("id, part, title, questions, cue_card_points, parent_topic_id")
    .eq("status", "published");
  if (error) throw new Error(`speaking_topics: ${error.code} ${error.message}`);
  const { data: doneRows } = await db.from("speaking_responses").select("topic_id").eq("user_id", userId);
  const done = new Set((doneRows ?? []).map((r) => r.topic_id));
  const all = (topics ?? []) as Topic[];

  const part1 = pick(all.filter((t) => t.part === 1 && t.questions?.length), done);
  const discussions = all.filter((t) => t.part === 3 && t.questions?.length);
  const cards = all.filter((t) => t.part === 2 && t.cue_card_points?.length && discussions.some((d) => d.parent_topic_id === t.id));
  // A staff-built mock test in progress fixes the cue card (mock_test_sets.speaking_card_id).
  const mockCard = await mockTestCard(db, userId);
  const part2 = (mockCard && cards.find((c) => c.id === mockCard)) || pick(cards, done);
  const part3 = part2 ? pick(discussions.filter((d) => d.parent_topic_id === part2.id), done) : undefined;
  if (!part1 || !part2 || !part3) throw errors.notFound("There aren't enough published Speaking topics for a full test yet");
  return { part1, part2, part3 };
}

Deno.serve(
  createHandler(
    { name: "examiner-live", rateLimit: RATE_LIMITS.examinerLive, methods: ["POST"], auth: "required", input: ExaminerLiveInput, requirePinnedRegion: true },
    async ({ input, user, admin }) => {
      const db = admin();
      const userId = user!.id;

      const { data: session, error: sError } = await db
        .from("speaking_sessions")
        .select("id, user_id, mode, status, live_reservation_id, live_started_at, live_ended_at, live_max_seconds, live_extra, live_transcript")
        .eq("id", input.session_id)
        .maybeSingle();
      if (sError) throw new Error(`speaking_sessions: ${sError.code} ${sError.message}`);
      if (!session || session.user_id !== userId) throw errors.notFound("Session not found");

      // ── stop ────────────────────────────────────────────────────────────────────────────
      if (input.action === "stop") {
        if (!session.live_reservation_id || session.live_reservation_id !== input.reservation_id) throw errors.notFound("No live examiner for this session");
        if (session.live_ended_at) throw errors.conflict("This live session has already stopped");
        const endedAt = new Date();
        // Claim the stop (only one wins if the page and the keepalive race).
        const { data: claimed, error: cError } = await db
          .from("speaking_sessions")
          .update({ live_ended_at: endedAt.toISOString(), live_ended_reason: input.reason })
          .eq("id", session.id)
          .is("live_ended_at", null)
          .select("id");
        if (cError) throw new Error(`speaking_sessions update: ${cError.code} ${cError.message}`);
        if (!claimed?.length) throw errors.conflict("This live session has already stopped");

        // Never more than the session was allowed to run (the token expired then).
        const allowed = session.live_max_seconds ?? LIVE_SESSION_MINUTES * 60;
        const seconds = session.live_started_at ? Math.min(allowed, Math.max(0, (endedAt.getTime() - Date.parse(session.live_started_at)) / 1000)) : 0;
        const brokeOff = liveSessionRefunds(input.reason);
        let refunded = 0;
        let kept = 0;
        if (brokeOff) {
          const { data, error } = await db.rpc("refund_credits", { p_reservation_id: input.reservation_id });
          if (error) throw new Error(`refund_credits: ${error.code} ${error.message}`);
          refunded = Number((data as { refunded?: number } | null)?.refunded ?? 0);
        } else {
          const { data, error } = await db.rpc("settle_credits", { p_reservation_id: input.reservation_id, p_keep: liveVoiceCredits(seconds, session.live_extra) });
          if (error) throw new Error(`settle_credits: ${error.code} ${error.message}`);
          const settled = data as unknown as { refunded?: number; kept?: number | null } | null;
          refunded = Number(settled?.refunded ?? 0);
          kept = Number(settled?.kept ?? 0);
        }
        // The real length and charge of the session, for cost checks (M11-B5).
        await db
          .from("ai_usage")
          .update({
            audio_seconds: Math.round(seconds),
            credits_charged: kept,
            // Estimated (Gemini Live has no per-session cost); a session that broke off still cost this.
            cost_usd: Math.round((seconds / 60) * LIVE_COST_USD_PER_MINUTE * 1e6) / 1e6,
            ...(brokeOff ? { success: false } : {}),
          })
          .eq("reservation_id", input.reservation_id);
        return { seconds: Math.round(seconds), refunded: brokeOff && refunded > 0, credits_refunded: refunded, credits_charged: kept };
      }

      // ── finish ──────────────────────────────────────────────────────────────────────────
      if (input.action === "finish") {
        if (session.live_reservation_id !== input.reservation_id) throw errors.notFound("No live examiner for this session");
        if (session.live_transcript !== null) throw errors.conflict("This live session is already finished");
        if (!session.live_ended_at) throw errors.conflict("Stop the live session before finishing it");
        const { error: uError } = await db
          .from("speaking_sessions")
          .update({ live_transcript: input.events as unknown as Json })
          .eq("id", session.id)
          .is("live_transcript", null);
        if (uError) throw new Error(`speaking_sessions update: ${uError.code} ${uError.message}`);
        return { saved: true as const };
      }

      // ── start ───────────────────────────────────────────────────────────────────────────
      const cfg = liveConfig();
      if (!cfg) throw errors.internal("The voice examiner isn't available right now");
      if (session.mode !== "full_test" || session.status !== "in_progress") {
        throw errors.conflict("The voice examiner runs a new full Speaking test");
      }
      if (session.live_reservation_id) throw errors.conflict("This session already has a live examiner");
      const { count } = await db.from("speaking_responses").select("id", { count: "exact", head: true }).eq("session_id", session.id);
      if (count) throw errors.conflict("This session has already started");

      // Platinum only: say so before anything else (spend_credits checks the flag again).
      const { data: profile } = await db.from("profiles").select("plan").eq("id", userId).maybeSingle();
      const { data: plan } = await db.from("plans").select("limits").eq("id", profile?.plan ?? "free").maybeSingle();
      const limits = plan?.limits as { premium_voice?: boolean; live_voice_minutes?: number } | null;
      if (limits?.premium_voice !== true) {
        const e = errors.featureNotInPlan("The voice examiner is part of Platinum");
        throw new HttpError(e.status, e.code, e.message, { feature: "premium_voice" });
      }

      // This month's included live minutes: run only as long as they last. When too few are left the
      // session runs on extra minutes (paid at the extra rate), unless an admin turned those off.
      const { data: usedData, error: usedError } = await db.rpc("live_voice_seconds_used", { p_user_id: userId });
      if (usedError) throw new Error(`live_voice_seconds_used: ${usedError.code} ${usedError.message}`);
      const limitMinutes = Math.max(0, Number(limits?.live_voice_minutes ?? 0));
      const usedSeconds = Math.max(0, Number(usedData ?? 0));
      const leftSeconds = Math.max(0, limitMinutes * 60 - usedSeconds);
      const extra = leftSeconds < LIVE_MIN_START_SECONDS;
      let extraOn = false;
      if (extra) {
        const { data: extraCost } = await db.from("credit_costs").select("is_active").eq("action_key", "premium_voice_extra").maybeSingle();
        extraOn = extraCost?.is_active === true;
      }
      if (extra && !extraOn) {
        const now = new Date();
        const resetsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
        throw errors.liveMinutesUsed(
          `You've used this month's ${limitMinutes} minutes of the live voice examiner. They reset on the 1st.`,
          { limit_minutes: limitMinutes, used_seconds: Math.round(usedSeconds), resets_at: resetsAt },
        );
      }
      const maxSeconds = extra ? LIVE_SESSION_MINUTES * 60 : Math.min(LIVE_SESSION_MINUTES * 60, Math.floor(leftSeconds));

      const topics = await chooseTopics(db, userId);

      const started = performance.now();
      const { data: spend, error: spendError } = await db.rpc("spend_credits", {
        p_user_id: userId,
        p_action_key: extra ? "premium_voice_extra" : "premium_voice",
        p_ref_id: session.id,
      });
      if (spendError) throw new Error(`spend_credits failed: ${spendError.code} ${spendError.message}`);
      const spent = spend as { ok: boolean; reservation_id?: string; credits?: number };
      if (!spent.ok) throw refusalError(spend as Parameters<typeof refusalError>[0]);
      const reservationId = spent.reservation_id!;

      try {
        const instructions = buildLiveInstructions({
          part1: { title: topics.part1.title, questions: topics.part1.questions ?? [] },
          part2: { title: topics.part2.title, points: topics.part2.cue_card_points ?? [] },
          part3: { title: topics.part3.title, questions: topics.part3.questions ?? [] },
        });
        const token = await createLiveToken(cfg, instructions, new Date(), fetch, maxSeconds);
        const { error: uError } = await db
          .from("speaking_sessions")
          .update({ live_reservation_id: reservationId, live_started_at: new Date().toISOString(), live_max_seconds: maxSeconds, live_extra: extra })
          .eq("id", session.id)
          .is("live_reservation_id", null);
        if (uError) throw new Error(`speaking_sessions update: ${uError.code} ${uError.message}`);

        // Logged as premium_voice either way: one line in the cost report for the voice examiner.
        const { error: logError } = await db.from("ai_usage").insert({
          user_id: userId,
          action_key: "premium_voice",
          model: `${cfg.model} (${VERSION})`.slice(0, 80),
          credits_charged: spent.credits ?? 0,
          success: true,
          latency_ms: Math.round(performance.now() - started),
          reservation_id: reservationId,
        });
        if (logError) console.error("[examiner-live] ai_usage insert failed", logError.code);

        return {
          reservation_id: reservationId,
          credits: spent.credits ?? 0,
          token: token.token,
          expires_at: token.expiresAt,
          max_seconds: maxSeconds,
          extra,
          model: cfg.model,
          voice: cfg.voice,
          topics: {
            part1_topic_id: topics.part1.id,
            part2: { topic_id: topics.part2.id, title: topics.part2.title, points: topics.part2.cue_card_points ?? [] },
            part3_topic_id: topics.part3.id,
          },
        };
      } catch (err) {
        const refund = await db.rpc("refund_credits", { p_reservation_id: reservationId });
        if (refund.error) console.error("[examiner-live] refund failed", reservationId, refund.error.code);
        throw err;
      }
    },
  ),
);
