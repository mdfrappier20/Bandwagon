-- Cookie consent records: proof of what a visitor chose and when, and a way to recognise a signed-in
-- visitor on another device so they are not asked again. No IP address or fingerprint is stored.
create table public.cookie_consents (
  id uuid primary key default gen_random_uuid(),
  anon_id uuid not null,                                  -- random id the browser keeps for its own consent record
  user_id uuid references public.profiles(id) on delete set null,
  analytics boolean not null,
  source text not null check (source in ('banner', 'settings', 'gpc')),
  policy_version text not null,
  gpc boolean not null default false,                     -- browser sent the Global Privacy Control signal
  created_at timestamptz not null default now()
);
create index cookie_consents_user_idx on public.cookie_consents (user_id, created_at desc) where user_id is not null;
create index cookie_consents_anon_idx on public.cookie_consents (anon_id, created_at desc);
alter table public.cookie_consents enable row level security;
-- No policies: the table is only reachable through the two functions below.

create function public.record_cookie_consent(p_anon_id uuid, p_analytics boolean, p_source text, p_version text, p_gpc boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_anon_id is null or p_analytics is null then raise exception 'invalid consent'; end if;
  if p_source not in ('banner', 'settings', 'gpc') then raise exception 'invalid source'; end if;
  insert into public.cookie_consents (anon_id, user_id, analytics, source, policy_version, gpc)
  values (p_anon_id, (select auth.uid()), p_analytics, p_source, left(coalesce(p_version, ''), 20), coalesce(p_gpc, false));
end $$;
revoke all on function public.record_cookie_consent(uuid, boolean, text, text, boolean) from public;
grant execute on function public.record_cookie_consent(uuid, boolean, text, text, boolean) to anon, authenticated;

-- The signed-in person's most recent choice, so a new device or cleared browser can pick it up.
create function public.my_cookie_consent()
returns table (analytics boolean, source text, policy_version text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.analytics, c.source, c.policy_version, c.created_at
    from public.cookie_consents c
   where c.user_id = (select auth.uid())
   order by c.created_at desc limit 1;
$$;
revoke all on function public.my_cookie_consent() from public, anon;
grant execute on function public.my_cookie_consent() to authenticated;
