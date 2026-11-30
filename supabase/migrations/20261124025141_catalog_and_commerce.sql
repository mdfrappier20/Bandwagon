create type public.membership_status as enum ('active','past_due','cancelled','expired');

-- Teams, venues and optional reserved seating
create table public.club_teams (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  sport text,
  logo_path text,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.venues (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  address text,
  capacity integer check (capacity is null or capacity >= 0),
  created_at timestamptz not null default now()
);
create table public.venue_sections (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  capacity integer check (capacity is null or capacity >= 0),
  reserved_seating boolean not null default false,
  sort_order integer not null default 0
);
create table public.seats (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.venue_sections(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  row_label text not null,
  seat_number text not null,
  unique (section_id, row_label, seat_number)
);

alter table public.games
  add column team_id uuid references public.club_teams(id) on delete set null,
  add column venue_id uuid references public.venues(id) on delete set null,
  add column competition text,
  add column is_home boolean not null default true,
  add column description text,
  add column image_path text,
  add column opponent_logo_path text,
  add column sales_open_at timestamptz,
  add column sales_close_at timestamptz,
  add column capacity integer check (capacity is null or capacity >= 0);

alter table public.ticket_products
  add column kind text not null default 'general' check (kind in ('general','vip','hospitality','family','concession','accessible','away')),
  add column description text,
  add column section_id uuid references public.venue_sections(id) on delete set null,
  add column max_per_order integer not null default 10 check (max_per_order > 0),
  add column sale_starts_at timestamptz,
  add column sale_ends_at timestamptz,
  add column sort_order integer not null default 0;

-- Season tickets, bundles, add-ons, memberships
create table public.season_passes (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  team_id uuid references public.club_teams(id) on delete set null,
  section_id uuid references public.venue_sections(id) on delete set null,
  name text not null,
  season_label text,
  description text,
  price_cents integer not null check (price_cents >= 0),
  quantity integer check (quantity is null or quantity >= 0),
  sale_starts_at timestamptz,
  sale_ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.season_pass_games (
  season_pass_id uuid not null references public.season_passes(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  primary key (season_pass_id, game_id)
);
create table public.bundles (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  description text,
  price_cents integer not null check (price_cents >= 0),
  quantity integer check (quantity is null or quantity >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.bundle_items (
  id uuid primary key default gen_random_uuid(),
  bundle_id uuid not null references public.bundles(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  ticket_product_id uuid not null references public.ticket_products(id) on delete cascade,
  quantity integer not null default 1 check (quantity > 0)
);
create table public.addons (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  game_id uuid references public.games(id) on delete cascade,
  name text not null,
  description text,
  kind text not null default 'extra',
  price_cents integer not null check (price_cents >= 0),
  quantity integer check (quantity is null or quantity >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  description text,
  price_cents integer not null check (price_cents >= 0),
  billing_interval text not null default 'year' check (billing_interval in ('month','year','season','one_time')),
  benefits jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  code text not null,
  description text,
  discount_type text not null check (discount_type in ('percent','fixed')),
  amount integer not null check (amount > 0),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  redeemed_count integer not null default 0,
  per_user_limit integer not null default 1,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index promo_codes_club_code_idx on public.promo_codes (club_id, upper(code));

-- Orders: discounts, line items, refunds
alter table public.orders
  add column promo_code_id uuid references public.promo_codes(id) on delete set null,
  add column discount_cents integer not null default 0 check (discount_cents >= 0),
  add column refunded_cents integer not null default 0 check (refunded_cents >= 0),
  add column buyer_email text;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  club_id uuid not null references public.clubs(id),
  item_type text not null check (item_type in ('ticket','season_pass','bundle','addon','membership')),
  ticket_product_id uuid references public.ticket_products(id),
  season_pass_id uuid references public.season_passes(id),
  bundle_id uuid references public.bundles(id),
  addon_id uuid references public.addons(id),
  membership_plan_id uuid references public.membership_plans(id),
  game_id uuid references public.games(id),
  description text,
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0),
  created_at timestamptz not null default now()
);
create table public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_code_id uuid not null references public.promo_codes(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  discount_cents integer not null check (discount_cents >= 0),
  created_at timestamptz not null default now()
);
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  plan_id uuid not null references public.membership_plans(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  status public.membership_status not null default 'active',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  order_id uuid references public.orders(id),
  provider_subscription_id text,
  created_at timestamptz not null default now()
);
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  club_id uuid not null references public.clubs(id),
  amount_cents integer not null check (amount_cents > 0),
  platform_fee_refunded_cents integer not null default 0 check (platform_fee_refunded_cents >= 0),
  reason text,
  provider_refund_id text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table public.ticket_transfers (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  from_user_id uuid not null references auth.users(id),
  to_email text not null,
  to_user_id uuid references auth.users(id),
  status text not null default 'pending' check (status in ('pending','accepted','cancelled','expired')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create table public.waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  ticket_product_id uuid references public.ticket_products(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  unique (game_id, user_id)
);

alter table public.tickets
  add column seat_id uuid references public.seats(id) on delete set null,
  add column season_pass_id uuid references public.season_passes(id) on delete set null,
  add column bundle_id uuid references public.bundles(id) on delete set null,
  add column is_comp boolean not null default false,
  add column comp_reason text,
  add column comp_issued_by uuid references auth.users(id);
create unique index tickets_one_seat_per_game on public.tickets (game_id, seat_id) where seat_id is not null and status <> 'void';

-- Indexes on foreign keys
create index on public.club_teams(club_id);
create index on public.venues(club_id);
create index on public.venue_sections(venue_id);
create index on public.seats(section_id);
create index on public.games(team_id);
create index on public.games(venue_id);
create index on public.season_passes(club_id);
create index on public.season_pass_games(game_id);
create index on public.bundles(club_id);
create index on public.bundle_items(bundle_id);
create index on public.addons(club_id);
create index on public.membership_plans(club_id);
create index on public.promo_codes(club_id);
create index on public.order_items(order_id);
create index on public.promo_redemptions(promo_code_id);
create index on public.memberships(club_id);
create index on public.memberships(user_id);
create index on public.refunds(order_id);
create index on public.ticket_transfers(ticket_id);
create index on public.waitlist_entries(game_id);
create index on public.tickets(seat_id);

-- RLS on every new table
alter table public.club_teams enable row level security;
alter table public.venues enable row level security;
alter table public.venue_sections enable row level security;
alter table public.seats enable row level security;
alter table public.season_passes enable row level security;
alter table public.season_pass_games enable row level security;
alter table public.bundles enable row level security;
alter table public.bundle_items enable row level security;
alter table public.addons enable row level security;
alter table public.membership_plans enable row level security;
alter table public.promo_codes enable row level security;
alter table public.order_items enable row level security;
alter table public.promo_redemptions enable row level security;
alter table public.memberships enable row level security;
alter table public.refunds enable row level security;
alter table public.ticket_transfers enable row level security;
alter table public.waitlist_entries enable row level security;

-- Club admins manage, Bandwagon HQ can read
do $$
declare t text;
begin
  foreach t in array array['club_teams','venues','venue_sections','seats','season_passes','season_pass_games',
                           'bundles','bundle_items','addons','membership_plans','promo_codes'] loop
    execute format('create policy "club admins manage" on public.%I for all to authenticated
      using (private.is_club_member(club_id, array[''owner'',''admin'']::public.club_role[]))
      with check (private.is_club_member(club_id, array[''owner'',''admin'']::public.club_role[]))', t);
    execute format('create policy "HQ reads" on public.%I for select to authenticated
      using (private.is_platform_admin())', t);
  end loop;
end $$;

-- Public (fan-facing) reads
create policy "public sees active teams" on public.club_teams for select to anon, authenticated using (active);
create policy "public sees venues" on public.venues for select to anon, authenticated using (true);
create policy "public sees sections" on public.venue_sections for select to anon, authenticated using (true);
create policy "public sees seats" on public.seats for select to anon, authenticated using (true);
create policy "public sees active season passes" on public.season_passes for select to anon, authenticated using (active);
create policy "public sees season pass games" on public.season_pass_games for select to anon, authenticated using (true);
create policy "public sees active bundles" on public.bundles for select to anon, authenticated using (active);
create policy "public sees bundle items" on public.bundle_items for select to anon, authenticated using (true);
create policy "public sees active addons" on public.addons for select to anon, authenticated using (active);
create policy "public sees active plans" on public.membership_plans for select to anon, authenticated using (active);

-- Order-related (written by server functions only)
create policy "buyer club HQ see items" on public.order_items for select to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[])
         or private.is_platform_admin()
         or exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = (select auth.uid())));
create policy "club HQ see redemptions" on public.promo_redemptions for select to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());
create policy "holder club HQ see memberships" on public.memberships for select to authenticated
  using (user_id = (select auth.uid())
         or private.is_club_member(club_id, array['owner','admin']::public.club_role[])
         or private.is_platform_admin());
create policy "buyer club HQ see refunds" on public.refunds for select to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[])
         or private.is_platform_admin()
         or exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = (select auth.uid())));
create policy "parties club HQ see transfers" on public.ticket_transfers for select to authenticated
  using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid())
         or private.is_club_member(club_id, array['owner','admin']::public.club_role[])
         or private.is_platform_admin());
create policy "fan joins waitlist" on public.waitlist_entries for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "fan leaves waitlist" on public.waitlist_entries for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "fan club HQ see waitlist" on public.waitlist_entries for select to authenticated
  using (user_id = (select auth.uid())
         or private.is_club_member(club_id, array['owner','admin']::public.club_role[])
         or private.is_platform_admin());
