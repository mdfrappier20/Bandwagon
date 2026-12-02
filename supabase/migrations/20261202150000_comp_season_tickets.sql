-- Complimentary season tickets: a $0 comp order with one QR ticket per eligible game.
-- Games added later are granted automatically (private.grant_season_tickets) and stay marked as comps.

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
   where t.club_id = g.club_id and t.season_pass_id is not null and t.membership_id is null
     and not exists (select 1 from public.tickets x where x.order_id = t.order_id and x.game_id = g.id);
end $$;

create function public.fulfill_comp_season_pass(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_g record;
  v_club uuid := (p->>'club_id')::uuid;
  v_pass uuid := (p->>'season_pass_id')::uuid;
  v_holder uuid := nullif(p->>'holder_id', '')::uuid;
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

  for v_g in select id from public.games where club_id = v_club and status in ('on_sale', 'closed') and starts_at >= now() - interval '6 hours' loop
    insert into public.tickets (club_id, game_id, order_id, season_pass_id, holder_id, holder_name, holder_email, is_comp, comp_reason)
    values (v_club, v_g.id, v_order, v_pass, v_holder, p->>'holder_name', p->>'holder_email', true, p->>'comp_reason');
  end loop;
  return v_order;
end $$;
revoke all on function public.fulfill_comp_season_pass(jsonb) from public, anon, authenticated;
grant execute on function public.fulfill_comp_season_pass(jsonb) to service_role;
