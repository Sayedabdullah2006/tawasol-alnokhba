begin;
set local role service_role;
do $$
declare actor uuid:='61ed8735-2e2c-46c7-a66c-f9f2360a2f95'; employee uuid; v_task uuid:=gen_random_uuid(); file_id uuid:=gen_random_uuid(); key_id uuid;
begin
select id into employee from public.wf_employees where user_id='5b3caf9b-a46a-40e5-bdd6-90b72e51db3e';
perform public.wf_task_command(actor,v_task,null,'create',jsonb_build_object('title','QA rollback attachment limits','assignee_id',employee,'requires_approval',true),gen_random_uuid());
insert into public.wf_task_attachments(id,task_id,title,filename,object_path,mime_type,size_bytes,created_by,sha256)
select case when n=1 then file_id else gen_random_uuid() end,v_task,'QA limit fixture','limit.txt',v_task::text||'/'||n,'text/plain',1,actor,repeat('0',64) from generate_series(1,100) n;
begin
perform public.wf_attachment_command(actor,gen_random_uuid(),v_task,'add',jsonb_build_object('title','extra','filename','extra.txt','object_path',v_task::text||'/extra','mime_type','text/plain','size_bytes',1,'sha256',repeat('0',64),'purpose','task'));
raise exception 'FAIL accepted 101 active attachments';
exception when sqlstate 'PT409' then null;end;
perform public.wf_attachment_command(actor,file_id,v_task,'archive','{}');
key_id:=gen_random_uuid();
perform public.wf_attachment_command(actor,key_id,v_task,'add',jsonb_build_object('title','replacement','filename','replacement.txt','object_path',v_task::text||'/replacement','mime_type','text/plain','size_bytes',1,'sha256',repeat('0',64),'purpose','task'));
begin
perform public.wf_attachment_command(actor,file_id,v_task,'restore','{}');
raise exception 'FAIL restore bypassed 100 active attachments';
exception when sqlstate 'PT409' then null;end;
if (select count(*) from public.wf_task_attachments a where a.task_id=v_task and a.archived_at is null)<>100 then raise exception 'FAIL count';end if;
end $$;
select 'PASS add and restore enforce 100 active attachments; transaction rolled back' as result;
rollback;
