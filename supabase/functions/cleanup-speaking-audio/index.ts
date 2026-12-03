// POST /functions/v1/cleanup-speaking-audio (M11-B3). Called once a day by pg_cron (through pg_net,
// see 20261224090000_speaking_audio_cleanup.sql), not by students. Deletes Speaking recordings older
// than 30 days through the Storage API, then empties those answers' audio_paths. Transcripts,
// scores and feedback stay.
//
// Protected by a shared secret: the header x-cleanup-secret must equal SPEAKING_AUDIO_CLEANUP_SECRET
// (at least 32 characters). Without the secret set, every call is refused (401).
//
// Setting it up in an environment (once):
//   1. supabase secrets set SPEAKING_AUDIO_CLEANUP_SECRET=<random, 32+ characters>
//   2. In the SQL editor:
//        select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
//        select vault.create_secret('<the same random value>', 'speaking_audio_cleanup_secret');
// Then `select public.run_speaking_audio_cleanup();` should answer 'requested'.
//
// Each call removes up to 5 rounds of 1000 files; anything left goes the next day.

import { errors } from "../_shared/errors.ts";
import { createHandler } from "../_shared/handler.ts";
import { sameSecret } from "../_shared/cleanup.ts";

const BUCKET = "speaking-audio";
const ROUNDS = 5;

Deno.serve(createHandler({ name: "cleanup-speaking-audio", auth: "none" }, async ({ req, admin }) => {
  if (!sameSecret(req.headers.get("x-cleanup-secret"), Deno.env.get("SPEAKING_AUDIO_CLEANUP_SECRET"))) {
    throw errors.unauthorized("Not allowed.");
  }
  const db = admin();

  let deleted = 0;
  for (let round = 0; round < ROUNDS; round++) {
    const { data: names, error } = await db.rpc("speaking_audio_expired", { p_limit: 1000 });
    if (error) throw error;
    const paths = (names ?? []) as string[];
    if (paths.length === 0) break;
    const { data: removed, error: rmError } = await db.storage.from(BUCKET).remove(paths);
    if (rmError) throw rmError;
    deleted += removed?.length ?? 0;
    if (paths.length < 1000) break;
  }

  const { data: cleared, error: clearError } = await db.rpc("speaking_audio_clear_expired");
  if (clearError) throw clearError;

  console.log(`[cleanup-speaking-audio] deleted ${deleted} file(s), cleared ${cleared ?? 0} answer(s)`);
  return { deleted, answers_cleared: cleared ?? 0 };
}));
