create type public.campaign_channel as enum ('email','push','sms');
create type public.campaign_status as enum ('draft','scheduled','sending','sent','cancelled');

-- Club settings (one row per club, created automatically)
create table public.club_settings (
  club_id uuid primary key references public.clubs(id) on delete cascade,
  timezone text not null default 'America/New_York',
  currency text not null default 'usd',
  description text,
  contact_email text,
  contact_phone text,
  address text,
  website_url text,
  social_links jsonb not null default '{}'::jsonb,
  refund_policy text,
  terms_url text,
  privacy_url text,
  max_tickets_per_order integer not null default 10 check (max_tickets_per_order > 0),
  allow_ticket_transfers boolean not null default true,
  custom_domain text,
  updated_at timestamptz not null default now()
);

-- Fans CRM (one record per fan per club)
create table public.fan_profiles (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  full_name text,
  phone text,
  marketing_opt_in boolean not null default false,
  source text,
  tags text[] not null default '{}',
  notes text,
  orders_count integer not null default 0,
  lifetime_spend_cents bigint not null default 0,
  first_seen_at timestamptz not null default now(),
  last_order_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index fan_profiles_club_email_idx on public.fan_profiles (club_id, lower(email));
create index on public.fan_profiles(user_id);
create index fan_profiles_tags_idx on public.fan_profiles using gin (tags);

create table public.audiences (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  description text,
  kind text not null default 'smart' check (kind in ('smart','static')),
  rules jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.audience_members (
  audience_id uuid not null references public.audiences(id) on delete cascade,
  fan_id uuid not null references public.fan_profiles(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  primary key (audience_id, fan_id)
);
create index on public.audiences(club_id);
create index on public.audience_members(fan_id);

-- Marketing and engagement
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  channel public.campaign_channel not null,
  name text not null,
  subject text,
  body text,
  audience_id uuid references public.audiences(id) on delete set null,
  status public.campaign_status not null default 'draft',
  scheduled_at timestamptz,
  sent_at timestamptz,
  stats jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  fan_id uuid references public.fan_profiles(id) on delete set null,
  status text not null default 'queued',
  provider_message_id text,
  sent_at timestamptz
);
create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios','android','web')),
  token text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  club_id uuid references public.clubs(id) on delete cascade,
  title text not null,
  body text,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.club_follows (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  club_id uuid not null references public.clubs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, club_id)
);
create table public.news_posts (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  title text not null,
  body text,
  image_path text,
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.banners (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  title text not null,
  image_path text,
  link_url text,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  sort_order integer not null default 0
);
create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  name text not null,
  logo_path text,
  link_url text,
  tier text,
  sort_order integer not null default 0,
  active boolean not null default true
);

-- Bandwagon HQ and system tables
create table public.audit_log (
  id bigint generated always as identity primary key,
  club_id uuid references public.clubs(id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity text,
  entity_id uuid,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log(club_id, created_at desc);

create table public.hq_club_notes (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  note text not null,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.club_onboarding_events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id) on delete cascade,
  event_type text not null,
  created_at timestamptz not null default now()
);
create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (key, value) values
  ('default_fee_bps', '200'::jsonb),
  ('minimum_fee_cents', '0'::jsonb);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('stripe','square','apple','google')),
  event_id text not null,
  event_type text,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);
create table public.wallet_registrations (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  device_library_identifier text not null,
  pass_type_identifier text not null,
  push_token text not null,
  created_at timestamptz not null default now(),
  unique (ticket_id, device_library_identifier)
);

create index on public.campaigns(club_id);
create index on public.campaign_recipients(campaign_id);
create index on public.push_devices(user_id);
create index on public.notifications(user_id, created_at desc);
create index on public.club_follows(club_id);
create index on public.news_posts(club_id);
create index on public.banners(club_id);
create index on public.sponsors(club_id);
create index on public.hq_club_notes(club_id);
create index on public.club_onboarding_events(club_id);
create index on public.wallet_registrations(ticket_id);

