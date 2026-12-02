-- Owner can hide an account from the "Money now" list. It still works everywhere else
-- (entry buttons, expense and move pickers) and its money still counts in the totals.
alter table public.accounts add column hidden boolean not null default false;
