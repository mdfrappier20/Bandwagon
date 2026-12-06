-- For each membership, its most recent payment that still has money left to refund (club admins only).
create function public.membership_latest_orders(p_club uuid)
returns table (membership_id uuid, order_id uuid, remaining_cents int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_club_member(p_club, array['owner'::public.club_role, 'admin'::public.club_role]) and not private.is_platform_admin() then
    raise exception 'Not allowed';
  end if;
  return query
    select distinct on (m.id) m.id, o.id, (o.total_cents - o.refunded_cents)::int
      from public.memberships m
      join public.orders o on o.club_id = m.club_id and o.buyer_id = m.user_id and o.status in ('paid', 'partially_refunded') and o.total_cents - o.refunded_cents > 0
      join public.order_items oi on oi.order_id = o.id and oi.item_type = 'membership' and oi.membership_plan_id = m.plan_id
     where m.club_id = p_club
     order by m.id, o.created_at desc;
end $$;
revoke all on function public.membership_latest_orders(uuid) from public, anon;
grant execute on function public.membership_latest_orders(uuid) to authenticated;
