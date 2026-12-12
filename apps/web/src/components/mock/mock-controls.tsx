"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@prepora/ui/components/button";
import { abandonMockTest, startMockSet, startMockTest } from "@/lib/mock-actions";

// M10-F3 client pieces: start a mock test (from its first section), give one up, and the clock since it started.

/** Before a mock test has started, the first section's button: starts it, then opens that section. */
export function StartMockStep({ testType, label, href, disabled }: { testType: "academic" | "general"; label: string; href: string; disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        size="sm"
        className="self-start"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const r = await startMockTest(testType);
            setMessage(r.ok ? null : r.message);
            if (r.ok) router.push(href);
          })
        }
      >
        {pending ? "Starting…" : label}
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}

/** An admin-built mock test's start button: starts it, and the page shows its sections. */
export function StartMockSet({ setId, title }: { setId: string; title: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <Button
        size="sm"
        className="self-start"
        disabled={pending}
        aria-label={`Start ${title}`}
        onClick={() =>
          start(async () => {
            const r = await startMockSet(setId);
            setMessage(r.ok ? null : r.message);
            if (r.ok) router.refresh();
          })
        }
      >
        {pending ? "Starting…" : "Start mock test"}
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}

export function AbandonMockTest({ id, restartable = false }: { id: string; restartable?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
        Give up this mock test
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{restartable ? "Give up? You can start this mock test again later." : "Give up? It still counts as one of this week’s mock tests."}</span>
      <Button
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await abandonMockTest(id);
            router.refresh();
          })
        }
      >
        Give up
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Keep going
      </Button>
    </div>
  );
}

/** "1 h 05 min" since the mock test started, ticking each minute. */
export function MockElapsed({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (now === null) return null;
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  const text = minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min` : `${minutes} min`;
  return <span className="tabular-nums">{text}</span>;
}
