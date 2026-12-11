-- M12-B4 (c): how full the Free plan is. The database and file storage sizes against the Free
-- plan's limits (500 MB database, 1 GB files), for admin → Dashboard (warns at 70 %) and the nightly
-- backup workflow (fails, so GitHub emails, at 70 %). Limits are arguments with Free defaults, so
-- moving to Pro only changes the caller.

create or replace function public.admin_storage_usage(
  p_db_limit_bytes bigint default 500 * 1024 * 1024,
  p_storage_limit_bytes bigint default 1024 * 1024 * 1024
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_db bigint;
  v_storage bigint;
begin
  -- The service role (the backup workflow) has no auth.uid(); everyone else must be an admin.
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if auth.uid() is null and coalesce(auth.role(), '') <> 'service_role' and current_user <> 'postgres' then
    raise exception 'admins only' using errcode = '42501';
  end if;

  v_db := pg_catalog.pg_database_size(pg_catalog.current_database());
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into v_storage from storage.objects o;

  return jsonb_build_object(
    'db_bytes', v_db,
    'db_limit_bytes', p_db_limit_bytes,
    'storage_bytes', v_storage,
    'storage_limit_bytes', p_storage_limit_bytes
  );
end;
$$;

revoke execute on function public.admin_storage_usage(bigint, bigint) from public, anon;
grant execute on function public.admin_storage_usage(bigint, bigint) to authenticated, service_role;
