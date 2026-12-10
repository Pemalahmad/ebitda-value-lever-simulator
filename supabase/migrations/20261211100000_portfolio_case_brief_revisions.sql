begin;

alter table portfolio_case_private.case_briefs
  add column version integer not null default 1 check (version > 0),
  add column change_note text not null default '' check (char_length(change_note) <= 300),
  drop constraint case_briefs_pkey,
  add primary key (workspace_id, case_id, version);

-- Brief revisions can be published before formal voting opens.
alter table portfolio_case_private.review_notifications
  add column brief_version integer,
  drop constraint review_notifications_kind_check,
  add constraint review_notifications_kind_check
    check (kind in ('vote_reminder', 'all_voted', 'deadline_passed', 'decision_recorded', 'brief_revised')),
  add constraint review_notifications_brief_version_check
    check ((kind = 'brief_revised' and brief_version is not null and brief_version > 1)
      or (kind <> 'brief_revised' and brief_version is null)),
  drop constraint review_notifications_workspace_id_case_id_fkey,
  add foreign key (workspace_id, case_id) references portfolio_case_private.cases(workspace_id, id) on delete cascade;

create or replace function portfolio_case_private.brief_request(p_action text, p_workspace uuid, p_token text, p_value jsonb)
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
  selected_version integer;
  latest_version integer;
  change_note text := btrim(coalesce(p_value ->> 'note', ''));
begin
  select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
  if actor.role is null then raise insufficient_privilege using message = 'Workspace access denied'; end if;
  if case_key is null or case_key !~ '^[a-zA-Z0-9-]{1,80}$' then raise exception 'Invalid case ID'; end if;

  if p_value ? 'version' then
    if coalesce(p_value ->> 'version', '') !~ '^[1-9][0-9]{0,8}$' then raise exception 'Invalid brief version'; end if;
    selected_version := (p_value ->> 'version')::integer;
  end if;
  if p_action in ('open', 'powerpoint', 'workbook') then
    if p_action = 'open' then
      select b.version, b.brief, b.saved_at, b.change_note into entry.version, entry.brief, entry.saved_at, entry.change_note
      from portfolio_case_private.case_briefs b
      where b.workspace_id = p_workspace and b.case_id = case_key
        and (selected_version is null or b.version = selected_version)
      order by b.version desc limit 1;
      if not found then raise exception 'This case has no saved Decision Brief.'; end if;
      return jsonb_build_object('brief', entry.brief, 'savedAt', entry.saved_at, 'version', entry.version,
        'note', entry.change_note, 'versions', (
          select jsonb_agg(jsonb_build_object('version', b.version, 'savedAt', b.saved_at, 'note', b.change_note)
            order by b.version desc)
          from portfolio_case_private.case_briefs b where b.workspace_id = p_workspace and b.case_id = case_key
        ));
    end if;
    select case when p_action = 'powerpoint' then b.powerpoint else b.workbook end into deck
    from portfolio_case_private.case_briefs b
    where b.workspace_id = p_workspace and b.case_id = case_key
      and (selected_version is null or b.version = selected_version)
    order by b.version desc limit 1;
    if not found then raise exception 'This case has no saved Decision Brief.'; end if;
    return jsonb_build_object('file', encode(deck, 'base64'));
  end if;

  if actor.role is distinct from 'editor' then raise insufficient_privilege using message = 'Workspace access denied'; end if;
  if p_action not in ('attach', 'publish', 'revise') or p_action is null then raise exception 'Unknown brief action'; end if;
  if char_length(change_note) > 300 then raise exception 'Keep the revision note within 300 characters.'; end if;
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
  -- A case row lock serialises revisions and rejects a second chair using an outdated version.
  perform 1 from portfolio_case_private.cases c where c.workspace_id = p_workspace and c.id = case_key for update;
  select coalesce(max(b.version), 0) into latest_version from portfolio_case_private.case_briefs b
  where b.workspace_id = p_workspace and b.case_id = case_key;
  if p_action = 'revise' then
    if latest_version = 0 or selected_version is distinct from latest_version then
      raise exception 'A newer Decision Brief has been published. Open the latest version before revising.';
    end if;
    selected_version := latest_version + 1;
  else
    selected_version := 1;
    if latest_version > 0 then
      if exists (select 1 from portfolio_case_private.case_briefs b
        where b.workspace_id = p_workspace and b.case_id = case_key and b.version = 1
          and b.brief = snapshot and b.powerpoint = deck and b.workbook = sheet) then
        return jsonb_build_object('ok', true, 'version', 1);
      end if;
      raise exception 'A Decision Brief is already saved to this case.';
    end if;
  end if;

  insert into portfolio_case_private.case_briefs (workspace_id, case_id, version, brief, powerpoint, workbook, change_note)
    values (p_workspace, case_key, selected_version, snapshot, deck, sheet, change_note);
  if p_action = 'revise' then
    insert into portfolio_case_private.review_notifications (workspace_id, case_id, recipient_id, kind, event_key, brief_version)
    select m.workspace_id, case_key, m.id, 'brief_revised', selected_version::text, selected_version
    from portfolio_case_private.review_members m where m.workspace_id = p_workspace and m.token_hash is not null
    on conflict do nothing;
  end if;
  return jsonb_build_object('ok', true, 'version', selected_version);
end;
$$;

create or replace function portfolio_case_private.workspace_with_brief_index(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare response jsonb;
begin
  response := portfolio_case_private.workspace_with_reviews(p_action, p_workspace, p_token, p_value);
  if p_action is distinct from 'list' then return response; end if;
  return response || jsonb_build_object(
    'briefCases', (select coalesce(jsonb_agg(t.case_id), '[]'::jsonb) from (
      select distinct b.case_id from portfolio_case_private.case_briefs b where b.workspace_id = p_workspace
    ) t),
    'briefVersions', (select coalesce(jsonb_object_agg(t.case_id, t.version), '{}'::jsonb) from (
      select b.case_id, max(b.version) as version from portfolio_case_private.case_briefs b
      where b.workspace_id = p_workspace group by b.case_id
    ) t)
  ) || case when response ? 'notifications' then jsonb_build_object('notifications', (
    select coalesce(jsonb_agg(notice.value || case when item.brief_version is null then '{}'::jsonb
      else jsonb_build_object('briefVersion', item.brief_version) end order by notice.position), '[]'::jsonb)
    from jsonb_array_elements(response -> 'notifications') with ordinality as notice(value, position)
    left join portfolio_case_private.review_notifications item on item.workspace_id = p_workspace
      and item.id = (notice.value ->> 'id')::uuid
  )) else '{}'::jsonb end;
end;
$$;

commit;
