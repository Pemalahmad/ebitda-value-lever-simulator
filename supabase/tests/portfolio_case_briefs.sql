begin;
set local role anon;

do $$
declare
  workspace uuid := gen_random_uuid();
  editor text := repeat('a', 64);
  member text := repeat('b', 64);
  viewer text := repeat('c', 64);
  fixture jsonb := jsonb_build_object('id','brief-test','name','Synthetic brief case','schema','value-lever/portfolio-case/1',
    'assumptions',jsonb_build_object('investment','{"name":"Synthetic"}'::jsonb),'portfolio','{}'::jsonb,'stress','{}'::jsonb);
  draft jsonb := '{"question":"Proceed?","answer":"Pilot","sponsor":"Treasury","deadline":"","hypotheses":[],"evidence":[]}'::jsonb;
  office text := encode(decode('504b0304' || repeat('00',20), 'hex'), 'base64');
  request jsonb;
  revision jsonb;
  inbox jsonb;
  office2 text := encode(decode('504b0304' || repeat('01',20), 'hex'), 'base64');
begin
  perform public.portfolio_case_workspace('create', workspace, editor);
  perform public.portfolio_case_workspace('invite', workspace, editor, to_jsonb(viewer));
  perform public.portfolio_case_review('invite_member', workspace, editor, jsonb_build_object('token',member,'name','Synthetic member'));
  request := jsonb_build_object('id',fixture->>'id','case',fixture,'investment',fixture->'assumptions'->'investment',
    'brief',draft,'powerpoint',office,'workbook',office);
  perform public.portfolio_case_brief('publish',workspace,editor,request);
  if public.portfolio_case_brief('open',workspace,member,'{"id":"brief-test"}')->'brief' is distinct from draft then
    raise exception 'Member could not read the attached brief';
  end if;
  if public.portfolio_case_brief('powerpoint',workspace,member,'{"id":"brief-test"}')->>'file' is distinct from office
    or public.portfolio_case_brief('workbook',workspace,viewer,'{"id":"brief-test"}')->>'file' is distinct from office then
    raise exception 'Downloads did not preserve bytes';
  end if;
  if public.portfolio_case_workspace('list',workspace,member)->'briefCases' <> '["brief-test"]'::jsonb then
    raise exception 'Attachment index missing';
  end if;
  begin
    perform public.portfolio_case_brief('attach',workspace,member,request);
    raise exception 'Member published a brief';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.portfolio_case_brief('open',workspace,repeat('d',64),'{"id":"brief-test"}');
    raise exception 'Invalid token read a brief';
  exception when insufficient_privilege then null;
  end;
  revision := request || jsonb_build_object('version',1,'note','Updated treasury evidence',
    'brief',draft || '{"answer":"Hold"}'::jsonb,'powerpoint',office2,'workbook',office2);
  perform public.portfolio_case_brief('revise',workspace,editor,revision);
  if public.portfolio_case_brief('open',workspace,member,'{"id":"brief-test"}')->>'version' <> '2'
    or public.portfolio_case_brief('powerpoint',workspace,member,'{"id":"brief-test","version":1}')->>'file' is distinct from office
    or public.portfolio_case_brief('workbook',workspace,member,'{"id":"brief-test","version":2}')->>'file' is distinct from office2 then
    raise exception 'Revision did not preserve both versions and downloads';
  end if;
  inbox := public.portfolio_case_workspace('list',workspace,member);
  if inbox->'briefVersions'->>'brief-test' <> '2' or jsonb_array_length(inbox->'notifications') <> 1
    or inbox->'notifications'->0->>'briefVersion' <> '2' or inbox->'notifications'->0->>'kind' <> 'brief_revised' then
    raise exception 'Revision notice did not identify the new version';
  end if;
  perform public.portfolio_case_review('read_notice',workspace,member,
    jsonb_build_object('id',inbox->'notifications'->0->>'id'));
  if public.portfolio_case_workspace('list',workspace,member)->>'unreadNotifications' <> '0' then
    raise exception 'Revision notice did not mark read';
  end if;
  begin
    perform public.portfolio_case_brief('revise',workspace,editor,revision);
    raise exception 'Outdated revision accepted';
  exception when raise_exception then
    if sqlerrm <> 'A newer Decision Brief has been published. Open the latest version before revising.' then raise; end if;
  end;
  begin
    perform public.portfolio_case_brief('revise',workspace,member,revision || '{"version":2}'::jsonb);
    raise exception 'Member published a revision';
  exception when insufficient_privilege then null;
  end;
  perform public.portfolio_case_workspace('revoke',workspace,editor);
  begin
    perform public.portfolio_case_brief('workbook',workspace,viewer,'{"id":"brief-test"}');
    raise exception 'Revoked link downloaded a workbook';
  exception when insufficient_privilege then null;
  end;
  perform public.portfolio_case_workspace('remove',workspace,editor,to_jsonb('brief-test'::text));
  if public.portfolio_case_workspace('list',workspace,member)->'briefCases' <> '[]'::jsonb then
    raise exception 'Removed case left a brief';
  end if;
end;
$$;

rollback;
