begin;

create table portfolio_case_private.review_members (
  workspace_id uuid not null references portfolio_case_private.workspaces(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  token_hash bytea,
  primary key (workspace_id, id),
  unique (workspace_id, token_hash)
);
create unique index review_members_name_unique on portfolio_case_private.review_members(workspace_id, lower(name));

create table portfolio_case_private.reviews (
  workspace_id uuid not null,
  case_id text not null,
  phase text not null default 'collecting' check (phase in ('collecting', 'discussion', 'decided')),
  started_at timestamptz not null default now(),
  opened_at timestamptz,
  decision jsonb,
  primary key (workspace_id, case_id),
  foreign key (workspace_id, case_id) references portfolio_case_private.cases(workspace_id, id) on delete restrict,
  check ((phase = 'collecting') = (opened_at is null)),
  check ((phase = 'decided') = (decision is not null))
);

create table portfolio_case_private.review_ballots (
  workspace_id uuid not null,
  case_id text not null,
  member_id uuid not null,
  position text not null check (position in ('approve', 'conditional', 'hold', 'decline')),
  comment text not null check (char_length(comment) between 1 and 1600),
  submitted_at timestamptz not null default now(),
  primary key (workspace_id, case_id, member_id),
  foreign key (workspace_id, case_id) references portfolio_case_private.reviews(workspace_id, case_id) on delete cascade,
  foreign key (workspace_id, member_id) references portfolio_case_private.review_members(workspace_id, id)
);
create index review_ballots_member_idx on portfolio_case_private.review_ballots(workspace_id, member_id);

create table portfolio_case_private.review_comments (
  workspace_id uuid not null,
  case_id text not null,
  id uuid not null,
  author text not null,
  comment text not null check (char_length(comment) between 1 and 1600),
  posted_at timestamptz not null default now(),
  primary key (workspace_id, case_id, id),
  foreign key (workspace_id, case_id) references portfolio_case_private.reviews(workspace_id, case_id) on delete cascade
);

alter table portfolio_case_private.review_members enable row level security;
alter table portfolio_case_private.reviews enable row level security;
alter table portfolio_case_private.review_ballots enable row level security;
alter table portfolio_case_private.review_comments enable row level security;
revoke all on all tables in schema portfolio_case_private from public, anon, authenticated;

-- Role comes from the hashed capability on every request. Member identity is never accepted from the client.
create function portfolio_case_private.review_identity(p_workspace uuid, p_token text)
returns table (role text, member_id uuid, member_name text)
language sql
stable
set search_path = ''
as $$
  with token as (select sha256(convert_to(p_token, 'UTF8')) as hash where p_token ~ '^[a-f0-9]{64}$')
  select case
    when w.editor_hash = t.hash then 'editor'
    when m.id is not null then 'member'
    when exists (select 1 from portfolio_case_private.viewer_links v
      where v.workspace_id = w.id and v.token_hash = t.hash) then 'viewer'
  end, m.id, m.name
  from token t cross join portfolio_case_private.workspaces w
  left join portfolio_case_private.review_members m on m.workspace_id = w.id and m.token_hash = t.hash
  where w.id = p_workspace;
$$;

create function portfolio_case_private.workspace_with_reviews(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor record;
  result jsonb;
begin
  if p_action is distinct from 'list' then
    return portfolio_case_private.request(p_action, p_workspace, p_token, p_value);
  end if;

  select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
  if actor.role = 'member' then
    result := jsonb_build_object('role', 'member', 'memberName', actor.member_name, 'cases', (
      select coalesce(jsonb_agg(c.payload order by c.published_at, c.id), '[]'::jsonb)
      from portfolio_case_private.cases c where c.workspace_id = p_workspace
    ));
  else
    result := portfolio_case_private.request('list', p_workspace, p_token, null);
  end if;

  -- The library can show phase and final outcome, and never carries ballot data.
  return result || jsonb_build_object('reviews', (
    select coalesce(jsonb_object_agg(r.case_id, jsonb_build_object('phase', r.phase, 'decision', r.decision)), '{}'::jsonb)
    from portfolio_case_private.reviews r where r.workspace_id = p_workspace
  ), 'members', case when actor.role = 'editor' then (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'active', m.token_hash is not null) order by m.name), '[]'::jsonb)
    from portfolio_case_private.review_members m where m.workspace_id = p_workspace
  ) else '[]'::jsonb end);
exception when foreign_key_violation then
  if p_action = 'remove' then
    raise exception 'A case with a committee review cannot be deleted.';
  end if;
  raise;
