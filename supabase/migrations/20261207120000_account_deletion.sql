-- Account deletion. Records that must be kept for the club's books (orders, tickets, refunds, scans) lose their link to the person instead of blocking deletion.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass::text as tbl, c.conname, a.attname as col, c.confrelid::regclass::text as ref
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confdeltype = 'a' and c.confrelid = 'auth.users'::regclass and c.connamespace = 'public'::regnamespace
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s alter column %I drop not null', r.tbl, r.col);
    execute format('alter table %s add constraint %I foreign key (%I) references auth.users(id) on delete set null', r.tbl, r.conname, r.col);
  end loop;
end $$;

-- A record of each request, with no personal details, so we can show it was carried out.
create table public.account_deletions (
  id uuid primary key default gen_random_uuid(),
  requested_at timestamptz not null default now(),
  erase_requested boolean not null,
  was_club_staff boolean not null default false
);
alter table public.account_deletions enable row level security;

-- Called by the delete-account function only.
create function public.erase_user(p_user uuid, p_erase boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_email text; v_staff boolean;
begin
  select lower(email) into v_email from auth.users where id = p_user;
  select exists (select 1 from public.club_members where user_id = p_user) into v_staff;
  insert into public.account_deletions (erase_requested, was_club_staff) values (p_erase, v_staff);

  update public.tickets set status = 'void' where holder_id = p_user and status = 'valid' and game_id in (select id from public.games where starts_at > now());

  if p_erase then
    update public.orders set buyer_email = null where buyer_id = p_user or lower(buyer_email) = v_email;
    update public.tickets set holder_name = null, holder_email = null where holder_id = p_user or lower(holder_email) = v_email;
    delete from public.fan_profiles where user_id = p_user or lower(email) = v_email;
    delete from public.support_tickets where user_id = p_user;
    delete from public.cookie_consents where user_id = p_user;
  end if;
end $$;
revoke all on function public.erase_user(uuid, boolean) from public, anon, authenticated;
grant execute on function public.erase_user(uuid, boolean) to service_role;
