-- M12-A1: beta invites from admin → Waitlist.
--
-- Inviting sets waitlist.invited_at (what beta mode already checks, get_my_app_access) and the
-- admin panel then emails the invite (Cloudflare Email Sending, from hello@prepora.site). The email
-- is sent by the admin Worker, so its outcome is recorded afterwards with admin_record_invite_email.
-- People who aren't on the list can be invited by email (a waitlist row with source 'invite').
-- Every invite, resend and email outcome goes to the audit log.

alter table public.waitlist
  add column invite_emailed_at timestamptz,
  add column invite_email_error text check (char_length(invite_email_error) <= 300),
  add column invite_emails integer not null default 0 check (invite_emails >= 0);

comment on column public.waitlist.invite_emailed_at is 'M12-A1: when the latest invite email was accepted by the sender.';
comment on column public.waitlist.invite_email_error is 'M12-A1: why the latest invite email failed (null when it went out).';
comment on column public.waitlist.invite_emails is 'M12-A1: invite emails sent so far (first invite plus resends).';

-- Invite waitlist rows by id and/or new people by email. Rows already invited keep their first
-- invited_at (p_resend = true is the "Resend" button: no change, just another email).
-- Returns the rows to email: {id, email, newly_invited}.
create function public.admin_invite_waitlist(p_ids bigint[] default '{}', p_emails text[] default '{}', p_resend boolean default false)
returns table (id bigint, email text, newly_invited boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_admin uuid := auth.uid();
  v_email text;
  v_bad text;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) + coalesce(cardinality(p_emails), 0) > 200 then
    raise exception 'at most 200 invites at a time' using errcode = '22023';
  end if;

  -- New people: one waitlist row each (lower-case, like join_waitlist), invited below.
  foreach v_email in array coalesce(p_emails, '{}') loop
    v_email := lower(btrim(v_email));
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
      v_bad := v_email;
      exit;
    end if;
    insert into public.waitlist (email, source) values (v_email, 'invite') on conflict on constraint waitlist_email_key do nothing;
  end loop;
  if v_bad is not null then
    raise exception 'not an email address: %', v_bad using errcode = '22023';
  end if;

  return query
  with targets as (
    select w.id, w.invited_at is null as fresh from public.waitlist w
    where w.id = any (coalesce(p_ids, '{}'))
       or w.email = any (select lower(btrim(e)) from unnest(coalesce(p_emails, '{}')) e)
  ),
  updated as (
    update public.waitlist w
    set invited_at = coalesce(w.invited_at, now()),
        invited_by = case when w.invited_at is null then v_admin else w.invited_by end
    from targets t
    where w.id = t.id and (w.invited_at is null or p_resend)
    returning w.id, w.email, t.fresh as newly
  )
  select u.id, u.email, u.newly from updated u;
end;
$$;

comment on function public.admin_invite_waitlist(bigint[], text[], boolean) is
  'M12-A1: invites waitlist rows (ids) and new people (emails); with p_resend also returns rows already invited. Returns the rows to email. Admins only.';
revoke all on function public.admin_invite_waitlist(bigint[], text[], boolean) from public, anon;
grant execute on function public.admin_invite_waitlist(bigint[], text[], boolean) to authenticated, service_role;

-- What happened to one invite email; writes the audit entry for the invite.
create function public.admin_record_invite_email(p_id bigint, p_newly boolean, p_error text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  update public.waitlist w
  set invite_emailed_at = case when p_error is null then now() else w.invite_emailed_at end,
      invite_email_error = left(p_error, 300),
      invite_emails = w.invite_emails + case when p_error is null then 1 else 0 end
  where w.id = p_id;
  if not found then
    raise exception 'waitlist row not found' using errcode = 'P0002';
  end if;
  perform public.write_audit(
    case when p_newly then 'waitlist.invite' else 'waitlist.resend_invite' end,
    'waitlist',
    p_id::text,
    jsonb_build_object('emailed', p_error is null) || case when p_error is null then '{}'::jsonb else jsonb_build_object('error', left(p_error, 300)) end
  );
end;
$$;

comment on function public.admin_record_invite_email(bigint, boolean, text) is
  'M12-A1: records whether an invite email went out (or why not) and writes the audit entry. Admins only.';
revoke all on function public.admin_record_invite_email(bigint, boolean, text) from public, anon;
grant execute on function public.admin_record_invite_email(bigint, boolean, text) to authenticated, service_role;

-- Invited → signed up (an account with that email) → activated (did a scored practice).
create function public.admin_invite_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return (
    with invited as (
      select w.id, u.id as user_id
      from public.waitlist w
      left join auth.users u on lower(u.email) = w.email
      where w.invited_at is not null
    )
    select jsonb_build_object(
      'invited', count(*),
      'signed_up', count(*) filter (where i.user_id is not null),
      'activated', count(*) filter (
        where i.user_id is not null and (
          exists (select 1 from public.test_attempts t where t.user_id = i.user_id)
          or exists (select 1 from public.writing_submissions s where s.user_id = i.user_id)
          or exists (select 1 from public.speaking_responses r where r.user_id = i.user_id)
        )
      ),
      'email_failed', (select count(*) from public.waitlist w where w.invited_at is not null and w.invite_email_error is not null)
    )
    from invited i
  );
end;
$$;

comment on function public.admin_invite_stats() is 'M12-A1: invited, signed up, activated and failed invite emails. Admins only.';
revoke all on function public.admin_invite_stats() from public, anon;
grant execute on function public.admin_invite_stats() to authenticated, service_role;
