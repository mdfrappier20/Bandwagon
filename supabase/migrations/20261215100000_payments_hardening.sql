-- Payments hardening: payout gate for selling, protected Stripe status flags, checkout consent records,
-- chargeback (dispute) tracking with automatic ticket revocation, and duplicate-safe refunds.

-- 1. Clubs need both card payments and payouts switched on in Stripe before they can sell.
alter table public.club_billing add column if not exists stripe_payouts_enabled boolean not null default false;

-- Club admins could previously flip the Stripe status flags themselves through the API. Only server code
-- (and HQ) may change them now.
create or replace function private.guard_club_billing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not private.is_platform_admin() then
    if new.platform_fee_bps is distinct from old.platform_fee_bps
       or new.fee_waived is distinct from old.fee_waived
       or new.fee_waived_reason is distinct from old.fee_waived_reason
       or new.fee_waived_by is distinct from old.fee_waived_by
       or new.fee_waived_at is distinct from old.fee_waived_at
       or new.stripe_account_id is distinct from old.stripe_account_id
       or new.square_merchant_id is distinct from old.square_merchant_id
       or new.stripe_charges_enabled is distinct from old.stripe_charges_enabled
       or new.stripe_payouts_enabled is distinct from old.stripe_payouts_enabled then
      raise exception 'Only Bandwagon HQ can change fee rate, waiver or payment accounts';
    end if;
  elsif new.fee_waived is distinct from old.fee_waived then
    new.fee_waived_by := (select auth.uid());
    new.fee_waived_at := case when new.fee_waived then now() else null end;
  end if;
  new.updated_at := now();
  return new;
end $$;

create function private.club_can_sell(p_club uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select b.stripe_account_id is not null and b.stripe_charges_enabled and b.stripe_payouts_enabled
                     from public.club_billing b where b.club_id = p_club), false)
$$;
revoke all on function private.club_can_sell(uuid) from public;

-- Games can't be put on sale, and season tickets or memberships can't be switched on, until Stripe is ready.
-- Server code (no signed-in user) is not blocked, so fulfilment and maintenance keep working.
create function private.guard_game_on_sale() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'on_sale' and (tg_op = 'INSERT' or old.status is distinct from 'on_sale')
     and (select auth.uid()) is not null and not private.club_can_sell(new.club_id) then
    raise exception 'Finish connecting Stripe (card payments and payouts) before putting tickets on sale.';
  end if;
  return new;
end $$;
create trigger guard_game_on_sale before insert or update of status on public.games
  for each row execute function private.guard_game_on_sale();

create function private.guard_club_sales_switches() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not private.club_can_sell(new.club_id)
     and ((new.season_tickets_on_sale and (tg_op = 'INSERT' or not old.season_tickets_on_sale))
       or (new.memberships_on_sale and (tg_op = 'INSERT' or not old.memberships_on_sale))) then
    raise exception 'Finish connecting Stripe (card payments and payouts) before selling season tickets or memberships.';
  end if;
  return new;
end $$;
create trigger guard_club_sales_switches before insert or update on public.club_settings
  for each row execute function private.guard_club_sales_switches();

-- 2. Checkout consent: one row per checkout started, linked to the order once Stripe confirms payment.
create table public.checkout_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  buyer_email text,
  club_id uuid references public.clubs(id),
  kind text not null check (kind in ('tickets', 'season_pass', 'membership', 'donation')),
  target_id uuid,                       -- game, season pass, membership plan or club (donations)
  policy_version text not null,
  terms_text text not null,             -- the exact wording the buyer ticked
  ip_address text,
  user_agent text,
  checkout_session_id text,
  order_id uuid references public.orders(id),
  agreed_at timestamptz not null default now()
);
create index checkout_consents_session_idx on public.checkout_consents (checkout_session_id);
create index checkout_consents_order_idx on public.checkout_consents (order_id) where order_id is not null;
create index checkout_consents_user_idx on public.checkout_consents (user_id, agreed_at desc);
alter table public.checkout_consents enable row level security;
create policy "consent records for the buyer, club admins and HQ" on public.checkout_consents for select to authenticated
  using (user_id = (select auth.uid())
         or (club_id is not null and private.is_club_member(club_id, array['owner','admin']::public.club_role[]))
         or private.is_platform_admin());
-- Written only by server code (service role); no insert, update or delete policies.

-- 3. Chargebacks.
create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'stripe',
  provider_dispute_id text not null unique,
  club_id uuid references public.clubs(id),
  order_id uuid references public.orders(id),
  stripe_account_id text,
  charge_id text,
  payment_intent_id text,
  amount_cents integer not null default 0,
  currency text,
  reason text,
  status text not null,
  evidence_due_by timestamptz,
  tickets_voided integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index disputes_club_idx on public.disputes (club_id, created_at desc);
create index disputes_order_idx on public.disputes (order_id);
alter table public.disputes enable row level security;
create policy "club admins and HQ read disputes" on public.disputes for select to authenticated
  using ((club_id is not null and private.is_club_member(club_id, array['owner','admin']::public.club_role[]))
         or private.is_platform_admin());

