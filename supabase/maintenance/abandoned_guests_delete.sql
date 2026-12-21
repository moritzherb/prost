-- Deletes the guests that abandoned_guests_list.sql lists. PERMANENT: check that list first, and
-- run this in the same SQL editor tab right after it (it needs the function made there).
-- Rules and schedule: docs/PHASE4_ACCOUNTS.md, "Cleaning up abandoned guests".

do $$
declare
  g uuid;
  n int := 0;
begin
  for g in select pg_temp.abandoned_guests() loop
    -- The traces (games started but never counted), then the sign-in itself.
    perform private.delete_data(g);
    delete from private.entitlement_syncs where user_id = g;
    delete from auth.users where id = g and is_anonymous;
    n := n + 1;
  end loop;
  raise notice '% abandoned guests deleted', n;
end;
$$;
