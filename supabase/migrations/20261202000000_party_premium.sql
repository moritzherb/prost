-- Party boards of your own are Premium (master spec 6.18): sharing a board and loading a friend's
-- board by its code now need Premium, checked here with private.has_entitlement (20261201000000).
-- Boards already shared stay stored; loading them needs Premium from now on. Nothing is deleted.

create or replace function public.share_board(p_name text, p_board jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_code text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.has_entitlement(me, 'premium') then raise exception 'premium only' using errcode = '42501'; end if;
  if (select count(*) from public.boards where owner = me) >= 100 then
    raise exception 'too many shared boards' using errcode = '54000';
  end if;
  loop
    new_code := public.random_code(6);
    begin
      insert into public.boards (code, owner, name, board) values (new_code, me, left(coalesce(nullif(trim(p_name), ''), 'Board'), 40), p_board);
      return new_code;
    exception when unique_violation then
      -- That code is taken: draw another.
    end;
  end loop;
end;
$$;

-- Load a board by its code: signed in, with Premium.
create or replace function public.get_board(p_code text)
returns table (name text, board jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not private.has_entitlement(me, 'premium') then raise exception 'premium only' using errcode = '42501'; end if;
  return query select b.name, b.board from public.boards b where b.code = upper(trim(p_code));
end;
$$;

revoke all on function public.share_board(text, jsonb) from public, anon;
revoke all on function public.get_board(text) from public, anon;
grant execute on function public.share_board(text, jsonb) to authenticated;
grant execute on function public.get_board(text) to authenticated;
