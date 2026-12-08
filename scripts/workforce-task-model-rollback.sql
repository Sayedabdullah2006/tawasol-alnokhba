-- Executed after the draft migration, inside BEGIN/ROLLBACK only.
-- Uses existing QA identities; all boards and tasks below disappear with rollback.
create temporary table task_model_fixture as
select gen_random_uuid() board_id,gen_random_uuid() column_id,gen_random_uuid() task_a,gen_random_uuid() task_b,gen_random_uuid() task_shared,
 (select id from public.profiles where id=(select id from auth.users where email='wf-qa-1789585889426-admin@example.com')) admin_id,
 (select id from public.wf_employees where email='wf-qa-1789585889426-a@example.com') employee_a,
 (select id from public.wf_employees where email='wf-qa-1789585889426-b@example.com') employee_b,
 (select user_id from public.wf_employees where email='wf-qa-1789585889426-a@example.com') user_a,
 (select user_id from public.wf_employees where email='wf-qa-1789585889426-b@example.com') user_b;
grant select on task_model_fixture to authenticated,anon;
insert into public.wf_boards(id,title,created_by) select board_id,'QA rollback board',admin_id from task_model_fixture;
insert into public.wf_task_columns(id,board_id,title,kind) select column_id,board_id,'جديدة','new' from task_model_fixture;
insert into public.wf_board_members(board_id,employee_id,created_by)
select board_id,employee_a,admin_id from task_model_fixture union all select board_id,employee_b,admin_id from task_model_fixture;
insert into public.wf_tasks(id,board_id,column_id,title,assignee_id,created_by,updated_by,assignment_origin,shared_with_board)
select task_a,board_id,column_id,'private task A',employee_a,admin_id,admin_id,'admin',false from task_model_fixture
union all select task_b,board_id,column_id,'private task B',employee_b,admin_id,admin_id,'admin',false from task_model_fixture
union all select task_shared,board_id,column_id,'shared task',employee_a,admin_id,admin_id,'admin',true from task_model_fixture;
do $$ declare f record; done_id uuid:=gen_random_uuid(); item_id uuid:=gen_random_uuid(); begin
  select * into f from task_model_fixture;
  insert into public.wf_task_dependencies(task_id,depends_on_id,created_by) values(f.task_a,f.task_b,f.admin_id);
  begin insert into public.wf_task_dependencies(task_id,depends_on_id,created_by) values(f.task_b,f.task_a,f.admin_id); raise exception 'Dependency cycle accepted'; exception when sqlstate 'PT409' then null; end;
  update public.wf_tasks set parent_id=f.task_b where id=f.task_a;
  begin update public.wf_tasks set parent_id=f.task_a where id=f.task_b; raise exception 'Subtask cycle accepted'; exception when sqlstate 'PT409' then null; end;
  update public.wf_tasks set parent_id=null where id=f.task_a;
  insert into public.wf_task_columns(id,board_id,title,kind) values(done_id,f.board_id,'مكتملة','done');
  begin update public.wf_tasks set column_id=done_id where id=f.task_b; raise exception 'Review bypass accepted'; exception when sqlstate 'PT409' then null; end;
  insert into public.wf_task_checklist(id,task_id,title) values(item_id,f.task_a,'Required QA item');
  begin update public.wf_tasks set requires_approval=false,column_id=done_id where id=f.task_a; raise exception 'Incomplete checklist accepted'; exception when sqlstate 'PT409' then null; end;
  update public.wf_task_checklist set completed=true,completed_by=f.admin_id,completed_at=now() where id=item_id;
  begin update public.wf_tasks set requires_approval=false,column_id=done_id where id=f.task_a; raise exception 'Incomplete dependency accepted'; exception when sqlstate 'PT409' then null; end;
  update public.wf_tasks set requires_approval=false,column_id=done_id where id=f.task_b;
  begin update public.wf_tasks set requires_approval=false,column_id=done_id,blocked_reason='QA blocked' where id=f.task_a; raise exception 'Blocked task completed'; exception when sqlstate 'PT409' then null; end;
  update public.wf_tasks set requires_approval=false,column_id=done_id where id=f.task_a;
  if not exists(select 1 from public.wf_tasks where id=f.task_a and completed_at is not null and version>1) then raise exception 'Task completion audit fields missing'; end if;
  if not exists(select 1 from public.wf_task_events where task_id=f.task_a and action='UPDATE') then raise exception 'Task audit event missing'; end if;
end $$;
select set_config('request.jwt.claim.sub',(select user_a::text from task_model_fixture),true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.wf_tasks where board_id=(select board_id from task_model_fixture))<>2 then raise exception 'Employee A task isolation failed'; end if;
  if exists(select 1 from public.wf_tasks where id=(select task_b from task_model_fixture)) then raise exception 'Private peer task leaked'; end if;
  if not exists(select 1 from public.wf_boards where id=(select board_id from task_model_fixture)) then raise exception 'Board missing for member'; end if;
  begin
    update public.wf_tasks set title='must not write' where id=(select task_a from task_model_fixture);
    raise exception 'Direct task write unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select user_b::text from task_model_fixture),true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.wf_tasks where board_id=(select board_id from task_model_fixture))<>2 then raise exception 'Employee B task isolation failed'; end if;
  if exists(select 1 from public.wf_tasks where id=(select task_a from task_model_fixture)) then raise exception 'Employee B can read A private task'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select admin_id::text from task_model_fixture),true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.wf_tasks where board_id=(select board_id from task_model_fixture))<>3 then raise exception 'Admin task access failed'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role anon;
do $$ begin
  begin perform 1 from public.wf_tasks; raise exception 'Anonymous access unexpectedly allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'task model and RLS rollback checks passed' result;
