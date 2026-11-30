"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mic, PhoneOff, Volume2 } from "lucide-react";
import { Button } from "@prepora/ui/components/button";
import type { ExaminerLiveFinishResponse, ExaminerLiveStartResponse } from "@prepora/shared/api/examiner-live";
import { useCredits } from "@/components/credits/credits-provider";
import { speakingSessionPath } from "@/lib/routes";
import { scoreSpeaking } from "@/lib/speaking/api";
import {
  audioMessage,
  bytesToBase64,
  controlMessage,
  LIVE_ANSWERS,
  LIVE_CONTROL,
  type LiveAnswer,
  liveAnswerPath,
  type LivePart,
  liveSocketUrl,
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
import { mmss, pickRecorderType, uploadTypeFor } from "@/lib/speaking/speaking";
import { uploadWithRetry } from "@/lib/speaking/upload";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { invokeFunction } from "@/lib/supabase/functions";
import { MicCheck } from "./mic-check";

type Stage = "intro" | "mic" | "connecting" | "live" | "saving" | "scoring" | "stopped" | "error";
/** Within the live test: who has the floor. */
type Floor = "examiner" | "student" | "prep" | "long_turn";
type EndReason = "completed" | "student_ended" | "connection_lost" | "expired";

/**
 * M10-F2: a full Speaking test with the live AI voice examiner (Platinum). The examiner speaks and
 * listens through Gemini Live (token from examiner-live, M10-B3); the app runs the parts and the
 * clock (LIVE_CONTROL): Part 1 → Part 2 (a minute to prepare, up to two minutes to talk; the
 * microphone isn't streamed then, so the examiner can't interrupt) → Part 3 → end. Each answer is
 * also recorded here; at the end the recordings are uploaded, the transcript is saved, and the
 * three parts are scored by score-speaking as usual, then the session's results open.
 */
export function LiveExaminer({ userId, wsHost }: { userId: string; wsHost?: string }) {
  const router = useRouter();
  const { run } = useCredits();
  const [stage, setStage] = useState<Stage>("intro");
  const [part, setPart] = useState<LivePart>(1);
  const [floor, setFloor] = useState<Floor>("examiner");
  const [talking, setTalking] = useState(false);
  const [caption, setCaption] = useState({ examiner: "", student: "" });
  const [answered, setAnswered] = useState({ 1: 0, 3: 0 });
  const [clock, setClock] = useState(0);
  const [card, setCard] = useState<ExaminerLiveStartResponse["topics"]["part2"] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const stream = useRef<MediaStream | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const live = useRef<ExaminerLiveStartResponse | null>(null);
  const sessionId = useRef<string>("");
  const partRef = useRef<LivePart>(1);
  const floorRef = useRef<Floor>("examiner");
  const part2Step = useRef<"intro" | "prep_over" | null>(null);
  const ending = useRef(false);
  const finished = useRef(false);
  const streaming = useRef(false);
  const examinerTurn = useRef("");
  const lastQuestion = useRef("");
  const studentTurn = useRef("");
  const answers = useRef<(LiveAnswer & { event: { audio_path?: string } })[]>([]);
  const log = useRef<TranscriptLog | null>(null);
  const recorder = useRef<{ rec: MediaRecorder; chunks: Blob[]; started: number; part: LivePart; question: string } | null>(null);
  const micCtx = useRef<AudioContext | null>(null);
  const playCtx = useRef<AudioContext | null>(null);
  const playAt = useRef(0);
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
  }, []);

  useEffect(
    () => () => {
      teardown();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [teardown],
  );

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

  /** Stops the answer being recorded and keeps it (if it's more than a breath). */
  const endAnswer = useCallback((): Promise<void> => {
    const r = recorder.current;
    if (!r) return Promise.resolve();
    recorder.current = null;
    return new Promise((resolve) => {
      r.rec.onstop = () => {
        const seconds = (Date.now() - r.started) / 1000;
        if (seconds >= 1.5 && r.chunks.length) {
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

  // ── Parts ─────────────────────────────────────────────────────────────────────────────────
  const goToPart = useCallback(
    async (next: 2 | 3 | "end") => {
      await endAnswer();
      if (next === "end") {
        ending.current = true;
        streaming.current = false;
        setFloorBoth("examiner");
        send(controlMessage(LIVE_CONTROL.end));
        return;
      }
      partRef.current = next;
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
    [endAnswer],
  );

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
  const finish = useCallback(
    async (reason: EndReason) => {
      if (finished.current) return;
      finished.current = true;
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
            ? `The connection to the examiner was lost, so the test stopped early.${done.data?.refunded ? " The voice examiner's credits were given back." : ""} Nothing was scored.`
            : "The test ended before every part was answered, so it can't be scored. Start a new test when you're ready.",
        );
        return;
      }

      setStage("scoring");
      const parts = [
        { part: 1 as const, topic_id: start.topics.part1_topic_id, answers: p1 },
        { part: 2 as const, topic_id: start.topics.part2.topic_id, audio_path: p2.audioPath!, duration_sec: Math.min(1800, Math.max(1, Math.round(p2.seconds))) },
        { part: 3 as const, topic_id: start.topics.part3_topic_id, answers: p3 },
      ];
      for (const p of parts) {
        setProgress(`Scoring Part ${p.part}…`);
        const scored = await run(() => scoreSpeaking(createClient(), { session_id: sessionId.current, ...p } as Parameters<typeof scoreSpeaking>[1]));
        if (!scored.data) {
          setStage("stopped");
          setMessage(`Part ${p.part} couldn't be scored: ${scored.error.message}. Your earlier parts are saved.`);
          return;
        }
      }
      router.push(speakingSessionPath(sessionId.current));
    },
    [endAnswer, teardown, userId, run, router],
  );

  // ── Audio in and out ──────────────────────────────────────────────────────────────────────
  const play = useCallback((chunk: string) => {
    const ctx = playCtx.current;
    if (!ctx) return;
    const samples = pcm16ToFloat32(chunk);
    if (!samples.length) return;
    const buffer = ctx.createBuffer(1, samples.length, VOICE_RATE);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    const at = Math.max(ctx.currentTime, playAt.current);
    src.start(at);
    playAt.current = at + buffer.duration;
    sources.current.push(src);
    src.onended = () => {
      sources.current = sources.current.filter((s) => s !== src);
    };
  }, []);

  const startMic = useCallback((s: MediaStream) => {
    const ctx = new AudioContext();
    micCtx.current = ctx;
    const source = ctx.createMediaStreamSource(s);
    const node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => {
      if (!streaming.current || ws.current?.readyState !== WebSocket.OPEN) return;
      const pcm = toPcm16(e.inputBuffer.getChannelData(0), ctx.sampleRate);
      ws.current.send(audioMessage(bytesToBase64(new Uint8Array(pcm.buffer))));
    };
    source.connect(node);
    node.connect(ctx.destination);
  }, []);

  // ── The socket ────────────────────────────────────────────────────────────────────────────
  const onServer = useCallback(
    (raw: string) => {
      const m = parseServerMessage(raw);
      if (m.setupComplete) {
        log.current!.part(1);
        streaming.current = true;
        setStage("live");
        send(controlMessage(LIVE_CONTROL.part1));
        return;
      }
      if (m.audio.length) {
        // The examiner starts talking: the student's answer (Parts 1 and 3) is over.
        if (floorRef.current === "student") {
          void endAnswer().then(() => {
            const p = partRef.current;
            if ((p === 1 || p === 3) && answers.current.filter((a) => a.part === p).length >= LIVE_ANSWERS.max) void goToPart(p === 1 ? 2 : "end");
          });
          setFloorBoth("examiner");
        }
        for (const c of m.audio) play(c);
      }
      if (m.interrupted) {
        for (const s of sources.current) s.stop();
        sources.current = [];
        playAt.current = 0;
      }
      if (m.examinerText) {
        examinerTurn.current += m.examinerText;
        const said = examinerTurn.current; // read now: the ref is reset when the turn completes
        setCaption((c) => ({ ...c, examiner: said }));
      }
      if (m.studentText) {
        studentTurn.current += m.studentText;
        const heard = studentTurn.current;
        setCaption((c) => ({ ...c, student: heard }));
      }
      if (m.turnComplete) {
        const said = examinerTurn.current.trim();
        log.current!.examiner(partRef.current, said);
        examinerTurn.current = "";
        if (said) lastQuestion.current = said;
        if (ending.current) return void finish("completed");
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
        setFloorBoth("student");
        setCaption((c) => ({ ...c, student: "" }));
        startAnswer(p, lastQuestion.current);
      }
    },
    [countdown, endAnswer, endLongTurn, finish, goToPart, play, startAnswer],
  );

  // Who's speaking: the examiner while its audio is queued.
  useEffect(() => {
    if (stage !== "live") return;
    const t = setInterval(() => setTalking(!!playCtx.current && playAt.current > playCtx.current.currentTime), 150);
    return () => clearInterval(t);
  }, [stage]);

  async function begin(s: MediaStream) {
    stream.current = s;
    setStage("connecting");
    const supabase = createClient();
    const id = crypto.randomUUID();
    sessionId.current = id;
    const { error } = await supabase.from("speaking_sessions").insert({ id, user_id: userId, mode: "full_test" });
    if (error) {
      setStage("error");
      return setMessage(`We couldn't start your test (${error.message}). Try again.`);
    }
    const started = await run(() => invokeFunction<ExaminerLiveStartResponse>(supabase, "examiner-live", { body: { action: "start", session_id: id } }));
    if (!started.data) {
      setStage("error");
      return setMessage(`The voice examiner couldn't start: ${started.error.message}`);
    }
    live.current = started.data;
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
    return (
      <section className="flex flex-col gap-4 rounded-3xl border border-foreground/5 bg-card p-6 sm:p-8" data-testid="live-intro">
        <h2 className="text-h3">A full Speaking test, out loud</h2>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
          <li>The AI examiner talks with you, like on test day: Part 1, then a cue card (Part 2), then a discussion (Part 3). About 11–14 minutes.</li>
          <li>Speak naturally; the examiner waits for you to finish. In Part 2 you get a minute to prepare and up to two minutes to talk.</li>
          <li>The examiner only runs the Speaking test: it won&apos;t answer other questions.</li>
          <li>At the end each part is scored, with your transcript and feedback.</li>
        </ul>
        <Button size="lg" className="self-start" onClick={() => setStage("mic")}>
          <Mic /> Start the test
        </Button>
      </section>
    );
  }
  if (stage === "mic") return <MicCheck onReady={(s) => void begin(s)} />;
  if (stage === "connecting") return <Status text="Connecting to your examiner…" />;
  if (stage === "saving" || stage === "scoring") return <Status text={progress ?? "Scoring…"} />;
  if (stage === "stopped" || stage === "error") {
    return (
      <section role="alert" className="flex flex-col gap-3 rounded-3xl border border-foreground/5 bg-card p-6" data-testid="live-stopped">
        <p>{message}</p>
        <Button variant="outline" className="self-start" onClick={() => window.location.reload()}>
          Start a new test
        </Button>
      </section>
    );
  }

  const canMoveOn = (part === 1 || part === 3) && answered[part] >= LIVE_ANSWERS.min && floor !== "examiner";
  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-foreground/5 bg-card p-6 sm:p-8" data-testid="live-test" data-part={part} data-floor={floor}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium">
          Part {part}
          {part !== 2 && <span className="font-normal text-muted-foreground"> · {answered[part]} answered</span>}
        </p>
        <Button variant="ghost" size="sm" onClick={() => void finish("student_ended")}>
          <PhoneOff /> End test
        </Button>
      </div>

      <div className="flex items-center gap-3" aria-live="polite">
        <span className={talking ? "grid size-10 place-items-center rounded-full bg-primary text-primary-foreground" : "grid size-10 place-items-center rounded-full bg-secondary"}>
          {talking ? <Volume2 className="size-5" aria-hidden /> : <Mic className="size-5" aria-hidden />}
        </span>
        <p className="text-sm text-muted-foreground" data-testid="live-floor">
          {floor === "prep" ? "Prepare your talk" : floor === "long_turn" ? "Your turn: talk about the topic" : talking ? "The examiner is speaking" : floor === "student" ? "Your turn to answer" : "Listening…"}
        </p>
        {(floor === "prep" || floor === "long_turn") && <span className="ml-auto text-lg font-semibold tabular-nums">{mmss(clock)}</span>}
      </div>

      {part === 2 && card && (
        <div className="rounded-2xl border border-foreground/10 bg-secondary/40 p-4" data-testid="live-card">
          <p className="font-medium">{card.title}</p>
          <p className="mt-2 text-sm text-muted-foreground">You should say:</p>
          <ul className="list-disc pl-5 text-sm">
            {card.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2 text-sm" data-testid="live-captions">
        {caption.examiner && (
          <p>
            <span className="font-medium">Examiner: </span>
            {caption.examiner}
          </p>
        )}
        {caption.student && (
          <p className="text-muted-foreground">
            <span className="font-medium">You: </span>
            {caption.student}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {floor === "prep" && (
          <Button variant="outline" onClick={endClock}>
            I&apos;m ready
          </Button>
        )}
        {floor === "long_turn" && <Button onClick={() => void endLongTurn()}>I&apos;ve finished</Button>}
        {canMoveOn && (
          <Button variant="outline" onClick={() => void goToPart(part === 1 ? 2 : "end")}>
            {part === 1 ? "Move on to Part 2" : "Finish the test"}
          </Button>
        )}
      </div>
    </section>
  );
}

function Status({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 rounded-3xl border border-foreground/5 bg-card p-6 text-sm" role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden /> {text}
    </p>
  );
}
