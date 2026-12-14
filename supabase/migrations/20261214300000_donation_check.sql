-- Donations by check: the club can show a mailing address so supporters can send a check (no card fees).
alter table public.club_settings
  add column if not exists donation_check_on boolean not null default false,
  add column if not exists donation_check_payee text,
  add column if not exists donation_check_address text,
  add column if not exists donation_check_note text;