-- New clubs get a settings row and an onboarding event
create or replace function private.handle_new_club() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.club_members (club_id, user_id, role) values (new.id, new.created_by, 'owner');
  insert into public.club_billing (club_id) values (new.id);
  insert into public.club_settings (club_id) values (new.id);
  insert into public.club_onboarding_events (club_id, event_type) values (new.id, 'club_created');
  return new;
end $$;

-- RLS
alter table public.club_settings enable row level security;
alter table public.fan_profiles enable row level security;
alter table public.audiences enable row level security;
alter table public.audience_members enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_recipients enable row level security;
alter table public.push_devices enable row level security;
alter table public.notifications enable row level security;
alter table public.club_follows enable row level security;
alter table public.news_posts enable row level security;
alter table public.banners enable row level security;
alter table public.sponsors enable row level security;
alter table public.audit_log enable row level security;
alter table public.hq_club_notes enable row level security;
alter table public.club_onboarding_events enable row level security;
alter table public.platform_settings enable row level security;
alter table public.webhook_events enable row level security;
alter table public.wallet_registrations enable row level security;

do $$
declare t text;
begin
  foreach t in array array['club_settings','fan_profiles','audiences','audience_members','campaigns',
                           'campaign_recipients','news_posts','banners','sponsors'] loop
    execute format('create policy "club admins manage" on public.%I for all to authenticated
      using (private.is_club_member(club_id, array[''owner'',''admin'']::public.club_role[]))
      with check (private.is_club_member(club_id, array[''owner'',''admin'']::public.club_role[]))', t);
    execute format('create policy "HQ reads" on public.%I for select to authenticated
      using (private.is_platform_admin())', t);
  end loop;
end $$;

create policy "public sees club settings" on public.club_settings for select to anon, authenticated
  using (exists (select 1 from public.clubs c where c.id = club_id and c.status = 'active'));
create policy "public sees published news" on public.news_posts for select to anon, authenticated
  using (status = 'published');
create policy "public sees live banners" on public.banners for select to anon, authenticated
  using (active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now()));
create policy "public sees active sponsors" on public.sponsors for select to anon, authenticated
  using (active);

create policy "own devices" on public.push_devices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own notifications read" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own notifications mark read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own follows" on public.club_follows for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "club admins see who follows" on public.club_follows for select to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());

create policy "club admins and HQ read audit" on public.audit_log for select to authenticated
  using (private.is_club_member(club_id, array['owner','admin']::public.club_role[]) or private.is_platform_admin());
create policy "HQ manages notes" on public.hq_club_notes for all to authenticated
  using (private.is_platform_admin()) with check (private.is_platform_admin());
create policy "HQ reads onboarding" on public.club_onboarding_events for select to authenticated
  using (private.is_platform_admin());
create policy "HQ manages platform settings" on public.platform_settings for all to authenticated
  using (private.is_platform_admin()) with check (private.is_platform_admin());

-- Revenue per club (clubs see their own row, HQ sees all)
create view public.club_revenue_summary with (security_invoker = true) as
select
  c.id as club_id, c.name, c.slug, c.status, c.created_at as signed_up_at,
  b.fee_mode, b.fee_waived, b.platform_fee_bps,
  (select count(*) from public.orders o where o.club_id = c.id and o.status in ('paid','partially_refunded')) as paid_orders,
  (select coalesce(sum(o.total_cents), 0) from public.orders o where o.club_id = c.id and o.status in ('paid','partially_refunded')) as gross_cents,
  (select coalesce(sum(f.amount_cents), 0) from public.fee_ledger f where f.club_id = c.id) as net_platform_fee_cents,
  (select max(o.created_at) from public.orders o where o.club_id = c.id) as last_order_at
from public.clubs c
left join public.club_billing b on b.club_id = c.id;
revoke all on public.club_revenue_summary from anon;
