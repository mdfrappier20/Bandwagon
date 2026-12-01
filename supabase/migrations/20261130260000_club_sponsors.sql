-- Sponsors shown in a grid at the bottom of every club page tab.
create table public.club_sponsors (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  logo_path text,
  website_url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index club_sponsors_club_idx on public.club_sponsors(club_id, sort_order);
alter table public.club_sponsors enable row level security;
create policy "club admins manage sponsors" on public.club_sponsors for all
  using (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]))
  with check (private.is_club_member(club_id, array['owner'::club_role, 'admin'::club_role]));
create policy "HQ reads sponsors" on public.club_sponsors for select using (private.is_platform_admin());
create policy "public reads sponsors of active clubs" on public.club_sponsors for select
  using (exists (select 1 from public.clubs c where c.id = club_id and c.status = 'active'));
