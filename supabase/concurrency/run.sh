#!/usr/bin/env bash
# Concurrency check for supabase/proposals/season_sessions.sql on a REAL PostgreSQL with many
# connections (PGlite in the unit tests has one). Each scenario starts N psql processes, holds them
# at an advisory-lock barrier, and releases them together.
#
# Only for a disposable local server: it creates and drops its own database, and refuses any host
# that is not a local socket or localhost. Never point it at production.
#   PGHOST=/path/to/socket PGPORT=54329 PGUSER=postgres supabase/proposals/concurrency/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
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

# Schema: every migration in order, then the proposal.
psql -X -q -v ON_ERROR_STOP=1 -f proposals/concurrency/bootstrap.sql >/dev/null
for m in migrations/*.sql; do psql -X -q -v ON_ERROR_STOP=1 -f "$m" >/dev/null; done
psql -X -q -v ON_ERROR_STOP=1 -f proposals/season_sessions.sql >/dev/null
psql -X -q -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.seasons (id, name, starts_at, ends_at, xp_per_game, levels)
values ('s1', 'Test season', now() - interval '30 days', now() + interval '26 days', 100, '[{"xp": 150, "free": null, "premium": null}]');
insert into private.season_rules (season, daily_cap, weekly_limit, achievement_weekly, repeat_from, repeat_factor, win_bonus)
values ('s1', 1000, 1800, 600, 7, 0.5, 0.25);
insert into private.season_games (season, game, base, floor_s, full_s, win) values
  ('s1', 'speed', 60, 120, 240, 'room'), ('s1', 'trash', 100, 300, 720, 'room'), ('s1', 'spellbound', 150, 600, 1500, 'room');
insert into private.achievements (id, xp) values ('big-crew', 500);
SQL

# A veteran account: 30 days old, 5 earlier verified games.
veteran() {
  local id; id=$(q "select gen_random_uuid()")
  q "insert into auth.users (id, created_at) values ('$id', now() - interval '30 days');
     insert into private.xp_ledger (owner, season, source, kind, game, xp, game_day, created_at)
     select '$id', 's1', 'game:seed-' || g || '-' || left('$id', 8), 'game', 'trash', 0, current_date - 20, now() - interval '20 days'
     from generate_series(1, 5) g" >/dev/null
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
check "20 sessions at once: counted XP stops at the daily cap" 1000 "$(q "$(as_user "$u" "select public.season_xp()")" | tail -1)"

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

# 6. One account opening 20 sessions at once: one stays open, one open seat.
u=$(veteran); args=(); for _ in $(seq 20); do args+=("$(as_user "$u" "select public.session_open('speed', false)")"); done
parallel "$TMP/open" "${args[@]}"
check "20 opens at once: one open session" 1 "$(q "select count(*) from private.game_sessions where host = '$u' and not abandoned and finished_at is null")"
check "20 opens at once: one open seat" 1 "$(q "select count(*) from private.session_seats where account = '$u' and finished_at is null")"

exit $fail
