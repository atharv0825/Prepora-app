-- Difficulty and topic on every practice item (2026-12), so students can filter each section by
-- Normal / Medium / Hard and by topic (Environment, Education, …). Staff set both in the admin
-- builders, or with "Difficulty:" / "Topic:" lines in an imported draft.
--
--   1. content_difficulty enum: normal, medium, hard
--   2. difficulty (default medium) and topic (free text, optional) on reading_tests,
--      listening_tests, writing_tasks and speaking_topics
--
-- The tables' existing grants are table-level (select for anon/authenticated, writes for
-- authenticated through the staff RLS policies), so they cover the new columns: nothing to grant.

create type public.content_difficulty as enum ('normal', 'medium', 'hard');
comment on type public.content_difficulty is 'How hard a practice item is, for the students'' filters (2026-12).';

alter table public.reading_tests
  add column difficulty public.content_difficulty not null default 'medium',
  add column topic text check (topic is null or char_length(btrim(topic)) between 1 and 60);

alter table public.listening_tests
  add column difficulty public.content_difficulty not null default 'medium',
  add column topic text check (topic is null or char_length(btrim(topic)) between 1 and 60);

alter table public.writing_tasks
  add column difficulty public.content_difficulty not null default 'medium',
  add column topic text check (topic is null or char_length(btrim(topic)) between 1 and 60);

alter table public.speaking_topics
  add column difficulty public.content_difficulty not null default 'medium',
  add column topic text check (topic is null or char_length(btrim(topic)) between 1 and 60);

comment on column public.reading_tests.difficulty is 'Normal / Medium / Hard, for the students'' filter.';
comment on column public.reading_tests.topic is 'Topic for the students'' filter (e.g. Environment); optional.';
comment on column public.listening_tests.difficulty is 'Normal / Medium / Hard, for the students'' filter.';
comment on column public.listening_tests.topic is 'Topic for the students'' filter (e.g. Travel); optional.';
comment on column public.writing_tasks.difficulty is 'Normal / Medium / Hard, for the students'' filter.';
comment on column public.writing_tasks.topic is 'Topic for the students'' filter (e.g. Education); optional.';
comment on column public.speaking_topics.difficulty is 'Normal / Medium / Hard, for the students'' filter.';
comment on column public.speaking_topics.topic is 'Topic for the students'' filter (e.g. Hometown); optional.';
