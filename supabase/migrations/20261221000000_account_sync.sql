-- Phase 4.6 (docs/PHASE4_ACCOUNTS.md): account sync per key. Each synced localStorage key of an
-- account is its own row with a revision from one sequence; a phone sends a change with the revision
-- it last saw and gets the newer row back when another phone got there first. The phone does the
-- merging (counters per device, history as a union, lists by id). Verified stats and XP are not in
-- here. Accounts only. Written and tested in PGlite only; NOT applied to any database.

create sequence private.account_data_rev;

create table private.account_data (
  owner uuid not null,
  key text not null check (key ~ '^prost:[A-Za-z0-9:@._-]{1,80}$'),
  -- null: deleted on a phone (kept, so the other phones delete it too).
  value text check (octet_length(value) <= 262144),
  rev bigint not null default nextval('private.account_data_rev'),
  updated_at timestamptz not null default now(),
  primary key (owner, key)
);
create index account_data_owner_rev on private.account_data (owner, rev);
revoke all on table private.account_data from public, anon, authenticated;
revoke all on sequence private.account_data_rev from public, anon, authenticated;

-- Everything that changed since the revision the phone has (0: everything).
create function public.sync_pull(p_since bigint default 0)
returns table (key text, value text, rev bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.is_permanent(me) then raise exception 'needs an account' using errcode = 'P0003'; end if;
  return query select d.key, d.value, d.rev from private.account_data d where d.owner = me and d.rev > coalesce(p_since, 0) order by d.rev;
end;
$$;

-- Changes from a phone: [{"key", "value" (null: deleted), "base" (the revision it last saw, 0: none)}].
-- Each answers {"key", "ok", "rev", "value"}: ok with its new revision, or not ok with the server's row
-- (another phone changed it first; the phone merges and sends again). At most 100 changes a call,
-- 400 keys and 5 MB an account.
create function public.sync_push(p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  c jsonb;
  k text;
  v text;
  base bigint;
  cur private.account_data;
  out jsonb := '[]'::jsonb;
  r bigint;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.is_permanent(me) then raise exception 'needs an account' using errcode = 'P0003'; end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 100 then raise exception 'bad changes' using errcode = '22023'; end if;
  for c in select * from jsonb_array_elements(p_changes) loop
    k := c->>'key';
    v := c->>'value';
    base := coalesce((c->>'base')::bigint, 0);
    if k is null or k !~ '^prost:[A-Za-z0-9:@._-]{1,80}$' then raise exception 'bad key' using errcode = '22023'; end if;
    select * into cur from private.account_data d where d.owner = me and d.key = k for update;
    if found and cur.rev <> base then
      out := out || jsonb_build_object('key', k, 'ok', false, 'rev', cur.rev, 'value', cur.value);
      continue;
    end if;
    if not found and v is null then
      out := out || jsonb_build_object('key', k, 'ok', true, 'rev', 0); -- deleting what the server never had
      continue;
    end if;
    r := null;
    insert into private.account_data as d (owner, key, value) values (me, k, v)
      on conflict (owner, key) do update set value = excluded.value, rev = nextval('private.account_data_rev'), updated_at = now()
        where d.rev = base -- another phone inserted it between our check and now: theirs stays
      returning d.rev into r;
    if r is null then
      select * into cur from private.account_data d where d.owner = me and d.key = k;
      out := out || jsonb_build_object('key', k, 'ok', false, 'rev', cur.rev, 'value', cur.value);
    else
      out := out || jsonb_build_object('key', k, 'ok', true, 'rev', r);
    end if;
  end loop;
  if (select count(*) from private.account_data where owner = me) > 400
     or (select coalesce(sum(octet_length(value)), 0) from private.account_data where owner = me) > 5242880 then
    raise exception 'too much synced data' using errcode = '54000';
  end if;
  return out;
end;
$$;

-- Synced data goes with "Delete my data" and account deletion (private.delete_data from 20261218).
create or replace function private.delete_data(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  grp uuid;
  heir uuid;
begin
  if p_user is null then return; end if;
  delete from public.backups where owner = p_user;
  delete from public.boards where owner = p_user;
  delete from public.shared_content where owner = p_user;
  delete from public.content_reports where reporter = p_user;
  -- Leaving a group hands it to the longest member, or ends it (as public.group_leave does).
  for grp in select group_id from public.group_members where user_id = p_user loop
    delete from public.group_members where group_id = grp and user_id = p_user;
    if exists (select 1 from public.social_groups where id = grp and owner = p_user) then
      select user_id into heir from public.group_members where group_id = grp order by joined_at limit 1;
      if heir is null then delete from public.social_groups where id = grp;
      else update public.social_groups set owner = heir where id = grp;
      end if;
    end if;
  end loop;
  delete from public.social_groups where owner = p_user;
  delete from private.friend_request_log where user_id = p_user;
  -- Requests, friendships, blocks and activity go with the profile (on delete cascade).
  delete from public.social_profiles where user_id = p_user;
  delete from private.xp_ledger where owner = p_user;
  delete from private.achievement_unlocks where owner = p_user;
  delete from private.plays where owner = p_user;
  delete from private.wins where winner = p_user;
  delete from private.session_seats where account = p_user;
  -- Rooms this user hosted stay (with its id as host only): the others' verified games are theirs.
  delete from private.game_sessions where host = p_user and not room;
  delete from public.season_claims where owner = p_user;
  delete from public.account_profiles where user_id = p_user;
  delete from private.merge_tickets where guest = p_user;
  delete from private.code_lookups where user_id = p_user;
  delete from private.account_data where owner = p_user;
end;
$$;

revoke all on function public.sync_pull(bigint), public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_pull(bigint), public.sync_push(jsonb) to authenticated;
