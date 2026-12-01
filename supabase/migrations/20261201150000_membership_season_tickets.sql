-- Memberships can include a number of season tickets. Members get one QR ticket per included seat for every
-- eligible game, including games added later, until the membership ends.

alter table public.membership_plans
  add column included_season_tickets integer not null default 0 check (included_season_tickets between 0 and 20);

alter table public.tickets
  add column membership_id uuid references public.memberships(id),
  add column membership_plan_id uuid references public.membership_plans(id);
create index tickets_membership_idx on public.tickets(membership_id) where membership_id is not null;

-- Tops every active membership up to its included seats for one game (p_game) or for one membership (p_membership).
-- Tickets that were voided are not recreated.
create or replace function private.grant_membership_tickets(p_game uuid default null, p_membership uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; v_have int;
begin
  for r in
    select m.id as mid, m.club_id, m.user_id, m.order_id, m.plan_id, p.included_season_tickets as n, g.id as gid, pr.full_name, pr.email
      from public.memberships m
      join public.membership_plans p on p.id = m.plan_id
      join public.games g on g.club_id = m.club_id
      left join public.profiles pr on pr.id = m.user_id
     where p.included_season_tickets > 0
       and m.status = 'active' and (m.ends_at is null or m.ends_at > now())
       and g.status in ('on_sale', 'closed') and g.starts_at >= now() - interval '6 hours'
       and (p_game is null or g.id = p_game)
       and (p_membership is null or m.id = p_membership)
  loop
    select count(*) into v_have from public.tickets where membership_id = r.mid and game_id = r.gid;
    if r.n > v_have then
      insert into public.tickets (club_id, game_id, order_id, membership_id, membership_plan_id, holder_id, holder_name, holder_email)
      select r.club_id, r.gid, r.order_id, r.mid, r.plan_id, r.user_id, r.full_name, r.email
        from generate_series(1, r.n - v_have);
    end if;
  end loop;
end $$;

create or replace function private.games_grant_season_tickets() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.grant_season_tickets(new.id);
  perform private.grant_membership_tickets(new.id, null);
  return new;
end $$;

create or replace function public.apply_membership_event(p jsonb) returns uuid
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

  -- Included season tickets: add them while the membership is active, cancel upcoming ones when it ends.
  if v_status = 'active' then
    perform private.grant_membership_tickets(null, v_m);
  elsif v_status in ('cancelled', 'expired') then
    update public.tickets set status = 'void'
     where membership_id = v_m and status = 'valid'
       and game_id in (select id from public.games where starts_at > now());
  end if;
  return v_m;
end $$;
revoke all on function public.apply_membership_event(jsonb) from public, anon, authenticated;
grant execute on function public.apply_membership_event(jsonb) to service_role;
