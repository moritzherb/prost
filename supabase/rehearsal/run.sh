#!/usr/bin/env bash
# Rehearses docs/PRODUCTION_MIGRATION_PLAN.md: a database that starts as production is now
# (production_state.sql), then the plan's own Supabase CLI commands. It starts its own throwaway
# PostgreSQL 17 on localhost and deletes it at the end; there is no way to give it another server.
# Not as root (PostgreSQL refuses that).
#   PG_BIN=/usr/lib/postgresql/17/bin SUPABASE=supabase supabase/rehearsal/run.sh
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
PG_BIN=${PG_BIN:?the bin directory of PostgreSQL 17}
SUPABASE=${SUPABASE:-supabase}
tmp=$(mktemp -d)
export HOME="$tmp" PGHOST=127.0.0.1 PGPORT=${PORT:-54417} PGDATABASE=postgres PGUSER=supabase_admin SUPABASE_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1
unset PGSERVICE PGPASSWORD PGHOSTADDR SUPABASE_ACCESS_TOKEN
"$PG_BIN/initdb" -D "$tmp/data" -U supabase_admin -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
trap '"$PG_BIN/pg_ctl" -D "$tmp/data" -m immediate stop >/dev/null 2>&1; rm -rf "$tmp"' EXIT
"$PG_BIN/pg_ctl" -D "$tmp/data" -l "$tmp/log" -w -o "-p $PGPORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=" start >/dev/null

fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1: expected '$2', got '$3'"; fail=1; fi; }
q() { psql -X -Atq -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }
print() { psql -X -Atq -d "$1" -f "$here/fingerprint.sql"; }
# One call as a signed-in player: database, user id, sql. The role has the API's rights.
as_user() { psql -X -Atq -v ON_ERROR_STOP=1 -d "$1" 2>&1 <<<"begin; set local role authenticated; set local request.jwt.claim.sub = '$2'; $3; commit;" | tail -1; }
url() { echo "postgresql://postgres:local@127.0.0.1:$PGPORT/$1?sslmode=disable"; }
cli() { "$SUPABASE" "$@" --yes --agent no 2>&1; }
versions() { q "$1" "select count(*) || ' ' || max(version) from supabase_migrations.schema_migrations"; }

