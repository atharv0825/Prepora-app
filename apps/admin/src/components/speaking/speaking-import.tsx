"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { CircleAlert, ClipboardPaste, FileUp, TriangleAlert, X } from "lucide-react";
import { difficultyLabels } from "@prepora/shared/api/content-tags";
import { Badge } from "@prepora/ui/components/badge";
import { Button } from "@prepora/ui/components/button";
import { toast } from "@prepora/ui/components/sonner";
import { Textarea } from "@prepora/ui/components/textarea";
import { extractDraftText } from "@/lib/reading-import-actions";
import { importSpeakingTopics } from "@/lib/speaking-import-actions";
import { checkDraftTopic, type DraftTopic, kindLabels, parseSpeakingDraft } from "@/lib/speaking-import";
import { selectClass } from "../reading/status";

// Speaking topics import: Paste content / Upload document → preview → Import. Another way to make
// the same Part 1 question sets, Part 2 cue cards and Part 3 discussions as the forms below it,
// which stay as they are. Each topic is checked live with the forms' rules and again on the
// server; everything is saved as drafts. The draft text itself is never stored.

const PLACEHOLDER = `Part 1: Hometown
1. Where is your hometown?
2. What do you like most about it?
3. Has it changed much since you were a child?
4. Would you like to live there in the future?

Part 2: Describe a place you like to visit
You should say:
- where it is
- how often you go there
- what you do there
- and explain why you like it

Part 3: Tourism
1. Why do people travel abroad?
2. Is tourism always good for local people?
3. How might tourism change in the future?
4. Should governments limit tourist numbers?`;

type Props = {
  /** Saved cue cards, for a Part 3 discussion whose card isn't in the draft. */
  cards: { id: string; title: string }[];
};

