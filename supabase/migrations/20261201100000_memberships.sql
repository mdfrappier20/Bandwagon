-- Memberships: yearly subscriptions, set up like season tickets.
alter table public.membership_plans
  add column benefits_html text,
  add column sort_order integer not null default 0;
alter table public.club_settings
  add column memberships_on_sale boolean not null default false;
alter table public.memberships
  add column cancel_at_period_end boolean not null default false;
create unique index memberships_provider_subscription_uidx on public.memberships(provider_subscription_id) where provider_subscription_id is not null;

-- Called only by the Stripe webhook (service role). Keeps one membership row in step with its subscription,
-- and records each paid invoice once as an order so revenue and the platform fee are tracked.
create function public.apply_membership_event(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_club uuid := (p->>'club_id')::uuid;
  v_plan uuid := (p->>'plan_id')::uuid;
  v_user uuid := (p->>'user_id')::uuid;
  v_sub text := p->>'subscription_id';
  v_inv text := nullif(p->>'invoice_id', '');
  v_status public.membership_status := (p->>'status')::public.membership_status;
  v_end timestamptz := nullif(p->>'period_end', '')::timestamptz;
  v_m uuid; v_order uuid; v_existing uuid;
  v_sub_c int := coalesce((p->>'subtotal_cents')::int, 0);
  v_book int := coalesce((p->>'booking_fee_cents')::int, 0);
  v_fee int := coalesce((p->>'platform_fee_cents')::int, 0);
  v_waived boolean := coalesce((p->>'fee_waived')::boolean, false);
begin
  insert into public.memberships (club_id, plan_id, user_id, status, ends_at, provider_subscription_id, cancel_at_period_end)
  values (v_club, v_plan, v_user, v_status, v_end, v_sub, coalesce((p->>'cancel_at_period_end')::boolean, false))
  on conflict (provider_subscription_id) where provider_subscription_id is not null
  do update set status = excluded.status, ends_at = excluded.ends_at, cancel_at_period_end = excluded.cancel_at_period_end
  returning id into v_m;

  if v_inv is not null then
    select id into v_existing from public.orders where provider = 'stripe' and provider_payment_id = v_inv;
    if v_existing is null then
      insert into public.orders (
        club_id, game_id, buyer_id, buyer_email, status, currency, subtotal_cents, booking_fee_cents, platform_fee_cents,
        total_cents, fee_mode_applied, fee_waived_applied, provider, provider_payment_id, order_type
      ) values (
        v_club, null, v_user, p->>'buyer_email', 'paid', coalesce(p->>'currency', 'usd'), v_sub_c, v_book, v_fee,
        v_sub_c + v_book, nullif(p->>'fee_mode', '')::public.fee_mode, v_waived, 'stripe', v_inv, 'online'
      ) returning id into v_order;
      insert into public.order_items (order_id, club_id, item_type, membership_plan_id, description, quantity, unit_price_cents)
      values (v_order, v_club, 'membership', v_plan, p->>'name', 1, v_sub_c);
      insert into public.fee_ledger (club_id, order_id, entry_type, fee_bps_applied, amount_cents, waived, fee_mode)
      values (v_club, v_order, 'charge', coalesce((p->>'fee_bps')::int, 0), v_fee, v_waived, nullif(p->>'fee_mode', '')::public.fee_mode);
      update public.memberships set order_id = coalesce(order_id, v_order) where id = v_m;
      if p->>'buyer_email' is not null then
        insert into public.fan_profiles (club_id, user_id, email, full_name, source, orders_count, lifetime_spend_cents, last_order_at)
        values (v_club, v_user, p->>'buyer_email', p->>'buyer_name', 'membership', 1, v_sub_c + v_book, now())
        on conflict (club_id, lower(email)) do update
          set orders_count = public.fan_profiles.orders_count + 1,
              lifetime_spend_cents = public.fan_profiles.lifetime_spend_cents + excluded.lifetime_spend_cents,
              last_order_at = now(),
              user_id = coalesce(public.fan_profiles.user_id, excluded.user_id);
      end if;
    end if;
  end if;
  return v_m;
end $$;
revoke all on function public.apply_membership_event(jsonb) from public, anon, authenticated;
grant execute on function public.apply_membership_event(jsonb) to service_role;
