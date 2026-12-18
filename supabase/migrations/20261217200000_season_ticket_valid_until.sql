-- Season tickets get a "valid through" date (end of that day, club time).
-- After it: no more sales, no games after it are added or issued, and games after it are voided for existing holders.

alter table public.season_passes add column valid_until date;

create function private.season_end_ts(p_club uuid, p_date date) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case when p_date is null then null
    else ((p_date + 1)::timestamp at time zone coalesce((select s.timezone from public.club_settings s where s.club_id = p_club), 'America/New_York')) end
$$;

-- New and existing season tickets only cover games that start before the end of the valid-through day.
create or replace function private.grant_season_tickets(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g record;
begin
  select id, club_id, status, starts_at into g from public.games where id = p_game;
  if g.id is null or g.status not in ('on_sale', 'closed') or g.starts_at < now() - interval '6 hours' then return; end if;
  insert into public.tickets (club_id, game_id, order_id, season_pass_id, holder_id, holder_name, holder_email, is_comp, comp_reason)
  select distinct on (t.order_id) g.club_id, g.id, t.order_id, t.season_pass_id, t.holder_id, t.holder_name, t.holder_email, t.is_comp, t.comp_reason
    from public.tickets t
    join public.orders o on o.id = t.order_id and o.status = 'paid'
    join public.season_passes sp on sp.id = t.season_pass_id
   where t.club_id = g.club_id and t.season_pass_id is not null and t.membership_id is null
     and (sp.valid_until is null or g.starts_at < private.season_end_ts(g.club_id, sp.valid_until))
     and not exists (select 1 from public.tickets x where x.order_id = t.order_id and x.game_id = g.id);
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
  v_until timestamptz := (select private.season_end_ts(v_club, sp.valid_until) from public.season_passes sp where sp.id = (p->>'season_pass_id')::uuid);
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

  for v_g in select id from public.games where club_id = v_club and status in ('on_sale', 'closed') and starts_at >= now() - interval '6 hours'
                and (v_until is null or starts_at < v_until) loop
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

create or replace function public.fulfill_comp_season_pass(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_g record;
  v_club uuid := (p->>'club_id')::uuid;
  v_pass uuid := (p->>'season_pass_id')::uuid;
  v_holder uuid := nullif(p->>'holder_id', '')::uuid;
  v_until timestamptz := (select private.season_end_ts(v_club, sp.valid_until) from public.season_passes sp where sp.id = (p->>'season_pass_id')::uuid);
begin
  insert into public.orders (
    club_id, game_id, buyer_id, buyer_email, status, currency, subtotal_cents, booking_fee_cents, platform_fee_cents,
    total_cents, fee_waived_applied, order_type, comp_reason
  ) values (
    v_club, null, (p->>'buyer_id')::uuid, p->>'holder_email', 'paid', coalesce(p->>'currency', 'usd'), 0, 0, 0,
    0, false, 'comp', p->>'comp_reason'
  ) returning id into v_order;

  insert into public.order_items (order_id, club_id, item_type, season_pass_id, description, quantity, unit_price_cents)
  values (v_order, v_club, 'season_pass', v_pass, p->>'name', 1, 0);

  for v_g in select id from public.games where club_id = v_club and status in ('on_sale', 'closed') and starts_at >= now() - interval '6 hours'
                and (v_until is null or starts_at < v_until) loop
    insert into public.tickets (club_id, game_id, order_id, season_pass_id, holder_id, holder_name, holder_email, is_comp, comp_reason)
    values (v_club, v_g.id, v_order, v_pass, v_holder, p->>'holder_name', p->>'holder_email', true, p->>'comp_reason');
  end loop;
  return v_order;
end $$;

-- Selling stops at the end of the valid-through day (a date set by hand, if earlier, is kept).
create function private.season_pass_expiry_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_end timestamptz;
begin
  if tg_op = 'UPDATE' then
    if old.valid_until is not null
       and new.sale_ends_at is not distinct from private.season_end_ts(old.club_id, old.valid_until) then
      new.sale_ends_at := null; -- it was set automatically from the old date
    end if;
  end if;
  if new.valid_until is not null then
    v_end := private.season_end_ts(new.club_id, new.valid_until);
    new.sale_ends_at := least(coalesce(new.sale_ends_at, v_end), v_end);
  end if;
  return new;
end $$;
create trigger season_pass_expiry_before before insert or update of valid_until on public.season_passes
  for each row execute function private.season_pass_expiry_before();

-- Setting or moving the date earlier voids unused tickets for games after it.
create function private.season_pass_expiry_after() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.valid_until is not null and new.valid_until is distinct from old.valid_until then
    update public.tickets t set status = 'void'
      from public.games g
     where t.season_pass_id = new.id and t.membership_id is null and t.status in ('valid', 'transferred')
       and g.id = t.game_id and g.starts_at >= private.season_end_ts(new.club_id, new.valid_until);
  end if;
  return null;
end $$;
create trigger season_pass_expiry_after after update of valid_until on public.season_passes
  for each row execute function private.season_pass_expiry_after();
