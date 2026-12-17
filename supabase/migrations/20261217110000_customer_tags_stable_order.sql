-- Stable ordering so the customer list can be read in pages.
create or replace function public.club_customers(p_club uuid)
returns table (
  email text, full_name text, phone text, source text, tags text[],
  orders_count integer, net_spend_cents bigint, first_seen_at timestamptz, last_order_at timestamptz, is_member boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_club_member(p_club, array['owner','admin']::public.club_role[]) or private.is_platform_admin()) then
    raise exception 'Not allowed';
  end if;
  return query
  with o as (
    select lower(x.buyer_email) em,
           count(*) filter (where x.status <> 'cancelled')::int n,
           coalesce(sum(x.total_cents - x.refunded_cents) filter (where x.status <> 'cancelled'), 0)::bigint spend,
           min(x.created_at) first_at,
           max(x.created_at) filter (where x.status <> 'cancelled') last_at,
           max(nullif(trim(p.full_name), '')) nm
      from public.orders x
      left join public.profiles p on p.id = x.buyer_id
     where x.club_id = p_club and x.buyer_email is not null
     group by 1
  ), f as (
    select lower(fp.email) em, fp.email, fp.full_name, fp.phone, fp.source, fp.tags, fp.first_seen_at
      from public.fan_profiles fp where fp.club_id = p_club
  ), m as (
    select distinct lower(pr.email) em
      from public.memberships ms
      join public.profiles pr on pr.id = ms.user_id
     where ms.club_id = p_club and ms.status::text in ('active', 'past_due')
  )
  select coalesce(f.email, o.em),
         coalesce(nullif(trim(f.full_name), ''), o.nm),
         f.phone, f.source, coalesce(f.tags, '{}'::text[]),
         coalesce(o.n, 0), coalesce(o.spend, 0),
         least(f.first_seen_at, o.first_at), o.last_at,
         (m.em is not null)
    from f full join o on o.em = f.em
    left join m on m.em = coalesce(f.em, o.em)
   order by o.last_at desc nulls last, 1;
end $$;
revoke all on function public.club_customers(uuid) from public, anon;
grant execute on function public.club_customers(uuid) to authenticated;

