-- Promo codes: what a code applies to, and how it is checked and counted.
alter table public.promo_codes
  add column applies_games text not null default 'all' check (applies_games in ('all', 'selected', 'none')),
  add column game_ids uuid[] not null default '{}',
  add column applies_passes text not null default 'all' check (applies_passes in ('all', 'selected', 'none')),
  add column season_pass_ids uuid[] not null default '{}',
  add column applies_plans text not null default 'all' check (applies_plans in ('all', 'selected', 'none')),
  add column membership_plan_ids uuid[] not null default '{}',
  add constraint promo_code_format check (code ~ '^[A-Z0-9_-]{3,32}$'),
  add constraint promo_percent_max check (discount_type <> 'percent' or amount <= 100);

-- Records a used code against an order.
create function private.record_promo(p_order uuid, p_club uuid, p_user uuid, p_promo uuid, p_discount int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_promo is null or coalesce(p_discount, 0) <= 0 then return; end if;
  insert into public.promo_redemptions (promo_code_id, club_id, order_id, user_id, discount_cents)
  values (p_promo, p_club, p_order, p_user, p_discount);
  update public.promo_codes set redeemed_count = redeemed_count + 1 where id = p_promo and club_id = p_club;
end $$;
revoke all on function private.record_promo(uuid, uuid, uuid, uuid, int) from public, anon, authenticated;

-- The one place a code is checked and priced. Server use only.
create function public.promo_quote(p_club uuid, p_code text, p_user uuid, p_kind text, p_target uuid, p_subtotal int)
returns table (ok boolean, message text, promo_id uuid, discount_cents int, label text)
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.promo_codes%rowtype;
  used int; d int; scope_mode text; scope_ids uuid[];
begin
  select * into c from public.promo_codes where club_id = p_club and upper(code) = upper(trim(coalesce(p_code, '')));
  if not found or not c.active then
    return query select false, 'That promo code isn''t valid.', null::uuid, 0, null::text; return;
  end if;
  if c.starts_at is not null and c.starts_at > now() then
    return query select false, 'That promo code isn''t active yet.', null::uuid, 0, null::text; return;
  end if;
  if c.ends_at is not null and c.ends_at < now() then
    return query select false, 'That promo code has expired.', null::uuid, 0, null::text; return;
  end if;
  if c.max_redemptions is not null and c.redeemed_count >= c.max_redemptions then
    return query select false, 'That promo code has been fully redeemed.', null::uuid, 0, null::text; return;
  end if;
  if p_user is not null then
    select count(*) into used from public.promo_redemptions where promo_code_id = c.id and user_id = p_user;
    if used >= c.per_user_limit then
      return query select false, 'You''ve already used that promo code.', null::uuid, 0, null::text; return;
    end if;
  end if;
  if p_kind = 'tickets' then scope_mode := c.applies_games; scope_ids := c.game_ids;
  elsif p_kind = 'season' then scope_mode := c.applies_passes; scope_ids := c.season_pass_ids;
  elsif p_kind = 'membership' then scope_mode := c.applies_plans; scope_ids := c.membership_plan_ids;
  else return query select false, 'That promo code isn''t valid.', null::uuid, 0, null::text; return;
  end if;
  if scope_mode = 'none' or (scope_mode = 'selected' and not (p_target = any(scope_ids))) then
    return query select false, 'That promo code doesn''t apply to this purchase.', null::uuid, 0, null::text; return;
  end if;
  d := case when c.discount_type = 'percent' then round(p_subtotal * c.amount / 100.0)::int else least(c.amount, p_subtotal) end;
  d := least(d, greatest(p_subtotal - 50, 0)); -- an online order can't go below $0.50
  if d <= 0 then
    return query select false, 'That promo code doesn''t reduce this order.', null::uuid, 0, null::text; return;
  end if;
  return query select true, 'Promo code applied.', c.id, d,
    case when c.discount_type = 'percent' then c.amount::text || '% off' else '$' || to_char(c.amount / 100.0, 'FM999999990.00') || ' off' end;
end $$;
revoke all on function public.promo_quote(uuid, text, uuid, text, uuid, int) from public, anon, authenticated;
grant execute on function public.promo_quote(uuid, text, uuid, text, uuid, int) to service_role;

-- Fans check a code before paying. Attempts are limited so codes can't be guessed.
create table public.promo_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
create index promo_attempts_user_idx on public.promo_attempts (user_id, created_at desc);
alter table public.promo_attempts enable row level security;

create function public.check_promo(p_club uuid, p_code text, p_kind text, p_target uuid, p_subtotal int)
returns table (ok boolean, message text, discount_cents int, label text)
language plpgsql security definer set search_path = '' as $$
declare u uuid := (select auth.uid()); n int;
begin
  if u is null then raise exception 'Please sign in to use a promo code.'; end if;
  delete from public.promo_attempts where created_at < now() - interval '1 day';
  select count(*) into n from public.promo_attempts where user_id = u and created_at > now() - interval '10 minutes';
  if n >= 15 then
    return query select false, 'Too many tries. Please wait a few minutes.', 0, null::text; return;
  end if;
  insert into public.promo_attempts (user_id) values (u);
  return query select q.ok, q.message, q.discount_cents, q.label
    from public.promo_quote(p_club, p_code, u, p_kind, p_target, p_subtotal) q;
end $$;
revoke all on function public.check_promo(uuid, text, text, uuid, int) from public, anon;
grant execute on function public.check_promo(uuid, text, text, uuid, int) to authenticated;

-- Orders now store the discount and count the code as used.
create or replace function public.fulfill_order(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_existing uuid; v_line jsonb; v_prod record; v_i int; v_qty int;
  v_buyer uuid := (p->>'buyer_id')::uuid;
  v_club uuid := (p->>'club_id')::uuid;
  v_game uuid := (p->>'game_id')::uuid;
  v_sub int := coalesce((p->>'subtotal_cents')::int, 0);
  v_booking int := coalesce((p->>'booking_fee_cents')::int, 0);
  v_fee int := coalesce((p->>'platform_fee_cents')::int, 0);
  v_disc int := coalesce((p->>'discount_cents')::int, 0);
  v_promo uuid := nullif(p->>'promo_code_id', '')::uuid;
  v_type text := coalesce(p->>'order_type', 'online');
  v_waived boolean := coalesce((p->>'fee_waived')::boolean, false);
  v_holder uuid := nullif(p->>'holder_id', '')::uuid;
begin
  if p->>'provider_payment_id' is not null then
    select id into v_existing from public.orders
     where provider = p->>'provider' and provider_payment_id = p->>'provider_payment_id';
    if v_existing is not null then return v_existing; end if;
  end if;

  if coalesce((p->>'enforce_capacity')::boolean, false) then
    for v_line in select * from jsonb_array_elements(p->'lines') loop
      select * into v_prod from public.ticket_products where id = (v_line->>'product_id')::uuid for update;
      if v_prod.quantity is not null and v_prod.sold_count + (v_line->>'qty')::int > v_prod.quantity then
        raise exception 'sold_out: %', v_prod.name;
      end if;
    end loop;
  end if;

  insert into public.orders (
    club_id, game_id, buyer_id, buyer_email, status, currency, subtotal_cents, booking_fee_cents,
    platform_fee_cents, total_cents, fee_mode_applied, fee_waived_applied, provider, provider_payment_id,
    provider_session_id, order_type, comp_reason, payment_note, discount_cents, promo_code_id
  ) values (
    v_club, v_game, v_buyer, p->>'buyer_email', 'paid', coalesce(p->>'currency', 'usd'), v_sub, v_booking,
    v_fee, v_sub - v_disc + v_booking, nullif(p->>'fee_mode', '')::public.fee_mode, v_waived, p->>'provider',
    p->>'provider_payment_id', p->>'provider_session_id', v_type, p->>'comp_reason', p->>'payment_note', v_disc, v_promo
  ) returning id into v_order;

  for v_line in select * from jsonb_array_elements(p->'lines') loop
    v_qty := (v_line->>'qty')::int;
    insert into public.order_items (order_id, club_id, item_type, ticket_product_id, game_id, description, quantity, unit_price_cents)
    values (v_order, v_club, 'ticket', (v_line->>'product_id')::uuid, v_game, v_line->>'name', v_qty, (v_line->>'unit_price_cents')::int);
    for v_i in 1..v_qty loop
      insert into public.tickets (club_id, game_id, order_id, ticket_product_id, holder_id, holder_name, holder_email, is_comp, comp_reason)
      values (v_club, v_game, v_order, (v_line->>'product_id')::uuid,
              case when v_type = 'online' then v_buyer else v_holder end,
              p->>'holder_name', p->>'holder_email', v_type = 'comp', p->>'comp_reason');
    end loop;
  end loop;

  if v_type = 'online' then
    insert into public.fee_ledger (club_id, order_id, entry_type, fee_bps_applied, amount_cents, waived, fee_mode)
    values (v_club, v_order, 'charge', coalesce((p->>'fee_bps')::int, 0), v_fee, v_waived, nullif(p->>'fee_mode', '')::public.fee_mode);

    if p->>'buyer_email' is not null then
      insert into public.fan_profiles (club_id, user_id, email, full_name, source, orders_count, lifetime_spend_cents, last_order_at)
      values (v_club, v_buyer, p->>'buyer_email', p->>'buyer_name', 'ticket purchase', 1, v_sub - v_disc + v_booking, now())
      on conflict (club_id, lower(email)) do update
        set orders_count = public.fan_profiles.orders_count + 1,
            lifetime_spend_cents = public.fan_profiles.lifetime_spend_cents + excluded.lifetime_spend_cents,
            last_order_at = now(),
            user_id = coalesce(public.fan_profiles.user_id, excluded.user_id);
    end if;
    perform private.record_promo(v_order, v_club, v_buyer, v_promo, v_disc);
  end if;

  return v_order;
end $$;

create or replace function public.fulfill_season_pass(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_existing uuid; v_g record;
  v_buyer uuid := (p->>'buyer_id')::uuid;
  v_club uuid := (p->>'club_id')::uuid;
  v_pass uuid := (p->>'season_pass_id')::uuid;
  v_sub int := coalesce((p->>'subtotal_cents')::int, 0);
  v_booking int := coalesce((p->>'booking_fee_cents')::int, 0);
  v_fee int := coalesce((p->>'platform_fee_cents')::int, 0);
  v_disc int := coalesce((p->>'discount_cents')::int, 0);
  v_promo uuid := nullif(p->>'promo_code_id', '')::uuid;
  v_waived boolean := coalesce((p->>'fee_waived')::boolean, false);
begin
  select id into v_existing from public.orders where provider = p->>'provider' and provider_payment_id = p->>'provider_payment_id';
  if v_existing is not null then return v_existing; end if;

  insert into public.orders (
    club_id, game_id, buyer_id, buyer_email, status, currency, subtotal_cents, booking_fee_cents, platform_fee_cents,
    total_cents, fee_mode_applied, fee_waived_applied, provider, provider_payment_id, provider_session_id, order_type,
    discount_cents, promo_code_id
  ) values (
    v_club, null, v_buyer, p->>'buyer_email', 'paid', coalesce(p->>'currency', 'usd'), v_sub, v_booking, v_fee,
    v_sub - v_disc + v_booking, nullif(p->>'fee_mode', '')::public.fee_mode, v_waived, p->>'provider', p->>'provider_payment_id',
    p->>'provider_session_id', 'online', v_disc, v_promo
  ) returning id into v_order;

  insert into public.order_items (order_id, club_id, item_type, season_pass_id, description, quantity, unit_price_cents)
  values (v_order, v_club, 'season_pass', v_pass, p->>'name', 1, v_sub);

  for v_g in select id from public.games where club_id = v_club and status in ('on_sale', 'closed') and starts_at >= now() - interval '6 hours' loop
    insert into public.tickets (club_id, game_id, order_id, season_pass_id, holder_id, holder_name, holder_email)
    values (v_club, v_g.id, v_order, v_pass, v_buyer, p->>'holder_name', p->>'buyer_email');
  end loop;

  insert into public.fee_ledger (club_id, order_id, entry_type, fee_bps_applied, amount_cents, waived, fee_mode)
  values (v_club, v_order, 'charge', coalesce((p->>'fee_bps')::int, 0), v_fee, v_waived, nullif(p->>'fee_mode', '')::public.fee_mode);

  if p->>'buyer_email' is not null then
    insert into public.fan_profiles (club_id, user_id, email, full_name, source, orders_count, lifetime_spend_cents, last_order_at)
    values (v_club, v_buyer, p->>'buyer_email', p->>'buyer_name', 'season ticket', 1, v_sub - v_disc + v_booking, now())
    on conflict (club_id, lower(email)) do update
      set orders_count = public.fan_profiles.orders_count + 1,
          lifetime_spend_cents = public.fan_profiles.lifetime_spend_cents + excluded.lifetime_spend_cents,
          last_order_at = now(),
          user_id = coalesce(public.fan_profiles.user_id, excluded.user_id);
  end if;
  perform private.record_promo(v_order, v_club, v_buyer, v_promo, v_disc);
  return v_order;
end $$;

create or replace function public.apply_membership_event(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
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
  v_disc int := coalesce((p->>'discount_cents')::int, 0);
  v_promo uuid := nullif(p->>'promo_code_id', '')::uuid;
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
      -- Our fee is a share of what was actually paid, so a discounted first year carries a smaller fee.
      if v_disc > 0 and v_sub_c + v_book > 0 then
        v_fee := round(v_fee::numeric * (v_sub_c + v_book - v_disc) / (v_sub_c + v_book))::int;
      end if;
      insert into public.orders (
        club_id, game_id, buyer_id, buyer_email, status, currency, subtotal_cents, booking_fee_cents, platform_fee_cents,
        total_cents, fee_mode_applied, fee_waived_applied, provider, provider_payment_id, order_type, discount_cents, promo_code_id
      ) values (
        v_club, null, v_user, p->>'buyer_email', 'paid', coalesce(p->>'currency', 'usd'), v_sub_c, v_book, v_fee,
        v_sub_c - v_disc + v_book, nullif(p->>'fee_mode', '')::public.fee_mode, v_waived, 'stripe', v_inv, 'online', v_disc,
        case when v_disc > 0 then v_promo end
      ) returning id into v_order;
      insert into public.order_items (order_id, club_id, item_type, membership_plan_id, description, quantity, unit_price_cents)
      values (v_order, v_club, 'membership', v_plan, p->>'name', 1, v_sub_c);
      insert into public.fee_ledger (club_id, order_id, entry_type, fee_bps_applied, amount_cents, waived, fee_mode)
      values (v_club, v_order, 'charge', coalesce((p->>'fee_bps')::int, 0), v_fee, v_waived, nullif(p->>'fee_mode', '')::public.fee_mode);
      update public.memberships set order_id = coalesce(order_id, v_order) where id = v_m;
      if p->>'buyer_email' is not null then
        insert into public.fan_profiles (club_id, user_id, email, full_name, source, orders_count, lifetime_spend_cents, last_order_at)
        values (v_club, v_user, p->>'buyer_email', p->>'buyer_name', 'membership', 1, v_sub_c - v_disc + v_book, now())
        on conflict (club_id, lower(email)) do update
          set orders_count = public.fan_profiles.orders_count + 1,
              lifetime_spend_cents = public.fan_profiles.lifetime_spend_cents + excluded.lifetime_spend_cents,
              last_order_at = now(),
              user_id = coalesce(public.fan_profiles.user_id, excluded.user_id);
      end if;
      perform private.record_promo(v_order, v_club, v_user, v_promo, v_disc);
    end if;
  end if;

  if v_status = 'active' then
    perform private.grant_membership_tickets(null, v_m);
  elsif v_status in ('cancelled', 'expired') then
    update public.tickets set status = 'void'
     where membership_id = v_m and status = 'valid'
       and game_id in (select id from public.games where starts_at > now());
  end if;
  return v_m;
end $$;