export function SpeakingImport({ cards }: Props) {
  const [opened, setOpened] = useState(false);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [topics, setTopics] = useState<DraftTopic[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  /** Part 3 (index in the draft) → the saved cue card it follows. */
  const [parents, setParents] = useState<Record<number, string>>({});
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);

  function openPanel(upload: boolean) {
    setOpened(true);
    requestAnimationFrame(() => {
      panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      if (upload) fileInput.current?.click();
    });
  }
  function reset() {
    setTopics(null);
    setWarnings([]);
    setParents({});
  }
  function close() {
    setOpened(false);
    reset();
    setText("");
    setFileName(null);
  }
  function preview(source = text) {
    const result = parseSpeakingDraft(source);
    setTopics(result.topics);
    setWarnings(result.warnings);
    setParents({});
  }
  function upload(file: File) {
    const form = new FormData();
    form.set("file", file);
    start(async () => {
      const result = await extractDraftText(form);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setFileName(result.name);
      setText(result.text);
      preview(result.text);
    });
  }

  const checked = useMemo(
    () => (topics ?? []).map((t, i) => ({ t, i, ...checkDraftTopic(t, t.kind !== "part3" || Boolean(t.parentRef) || Boolean(parents[i])) })),
    [topics, parents],
  );
  const problems = checked.filter((c) => c.error).length;
  const titleOf = (ref?: string | null) => topics?.find((t) => t.ref === ref)?.title || "the cue card above";

  function save() {
    if (!topics?.length) return;
    start(async () => {
      const result = await importSpeakingTopics({
        topics: topics.map((t, i) =>
          t.kind === "card"
            ? { kind: "card", title: t.title, items: t.items, ref: t.ref!, tags: { difficulty: t.difficulty, topic: t.topic } }
            : t.kind === "part1"
              ? { kind: "part1", title: t.title, items: t.items, tags: { difficulty: t.difficulty, topic: t.topic } }
              : { kind: "part3", title: t.title, items: t.items, parent_ref: t.parentRef ?? null, parent_topic_id: t.parentRef ? null : (parents[i] ?? null), tags: { difficulty: t.difficulty, topic: t.topic } },
        ),
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      close();
    });
  }

  return (
    <section ref={panel} aria-labelledby="speaking-import-heading" className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-6" data-testid="speaking-import">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="speaking-import-heading" className="text-lg font-semibold">
            Import topics from a draft
          </h2>
          <p className="text-sm text-muted-foreground">
            Paste Part 1 question sets, Part 2 cue cards and their Part 3 discussions, or upload a document (.txt, .md, .docx, .pdf). Check the preview, then import: everything is saved as drafts. The forms below still work as before.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => openPanel(false)}>
            <ClipboardPaste /> Paste content
          </Button>
          <Button type="button" variant="outline" onClick={() => openPanel(true)} disabled={pending}>
            <FileUp /> Upload document
          </Button>
        </div>
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".txt,.md,.markdown,.docx,.pdf"
        className="sr-only"
        aria-label="Upload document"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            setOpened(true);
            upload(file);
          }
          e.target.value = "";
        }}
      />

      {opened && (
        <div className="flex flex-col gap-3">
          <label htmlFor="speaking-import-text" className="text-sm font-medium">
            {fileName ? `Text from ${fileName}` : "Draft content"}
          </label>
          <Textarea
            id="speaking-import-text"
            rows={12}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              reset();
            }}
            placeholder={PLACEHOLDER}
            className="max-h-[50vh] font-mono text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => preview()} disabled={!text.trim() || pending}>
              Preview
            </Button>
            <Button type="button" variant="ghost" onClick={close}>
              <X /> Close
            </Button>
          </div>
        </div>
      )}

      {opened && topics && (
        <div className="flex flex-col gap-4 border-t border-border pt-4" data-testid="speaking-import-preview">
          <p className="text-sm" data-testid="speaking-import-summary">
            Found <strong>{topics.length}</strong> topic{topics.length === 1 ? "" : "s"}.{" "}
            {problems ? <span className="text-destructive">{problems} need fixing before import.</span> : topics.length ? "Everything checks out." : null}
          </p>

          {warnings.length > 0 && (
            <ul className="flex flex-col gap-1.5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900" aria-label="Warnings">
              {warnings.map((w, i) => (
                <li key={i} className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {w}
                </li>
              ))}
            </ul>
          )}

          <ol className="flex flex-col gap-3">
            {checked.map(({ t, i, error, warnings: notes }) => (
              <li key={i} className="flex flex-col gap-2 rounded-2xl border border-border p-4" data-testid="speaking-import-topic" data-kind={t.kind}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{kindLabels[t.kind]}</Badge>
                  <span className="font-medium">{t.title || <span className="text-muted-foreground">(no {t.kind === "card" ? "task" : "theme"})</span>}</span>
                  {t.difficulty && <Badge variant="secondary">{difficultyLabels[t.difficulty]}</Badge>}
                  {t.topic && <Badge variant="secondary">{t.topic}</Badge>}
                  <span className="text-xs text-muted-foreground">line {t.line}</span>
                </div>
                {t.kind === "part3" &&
                  (t.parentRef ? (
                    <p className="text-xs text-muted-foreground">Follows: {titleOf(t.parentRef)}</p>
                  ) : (
                    <label className="flex flex-col gap-1 text-sm">
                      <span>Follows the cue card</span>
                      <select
                        className={selectClass}
                        value={parents[i] ?? ""}
                        onChange={(e) => setParents((p) => ({ ...p, [i]: e.target.value }))}
                        aria-label={`Cue card for Part 3 discussion ${i + 1}`}
                      >
                        <option value="">Choose a cue card…</option>
                        {cards.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                {t.kind === "card" && <p className="text-sm text-muted-foreground">You should say:</p>}
                <ol className={t.kind === "card" ? "ml-5 list-disc text-sm" : "ml-5 list-decimal text-sm"}>
                  {t.items.map((x, j) => (
                    <li key={j}>{x}</li>
                  ))}
                </ol>
                {error && (
                  <p className="flex items-start gap-2 text-sm text-destructive">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
                  </p>
                )}
                {notes.length > 0 && (
                  <ul className="flex flex-col gap-1 text-xs text-amber-800">
                    {notes.map((n, j) => (
                      <li key={j}>{n}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={save} disabled={pending || !topics.length || problems > 0} data-testid="speaking-import-save">
              {pending ? "Importing…" : `Import ${topics.length} topic${topics.length === 1 ? "" : "s"} as drafts`}
            </Button>
            {problems > 0 && <span className="text-sm text-muted-foreground">Fix the draft and preview again, or choose the missing cue cards.</span>}
          </div>
        </div>
      )}
    </section>
  );
}
