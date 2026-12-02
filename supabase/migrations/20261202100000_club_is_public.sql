-- Clubs can be hidden from the public: not listed in Browse or Following, page and online sales closed to non-staff.
alter table public.clubs add column is_public boolean not null default true;
