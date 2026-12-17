-- Customers: one row per person per club, built from fan_profiles + orders + memberships.
-- Tags live on fan_profiles.tags (already there). Only that club's admins (or HQ) can use these.

create function public.club_customers(p_club uuid)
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
   order by o.last_at desc nulls last;
end $$;
revoke all on function public.club_customers(uuid) from public, anon;
grant execute on function public.club_customers(uuid) to authenticated;

-- Add and/or remove tags on one or many customers (by email). Creates the customer record if needed.
create function public.tag_customers(p_club uuid, p_emails text[], p_add text[], p_remove text[])
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_add text[];
  v_rm text[];
  v_email text;
  v_n int := 0;
  v_new text[];
begin
  if not (private.is_club_member(p_club, array['owner','admin']::public.club_role[]) or private.is_platform_admin()) then
    raise exception 'Not allowed';
  end if;
  if coalesce(array_length(p_emails, 1), 0) > 5000 then raise exception 'Too many customers at once'; end if;

  -- Clean the tags: trimmed, one line, 1-30 characters, no duplicates ignoring case.
  select coalesce(array_agg(t order by ord), '{}') into v_add from (
    select distinct on (lower(t)) t, ord from (
      select left(regexp_replace(trim(x), '\s+', ' ', 'g'), 30) t, ord from unnest(coalesce(p_add, '{}')) with ordinality as u(x, ord)
    ) a where t <> '' order by lower(t), ord
  ) b;
  select coalesce(array_agg(lower(left(regexp_replace(trim(x), '\s+', ' ', 'g'), 30))), '{}') into v_rm from unnest(coalesce(p_remove, '{}')) x;

  for v_email in select distinct lower(trim(e)) from unnest(coalesce(p_emails, '{}')) e where trim(e) <> '' loop
    insert into public.fan_profiles (club_id, email, source) values (p_club, v_email, 'tagged')
    on conflict (club_id, lower(email)) do nothing;

    select coalesce(array_agg(t order by ord), '{}') into v_new from (
      select distinct on (lower(t)) t, ord from (
        select t, ord from unnest((select fp.tags from public.fan_profiles fp where fp.club_id = p_club and lower(fp.email) = v_email)) with ordinality as e(t, ord)
        union all
        select t, 1000 + ord from unnest(v_add) with ordinality as a(t, ord)
      ) s where lower(t) <> all (v_rm) order by lower(t), ord
    ) d;
    if coalesce(array_length(v_new, 1), 0) > 20 then raise exception 'A customer can have at most 20 tags'; end if;

    update public.fan_profiles set tags = v_new where club_id = p_club and lower(email) = v_email;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.tag_customers(uuid, text[], text[], text[]) from public, anon;
grant execute on function public.tag_customers(uuid, text[], text[], text[]) to authenticated;
