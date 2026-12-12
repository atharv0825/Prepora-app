-- A staff-built mock test finishes with Writing (20270114090000: no Speaking), but mock_tests
-- still said a completed one needs a Speaking band (mock_tests_check3, from 20261218090000), so
-- finishing one failed. Now: completed = an overall band, a finish time and, for the old
-- free-form mock test only, a Speaking band.
alter table public.mock_tests
  drop constraint mock_tests_check3,
  add constraint mock_tests_completed_check check (
    (status = 'completed') = ((speaking_band is not null or set_id is not null) and overall_band is not null and finished_at is not null)
  );
