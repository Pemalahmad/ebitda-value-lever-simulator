begin;

create schema portfolio_case_private;
revoke all on schema portfolio_case_private from public, anon, authenticated;

create table portfolio_case_private.workspaces (
  id uuid primary key,
  editor_hash bytea not null,
  created_at timestamptz not null default now()
);

create table portfolio_case_private.viewer_links (
  workspace_id uuid not null references portfolio_case_private.workspaces(id) on delete cascade,
  token_hash bytea not null,
  primary key (workspace_id, token_hash)
);

create table portfolio_case_private.cases (
  workspace_id uuid not null references portfolio_case_private.workspaces(id) on delete cascade,
  id text not null,
  payload jsonb not null,
  published_at timestamptz not null default now(),
  primary key (workspace_id, id)
);

alter table portfolio_case_private.workspaces enable row level security;
alter table portfolio_case_private.viewer_links enable row level security;
alter table portfolio_case_private.cases enable row level security;
revoke all on all tables in schema portfolio_case_private from public, anon, authenticated;

-- The workspace token is the capability. Full tokens are never stored in the database.
create function portfolio_case_private.request(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  access_hash bytea;
  editor boolean;
  case_id text;
  value_token text;
begin
  if p_workspace is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise insufficient_privilege using message = 'Workspace access denied';
  end if;
  access_hash := pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));

  if p_action = 'create' then
    perform pg_catalog.pg_advisory_xact_lock(92615311);
    if not exists (select 1 from portfolio_case_private.workspaces w where w.id = p_workspace)
      and (select count(*) from portfolio_case_private.workspaces w where w.created_at > now() - interval '1 hour') >= 60 then
      raise exception 'Workspace creation is temporarily limited';
    end if;
    insert into portfolio_case_private.workspaces(id, editor_hash) values (p_workspace, access_hash) on conflict do nothing;
  end if;

  select w.editor_hash = access_hash into editor from portfolio_case_private.workspaces w where w.id = p_workspace;

  if p_action = 'list' and (editor or exists (
    select 1 from portfolio_case_private.viewer_links v where v.workspace_id = p_workspace and v.token_hash = access_hash
  )) then
    return jsonb_build_object('role', case when editor then 'editor' else 'viewer' end, 'cases', (
      select coalesce(jsonb_agg(c.payload order by c.published_at, c.id), '[]'::jsonb)
      from portfolio_case_private.cases c where c.workspace_id = p_workspace
    ));
  end if;

  if editor is not true then
    raise insufficient_privilege using message = 'Workspace access denied';
  end if;

  -- Serialise writes within a workspace and check limits under that lock.
  perform 1 from portfolio_case_private.workspaces w where w.id = p_workspace for update;
  case p_action
    when 'create' then null;
    when 'publish' then
      case_id := p_value ->> 'id';
      if jsonb_typeof(p_value) is distinct from 'object' or pg_column_size(p_value) > 131072
        or p_value ->> 'schema' is distinct from 'value-lever/portfolio-case/1'
        or case_id is null or case_id !~ '^[a-zA-Z0-9-]{1,80}$'
        or char_length(btrim(coalesce(p_value ->> 'name', ''))) not between 1 and 80
        or jsonb_typeof(p_value -> 'assumptions') is distinct from 'object'
        or jsonb_typeof(p_value -> 'portfolio') is distinct from 'object'
        or jsonb_typeof(p_value -> 'stress') is distinct from 'object' then
        raise exception 'Invalid portfolio case';
      end if;
      if exists (select 1 from portfolio_case_private.cases c where c.workspace_id = p_workspace and c.id = case_id) then
        if not exists (select 1 from portfolio_case_private.cases c where c.workspace_id = p_workspace and c.id = case_id and c.payload = p_value) then
          raise exception 'A different snapshot already uses this case ID';
        end if;
        return jsonb_build_object('ok', true);
      end if;
      if (select count(*) from portfolio_case_private.cases c where c.workspace_id = p_workspace) >= 100 then
        raise exception 'This workspace has reached its 100-case limit';
      end if;
      insert into portfolio_case_private.cases(workspace_id, id, payload) values (p_workspace, case_id, p_value);
    when 'remove' then
      delete from portfolio_case_private.cases c where c.workspace_id = p_workspace and c.id = p_value #>> '{}';
    when 'invite' then
      value_token := p_value #>> '{}';
      if value_token is null or value_token !~ '^[a-f0-9]{64}$' then
        raise exception 'Invalid viewer token';
      end if;
      if (select count(*) from portfolio_case_private.viewer_links v where v.workspace_id = p_workspace) >= 100 then
        raise exception 'This workspace has reached its 100-link limit';
      end if;
      insert into portfolio_case_private.viewer_links(workspace_id, token_hash)
      values (p_workspace, pg_catalog.sha256(pg_catalog.convert_to(value_token, 'UTF8'))) on conflict do nothing;
    when 'revoke' then
      delete from portfolio_case_private.viewer_links v where v.workspace_id = p_workspace;
    else raise exception 'Unknown workspace action';
  end case;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function portfolio_case_private.request(text, uuid, text, jsonb) from public, anon, authenticated;
grant usage on schema portfolio_case_private to anon;
grant execute on function portfolio_case_private.request(text, uuid, text, jsonb) to anon;

-- Only the invoker wrapper is exposed through the Data API.
create function public.portfolio_case_workspace(p_action text, p_workspace uuid, p_token text, p_value jsonb default null)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select portfolio_case_private.request(p_action, p_workspace, p_token, p_value);
$$;
revoke all on function public.portfolio_case_workspace(text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.portfolio_case_workspace(text, uuid, text, jsonb) to anon;

commit;
