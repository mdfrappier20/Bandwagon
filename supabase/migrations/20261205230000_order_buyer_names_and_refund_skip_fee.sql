-- Club admins see who bought each order (profiles are otherwise private to their owner).
create function public.order_buyer_names(p_club uuid)
returns table (order_id uuid, buyer_name text)
language sql stable security definer set search_path = '' as $$
  select o.id, nullif(trim(p.full_name), '')
    from public.orders o
    join public.profiles p on p.id = o.buyer_id
   where o.club_id = p_club
     and (private.is_club_member(p_club, array['owner','admin']::public.club_role[]) or private.is_platform_admin())
$$;
revoke all on function public.order_buyer_names(uuid) from public, anon;
grant execute on function public.order_buyer_names(uuid) to authenticated;

-- A refund made directly in Stripe does not return Bandwagon's fee, so the ledger must not record one.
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
