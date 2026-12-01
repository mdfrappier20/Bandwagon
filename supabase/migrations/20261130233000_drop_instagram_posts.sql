-- Instagram has no open feed, so the Updates tab uses the club's X account instead.
alter table public.club_settings drop column instagram_posts;
