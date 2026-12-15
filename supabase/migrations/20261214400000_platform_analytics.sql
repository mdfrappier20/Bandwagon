-- Bandwagon's own analytics (GA4 and Firebase), set by platform admins in HQ and applied to every page.
-- Stored in the existing platform_settings key/value table, which only platform admins can read or change.
insert into public.platform_settings (key, value) values
  ('ga4_measurement_id', 'null'::jsonb),
  ('firebase_config', 'null'::jsonb)
on conflict (key) do nothing;

-- Keep the stored default in step with the 3% platform fee (informational; the live rate is club_billing.platform_fee_bps).
update public.platform_settings set value = '300'::jsonb where key = 'default_fee_bps' and value = '200'::jsonb;

-- What the website needs to load analytics. These identifiers are public by design (they sit in page source for any site that uses them).
create or replace function public.platform_analytics()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ga4', case when jsonb_typeof(g.value) = 'string' and (g.value #>> '{}') ~ '^G-[A-Z0-9]{4,20}$' then g.value #>> '{}' else null end,
    'firebase', case when jsonb_typeof(f.value) = 'object' then (
      select jsonb_object_agg(k, f.value -> k)
      from unnest(array['apiKey','authDomain','projectId','appId','measurementId']) k
      where f.value ? k
    ) else null end
  )
  from (select value from public.platform_settings where key = 'ga4_measurement_id') g,
       (select value from public.platform_settings where key = 'firebase_config') f
$$;
revoke all on function public.platform_analytics() from public;
grant execute on function public.platform_analytics() to anon, authenticated;
