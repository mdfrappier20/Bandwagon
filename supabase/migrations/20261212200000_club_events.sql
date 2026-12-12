-- Non-game events a club advertises: fundraisers, socials, camps and so on.
create table public.club_events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 150),
  description text check (description is null or length(description) <= 5000),
  is_online boolean not null default false,
  starts_at timestamptz not null,
  ends_at timestamptz,
  address text check (address is null or length(address) <= 300),
  online_url text check (online_url is null or (online_url ~* '^https://[^\s]+$' and length(online_url) <= 500)),
  signup_url text check (signup_url is null or (signup_url ~* '^https://[^\s]+$' and length(signup_url) <= 500)),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 6),
  published boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index club_events_club_idx on public.club_events (club_id, starts_at);
alter table public.club_events enable row level security;

create policy "club admins manage events" on public.club_events for all to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin())
  with check (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());
create policy "public reads published events" on public.club_events for select
  using (published and exists (select 1 from public.clubs c where c.id = club_id and c.status = 'active'));
