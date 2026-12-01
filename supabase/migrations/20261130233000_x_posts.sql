-- Instagram has no open feed. The Updates tab now shows X posts the club picks, stored in this column.
alter table public.club_settings rename column instagram_posts to x_posts;
