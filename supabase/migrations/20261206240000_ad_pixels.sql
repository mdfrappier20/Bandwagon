-- Each club can add its own advertising pixel IDs. IDs are public by design (they sit in page source on any website).
-- The strict formats also keep anything but a plain ID out of the page.
alter table public.club_settings
  add column google_ads_id text check (google_ads_id is null or google_ads_id ~ '^AW-[0-9]{6,15}$'),
  add column google_ads_label text check (google_ads_label is null or google_ads_label ~ '^[A-Za-z0-9_-]{6,40}$'),
  add column meta_pixel_id text check (meta_pixel_id is null or meta_pixel_id ~ '^[0-9]{8,20}$'),
  add column tiktok_pixel_id text check (tiktok_pixel_id is null or tiktok_pixel_id ~ '^[A-Z0-9]{10,30}$'),
  add column snap_pixel_id text check (snap_pixel_id is null or snap_pixel_id ~ '^[0-9a-fA-F-]{36}$'),
  add column openai_pixel_id text check (openai_pixel_id is null or openai_pixel_id ~ '^[A-Za-z0-9_-]{6,64}$');

-- Advertising is its own consent choice, separate from analytics.
alter table public.cookie_consents add column marketing boolean not null default false;

drop function public.record_cookie_consent(uuid, boolean, text, text, boolean);
create function public.record_cookie_consent(p_anon_id uuid, p_analytics boolean, p_source text, p_version text, p_gpc boolean default false, p_marketing boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_anon_id is null or p_analytics is null then raise exception 'invalid consent'; end if;
  if p_source not in ('banner', 'settings', 'gpc') then raise exception 'invalid source'; end if;
  insert into public.cookie_consents (anon_id, user_id, analytics, marketing, source, policy_version, gpc)
  values (p_anon_id, (select auth.uid()), p_analytics, coalesce(p_marketing, false), p_source, left(coalesce(p_version, ''), 20), coalesce(p_gpc, false));
end $$;
revoke all on function public.record_cookie_consent(uuid, boolean, text, text, boolean, boolean) from public;
grant execute on function public.record_cookie_consent(uuid, boolean, text, text, boolean, boolean) to anon, authenticated;

drop function public.my_cookie_consent();
create function public.my_cookie_consent()
returns table (analytics boolean, marketing boolean, source text, policy_version text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.analytics, c.marketing, c.source, c.policy_version, c.created_at
    from public.cookie_consents c
   where c.user_id = (select auth.uid())
   order by c.created_at desc limit 1;
$$;
revoke all on function public.my_cookie_consent() from public, anon;
grant execute on function public.my_cookie_consent() to authenticated;
