begin;

create extension if not exists pg_cron;

alter table portfolio_case_private.reviews
  add column deadline_at timestamptz,
  add column reminder_minutes smallint not null default 1440 check (reminder_minutes in (15, 60, 1440, 2880));

create index reviews_collecting_deadline_idx on portfolio_case_private.reviews(deadline_at)
  where phase = 'collecting' and deadline_at is not null;

create table portfolio_case_private.review_notifications (
  workspace_id uuid not null,
  case_id text not null,
  id uuid not null default gen_random_uuid(),
  recipient_id uuid, -- Null addresses the chair inbox.
  kind text not null check (kind in ('vote_reminder', 'all_voted', 'deadline_passed', 'decision_recorded')),
  event_key text not null,
  deadline_at timestamptz,
  eligible integer,
  submitted integer,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (workspace_id, id),
  unique nulls not distinct (workspace_id, case_id, recipient_id, kind, event_key),
  foreign key (workspace_id, case_id) references portfolio_case_private.reviews(workspace_id, case_id) on delete cascade,
  foreign key (workspace_id, recipient_id) references portfolio_case_private.review_members(workspace_id, id)
);
create index review_notifications_recipient_idx
  on portfolio_case_private.review_notifications(workspace_id, recipient_id, created_at desc);

alter table portfolio_case_private.review_notifications enable row level security;
revoke all on table portfolio_case_private.review_notifications from public, anon, authenticated;

-- Use the currently active named members. A changed roster can become complete independently.
create function portfolio_case_private.review_active_tally(p_workspace uuid, p_case text)
returns table (eligible integer, submitted integer, roster_key text)
language sql stable set search_path = ''
as $$
  select count(*)::integer, count(b.member_id)::integer,
    encode(sha256(convert_to(coalesce(string_agg(m.id::text, ',' order by m.id), ''), 'UTF8')), 'hex')
  from portfolio_case_private.review_members m
  left join portfolio_case_private.review_ballots b
    on b.workspace_id = m.workspace_id and b.case_id = p_case and b.member_id = m.id
  where m.workspace_id = p_workspace and m.token_hash is not null;
$$;

create function portfolio_case_private.enqueue_review_deadlines(p_at timestamptz, p_workspace uuid default null, p_case text default null)
returns void language sql set search_path = ''
as $$
  with due as (
    select r.workspace_id, r.case_id, r.deadline_at
    from portfolio_case_private.reviews r
    where r.phase = 'collecting' and r.deadline_at is not null
      and r.deadline_at <= p_at + interval '48 hours'
      and (p_workspace is null or r.workspace_id = p_workspace)
      and (p_case is null or r.case_id = p_case)
      and p_at >= r.deadline_at - make_interval(mins => r.reminder_minutes)
  )
  insert into portfolio_case_private.review_notifications
    (workspace_id, case_id, recipient_id, kind, event_key, deadline_at, eligible, submitted, created_at)
  select d.workspace_id, d.case_id, m.id, 'vote_reminder', extract(epoch from d.deadline_at)::text, d.deadline_at,
    null, null, p_at
  from due d join portfolio_case_private.review_members m on m.workspace_id = d.workspace_id
  where d.deadline_at > p_at and m.token_hash is not null and not exists (
    select 1 from portfolio_case_private.review_ballots b
    where b.workspace_id = d.workspace_id and b.case_id = d.case_id and b.member_id = m.id
  )
  union all
  select d.workspace_id, d.case_id, null::uuid, 'deadline_passed', extract(epoch from d.deadline_at)::text,
    d.deadline_at, t.eligible, t.submitted, p_at
  from due d cross join lateral portfolio_case_private.review_active_tally(d.workspace_id, d.case_id) t
  where d.deadline_at <= p_at
  on conflict do nothing;
$$;

create function portfolio_case_private.enqueue_all_voted(p_at timestamptz, p_workspace uuid, p_case text default null)
returns void language sql set search_path = ''
as $$
  insert into portfolio_case_private.review_notifications
    (workspace_id, case_id, kind, event_key, deadline_at, eligible, submitted, created_at)
  select r.workspace_id, r.case_id, 'all_voted', t.roster_key, r.deadline_at, t.eligible, t.submitted, p_at
  from portfolio_case_private.reviews r
  cross join lateral portfolio_case_private.review_active_tally(r.workspace_id, r.case_id) t
  where r.workspace_id = p_workspace and r.phase = 'collecting' and (p_case is null or r.case_id = p_case)
    and (r.deadline_at is null or p_at < r.deadline_at) and t.eligible > 0 and t.eligible = t.submitted
  on conflict do nothing;
