alter table public.clubs
  add column sport text,
  add column header_image_path text,
  add column booking_fee_bps integer not null default 0 check (booking_fee_bps between 0 and 10000);

alter table public.club_billing
  add column stripe_charges_enabled boolean not null default false;

alter table public.orders
  add column order_number bigint generated always as identity,
  add column order_type text not null default 'online' check (order_type in ('online','box_office','comp')),
  add column comp_reason text,
  add column payment_note text,
  add column provider_session_id text;
create unique index orders_order_number_idx on public.orders(order_number);
create unique index orders_provider_payment_idx on public.orders(provider, provider_payment_id) where provider_payment_id is not null;
create index orders_session_idx on public.orders(provider_session_id);

alter table public.tickets
  add column holder_name text,
  add column holder_email text;
create index tickets_holder_email_idx on public.tickets (lower(holder_email)) where holder_id is null;

alter table public.ticket_products add column sold_count integer not null default 0;

-- Keep sold_count in step with tickets
create function private.track_sold_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.ticket_product_id is not null and new.status <> 'void' then
      update public.ticket_products set sold_count = sold_count + 1 where id = new.ticket_product_id;
    end if;
  elsif new.ticket_product_id is not null and old.status is distinct from new.status then
    if new.status = 'void' and old.status <> 'void' then
      update public.ticket_products set sold_count = greatest(sold_count - 1, 0) where id = new.ticket_product_id;
    elsif old.status = 'void' and new.status <> 'void' then
      update public.ticket_products set sold_count = sold_count + 1 where id = new.ticket_product_id;
    end if;
  end if;
  return new;
end $$;
create trigger track_sold_count after insert or update on public.tickets
  for each row execute function private.track_sold_count();

-- Public booking-fee rate on the club row (display only; the server recalculates every fee)
create function private.sync_booking_fee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.clubs
     set booking_fee_bps = case when new.fee_mode = 'pass_on' and not new.fee_waived then new.platform_fee_bps else 0 end
   where id = new.club_id;
  return new;
end $$;
create trigger sync_booking_fee after insert or update on public.club_billing
  for each row execute function private.sync_booking_fee();

create function private.guard_club_columns() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.booking_fee_bps is distinct from old.booking_fee_bps
     and pg_trigger_depth() < 2
     and (select auth.uid()) is not null
     and not private.is_platform_admin() then
    raise exception 'booking_fee_bps is managed by the platform';
  end if;
  return new;
end $$;
create trigger guard_club_columns before update on public.clubs
  for each row execute function private.guard_club_columns();

-- New sign-ups claim tickets that were issued to their email address
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');
  update public.tickets set holder_id = new.id
   where holder_id is null and new.email is not null and lower(holder_email) = lower(new.email);
  return new;
end $$;

-- Create an order, its lines, one ticket per seat and the fee ledger row in a single transaction
create function public.fulfill_order(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid; v_existing uuid; v_line jsonb; v_prod record; v_i int; v_qty int;
  v_buyer uuid := (p->>'buyer_id')::uuid;
  v_club uuid := (p->>'club_id')::uuid;
  v_game uuid := (p->>'game_id')::uuid;
  v_sub int := coalesce((p->>'subtotal_cents')::int, 0);
  v_booking int := coalesce((p->>'booking_fee_cents')::int, 0);
  v_fee int := coalesce((p->>'platform_fee_cents')::int, 0);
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
    provider_session_id, order_type, comp_reason, payment_note
  ) values (
    v_club, v_game, v_buyer, p->>'buyer_email', 'paid', coalesce(p->>'currency', 'usd'), v_sub, v_booking,
    v_fee, v_sub + v_booking, nullif(p->>'fee_mode', '')::public.fee_mode, v_waived, p->>'provider',
    p->>'provider_payment_id', p->>'provider_session_id', v_type, p->>'comp_reason', p->>'payment_note'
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
      values (v_club, v_buyer, p->>'buyer_email', p->>'buyer_name', 'ticket purchase', 1, v_sub + v_booking, now())
      on conflict (club_id, lower(email)) do update
        set orders_count = public.fan_profiles.orders_count + 1,
            lifetime_spend_cents = public.fan_profiles.lifetime_spend_cents + excluded.lifetime_spend_cents,
            last_order_at = now(),
            user_id = coalesce(public.fan_profiles.user_id, excluded.user_id);
    end if;
  end if;

  return v_order;
end $$;
revoke all on function public.fulfill_order(jsonb) from public, anon, authenticated;
grant execute on function public.fulfill_order(jsonb) to service_role;

-- Record a refund: ledger row, order totals, voided tickets
create function public.record_refund(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders%rowtype;
  v_amt int := (p->>'amount_cents')::int;
  v_fee int := 0; v_prior int; v_new int;
begin
  select * into o from public.orders where id = (p->>'order_id')::uuid for update;
  if not found then raise exception 'order_not_found'; end if;
  v_new := o.refunded_cents + v_amt;
  if v_amt <= 0 or v_new > o.total_cents then raise exception 'refund_exceeds_total'; end if;

  if o.order_type = 'online' and o.total_cents > 0 and not o.fee_waived_applied then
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
revoke all on function public.record_refund(jsonb) from public, anon, authenticated;
grant execute on function public.record_refund(jsonb) to service_role;
