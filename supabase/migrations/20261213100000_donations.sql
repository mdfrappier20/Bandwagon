-- Donations: clubs can switch on a Donate tab. Donors choose any amount and pay through the club's own Stripe account.
alter table public.club_settings
  add column if not exists donations_on boolean not null default false,
  add column if not exists donation_heading text,
  add column if not exists donation_message text,
  add column if not exists donation_note text,
  add column if not exists donation_presets integer[] not null default '{2500,5000,10000}',
  add column if not exists donation_min_cents integer not null default 500;

alter table public.club_settings drop constraint if exists club_settings_donation_min_check;
alter table public.club_settings add constraint club_settings_donation_min_check check (donation_min_cents between 50 and 1000000);

alter table public.order_items drop constraint if exists order_items_item_type_check;
alter table public.order_items add constraint order_items_item_type_check
  check (item_type in ('ticket','season_pass','bundle','addon','membership','donation'));

-- Records a paid donation. Idempotent on the Stripe payment id. Creates no tickets.
create or replace function public.fulfill_donation(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_existing uuid;
  v_buyer uuid := (p->>'buyer_id')::uuid;
  v_club uuid := (p->>'club_id')::uuid;
  v_amt int := coalesce((p->>'subtotal_cents')::int, 0);
  v_fee int := coalesce((p->>'platform_fee_cents')::int, 0);
  v_waived boolean := coalesce((p->>'fee_waived')::boolean, false);
begin
  select id into v_existing from public.orders where provider = p->>'provider' and provider_payment_id = p->>'provider_payment_id';
  if v_existing is not null then return v_existing; end if;

  insert into public.orders (
    club_id, game_id, buyer_id, buyer_email, status, currency, subtotal_cents, booking_fee_cents, platform_fee_cents,
    total_cents, fee_mode_applied, fee_waived_applied, provider, provider_payment_id, provider_session_id, order_type
  ) values (
    v_club, null, v_buyer, p->>'buyer_email', 'paid', coalesce(p->>'currency', 'usd'), v_amt, 0, v_fee,
    v_amt, nullif(p->>'fee_mode', '')::public.fee_mode, v_waived, p->>'provider', p->>'provider_payment_id',
    p->>'provider_session_id', 'online'
  ) returning id into v_order;

  insert into public.order_items (order_id, club_id, item_type, description, quantity, unit_price_cents)
  values (v_order, v_club, 'donation', 'Donation', 1, v_amt);

  insert into public.fee_ledger (club_id, order_id, entry_type, fee_bps_applied, amount_cents, waived, fee_mode)
  values (v_club, v_order, 'charge', coalesce((p->>'fee_bps')::int, 0), v_fee, v_waived, nullif(p->>'fee_mode', '')::public.fee_mode);

  if p->>'buyer_email' is not null then
    insert into public.fan_profiles (club_id, user_id, email, full_name, source, orders_count, lifetime_spend_cents, last_order_at)
    values (v_club, v_buyer, p->>'buyer_email', p->>'buyer_name', 'donation', 1, v_amt, now())
    on conflict (club_id, lower(email)) do update
      set orders_count = public.fan_profiles.orders_count + 1,
          lifetime_spend_cents = public.fan_profiles.lifetime_spend_cents + excluded.lifetime_spend_cents,
          last_order_at = now(),
          user_id = coalesce(public.fan_profiles.user_id, excluded.user_id);
  end if;
  return v_order;
end $$;

revoke all on function public.fulfill_donation(jsonb) from public, anon, authenticated;
grant execute on function public.fulfill_donation(jsonb) to service_role;