end;
$$;

create function portfolio_case_private.review_request(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor record;
  review portfolio_case_private.reviews%rowtype;
  current_case text := p_value ->> 'caseId';
  opinion text := p_value ->> 'position';
  message_text text := btrim(coalesce(p_value ->> 'comment', ''));
  result jsonb;
  link_token text;
  target uuid;
  chair_name text;
  rationale text;
  conditions text;
  follow_up text;
begin
  select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
  if actor.role is null then
    raise insufficient_privilege using message = 'Workspace access denied';
  end if;

  if p_action is distinct from 'read' then
    if (actor.role = 'member' and p_action not in ('vote', 'comment')) or actor.role = 'viewer'
      or (actor.role = 'editor' and p_action = 'vote') then
      raise insufficient_privilege using message = 'This link does not authorize that review action';
    end if;
    -- Coordinate with case deletion and recheck membership after waiting for another write.
    perform 1 from portfolio_case_private.workspaces w where w.id = p_workspace for update;
    select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
    if actor.role is null or actor.role = 'viewer'
      or (actor.role = 'member' and p_action not in ('vote', 'comment'))
      or (actor.role = 'editor' and p_action = 'vote') then
      raise insufficient_privilege using message = 'This link does not authorize that review action';
    end if;
  end if;

  if p_action in ('invite_member', 'reissue_member', 'revoke_member') then
    if actor.role <> 'editor' then
      raise insufficient_privilege using message = 'Chair access required';
    end if;
    link_token := p_value ->> 'token';
    if p_action <> 'revoke_member' and (link_token is null or link_token !~ '^[a-f0-9]{64}$') then
      raise exception 'Invalid member link.';
    end if;
    if p_action = 'invite_member' then
      chair_name := btrim(coalesce(p_value ->> 'name', ''));
      if char_length(chair_name) not between 1 and 80 then raise exception 'Enter a member name.'; end if;
      if (select count(*) from portfolio_case_private.review_members m where m.workspace_id = p_workspace) >= 100 then
        raise exception 'This workspace has reached its 100-member limit.';
      end if;
      if exists (select 1 from portfolio_case_private.review_members m
        where m.workspace_id = p_workspace and lower(m.name) = lower(chair_name)) then
        raise exception 'A member with this name already exists. Use a replacement link.';
      end if;
      insert into portfolio_case_private.review_members(workspace_id, name, token_hash)
      values (p_workspace, chair_name, sha256(convert_to(link_token, 'UTF8')));
    else
      select m.id into target from portfolio_case_private.review_members m
      where m.workspace_id = p_workspace and m.id::text = (p_value ->> 'memberId');
      if not found then raise exception 'Committee member not found.'; end if;
      update portfolio_case_private.review_members m
      set token_hash = case when p_action = 'revoke_member' then null else sha256(convert_to(link_token, 'UTF8')) end
      where m.workspace_id = p_workspace and m.id = target;
    end if;
    return jsonb_build_object('ok', true);
  end if;

  if not exists (select 1 from portfolio_case_private.cases c where c.workspace_id = p_workspace and c.id = current_case) then
    raise exception 'Shared case not found.';
  end if;

  select r.* into review from portfolio_case_private.reviews r where r.workspace_id = p_workspace and r.case_id = current_case;

  if p_action = 'read' then
    if review.phase is null then return jsonb_build_object('phase', 'not_started'); end if;
    result := jsonb_build_object('phase', review.phase, 'startedAt', review.started_at, 'openedAt', review.opened_at,
      'decision', review.decision, 'submitted', (select count(*) from portfolio_case_private.review_ballots b
        where b.workspace_id = p_workspace and b.case_id = current_case));
    if actor.role = 'member' and review.phase = 'collecting' then
      result := result || jsonb_build_object('ownVote', (
        select jsonb_build_object('position', b.position, 'comment', b.comment)
        from portfolio_case_private.review_ballots b where b.workspace_id = p_workspace and b.case_id = current_case and b.member_id = actor.member_id
      ));
    end if;
    if actor.role in ('member', 'editor') and review.phase in ('discussion', 'decided') then
      result := result || jsonb_build_object('votes', (
        select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'position', b.position,
          'comment', b.comment, 'submittedAt', b.submitted_at) order by m.name), '[]'::jsonb)
        from portfolio_case_private.review_ballots b join portfolio_case_private.review_members m
          on m.workspace_id = b.workspace_id and m.id = b.member_id
        where b.workspace_id = p_workspace and b.case_id = current_case
      ), 'comments', (
        select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'author', c.author, 'comment', c.comment, 'postedAt', c.posted_at)
          order by c.posted_at, c.id), '[]'::jsonb)
        from portfolio_case_private.review_comments c where c.workspace_id = p_workspace and c.case_id = current_case
      ));
    end if;
    return result;
  end if;

  case p_action
    when 'start' then
      insert into portfolio_case_private.reviews(workspace_id, case_id) values (p_workspace, current_case)
      on conflict do nothing;
    when 'vote' then
      if actor.role <> 'member' then raise insufficient_privilege using message = 'A member link is required'; end if;
      if review.phase is distinct from 'collecting' then raise exception 'Voting is closed.'; end if;
      if opinion is null or opinion not in ('approve', 'conditional', 'hold', 'decline')
        or char_length(message_text) not between 1 and 1600 then raise exception 'Choose a position and enter a comment.'; end if;
      insert into portfolio_case_private.review_ballots(workspace_id, case_id, member_id, position, comment)
      values (p_workspace, current_case, actor.member_id, opinion, message_text)
      on conflict (workspace_id, case_id, member_id) do update
      set position = excluded.position, comment = excluded.comment, submitted_at = now();
    when 'open' then
      if review.phase is distinct from 'collecting' then raise exception 'The vote is no longer collecting.'; end if;
      update portfolio_case_private.reviews r set phase = 'discussion', opened_at = now()
      where r.workspace_id = p_workspace and r.case_id = current_case;
    when 'comment' then
      if review.phase is distinct from 'discussion' then raise exception 'Discussion is closed.'; end if;
      if char_length(message_text) not between 1 and 1600 then raise exception 'Enter a discussion comment.'; end if;
      if (select count(*) from portfolio_case_private.review_comments c where c.workspace_id = p_workspace and c.case_id = current_case) >= 200 then
        raise exception 'This case has reached its discussion comment limit.';
      end if;
      insert into portfolio_case_private.review_comments(workspace_id, case_id, id, author, comment)
      values (p_workspace, current_case, (p_value ->> 'commentId')::uuid, case when actor.role = 'editor' then 'Chair' else actor.member_name end, message_text)
      on conflict (workspace_id, case_id, id) do nothing;
    when 'decide' then
      if review.phase is distinct from 'discussion' then raise exception 'Open discussion before recording a final decision.'; end if;
      chair_name := btrim(coalesce(p_value ->> 'chairName', ''));
      rationale := btrim(coalesce(p_value ->> 'rationale', ''));
      conditions := btrim(coalesce(p_value ->> 'conditions', ''));
      follow_up := nullif(p_value ->> 'followUpDate', '');
      if opinion is null or opinion not in ('approve', 'conditional', 'hold', 'decline')
        or char_length(chair_name) not between 1 and 80 or char_length(rationale) not between 1 and 1600
        or char_length(conditions) > 1600 or (opinion = 'conditional' and conditions = '') then
        raise exception 'Enter the decision, chair name, rationale and any required conditions.';
      end if;
      if follow_up is not null and follow_up !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Enter a valid follow-up date.';
      end if;
      update portfolio_case_private.reviews r set phase = 'decided', decision = jsonb_build_object(
        'position', opinion, 'chairName', chair_name, 'rationale', rationale, 'conditions', conditions,
        'followUpDate', follow_up::date, 'recordedAt', now()
      ) where r.workspace_id = p_workspace and r.case_id = current_case;
    else raise exception 'Unknown review action.';
  end case;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function portfolio_case_private.review_identity(uuid, text) from public, anon, authenticated;
revoke all on function portfolio_case_private.workspace_with_reviews(text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function portfolio_case_private.review_request(text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function portfolio_case_private.workspace_with_reviews(text, uuid, text, jsonb) to anon;
grant execute on function portfolio_case_private.review_request(text, uuid, text, jsonb) to anon;
-- Supersede direct use of the original private helper by the gateway.
revoke execute on function portfolio_case_private.request(text, uuid, text, jsonb) from anon;

create or replace function public.portfolio_case_workspace(p_action text, p_workspace uuid, p_token text, p_value jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$
  select portfolio_case_private.workspace_with_reviews(p_action, p_workspace, p_token, p_value);
$$;

create function public.portfolio_case_review(p_action text, p_workspace uuid, p_token text, p_value jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$
  select portfolio_case_private.review_request(p_action, p_workspace, p_token, p_value);
$$;
revoke all on function public.portfolio_case_review(text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.portfolio_case_review(text, uuid, text, jsonb) to anon;

commit;
