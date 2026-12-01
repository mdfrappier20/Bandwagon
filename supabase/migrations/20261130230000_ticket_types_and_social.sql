-- Ticket types are defined once per club (Settings) and copied onto every game automatically.
create table public.club_ticket_types (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  description text,
  price_cents integer not null check (price_cents >= 0),
  kind text not null default 'general' check (kind in ('general','vip','hospitality','family','concession','accessible','away')),
  max_per_order integer not null default 10 check (max_per_order > 0),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index club_ticket_types_club_idx on public.club_ticket_types(club_id);
alter table public.club_ticket_types enable row level security;
create policy "club admins manage ticket types" on public.club_ticket_types for all to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]))
  with check (private.is_club_member(club_id, array['owner','admin']::public.club_role[]));
create policy "HQ reads ticket types" on public.club_ticket_types for select to authenticated
  using (private.is_platform_admin());

alter table public.ticket_products
  add column ticket_type_id uuid references public.club_ticket_types(id) on delete set null;
create unique index ticket_products_game_type_uniq on public.ticket_products(game_id, ticket_type_id);

-- Existing per-game tickets become club ticket types (latest values win), then get linked.
insert into public.club_ticket_types (club_id, name, description, price_cents, kind, max_per_order, sort_order)
select distinct on (club_id, lower(name)) club_id, name, description, price_cents, kind, max_per_order, sort_order
from public.ticket_products
order by club_id, lower(name), created_at desc;

with ranked as (
  select p.id, t.id as tid,
         row_number() over (partition by p.game_id, t.id order by p.created_at) as rn
  from public.ticket_products p
  join public.club_ticket_types t on t.club_id = p.club_id and lower(t.name) = lower(p.name)
)
update public.ticket_products p set ticket_type_id = r.tid from ranked r where p.id = r.id and r.rn = 1;

-- A new game gets one ticket product per active ticket type.
create function private.games_add_ticket_products() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ticket_products (club_id, game_id, ticket_type_id, name, description, price_cents, kind, max_per_order, sort_order, active)
  select new.club_id, new.id, t.id, t.name, t.description, t.price_cents, t.kind, t.max_per_order, t.sort_order, true
  from public.club_ticket_types t
  where t.club_id = new.club_id and t.active
  on conflict (game_id, ticket_type_id) do nothing;
  return new;
end $$;
create trigger games_add_ticket_products after insert on public.games
  for each row execute function private.games_add_ticket_products();

-- Adding or editing a ticket type updates every upcoming game. Past games keep what they sold.
create function private.ticket_type_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.active then
    insert into public.ticket_products (club_id, game_id, ticket_type_id, name, description, price_cents, kind, max_per_order, sort_order, active)
    select new.club_id, g.id, new.id, new.name, new.description, new.price_cents, new.kind, new.max_per_order, new.sort_order, true
    from public.games g
    where g.club_id = new.club_id and g.status <> 'cancelled' and g.starts_at > now() - interval '6 hours'
    on conflict (game_id, ticket_type_id) do nothing;
  end if;
  if tg_op = 'UPDATE' then
    update public.ticket_products p
       set name = new.name, description = new.description, price_cents = new.price_cents, kind = new.kind,
           max_per_order = new.max_per_order, sort_order = new.sort_order,
           active = case when old.active is distinct from new.active then new.active else p.active end
      from public.games g
     where p.ticket_type_id = new.id and g.id = p.game_id and g.starts_at > now() - interval '6 hours';
  end if;
  return new;
end $$;
create trigger ticket_type_sync after insert or update on public.club_ticket_types
  for each row execute function private.ticket_type_sync();

-- Feeds (club_settings.social_links already exists from the core schema)
alter table public.club_settings
  add column youtube_channel_id text,
  add column instagram_posts jsonb not null default '[]'::jsonb;
