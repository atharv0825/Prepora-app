-- Listening like the real test: reading pauses in generated recordings.
--
-- Generated audio now has an announcer ("…you have 30 seconds to look at questions 1 to 5") and
-- the player stops after those lines for the reading time. The silence isn't in the file: the
-- generation saves where to stop, per section:
--
--   pauses: [{ "at_sec": 12.4, "seconds": 30, "kind": "preview", "from_q": 1, "to_q": 5 }, …]
--
-- Uploaded recordings carry their own pauses, so their list is empty (as is a section without
-- audio). get_listening_test returns it to the player; admin_get_listening_test to the builder,
-- which shows where the recording stops.

alter table public.listening_sections
  add column pauses jsonb not null default '[]'::jsonb
    check (jsonb_typeof(pauses) = 'array' and jsonb_array_length(pauses) <= 10);

comment on column public.listening_sections.pauses is
  'Generated audio only: where the player stops for reading time [{at_sec, seconds, kind: preview|mid, from_q, to_q}]. Empty for uploaded or no audio.';

-- Same trigger as before, plus: no audio or an uploaded recording → no pauses.
create or replace function public.listening_sections_before_audio()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.audio_url is null then
    new.audio_source := null;
    new.audio_hash := null;
    new.audio_chars := null;
    new.audio_generated_at := null;
    new.pauses := '[]'::jsonb;
  elsif tg_op = 'INSERT' then
    new.audio_source := coalesce(new.audio_source, 'uploaded');
  elsif new.audio_url is distinct from old.audio_url and new.audio_hash is not distinct from old.audio_hash then
    -- A new recording that didn't come with a new hash: an upload (the builder's manual upload
    -- only sends the URL and length).
    new.audio_source := 'uploaded';
    new.audio_hash := null;
    new.audio_chars := null;
    new.audio_generated_at := null;
  end if;
  if new.audio_source = 'uploaded' then
    new.audio_hash := null;
    new.audio_chars := null;
    new.audio_generated_at := null;
    new.pauses := '[]'::jsonb;
  end if;
  return new;
end;
$$;

revoke all on function public.listening_sections_before_audio() from public, anon, authenticated;

-- The player reads it (get_listening_test runs with the caller's rights).
grant select (pauses) on table public.listening_sections to authenticated;
grant all on table public.listening_sections to service_role;

create or replace function public.get_listening_test(p_test_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_test public.listening_tests%rowtype;
begin
  select * into v_test from public.listening_tests where id = p_test_id;
  if not found then
    raise exception 'test not found' using errcode = 'PT404';
  end if;
  if not public.has_plan(v_test.min_plan) and not public.is_staff() then
    raise exception 'this test needs the % plan', v_test.min_plan using errcode = 'PT403', detail = v_test.min_plan::text;
  end if;

  return jsonb_build_object(
    'test', jsonb_build_object('id', v_test.id, 'title', v_test.title, 'min_plan', v_test.min_plan, 'status', v_test.status),
    -- Only columns users may read; naming transcript here would fail with 42501.
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'order_no', s.order_no, 'title', s.title,
                                          'audio_url', s.audio_url, 'duration_sec', s.duration_sec,
                                          'pauses', s.pauses)
                       order by s.order_no)
      from public.listening_sections s where s.test_id = p_test_id
    ), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'section_id', q.section_id, 'q_no', q.q_no, 'q_type', q.q_type,
                                          'prompt', q.prompt, 'options', q.options)
                       order by q.q_no)
      from public.listening_questions q where q.test_id = p_test_id
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.get_listening_test(uuid) is
  'A Listening test with sections (audio, reading pauses) and questions, never answers or transcripts (M5-B2). Invoker rights. PT404/PT403.';

revoke all on function public.get_listening_test(uuid) from public, anon;
grant execute on function public.get_listening_test(uuid) to authenticated, service_role;

-- The builder: the same as 20261203120000 plus pauses.
create or replace function public.admin_get_listening_test(p_test_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_test public.listening_tests%rowtype;
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  select * into v_test from public.listening_tests where id = p_test_id;
  if not found then
    raise exception 'test not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'test', jsonb_build_object(
      'id', v_test.id, 'title', v_test.title, 'source', v_test.source, 'status', v_test.status,
      'min_plan', v_test.min_plan, 'published_at', v_test.published_at,
      'created_at', v_test.created_at, 'updated_at', v_test.updated_at),
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'order_no', s.order_no, 'title', s.title,
                                          'audio_url', s.audio_url, 'duration_sec', s.duration_sec,
                                          'transcript', s.transcript, 'updated_at', s.updated_at,
                                          'audio_source', s.audio_source, 'audio_hash', s.audio_hash,
                                          'audio_chars', s.audio_chars, 'audio_generated_at', s.audio_generated_at,
                                          'tts_voices', s.tts_voices, 'pauses', s.pauses)
                       order by s.order_no)
      from public.listening_sections s where s.test_id = p_test_id
    ), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'section_id', q.section_id, 'q_no', q.q_no, 'q_type', q.q_type,
               'prompt', q.prompt, 'options', q.options, 'answer', q.answer, 'explanation', q.explanation)
             order by q.q_no)
      from public.listening_questions q where q.test_id = p_test_id
    ), '[]'::jsonb),
    'tts_chars_used', coalesce((select sum(j.chars) from public.listening_audio_jobs j where j.test_id = p_test_id), 0)
  );
end;
$$;

revoke all on function public.admin_get_listening_test(uuid) from public, anon;
grant execute on function public.admin_get_listening_test(uuid) to authenticated, service_role;