mkdir -p "$tmp/all/supabase" "$tmp/broken/supabase"
cp -r "$here/../migrations" "$tmp/all/supabase/"
cp -r "$here/../migrations" "$tmp/broken/supabase/"
files=("$tmp"/all/supabase/migrations/*.sql); total=${#files[@]}; last=$(basename "${files[-1]}"); last=${last%%_*}

echo "== Starting state"
psql -X -q -v ON_ERROR_STOP=1 -d postgres -f "$here/production_state.sql" >/dev/null
psql -X -Atqc "select version()" | cut -d, -f1
before=$(print postgres)
rows() { q "$1" "select md5((select jsonb_agg(to_jsonb(b) order by code) from public.boards b)::text || (select count(*) from public.backups) || (select jsonb_agg(to_jsonb(u) order by id) from auth.users u)::text)"; }
data=$(rows postgres)
check "the schema is production's (fingerprint read there on 2026-12-22)" "$(cat "$here/production_fingerprint.txt")" "$before"
for d in noguard broken; do q template1 "create database $d template postgres owner postgres"; done

echo "== Without marking the first migration as applied"
if out=$(cli db push --workdir "$tmp/all" --db-url "$(url noguard)"); then check "the push is refused" refused accepted; else check "the push is refused" "yes" "$(grep -q 'already exists' <<<"$out" && echo yes || echo "$out")"; fi
check "and changed nothing" "$before $data" "$(print noguard) $(rows noguard)"

echo "== The plan"
cli migration repair --status applied 20261103000000 --workdir "$tmp/all" --db-url "$(url postgres)" >/dev/null
check "the first migration is marked as applied" "1 20261103000000" "$(versions postgres)"
check "marking it changed nothing else" "$before $data" "$(print postgres) $(rows postgres)"
dry=$(cli db push --dry-run --workdir "$tmp/all" --db-url "$(url postgres)")
check "the dry run lists the other $((total - 1)) and not the first" "$((total - 1)) 0" "$(grep -oE '[0-9]{14}_[a-z0-9_]+\.sql' <<<"$dry" | sort -u | wc -l) $(grep -c 20261103000000 <<<"$dry" || true)"
check "the dry run changed nothing" "1 20261103000000" "$(versions postgres)"
start=$(date +%s%N)
cli db push --workdir "$tmp/all" --db-url "$(url postgres)" >"$tmp/push" || { cat "$tmp/push"; exit 1; }
echo "      pushed in $((($(date +%s%N) - start) / 1000000)) ms"
check "all $total are recorded" "$total $last" "$(versions postgres)"
check "a second push has nothing to do" yes "$(cli db push --workdir "$tmp/all" --db-url "$(url postgres)" | grep -qi 'up to date' && echo yes)"
check "guests, board and backups are unchanged" "$data" "$(rows postgres)"
after=$(print postgres); echo "$after" | sed 's/^/      /'

echo "== Settings and access afterwards"
check "ads, challenges and sandbox coins off, environment production" "f f f production" "$(q postgres "select (select enabled from private.ad_rules)::text::char || ' ' || (select enabled from private.challenge_rules)::text::char || ' ' || (select credit_sandbox::text::char || ' ' || environment from private.purchase_settings)")"
check "no season or administrator, and exactly the goods of 20270112000000 in the Store" "0 77 0" "$(q postgres "select (select count(*) from public.seasons) || ' ' || (select count(*) from private.shop_items) || ' ' || (select count(*) from private.admins)")"
check "every table in public has row level security" 0 "$(q postgres "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity")"
check "players cannot use the private schema" "f f" "$(q postgres "select has_schema_privilege('anon', 'private', 'usage')::text::char || ' ' || has_schema_privilege('authenticated', 'private', 'usage')::text::char")"
check "the Edge Functions' six calls are open to the service role only" "0 0 6" "$(q postgres "with f as (select p.oid from pg_proc p where pronamespace = 'public'::regnamespace and proname in ('account_delete','ad_reward','claim_entitlement_sync','coin_purchases_record','coin_refund_record','set_entitlements')) select count(*) filter (where has_function_privilege('anon', oid, 'execute')) || ' ' || count(*) filter (where has_function_privilege('authenticated', oid, 'execute')) || ' ' || count(*) filter (where has_function_privilege('service_role', oid, 'execute')) from f")"

echo "== Players who were there before"
g1=00000000-0000-4000-8000-000000000001 g2=00000000-0000-4000-8000-000000000002
check "the old board opens with Premium only (20261202000000)" 1 "$(psql -X -Atq -d postgres 2>&1 <<<"begin; set local role authenticated; set local request.jwt.claim.sub = '$g2'; select name from public.get_board('ABCDEF'); commit;" | grep -c 'premium only')"
q postgres "begin; set local role service_role; select public.set_entitlements('$g2', '[{\"id\": \"premium\", \"expires_at\": null}]'); commit" >/dev/null
check "and then opens unchanged" Rehearsal "$(as_user postgres $g2 "select name from public.get_board('ABCDEF')")"
check "a forged ad ticket pays nothing" unknown "$(q postgres "begin; set local role service_role; select public.ad_reward(gen_random_uuid(), '$g2', 'rehearsal'); commit")"
code=$(as_user postgres $g2 "select public.save_backup('{\"a\": 1}')")
check "an old guest can save and load a backup" '{"a": 1}' "$(as_user postgres $g2 "select public.load_backup('$code')")"
check "an old guest has an empty wallet" 0 "$(as_user postgres $g2 "select public.coins_mine() ->> 'balance'")"
s=$(as_user postgres $g2 "select public.session_open('trash', false)" | grep -oE '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}' | head -1)
q postgres "update private.game_sessions set opened_at = now() - interval '1 hour', started_at = now() - interval '1 hour' where id = '$s'"
as_user postgres $g2 "select public.session_finish('$s', true)" >"$tmp/finish" || true
check "a finished game waits as a reward" 1 "$(q postgres "select count(*) from private.game_rewards where owner = '$g2'")"
due=$(q postgres "select sum(coins + day) from private.game_rewards where owner = '$g2'")
as_user postgres $g2 "select public.rewards_collect(array['$s']::uuid[])" >/dev/null
as_user postgres $g2 "select public.rewards_collect(array['$s']::uuid[])" >/dev/null
check "collected twice, paid once" "$due" "$(as_user postgres $g2 "select public.coins_mine() ->> 'balance'")"
as_user postgres $g1 "select public.delete_my_data()" >/dev/null
check "'delete my data' removes the old board" 0 "$(q postgres "select count(*) from public.boards where owner = '$g1'")"

echo "== A push that breaks off in the middle"
broken="$tmp/broken/supabase/migrations/20261224000000_dice_coins.sql"
cp "$broken" "$tmp/good.sql"; echo "select 1 / 0;" >>"$broken"
cli migration repair --status applied 20261103000000 --workdir "$tmp/broken" --db-url "$(url broken)" >/dev/null
if cli db push --workdir "$tmp/broken" --db-url "$(url broken)" >"$tmp/push"; then check "the push fails" failed passed; else check "the push fails" yes "$(grep -q 'division by zero' "$tmp/push" && echo yes)"; fi
check "it stops before the broken file" 20261223000000 "$(q broken "select max(version) from supabase_migrations.schema_migrations")"
check "nothing of the broken file stays" t "$(q broken "select to_regclass('private.coin_ledger') is null")"
check "guests, board and backups are unchanged" "$data" "$(rows broken)"
cp "$tmp/good.sql" "$broken"
cli db push --workdir "$tmp/broken" --db-url "$(url broken)" >/dev/null
check "the next push finishes the rest" "$total $last" "$(versions broken)"
check "with the same result as in one go" "$after" "$(print broken)"

echo "== All the way back (no players' data yet)"
for f in $(ls -r "$here"/../migrations/*.sql); do
  n=$(basename "$f" .sql); v=${n%%_*}; [ "$v" = 20261103000000 ] && break
  down="$here/../rollbacks/${n}_down.sql"
  # (A file with its own transaction runs without --single-transaction.)
  if [ -f "$down" ]; then PGUSER=postgres psql -X -q -v ON_ERROR_STOP=1 $(grep -qi '^begin' "$down" || echo --single-transaction) -d broken -f "$down" >"$tmp/down" 2>&1 || { check "rollback $n" ok "$(tail -3 "$tmp/down")"; break; }; fi
  # Each one is unmarked before the next: a rollback may refuse while a newer version is recorded (reward_claims does).
  cli migration repair --status reverted "$v" --workdir "$tmp/all" --db-url "$(url broken)" >/dev/null
done
check "only the first migration is still marked as applied" "1 20261103000000" "$(versions broken)"
check "the schema is the starting one" "$before" "$(print broken)"
check "guests, board and backups are unchanged" "$data" "$(rows broken)"
exit $fail
