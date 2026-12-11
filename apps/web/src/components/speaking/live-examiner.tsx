"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mic, PhoneOff } from "lucide-react";
import { Button } from "@prepora/ui/components/button";
import { cn } from "@prepora/ui/lib/utils";
import {
  type ExaminerLiveFinishResponse,
  type ExaminerLiveStartResponse,
  type ExaminerLiveStopResponse,
  LIVE_MIN_START_SECONDS,
  LIVE_SESSION_MINUTES,
  LIVE_TYPICAL_TEST_MINUTES,
  liveSecondsLeft,
  type LiveVoiceUsage,
  liveVoiceCredits,
} from "@prepora/shared/api/examiner-live";
import { PINNED_FUNCTION_REGION } from "@prepora/shared/api/regions";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@prepora/ui/components/dialog";
import { CreditTag } from "@/components/credits/credit-tag";
import { useCredits } from "@/components/credits/credits-provider";
import { speakingSessionPath } from "@/lib/routes";
import { scoreSpeaking } from "@/lib/speaking/api";
import {
  ANSWER_WAIT_SECONDS,
  activityEndMessage,
  activityStartMessage,
  ANSWER_MAX_SECONDS,
  ANSWER_SILENCE_END_SECONDS,
  audioMessage,
  bytesToBase64,
  askedNote,
  contextMessage,
  controlMessage,
  isClosingLine,
  LIVE_ANSWERS,
  LIVE_CONTROL,
  type LiveAnswer,
  liveAnswerPath,
  LIVE_PLAN,
  type LivePart,
  livePlanStep,
  liveSocketUrl,
  MIC_HOLD_SECONDS,
  micChunk,
  SpeechStart,
  LONG_TURN_SECONDS,
  parseServerMessage,
  partAnswers,
  pcm16ToFloat32,
  PREP_SECONDS,
  setupMessage,
  toPcm16,
  TranscriptLog,
  VOICE_RATE,
} from "@/lib/speaking/live";
import { levelFromSamples, type MicProblem, micProblem, mmss, pickRecorderType, uploadTypeFor } from "@/lib/speaking/speaking";
import { uploadWithRetry } from "@/lib/speaking/upload";
import { createClient } from "@/lib/supabase/client";
import { track } from "@/lib/analytics";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { invokeFunction } from "@/lib/supabase/functions";
import { LiveOrb } from "./live-orb";
import { MicCheck } from "./mic-check";
import { useLeaveGuard } from "@/components/leave-guard";

/** Shown under "Start the test" and in the popup before starting. */
const COST_NOTE = "The voice examiner costs more than other practice. Start it when you're ready for the whole test.";
/** localStorage: the student ticked "Don't show this again". */
const COST_NOTE_KEY = "prepora.live-cost-note.hidden";

type Stage = "intro" | "mic" | "connecting" | "live" | "saving" | "scoring" | "stopped" | "error";
/** Within the live test: who has the floor. */
type Floor = "examiner" | "student" | "prep" | "long_turn";
type EndReason = "completed" | "student_ended" | "connection_lost" | "expired";

/**
 * M10-F2: a full Speaking test with the live AI voice examiner (Platinum). The examiner speaks and
 * listens through Gemini Live (token from examiner-live, M10-B3); the app runs the parts and the
 * clock (LIVE_CONTROL) on a 12-minute plan (LIVE_PLAN, the timer counts down): Part 1 → Part 2 (a minute to prepare, up to two minutes to talk; the
 * microphone isn't streamed then, so the examiner can't interrupt) → Part 3 → end. Each answer is
 * also recorded here; at the end the recordings are uploaded, the transcript is saved, and the
 * three parts are scored by score-speaking as usual, then the session's results open.
 */
export const LIVE_TITLE = "Speaking test with the voice examiner";
export const LIVE_SUBTITLE = "A real conversation with an AI examiner, Part 1 to Part 3.";

type Props = { userId: string; wsHost?: string; credits?: number; usage?: LiveVoiceUsage | null };

/** One centred screen at a time: start, microphone, then the examiner orb with captions. */
export function LiveExaminer(props: Props) {
  const [stage, setStage] = useState<Stage>("intro");
  return (
    <>
      <LiveExaminerScreens {...props} stage={stage} setStage={setStage} />
    </>
  );
}

