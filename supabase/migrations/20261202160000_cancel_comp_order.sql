-- Cancel a complimentary order: voids its valid tickets and stops a comp season ticket from receiving later games.
create function public.cancel_comp_order(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.tickets set status = 'void' where order_id = p_order and status = 'valid';
  update public.orders set status = 'cancelled' where id = p_order and order_type = 'comp' and status = 'paid';
end $$;
revoke all on function public.cancel_comp_order(uuid) from public, anon, authenticated;
grant execute on function public.cancel_comp_order(uuid) to service_role;
