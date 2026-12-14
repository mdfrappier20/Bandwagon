-- Teams can have their own website. A team without one uses the club's (club_settings.website_url).
alter table public.club_teams add column if not exists website_url text;
