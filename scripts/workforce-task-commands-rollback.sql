-- Run within BEGIN/ROLLBACK. Creates only temporary QA tasks and boards.
create function pg_temp.expect_command_failure(statement text, expected_state text) returns void
language plpgsql as $$
declare actual text;
begin
  begin execute statement;
  exception when others then
    get stacked diagnostics actual=returned_sqlstate;
    if actual<>expected_state then raise exception 'Expected %, got %: %',expected_state,actual,sqlerrm; end if;
    return;
  end;
  raise exception 'Expected failure %, command succeeded: %',expected_state,statement;
end $$;
create temporary table task_command_admin_fixture as select id from auth.users where email='wf-qa-1789585889426-admin@example.com';
grant select on task_command_admin_fixture to service_role;
set local role service_role;
do $$
#variable_conflict use_variable
declare
  admin_id uuid; user_a uuid; user_b uuid; employee_a uuid; employee_b uuid;
  board_id uuid:=gen_random_uuid(); task_id uuid:=gen_random_uuid(); self_id uuid:=gen_random_uuid(); unassigned_id uuid:=gen_random_uuid();
  key_id uuid:=gen_random_uuid(); task_key uuid:=gen_random_uuid(); custom_column uuid:=gen_random_uuid();
  result jsonb; retry jsonb; payload jsonb; v integer; board_v integer; done_column uuid; running_column uuid; n integer;
