"use client";

import { useState, useTransition } from "react";
import { Button } from "@prepora/ui/components/button";
import { Textarea } from "@prepora/ui/components/textarea";
import { NOTE_MAX } from "@prepora/shared/api/result-feedback";
import { track } from "@/lib/analytics";
import { sendFeedback } from "@/lib/feedback-actions";
import { createClient } from "@/lib/supabase/client";

// M12-F3 "Send feedback": free text and an optional screenshot. The screenshot goes straight to
// the private feedback-screenshots bucket, into the student's own folder (only admins can read it).

const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MAX_BYTES = 5 * 1024 * 1024;

export function FeedbackForm({ userId, from }: { userId: string; from: string | null }) {
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<{ kind: "idle" } | { kind: "sent" } | { kind: "error"; message: string }>({ kind: "idle" });
  const [pending, startTransition] = useTransition();

  if (state.kind === "sent") {
    return (
      <div role="status" className="flex flex-col gap-3" data-testid="feedback-sent">
        <p className="text-lg font-medium">Thank you! We read every message.</p>
        <Button type="button" variant="outline" className="self-start" onClick={() => setState({ kind: "idle" })}>
          Send more
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          let screenshotPath: string | null = null;
          if (file) {
            const ext = TYPES[file.type];
            if (!ext || file.size > MAX_BYTES) {
              setState({ kind: "error", message: "The screenshot must be a PNG, JPG or WebP under 5 MB." });
              return;
            }
            const path = `${userId}/${crypto.randomUUID()}.${ext}`;
            const { error } = await createClient().storage.from("feedback-screenshots").upload(path, file, { contentType: file.type });
            if (error) {
              setState({ kind: "error", message: "The screenshot couldn't be uploaded. Try again, or send without it." });
              return;
            }
            screenshotPath = path;
          }
          const result = await sendFeedback({ note, page: from, screenshotPath });
          if (!result.ok) {
            setState({ kind: "error", message: result.message });
            return;
          }
          track("feedback_sent", { has_screenshot: screenshotPath !== null });
          setNote("");
          setFile(null);
          setState({ kind: "sent" });
        });
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">What&apos;s on your mind?</span>
        <Textarea
          name="note"
          required
          rows={6}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="A bug, a band that felt wrong, something you'd like to see…"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Screenshot (optional)</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-sm file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm"
        />
      </label>
      {state.kind === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      <Button type="submit" className="self-start" disabled={pending || !note.trim()}>
        {pending ? "Sending…" : "Send feedback"}
      </Button>
    </form>
  );
}
