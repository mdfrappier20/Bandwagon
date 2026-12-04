-- Platform staff can move a support ticket between open / in progress / resolved.
alter table public.support_tickets add column resolved_at timestamptz;

create function public.set_support_ticket_status(p_ticket uuid, p_status text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Not allowed'; end if;
  if p_status not in ('open', 'in_progress', 'resolved') then raise exception 'Invalid status'; end if;
  update public.support_tickets
     set status = p_status,
         resolved_at = case when p_status = 'resolved' then now() else null end
   where id = p_ticket;
end $$;
revoke all on function public.set_support_ticket_status(uuid, text) from public, anon;
grant execute on function public.set_support_ticket_status(uuid, text) to authenticated;
