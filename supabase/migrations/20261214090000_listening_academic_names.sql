-- Listening tests are named "Academic Test N", like Academic Reading (they were "Listening Test N").
-- The number still comes from test_no; admins can rename a test afterwards.
-- Existing tests with a generated-looking name ("Test 1", "Listening Test 2") are renamed; any
-- other title was chosen by an admin and stays.

create or replace function public.listening_tests_before_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- One lock for all Listening tests, so two created at once can't share a number.
    perform pg_advisory_xact_lock(hashtext('listening_tests.test_no'));
    select coalesce(max(test_no), 0) + 1 into new.test_no from public.listening_tests;
  else
    new.test_no := old.test_no; -- the number isn't edited by hand
  end if;
  if new.title is null or btrim(new.title) = '' then
    new.title := 'Academic Test ' || new.test_no;
  end if;
  return new;
end;
$$;

update public.listening_tests
set title = 'Academic Test ' || test_no
where btrim(title) ~* '^(listening )?test [0-9]+$';