-- Records a dispute and revokes the order's unused tickets so they can't be scanned at the gate.
-- Safe to call repeatedly for the same dispute (Stripe sends created, updated and closed events).
create function public.apply_dispute(p jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid := nullif(p->>'order_id', '')::uuid;
  v_club uuid := nullif(p->>'club_id', '')::uuid;
  v_status text := p->>'status';
  v_new boolean;
  v_voided int := 0;
  v_more int := 0;
begin
  if v_order is not null and v_club is null then
    select club_id into v_club from public.orders where id = v_order;
  end if;

  insert into public.disputes (provider_dispute_id, club_id, order_id, stripe_account_id, charge_id, payment_intent_id,
                               amount_cents, currency, reason, status, evidence_due_by)
  values (p->>'provider_dispute_id', v_club, v_order, p->>'stripe_account_id', p->>'charge_id', p->>'payment_intent_id',
          coalesce((p->>'amount_cents')::int, 0), p->>'currency', p->>'reason', v_status,
          nullif(p->>'evidence_due_by', '')::timestamptz)
  on conflict (provider_dispute_id) do update
     set status = excluded.status,
         reason = coalesce(excluded.reason, public.disputes.reason),
         evidence_due_by = coalesce(excluded.evidence_due_by, public.disputes.evidence_due_by),
         order_id = coalesce(public.disputes.order_id, excluded.order_id),
         club_id = coalesce(public.disputes.club_id, excluded.club_id),
         updated_at = now(),
         closed_at = case when excluded.status in ('won', 'lost', 'warning_closed') then now() else public.disputes.closed_at end
  returning (xmax = 0) into v_new;

  -- Revoke on any open dispute (including early-warning inquiries). Lost disputes stay revoked; a won dispute is
  -- left for the club to reissue by hand, since the game may already have happened.
  if v_order is not null and v_status not in ('won', 'warning_closed') then
    update public.tickets set status = 'void' where order_id = v_order and status in ('valid', 'transferred');
    get diagnostics v_voided = row_count;
    -- Membership orders: also revoke the membership's included tickets for upcoming games.
    update public.tickets t set status = 'void'
      from public.memberships m
     where (m.order_id = v_order or m.provider_subscription_id = nullif(p->>'subscription_id', ''))
       and t.membership_id = m.id and t.status = 'valid'
       and t.game_id in (select g.id from public.games g where g.starts_at > now());
    get diagnostics v_more = row_count;
    v_voided := v_voided + v_more;
    if v_voided > 0 then
      update public.disputes set tickets_voided = tickets_voided + v_voided where provider_dispute_id = p->>'provider_dispute_id';
    end if;
  end if;
  return v_voided;
end $$;
revoke all on function public.apply_dispute(jsonb) from public, anon, authenticated;
grant execute on function public.apply_dispute(jsonb) to service_role;

-- 4. Refunds: never record the same Stripe refund twice (double-clicks, webhook retries).
create unique index if not exists refunds_provider_refund_idx on public.refunds (provider_refund_id) where provider_refund_id is not null;

create or replace function public.record_refund(p jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders%rowtype;
  v_amt int := (p->>'amount_cents')::int;
  v_fee int := 0; v_prior int; v_new int;
begin
  select * into o from public.orders where id = (p->>'order_id')::uuid for update;
  if not found then raise exception 'order_not_found'; end if;

  if nullif(p->>'provider_refund_id', '') is not null
     and exists (select 1 from public.refunds where provider_refund_id = p->>'provider_refund_id') then
    return; -- already recorded
  end if;

  v_new := o.refunded_cents + v_amt;
  if v_amt <= 0 or v_new > o.total_cents then raise exception 'refund_exceeds_total'; end if;

  if o.order_type = 'online' and o.total_cents > 0 and not o.fee_waived_applied and not coalesce((p->>'skip_fee')::boolean, false) then
    select coalesce(sum(platform_fee_refunded_cents), 0) into v_prior from public.refunds where order_id = o.id;
    v_fee := least(round(o.platform_fee_cents::numeric * v_amt / o.total_cents)::int, o.platform_fee_cents - v_prior);
  end if;

  insert into public.refunds (order_id, club_id, amount_cents, platform_fee_refunded_cents, reason, provider_refund_id, created_by)
  values (o.id, o.club_id, v_amt, v_fee, p->>'reason', p->>'provider_refund_id', nullif(p->>'created_by', '')::uuid);

  update public.orders
     set refunded_cents = v_new,
         status = case when v_new = total_cents then 'refunded'::public.order_status else 'partially_refunded'::public.order_status end
   where id = o.id;

  if v_fee > 0 then
    insert into public.fee_ledger (club_id, order_id, entry_type, fee_bps_applied, amount_cents, waived, fee_mode)
    select o.club_id, o.id, 'refund', coalesce(l.fee_bps_applied, 0), -v_fee, false, o.fee_mode_applied
      from (select fee_bps_applied from public.fee_ledger where order_id = o.id and entry_type = 'charge' limit 1) l;
  end if;

  if coalesce((p->>'void_all')::boolean, false) then
    update public.tickets set status = 'void' where order_id = o.id and status <> 'void';
  elsif p ? 'void_ticket_ids' then
    update public.tickets set status = 'void'
     where order_id = o.id and status <> 'void'
       and id in (select jsonb_array_elements_text(p->'void_ticket_ids')::uuid);
  end if;
end $$;
