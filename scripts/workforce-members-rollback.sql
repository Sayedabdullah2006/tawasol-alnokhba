-- Run within BEGIN/ROLLBACK after the candidate migration.
create function pg_temp.expect_members_failure(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate<>expected then raise exception 'Expected %, got %: %',expected,sqlstate,sqlerrm; end if;
    return;
  end;
  raise exception 'Expected failure %',expected;
end $$;
create temporary table members_admin as select id from auth.users where email='wf-qa-1789585889426-admin@example.com';
grant select on members_admin to service_role;
set local role service_role;
do $$
declare a uuid; u uuid; e uuid; peer uuid; peer_user uuid; b uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); payload jsonb; r jsonb; v integer;
begin
  select id into strict a from members_admin;
  select id,user_id into strict e,u from public.wf_employees where email='wf-qa-1789585889426-a@example.com';
  select id,user_id into strict peer,peer_user from public.wf_employees where email='wf-qa-1789585889426-b@example.com';
  perform public.wf_board_command(a,b,null,'create','{"title":"QA members rollback"}',gen_random_uuid());
  perform public.wf_task_command(a,t,null,'create',jsonb_build_object('board_id',b,'title','QA members task','assignee_id',e),gen_random_uuid());
  payload:=jsonb_build_object('members',jsonb_build_array(jsonb_build_object('employee_id',peer,'participation','watcher')));
  perform pg_temp.expect_members_failure(format('select public.wf_members_command(%L,%L,1,''save'',%L,%L)',u,t,payload,gen_random_uuid()),'42501');
  r:=public.wf_members_command(a,t,1,'save',payload,k);
  if public.wf_members_command(a,t,1,'save',payload,k)<>r then raise exception 'Retry changed membership'; end if;
  v:=(r->>'version')::integer;
  perform pg_temp.expect_members_failure(format('select public.wf_task_command(%L,%L,%s,''block'',%L,%L)',peer_user,t,v,'{"reason":"QA forbidden watcher"}',gen_random_uuid()),'42501');
  perform pg_temp.expect_members_failure(format('select public.wf_members_command(%L,%L,1,''save'',%L,%L)',a,t,payload,gen_random_uuid()),'PT409');
  payload:=jsonb_build_object('members',jsonb_build_array(jsonb_build_object('employee_id',peer,'participation','participant')));
  r:=public.wf_members_command(a,t,v,'save',payload,gen_random_uuid()); v:=(r->>'version')::integer;
  r:=public.wf_task_command(peer_user,t,v,'block','{"reason":"QA participant allowed"}',gen_random_uuid()); v:=(r->>'version')::integer;
  perform pg_temp.expect_members_failure(format('select public.wf_task_command(%L,%L,%s,''edit'',%L,%L)',peer_user,t,v,'{"title":"QA cannot alter assignment"}',gen_random_uuid()),'42501');
  payload:=jsonb_build_object('members',jsonb_build_array(jsonb_build_object('employee_id',e,'participation','watcher')));
  perform pg_temp.expect_members_failure(format('select public.wf_members_command(%L,%L,%s,''save'',%L,%L)',a,t,v,payload,gen_random_uuid()),'PT400');
  r:=public.wf_task_command(a,t,v,'edit',jsonb_build_object('assignee_id',peer),gen_random_uuid()); v:=(r->>'version')::integer;
  if exists(select 1 from public.wf_task_members where task_id=t and employee_id=peer) then raise exception 'Primary assignee retained redundant watcher/participant row'; end if;
  r:=public.wf_task_command(a,t,v,'edit',jsonb_build_object('assignee_id',e),gen_random_uuid()); v:=(r->>'version')::integer;
  perform pg_temp.expect_members_failure(format('select public.wf_task_command(%L,%L,%s,''block'',%L,%L)',peer_user,t,v,'{"reason":"QA no longer a participant"}',gen_random_uuid()),'42501');
  perform public.wf_task_command(a,t,v,'archive','{"archived":true}',gen_random_uuid());
  perform pg_temp.expect_members_failure(format('select public.wf_members_command(%L,%L,%s,''save'',%L,%L)',a,t,v+1,'{"members":[]}',gen_random_uuid()),'PT409');
end $$;
reset role;
select 'member permissions, watcher, participant, retry, versions, primary synchronization and archive guard passed' as result;
