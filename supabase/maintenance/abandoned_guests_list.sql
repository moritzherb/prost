-- Lists guests that were abandoned with nothing worth keeping. Changes nothing.
-- Run by the owner in the SQL editor; deleting is the separate file abandoned_guests_delete.sql.
-- Rules and schedule: docs/PHASE4_ACCOUNTS.md, "Cleaning up abandoned guests".
--
-- A guest is listed only if all of this is true:
--   * it is still anonymous (never an account, whatever its age);
--   * it was not seen for 180 days: not made, signed in or refreshed (the app refreshes the
--     sign-in whenever it uses the server);
--   * its id is in no table of the app at all, except the traces listed in `traces` below.
-- Every uuid column of every table is looked at, so a table added later protects its rows without
-- a change here. A finished game that counted has a row in private.plays and always protects.

create or replace function pg_temp.abandoned_guests(p_idle interval default interval '180 days')
returns setof uuid
language plpgsql
as $$
declare
  -- What a guest leaves without having earned, made or bought anything: games started but never
  -- counted, rate-limit records, and which account it became.
  traces constant text[] := array['private.game_sessions', 'private.session_seats', 'private.code_lookups',
    'private.friend_request_log', 'private.entitlement_syncs', 'private.merge_tickets',
    'private.merged_guests'];
  found uuid[];
  c record;
begin
  if p_idle < interval '90 days' then raise exception 'too short: a guest idle for less than 90 days is not abandoned'; end if;
  select array_agg(u.id) into found from auth.users u
  where u.is_anonymous
    and greatest(u.created_at, u.last_sign_in_at) < now() - p_idle
    and not exists (select 1 from auth.sessions s where s.user_id = u.id
      and greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc') >= now() - p_idle)
    -- A room it hosted or sat in belongs to the others' verified games too.
    and not exists (select 1 from private.session_seats st join private.game_sessions gs on gs.id = st.session where st.account = u.id and gs.room)
    and not exists (select 1 from private.game_sessions gs where gs.host = u.id and gs.room);
  for c in
    select format('%I.%I', n.nspname, r.relname) t, a.attname col
    from pg_attribute a join pg_class r on r.oid = a.attrelid join pg_namespace n on n.oid = r.relnamespace
    where n.nspname in ('public', 'private') and r.relkind in ('r', 'p') and a.atttypid = 'uuid'::regtype and a.attnum > 0 and not a.attisdropped
      and not (n.nspname || '.' || r.relname = any (traces))
  loop
    exit when found is null;
    execute format('select array_agg(g.guest) from unnest($1) g(guest) where not exists (select 1 from %s x where x.%I = g.guest)', c.t, c.col) into found using found;
  end loop;
  return query select unnest(found);
end;
$$;

select u.id, u.created_at, u.last_sign_in_at from auth.users u where u.id in (select pg_temp.abandoned_guests()) order by u.created_at;
