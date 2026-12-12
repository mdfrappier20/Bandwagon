-- Extra links a club shares with fans: merch, partner teams, and so on.
create table public.club_links (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 100),
  url text not null check (url ~* '^https://[^\s]+$' and length(url) <= 500),
  description text check (description is null or length(description) <= 300),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index club_links_club_idx on public.club_links (club_id, sort_order);
alter table public.club_links enable row level security;
create policy "club admins manage links" on public.club_links for all to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin())
  with check (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());
create policy "public reads links of active clubs" on public.club_links for select
  using (exists (select 1 from public.clubs c where c.id = club_id and c.status = 'active'));
