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