function LiveExaminerScreens({ userId, wsHost, credits, usage, stage, setStage }: Props & { stage: Stage; setStage: (s: Stage) => void }) {
  const router = useRouter();
  const { run } = useCredits();
  const [part, setPart] = useState<LivePart>(1);
  const [floor, setFloor] = useState<Floor>("examiner");
  const [talking, setTalking] = useState(false);
  const [caption, setCaption] = useState({ examiner: "", student: "" });
  const [answered, setAnswered] = useState({ 1: 0, 3: 0 });
  const [clock, setClock] = useState(0);
  const [card, setCard] = useState<ExaminerLiveStartResponse["topics"]["part2"] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  // This session runs on extra minutes (charged at the extra rate).
  const [extra, setExtra] = useState(false);

  const stream = useRef<MediaStream | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const live = useRef<ExaminerLiveStartResponse | null>(null);
  const sessionId = useRef<string>("");
  const partRef = useRef<LivePart>(1);
  const floorRef = useRef<Floor>("examiner");
  /** The answer is open (activityStart sent): the microphone goes to the examiner. */
  const answerOpen = useRef(false);
  /** The microphone on the student's turn before they start (sent when they do). */
  const heldMic = useRef<string[]>([]);
  const speechRef = useRef<SpeechStart | null>(null);
  const part2Step = useRef<"intro" | "prep_over" | null>(null);
  /**
   * Which stage each examiner turn belongs to: goToPart moves `partStage` on, and a turn begun before
   * that (a question still being asked as Part 1 ends) mustn't drive the next part when it completes.
   */
  const partStage = useRef(0);
  const turnStage = useRef<number | null>(null);
  const ending = useRef(false);
  const finished = useRef(false);
  /** False once the page is left: a start still on its way must not open a session in the background. */
  const mounted = useRef(true);
  const streaming = useRef(false);
  const examinerTurn = useRef("");
  const lastQuestion = useRef("");
  /** The questions asked in this part (Parts 1 and 3), for the examiner's [ASKED IN PART …] note. */
  const asked = useRef<string[]>([]);
  const studentTurn = useRef("");
  const answers = useRef<(LiveAnswer & { event: { audio_path?: string } })[]>([]);
  const log = useRef<TranscriptLog | null>(null);
  const recorder = useRef<{ rec: MediaRecorder; chunks: Blob[]; started: number; part: LivePart; question: string } | null>(null);
  const micCtx = useRef<AudioContext | null>(null);
  const playCtx = useRef<AudioContext | null>(null);
  /** Plays the examiner's voice (see `play`): a media element, so phones use the loudspeaker. */
  const speaker = useRef<HTMLAudioElement | null>(null);
  const playAt = useRef(0);
  /** When the conversation started (for the timer) and the token for a stop sent as the page closes. */
  const liveSince = useRef<number | null>(null);
  const accessToken = useRef("");
  const stopped = useRef<Promise<ExaminerLiveStopResponse | null> | null>(null);
  const [elapsed, setElapsed] = useState(0);
  /** When the test stops, in seconds from the start: 12 minutes, or less when the token runs out sooner. */
  const endAt = useRef<number>(LIVE_PLAN.end);
  /** The plan's steps already taken (each happens once). */
  const planDone = useRef(new Set<string>());
  /** Parts 1 and 3: seconds left to start answering (null: not waiting). */
  const [waitLeft, setWaitLeft] = useState<number | null>(null);
  const [answering, setAnswering] = useState(false);
  const answerWait = useRef<ReturnType<typeof setInterval> | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  /** The test is closing (the examiner's goodbye): no more buttons. */
  const [closing, setClosing] = useState(false);
  const outLevel = useRef<AnalyserNode | null>(null);
  /** When the examiner's current turn started playing (for the word highlight); `closed` once the turn is complete. */
  const turnAudio = useRef<{ start: number; closed: boolean } | null>(null);
  const micLevel = useRef<AnalyserNode | null>(null);
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const expiry = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setFloorBoth = (f: Floor) => {
    floorRef.current = f;
    setFloor(f);
  };

  // ── Cleanup ─────────────────────────────────────────────────────────────────────────────
  const teardown = useCallback(() => {
    streaming.current = false;
    if (timer.current) clearInterval(timer.current);
    if (expiry.current) clearTimeout(expiry.current);
    if (answerWait.current) clearInterval(answerWait.current);
    answerWait.current = null;
    if (ws.current && ws.current.readyState <= WebSocket.OPEN) {
      ws.current.onclose = null;
      ws.current.close();
    }
    ws.current = null;
    for (const s of sources.current) s.stop();
    sources.current = [];
    void micCtx.current?.close();
    void playCtx.current?.close();
    micCtx.current = null;
    playCtx.current = null;
    if (speaker.current) {
      speaker.current.pause();
      speaker.current.srcObject = null;
      speaker.current = null;
    }
    setAudioSession("auto");
    outLevel.current = null;
    micLevel.current = null;
  }, []);

  useEffect(
    () => () => {
      teardown();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [teardown],
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The test is over without a result: let go of the microphone now (the browser's mic light goes off).
  useEffect(() => {
    if (stage === "stopped" || stage === "error") stream.current?.getTracks().forEach((t) => t.stop());
  }, [stage]);

  // ── Recording answers ─────────────────────────────────────────────────────────────────────
  const startAnswer = useCallback((p: LivePart, question: string) => {
    if (recorder.current || !stream.current) return;
    const type = pickRecorderType((t) => MediaRecorder.isTypeSupported(t));
    const rec = type ? new MediaRecorder(stream.current, { mimeType: type }) : new MediaRecorder(stream.current);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.start(1000);
    studentTurn.current = "";
    recorder.current = { rec, chunks, started: Date.now(), part: p, question };
  }, []);

  /** Stops the answer being recorded and keeps it (if it's more than a breath and not `discard`ed). */
  const endAnswer = useCallback((discard = false): Promise<void> => {
    const r = recorder.current;
    if (!r) return Promise.resolve();
    recorder.current = null;
    return new Promise((resolve) => {
      r.rec.onstop = () => {
        const seconds = (Date.now() - r.started) / 1000;
        if (!discard && seconds >= 1.5 && r.chunks.length) {
          const recorderType = r.rec.mimeType || null;
          const event = log.current!.student(r.part, studentTurn.current);
          answers.current.push({
            part: r.part,
            question: r.question,
            text: studentTurn.current,
            seconds,
            blob: new Blob(r.chunks, { type: recorderType ?? "audio/webm" }),
            recorderType,
            event,
          });
          if (r.part !== 2) setAnswered((a) => ({ ...a, [r.part]: answers.current.filter((x) => x.part === r.part).length }));
        }
        studentTurn.current = "";
        resolve();
      };
      if (r.rec.state !== "inactive") r.rec.stop();
      else r.rec.onstop?.(new Event("stop"));
    });
  }, []);

  const send = (text: string) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(text);
  };

  // ── Answering (Parts 1 and 3) ─────────────────────────────────────────────────────────────
  const stopWaiting = useCallback(() => {
    if (answerWait.current) clearInterval(answerWait.current);
    answerWait.current = null;
    setWaitLeft(null);
    setAnswering(false);
  }, []);
  /** The answer starts: the examiner hears it from here, the held start included. */
  const openAnswer = useCallback(() => {
    if (answerOpen.current) return;
    answerOpen.current = true;
    send(activityStartMessage());
    for (const c of heldMic.current) send(audioMessage(c));
    heldMic.current = [];
  }, []);
  /** The answer ends: the examiner replies to it. */
  const closeAnswer = useCallback(() => {
    heldMic.current = [];
    if (!answerOpen.current) return;
    answerOpen.current = false;
    send(activityEndMessage());
  }, []);

  // ── Parts ─────────────────────────────────────────────────────────────────────────────────
  const goToPart = useCallback(
    async (next: 2 | 3 | "end") => {
      stopWaiting();
      closeAnswer();
      await endAnswer();
      partStage.current += 1;
      if (next === "end") {
        ending.current = true;
        setClosing(true);
        streaming.current = false;
        setFloorBoth("examiner");
        send(controlMessage(LIVE_CONTROL.end));
        return;
      }
      partRef.current = next;
      asked.current = [];
      setPart(next);
      log.current!.part(next);
      setFloorBoth("examiner");
      if (next === 2) {
        streaming.current = false; // Part 2: the examiner mustn't hear (and answer) the long turn
        part2Step.current = "intro";
        send(controlMessage(LIVE_CONTROL.part2));
      } else {
        streaming.current = true;
        send(controlMessage(LIVE_CONTROL.part3));
      }
    },
    [closeAnswer, endAnswer, stopWaiting],
  );

  /**
   * The student's turn is over: "answered" (a long pause, "Next question", the time limit) keeps
   * the recording and the examiner replies to the answer; "skipped" (no answer in time, "Skip
   * question") drops it and the examiner moves on. After the last answer of a part, the next part.
   */
  const answerDone = useCallback(
    (how: "answered" | "skipped") => {
      if (floorRef.current !== "student") return;
      stopWaiting();
      setFloorBoth("examiner");
      // "Next question" before the voice was picked up (a quiet voice): the examiner still gets it.
      if (how === "answered" && heldMic.current.length) openAnswer();
      if (answerOpen.current) closeAnswer();
      else {
        heldMic.current = [];
        send(controlMessage(LIVE_CONTROL.noAnswer));
      }
      void endAnswer(how === "skipped").then(() => {
        const p = partRef.current;
        if ((p === 1 || p === 3) && answers.current.filter((a) => a.part === p).length >= LIVE_ANSWERS.max) void goToPart(p === 1 ? 2 : "end");
      });
    },
    [closeAnswer, endAnswer, goToPart, openAnswer, stopWaiting],
  );

  /**
   * After each question: ANSWER_WAIT_SECONDS to start answering, counted from when the examiner
   * has finished speaking. Answering is a voice on the microphone (SpeechStart, above the room's
   * steady noise). Then the answer runs until ANSWER_SILENCE_END_SECONDS of silence, "Next
   * question" or ANSWER_MAX_SECONDS. No answer in time: skipped.
   */
  const waitForAnswer = useCallback(() => {
    stopWaiting();
    closeAnswer();
    const speech = new SpeechStart();
    speechRef.current = speech;
    let until = Date.now() + ANSWER_WAIT_SECONDS * 1000;
    let startedAt: number | null = null;
    setWaitLeft(ANSWER_WAIT_SECONDS);
    answerWait.current = setInterval(() => {
      const now = Date.now();
      const ctx = playCtx.current;
      if (startedAt == null && ctx && playAt.current > ctx.currentTime) {
        // The question is still being read out: the clock hasn't started (and its echo isn't an answer).
        until = now + ANSWER_WAIT_SECONDS * 1000;
        setWaitLeft(ANSWER_WAIT_SECONDS);
        return;
      }
      const a = micLevel.current;
      if (a) {
        const buf = new Float32Array(a.fftSize);
        a.getFloatTimeDomainData(buf);
        speech.feed(levelFromSamples(buf), now);
      }
      if (speech.heard) {
        if (startedAt == null) {
          startedAt = now;
          openAnswer();
          setWaitLeft(null);
          setAnswering(true);
        }
        if (speech.silentFor(now) >= ANSWER_SILENCE_END_SECONDS * 1000 || now - startedAt >= ANSWER_MAX_SECONDS * 1000) answerDone("answered");
        return;
      }
      const left = Math.max(0, Math.ceil((until - now) / 1000));
      setWaitLeft(left);
      if (left === 0) answerDone("skipped");
    }, 100);
  }, [answerDone, closeAnswer, openAnswer, stopWaiting]);

  const clockDone = useRef<(() => void) | null>(null);
  /** Ends the running clock now, as if it had reached zero ("I'm ready"). */
  const endClock = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    const done = clockDone.current;
    clockDone.current = null;
    done?.();
  }, []);
  const countdown = useCallback(
    (seconds: number, onDone: () => void) => {
      if (timer.current) clearInterval(timer.current);
      const end = Date.now() + seconds * 1000;
      clockDone.current = onDone;
      setClock(seconds);
      timer.current = setInterval(() => {
        const left = Math.max(0, Math.round((end - Date.now()) / 1000));
        setClock(left);
        if (left === 0) endClock();
      }, 250);
    },
    [endClock],
  );

  const endLongTurn = useCallback(async () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    clockDone.current = null;
    await goToPart(3);
  }, [goToPart]);

  // ── The end: upload, save the transcript, score ────────────────────────────────────────────
  /** Ends the paid part at once: the server stamps the end time and keeps the voice credits by time. */
  const stopLive = useCallback((reason: EndReason): Promise<ExaminerLiveStopResponse | null> => {
    if (stopped.current) return stopped.current;
    const start = live.current;
    if (!start) return Promise.resolve(null);
    stopped.current = invokeFunction<ExaminerLiveStopResponse>(createClient(), "examiner-live", {
      body: { action: "stop", session_id: sessionId.current, reservation_id: start.reservation_id, reason },
    }).then((r) => {
      if (r.error) console.error("examiner-live stop failed", r.error.code);
      return r.data;
    });
    return stopped.current;
  }, []);

  const finish = useCallback(
    async (reason: EndReason) => {
      if (finished.current) return;
      finished.current = true;
      const stopping = stopLive(reason);
      await endAnswer();
      teardown();
      const start = live.current;
      if (!start || !log.current) return;
      setStage("saving");
      setProgress("Saving your answers…");
      const supabase = createClient();
      try {
        const { data } = await supabase.auth.getSession();
        const { url, publishableKey } = getSupabaseEnv();
        const all = answers.current;
        for (let i = 0; i < all.length; i++) {
          const a = all[i]!;
          setProgress(`Uploading your answers (${i + 1} of ${all.length})…`);
          const { contentType, ext } = uploadTypeFor(a.recorderType);
          const path = liveAnswerPath(userId, sessionId.current, a.part, i + 1, ext, crypto.randomUUID().slice(0, 8));
          await uploadWithRetry({ url, publishableKey, accessToken: data.session?.access_token ?? "", bucket: "speaking-audio", path, blob: a.blob, contentType });
          all[i] = { ...a, audioPath: path };
          log.current.attachRecording(a.event, path);
        }
      } catch {
        // Recordings that didn't upload can't be scored; the transcript is still saved below.
      }
      const events = log.current.end(reason);
      const charged = await stopping; // the transcript is saved only after the stop
      const done = await invokeFunction<ExaminerLiveFinishResponse>(supabase, "examiner-live", {
        body: { action: "finish", session_id: sessionId.current, reservation_id: start.reservation_id, events },
      });
      if (done.error) console.error("examiner-live finish failed", done.error.code);

      const p1 = partAnswers(answers.current, 1);
      const p2 = answers.current.find((a) => a.part === 2 && a.audioPath);
      const p3 = partAnswers(answers.current, 3);
      if (p1.length < LIVE_ANSWERS.min || !p2 || p3.length < LIVE_ANSWERS.min) {
        setStage("stopped");
        setMessage(
          reason === "connection_lost" || reason === "expired"
            ? `The connection to the examiner was lost, so the test stopped early.${charged?.refunded ? " The voice examiner's credits were given back." : ""} Nothing was scored.`
            : `The test ended before every part was answered, so it can't be scored.${charged ? ` The voice examiner used ${charged.credits_charged} credits.` : ""} Start a new test when you're ready.`,
        );
        return;
      }

      setStage("scoring");
      const parts = [
        { part: 1 as const, topic_id: start.topics.part1_topic_id, answers: p1 },
        { part: 2 as const, topic_id: start.topics.part2.topic_id, audio_path: p2.audioPath!, duration_sec: Math.min(1800, Math.max(1, Math.round(p2.seconds))) },
        { part: 3 as const, topic_id: start.topics.part3_topic_id, answers: p3 },
      ];
      // The three parts are scored together: one that fails (tried twice on a server error) doesn't
      // hold up the others, and the results show what was scored.
      setProgress("Scoring your test…");
      const scoreOne = async (p: (typeof parts)[number]) => {
        for (let attempt = 0; attempt < 2; attempt++) {
          const scored = await run(() => scoreSpeaking(createClient(), { session_id: sessionId.current, ...p } as Parameters<typeof scoreSpeaking>[1]));
          if (scored.data) return null;
          if (scored.error.code !== "internal" || attempt === 1) return scored.error.message;
        }
        return null;
      };
      const failed = (await Promise.all(parts.map(scoreOne))).flatMap((error, i) => (error ? [{ part: parts[i]!.part, error }] : []));
      if (failed.length === parts.length) {
        setStage("stopped");
        setMessage(`Your test couldn't be scored: ${failed[0]!.error}`);
        return;
      }
      track("test_finished", { module: "speaking", band: null });
      router.push(speakingSessionPath(sessionId.current) + (failed.length ? `?unscored=${failed.map((f) => f.part).join(",")}` : ""));
    },
    [endAnswer, teardown, userId, run, router, setStage, stopLive],
  );

  // The timer while the conversation runs.
  useEffect(() => {
    if (stage !== "live") return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - (liveSince.current ?? Date.now())) / 1000)), 1000);
    return () => clearInterval(t);
  }, [stage]);

  // The 12-minute plan: Part 1 → Part 2 at 4 minutes, Part 3 closes 30 s before the end, then the
  // test stops. A part moves on once the examiner has finished speaking (not over a question).
  useEffect(() => {
    if (stage !== "live" || ending.current) return;
    const step = livePlanStep(elapsed, part, endAt.current);
    if (step === "none" || planDone.current.has(step)) return;
    if (step === "stop") {
      planDone.current.add(step);
      void finish("completed");
      return;
    }
    if (floorRef.current !== "student") return; // wait for the examiner's turn to end
    planDone.current.add(step);
    void goToPart(step === "part2" ? 2 : "end");
  }, [elapsed, part, floor, stage, finish, goToPart]);

  /**
   * Stops the paid part as the student leaves: a keepalive request, so it still goes out while the
   * page is closing or changing, and they pay only for the time used.
   */
  const stopOnLeave = useCallback(() => {
    const start = live.current;
    if (!start || stopped.current || !accessToken.current) return;
    stopped.current = Promise.resolve(null);
    const { url, publishableKey } = getSupabaseEnv();
    void fetch(`${url}/functions/v1/examiner-live`, {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json", apikey: publishableKey, authorization: `Bearer ${accessToken.current}`, "x-region": PINNED_FUNCTION_REGION },
      body: JSON.stringify({ action: "stop", session_id: sessionId.current, reservation_id: start.reservation_id, reason: "student_ended" }),
    });
  }, []);

  // Leaving mid-test: the app asks first ("Leave the test?" for its own links, the browser's prompt
  // for closing or reloading the tab); if they leave anyway, the session stops.
  useLeaveGuard(stage === "live", {
    description: "The test ends now and can't be scored. You pay only for the minutes you've used.",
    onLeave: stopOnLeave,
  });
  useEffect(() => {
    if (stage !== "live") return;
    window.addEventListener("pagehide", stopOnLeave);
    return () => window.removeEventListener("pagehide", stopOnLeave);
  }, [stage, stopOnLeave]);

  // Leaving for another page of the app mid-test: stop the paid part too.
  useEffect(
    () => () => {
      if (live.current && !finished.current) void stopLive("student_ended");
    },
    [stopLive],
  );

  // ── Audio in and out ──────────────────────────────────────────────────────────────────────
  /**
   * Sends the examiner's voice to the loudspeaker. While the microphone is open, phones treat the
   * page like a phone call, and sound played straight from the audio engine (ctx.destination)
   * comes out of the ear speaker. Sound from a media element plays like a video, from the
   * loudspeaker (or headphones, when plugged in). If the element can't play, fall back to the
   * audio engine so the voice is still heard.
   */
  const connectSpeaker = useCallback((ctx: AudioContext, from: AudioNode) => {
    const out = ctx.createMediaStreamDestination();
    from.connect(out);
    const el = new Audio();
    el.autoplay = true;
    el.setAttribute("playsinline", "");
    el.srcObject = out.stream;
    speaker.current = el;
    el.play().catch(() => {
      from.disconnect(out);
      from.connect(ctx.destination);
    });
  }, []);

  const play = useCallback((chunk: string) => {
    const ctx = playCtx.current;
    if (!ctx) return;
    const samples = pcm16ToFloat32(chunk);
    if (!samples.length) return;
    const buffer = ctx.createBuffer(1, samples.length, VOICE_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (!outLevel.current) {
      outLevel.current = ctx.createAnalyser();
      outLevel.current.fftSize = 512;
      connectSpeaker(ctx, outLevel.current);
    }
    src.connect(outLevel.current);
    const at = Math.max(ctx.currentTime, playAt.current);
    src.start(at);
    playAt.current = at + buffer.duration;
    sources.current.push(src);
    src.onended = () => {
      sources.current = sources.current.filter((s) => s !== src);
    };
  }, [connectSpeaker]);

  const startMic = useCallback((s: MediaStream) => {
    const ctx = new AudioContext();
    micCtx.current = ctx;
    const source = ctx.createMediaStreamSource(s);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      if (!streaming.current || ws.current?.readyState !== WebSocket.OPEN) return;
      const out = playCtx.current;
      const what = micChunk(floorRef.current, !!out && playAt.current > out.currentTime, answerOpen.current);
      if (what === "drop") return;
      const pcm = toPcm16(e.inputBuffer.getChannelData(0), ctx.sampleRate);
      const chunk = bytesToBase64(new Uint8Array(pcm.buffer));
      if (what === "send") return void ws.current.send(audioMessage(chunk));
      heldMic.current.push(chunk);
      const most = Math.ceil((MIC_HOLD_SECONDS * ctx.sampleRate) / e.inputBuffer.length);
      if (heldMic.current.length > most) heldMic.current.splice(0, heldMic.current.length - most);
    };
    source.connect(node);
    node.connect(ctx.destination);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    micLevel.current = analyser;
  }, []);

  /** How much of the examiner's current turn has been heard so far (0..1), for the word highlight. */
  const spokenFraction = useCallback(() => {
    const ctx = playCtx.current;
    const t = turnAudio.current;
    if (!ctx || !t) return 1;
    const total = playAt.current - t.start;
    if (total <= 0) return 1;
    return Math.min(1, Math.max(0, (ctx.currentTime - t.start) / total));
  }, []);

  /** The loudness now (0..1): the examiner's voice while it plays, otherwise the student's microphone. */
  const voiceLevel = useCallback(() => {
    const ctx = playCtx.current;
    const a = ctx && playAt.current > ctx.currentTime ? outLevel.current : micLevel.current;
    if (!a) return 0;
    const buf = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(buf);
    return levelFromSamples(buf);
  }, []);

  // ── The socket ────────────────────────────────────────────────────────────────────────────
  const onServer = useCallback(
    (raw: string) => {
      const m = parseServerMessage(raw);
      if (m.setupComplete) {
        log.current!.part(1);
        streaming.current = true;
        liveSince.current = Date.now();
        // Stop a few seconds before the token expires (an expired session counts as broken off).
        const tokenLeft = Math.floor((Date.parse(live.current?.expires_at ?? "") - Date.now()) / 1000) - 3;
        endAt.current = Number.isFinite(tokenLeft) ? Math.max(0, Math.min(LIVE_PLAN.end, tokenLeft)) : LIVE_PLAN.end;
        setStage("live");
        send(controlMessage(LIVE_CONTROL.part1));
        return;
      }
      if ((m.audio.length || m.examinerText) && turnStage.current == null) turnStage.current = partStage.current;
      if (m.audio.length) {
        // The examiner starts talking: the student's answer (Parts 1 and 3) is over.
        if (floorRef.current === "student") {
          stopWaiting();
          answerOpen.current = false;
          heldMic.current = [];
          void endAnswer().then(() => {
            const p = partRef.current;
            if ((p === 1 || p === 3) && answers.current.filter((a) => a.part === p).length >= LIVE_ANSWERS.max) void goToPart(p === 1 ? 2 : "end");
          });
          setFloorBoth("examiner");
        }
        const ctx = playCtx.current;
        if (ctx && (!turnAudio.current || turnAudio.current.closed)) turnAudio.current = { start: Math.max(ctx.currentTime, playAt.current), closed: false };
        for (const c of m.audio) play(c);
      }
      if (m.interrupted) {
        for (const s of sources.current) s.stop();
        sources.current = [];
        playAt.current = 0;
        turnAudio.current = null;
      }
      if (m.examinerText) {
        examinerTurn.current += m.examinerText;
        const said = examinerTurn.current; // read now: the ref is reset when the turn completes
        setCaption((c) => ({ ...c, examiner: said }));
      }
      if (m.studentText) {
        // Their words were transcribed: they're answering, whatever the level said.
        if (floorRef.current === "student") speechRef.current?.hear(Date.now());
        studentTurn.current += m.studentText;
        const heard = studentTurn.current;
        setCaption((c) => ({ ...c, student: heard }));
      }
      if (m.turnComplete) {
        const said = examinerTurn.current.trim();
        log.current!.examiner(partRef.current, said);
        examinerTurn.current = "";
        if (turnAudio.current) turnAudio.current.closed = true;
        const stale = (turnStage.current ?? partStage.current) !== partStage.current;
        turnStage.current = null;
        // A turn from before the part changed (or the test began to end): nothing more to do.
        if (stale) return;
        if (said) lastQuestion.current = said;
        if (ending.current) return void finish("completed");
        // The examiner closed the test by itself (after Part 3's last question): no more answers.
        if (partRef.current === 3 && isClosingLine(said)) {
          ending.current = true;
          setClosing(true);
          return void finish("completed");
        }
        const p = partRef.current;
        if (p === 2) {
          if (part2Step.current === "intro") {
            part2Step.current = "prep_over";
            setFloorBoth("prep");
            countdown(PREP_SECONDS, () => {
              setFloorBoth("examiner");
              send(controlMessage(LIVE_CONTROL.prepOver));
            });
          } else if (part2Step.current === "prep_over") {
            part2Step.current = null;
            setFloorBoth("long_turn");
            startAnswer(2, lastQuestion.current);
            countdown(LONG_TURN_SECONDS, () => void endLongTurn());
          }
          return;
        }
        // Before the answer: what has been asked in this part (the examiner's own memory of the
        // earliest turns is dropped as the context is compressed).
        if (said) asked.current.push(said);
        if (asked.current.length) send(contextMessage(askedNote(p, asked.current)));
        setFloorBoth("student");
        setCaption((c) => ({ ...c, student: "" }));
        startAnswer(p, lastQuestion.current);
        waitForAnswer();
      }
    },
    [countdown, endAnswer, endLongTurn, finish, goToPart, play, setStage, startAnswer, stopWaiting, waitForAnswer],
  );

  // Who's speaking: the examiner while its audio is queued.
  useEffect(() => {
    if (stage !== "live") return;
    const t = setInterval(() => setTalking(!!playCtx.current && playAt.current > playCtx.current.currentTime), 150);
    return () => clearInterval(t);
  }, [stage]);

  /** "Start the test": ask the browser for the microphone (it only prompts if not allowed yet), then connect. */
  const [asking, setAsking] = useState(false);
  const [micIssue, setMicIssue] = useState<MicProblem>("other");
  // "The voice examiner costs more" before starting, unless the student chose not to see it again.
  const [costAsk, setCostAsk] = useState(false);
  const [costHide, setCostHide] = useState(false);
  function onStart() {
    let hidden = false;
    try {
      hidden = localStorage.getItem(COST_NOTE_KEY) === "1";
    } catch {}
    if (hidden) void startTest();
    else setCostAsk(true);
  }
  function confirmStart() {
    if (costHide) {
      try {
        localStorage.setItem(COST_NOTE_KEY, "1");
      } catch {}
    }
    setCostAsk(false);
    void startTest();
  }
  async function startTest() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMicIssue(window.isSecureContext ? "unsupported" : "insecure");
      setStage("mic");
      return;
    }
    setAsking(true);
    try {
      // iPhone: a "play and record" session uses the loudspeaker; set before the microphone opens.
      setAudioSession("play-and-record");
      // Echo cancellation keeps the examiner's voice (now from the loudspeaker) out of the
      // microphone; gain control evens out a quiet or distant voice.
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      void begin(s);
    } catch (err) {
      setAudioSession("auto");
      setMicIssue(micProblem(err)); // blocked, no microphone, busy…: MicCheck shows why and how to fix it
      setStage("mic");
    } finally {
      setAsking(false);
    }
  }

  async function begin(s: MediaStream) {
    stream.current = s;
    setStage("connecting");
    const supabase = createClient();
    const id = crypto.randomUUID();
    sessionId.current = id;
    const { error } = await supabase.from("speaking_sessions").insert({ id, user_id: userId, mode: "full_test" });
    if (!mounted.current) return; // left during "Connecting…": nothing was started, nothing is charged
    if (error) {
      setStage("error");
      return setMessage(`We couldn't start your test (${error.message}). Try again.`);
    }
    track("test_started", { module: "speaking" });
    const started = await run(() => invokeFunction<ExaminerLiveStartResponse>(supabase, "examiner-live", { body: { action: "start", session_id: id } }));
    if (!mounted.current) {
      // Left while the examiner was being set up: never connect, and give the held credits back
      // (a session that broke off before it began is refunded in full).
      if (started.data) {
        live.current = started.data;
        void stopLive("connection_lost");
      }
      return;
    }
    if (!started.data) {
      setStage("error");
      return setMessage(`The voice examiner couldn't start: ${started.error.message}`);
    }
    live.current = started.data;
    setExtra(started.data.extra);
    void supabase.auth.getSession().then(({ data }) => {
      accessToken.current = data.session?.access_token ?? "";
    });
    setCard(started.data.topics.part2);
    log.current = new TranscriptLog(Date.now());
    playCtx.current = new AudioContext();
    startMic(s);
    expiry.current = setTimeout(() => void finish("expired"), Math.max(0, Date.parse(started.data.expires_at) - Date.now()));

    const socket = new WebSocket(liveSocketUrl(started.data.token, wsHost));
    ws.current = socket;
    socket.onopen = () => socket.send(setupMessage(started.data!.model));
    socket.onmessage = async (e) => onServer(typeof e.data === "string" ? e.data : await (e.data as Blob).text());
    socket.onerror = () => void finish("connection_lost");
    socket.onclose = () => void finish("connection_lost");
  }

  // ── Screens ───────────────────────────────────────────────────────────────────────────────
  if (stage === "intro") {
    // Monthly live minutes (null: unknown, the server still checks on start).
    const left = usage ? liveSecondsLeft(usage) : null;
    const outOfMinutes = left != null && left < LIVE_MIN_START_SECONDS;
    // Out of included minutes: extra minutes paid with credits, unless they're turned off.
    const extraMode = outOfMinutes && usage?.extra_available === true;
    const resets = usage ? new Date(usage.resets_at).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : "";
    return (
      <LiveHero testId="live-intro">
        <div className="flex flex-col items-center gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="text-h2 sm:whitespace-nowrap">{LIVE_TITLE}</h1>
            <p className="text-muted-foreground">{LIVE_SUBTITLE}</p>
            <p className="text-sm text-muted-foreground" data-testid="live-rules">
              The test takes {LIVE_SESSION_MINUTES} minutes. Answer each question within {ANSWER_WAIT_SECONDS} seconds, or the examiner moves on.
            </p>
          </div>
          <div className="flex flex-col items-center gap-2">
            <Button size="lg" onClick={onStart} disabled={asking || (outOfMinutes && !extraMode)}>
              <Mic /> {asking ? "Allow the microphone…" : "Start the test"}
              {/* About a full test: the voice examiner by time plus scoring. */}
              {!asking && <CreditTag credits={liveVoiceCredits(LIVE_TYPICAL_TEST_MINUTES * 60, extraMode) + (credits ?? 0)} approx />}
            </Button>
            {usage && (
              <span
                className={cn("text-sm", outOfMinutes ? "font-medium text-foreground" : "text-muted-foreground")}
                data-testid="live-minutes"
                data-left={Math.floor((left ?? 0) / 60)}
                data-extra={extraMode || undefined}
              >
                {extraMode
                  ? `You've used this month's ${usage.limit_minutes} included live minutes (they come back on ${resets}). You can keep practising with extra minutes, paid with your credits.`
                  : outOfMinutes
                  ? `You've used this month's ${usage.limit_minutes} live minutes. They come back on ${resets}.`
                  : `${Math.floor(left! / 60)} of ${usage.limit_minutes} live minutes left this month${
                      left! < LIVE_SESSION_MINUTES * 60 ? `, so this test can run for up to ${Math.floor(left! / 60)} minutes` : ""
                    }`}
              </span>
            )}
            <p className="text-xs font-medium text-destructive" data-testid="live-cost-note">
              {COST_NOTE}
            </p>
          </div>
        </div>
        <Dialog open={costAsk} onOpenChange={setCostAsk}>
          <DialogContent data-testid="live-cost-dialog">
            <DialogHeader>
              <DialogTitle>Start the voice examiner?</DialogTitle>
              <DialogDescription className="font-medium text-destructive">{COST_NOTE}</DialogDescription>
            </DialogHeader>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={costHide} onChange={(e) => setCostHide(e.target.checked)} className="size-4 accent-primary" />
              Don&apos;t show this again
            </label>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Not now</DialogClose>
              <Button onClick={confirmStart}>Start now</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </LiveHero>
    );
  }
  if (stage === "mic") {
    return (
      <LiveHero testId="live-mic">
        <MicCheck compact initialProblem={micIssue} onReady={(s) => void begin(s)} />
      </LiveHero>
    );
  }
  if (stage === "connecting") return <Status text="Connecting to your examiner…" />;
  if (stage === "saving" || stage === "scoring") return <Status text={progress ?? "Scoring…"} />;
  if (stage === "stopped" || stage === "error") {
    return (
      <section role="alert" className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 text-center" data-testid="live-stopped">
        <p className="text-lg">{message}</p>
        <Button size="lg" onClick={() => window.location.reload()}>
          Start a new test
        </Button>
      </section>
    );
  }

  const canMoveOn = (part === 1 || part === 3) && answered[part] >= LIVE_ANSWERS.min && floor !== "examiner" && !closing;
  const side = part === 2 && !!card;
  const timeLeft = Math.max(0, endAt.current - elapsed);
  const status =
    floor === "prep" ? "Prepare your talk" : floor === "long_turn" ? "Your turn: talk about the topic" : talking ? "The examiner is speaking" : floor === "student" ? "Your turn to answer" : "Listening…";
  const panel = (
    <>
      <div className={cn("flex flex-col gap-1", side ? "items-center sm:items-start" : "items-center")} aria-live="polite">
        <p className="text-sm text-muted-foreground" data-testid="live-floor">
          {status}
        </p>
        {(floor === "prep" || floor === "long_turn") && <span className="text-2xl font-semibold tabular-nums">{mmss(clock)}</span>}
        {floor === "student" && waitLeft != null && !closing && (
          <span className="text-sm font-medium tabular-nums text-foreground" data-testid="live-answer-wait">
            Start answering · {waitLeft}s
          </span>
        )}
        {floor === "student" && answering && !closing && (
          <span className="text-sm text-muted-foreground" data-testid="live-answering">
            Take your time. Press Next question when you&apos;ve finished.
          </span>
        )}
      </div>

      {part === 2 && card && (
        <div className="w-full max-w-md rounded-2xl bg-secondary/50 p-4 text-left" data-testid="live-card">
          <p className="font-medium">{card.title}</p>
          <p className="mt-2 text-sm text-muted-foreground">You should say:</p>
          <ul className="list-disc pl-5 text-sm">
            {card.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {!closing && (
        <div className={cn("flex flex-wrap gap-2", side ? "justify-center sm:justify-start" : "justify-center")}>
          {floor === "prep" && (
            <Button variant="outline" onClick={endClock}>
              I&apos;m ready
            </Button>
          )}
          {floor === "long_turn" && <Button onClick={() => void endLongTurn()}>I&apos;ve finished</Button>}
          {floor === "student" && (
            <>
              <Button variant="outline" onClick={() => answerDone("skipped")}>
                Skip question
              </Button>
              <Button onClick={() => answerDone("answered")}>Next question</Button>
            </>
          )}
          {canMoveOn && (
            <Button variant="outline" onClick={() => void goToPart(part === 1 ? 2 : "end")}>
              {part === 1 ? "Move on to Part 2" : "Finish the test"}
            </Button>
          )}
        </div>
      )}

      <div className="flex min-h-16 w-full flex-col gap-2" data-testid="live-captions">
        {caption.examiner && <SpokenCaption text={caption.examiner} progress={spokenFraction} />}
        {caption.student && <p className="text-sm text-muted-foreground">You: {caption.student}</p>}
      </div>
    </>
  );
  return (
    <section
      className={cn(
        "mx-auto -mt-4 flex w-full flex-1 flex-col items-center gap-4 text-center transition-[max-width] duration-700 sm:-mt-8",
        side ? "max-w-4xl" : "max-w-2xl",
      )}
      data-testid="live-test"
      data-part={part}
      data-floor={floor}
    >
      <div className="flex w-full items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* The three parts in a row: the current one dark, the others light. */}
          <ol className="flex items-center gap-1.5" aria-label="Parts of the test" data-testid="live-parts">
            {([1, 2, 3] as const).map((n) => (
              <li
                key={n}
                aria-current={n === part ? "step" : undefined}
                className={cn(
                  "rounded-full px-3 py-1 font-medium transition-colors duration-500",
                  n === part ? "bg-foreground text-background" : "bg-secondary text-muted-foreground",
                )}
              >
                Part {n}
              </li>
            ))}
          </ol>
          {part !== 2 && <span className="text-muted-foreground">{answered[part]} answered</span>}
        </div>
        <div className="flex items-center gap-3">
          <span
            className={cn("rounded-full px-3 py-1 text-base font-semibold tabular-nums", timeLeft <= 60 ? "bg-destructive/15 text-destructive" : "bg-secondary")}
            data-testid="live-timer"
            data-left={timeLeft}
            aria-label={`${mmss(timeLeft)} left in the test`}
          >
            {mmss(timeLeft)} left
          </span>
          <Button variant="ghost" size="sm" onClick={() => setConfirmEnd(true)}>
            <PhoneOff /> End test
          </Button>
        </div>
      </div>

      <Dialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End the test now?</DialogTitle>
            <DialogDescription>
              You&apos;ve used {mmss(elapsed)} of the voice examiner: {liveVoiceCredits(elapsed, extra)} credits. A test that isn&apos;t finished can&apos;t be scored, so you
              won&apos;t get a band for it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Keep going</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmEnd(false);
                void finish("student_ended");
              }}
            >
              End test
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Part 2: the orb slides to the left and the cue card, clock and "I've finished" sit beside it. */}
      <div
        className={cn(
          "grid w-full grid-cols-1 items-start gap-4 transition-[grid-template-columns,gap] duration-700 ease-out",
          side ? "sm:grid-cols-[0.55fr_1fr] sm:gap-8" : "sm:grid-cols-[1fr_0fr] sm:gap-0",
        )}
      >
        <div className={cn("flex justify-center", side ? "-my-2 sm:mt-10" : "-mt-2")}>
          <LiveOrb level={voiceLevel} speaking={talking} className={side ? "size-24 sm:size-48" : undefined} />
        </div>
        <div className="min-w-0 overflow-hidden">{side && <div className="flex flex-col items-center gap-4 sm:items-start sm:text-left">{panel}</div>}</div>
      </div>
      {!side && panel}
    </section>
  );
}