begin
  select id into strict admin_id from task_command_admin_fixture;
  select id,user_id into strict employee_a,user_a from public.wf_employees where email='wf-qa-1789585889426-a@example.com';
  select id,user_id into strict employee_b,user_b from public.wf_employees where email='wf-qa-1789585889426-b@example.com';
  payload:=jsonb_build_object('title','QA command rollback','allow_self_tasks',true);
  result:=public.wf_board_command(admin_id,board_id,null,'create',payload,key_id);
  retry:=public.wf_board_command(admin_id,board_id,null,'create',payload,key_id);
  if result<>retry or (select count(*) from public.wf_task_columns where wf_task_columns.board_id=board_id)<>5 then raise exception 'Board create/retry failed'; end if;
  perform pg_temp.expect_command_failure(format('select public.wf_board_command(%L,%L,null,''create'',%L,%L)',admin_id,board_id,'{"title":"different"}',key_id),'PT409');
  perform pg_temp.expect_command_failure(format('select public.wf_board_command(%L,%L,null,''create'',%L,%L)',user_a,gen_random_uuid(),payload,gen_random_uuid()),'42501');
  result:=public.wf_board_command(admin_id,board_id,1,'members',jsonb_build_object('employee_ids',jsonb_build_array(employee_a,employee_b,employee_a)),gen_random_uuid());
  if (select count(*) from public.wf_board_members m where m.board_id=board_id)<>2 then raise exception 'Duplicate membership'; end if;
  board_v:=(result->>'version')::integer;
  perform pg_temp.expect_command_failure(format('select public.wf_board_command(%L,%L,1,''edit'',%L,%L)',admin_id,board_id,'{"title":"stale"}',gen_random_uuid()),'PT409');
  result:=public.wf_board_command(admin_id,board_id,board_v,'column',jsonb_build_object('id',custom_column,'title','متابعة','kind','in_progress'),gen_random_uuid());
  board_v:=(result->>'version')::integer;
  result:=public.wf_board_command(admin_id,board_id,board_v,'column',jsonb_build_object('id',custom_column,'title','متابعة داخلية','position',9),gen_random_uuid());
  board_v:=(result->>'version')::integer;
  select id into done_column from public.wf_task_columns c where c.board_id=board_id and c.kind='done';
  select id into running_column from public.wf_task_columns c where c.board_id=board_id and c.kind='in_progress' order by position limit 1;
  payload:=jsonb_build_object('board_id',board_id,'title','QA manager assignment','assignee_id',employee_a,'requires_approval',true);
  result:=public.wf_task_command(admin_id,task_id,null,'create',payload,task_key);
  retry:=public.wf_task_command(admin_id,task_id,null,'create',payload,task_key);
  if result<>retry then raise exception 'Task create retry changed response'; end if;
  perform public.wf_task_command(admin_id,unassigned_id,null,'create',jsonb_build_object('board_id',board_id,'title','QA unassigned private'),gen_random_uuid());
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,1,''block'',%L,%L)',user_b,unassigned_id,'{"reason":"forbidden"}',gen_random_uuid()),'42501');
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,1,''block'',%L,%L)',user_b,task_id,'{"reason":"forbidden"}',gen_random_uuid()),'42501');
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,1,''edit'',%L,%L)',user_a,task_id,'{"due_at":"2026-10-01T10:00:00Z"}',gen_random_uuid()),'42501');
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,1,''move'',%L,%L)',user_a,task_id,jsonb_build_object('column_id',done_column),gen_random_uuid()),'PT409');
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,1,''archive'',''{}'',%L)',admin_id,task_id,gen_random_uuid()),'PT400');
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,1,''edit'',%L,%L)',admin_id,task_id,'{"unrecognized":true}',gen_random_uuid()),'PT400');
  result:=public.wf_task_command(user_a,task_id,1,'move',jsonb_build_object('column_id',running_column),gen_random_uuid());
  v:=(result->>'version')::integer;
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,1,''block'',%L,%L)',user_a,task_id,'{"reason":"stale"}',gen_random_uuid()),'PT409');
  result:=public.wf_task_command(user_a,task_id,v,'block','{"reason":"QA blocker"}',gen_random_uuid());
  v:=(result->>'version')::integer;
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,%s,''submit'',%L,%L)',user_a,task_id,v,'{"summary":"blocked delivery"}',gen_random_uuid()),'PT409');
  result:=public.wf_task_command(user_a,task_id,v,'block','{"reason":""}',gen_random_uuid());
  v:=(result->>'version')::integer;
  -- All attempts share now(); the monotonic sequence must choose the latest one.
  for n in 1..5 loop
    task_key:=gen_random_uuid();
    result:=public.wf_task_command(user_a,task_id,v,'submit',jsonb_build_object('summary','QA delivery attempt '||n),task_key);
    retry:=public.wf_task_command(user_a,task_id,v,'submit',jsonb_build_object('summary','QA delivery attempt '||n),task_key);
    if result<>retry then raise exception 'Submission duplicated'; end if;
    v:=(result->>'version')::integer;
    perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,%s,''review'',%L,%L)',user_a,task_id,v,'{"decision":"approved","reason":"invalid reviewer"}',gen_random_uuid()),'42501');
    perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,%s,''review'',%L,%L)',admin_id,task_id,v,'{"reason":"missing decision"}',gen_random_uuid()),'PT400');
    result:=public.wf_task_command(admin_id,task_id,v,'review',jsonb_build_object('decision',case when n=5 then 'approved' else 'changes' end,'reason','QA review reason'),gen_random_uuid());
    v:=(result->>'version')::integer;
  end loop;
  if (select count(*) from public.wf_task_submissions s where s.task_id=task_id)<>5 or not exists(select 1 from public.wf_tasks t where t.id=task_id and completed_at is not null) then raise exception 'Final approval failed'; end if;
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,%s,''move'',%L,%L)',user_a,task_id,v,jsonb_build_object('column_id',running_column),gen_random_uuid()),'PT409');
  result:=public.wf_task_command(admin_id,task_id,v,'archive','{"archived":true}',gen_random_uuid());
  result:=public.wf_task_command(admin_id,task_id,(result->>'version')::integer,'archive','{"archived":false}',gen_random_uuid());
  -- Self tasks stay owned by their creator and always need approval.
  result:=public.wf_task_command(user_b,self_id,null,'create',jsonb_build_object('board_id',board_id,'title','QA personal task'),gen_random_uuid());
  if not exists(select 1 from public.wf_tasks t where t.id=self_id and assignee_id=employee_b and assignment_origin='self' and requires_approval) then raise exception 'Self task policy failed'; end if;
  result:=public.wf_task_command(user_b,self_id,1,'edit','{"title":"QA updated personal task"}',gen_random_uuid());
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,2,''edit'',%L,%L)',user_b,self_id,jsonb_build_object('assignee_id',employee_a),gen_random_uuid()),'42501');
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,null,''create'',%L,%L)',user_b,gen_random_uuid(),jsonb_build_object('board_id',board_id,'title','QA invalid shared','shared_with_board',true),gen_random_uuid()),'42501');
  result:=public.wf_task_command(user_b,self_id,2,'move',jsonb_build_object('column_id',custom_column),gen_random_uuid());
  perform pg_temp.expect_command_failure(format('select public.wf_board_command(%L,%L,%s,''column'',%L,%L)',admin_id,board_id,board_v,jsonb_build_object('id',custom_column,'archived',true),gen_random_uuid()),'PT409');
  perform public.wf_board_command(admin_id,board_id,board_v,'archive','{"archived":true}',gen_random_uuid());
  perform pg_temp.expect_command_failure(format('select public.wf_task_command(%L,%L,3,''block'',%L,%L)',user_b,self_id,'{"reason":"archived board"}',gen_random_uuid()),'PT409');
  if has_function_privilege('authenticated','public.wf_task_command(uuid,uuid,integer,text,jsonb,uuid)','EXECUTE') or has_function_privilege('anon','public.wf_board_command(uuid,uuid,integer,text,jsonb,uuid)','EXECUTE') then raise exception 'Command RPC exposed'; end if;
end $$;
reset role;
-- These eligibility changes are visible only inside the rollback transaction.
update auth.users set banned_until=now()+interval '1 hour' where id=(select id from task_command_admin_fixture);
update public.wf_employees set status='suspended' where email='wf-qa-1789585889426-b@example.com';
set local role service_role;
do $$ declare actor uuid; begin
  select id into actor from task_command_admin_fixture;
  perform pg_temp.expect_command_failure(format('select workforce_private.assert_task_actor(%L)',actor),'42501');
  select user_id into actor from public.wf_employees where email='wf-qa-1789585889426-b@example.com';
  perform pg_temp.expect_command_failure(format('select workforce_private.assert_task_actor(%L)',actor),'42501');
end $$;
reset role;
select 'PASS: board, column, assignment, null-owner isolation, self-task policy, version conflicts, idempotency, five review attempts, archives, RPC permissions' as result;
