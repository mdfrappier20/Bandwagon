
-- Lock down the helper created by the "auto RLS" setting
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- Private schema for helpers (not exposed through the API)
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Enums
create type public.club_role as enum ('owner','admin','scanner');
create type public.fee_mode as enum ('absorb','pass_on');
create type public.club_status as enum ('active','suspended');
create type public.game_status as enum ('draft','on_sale','closed','cancelled');
create type public.order_status as enum ('pending','paid','refunded','partially_refunded','cancelled');
create type public.ticket_status as enum ('valid','used','void','transferred');

-- Platform owner (Bandwagon HQ) and profiles
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- Clubs (public-facing data plus branding)
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null,
  logo_path text,
  primary_color text not null default '#1D4ED8' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text not null default '#F59E0B' check (secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  status public.club_status not null default 'active',
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.clubs enable row level security;

-- Billing settings: fee mode, rate, waiver (kept private from the public club page)
create table public.club_billing (
  club_id uuid primary key references public.clubs(id) on delete cascade,
  fee_mode public.fee_mode not null default 'absorb',
  platform_fee_bps integer not null default 200 check (platform_fee_bps between 0 and 10000),
  fee_waived boolean not null default false,
  fee_waived_reason text,
  fee_waived_by uuid references auth.users(id),
  fee_waived_at timestamptz,
  stripe_account_id text,
  square_merchant_id text,
  updated_at timestamptz not null default now()
);
alter table public.club_billing enable row level security;

create table public.club_members (
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.club_role not null,
  created_at timestamptz not null default now(),
  primary key (club_id, user_id)
);
create index club_members_user_idx on public.club_members(user_id);
alter table public.club_members enable row level security;

-- Games, ticket products
create table public.games (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  title text not null,
  opponent text,
  venue text,
  starts_at timestamptz not null,
  status public.game_status not null default 'draft',
  created_at timestamptz not null default now()
);
create index games_club_idx on public.games(club_id, starts_at);
alter table public.games enable row level security;

create table public.ticket_products (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  name text not null,
  price_cents integer not null check (price_cents >= 0),
  quantity integer check (quantity is null or quantity >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index ticket_products_game_idx on public.ticket_products(game_id);
alter table public.ticket_products enable row level security;

-- Orders, tickets, scans, fee ledger (written by server functions only)
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id),
  game_id uuid references public.games(id),
  buyer_id uuid not null references auth.users(id),
  status public.order_status not null default 'pending',
  currency text not null default 'usd',
  subtotal_cents integer not null check (subtotal_cents >= 0),
  booking_fee_cents integer not null default 0 check (booking_fee_cents >= 0),
  platform_fee_cents integer not null default 0 check (platform_fee_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  fee_mode_applied public.fee_mode,
  fee_waived_applied boolean not null default false,
  provider text check (provider in ('stripe','square')),
  provider_payment_id text,
  created_at timestamptz not null default now()
);
create index orders_club_idx on public.orders(club_id, created_at desc);
create index orders_buyer_idx on public.orders(buyer_id);
alter table public.orders enable row level security;

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id),
  game_id uuid not null references public.games(id),
  order_id uuid references public.orders(id),
  ticket_product_id uuid references public.ticket_products(id),
  holder_id uuid references auth.users(id),
  seat_label text,
  qr_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  status public.ticket_status not null default 'valid',
  apple_pass_id text,
  google_pass_id text,
  last_scanned_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index tickets_one_per_seat_per_game on public.tickets(game_id, seat_label) where seat_label is not null and status <> 'void';
create index tickets_holder_idx on public.tickets(holder_id);
create index tickets_game_idx on public.tickets(game_id);
create index tickets_order_idx on public.tickets(order_id);
alter table public.tickets enable row level security;

create table public.ticket_scans (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  club_id uuid not null references public.clubs(id),
  scanned_by uuid references auth.users(id),
  result text not null check (result in ('valid','already_used','void','wrong_game','not_found')),
  scanned_at timestamptz not null default now()
);
create index ticket_scans_ticket_idx on public.ticket_scans(ticket_id);
create index ticket_scans_club_idx on public.ticket_scans(club_id, scanned_at desc);
alter table public.ticket_scans enable row level security;

create table public.fee_ledger (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id),
  order_id uuid not null references public.orders(id),
  entry_type text not null check (entry_type in ('charge','refund')),
  fee_bps_applied integer not null,
  amount_cents integer not null,
  waived boolean not null default false,
  fee_mode public.fee_mode,
  created_at timestamptz not null default now()
);
create index fee_ledger_club_idx on public.fee_ledger(club_id, created_at desc);
create index fee_ledger_order_idx on public.fee_ledger(order_id);
alter table public.fee_ledger enable row level security;

-- Helper functions
create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()))
$$;

create function private.is_club_member(p_club uuid, p_roles public.club_role[] default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.club_members m
    where m.club_id = p_club and m.user_id = (select auth.uid())
      and (p_roles is null or m.role = any (p_roles))
  )
$$;

-- Platform fee in cents for a club: zero when waived, otherwise rate x subtotal
create function private.platform_fee_cents(p_club uuid, p_subtotal integer) returns integer
language sql stable security definer set search_path = '' as $$
  select case when b.fee_waived then 0
              else round(p_subtotal * b.platform_fee_bps / 10000.0)::integer end
  from public.club_billing b where b.club_id = p_club
