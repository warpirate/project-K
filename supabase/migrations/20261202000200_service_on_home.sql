-- Owner picks which service tiles show on the New entry screen. Hidden tiles still come up in search.
alter table public.services add column on_home boolean not null default true;
