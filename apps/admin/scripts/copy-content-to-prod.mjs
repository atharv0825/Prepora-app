#!/usr/bin/env node
// M12-B6: copy the published practice content from staging to production.
//
//   Practice content: Reading tests (+ passages, questions), Listening tests (+ sections, questions,
//   and their audio from the staging R2 bucket to the production one), Writing tasks (+ images),
//   Speaking topics, and mock test sets (published or queued) whose parts are copied too.
//   Settings (only with --settings): plans, prices, credit costs, country settings, test access.
//
// Rules: rows keep their ids, so running it again updates instead of duplicating. Never users,
// submissions, payments, usage or promo codes. created_by is cleared (staging users don't exist in
// production). Dry run by default: it prints what it would insert / update and changes nothing.
//
// Run from apps/admin (it uses this app's @supabase/supabase-js), with the keys typed into the
// shell, never written to a file:
//
//   STAGING_SUPABASE_URL=… STAGING_SUPABASE_SECRET_KEY=… \
//   PROD_SUPABASE_URL=…    PROD_SUPABASE_SECRET_KEY=… \
//   STAGING_R2_PUBLIC_URL=https://pub-….r2.dev PROD_R2_PUBLIC_URL=https://… PROD_R2_BUCKET=… \
//   node scripts/copy-content-to-prod.mjs              # dry run: counts only
//   node scripts/copy-content-to-prod.mjs --apply      # copy content
//   node scripts/copy-content-to-prod.mjs --settings   # also show settings differences (dry run)
//   node scripts/copy-content-to-prod.mjs --apply --settings
//
// Audio is uploaded with `wrangler r2 object put --remote` (your wrangler login), images with the
// production secret key into the same public Storage bucket.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const SETTINGS = process.argv.includes("--settings");

function env(name, required = true) {
  const v = process.env[name]?.trim();
  if (!v && required) throw new Error(`Missing ${name} (type it into the shell, don't save it).`);
  return v?.replace(/\/+$/, "");
}

