-- Season ticket options (existing season_passes table) get formatted benefits, and a club-wide on-sale switch.
alter table public.season_passes
  add column benefits_html text,
  add column sort_order integer not null default 0;
alter table public.club_settings
  add column season_tickets_on_sale boolean not null default false;
