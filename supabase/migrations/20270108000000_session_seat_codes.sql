-- Naming a room's winner without showing anyone's account id.
--
-- session_finish takes the winner's account (p_winner), but the phones in a room must not learn each
-- other's account ids (docs/PREMIUM_BILLING_SETUP.md: keeping them secret protects the purchases).
-- So every seat gets a random code of its own, which its phone tells the room; a winner named by a
-- code is stored as the account behind it. Who wins, what a win needs and what it pays stay as in
-- 20261210000000_verified_sessions.sql.

alter table private.session_seats add column code uuid not null default gen_random_uuid();

-- The code of my own seat.
create function public.session_seat(p_session uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select code from private.session_seats where session = p_session and account = auth.uid()
$$;

revoke all on function public.session_seat(uuid) from public, anon;
grant execute on function public.session_seat(uuid) to authenticated;

-- A code of a seat in the same session becomes its account; anything else stays as it was sent (an
-- account in it counts as before, anything else names nobody).
create function private.seat_winner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.winner := coalesce((select account from private.session_seats where session = new.session and code = new.winner), new.winner);
  return new;
end;
$$;
revoke all on function private.seat_winner() from public, anon, authenticated;

create trigger session_seat_winner before update of winner on private.session_seats
for each row when (new.winner is not null) execute function private.seat_winner();
