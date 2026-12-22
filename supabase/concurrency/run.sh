#!/usr/bin/env bash
# Concurrency check for the verified sessions (supabase/migrations/20261210000000_verified_sessions.sql)
# Dice Coins (20261224000000_dice_coins.sql), the shop (20261225000000_shop.sql), rewarded ads
# (20261226000000_rewarded_ads.sql), coin purchases (20261227000000_coin_purchases.sql), the
# economy corrections (20261228000000), achievement rewards (20261229000000), challenges
# (20261231000000), the final owner decisions (20270101000000), the 5-coin standalone ad
# (20270102000000), the verified-only standalone ad (20270103000000) and collecting a game's
# reward (20270107000000) with its rollback on a REAL PostgreSQL with many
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
drop() { local d; for d in "$DB" "$DB"_down "$DB"_down_{open,1,2,3,late,busy}; do psql -d postgres -qc "drop database if exists $d with (force)" >/dev/null 2>&1; done; }
trap drop EXIT

q() { psql -X -Atq -v ON_ERROR_STOP=1 -c "$1"; }
fail=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1: expected $2, got $3"; fail=1; fi
}

# Schema: every migration in order. Games, rules and achievements come seeded by the migration;
# only a running season with model A's default rules is added.
psql -X -q -v ON_ERROR_STOP=1 -f concurrency/bootstrap.sql >/dev/null
# Every table, function, constraint and grant, to compare a rollback with the database before.
schema() { pg_dump --schema-only | grep -vE '^\\(un)?restrict '; }
for m in migrations/*.sql; do
  [ "$m" = migrations/20270107000000_reward_claims.sql ] && before=$(schema)
  psql -X -q -v ON_ERROR_STOP=1 -f "$m" >/dev/null
  # Kept as it is here, for the rollback at the end: later migrations would have to go first.
  [ "$m" != migrations/20270107000000_reward_claims.sql ] || psql -d postgres -qc "create database ${DB}_down template $DB" >/dev/null
done
psql -X -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.seasons (id, name, starts_at, ends_at, levels, published)
values ('s1', 'Test season', now() - interval '30 days', now() + interval '26 days', '[{"xp": 150, "free": {"item": "dice-s1"}, "premium": null}]', true);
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
  # Their coins are not part of any count below.
  q "delete from private.game_rewards where owner = '$id'" >/dev/null
  echo "$id"
}
# A veteran signed in with Google: verified, so the standalone shop ad is open to it.
verified_veteran() {
  local id; id=$(veteran)
  q "insert into auth.identities (user_id, provider) values ('$id', 'google')" >/dev/null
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
TMP=$(mktemp -d); trap 'rm -rf "$TMP"; drop' EXIT

# 1. The same finish reported 20 times at once: paid once.
u=$(veteran); s=$(q "$(as_user "$u" "select public.session_open('spellbound', false)")" | tail -1)
q "update private.game_sessions set started_at = now() - interval '30 minutes' where id = '$s'" >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.session_finish('$s', true)")"); done
parallel "$TMP/dup" "${args[@]}"
check "20 identical reports: one ledger row" 1 "$(q "select count(*) from private.xp_ledger where source = 'game:$s'")"
check "20 identical reports: 150 XP paid in total" 150 "$(cat "$TMP"/dup/*.out | grep -E '^[0-9]+$' | paste -sd+ | bc)"
check "20 identical reports: one reward waiting for the game" 1 "$(q "select count(*) from private.game_rewards where session = '$s'")"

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
check "8 reports at once: eight rewards waiting for the game" 8 "$(q "select count(*) from private.game_rewards where session = '$s'")"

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

# A verified game whose coins wait to be collected: a session finished through session_finish. Prints the session.
ready() { # uid game: a session played for 30 minutes, its end not reported yet
  local s; s=$(q "$(as_user "$1" "select public.session_open('$2', false)")" | tail -1)
  q "update private.game_sessions set started_at = now() - interval '30 minutes', opened_at = opened_at - interval '30 minutes' where id = '$s';
     update private.session_seats set joined_at = joined_at - interval '30 minutes' where session = '$s'" >/dev/null
  echo "$s"
}
finished() { # uid game
  local s; s=$(ready "$1" "$2")
  q "$(as_user "$1" "select public.session_finish('$s', true)")" >/dev/null
  echo "$s"
}

# 14. AdMob's callback for one game's ticket arriving 20 times at once, each with another
#     transaction id: the wheel bonus is paid once (economy corrections: no daily limit).
q "update private.ad_rules set enabled = true; delete from private.wheel_odds; insert into private.wheel_odds values (3, 1)" >/dev/null
u=$(veteran); s=$(finished "$u" spellbound)
t=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_ticket('$s')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
args=(); for i in $(seq 20); do args+=("select public.ad_reward('$t', '$u', 'race-txn-$i')"); done
parallel "$TMP/ad" "${args[@]}"
check "one ad confirmed 20 times at once: one answer 'rewarded'" 1 "$(cat "$TMP"/ad/*.out | grep -c '^rewarded$' || true)"
check "one ad confirmed 20 times at once: 19 duplicates" 19 "$(cat "$TMP"/ad/*.out | grep -c '^duplicate$' || true)"
check "one ad confirmed 20 times at once: one wheel row, twice the game's coins" "1 $(( 2 * $(q "select amount from private.coin_ledger where source = 'play:$s'") ))" \
  "$(q "select count(*) || ' ' || sum(amount) from private.coin_ledger where owner = '$u' and kind = 'wheel'")"

# 15. The same game's ad asked for 20 times at once (taps, two phones): one ticket, one roll.
q "delete from private.wheel_odds; insert into private.wheel_odds values (2, 50), (3, 30), (5, 20)" >/dev/null
u=$(veteran); s=$(finished "$u" spellbound)
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select (public.ad_ticket('$s')->>'ticket') || ' ' || (public.ad_ticket('$s')->>'multiplier')")"); done
parallel "$TMP/tickets" "${args[@]}"
check "20 ad tickets at once for one game: one ticket row" 1 "$(q "select count(*) from private.ad_tickets where session = '$s'")"
check "20 ad tickets at once for one game: every answer the same ticket and multiplier" 1 "$(cat "$TMP"/tickets/*.out | grep -E '^[0-9a-f-]{36} [0-9]+$' | sort -u | wc -l | tr -d ' ')"
check "20 ad tickets at once for one game: no errors" 0 "$(cat "$TMP"/tickets/*.err | grep -c . || true)"

# 16. Many ads for one account at once, each for its own game: all paid (no limit, no cooldown).
q "delete from private.wheel_odds; insert into private.wheel_odds values (2, 1)" >/dev/null
u=$(veteran); args=()
for i in $(seq 10); do
  s=$(finished "$u" trash)
  t=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_ticket('$s')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
  args+=("select public.ad_reward('$t', '$u', 'many-$i')")
done
parallel "$TMP/manyads" "${args[@]}"
check "10 ads for 10 games at once: 10 paid" 10 "$(cat "$TMP"/manyads/*.out | grep -c '^rewarded$' || true)"
check "10 ads for 10 games at once: 10 wheel rows" 10 "$(q "select count(*) from private.coin_ledger where owner = '$u' and kind = 'wheel'")"

# 17. One store transaction passed on 20 times at once (webhook and app sync together), half for
#     another account that restored the same purchase: paid once, to one account.
u=$(veteran); v=$(veteran)
row='[{"product": "dice_coins_1500", "transaction": "GPA.race-1500", "store": "play_store", "sandbox": false}]'
args=(); for i in $(seq 20); do args+=("select public.coin_purchases_record('$([ $((i % 2)) -eq 0 ] && echo "$u" || echo "$v")', '$row'::jsonb)"); done
parallel "$TMP/iap" "${args[@]}"
check "one purchase recorded 20 times at once: one purchase row" 1 "$(q "select count(*) from private.coin_purchases where transaction = 'GPA.race-1500'")"
check "one purchase recorded 20 times at once: 1,500 coins in total" 1500 "$(q "select coalesce(sum(amount), 0) from private.coin_ledger where owner in ('$u', '$v') and kind = 'iap'")"
check "one purchase recorded 20 times at once: no errors" 0 "$(cat "$TMP"/iap/*.err | grep -c . || true)"

# 18. The same refund reported 20 times at once: recorded once, taken once.
owner=$(q "select owner from private.coin_purchases where transaction = 'GPA.race-1500'")
args=(); for _ in $(seq 20); do args+=("select public.coin_refund_record('GPA.race-1500', 'CUSTOMER_SUPPORT')"); done
parallel "$TMP/refund" "${args[@]}"
check "one refund reported 20 times at once: one refund row" 1 "$(q "select count(*) from private.coin_refunds where transaction = 'GPA.race-1500'")"
check "one refund reported 20 times at once: one revoke row of 1,500" "1 -1500" "$(q "select count(*) || ' ' || sum(amount) from private.coin_ledger where source = 'revoke:GPA.race-1500'")"
check "one refund reported 20 times at once: 19 duplicates" 19 "$(cat "$TMP"/refund/*.out | grep -c '^duplicate$' || true)"
check "one refund reported 20 times at once: no errors" 0 "$(cat "$TMP"/refund/*.err | grep -c . || true)"

# 19. A refund and shop purchases at the same moment: never below zero, earned coins kept.
u=$(veteran)
q "select private.coin_post('$u', 'day:seed-earned', 'day', 200)" >/dev/null
q "select public.coin_purchases_record('$u', '[{\"product\": \"dice_coins_500\", \"transaction\": \"GPA.race-500\", \"store\": \"play_store\", \"sandbox\": false}]'::jsonb)" >/dev/null
q "insert into private.shop_items (id, category) values ('rr-1', 'frame'), ('rr-2', 'frame'), ('rr-3', 'frame') on conflict do nothing" >/dev/null
args=("select public.coin_refund_record('GPA.race-500', 'CUSTOMER_SUPPORT')")
for i in 1 2 3; do args+=("$(as_user "$u" "select public.shop_buy('rr-$i')->>'item'")"); done
parallel "$TMP/refundspend" "${args[@]}"
check "refund and spends at once: wallet never below zero" t "$(q "select balance >= 0 from private.coin_wallets where owner = '$u'")"
check "refund and spends at once: wallet equals its ledger" t "$(q "select balance = (select sum(amount) from private.coin_ledger where owner = '$u') from private.coin_wallets where owner = '$u'")"
check "refund and spends at once: the refund recorded once" 1 "$(q "select count(*) from private.coin_refunds where transaction = 'GPA.race-500'")"
check "refund and spends at once: no more taken than the purchase" t "$(q "select coalesce(-sum(amount), 0) <= 500 from private.coin_ledger where source = 'revoke:GPA.race-500'")"

# 20. A challenge claimed 20 times at once: paid once. Challenges on, with race-daily as the only
#     daily one, so it is today's.
q "insert into private.challenges (id, period, metric, target) values ('race-daily', 'daily', 'games', 1);
   update private.challenges set active = (id = 'race-daily') where period = 'daily';
   update private.challenge_rules set enabled = true" >/dev/null
u=$(veteran); finished "$u" trash >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.challenge_claim('race-daily')->>'claimed'")"); done
parallel "$TMP/challenge" "${args[@]}"
check "one challenge claimed 20 times at once: one coin row" 1 "$(q "select count(*) from private.coin_ledger where owner = '$u' and kind = 'challenge'")"
check "one challenge claimed 20 times at once: one answer true" 1 "$(cat "$TMP"/challenge/*.out | grep -c '^true$' || true)"
check "one challenge claimed 20 times at once: no errors" 0 "$(cat "$TMP"/challenge/*.err | grep -c . || true)"

# 21. A verified account checking its achievements 20 times at once: the account reward paid once.
u=$(veteran); q "insert into auth.identities (user_id, provider) values ('$u', 'apple')" >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.achievements_mine() is not null")"); done
parallel "$TMP/verified" "${args[@]}"
check "20 checks of a verified account at once: one unlock" 1 "$(q "select count(*) from private.achievement_unlocks where owner = '$u' and achievement = 'verified-account'")"
check "20 checks of a verified account at once: one coin row" 1 "$(q "select count(*) from private.coin_ledger where owner = '$u' and source = 'ach:verified-account'")"
check "20 checks of a verified account at once: no errors" 0 "$(cat "$TMP"/verified/*.err | grep -c . || true)"

# 22. More than 100 Dice Coins earned in one day (E7, no daily cap).
u=$(veteran); for _ in $(seq 12); do s=$(finished "$u" spellbound); q "$(as_user "$u" "select public.rewards_collect(array['$s']::uuid[])")" >/dev/null; done
check "12 games in one day: more than 100 coins, no cap" t "$(q "select sum(amount) > 100 from private.coin_ledger where owner = '$u' and game_day = private.game_day(now())")"

# 23. Standalone ads (owner decisions): ten tickets of one account confirmed at once, each with
#     its own transaction: three paid, seven recorded as over the day's limit. The amount is the
#     migration's 5 (20270102000000_standalone_ad_reward.sql), not set here.
check "standalone ad amount from the migration" 5 "$(q "select standalone_coins from private.ad_rules")"
q "update private.ad_rules set enabled = true" >/dev/null
u=$(verified_veteran); args=()
for i in $(seq 10); do
  t=$(q "insert into private.ad_coin_tickets (owner, coins, expires_at) values ('$u', 5, now() + interval '1 hour') returning id" | tail -1)
  args+=("select public.ad_reward('$t', '$u', 'coins-$i')")
done
parallel "$TMP/coinads" "${args[@]}"
check "10 standalone ads confirmed at once: 3 paid" 3 "$(cat "$TMP"/coinads/*.out | grep -c '^rewarded$' || true)"
check "10 standalone ads confirmed at once: 7 over the limit" 7 "$(cat "$TMP"/coinads/*.out | grep -c '^limit$' || true)"
check "10 standalone ads confirmed at once: 3 coin rows of 5" "3 15" "$(q "select count(*) || ' ' || sum(amount) from private.coin_ledger where owner = '$u' and source like 'adcoins:%'")"
check "10 standalone ads confirmed at once: no errors" 0 "$(cat "$TMP"/coinads/*.err | grep -c . || true)"

# 24. One standalone ad confirmed 20 times at once with different transactions: paid once.
u=$(verified_veteran)
t=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_coins_ticket()->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
args=(); for i in $(seq 20); do args+=("select public.ad_reward('$t', '$u', 'same-coins-$i')"); done
parallel "$TMP/coinad" "${args[@]}"
check "one standalone ad confirmed 20 times at once: one answer 'rewarded'" 1 "$(cat "$TMP"/coinad/*.out | grep -c '^rewarded$' || true)"
check "one standalone ad confirmed 20 times at once: 19 duplicates" 19 "$(cat "$TMP"/coinad/*.out | grep -c '^duplicate$' || true)"
check "one standalone ad confirmed 20 times at once: one coin row of 5" "1 5" "$(q "select count(*) || ' ' || sum(amount) from private.coin_ledger where owner = '$u' and source like 'adcoins:%'")"

# 25. Standalone tickets asked for 20 times at once (taps, two phones): one open ticket.
u=$(verified_veteran); args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.ad_coins_ticket()->>'ticket'")"); done
parallel "$TMP/cointickets" "${args[@]}"
check "20 standalone tickets at once: one ticket row" 1 "$(q "select count(*) from private.ad_coin_tickets where owner = '$u'")"
check "20 standalone tickets at once: no errors" 0 "$(cat "$TMP"/cointickets/*.err | grep -c . || true)"

# 26. Standalone ads on two phones at once after two paid: tickets and callbacks race, still 3 paid.
u=$(verified_veteran)
for i in 1 2; do
  t=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_coins_ticket()->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
  q "select public.ad_reward('$t', '$u', 'phone-pre-$i')" >/dev/null
done
args=(); for i in $(seq 6); do
  t=$(q "insert into private.ad_coin_tickets (owner, coins, expires_at) values ('$u', 5, now() + interval '1 hour') returning id" | tail -1)
  args+=("select public.ad_reward('$t', '$u', 'phone-$i')" "$(as_user "$u" "select public.ad_coins_ticket()->>'ticket'")")
done
parallel "$TMP/phones" "${args[@]}"
check "two phones racing after two paid ads: 3 paid in all, 15 coins" "3 15" "$(q "select count(*) || ' ' || sum(amount) from private.coin_ledger where owner = '$u' and source like 'adcoins:%'")"

# 26b. The standalone ad for accounts that are not verified (owner decision, 20270103000000): a
#      guest asking for 20 tickets at once gets none, and ten old tickets of a guest and of an
#      unconfirmed email account confirmed at once all answer 'unverified' and pay nothing.
g=$(q "select gen_random_uuid()")
q "insert into auth.users (id, is_anonymous, created_at) values ('$g', true, now() - interval '2 days')" >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$g" "select public.ad_coins_ticket()->>'ticket'")"); done
parallel "$TMP/guesttickets" "${args[@]}"
check "guest asks for 20 standalone tickets at once: no ticket" 0 "$(q "select count(*) from private.ad_coin_tickets where owner = '$g'")"
check "guest asks for 20 standalone tickets at once: 20 refused as not verified" 20 "$(grep -l 'needs a verified account' "$TMP"/guesttickets/*.err | wc -l | tr -d ' ')"
e=$(veteran); args=()
for who in "$g" "$e"; do
  for i in $(seq 5); do
    t=$(q "insert into private.ad_coin_tickets (owner, coins, expires_at) values ('$who', 5, now() + interval '1 hour') returning id" | tail -1)
    args+=("select public.ad_reward('$t', '$who', 'unverified-$who-$i')")
  done
done
parallel "$TMP/unverified" "${args[@]}"
check "10 standalone ads of unverified accounts confirmed at once: all 'unverified'" 10 "$(cat "$TMP"/unverified/*.out | grep -c '^unverified$' || true)"
check "10 standalone ads of unverified accounts confirmed at once: no coins" 0 "$(q "select count(*) from private.coin_ledger where owner in ('$g', '$e') and kind = 'ad'")"
check "10 standalone ads of unverified accounts confirmed at once: no errors" 0 "$(cat "$TMP"/unverified/*.err | grep -c . || true)"

# 27. A guest and an account that both claimed race-daily today, merged: the same merge ticket
#     used 10 times at once, then the economy step retried 10 times at once. One merge, one
#     review record, one reversal, wallets equal their ledgers, nothing below zero.
g=$(q "select gen_random_uuid()"); a=$(veteran)
q "insert into auth.users (id, is_anonymous, created_at) values ('$g', true, now() - interval '2 days')" >/dev/null
finished "$g" trash >/dev/null; finished "$a" trash >/dev/null
q "$(as_user "$g" "select public.challenge_claim('race-daily')")" >/dev/null
q "$(as_user "$a" "select public.challenge_claim('race-daily')")" >/dev/null
secret=$(psql -X -Atq -c "$(as_user "$g" "select public.account_merge_ticket()")" | grep -vE '^(BEGIN|COMMIT|SET|)$' | tail -1)
args=(); for _ in $(seq 10); do args+=("$(as_user "$a" "select public.account_merge('$secret') is not null")"); done
parallel "$TMP/merge" "${args[@]}"
check "one merge ticket used 10 times at once: one merge" 1 "$(cat "$TMP"/merge/*.out | grep -c '^t$' || true)"
check "one merge ticket used 10 times at once: 9 refused" 9 "$(grep -l 'unknown or expired ticket' "$TMP"/merge/*.err | wc -l | tr -d ' ')"
args=(); for _ in $(seq 10); do args+=("select private.merge_economy('$g', '$a')"); done
parallel "$TMP/remerge" "${args[@]}"
check "merge retried 10 times at once: no errors" 0 "$(cat "$TMP"/remerge/*.err | grep -c . || true)"
check "duplicate challenge after merge: one review record, reversed" "1 reversed" "$(q "select count(*) || ' ' || min(status) from private.merge_reviews where guest = '$g'")"
check "duplicate challenge after merge: one reversal of 15" "1 -15" "$(q "select count(*) || ' ' || sum(amount) from private.coin_ledger where owner = '$a' and kind = 'reconcile'")"
check "duplicate challenge after merge: both claim rows kept" 2 "$(q "select count(*) from private.coin_ledger where owner = '$a' and kind = 'challenge'")"
check "duplicate challenge after merge: one challenge reward survives" 15 "$(q "select sum(amount) from private.coin_ledger where owner = '$a' and kind in ('challenge', 'reconcile')")"
check "duplicate challenge after merge: wallet at or above zero" t "$(q "select balance >= 0 from private.coin_wallets where owner = '$a'")"

# 28. No daily session limit: an account with 150 sessions today opens 20 more at once, unrefused.
u=$(veteran)
q "insert into private.game_sessions (host, game, room, started_at, abandoned) select '$u', 'speed', false, now(), true from generate_series(1, 150)" >/dev/null
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.session_open('speed', false)")"); done
parallel "$TMP/nocap" "${args[@]}"
check "20 opens after 150 today: no refusals" 0 "$(cat "$TMP"/nocap/*.err | grep -c . || true)"
check "20 opens after 150 today: one open session" 1 "$(q "select count(*) from private.game_sessions where host = '$u' and not abandoned and finished_at is null")"

# 29. One waiting reward collected 20 times at once (taps, two phones): paid once.
u=$(veteran); s=$(finished "$u" trash)
args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select 'paid ' || (public.rewards_collect(array['$s']::uuid[])->>'paid')")"); done
parallel "$TMP/collect" "${args[@]}"
check "one reward collected 20 times at once: one answer with the coins" 1 "$(cat "$TMP"/collect/*.out | grep -c '^paid 15$' || true)"
check "one reward collected 20 times at once: 19 answers with nothing" 19 "$(cat "$TMP"/collect/*.out | grep -c '^paid 0$' || true)"
check "one reward collected 20 times at once: 15 in the wallet" 15 "$(q "select balance from private.coin_wallets where owner = '$u'")"

# 30. Collect against AdMob's callback for the same reward, 12 rewards of 12 players, 3 of each at
#     once: every reward is paid by one of the two, 15 (collected) or 35 (10 x3 and the day's 5).
q "delete from private.wheel_odds; insert into private.wheel_odds values (3, 1)" >/dev/null
own=''; args=()
for i in $(seq 12); do
  u=$(veteran); own+=",'$u'"; s=$(finished "$u" trash)
  t=$(psql -X -Atq -c "$(as_user "$u" "select public.ad_ticket('$s')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
  for k in 1 2 3; do args+=("select public.ad_reward('$t', '$u', 'both-$i-$k')" "$(as_user "$u" "select 'paid ' || (public.rewards_collect(array['$s']::uuid[])->>'paid')")"); done
done
parallel "$TMP/both" "${args[@]}"
own=${own#,}
won=$(cat "$TMP"/both/*.out | grep -c '^rewarded$' || true); took=$(cat "$TMP"/both/*.out | grep -c '^paid 15$' || true)
echo "      (the ad won $won of 12 races, collecting won $took)"
check "collect against the ad: 12 rewards, 12 payments" 12 $((won + took))
check "collect against the ad: every wallet at 15 or 35" 12 "$(q "select count(*) from private.coin_wallets where owner in ($own) and balance in (15, 35)")"
check "collect against the ad: the wallets hold exactly the winners' coins" $((won * 35 + took * 15)) "$(q "select sum(balance) from private.coin_wallets where owner in ($own)")"
check "collect against the ad: nothing left waiting" 0 "$(q "select count(*) from private.game_rewards where owner in ($own)")"
check "collect against the ad: no errors" 0 "$(cat "$TMP"/both/*.err | grep -c . || true)"

# 31. A guest signs in to an account while both collect and the guest's ad is confirmed: nothing
#     is lost, nothing paid twice (two games at 10, two day bonuses, 20 more only if the ad won).
g=$(q "select gen_random_uuid()"); a=$(veteran)
q "insert into auth.users (id, is_anonymous, created_at) values ('$g', true, now() - interval '2 days')" >/dev/null
s=$(finished "$g" trash); b=$(finished "$a" trash)
t=$(psql -X -Atq -c "$(as_user "$g" "select public.ad_ticket('$s')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1)
secret=$(psql -X -Atq -c "$(as_user "$g" "select public.account_merge_ticket()")" | grep -vE '^(BEGIN|COMMIT|SET|)$' | tail -1)
args=("$(as_user "$a" "select public.account_merge('$secret') is not null")")
for k in 1 2 3 4; do args+=("$(as_user "$g" "select public.rewards_collect(array['$s']::uuid[])")" "$(as_user "$a" "select public.rewards_collect(array['$b']::uuid[])")" "select public.ad_reward('$t', '$g', 'merge-$k')"); done
parallel "$TMP/mergecollect" "${args[@]}"
won=$(cat "$TMP"/mergecollect/*.out | grep -c '^rewarded$' || true)
check "merge, collect and ad at once: one merge" 1 "$(cat "$TMP/mergecollect/1.out" | grep -c '^t$' || true)"
check "merge, collect and ad at once: every coin once" $((30 + won * 20)) "$(q "select sum(balance) from private.coin_wallets where owner in ('$g', '$a')")"
check "merge, collect and ad at once: nothing left waiting" 0 "$(q "select count(*) from private.game_rewards where owner in ('$g', '$a')")"
check "merge, collect and ad at once: no deadlock or other error" 0 "$(cat "$TMP"/mergecollect/*.err | grep -c . || true)"

# 32. Six games of one day reported at once while everything waiting is collected: one day bonus.
u=$(veteran); args=()
for _ in $(seq 6); do
  s=$(q "insert into private.game_sessions (host, season, game, room, started_at) values ('$u', 's1', 'trash', false, now() - interval '30 minutes') returning id" | tail -1)
  q "insert into private.session_seats (session, account, joined_at) values ('$s', '$u', now() - interval '30 minutes')" >/dev/null
  args+=("$(as_user "$u" "select public.session_finish('$s', true)")" "$(as_user "$u" "select public.rewards_collect(array['$s']::uuid[])")")
done
parallel "$TMP/daybonus" "${args[@]}"
check "six games at once: one day bonus, waiting or paid" 1 "$(q "select (select count(*) from private.game_rewards where owner = '$u' and day > 0) + (select count(*) from private.coin_ledger where owner = '$u' and kind = 'day')")"
check "six games at once: six games' coins, waiting or paid" 60 "$(q "select (select coalesce(sum(coins), 0) from private.game_rewards where owner = '$u') + (select coalesce(sum(amount), 0) from private.coin_ledger where owner = '$u' and kind = 'game')")"

# Every wallet equals the sum of its ledger rows after all of the above.
check "every wallet equals its ledger" 0 "$(q "select count(*) from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)")"

# 33 to 36: the rollback of 20270107000000_reward_claims.sql while players use the rewards, on copies
# of the database as that migration left it. Trash pays 10 and the day's 5; the wheel only has x3.
DOWN=rollbacks/20270107000000_reward_claims_down.sql
export PGDATABASE="${DB}_down"
q "update private.ad_rules set enabled = true; delete from private.wheel_odds; insert into private.wheel_odds values (3, 1)" >/dev/null
ticket() { psql -X -Atq -c "$(as_user "$1" "select public.ad_ticket('$2')->>'ticket'")" | grep -E '^[0-9a-f-]{36}$' | tail -1; }
declare -A S T
for k in 1 2 3 4 5 6 7 8; do
  u=$(veteran); F[k]=$u; S[f$k]=$(ready "$u" trash)
  u=$(veteran); C[k]=$u; S[c$k]=$(finished "$u" trash)
  u=$(veteran); A[k]=$u; S[a$k]=$(finished "$u" trash); T[$k]=$(ticket "$u" "${S[a$k]}")
done
copy() { export PGDATABASE=postgres; q "create database ${DB}_down_$1 template ${DB}_down" >/dev/null; export PGDATABASE="${DB}_down_$1"; }
balance() { q "select balance from private.coin_wallets where owner = '$1'"; }
# Today's games that do not have exactly one payment, and wallets that differ from their ledger.
unpaid() { q "select count(*) from private.plays p where at > now() - interval '1 day' and (select count(*) from private.coin_ledger l where l.owner = p.owner and l.source = 'play:' || p.session) <> 1"; }
changed() { diff <(echo "$before") <(echo "$(schema)") | head -20 || true; }
uneven() { q "select count(*) from private.coin_wallets w where balance <> (select coalesce(sum(amount), 0) from private.coin_ledger l where l.owner = w.owner)"; }
hold() { echo "${1% commit;} select pg_sleep(2); commit;"; } # the same transaction, open for 2 s

# 33. The rollback starts while a finish, a collect and an ad's confirmation are not committed yet.
copy open; mkdir "$TMP/downopen"; pids=()
i=0; for sql in "$(hold "$(as_user "${F[1]}" "select public.session_finish('${S[f1]}', true)")")" \
  "$(hold "$(as_user "${C[1]}" "select public.rewards_collect(array['${S[c1]}']::uuid[])")")" \
  "$(hold "begin; select public.ad_reward('${T[1]}', '${A[1]}', 'open-1'); commit;")"; do
  i=$((i + 1)); psql -X -Atq -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>"$TMP/downopen/$i.err" & pids+=($!)
done
sleep 0.7; psql -X -q -v ON_ERROR_STOP=1 -f "$DOWN" >/dev/null 2>"$TMP/downopen/down.err" || true
for p in "${pids[@]}"; do wait "$p" || true; done
check "rollback during open calls: no errors" 0 "$(cat "$TMP"/downopen/*.err | grep -c . || true)"
check "rollback during an open finish: its reward is paid" 15 "$(balance "${F[1]}")"
check "rollback during an open collect: paid once" 15 "$(balance "${C[1]}")"
check "rollback during an open confirmation: 10 x3 and the day's 5" 35 "$(balance "${A[1]}")"
check "rollback: a reward nobody touched is paid" 15 "$(balance "${C[2]}")"
check "rollback: schema, functions, constraints and grants as before the migration" "" "$(changed)"
q "$(as_user "${F[2]}" "select public.session_finish('${S[f2]}', true)")" >/dev/null
check "after the rollback: a game pays when it ends" 15 "$(balance "${F[2]}")"
q "select public.ad_reward('${T[2]}', '${A[2]}', 'after-1'); select public.ad_reward('${T[2]}', '${A[2]}', 'after-2')" >/dev/null
check "after the rollback: an ad opened before it adds its part once" 35 "$(balance "${A[2]}")"
check "after the rollback: every game paid exactly once" 0 "$(unpaid)"
check "after the rollback: every wallet equals its ledger" 0 "$(uneven)"

# 34. The rollback in the middle of 8 finishes, 16 collects and 8 confirmations against collects,
#     spread over 0.3 s, three times. A call that reaches a function after the rollback removed it
#     fails and changes nothing; AdMob sends such a confirmation again.
for round in 1 2 3; do
  copy "$round"; args=("$(cat "$DOWN")")
  for k in 1 2 3 4 5 6 7 8; do
    nap="select pg_sleep($(((k * 5 + round * 3) % 8)) * 0.04);"
    args+=("$nap $(as_user "${F[k]}" "select public.session_finish('${S[f$k]}', true)")")
    for _ in 1 2; do args+=("$nap $(as_user "${C[k]}" "select public.rewards_collect(array['${S[c$k]}']::uuid[])")"); done
    args+=("$nap select public.ad_reward('${T[$k]}', '${A[k]}', 'storm-$k')" "$nap $(as_user "${A[k]}" "select public.rewards_collect(array['${S[a$k]}']::uuid[])")")
  done
  parallel "$TMP/storm$round" "${args[@]}"
  gone=$(cat "$TMP/storm$round"/*.err | grep -c 'ERROR.*does not exist' || true)
  echo "      (round $round: $gone of 40 calls came after the rollback)"
  for k in 1 2 3 4 5 6 7 8; do q "select public.ad_reward('${T[$k]}', '${A[k]}', 'storm-$k')" >/dev/null; done
  check "rollback under load $round: it went through" "" "$(cat "$TMP/storm$round/1.err")"
  check "rollback under load $round: no deadlock, nothing but calls to what it removed failed" 0 "$(cat "$TMP/storm$round"/*.err | grep ERROR | grep -vc 'does not exist' || true)"
  check "rollback under load $round: every game counted and paid exactly once" "24 0" "$(q "select count(*) from private.plays where at > now() - interval '1 day'") $(unpaid)"
  check "rollback under load $round: 16 players at 15, the ad's 8 at 15 or 35" "16 8" "$(q "select count(*) filter (where not ad and balance = 15) || ' ' || count(*) filter (where ad and balance in (15, 35)) from (select w.balance, exists (select 1 from private.ad_tickets t where t.owner = w.owner) as ad from private.coin_wallets w) x")"
  check "rollback under load $round: every wallet equals its ledger" 0 "$(uneven)"
  check "rollback under load $round: schema as before the migration" "" "$(changed)"
done

# 35. Calls that arrive while the rollback holds its locks (kept open for 2 s here): they wait. The
#     finish is paid by the restored rules; the collect and the confirmation reach what is gone, fail
#     and change nothing, and the confirmation AdMob sends again adds the wheel's part.
copy late; mkdir "$TMP/downlate"; pids=()
q "$(as_user "${A[3]}" "select public.rewards_collect(array['${S[a3]}']::uuid[])")" >/dev/null
sed 's/^commit;/select pg_sleep(2); commit;/' "$DOWN" | psql -X -q -v ON_ERROR_STOP=1 >/dev/null 2>"$TMP/downlate/down.err" & pids+=($!)
sleep 0.7; i=0
for sql in "$(as_user "${F[1]}" "select public.session_finish('${S[f1]}', true)")" \
  "$(as_user "${C[1]}" "select public.rewards_collect(array['${S[c1]}']::uuid[])")" \
  "select public.ad_reward('${T[1]}', '${A[1]}', 'late-1')"; do
  i=$((i + 1)); psql -X -Atq -v ON_ERROR_STOP=1 -c "$sql" >/dev/null 2>"$TMP/downlate/$i.err" & pids+=($!)
done
for p in "${pids[@]}"; do wait "$p" || true; done
check "calls during the rollback: the rollback and the finish go through" 0 "$(cat "$TMP"/downlate/{down,1}.err | grep -c . || true)"
check "calls during the rollback: collect and confirmation fail, without a deadlock" 2 "$(cat "$TMP"/downlate/{2,3}.err | grep -c 'ERROR.*does not exist' || true)"
check "calls during the rollback: finish, collect and confirmation paid once" "15 15 15" "$(balance "${F[1]}") $(balance "${C[1]}") $(balance "${A[1]}")"
q "select public.ad_reward('${T[1]}', '${A[1]}', 'late-1'); select public.ad_reward('${T[1]}', '${A[1]}', 'late-1')" >/dev/null
check "calls during the rollback: the confirmation sent again adds its part once" 35 "$(balance "${A[1]}")"
q "select public.ad_reward('${T[3]}', '${A[3]}', 'late-3')" >/dev/null
check "collected before the rollback, ad confirmed after it: base x multiplier, not more" 35 "$(balance "${A[3]}")"
check "calls during the rollback: every game paid exactly once, wallets equal ledgers" "0 0" "$(unpaid) $(uneven)"

# 36. A call that stays open longer than the rollback tries: it gives up and has changed nothing,
#     and other players never waited for it.
copy busy; was=$(schema | md5sum); rows=$(q "select count(*) from private.game_rewards")
psql -X -Atq -c "begin; update private.plays set at = at; select pg_sleep(13); rollback;" >/dev/null & held=$!
sleep 0.5; psql -X -q -f "$DOWN" >/dev/null 2>"$TMP/downbusy.err" & down=$!
sleep 2; t0=$(date +%s%N); q "$(as_user "${C[1]}" "select public.rewards_collect(array['${S[c1]}']::uuid[])")" >/dev/null; took=$((($(date +%s%N) - t0) / 1000000))
wait "$down" || true
check "rollback on a busy table: gives up" 1 "$(grep -c 'rewards are in use' "$TMP/downbusy.err" || true)"
check "rollback on a busy table: nothing changed, only the player's own collect" "$was $((rows - 1)) 15" "$(schema | md5sum) $(q "select count(*) from private.game_rewards") $(q "select sum(balance) from private.coin_wallets")"
check "rollback on a busy table: the player's collect did not wait (under 1 s)" t "$([ "$took" -lt 1000 ] && echo t || echo "$took ms")"
wait "$held" || true

exit $fail
