import sys
f,md5,prev,n=sys.argv[1:]
v,name=f.split('/')[-1][:-4].split('_',1)
m=open(f).read(); assert '$mig$' not in m
print('''do $do$
declare m text := $mig$'''+m+'''$mig$;
begin
  set local lock_timeout = '2s';
  if (select environment from private.purchase_settings) <> 'staging' then raise exception 'not staging'; end if;
  if (select enabled from private.ad_rules) or (select enabled from private.challenge_rules) then raise exception 'ads or challenges are on'; end if;
  if (select max(version) from supabase_migrations.schema_migrations) <> '%s' or (select count(*) from supabase_migrations.schema_migrations) <> %s then raise exception 'unexpected migration state'; end if;
  if md5(m) <> '%s' then raise exception 'file differs: %%', md5(m); end if;
  execute m;
  insert into supabase_migrations.schema_migrations (version, name, statements) values ('%s', '%s', array[m]);
end
$do$;''' % (prev,n,md5,v,name))
