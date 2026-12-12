"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarCheck, Headphones, Repeat } from "lucide-react";
import { cn } from "cn";
import { Button } from "@prepora/ui/components/button";
import { useCredits } from "@/components/credits/credits-provider";
import { routes } from "@/lib/routes";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@prepora/ui/components/dialog";
import type { ListeningMode, ListeningTestPayload } from "@prepora/shared/api/listening-test";
import { type Answers, draftKey, type ListeningResultsData, parseDraft, setAnswer, toGradeAnswers } from "@/lib/listening/answers";
import { formatTime } from "@/lib/listening/player";
import { ModeOption } from "@/components/practice/mode-option";
import { AnswerSheet } from "./answer-sheet";
import { AudioPlayer, type PlayerControls, type PlayerProgress } from "./audio-player";
import { ListeningResults } from "./listening-results";
import { useLeaveGuard } from "@/components/leave-guard";

export type GradeListening = (input: {
  mode: ListeningMode;
  answers: Answers;
  time_taken_sec: number;
}) => Promise<{ data: ListeningResultsData; error: null } | { data: null; error: string }>;

/** After the recording ends in exam mode: time to check answers before they're sent (as on test day). */
export const EXAM_CHECK_SEC = 120;

/**
 * A Listening test from start to results: choose exam or practice mode → recording + answer
 * sheet → submit → results with transcripts. Answers are saved in this browser as they're
 * typed, so a reload doesn't lose them; they're cleared once the test is graded.
 */