$$;
revoke all on function private.is_platform_admin() from public;
revoke all on function private.is_club_member(uuid, public.club_role[]) from public;
revoke all on function private.platform_fee_cents(uuid, integer) from public;
grant execute on function private.is_platform_admin() to authenticated;
grant execute on function private.is_club_member(uuid, public.club_role[]) to authenticated;
grant execute on function private.platform_fee_cents(uuid, integer) to service_role;

-- Triggers
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_new_club() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.club_members (club_id, user_id, role) values (new.id, new.created_by, 'owner');
  insert into public.club_billing (club_id) values (new.id);
  return new;
end $$;
create trigger on_club_created after insert on public.clubs
  for each row execute function private.handle_new_club();

-- Only the platform owner (or server code) may change rate, waiver or provider accounts
create function private.guard_club_billing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not private.is_platform_admin() then
    if new.platform_fee_bps is distinct from old.platform_fee_bps
       or new.fee_waived is distinct from old.fee_waived
       or new.fee_waived_reason is distinct from old.fee_waived_reason
       or new.fee_waived_by is distinct from old.fee_waived_by
       or new.fee_waived_at is distinct from old.fee_waived_at
       or new.stripe_account_id is distinct from old.stripe_account_id
       or new.square_merchant_id is distinct from old.square_merchant_id then
      raise exception 'Only Bandwagon HQ can change fee rate, waiver or payment accounts';
    end if;
  elsif new.fee_waived is distinct from old.fee_waived then
    new.fee_waived_by := (select auth.uid());
    new.fee_waived_at := case when new.fee_waived then now() else null end;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_club_billing before update on public.club_billing
  for each row execute function private.guard_club_billing();

-- RLS policies
create policy "own platform admin row" on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

create policy "own profile" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.is_platform_admin());
create policy "update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "public sees active clubs" on public.clubs for select to anon, authenticated
  using (status = 'active');
create policy "members see own club" on public.clubs for select to authenticated
  using (private.is_club_member(id) or private.is_platform_admin());
create policy "signed-in user creates club" on public.clubs for insert to authenticated
  with check (created_by = (select auth.uid()) and status = 'active');
create policy "club admins edit branding" on public.clubs for update to authenticated
  using (private.is_club_member(id, array['owner','admin']::public.club_role[]) or private.is_platform_admin())
  with check (private.is_club_member(id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());

create policy "club admins read billing" on public.club_billing for select to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());
create policy "club admins update billing" on public.club_billing for update to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin())
  with check (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());

create policy "members see team" on public.club_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_club_member(club_id) or private.is_platform_admin());
create policy "owners manage team" on public.club_members for all to authenticated
  using (private.is_club_member(club_id, array['owner']::public.club_role[]) or private.is_platform_admin())
  with check (private.is_club_member(club_id, array['owner']::public.club_role[]) or private.is_platform_admin());

create policy "public sees live games" on public.games for select to anon, authenticated
  using (status <> 'draft');
create policy "members see all games" on public.games for select to authenticated
  using (private.is_club_member(club_id) or private.is_platform_admin());
create policy "club admins manage games" on public.games for all to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]))
  with check (private.is_club_member(club_id, array['owner','admin']::public.club_role[]));

create policy "public sees active products" on public.ticket_products for select to anon, authenticated
  using (active);
create policy "members see all products" on public.ticket_products for select to authenticated
  using (private.is_club_member(club_id) or private.is_platform_admin());
create policy "club admins manage products" on public.ticket_products for all to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]))
  with check (private.is_club_member(club_id, array['owner','admin']::public.club_role[]));

create policy "buyer or club or HQ sees orders" on public.orders for select to authenticated
  using (buyer_id = (select auth.uid())
         or private.is_club_member(club_id, array['owner','admin']::public.club_role[])
         or private.is_platform_admin());

create policy "holder or club or HQ sees tickets" on public.tickets for select to authenticated
  using (holder_id = (select auth.uid())
         or private.is_club_member(club_id)
         or private.is_platform_admin());

create policy "club or HQ sees scans" on public.ticket_scans for select to authenticated
  using (private.is_club_member(club_id) or private.is_platform_admin());

create policy "club admins and HQ see fee ledger" on public.fee_ledger for select to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());

-- Logo storage: public read, writes only by that club's owners/admins (folder = club id)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('club-logos', 'club-logos', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy "club admins upload logos" on storage.objects for insert to authenticated
  with check (bucket_id = 'club-logos'
              and private.is_club_member(((storage.foldername(name))[1])::uuid, array['owner','admin']::public.club_role[]));
create policy "club admins replace logos" on storage.objects for update to authenticated
  using (bucket_id = 'club-logos'
         and private.is_club_member(((storage.foldername(name))[1])::uuid, array['owner','admin']::public.club_role[]));
create policy "club admins delete logos" on storage.objects for delete to authenticated
  using (bucket_id = 'club-logos'
         and private.is_club_member(((storage.foldername(name))[1])::uuid, array['owner','admin']::public.club_role[]));
