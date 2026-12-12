"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { CircleAlert, ClipboardPaste, FileUp, TriangleAlert, X } from "lucide-react";
import { writingTaskKindLabels } from "@prepora/shared/api/admin-writing";
import { difficultyLabels } from "@prepora/shared/api/content-tags";
import { Badge } from "@prepora/ui/components/badge";
import { Button } from "@prepora/ui/components/button";
import { toast } from "@prepora/ui/components/sonner";
import { Textarea } from "@prepora/ui/components/textarea";
import { extractDraftText } from "@/lib/reading-import-actions";
import { importWritingTasks } from "@/lib/writing-import-actions";
import { checkDraftTask, type DraftTask, parseWritingDraft } from "@/lib/writing-import";

// Writing tasks import: Paste content / Upload document → preview → Import. Another way to make the
// same tasks as the New task form, which stays as it is. Each task is checked live with the form's
// rules and again on the server; everything is saved as practice drafts. The draft text itself is
// never stored.

const PLACEHOLDER = `Task 1 Academic: Coffee exports
Difficulty: Medium
Topic: Business & Work
Alt text: A bar chart of coffee exports from Brazil, Vietnam and Colombia in 2000, 2010 and 2020.
The chart below shows coffee exports from three countries between 2000 and 2020.
Summarise the information by selecting and reporting the main features, and make comparisons where relevant.
Write at least 150 words.

Task 1 General: A letter to your neighbour
Difficulty: Normal
Topic: Family & Relationships
Your neighbour has been playing loud music late at night.
Write a letter to your neighbour. In your letter
- introduce yourself
- explain the problem
- suggest what could be done
Write at least 150 words. You do NOT need to write any addresses.
Begin your letter as follows: Dear …,

Task 2: Working from home
Topic: Business & Work
Some people believe that working from home benefits both employees and employers. Others think it causes more problems than it solves.
Discuss both views and give your own opinion.
Write at least 250 words.`;

const testLabels = { both: "Both tests", academic: "Academic only", general: "General Training only" } as const;

export function WritingImport() {
  const [opened, setOpened] = useState(false);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [tasks, setTasks] = useState<DraftTask[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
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
    setTasks(null);
    setWarnings([]);
  }
  function close() {
    setOpened(false);
    reset();
    setText("");
    setFileName(null);
  }
  function preview(source = text) {
    const result = parseWritingDraft(source);
    setTasks(result.tasks);
    setWarnings(result.warnings);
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

  const checked = useMemo(() => (tasks ?? []).map((t, i) => ({ t, i, ...checkDraftTask(t) })), [tasks]);
  const problems = checked.filter((c) => c.error).length;

  function save() {
    if (!tasks?.length) return;
    start(async () => {
      const result = await importWritingTasks({
        tasks: tasks.map((t) => ({ kind: t.kind, title: t.title, prompt: t.prompt, test: t.test, image_alt: t.imageAlt, tags: { difficulty: t.difficulty, topic: t.topic } })),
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
    <section ref={panel} aria-labelledby="writing-import-heading" className="flex flex-col gap-4 rounded-3xl border border-border bg-card p-6" data-testid="writing-import">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="writing-import-heading" className="text-lg font-semibold">
            Import tasks from a draft
          </h2>
          <p className="text-sm text-muted-foreground">
            Paste Task 1 and Task 2 prompts, or upload a document (.txt, .md, .docx, .pdf). Check the preview, then import: everything is saved as drafts. Task 1 Academic charts are uploaded afterwards, on each task&apos;s page.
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
          <label htmlFor="writing-import-text" className="text-sm font-medium">
            {fileName ? `Text from ${fileName}` : "Draft content"}
          </label>
          <Textarea
            id="writing-import-text"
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

      {opened && tasks && (
        <div className="flex flex-col gap-4 border-t border-border pt-4" data-testid="writing-import-preview">
          <p className="text-sm" data-testid="writing-import-summary">
            Found <strong>{tasks.length}</strong> task{tasks.length === 1 ? "" : "s"}.{" "}
            {problems ? <span className="text-destructive">{problems} need fixing before import.</span> : tasks.length ? "Everything checks out." : null}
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
              <li key={i} className="flex flex-col gap-2 rounded-2xl border border-border p-4" data-testid="writing-import-task" data-kind={t.kind}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{writingTaskKindLabels[t.kind]}</Badge>
                  <span className="font-medium">{t.title || <span className="text-muted-foreground">(no title)</span>}</span>
                  {t.kind === "t2" && <Badge variant="secondary">{testLabels[t.test]}</Badge>}
                  {t.difficulty && <Badge variant="secondary">{difficultyLabels[t.difficulty]}</Badge>}
                  {t.topic && <Badge variant="secondary">{t.topic}</Badge>}
                  <span className="text-xs text-muted-foreground">line {t.line}</span>
                </div>
                <p className="max-h-48 overflow-y-auto whitespace-pre-line rounded-xl bg-secondary/40 px-3 py-2 text-sm">{t.prompt || <span className="text-muted-foreground">(no prompt)</span>}</p>
                {t.imageAlt && <p className="text-xs text-muted-foreground">Image description: {t.imageAlt}</p>}
                {t.notes.length > 0 && (
                  <div className="text-xs text-muted-foreground">
                    <p className="font-medium">Notes for the builder (not saved)</p>
                    <p className="whitespace-pre-line">{t.notes.join("\n")}</p>
                  </div>
                )}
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
            <Button type="button" onClick={save} disabled={pending || !tasks.length || problems > 0} data-testid="writing-import-save">
              {pending ? "Importing…" : `Import ${tasks.length} task${tasks.length === 1 ? "" : "s"} as drafts`}
            </Button>
            {problems > 0 && <span className="text-sm text-muted-foreground">Fix the draft and preview again.</span>}
          </div>
        </div>
      )}
    </section>
  );
}
