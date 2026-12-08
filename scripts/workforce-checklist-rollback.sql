-- Execute with the candidate migration inside BEGIN/ROLLBACK; no QA records persist.
create function pg_temp.expect_checklist_failure(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate<>expected then raise exception 'Expected %, got %: %',expected,sqlstate,sqlerrm; end if;
    return;
  end;
  raise exception 'Expected failure %',expected;
end $$;
create temporary table checklist_admin as select id from auth.users where email='wf-qa-1789585889426-admin@example.com';
grant select on checklist_admin to service_role;
set local role service_role;
do $$
declare a uuid; u uuid; e uuid; peer uuid; b uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); item uuid:=gen_random_uuid();
  k uuid:=gen_random_uuid(); r jsonb; payload jsonb; v integer; submitted integer;
begin
  select id into strict a from checklist_admin;
  select id,user_id into strict e,u from public.wf_employees where email='wf-qa-1789585889426-a@example.com';
  select user_id into strict peer from public.wf_employees where email='wf-qa-1789585889426-b@example.com';
  perform public.wf_board_command(a,b,null,'create','{"title":"QA checklist rollback"}',gen_random_uuid());
  perform public.wf_task_command(a,t,null,'create',jsonb_build_object('board_id',b,'title','QA checklist task','assignee_id',e),gen_random_uuid());
  payload:=jsonb_build_object('item_id',item,'title','QA شرط التسليم','required',true);
  r:=public.wf_checklist_command(a,t,1,'add',payload,k);
  if public.wf_checklist_command(a,t,1,'add',payload,k)<>r then raise exception 'Retry differs'; end if;
  v:=(r->>'version')::integer;
  perform pg_temp.expect_checklist_failure(format('select public.wf_checklist_command(%L,%L,%s,''edit'',%L,%L)',u,t,v,payload,gen_random_uuid()),'42501');
  perform pg_temp.expect_checklist_failure(format('select public.wf_checklist_command(%L,%L,%s,''toggle'',%L,%L)',peer,t,v,jsonb_build_object('item_id',item,'completed',true),gen_random_uuid()),'42501');
  perform pg_temp.expect_checklist_failure(format('select public.wf_task_command(%L,%L,%s,''submit'',%L,%L)',u,t,v,'{"summary":"QA incomplete"}',gen_random_uuid()),'PT409');
  r:=public.wf_checklist_command(u,t,v,'toggle',jsonb_build_object('item_id',item,'completed',true),gen_random_uuid());
  v:=(r->>'version')::integer;
  perform pg_temp.expect_checklist_failure(format('select public.wf_checklist_command(%L,%L,1,''toggle'',%L,%L)',u,t,jsonb_build_object('item_id',item,'completed',false),gen_random_uuid()),'PT409');
  r:=public.wf_checklist_command(a,t,v,'edit',payload,gen_random_uuid());
  v:=(r->>'version')::integer;
  if (select completed from public.wf_task_checklist where id=item) then raise exception 'Edited requirement stayed complete'; end if;
  r:=public.wf_checklist_command(u,t,v,'toggle',jsonb_build_object('item_id',item,'completed',true),gen_random_uuid());
  v:=(r->>'version')::integer;
  r:=public.wf_task_command(u,t,v,'submit','{"summary":"QA ready"}',gen_random_uuid());
  submitted:=(r->>'version')::integer;
  perform pg_temp.expect_checklist_failure(format('select public.wf_checklist_command(%L,%L,%s,''remove'',%L,%L)',a,t,submitted,jsonb_build_object('item_id',item),gen_random_uuid()),'PT409');
  r:=public.wf_task_command(a,t,submitted,'review','{"decision":"changes","reason":"QA revise"}',gen_random_uuid());
  v:=(r->>'version')::integer;
  perform public.wf_checklist_command(a,t,v,'remove',jsonb_build_object('item_id',item),gen_random_uuid());
  if exists(select 1 from public.wf_task_checklist where id=item) then raise exception 'Removal failed'; end if;
  if (select count(*) from public.wf_task_events where task_id=t and action like 'checklist:%')<>5 then raise exception 'Audit count incorrect'; end if;
end $$;
reset role;
select 'checklist permissions, versions, retry, completion gate, editing reset, review freeze, removal and audit passed' as result;
