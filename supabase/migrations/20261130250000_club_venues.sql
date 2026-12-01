-- Venues belong to a club: name, address, facilities offered and rules (formatted text).
create table public.club_venues (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  address text,
  facilities text[] not null default '{}',
  rules_html text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index club_venues_club_idx on public.club_venues(club_id, sort_order);
alter table public.club_venues enable row level security;

create policy "club admins manage venues" on public.club_venues for all
  using (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]))
  with check (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]));
create policy "HQ reads venues" on public.club_venues for select using (private.is_platform_admin());
create policy "public reads venues of active clubs" on public.club_venues for select
  using (exists (select 1 from public.clubs c where c.id = club_id and c.status = 'active'));
