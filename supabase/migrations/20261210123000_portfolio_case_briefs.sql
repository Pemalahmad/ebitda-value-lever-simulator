begin;

create table portfolio_case_private.case_briefs (
  workspace_id uuid not null,
  case_id text not null,
  brief jsonb not null,
  powerpoint bytea not null check (octet_length(powerpoint) between 22 and 393216),
  workbook bytea not null check (octet_length(workbook) between 22 and 393216),
  saved_at timestamptz not null default now(),
  primary key (workspace_id, case_id),
  foreign key (workspace_id, case_id) references portfolio_case_private.cases(workspace_id, id) on delete cascade
);
alter table portfolio_case_private.case_briefs enable row level security;
revoke all on portfolio_case_private.case_briefs from public, anon, authenticated;

create function portfolio_case_private.brief_request(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor record;
  case_key text := p_value ->> 'id';
  snapshot jsonb := p_value -> 'brief';
  deck bytea;
  sheet bytea;
  entry portfolio_case_private.case_briefs%rowtype;
  stored_assumptions jsonb;
begin
  select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
  if actor.role is null then raise insufficient_privilege using message = 'Workspace access denied'; end if;
  if case_key is null or case_key !~ '^[a-zA-Z0-9-]{1,80}$' then raise exception 'Invalid case ID'; end if;

  if p_action in ('open', 'powerpoint', 'workbook') then
    select * into entry from portfolio_case_private.case_briefs b where b.workspace_id = p_workspace and b.case_id = case_key;
    if not found then raise exception 'This case has no saved Decision Brief.'; end if;
    if p_action = 'open' then return jsonb_build_object('brief', entry.brief, 'savedAt', entry.saved_at); end if;
    return jsonb_build_object('file', encode(case when p_action = 'powerpoint' then entry.powerpoint else entry.workbook end, 'base64'));
  end if;

  if actor.role is distinct from 'editor' then raise insufficient_privilege using message = 'Workspace access denied'; end if;
  if p_action not in ('attach', 'publish') or p_action is null then raise exception 'Unknown brief action'; end if;
  if jsonb_typeof(snapshot) is distinct from 'object' or pg_column_size(snapshot) > 65536
    or jsonb_typeof(snapshot -> 'hypotheses') is distinct from 'array'
    or jsonb_typeof(snapshot -> 'evidence') is distinct from 'array'
    or jsonb_typeof(snapshot -> 'question') is distinct from 'string'
    or jsonb_typeof(snapshot -> 'answer') is distinct from 'string'
    or jsonb_typeof(snapshot -> 'sponsor') is distinct from 'string'
    or jsonb_typeof(snapshot -> 'deadline') is distinct from 'string'
    or jsonb_typeof(p_value -> 'powerpoint') is distinct from 'string'
    or jsonb_typeof(p_value -> 'workbook') is distinct from 'string'
    or char_length(p_value ->> 'powerpoint') > 524288
    or char_length(p_value ->> 'workbook') > 524288 then
    raise exception 'The Decision Brief or exports exceed the shared case size limit.';
  end if;
  deck := decode(p_value ->> 'powerpoint', 'base64');
  sheet := decode(p_value ->> 'workbook', 'base64');
  if octet_length(deck) < 22 or octet_length(sheet) < 22
    or substring(deck from 1 for 4) <> decode('504b0304', 'hex')
    or substring(sheet from 1 for 4) <> decode('504b0304', 'hex') then
    raise exception 'Invalid Office export';
  end if;

  if p_action = 'publish' then
    if p_value -> 'case' ->> 'id' is distinct from case_key then raise exception 'Invalid case ID'; end if;
    perform portfolio_case_private.request('publish', p_workspace, p_token, p_value -> 'case');
  end if;
  select c.payload -> 'assumptions' -> 'investment' into stored_assumptions
  from portfolio_case_private.cases c where c.workspace_id = p_workspace and c.id = case_key;
  if not found then raise exception 'Shared case not found.'; end if;
  if stored_assumptions is distinct from p_value -> 'investment' then
    raise exception 'Load the shared case before attaching its brief.';
  end if;
  insert into portfolio_case_private.case_briefs (workspace_id, case_id, brief, powerpoint, workbook)
    values (p_workspace, case_key, snapshot, deck, sheet)
    on conflict do nothing;
  if not found and not exists (select 1 from portfolio_case_private.case_briefs b
    where b.workspace_id = p_workspace and b.case_id = case_key
    and b.brief = snapshot and b.powerpoint = deck and b.workbook = sheet) then
    raise exception 'A Decision Brief is already saved to this case.';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function portfolio_case_private.brief_request(text,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function portfolio_case_private.brief_request(text,uuid,text,jsonb) to anon;

create function public.portfolio_case_brief(p_action text, p_workspace uuid, p_token text, p_value jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select portfolio_case_private.brief_request(p_action, p_workspace, p_token, p_value) $$;
revoke execute on function public.portfolio_case_brief(text,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.portfolio_case_brief(text,uuid,text,jsonb) to anon;

create function portfolio_case_private.workspace_with_brief_index(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare response jsonb;
begin
  response := portfolio_case_private.workspace_with_reviews(p_action, p_workspace, p_token, p_value);
  if p_action is distinct from 'list' then return response; end if;
  return response || jsonb_build_object('briefCases', (
    select coalesce(jsonb_agg(b.case_id), '[]'::jsonb)
    from portfolio_case_private.case_briefs b where b.workspace_id = p_workspace
  ));
end;
$$;
revoke execute on function portfolio_case_private.workspace_with_brief_index(text,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function portfolio_case_private.workspace_with_brief_index(text,uuid,text,jsonb) to anon;

create or replace function public.portfolio_case_workspace(p_action text, p_workspace uuid, p_token text, p_value jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select portfolio_case_private.workspace_with_brief_index(p_action, p_workspace, p_token, p_value) $$;

commit;
