-- Append after the pending migration inside BEGIN/ROLLBACK. QA records only.
set local role service_role;
do $$
declare a uuid:='5b3caf9b-a46a-40e5-bdd6-90b72e51db3e'; b uuid:='d6d4d3f0-ae1f-464f-9bd7-95b3988a76a7';
  admin_id uuid:='61ed8735-2e2c-46c7-a66c-f9f2360a2f95'; task uuid:='3d107416-dd7b-4304-ad6a-451c2992dbe2';
  entry uuid:=gen_random_uuid(); key uuid:=gen_random_uuid(); payload jsonb; response jsonb;
begin
  if not exists(select 1 from public.wf_tasks where id=task and title like 'QA %') then raise exception 'QA guard'; end if;
  payload:=jsonb_build_object('entry_id',entry,'starts_at','2026-09-16T06:00:00Z','ends_at','2026-09-16T07:00:00Z','note','QA عمل اختباري');
  response:=public.wf_time_command(a,task,null,'create',payload,key);
  if response<>public.wf_time_command(a,task,null,'create',payload,key) then raise exception 'retry mismatch'; end if;
  if (public.wf_time_summary(task)->>'seconds')::bigint<>3600 then raise exception 'wrong sum'; end if;
  begin perform public.wf_time_command(a,task,null,'create',payload||jsonb_build_object('entry_id',gen_random_uuid()),gen_random_uuid()); raise exception 'overlap accepted'; exception when sqlstate 'PT409' then null; end;
  begin perform public.wf_time_command(b,task,null,'create',payload||jsonb_build_object('entry_id',gen_random_uuid()),gen_random_uuid()); raise exception 'peer accepted'; exception when insufficient_privilege then null; end;
  begin perform public.wf_time_command(admin_id,task,1,'edit',payload||jsonb_build_object('reason','QA correction'),gen_random_uuid()); raise exception 'admin edited owner'; exception when insufficient_privilege then null; end;
  begin perform public.wf_time_command(a,task,8,'edit',payload||jsonb_build_object('reason','QA correction'),gen_random_uuid()); raise exception 'stale accepted'; exception when sqlstate 'PT409' then null; end;
  begin perform public.wf_time_command(a,task,1,'edit',payload||jsonb_build_object('ends_at','2099-09-16T07:00:00Z','reason','QA future'),gen_random_uuid()); raise exception 'future accepted'; exception when sqlstate 'PT400' then null; end;
  perform public.wf_time_command(a,task,1,'edit',payload||jsonb_build_object('ends_at','2026-09-16T07:30:00Z','reason','QA تصحيح المدة'),gen_random_uuid());
  if (public.wf_time_summary(task)->>'seconds')::bigint<>5400 then raise exception 'edit sum'; end if;
  perform public.wf_time_command(admin_id,task,2,'archive',jsonb_build_object('entry_id',entry,'archived',true,'reason','QA أرشفة اختبار'),gen_random_uuid());
  if (public.wf_time_summary(task)->>'seconds')::bigint<>0 then raise exception 'archive sum'; end if;
  perform public.wf_time_command(admin_id,task,3,'archive',jsonb_build_object('entry_id',entry,'archived',false,'reason','QA استعادة اختبار'),gen_random_uuid());
  if (select count(*) from public.wf_task_time_revisions where entry_id=entry)<>4 then raise exception 'history loss'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d6d4d3f0-ae1f-464f-9bd7-95b3988a76a7","role":"authenticated"}',true);
do $$ begin
  if exists(select 1 from public.wf_task_time_entries where task_id='3d107416-dd7b-4304-ad6a-451c2992dbe2') then raise exception 'peer row leaked'; end if;
  if (public.wf_time_summary('3d107416-dd7b-4304-ad6a-451c2992dbe2')->>'seconds')::bigint<>0 then raise exception 'peer total leaked'; end if;
  if exists(select 1 from public.wf_task_time_revisions) then raise exception 'peer history leaked'; end if;
end $$;
reset role;
