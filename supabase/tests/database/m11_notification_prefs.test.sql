-- M11-F5: email preferences on profiles (20261223090000_notification_prefs.sql).
begin;
select plan(5);

insert into auth.users (id, email) values ('e3000000-0000-0000-0000-000000000001', 'prefs@prepora.test');
insert into public.profiles (id) values ('e3000000-0000-0000-0000-000000000001') on conflict (id) do nothing;

select is((select email_study_reminders from public.profiles where id = 'e3000000-0000-0000-0000-000000000001'), true, 'study reminders are on by default');
select is((select email_product_news from public.profiles where id = 'e3000000-0000-0000-0000-000000000001'), false, 'news and offers need an opt-in');
select ok(has_column_privilege('authenticated', 'public.profiles', 'email_study_reminders', 'UPDATE')
  and has_column_privilege('authenticated', 'public.profiles', 'email_product_news', 'UPDATE'), 'students can change both');

select set_config('request.jwt.claims', json_build_object('sub', 'e3000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;
update public.profiles set email_product_news = true where id = 'e3000000-0000-0000-0000-000000000001';
select is((select email_product_news from public.profiles where id = 'e3000000-0000-0000-0000-000000000001'), true, 'a student saves their own preference');
select throws_ok($$ update public.profiles set plan = 'gold' where id = 'e3000000-0000-0000-0000-000000000001' $$, '42501', null, 'and still can''t change their plan');
reset role;

select * from finish();
rollback;
