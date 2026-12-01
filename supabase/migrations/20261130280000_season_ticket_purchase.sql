-- Buying a season ticket: one order, then one QR ticket for every eligible game of the club.
-- Games that go on sale later are added to every paid season ticket automatically.

create or replace function private.grant_season_tickets(p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g record;
begin
  select id, club_id, status, starts_at into g from public.games where id = p_game;
  if g.id is null or g.status not in ('on_sale', 'closed') or g.starts_at < now() - interval '6 hours' then return; end if;
  insert into public.tickets (club_id, game_id, order_id, season_pass_id, holder_id, holder_name, holder_email)
  select distinct on (t.order_id) g.club_id, g.id, t.order_id, t.season_pass_id, t.holder_id, t.holder_name, t.holder_email
    from public.tickets t
    join public.orders o on o.id = t.order_id and o.status = 'paid'
   where t.club_id = g.club_id and t.season_pass_id is not null
     and not exists (select 1 from public.tickets x where x.order_id = t.order_id and x.game_id = g.id);
end $$;

create or replace function private.games_grant_season_tickets() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.grant_season_tickets(new.id);
  return new;
end $$;
create trigger games_grant_season_tickets after insert or update of status on public.games
  for each row when (new.status in ('on_sale', 'closed')) execute function private.games_grant_season_tickets();

create function public.fulfill_season_pass(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_existing uuid; v_g record;
  v_buyer uuid := (p->>'buyer_id')::uuid;
  v_club uuid := (p->>'club_id')::uuid;
  v_pass uuid := (p->>'season_pass_id')::uuid;
  v_sub int := coalesce((p->>'subtotal_cents')::int, 0);
  v_booking int := coalesce((p->>'booking_fee_cents')::int, 0);
  v_fee int := coalesce((p->>'platform_fee_cents')::int, 0);
  v_waived boolean := coalesce((p->>'fee_waived')::boolean, false);
begin
  select id into v_existing from public.orders where provider = p->>'provider' and provider_payment_id = p->>'provider_payment_id';
  if v_existing is not null then return v_existing; end if;

  insert into public.orders (
    club_id, game_id, buyer_id, buyer_email, status, currency, subtotal_cents, booking_fee_cents, platform_fee_cents,
    total_cents, fee_mode_applied, fee_waived_applied, provider, provider_payment_id, provider_session_id, order_type
  ) values (
    v_club, null, v_buyer, p->>'buyer_email', 'paid', coalesce(p->>'currency', 'usd'), v_sub, v_booking, v_fee,
    v_sub + v_booking, nullif(p->>'fee_mode', '')::public.fee_mode, v_waived, p->>'provider', p->>'provider_payment_id',
    p->>'provider_session_id', 'online'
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
    values (v_club, v_buyer, p->>'buyer_email', p->>'buyer_name', 'season ticket', 1, v_sub + v_booking, now())
    on conflict (club_id, lower(email)) do update
      set orders_count = public.fan_profiles.orders_count + 1,
          lifetime_spend_cents = public.fan_profiles.lifetime_spend_cents + excluded.lifetime_spend_cents,
          last_order_at = now(),
          user_id = coalesce(public.fan_profiles.user_id, excluded.user_id);
  end if;
  return v_order;
end $$;
revoke all on function public.fulfill_season_pass(jsonb) from public, anon, authenticated;
grant execute on function public.fulfill_season_pass(jsonb) to service_role;
