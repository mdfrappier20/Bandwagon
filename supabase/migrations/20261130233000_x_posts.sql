-- The Updates tab shows a club's X timeline, set from the embed code or link at publish.x.com.
alter table public.club_settings rename column x_posts to x_timeline_url;
alter table public.club_settings alter column x_timeline_url drop not null, alter column x_timeline_url drop default;
alter table public.club_settings alter column x_timeline_url type text using null;
