-- LOCAL VALIDATION ONLY. A tiny subset of pgTAP so the test files can run in
-- PGlite (real pgTAP is not available there). Supports: no_plan, plan, ok, is,
-- isnt, lives_ok, throws_ok(sql, sqlstate, message-fragment, description),
-- finish. Semantics follow pgTAP for these functions. Output is TAP text rows.

create schema tap;
grant usage on schema tap to public;

create function tap._next() returns int language plpgsql as $$
declare v int := coalesce(nullif(current_setting('tap.n', true), '')::int, 0) + 1;
begin
  perform set_config('tap.n', v::text, false);
  return v;
end $$;

create function tap._report(p_ok boolean, p_desc text, p_diag text default null) returns text
language plpgsql as $$
declare v int := tap._next();
begin
  if not p_ok then
    perform set_config('tap.failed', (coalesce(nullif(current_setting('tap.failed', true), '')::int, 0) + 1)::text, false);
  end if;
  return case when p_ok then 'ok ' else 'not ok ' end || v || ' - ' || coalesce(p_desc, '')
         || coalesce(E'\n# ' || p_diag, '');
end $$;

create function tap.no_plan() returns text language sql as $$
  select set_config('tap.n', '0', false) || set_config('tap.failed', '0', false) || '# no plan'
$$;
create function tap.plan(p_n int) returns text language sql as $$
  select set_config('tap.n', '0', false) || set_config('tap.failed', '0', false) || '1..' || p_n
$$;
create function tap.ok(p_ok boolean, p_desc text default null) returns text language sql as $$
  select tap._report(coalesce(p_ok, false), p_desc)
$$;
create function tap.is(p_have anyelement, p_want anyelement, p_desc text default null) returns text
language sql as $$
  select tap._report(p_have is not distinct from p_want, p_desc,
                     case when p_have is not distinct from p_want then null
                          else 'have: ' || coalesce(p_have::text, 'NULL') || ' want: ' || coalesce(p_want::text, 'NULL') end)
$$;
create function tap.isnt(p_have anyelement, p_want anyelement, p_desc text default null) returns text
language sql as $$
  select tap._report(p_have is distinct from p_want, p_desc)
$$;
create function tap.lives_ok(p_sql text, p_desc text default null) returns text language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    return tap._report(false, p_desc, 'threw ' || v_state || ': ' || v_msg);
  end;
  return tap._report(true, p_desc);
end $$;
create function tap.throws_ok(p_sql text, p_state text, p_msg text, p_desc text default null) returns text
language plpgsql as $$
declare v_state text; v_msg text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if (p_state is null or v_state = p_state) and (p_msg is null or v_msg ilike '%' || p_msg || '%') then
      return tap._report(true, p_desc);
    end if;
    return tap._report(false, p_desc, 'wrong error ' || v_state || ': ' || v_msg
                       || ' (wanted ' || coalesce(p_state, '*') || ' / ' || coalesce(p_msg, '*') || ')');
  end;
  return tap._report(false, p_desc, 'no exception was raised (wanted ' || coalesce(p_state, '*') || ')');
end $$;
create function tap.finish() returns text language sql as $$
  select '# done: ' || coalesce(nullif(current_setting('tap.n', true), ''), '0') || ' tests, '
         || coalesce(nullif(current_setting('tap.failed', true), ''), '0') || ' failed'
$$;
grant execute on all functions in schema tap to public;
