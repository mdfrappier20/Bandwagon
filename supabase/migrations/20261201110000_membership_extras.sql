-- Member ticket discount, and the two lookups used by the app.
alter table public.membership_plans
  add column ticket_discount_percent integer not null default 0 check (ticket_discount_percent between 0 and 100);

-- The best ticket discount (percent) the signed-in fan gets at a club from an active membership.
create function public.my_member_discount(p_club uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(max(pl.ticket_discount_percent), 0)
    from public.memberships m
    join public.membership_plans pl on pl.id = m.plan_id
   where m.club_id = p_club and m.user_id = (select auth.uid())
     and m.status = 'active' and (m.ends_at is null or m.ends_at > now());
$$;
revoke all on function public.my_member_discount(uuid) from public, anon;
grant execute on function public.my_member_discount(uuid) to authenticated;

-- Members of a club, for the club's own admins.
create function public.list_club_memberships(p_club uuid) returns table (
  id uuid, full_name text, email text, plan_name text, status text, started_at timestamptz, ends_at timestamptz, cancel_at_period_end boolean
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_club_member(p_club, array['owner'::public.club_role, 'admin'::public.club_role]) and not private.is_platform_admin() then
    raise exception 'Not allowed';
  end if;
  return query
    select m.id, pr.full_name, pr.email, pl.name, m.status::text, m.starts_at, m.ends_at, m.cancel_at_period_end
      from public.memberships m
      join public.membership_plans pl on pl.id = m.plan_id
      left join public.profiles pr on pr.id = m.user_id
     where m.club_id = p_club
     order by m.starts_at desc;
end $$;
revoke all on function public.list_club_memberships(uuid) from public, anon;
grant execute on function public.list_club_memberships(uuid) to authenticated;
