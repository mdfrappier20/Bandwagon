-- Bandwagon's platform fee moves from 2% to 3% for every club. HQ can still override it per club.
alter table public.club_billing alter column platform_fee_bps set default 300;
update public.club_billing set platform_fee_bps = 300 where platform_fee_bps = 200;
