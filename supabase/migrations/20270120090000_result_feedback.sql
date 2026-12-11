-- M12-F3: "Was this band accurate?" and "Send feedback".
--
-- result_feedback holds both:
--   * a rating of one AI result: thumbs up / down, and on down a reason (too high, too low,
--     unhelpful) plus an optional note. One per student per result; it can be changed. The band
--     shown is copied from the result itself (never from the browser), so admin can line each
--     rating up with the exact submission and AI score (M12-A2).
--   * free-text feedback from the app menu ("general"), with an optional screenshot in the private
--     feedback-screenshots bucket.
-- Students write only through the two functions below (they check ownership); they can read their
-- own rows. Admins read everything.

create table public.result_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('writing_submission', 'speaking_response', 'speaking_session', 'general')),
  target_id uuid,
  band_shown numeric(3, 1) check (band_shown between 0 and 9),
  rating text check (rating in ('up', 'down')),
  reason text check (reason in ('too_high', 'too_low', 'unhelpful')),
  note text check (char_length(note) <= 1000),
  screenshot_path text check (char_length(screenshot_path) <= 300),
  page text check (char_length(page) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'general') = (target_id is null)),
  check (kind = 'general' or rating is not null),
  check (kind <> 'general' or char_length(btrim(coalesce(note, ''))) > 0),
  check (rating is distinct from 'up' or reason is null)
);

comment on table public.result_feedback is 'M12-F3: students'' ratings of AI results, and free-text feedback from the app menu.';

-- One rating per student per result (general feedback has no target, so any number).
create unique index result_feedback_one_per_result on public.result_feedback (user_id, kind, target_id) where target_id is not null;
create index result_feedback_created_idx on public.result_feedback (created_at desc);

alter table public.result_feedback enable row level security;

create policy "result_feedback: read own"
on public.result_feedback for select to authenticated
using (user_id = (select auth.uid()));

create policy "result_feedback: admins read all"
on public.result_feedback for select to authenticated
using (public.is_admin());

grant select on public.result_feedback to authenticated;
grant all on public.result_feedback to service_role;

-- ── Rate a result ────────────────────────────────────────────────────────────────────────────
create function public.rate_result(
  p_kind text,
  p_target_id uuid,
  p_rating text,
  p_reason text default null,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_band numeric;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_row public.result_feedback;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if p_rating not in ('up', 'down') then raise exception 'rating must be up or down' using errcode = '22023'; end if;
  if p_rating = 'up' and p_reason is not null then raise exception 'a reason only goes with thumbs down' using errcode = '22023'; end if;

  -- The result must be the caller's own; its band comes from the database.
  if p_kind = 'writing_submission' then
    select band into v_band from public.writing_submissions where id = p_target_id and user_id = v_uid;
  elsif p_kind = 'speaking_response' then
    select band into v_band from public.speaking_responses where id = p_target_id and user_id = v_uid;
  elsif p_kind = 'speaking_session' then
    select overall_band into v_band from public.speaking_sessions where id = p_target_id and user_id = v_uid and overall_band is not null;
  else
    raise exception 'unknown result kind' using errcode = '22023';
  end if;
  if not found then raise exception 'result not found' using errcode = 'P0002'; end if;

  insert into public.result_feedback (user_id, kind, target_id, band_shown, rating, reason, note)
  values (v_uid, p_kind, p_target_id, v_band, p_rating, case when p_rating = 'down' then p_reason end, case when p_rating = 'down' then v_note end)
  on conflict (user_id, kind, target_id) where target_id is not null do update
    set rating = excluded.rating,
        reason = excluded.reason,
        note = excluded.note,
        band_shown = excluded.band_shown,
        updated_at = now()
  returning * into v_row;

  return jsonb_build_object('rating', v_row.rating, 'reason', v_row.reason, 'note', v_row.note);
end;
$$;

revoke all on function public.rate_result(text, uuid, text, text, text) from public, anon;
grant execute on function public.rate_result(text, uuid, text, text, text) to authenticated, service_role;

-- ── Send feedback (app menu) ─────────────────────────────────────────────────────────────────
create function public.send_feedback(p_note text, p_page text default null, p_screenshot_path text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_recent integer;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if v_note is null then raise exception 'write a few words first' using errcode = '22023'; end if;
  -- A screenshot must sit in the sender's own folder.
  if p_screenshot_path is not null and split_part(p_screenshot_path, '/', 1) <> v_uid::text then
    raise exception 'screenshot not yours' using errcode = '42501';
  end if;
  -- Enough for honest use; stops a stuck button from flooding the table.
  select count(*) into v_recent from public.result_feedback
  where user_id = v_uid and kind = 'general' and created_at > now() - interval '1 hour';
  if v_recent >= 10 then raise exception 'too much feedback in an hour' using errcode = 'P0001'; end if;

  insert into public.result_feedback (user_id, kind, note, page, screenshot_path)
  values (v_uid, 'general', left(v_note, 1000), left(p_page, 300), p_screenshot_path)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.send_feedback(text, text, text) from public, anon;
grant execute on function public.send_feedback(text, text, text) to authenticated, service_role;

-- ── Screenshots: a private bucket, each student uploads to their own folder ──────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-screenshots', 'feedback-screenshots', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "feedback-screenshots: upload to own folder"
on storage.objects for insert to authenticated
with check (bucket_id = 'feedback-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "feedback-screenshots: admins read"
on storage.objects for select to authenticated
using (bucket_id = 'feedback-screenshots' and public.is_admin());
