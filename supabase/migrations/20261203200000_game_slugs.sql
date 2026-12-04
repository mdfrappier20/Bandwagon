-- Readable game addresses: /fixture/afc-reign/afc-columbia-vs-union-kc-dec-16-2026 instead of a long random id.
-- A game keeps its address even if it is later renamed or rescheduled, so shared links never break.
alter table public.games add column slug text;

create function private.make_game_slug(p_club uuid, p_title text, p_starts timestamptz, p_self uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  tz text;
  base text;
  cand text;
  n int := 1;
begin
  select coalesce(cs.timezone, 'America/Chicago') into tz from public.club_settings cs where cs.club_id = p_club;
  tz := coalesce(tz, 'America/Chicago');
  base := trim(both '-' from regexp_replace(lower(coalesce(p_title, 'game')), '[^a-z0-9]+', '-', 'g'));
  base := trim(both '-' from left(base, 60));
  if base = '' then base := 'game'; end if;
  base := base || '-' || to_char(p_starts at time zone tz, 'mon-fmdd-yyyy');
  cand := base;
  while exists (select 1 from public.games g where g.club_id = p_club and g.slug = cand and g.id is distinct from p_self) loop
    n := n + 1;
    cand := base || '-' || n;
  end loop;
  return cand;
end $$;

create function private.games_set_slug() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.slug is null or new.slug = '' then
    new.slug := private.make_game_slug(new.club_id, new.title, new.starts_at, new.id);
  end if;
  return new;
end $$;

create trigger games_set_slug before insert on public.games
  for each row execute function private.games_set_slug();

-- Existing games, oldest first so the earliest keeps the plain address.
do $$
declare g record;
begin
  for g in select id, club_id, title, starts_at from public.games where slug is null order by created_at, id loop
    update public.games set slug = private.make_game_slug(g.club_id, g.title, g.starts_at, g.id) where id = g.id;
  end loop;
end $$;

alter table public.games alter column slug set not null;
create unique index games_club_slug_key on public.games (club_id, slug);
