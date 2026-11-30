// POST /functions/v1/examiner-live (M10-B3). Contract: packages/shared/src/api/examiner-live.ts.
//
// The live AI voice examiner for a full Speaking test, Platinum only (the premium_voice flag).
//   start:  the student's own full_test session, nothing scored and no live examiner yet. Picks
//           topics (new to the student where possible): a Part 1 set, a Part 2 card that has a
//           Part 3 discussion, and that discussion. Charges premium_voice, then asks Gemini for a
//           short-lived token whose whole configuration, including the instructions that keep the
//           examiner on the IELTS test only (prompts/examiner-live.v1.ts), is fixed here. Any
//           failure after charging refunds.
//   finish: saves the transcript events on the session; a session that broke off on our side
//           (connection lost, token expired) refunds the voice credits. Each part is then scored
//           by score-speaking as usual (which also counts the daily tests, M10-B1).

import { errors, HttpError } from "../_shared/errors.ts";
import type { DbClient } from "../_shared/auth.ts";
import type { Json } from "../_shared/db.ts";
import { createHandler } from "../_shared/handler.ts";
import { refusalError } from "../_shared/credits.ts";
import { createLiveToken, ExaminerLiveInput, liveConfig, liveSessionRefunds, type EndReason } from "../_shared/live.ts";
import { buildLiveInstructions, VERSION } from "../_shared/prompts/examiner-live.v1.ts";

type Topic = { id: string; part: number; title: string; questions: string[] | null; cue_card_points: string[] | null; parent_topic_id: string | null };

/** A random item, preferring ones the student hasn't done. */
function pick<T extends { id: string }>(items: T[], done: Set<string>): T | undefined {
  const fresh = items.filter((t) => !done.has(t.id));
  const from = fresh.length ? fresh : items;
  return from[Math.floor(Math.random() * from.length)];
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
  const part2 = pick(cards, done);
  const part3 = part2 ? pick(discussions.filter((d) => d.parent_topic_id === part2.id), done) : undefined;
  if (!part1 || !part2 || !part3) throw errors.notFound("There aren't enough published Speaking topics for a full test yet");
  return { part1, part2, part3 };
}

Deno.serve(
  createHandler(
    { name: "examiner-live", methods: ["POST"], auth: "required", input: ExaminerLiveInput, requirePinnedRegion: true },
    async ({ input, user, admin }) => {
      const db = admin();
      const userId = user!.id;

      const { data: session, error: sError } = await db
        .from("speaking_sessions")
        .select("id, user_id, mode, status, live_reservation_id, live_transcript")
        .eq("id", input.session_id)
        .maybeSingle();
      if (sError) throw new Error(`speaking_sessions: ${sError.code} ${sError.message}`);
      if (!session || session.user_id !== userId) throw errors.notFound("Session not found");

      // ── finish ──────────────────────────────────────────────────────────────────────────
      if (input.action === "finish") {
        if (session.live_reservation_id !== input.reservation_id) throw errors.notFound("No live examiner for this session");
        if (session.live_transcript !== null) throw errors.conflict("This live session is already finished");
        const last = input.events.at(-1) as { type: "ended"; reason: EndReason; at_ms: number };
        const { error: uError } = await db
          .from("speaking_sessions")
          .update({ live_transcript: input.events as unknown as Json, live_ended_reason: last.reason })
          .eq("id", session.id)
          .is("live_transcript", null);
        if (uError) throw new Error(`speaking_sessions update: ${uError.code} ${uError.message}`);

        let refunded = 0;
        if (liveSessionRefunds(last.reason)) {
          const { data, error } = await db.rpc("refund_credits", { p_reservation_id: input.reservation_id });
          if (error) throw new Error(`refund_credits: ${error.code} ${error.message}`);
          refunded = Number((data as { refunded?: number } | null)?.refunded ?? 0);
        }
        // The real length of the session, for cost checks (M11-B5).
        await db
          .from("ai_usage")
          .update({ audio_seconds: last.at_ms / 1000, ...(refunded > 0 ? { credits_charged: 0, success: false } : {}) })
          .eq("reservation_id", input.reservation_id);
        return { saved: true as const, refunded: refunded > 0, credits_refunded: refunded };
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
      if ((plan?.limits as { premium_voice?: boolean } | null)?.premium_voice !== true) {
        const e = errors.featureNotInPlan("The voice examiner is part of Platinum");
        throw new HttpError(e.status, e.code, e.message, { feature: "premium_voice" });
      }

      const topics = await chooseTopics(db, userId);

      const started = performance.now();
      const { data: spend, error: spendError } = await db.rpc("spend_credits", {
        p_user_id: userId,
        p_action_key: "premium_voice",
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
        const token = await createLiveToken(cfg, instructions);
        const { error: uError } = await db
          .from("speaking_sessions")
          .update({ live_reservation_id: reservationId, live_started_at: new Date().toISOString() })
          .eq("id", session.id)
          .is("live_reservation_id", null);
        if (uError) throw new Error(`speaking_sessions update: ${uError.code} ${uError.message}`);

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
