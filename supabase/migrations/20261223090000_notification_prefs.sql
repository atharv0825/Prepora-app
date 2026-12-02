-- M11-F5: the student's email preferences (Settings → Notifications).
-- Prepora sends no emails yet; these record what the student agreed to, so the first emails
-- respect it. Study reminders are on by default (part of the service); product news is off
-- until the student turns it on (marketing needs an opt-in).

alter table public.profiles
  add column email_study_reminders boolean not null default true,
  add column email_product_news boolean not null default false;

comment on column public.profiles.email_study_reminders is 'Settings: email reminders about the study plan and the exam date (default on).';
comment on column public.profiles.email_product_news is 'Settings: emails about new features and offers (opt-in, default off).';

-- Students change their own preferences (RLS already limits updates to their own row).
grant update (email_study_reminders, email_product_news) on public.profiles to authenticated;
