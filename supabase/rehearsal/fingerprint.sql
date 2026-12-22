-- One line per kind of object in public and private: how many there are and a checksum over their
-- definitions and what anon, authenticated and service_role may do with them. Reads only.
-- The same lines from two databases mean the same schema. docs/PRODUCTION_MIGRATION_PLAN.md.
with f as (
  select 'fn' k, p.oid::regprocedure::text n, md5(pg_get_functiondef(p.oid)) || ' '
    || (select string_agg(r || '=' || has_function_privilege(r, p.oid, 'execute'), ' ' order by r) from unnest(array['anon','authenticated','service_role']) r) v
  from pg_proc p where pronamespace::regnamespace::text in ('public','private')
  union all
  select 'rel', c.oid::regclass::text, c.relkind::text || ' rls=' || c.relrowsecurity || ' '
    || (select string_agg(r || '=' || concat(case when has_table_privilege(r, c.oid, 'select') then 'r' end, case when has_table_privilege(r, c.oid, 'insert') then 'a' end, case when has_table_privilege(r, c.oid, 'update') then 'w' end, case when has_table_privilege(r, c.oid, 'delete') then 'd' end, case when has_table_privilege(r, c.oid, 'truncate') then 'D' end), ' ' order by r) from unnest(array['anon','authenticated','service_role']) r)
    || ' ' || coalesce((select md5(string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || a.attnotnull || coalesce(pg_get_expr(d.adbin, d.adrelid), ''), ',' order by a.attnum)) from pg_attribute a left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), '')
  from pg_class c where c.relnamespace::regnamespace::text in ('public','private') and c.relkind in ('r','v')
  union all
  select 'con', conrelid::regclass::text || ' ' || conname, md5(pg_get_constraintdef(oid)) from pg_constraint where connamespace::regnamespace::text in ('public','private') and contype <> 'n'
  union all
  select 'idx', schemaname || '.' || indexname, md5(indexdef) from pg_indexes where schemaname in ('public','private')
  union all
  select 'pol', tablename || ' ' || policyname, md5(cmd || roles::text || coalesce(qual, '') || coalesce(with_check, '')) from pg_policies where schemaname in ('public','private')
  union all
  select 'trg', tgrelid::regclass::text || ' ' || tgname, md5(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not tgisinternal and c.relnamespace::regnamespace::text in ('public','private')
)
select k, count(*) as objects, md5(string_agg(n || ' ' || v, E'\n' order by n collate "C")) as sum from f group by k order by k;
