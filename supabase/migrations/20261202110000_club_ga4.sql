-- Each club can add its own Google Analytics 4 Measurement ID (G-XXXXXXXXXX). It is public by design, like on any website.
alter table public.club_settings
  add column ga4_measurement_id text check (ga4_measurement_id is null or ga4_measurement_id ~ '^G-[A-Z0-9]{4,20}$');
