-- When the next mock test comes out, for the student's Mock test page (2026-12). Queued mock
-- tests are drafts, which students can't read; this tells them only the time: the earliest
-- queued Sunday (publish_on, 20270114090000) at 06:00 India time, and how many come out then.
create function public.next_mock_set_release()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in to see the next mock test' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'publish_on', s.publish_on,
      'at', (s.publish_on + time '06:00') at time zone 'Asia/Kolkata',
      'count', count(*)::integer)
    from public.mock_test_sets s
    where s.status = 'draft' and s.publish_on is not null
    group by s.publish_on
    order by s.publish_on
    limit 1);
end;
$$;

comment on function public.next_mock_set_release() is
  'The next queued mock test release: {publish_on, at (06:00 India time), count}, or null. Signed-in users.';

revoke all on function public.next_mock_set_release() from public, anon;
grant execute on function public.next_mock_set_release() to authenticated, service_role;
