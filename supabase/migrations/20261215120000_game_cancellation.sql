-- Cancelling a game: refunds single-game orders, voids every ticket for the game and emails the fans.
-- The work is done by the cancel-game function; the database records it and makes sure it can't be bypassed.

alter table public.games
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id),
  add column if not exists cancel_message text;

-- A game becomes "cancelled" only through the cancel-game function (which issues the refunds), and a cancelled
-- game can't be reopened, because its tickets have been voided and its buyers refunded.
create function private.guard_game_cancel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return new; end if; -- server code
  if tg_op = 'INSERT' then
    if new.status = 'cancelled' then raise exception 'New games can''t start out cancelled.'; end if;
    return new;
  end if;
  if old.status = 'cancelled' and new.status is distinct from 'cancelled' then
    raise exception 'This game has been cancelled and its tickets refunded, so it can''t be reopened. Create a new game instead.';
  end if;
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    raise exception 'Use "Cancel game" on the game''s page, so ticket buyers are refunded and told.';
  end if;
  return new;
end $$;
create trigger guard_game_cancel before insert or update of status on public.games
  for each row execute function private.guard_game_cancel();

-- One cancellation email per order and address, even if the cancellation is run again to retry failed refunds.
create table public.game_cancellation_notices (
  game_id uuid not null references public.games(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  email text not null,
  sent_at timestamptz not null default now(),
  primary key (game_id, order_id, email)
);
alter table public.game_cancellation_notices enable row level security;
-- Server code only; no policies.
