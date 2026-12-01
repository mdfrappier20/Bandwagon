-- The X feed / Updates tab was removed. X stays as a plain social link.
alter table public.club_settings drop column if exists x_timeline_url;
