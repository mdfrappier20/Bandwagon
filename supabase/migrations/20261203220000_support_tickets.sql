-- Support requests from club admins. Created only by the submit-support-ticket function (which also sends the emails).
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number bigint generated always as identity (start with 1001) unique,
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  name text,
  email text not null,
  category text not null check (category in ('technical', 'billing', 'other')),
  subject text not null check (char_length(subject) between 3 and 120),
  message text not null check (char_length(message) between 10 and 5000),
  related_order text check (char_length(related_order) <= 40),
  page_url text check (char_length(page_url) <= 500),
  user_agent text check (char_length(user_agent) <= 400),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now()
);
create index support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create index support_tickets_club_idx on public.support_tickets (club_id, created_at desc);
alter table public.support_tickets enable row level security;

create policy "support tickets: read" on public.support_tickets for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_club_member(club_id, array['owner','admin']::public.club_role[])
    or private.is_platform_admin()
  );
