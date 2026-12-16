-- Undo 20261231000000_challenges.sql. Refuses once a challenge has paid Dice Coins: those ledger
-- rows are earned coins and stay (forward-only from then on).
do $$
begin
  if exists (select 1 from private.coin_ledger where kind = 'challenge') then
    raise exception 'challenges have paid coins; this rollback would remove earned records' using errcode = '55000';
  end if;
end;
$$;

drop function public.challenge_claim(text);
drop function public.challenges_mine();
drop function private.challenge_progress(uuid, text, date, date);
drop function private.challenge_period(text, date);

alter table private.coin_ledger drop constraint coin_ledger_kind_check;
alter table private.coin_ledger add constraint coin_ledger_kind_check
  check (kind in ('game', 'day', 'shop', 'refund', 'ad', 'wheel', 'iap', 'revoke', 'achievement'));

drop table private.challenges;
drop table private.challenge_rules;