const staging = createClient(env("STAGING_SUPABASE_URL"), env("STAGING_SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
const prod = createClient(env("PROD_SUPABASE_URL"), env("PROD_SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
const STAGING_URL = env("STAGING_SUPABASE_URL");
const PROD_URL = env("PROD_SUPABASE_URL");
const STAGING_R2 = env("STAGING_R2_PUBLIC_URL", false);
const PROD_R2 = env("PROD_R2_PUBLIC_URL", false);
const PROD_R2_BUCKET = env("PROD_R2_BUCKET", false);
if (STAGING_URL === PROD_URL) throw new Error("Staging and production URLs are the same.");

const STORAGE_PREFIX = "/storage/v1/object/public/";
/** Files to copy: R2 audio keys and Storage objects ({ bucket, path }). */
const audio = new Set();
const images = new Map();

/** Staging file URLs in a value → production URLs; remembers the files to copy. */
function rewrite(value) {
  if (typeof value === "string") {
    if (STAGING_R2 && value.startsWith(`${STAGING_R2}/`)) {
      if (!PROD_R2) throw new Error("Content has R2 audio: set STAGING_R2_PUBLIC_URL, PROD_R2_PUBLIC_URL and PROD_R2_BUCKET.");
      const key = value.slice(STAGING_R2.length + 1);
      audio.add(key);
      return `${PROD_R2}/${key}`;
    }
    if (value.startsWith(`${STAGING_URL}${STORAGE_PREFIX}`)) {
      const rest = value.slice(`${STAGING_URL}${STORAGE_PREFIX}`.length);
      const [bucket, ...path] = rest.split("/");
      images.set(rest, { bucket, path: decodeURIComponent(path.join("/")) });
      return `${PROD_URL}${STORAGE_PREFIX}${rest}`;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(rewrite);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v)]));
  return value;
}

async function all(client, table, query = (q) => q) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query(client.from(table).select("*")).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function existingIds(table, key, ids) {
  const found = new Set();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await prod.from(table).select(key).in(key, ids.slice(i, i + 200));
    if (error) throw new Error(`production ${table}: ${error.message}`);
    for (const r of data) found.add(r[key]);
  }
  return found;
}

const report = [];
/** Upserts rows by `key`; in a dry run only counts new vs existing. */
async function copy(table, rows, key = "id") {
  const prepared = rows.map((r) => {
    const row = rewrite({ ...r });
    if ("created_by" in row) row.created_by = null;
    return row;
  });
  const have = await existingIds(table, key, prepared.map((r) => r[key]));
  const inserts = prepared.filter((r) => !have.has(r[key])).length;
  report.push({ table, rows: prepared.length, new: inserts, update: prepared.length - inserts });
  if (!APPLY || !prepared.length) return;
  for (let i = 0; i < prepared.length; i += 200) {
    const { error } = await prod.from(table).upsert(prepared.slice(i, i + 200), { onConflict: key });
    if (error) throw new Error(`copying ${table}: ${error.message}`);
  }
}

/**
 * New parents go in as drafts first (their children don't exist yet), then get their real status.
 * Ones already in production keep their status throughout, so a re-run never hides them.
 */
async function copyWithStatus(table, rows, children) {
  const have = await existingIds(table, "id", ids(rows));
  const fresh = rows.filter((r) => !have.has(r.id));
  await copy(table, rows.map((r) => (have.has(r.id) ? r : { ...r, status: "draft", published_at: null })));
  for (const [childTable, childRows] of children) await copy(childTable, childRows);
  if (!APPLY) return;
  for (const f of fresh) {
    const { error } = await prod.from(table).update({ status: f.status, published_at: f.published_at }).eq("id", f.id);
    if (error) throw new Error(`publishing ${table} ${f.id}: ${error.message}`);
  }
}

const published = (q) => q.eq("status", "published");
const ids = (rows) => rows.map((r) => r.id);
const inIds = (column, list) => (q) => (list.length ? q.in(column, list) : q.eq(column, "00000000-0000-0000-0000-000000000000"));

// ── Practice content ──────────────────────────────────────────────────────────────────────────
const readingTests = await all(staging, "reading_tests", published);
const listeningTests = await all(staging, "listening_tests", published);
const writingTasks = await all(staging, "writing_tasks", published);
const speakingTopics = (await all(staging, "speaking_topics", published))
  // Parents before their follow-ups (parent_topic_id points at another topic).
  .sort((a, b) => Number(Boolean(a.parent_topic_id)) - Number(Boolean(b.parent_topic_id)));
const mockSets = (await all(staging, "mock_test_sets", (q) => q.in("status", ["published", "draft"])))
  .filter((s) => s.status === "published" || s.publish_on)
  .filter((s) => {
    const parts = [
      [s.reading_test_id, readingTests],
      [s.listening_test_id, listeningTests],
      [s.writing_t1_task_id, writingTasks],
      [s.writing_t2_task_id, writingTasks],
    ];
    return parts.every(([id, list]) => list.some((x) => x.id === id));
  });

await copyWithStatus("reading_tests", readingTests, [
  ["reading_passages", await all(staging, "reading_passages", inIds("test_id", ids(readingTests)))],
  ["reading_questions", await all(staging, "reading_questions", inIds("test_id", ids(readingTests)))],
]);
await copyWithStatus("listening_tests", listeningTests, [
  ["listening_sections", await all(staging, "listening_sections", inIds("test_id", ids(listeningTests)))],
  ["listening_questions", await all(staging, "listening_questions", inIds("test_id", ids(listeningTests)))],
]);
await copyWithStatus("writing_tasks", writingTasks, []);
await copyWithStatus("speaking_topics", speakingTopics, []);
await copyWithStatus("mock_test_sets", mockSets, []);

// ── Settings (opt-in): prices and costs are business decisions, so look at the diff first ─────
if (SETTINGS) {
  const settings = [
    ["plans", "id"],
    ["prices", "id"],
    ["credit_costs", "action_key"],
    ["country_regions", "country_code"],
    ["test_access_rules", "module"],
  ];
  for (const [table, key] of settings) {
    const from = await all(staging, table);
    const to = new Map((await all(prod, table)).map((r) => [r[key], r]));
    for (const row of from) {
      const there = to.get(row[key]);
      const changed = Object.keys(row).filter((c) => !["created_at", "updated_at"].includes(c) && JSON.stringify(row[c]) !== JSON.stringify(there?.[c]));
      if (!there) console.log(`  ${table} ${row[key]}: new`);
      else if (changed.length) console.log(`  ${table} ${row[key]}: ${changed.map((c) => `${c} ${JSON.stringify(there[c])} → ${JSON.stringify(row[c])}`).join("; ")}`);
    }
    // Production-only provider ids (live Razorpay/Paddle) are never overwritten by staging's.
    const rows = table === "prices" ? from.map((r) => ({ ...r, provider_price_id: to.get(r.id)?.provider_price_id ?? null })) : from;
    await copy(table, rows, key);
  }
}

// ── Files ──────────────────────────────────────────────────────────────────────────────────────
report.push({ table: "audio files (R2)", rows: audio.size, new: "-", update: "-" });
report.push({ table: "images (Storage)", rows: images.size, new: "-", update: "-" });
console.table(report);

if (APPLY) {
  if (audio.size) {
    if (!PROD_R2_BUCKET) throw new Error("Set PROD_R2_BUCKET to copy the audio.");
    const dir = mkdtempSync(join(tmpdir(), "prepora-audio-"));
    try {
      for (const key of audio) {
        const res = await fetch(`${STAGING_R2}/${key}`);
        if (!res.ok) throw new Error(`downloading audio ${key}: HTTP ${res.status}`);
        const file = join(dir, "clip");
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        execFileSync("npx", ["wrangler", "r2", "object", "put", `${PROD_R2_BUCKET}/${key}`, "--file", file, "--remote", "--content-type", res.headers.get("content-type") ?? "audio/mpeg"], { stdio: "inherit", shell: process.platform === "win32" });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  for (const { bucket, path } of images.values()) {
    const { data, error } = await staging.storage.from(bucket).download(path);
    if (error) throw new Error(`downloading image ${bucket}/${path}: ${error.message}`);
    const { error: upError } = await prod.storage.from(bucket).upload(path, data, { upsert: true, contentType: data.type || undefined });
    if (upError) throw new Error(`uploading image ${bucket}/${path}: ${upError.message}`);
  }
  console.log("Done. Check the counts above against the admin pages in production.");
} else {
  console.log("Dry run: nothing changed. Add --apply to copy.");
}
