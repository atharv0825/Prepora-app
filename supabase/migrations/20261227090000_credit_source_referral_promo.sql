-- M11.5-C1: two new kinds of credit grant, kept apart in the credit history and reports:
-- 'referral' (inviting a friend, M11.5-B1) and 'promo' (a promo code, M11.5-B2).
-- On their own: a new enum value can't be used in the transaction that adds it.
alter type public.credit_source add value if not exists 'referral';
alter type public.credit_source add value if not exists 'promo';