export function ListeningTest({ payload, grade, onBegin }: { payload: ListeningTestPayload; grade: GradeListening; onBegin?: () => void }) {
  const [mode, setMode] = useState<ListeningMode | null>(null);
  const [choice, setChoice] = useState<ListeningMode>("exam"); // the mode picked on the start screen
  const [answers, setAnswers] = useState<Answers>({});
  const [part, setPart] = useState(1);
  const [results, setResults] = useState<ListeningResultsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [checkLeft, setCheckLeft] = useState<number | null>(null);
  useLeaveGuard(mode !== null && results === null, {
    description: "Your answers are kept on this device, but the recording stops and you'll need to find your place again.",
  });
  const [pending, startTransition] = useTransition();
  const startedAt = useRef(0);
  const lastPlayed = useRef(0);
  const playerControls = useRef<PlayerControls>(null);

  function answer(qNo: number, value: string | string[]) {
    setAnswers((prev) => {
      const next = setAnswer(prev, qNo, value);
      if (mode) localStorage.setItem(draftKey(payload.test.id, mode), JSON.stringify(next));
      return next;
    });
  }

  const submit = useCallback(() => {
    if (!mode) return;
    setConfirming(false);
    setError(null);
    startTransition(async () => {
      const res = await grade({
        mode,
        answers: toGradeAnswers(answers),
        time_taken_sec: Math.round((Date.now() - startedAt.current) / 1000),
      });
      if (res.error !== null) {
        setError(res.error);
        setCheckLeft(null); // stop the automatic send; the student submits again by hand
        return;
      }
      localStorage.removeItem(draftKey(payload.test.id, mode));
      setCheckLeft(null);
      setResults(res.data);
      window.scrollTo({ top: 0 });
    });
  }, [answers, grade, mode, payload.test.id]);

  // Follow the recording: the sheet shows the part being played; exam mode starts the checking
  // time when the last part ends.
  const onProgress = useCallback(
    ({ section, statuses }: PlayerProgress) => {
      if (section !== lastPlayed.current && statuses[section] === "playing") {
        lastPlayed.current = section;
        setPart(section);
      }
      if (mode === "exam" && payload.sections.every((s) => statuses[s.order_no] === "ended")) {
        setCheckLeft((c) => c ?? EXAM_CHECK_SEC);
      }
    },
    [mode, payload.sections],
  );

  useEffect(() => {
    if (checkLeft === null || results || pending) return;
    const t = setTimeout(() => (checkLeft <= 1 ? submit() : setCheckLeft(checkLeft - 1)), 1000);
    return () => clearTimeout(t);
  }, [checkLeft, pending, results, submit]);

  function begin(m: ListeningMode) {
    startedAt.current = Date.now();
    onBegin?.();
    lastPlayed.current = 0;
    setPart(1);
    // Answers saved in this browser from an unfinished go in the same mode.
    setAnswers(parseDraft(localStorage.getItem(draftKey(payload.test.id, m))));
    setMode(m);
  }

  function restart() {
    setResults(null);
    setMode(null);
    setAnswers({});
    setCheckLeft(null);
  }

  if (results) return <ListeningResults data={results} onRetry={restart} />;

  if (!mode) {
    // Like Speaking: how it works, the two modes to pick from, and one start button.
    return (
      <section className="fit-screen-intro flex w-full flex-col gap-4 rounded-3xl border border-foreground/5 bg-card p-5 sm:p-6" data-testid="listening-intro">
        {/* How it works, with the start button on the right. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-h3">How it works</h2>
          <Button size="lg" onClick={() => begin(choice)} data-testid="start-listening">
            Start in {choice} mode <ArrowRight />
          </Button>
        </div>
        <div className="flex flex-col gap-3">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
            <li>Four recordings and {payload.questions.length} questions. Answer while you listen.</li>
            <li>Your answers are saved on this device as you go.</li>
            <li>At the end you get your band, the right answers and the transcripts.</li>
          </ul>
          <MonthlyAllowance />
        </div>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Mode" data-testid="mode-choice">
          <ModeOption
            selected={choice === "exam"}
            onSelect={() => setChoice("exam")}
            icon={<Headphones className="size-4" aria-hidden />}
            title="Exam mode"
            body="Like test day: each part plays once, with no pausing or rewinding. Then two minutes to check your answers. Gives the most realistic band."
            testId="mode-exam"
          />
          <ModeOption
            selected={choice === "practice"}
            onSelect={() => setChoice("practice")}
            icon={<Repeat className="size-4" aria-hidden />}
            title="Practice mode"
            body="Pause, rewind, replay and jump between parts as often as you like. Good for learning; the band will read high."
            testId="mode-practice"
          />
        </div>
      </section>
    );
  }

  const unanswered = payload.questions.filter((q) => !(String(q.q_no) in toGradeAnswers(answers))).length;

  return (
    // Desktop: like the Reading test, fixed below the 4rem app header; the page doesn't scroll,
    // only the question pane does. Phones: a normal page.
    <div className="flex flex-col gap-6 lg:fixed lg:inset-x-0 lg:top-16 lg:bottom-0 lg:z-30 lg:bg-background" data-testid="listening-player">
      <div className="flex flex-col gap-4 lg:mx-auto lg:min-h-0 lg:w-full lg:max-w-7xl lg:flex-1 lg:px-6 lg:pt-3 lg:pb-4">
      {/* Top bar: back and title, submit on the right. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden min-w-0 items-center gap-4 lg:flex">
          <Link href={routes.listening} className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline">
            <ArrowLeft className="size-4" aria-hidden /> Listening tests
          </Link>
          <p className="truncate font-medium">{payload.test.title}</p>
        </div>
        <div className="ml-auto flex flex-col items-end gap-1">
          <Button onClick={() => (unanswered > 0 ? setConfirming(true) : submit())} disabled={pending}>
            {pending ? "Marking…" : "Submit answers"}
          </Button>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
      </div>
      <AnswerSheet
        questions={payload.questions}
        answers={answers}
        onAnswer={answer}
        part={part}
        onPartChange={setPart}
        onPartTab={(p) => playerControls.current?.playPart(p)}
        player={
          // Phones: pinned under the header. Desktop: top of the left column. No background of
          // its own: the player card is solid, so no square box shows around it.
          <div className="sticky top-16 z-30 -mx-1 px-1 pt-2 pb-1 lg:static lg:m-0 lg:p-0">
            <AudioPlayer sections={payload.sections} mode={mode} onProgress={onProgress} controls={playerControls} />
            {checkLeft !== null && (
              <p className="mt-2 rounded-2xl bg-secondary px-4 py-2 text-sm" role="status" data-testid="check-time">
                The recording has finished. Check your answers: they&apos;re sent in {formatTime(checkLeft)}.
              </p>
            )}
          </div>
        }
      />
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit with {unanswered} unanswered?</DialogTitle>
            <DialogDescription>Unanswered questions are marked wrong. You can&apos;t change your answers after submitting.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Keep going</Button>} />
            <Button onClick={submit}>Submit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


/** "Listening tests this month: 1 of 2 used" (moved here from the list), with the used-up notice. */
function MonthlyAllowance() {
  const { credits } = useCredits();
  // Free only: paid plans have no monthly cap.
  const allowance = credits?.plan === "free" ? (credits.allowances.find((a) => a.type === "listening_tests") ?? null) : null;
  if (!allowance) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <span aria-hidden className="grid size-7 place-items-center rounded-full bg-accent text-accent-green">
        <CalendarCheck className="size-3.5" />
      </span>
      Listening tests this month: <span data-testid="allowance">{allowance.used} of {allowance.limit} used</span>
      {allowance.used >= allowance.limit && (
        <span className="text-foreground">
          · You&apos;ve used this month&apos;s Listening tests.{" "}
          <Link href={routes.upgrade} className="font-medium underline underline-offset-4">
            See plans
          </Link>{" "}
          for more.
        </span>
      )}
    </p>
  );
}