/** The examiner's words, lit up as they're spoken: heard words dark, the current one on a green pill, the rest faint. */
function SpokenCaption({ text, progress }: { text: string; progress: () => number }) {
  const words = text.split(/\s+/).filter(Boolean);
  const [spoken, setSpoken] = useState(words.length);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setSpoken(Math.round(progress() * words.length));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [progress, words.length]);
  const done = spoken >= words.length;
  return (
    <p className="text-lg leading-relaxed" aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden>
          <span
            className={
              !done && i === spoken - 1 ? "rounded-md bg-primary/30 px-0.5 text-foreground transition-colors" : i < spoken ? "text-foreground transition-colors" : "text-foreground/30 transition-colors"
            }
          >
            {w}
          </span>{" "}
        </span>
      ))}
    </p>
  );
}

/** The calm centred screen (start, microphone): the content in the middle of the page on a soft green glow. */
export function LiveHero({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-13rem)] w-full max-w-3xl flex-col items-center justify-center gap-5 relative isolate rounded-3xl bg-card p-6 pt-16 pb-0 text-center sm:min-h-[calc(100dvh-15rem)] sm:p-10 sm:pt-16 sm:pb-0" data-testid={testId}>
      {/* A soft green glow behind the title (blurred, slowly breathing), on the white page. */}
      <style>{`@keyframes live-glow { 0%,100% { transform: translate(-50%, -50%) scale(1); opacity: .7 } 50% { transform: translate(-50%, -50%) scale(1.08); opacity: .95 } }`}</style>
      <div
        aria-hidden
        style={{
          position: "absolute",
          left: "50%",
          top: "calc(50% + 2rem)",
          width: "min(56rem, 100%)",
          height: "30rem",
          zIndex: -1,
          pointerEvents: "none",
          borderRadius: "9999px",
          transform: "translate(-50%, -50%)",
          filter: "blur(60px)",
          background: "radial-gradient(ellipse at center, rgba(63,196,140,.7) 0%, rgba(63,196,140,.35) 40%, rgba(63,196,140,0) 70%)",
          animation: "live-glow 4s ease-in-out infinite",
        }}
      />
      {children}
    </section>
  );
}

function Status({ text }: { text: string }) {
  return (
    <p className="flex flex-1 items-center justify-center gap-3 p-6 text-xl" role="status">
      <Loader2 className="size-6 animate-spin" aria-hidden /> {text}
    </p>
  );
}

/**
 * Safari's Audio Session API (iOS 16.4+): "play-and-record" while the test runs, so the voice
 * comes from the loudspeaker with the microphone open; "auto" afterwards. Other browsers don't
 * have it and need nothing.
 */
function setAudioSession(type: "play-and-record" | "auto") {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return;
  try {
    session.type = type;
  } catch {
    // Not allowed right now: the browser keeps its own choice.
  }
}