$$;

alter function portfolio_case_private.review_request(text, uuid, text, jsonb) rename to review_request_before_deadlines;
alter function portfolio_case_private.workspace_with_reviews(text, uuid, text, jsonb) rename to workspace_before_notifications;
revoke execute on function portfolio_case_private.review_request_before_deadlines(text, uuid, text, jsonb) from anon;
revoke execute on function portfolio_case_private.workspace_before_notifications(text, uuid, text, jsonb) from anon;

create function portfolio_case_private.review_request(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor record;
  review portfolio_case_private.reviews%rowtype;
  tally record;
  active_case text := p_value ->> 'caseId';
  deadline timestamptz;
  lead_minutes integer;
  moment timestamptz;
  result jsonb;
begin
  if p_action in ('read_notice', 'read_all_notices') then
    select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
    if actor.role is null or actor.role not in ('editor', 'member') then
      raise insufficient_privilege using message = 'Committee access required';
    end if;
    update portfolio_case_private.review_notifications n set read_at = clock_timestamp()
    where n.workspace_id = p_workspace and n.read_at is null
      and n.recipient_id is not distinct from (case when actor.role = 'member' then actor.member_id else null end)
      and (p_action = 'read_all_notices' or n.id::text = (p_value ->> 'id'));
    return jsonb_build_object('ok', true);
  end if;

  if p_action = 'read' then
    result := portfolio_case_private.review_request_before_deadlines(p_action, p_workspace, p_token, p_value);
    select r.* into review from portfolio_case_private.reviews r where r.workspace_id = p_workspace and r.case_id = active_case;
    select * into tally from portfolio_case_private.review_active_tally(p_workspace, active_case);
    return result || jsonb_build_object('deadlineAt', review.deadline_at, 'reminderMinutes', coalesce(review.reminder_minutes, 1440),
      'votingExpired', coalesce(review.deadline_at <= clock_timestamp(), false), 'eligible', tally.eligible, 'eligibleSubmitted', tally.submitted);
  end if;

  select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
  if actor.role is null or actor.role = 'viewer'
    or (actor.role = 'member' and p_action not in ('vote', 'comment'))
    or (actor.role = 'editor' and p_action = 'vote') then
    raise insufficient_privilege using message = 'This link does not authorize that review action';
  end if;

  -- The legacy reviewer uses the same lock. Check expiry only after acquiring it.
  perform 1 from portfolio_case_private.workspaces w where w.id = p_workspace for update;
  select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
  if actor.role is null or actor.role = 'viewer'
    or (actor.role = 'member' and p_action not in ('vote', 'comment'))
    or (actor.role = 'editor' and p_action = 'vote') then
    raise insufficient_privilege using message = 'This link does not authorize that review action';
  end if;
  moment := clock_timestamp();
  select r.* into review from portfolio_case_private.reviews r where r.workspace_id = p_workspace and r.case_id = active_case;
  if p_action = 'vote' and review.phase = 'collecting' and review.deadline_at <= moment then
    raise exception 'The voting deadline has passed.';
  end if;

  if p_action = 'set_deadline' or (p_action = 'start' and review.phase is null and p_value ? 'deadlineAt') then
    begin
      if coalesce(p_value ->> 'deadlineAt', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$' then
        raise exception 'Choose a future voting deadline.';
      end if;
      deadline := (p_value ->> 'deadlineAt')::timestamptz;
      lead_minutes := coalesce((p_value ->> 'reminderMinutes')::integer, 1440);
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      raise exception 'Choose a valid voting deadline and reminder.';
    end;
    if deadline <= moment then raise exception 'Choose a future voting deadline.'; end if;
    if lead_minutes not in (15, 60, 1440, 2880) then raise exception 'Choose a valid voting reminder.'; end if;
  end if;

  if p_action in ('open', 'set_deadline') then
    perform portfolio_case_private.enqueue_review_deadlines(moment, p_workspace, active_case);
  end if;
  if p_action = 'set_deadline' then
    if review.phase is distinct from 'collecting' then raise exception 'The deadline can only change while votes are sealed.'; end if;
    result := jsonb_build_object('ok', true);
  else
    result := portfolio_case_private.review_request_before_deadlines(p_action, p_workspace, p_token, p_value);
  end if;

  if deadline is not null then
    update portfolio_case_private.reviews r set deadline_at = deadline, reminder_minutes = lead_minutes
      where r.workspace_id = p_workspace and r.case_id = active_case;
    perform portfolio_case_private.enqueue_review_deadlines(moment, p_workspace, active_case);
  end if;
  if p_action = 'vote' then
    perform portfolio_case_private.enqueue_all_voted(moment, p_workspace, active_case);
  elsif p_action in ('invite_member', 'reissue_member', 'revoke_member') then
    perform portfolio_case_private.enqueue_all_voted(moment, p_workspace);
    perform portfolio_case_private.enqueue_review_deadlines(moment, p_workspace);
  elsif p_action = 'decide' then
    insert into portfolio_case_private.review_notifications (workspace_id, case_id, recipient_id, kind, event_key, created_at)
    select m.workspace_id, active_case, m.id, 'decision_recorded', 'final', moment
    from portfolio_case_private.review_members m where m.workspace_id = p_workspace and m.token_hash is not null
    on conflict do nothing;
  end if;
  return result;
end;
$$;

create function portfolio_case_private.workspace_with_reviews(p_action text, p_workspace uuid, p_token text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  result jsonb;
  actor record;
  recipient uuid;
begin
  result := portfolio_case_private.workspace_before_notifications(p_action, p_workspace, p_token, p_value);
  if p_action is distinct from 'list' or result ->> 'role' not in ('editor', 'member') then return result; end if;
  select * into actor from portfolio_case_private.review_identity(p_workspace, p_token);
  if actor.role is null or actor.role not in ('editor', 'member') then return result; end if;
  recipient := case when actor.role = 'member' then actor.member_id else null end;
  return result || jsonb_build_object(
    'unreadNotifications', (select count(*) from portfolio_case_private.review_notifications n
      where n.workspace_id = p_workspace and n.recipient_id is not distinct from recipient and n.read_at is null),
    'notifications', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'caseId', n.case_id, 'kind', n.kind,
      'deadlineAt', n.deadline_at, 'eligible', n.eligible, 'submitted', n.submitted,
      'createdAt', n.created_at, 'readAt', n.read_at) order by n.read_at is not null, n.created_at desc, n.id), '[]'::jsonb)
    from (select item.* from portfolio_case_private.review_notifications item where item.workspace_id = p_workspace
      and item.recipient_id is not distinct from recipient
      order by item.read_at is not null, item.created_at desc, item.id limit 100) n)
  );
end;
$$;

revoke all on function portfolio_case_private.review_active_tally(uuid, text) from public, anon, authenticated;
revoke all on function portfolio_case_private.enqueue_review_deadlines(timestamptz, uuid, text) from public, anon, authenticated;
revoke all on function portfolio_case_private.enqueue_all_voted(timestamptz, uuid, text) from public, anon, authenticated;
revoke all on function portfolio_case_private.review_request(text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function portfolio_case_private.workspace_with_reviews(text, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function portfolio_case_private.review_request(text, uuid, text, jsonb) to anon;
grant execute on function portfolio_case_private.workspace_with_reviews(text, uuid, text, jsonb) to anon;

create or replace function public.portfolio_case_workspace(p_action text, p_workspace uuid, p_token text, p_value jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$
  select portfolio_case_private.workspace_with_reviews(p_action, p_workspace, p_token, p_value);
$$;

create or replace function public.portfolio_case_review(p_action text, p_workspace uuid, p_token text, p_value jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$
  select portfolio_case_private.review_request(p_action, p_workspace, p_token, p_value);
$$;

select cron.schedule('portfolio-review-deadlines', '* * * * *',
  'select portfolio_case_private.enqueue_review_deadlines(clock_timestamp())');

commit;
