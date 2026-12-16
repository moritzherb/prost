#!/usr/bin/env bash
# Concurrency check for the verified sessions (supabase/migrations/20261210000000_verified_sessions.sql)
# Dice Coins (20261224000000_dice_coins.sql), the shop (20261225000000_shop.sql), rewarded ads
# (20261226000000_rewarded_ads.sql) and coin purchases (20261227000000_coin_purchases.sql)
# on a REAL PostgreSQL with many
# connections (PGlite in the unit tests has one). Each scenario starts N psql processes, holds them
# at an advisory-lock barrier, and releases them together.
#
# Only for a disposable local server: it creates and drops its own database, and refuses any host
# that is not a local socket or localhost. Never point it at production.
#   PGHOST=/path/to/socket PGPORT=54329 PGUSER=postgres supabase/concurrency/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
case "${PGHOST:-}" in
  /*|localhost|127.0.0.1) ;;
  *) echo "Refusing: PGHOST must be a local socket directory or localhost." >&2; exit 2 ;;
esac
DB="prost_concurrency_$$"
export PGDATABASE="$DB"
psql -d postgres -qc "create database $DB" >/dev/null
trap 'psql -d postgres -qc "drop database if exists $DB with (force)" >/dev/null' EXIT

q() { psql -X -Atq -v ON_ERROR_STOP=1 -c "$1"; }
fail=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1: expected $2, got $3"; fail=1; fi
}

# Schema: every migration in order. Games, rules and achievements come seeded by the migration;
# only a running season with model A's default rules is added.
psql -X -q -v ON_ERROR_STOP=1 -f concurrency/bootstrap.sql >/dev/null
for m in migrations/*.sql; do psql -X -q -v ON_ERROR_STOP=1 -f "$m" >/dev/null; done
psql -X -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.seasons (id, name, starts_at, ends_at, levels)
values ('s1', 'Test season', now() - interval '30 days', now() + interval '26 days', '[{"xp": 150, "free": {"item": "dice-s1"}, "premium": null}]');
insert into private.season_rules (season) values ('s1');
SQL

# A veteran account: 30 days old, 5 earlier verified games (20 days ago).
veteran() {
  local id; id=$(q "select gen_random_uuid()")
  q "insert into auth.users (id, created_at) values ('$id', now() - interval '30 days');
     with s as (
       insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at)
       select '$id', 'trash', false, now() - interval '20 days', now() - interval '20 days', now() - interval '20 days'
       from generate_series(1, 5) returning id
     )
     insert into private.plays (owner, session, game, room, full_length, solved, game_day, at)
     select '$id', s.id, 'trash', false, true, false, private.game_day(now()) - 20, now() - interval '20 days' from s" >/dev/null
  echo "$id"
}
as_user() { # uid sql: one transaction as that signed-in user
  printf "begin; select set_config('request.jwt.claim.sub', '%s', true); set local role authenticated; %s; commit;" "$1" "$2"
}
# parallel OUT_DIR cmd...: every argument is one worker's SQL; all start at the same moment.
parallel() {
  local out=$1; shift; mkdir -p "$out"
  psql -X -Atq -c "select pg_advisory_lock(4242)" -c "select pg_sleep(2)" -c "select pg_advisory_unlock(4242)" >/dev/null &
  local barrier=$!; sleep 0.5
  local i=0 pids=()
  for sql in "$@"; do
    i=$((i + 1))
    psql -X -Atq -v ON_ERROR_STOP=1 -c 'do $$ begin perform pg_advisory_lock_shared(4242); perform pg_advisory_unlock_shared(4242); end $$' -c "$sql" >"$out/$i.out" 2>"$out/$i.err" &
    pids+=($!)
  done
  wait "$barrier"; for p in "${pids[@]}"; do wait "$p" || true; done
}
TMP=$(mktemp -d); trap 'rm -rf "$TMP"; psql -d postgres -qc "drop database if exists $DB with (force)" >/dev/null' EXIT

# 1. The same finish reported 20 times at once: paid once.
u=$(veteran); s=$(q "$(as_user "$u" "select public.session_open('spellbound', false)")" | tail -1)
q "update private.game_sessions set started_at = now() - interval '30 minutes' where id = '$s'" >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.session_finish('$s', true)")"); done
parallel "$TMP/dup" "${args[@]}"
check "20 identical reports: one ledger row" 1 "$(q "select count(*) from private.xp_ledger where source = 'game:$s'")"
check "20 identical reports: 150 XP paid in total" 150 "$(cat "$TMP"/dup/*.out | grep -E '^[0-9]+$' | paste -sd+ | bc)"
check "20 identical reports: one coin row for the game" 1 "$(q "select count(*) from private.coin_ledger where source = 'play:$s'")"

# 2. One account finishing 20 sessions at once (set up directly): the repeat rule still sees every
#    earlier finish, because the account's writes are serialized; the daily cap holds on reading.
u=$(veteran); args=()
for _ in $(seq 20); do
  s=$(q "insert into private.game_sessions (host, season, game, room, started_at) values ('$u', 's1', 'spellbound', false, now() - interval '30 minutes') returning id" | tail -1)
  q "insert into private.session_seats (session, account) values ('$s', '$u')" >/dev/null
  args+=("$(as_user "$u" "select public.session_finish('$s', true)")")
done
parallel "$TMP/many" "${args[@]}"
check "20 sessions at once: 6 full and 14 halved (6 x 150 + 14 x 75)" 1950 "$(q "select sum(xp) from private.xp_ledger where owner = '$u' and kind = 'game'")"
check "20 sessions at once: counted game XP stops at the daily cap" 1000 "$(q "select game_xp from private.season_progress('$u', 's1')")"

# 3. The same achievement awarded 20 times at once: one unlock, one ledger row.
u=$(veteran); args=(); for _ in $(seq 20); do args+=("select private.achievement_award('$u', 'big-crew')"); done
parallel "$TMP/ach" "${args[@]}"
check "20 awards: one unlock" 1 "$(q "select count(*) from private.achievement_unlocks where owner = '$u'")"
check "20 awards: one ledger row" 1 "$(q "select count(*) from private.xp_ledger where owner = '$u' and kind = 'achievement'")"
check "20 awards: exactly one call saw it as new" 1 "$(cat "$TMP"/ach/*.out | grep -c '^t$')"

# 4. 10 accounts joining a lobby with 14 seats at once: never more than 16 seats.
h=$(veteran); s=$(q "$(as_user "$h" "select public.session_open('trash', true)")" | tail -1)
for _ in $(seq 13); do q "insert into private.session_seats (session, account) values ('$s', gen_random_uuid())" >/dev/null; done
args=(); for _ in $(seq 10); do v=$(veteran); args+=("$(as_user "$v" "select public.session_join('$s')")"); done
parallel "$TMP/join" "${args[@]}"
check "10 joins into 14 seats: 16 seats" 16 "$(q "select count(*) from private.session_seats where session = '$s'")"
check "10 joins into 14 seats: 8 refused as full" 8 "$(grep -l 'room full' "$TMP"/join/*.err | wc -l | tr -d ' ')"

# 5. A room of 8 reporting the same winner at once: one win, eight game rows, no deadlock.
p=(); for _ in $(seq 8); do p+=("$(veteran)"); done
s=$(q "$(as_user "${p[0]}" "select public.session_open('trash', true)")" | tail -1)
for v in "${p[@]:1}"; do q "$(as_user "$v" "select public.session_join('$s')")" >/dev/null; done
q "$(as_user "${p[0]}" "select public.session_begin('$s')")" >/dev/null
q "update private.game_sessions set started_at = started_at - interval '20 minutes', opened_at = opened_at - interval '20 minutes' where id = '$s';
   update private.session_seats set joined_at = joined_at - interval '20 minutes' where session = '$s'" >/dev/null
args=(); for v in "${p[@]}"; do args+=("$(as_user "$v" "select public.session_finish('$s', true, '${p[3]}')")"); done
parallel "$TMP/room" "${args[@]}"
check "8 reports at once: one win row" 1 "$(q "select count(*) from private.xp_ledger where source = 'win:$s'")"
check "8 reports at once: the win went to the named winner" "${p[3]}" "$(q "select owner from private.xp_ledger where source = 'win:$s'")"
check "8 reports at once: eight game rows" 8 "$(q "select count(*) from private.xp_ledger where source = 'game:$s'")"
check "8 reports at once: no errors (deadlocks, serialization)" 0 "$(cat "$TMP"/room/*.err | grep -c . || true)"
check "8 reports at once: eight coin rows for the game" 8 "$(q "select count(*) from private.coin_ledger where source = 'play:$s'")"

# 6. One account opening 20 sessions at once: one stays open, one open seat.
u=$(veteran); args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.session_open('speed', false)")"); done
parallel "$TMP/open" "${args[@]}"
check "20 opens at once: one open session" 1 "$(q "select count(*) from private.game_sessions where host = '$u' and not abandoned and finished_at is null")"
check "20 opens at once: one open seat" 1 "$(q "select count(*) from private.session_seats where account = '$u' and finished_at is null")"

# 7. The same account asking for its achievements 20 times at once (and finishing a game meanwhile):
#    every unlock once, one ledger row per unlock, no errors.
u=$(veteran); s=$(q "$(as_user "$u" "select public.session_open('trash', false)")" | tail -1)
q "update private.game_sessions set started_at = now() - interval '20 minutes' where id = '$s'" >/dev/null
args=("$(as_user "$u" "select public.session_finish('$s', true)")")
for _ in $(seq 20); do args+=("$(as_user "$u" "select public.achievements_mine() is not null")"); done
parallel "$TMP/mine" "${args[@]}"
check "20 evaluations at once: unlocks equal achievement ledger rows" \
  "$(q "select count(*) from private.achievement_unlocks where owner = '$u'")" \
  "$(q "select count(*) from private.xp_ledger where owner = '$u' and kind = 'achievement'")"
check "20 evaluations at once: first-game unlocked once" 1 "$(q "select count(*) from private.achievement_unlocks where owner = '$u' and achievement = 'first-game'")"
check "20 evaluations at once: no errors" 0 "$(cat "$TMP"/mine/*.err | grep -c . || true)"

# 8. The same reward claimed 20 times at once: one claim row, every call answered with the item.
u=$(veteran)
q "insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day) values ('$u', 's1', 'game:seed-claim', 'game', 'trash', 200, private.game_day(now()))" >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.season_claim('s1', 0, 'free')->>'item'")"); done
parallel "$TMP/claim" "${args[@]}"
check "20 claims at once: one claim row" 1 "$(q "select count(*) from public.season_claims where owner = '$u'")"
check "20 claims at once: 20 answers with the item" 20 "$(cat "$TMP"/claim/*.out | grep -c '^dice-s1$' || true)"

# 9. A room of 8 asking for their achievements while the room's reports come in: no deadlocks.
p=(); for _ in $(seq 8); do p+=("$(veteran)"); done
s=$(q "$(as_user "${p[0]}" "select public.session_open('trash', true)")" | tail -1)
for v in "${p[@]:1}"; do q "$(as_user "$v" "select public.session_join('$s')")" >/dev/null; done
q "$(as_user "${p[0]}" "select public.session_begin('$s')")" >/dev/null
q "update private.game_sessions set started_at = started_at - interval '20 minutes', opened_at = opened_at - interval '20 minutes' where id = '$s';
   update private.session_seats set joined_at = joined_at - interval '20 minutes' where session = '$s'" >/dev/null
args=(); for v in "${p[@]}"; do
  args+=("$(as_user "$v" "select public.session_finish('$s', true, '${p[0]}')")" "$(as_user "$v" "select public.achievements_mine() is not null")")
done
parallel "$TMP/roommine" "${args[@]}"
check "8 reports and 8 evaluations at once: no errors" 0 "$(cat "$TMP"/roommine/*.err | grep -c . || true)"
check "8 reports and 8 evaluations at once: room-first once per seat" 8 "$(q "select count(*) from private.achievement_unlocks a where achievement = 'room-first' and owner in (select account from private.session_seats where session = '$s')")"

# 10. 20 spends of 30 coins at once from a wallet of 100, each for something else: three go through,
#     the others are refused, the wallet never goes below zero.
u=$(veteran)
q "select private.coin_post('$u', 'day:seed-100', 'day', 100 - (select balance from private.coin_wallets where owner = '$u'))" >/dev/null
args=(); for i in $(seq 20); do args+=("select private.coin_post('$u', 'day:spend-$i', 'day', -30)"); done
parallel "$TMP/spend" "${args[@]}"
check "20 spends at once from 100 coins: three go through" 3 "$(q "select count(*) from private.coin_ledger where owner = '$u' and source like 'day:spend-%'")"
check "20 spends at once from 100 coins: 10 left" 10 "$(q "select balance from private.coin_wallets where owner = '$u'")"
check "20 spends at once from 100 coins: 17 refused for lack of coins" 17 "$(grep -l 'not enough coins' "$TMP"/spend/*.err | wc -l | tr -d ' ')"

# 11. The same spend sent 20 times at once (a retried request): taken once.
u=$(veteran)
q "select private.coin_post('$u', 'day:seed-100', 'day', 100 - (select balance from private.coin_wallets where owner = '$u'))" >/dev/null
args=(); for _ in $(seq 20); do args+=("select private.coin_post('$u', 'day:same-spend', 'day', -30)"); done
parallel "$TMP/same" "${args[@]}"
check "the same spend 20 times at once: one ledger row" 1 "$(q "select count(*) from private.coin_ledger where owner = '$u' and source = 'day:same-spend'")"
check "the same spend 20 times at once: 70 left" 70 "$(q "select balance from private.coin_wallets where owner = '$u'")"
check "the same spend 20 times at once: no errors" 0 "$(cat "$TMP"/same/*.err | grep -c . || true)"

# 12. The same item bought 20 times at once (taps, retries, two phones): owned once, paid once.
u=$(veteran)
q "insert into private.shop_items (id, category) values ('race-frame', 'frame'), ('race-a', 'card_back'), ('race-b', 'card_back'), ('race-c', 'card_back'), ('race-d', 'card_back'), ('race-e', 'card_back')" >/dev/null
q "select private.coin_post('$u', 'day:seed-1000', 'day', 1000 - (select balance from private.coin_wallets where owner = '$u'))" >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.shop_buy('race-frame')->>'item'")"); done
parallel "$TMP/buy" "${args[@]}"
check "the same item bought 20 times at once: owned once" 1 "$(q "select count(*) from private.shop_owned where owner = '$u' and item = 'race-frame'")"
check "the same item bought 20 times at once: 750 left" 750 "$(q "select balance from private.coin_wallets where owner = '$u'")"
check "the same item bought 20 times at once: 20 answers with the item" 20 "$(cat "$TMP"/buy/*.out | grep -c '^race-frame$' || true)"

# 13. Five items of 300 at once from 750 coins: two bought, three refused, nothing below zero.
args=(); for i in a b c d e; do args+=("$(as_user "$u" "select public.shop_buy('race-$i')->>'item'")"); done
parallel "$TMP/buy5" "${args[@]}"
check "five items at once from 750: two bought" 2 "$(q "select count(*) from private.shop_owned where owner = '$u' and item like 'race-_'")"
check "five items at once from 750: 150 left" 150 "$(q "select balance from private.coin_wallets where owner = '$u'")"
check "five items at once from 750: three refused for lack of coins" 3 "$(grep -l 'not enough coins' "$TMP"/buy5/*.err | wc -l | tr -d ' ')"

# 14. AdMob's callback for one ticket arriving 20 times at once, each with another transaction id:
#     paid once.
q "update private.ad_rules set ad_coins = 20, daily_limit = 5, cooldown_seconds = 0, wheel = true, multiplier_hours = 24" >/dev/null
u=$(veteran)
t=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_ticket('coins')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
args=(); for i in $(seq 20); do args+=("select public.ad_reward('$t', '$u', 'race-txn-$i')"); done
parallel "$TMP/ad" "${args[@]}"
check "one ad confirmed 20 times at once: one answer 'rewarded'" 1 "$(cat "$TMP"/ad/*.out | grep -c '^rewarded$' || true)"
check "one ad confirmed 20 times at once: 19 duplicates" 19 "$(cat "$TMP"/ad/*.out | grep -c '^duplicate$' || true)"
check "one ad confirmed 20 times at once: one coin row" 1 "$(q "select count(*) from private.coin_ledger where owner = '$u' and kind = 'ad'")"

# 15. The day's last ad place: a coins ticket and a wheel ticket confirmed at the same moment.
q "update private.ad_rules set daily_limit = 1; delete from private.wheel_odds; insert into private.wheel_odds values (3, 1)" >/dev/null
u=$(veteran)
tc=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_ticket('coins')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
tw=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_ticket('wheel')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
parallel "$TMP/adlimit" "select public.ad_reward('$tc', '$u', 'limit-c')" "select public.ad_reward('$tw', '$u', 'limit-w')"
check "two ads for the last place at once: one paid" 1 "$(cat "$TMP"/adlimit/*.out | grep -c '^rewarded$' || true)"
check "two ads for the last place at once: one over the limit" 1 "$(cat "$TMP"/adlimit/*.out | grep -c '^limit$' || true)"

# 16. A waiting x3 multiplier and 10 games ending at once: used by exactly one game.
q "update private.ad_rules set daily_limit = 5; delete from private.wheel_odds; insert into private.wheel_odds values (3, 1)" >/dev/null
u=$(veteran)
t=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_ticket('wheel')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
q "select public.ad_reward('$t', '$u', 'wheel-txn')" >/dev/null
args=(); for _ in $(seq 10); do
  args+=("with s as (insert into private.game_sessions (host, game, room, opened_at, started_at, finished_at) values ('$u', 'trash', false, now() - interval '1 hour', now() - interval '1 hour', now()) returning id)
          insert into private.plays (owner, session, game, room, full_length, solved, game_day, at) select '$u', s.id, 'trash', false, true, false, private.game_day(now()), now() from s")
done
parallel "$TMP/mult" "${args[@]}"
check "x3 and 10 games at once: one wheel bonus row" 1 "$(q "select count(*) from private.coin_ledger where owner = '$u' and kind = 'wheel'")"
check "x3 and 10 games at once: the bonus is twice a medium game" 20 "$(q "select amount from private.coin_ledger where owner = '$u' and kind = 'wheel'")"
check "x3 and 10 games at once: no multiplier left" 0 "$(q "select count(*) from private.coin_multipliers where owner = '$u'")"
check "x3 and 10 games at once: no errors" 0 "$(cat "$TMP"/mult/*.err | grep -c . || true)"

# 17. One store transaction passed on 20 times at once (webhook and app sync together), half for
#     another account that restored the same purchase: paid once, to one account.
u=$(veteran); v=$(veteran)
row='[{"product": "prost_coins_1500", "transaction": "GPA.race-1500", "store": "play_store"}]'
args=(); for i in $(seq 20); do args+=("select public.coin_purchases_record('$([ $((i % 2)) -eq 0 ] && echo "$u" || echo "$v")', '$row'::jsonb)"); done
parallel "$TMP/iap" "${args[@]}"
check "one purchase recorded 20 times at once: one purchase row" 1 "$(q "select count(*) from private.coin_purchases where transaction = 'GPA.race-1500'")"
check "one purchase recorded 20 times at once: 1,500 coins in total" 1500 "$(q "select coalesce(sum(amount), 0) from private.coin_ledger where owner in ('$u', '$v') and kind = 'iap'")"
check "one purchase recorded 20 times at once: no errors" 0 "$(cat "$TMP"/iap/*.err | grep -c . || true)"

# Every wallet equals the sum of its ledger rows after all of the above.
check "every wallet equals its ledger" 0 "$(q "select count(*) from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)")"

exit $fail
