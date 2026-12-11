"use client";

import { useState, useTransition } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { cn } from "cn";
import { DOWN_REASONS, type DownReason, NOTE_MAX, type ResultKind, type SavedRating } from "@prepora/shared/api/result-feedback";
import { Button } from "@prepora/ui/components/button";
import { Textarea } from "@prepora/ui/components/textarea";
import { track } from "@/lib/analytics";
import { rateResult } from "@/lib/feedback-actions";

// M12-F3: "Was this band accurate?" under a Writing or Speaking result. Thumbs up saves at once;
// thumbs down asks what was wrong (too high, too low, unhelpful) and takes an optional note.
// The answer can be changed later; the band stored with it comes from the result itself.

export function RateResult({ kind, targetId, band, initial }: { kind: ResultKind; targetId: string; band: number; initial: SavedRating | null }) {
  const [saved, setSaved] = useState<SavedRating | null>(initial);
  const [draft, setDraft] = useState<{ reason: DownReason | null; note: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(rating: "up" | "down", reason: DownReason | null, note: string | null) {
    setError(null);
    startTransition(async () => {
      const result = await rateResult({ kind, targetId, rating, reason, note });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSaved(result.saved);
      setDraft(null);
      track("result_rated", { kind, rating, reason, band });
    });
  }

  const active = draft ? "down" : saved?.rating ?? null;

  return (
    <section aria-labelledby={`rate-${targetId}`} className="flex flex-col gap-3 rounded-2xl border border-foreground/5 bg-card p-4" data-testid="rate-result">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`rate-${targetId}`} className="text-sm font-medium">
          Was this band accurate?
        </h2>
        <div className="flex gap-2" role="group" aria-label="Rate this band">
          <Button
            type="button"
            size="sm"
            variant={active === "up" ? "default" : "outline"}
            aria-pressed={active === "up"}
            disabled={pending}
            onClick={() => save("up", null, null)}
          >
            <ThumbsUp aria-hidden /> Yes
          </Button>
          <Button
            type="button"
            size="sm"
            variant={active === "down" ? "default" : "outline"}
            aria-pressed={active === "down"}
            disabled={pending}
            onClick={() => setDraft({ reason: saved?.reason ?? null, note: saved?.note ?? "" })}
          >
            <ThumbsDown aria-hidden /> No
          </Button>
        </div>
      </div>

      {draft && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save("down", draft.reason, draft.note.trim() || null);
          }}
        >
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm text-muted-foreground">What was wrong?</legend>
            {DOWN_REASONS.map((r) => (
              <button
                key={r.value}
                type="button"
                aria-pressed={draft.reason === r.value}
                onClick={() => setDraft({ ...draft, reason: draft.reason === r.value ? null : r.value })}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  draft.reason === r.value ? "border-primary bg-primary text-primary-foreground" : "border-foreground/15 hover:bg-muted",
                )}
              >
                {r.label}
              </button>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Anything to add? (optional)</span>
            <Textarea value={draft.note} maxLength={NOTE_MAX} rows={2} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Sending…" : "Send"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {!draft && saved && (
        <p className="text-sm text-muted-foreground" role="status" data-testid="rate-result-saved">
          {saved.rating === "up" ? "Thanks, glad it was right." : "Thanks, this helps us make the scoring fairer."} You can change your answer any time.
        </p>
      )}
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
