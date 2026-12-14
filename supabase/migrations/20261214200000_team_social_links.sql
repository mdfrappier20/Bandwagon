-- Teams can have their own social links. A team without any uses the club's.
alter table public.club_teams add column if not exists social_links jsonb not null default '{}'::jsonb;
