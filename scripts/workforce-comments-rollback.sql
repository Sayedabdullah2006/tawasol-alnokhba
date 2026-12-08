-- Run inside BEGIN/ROLLBACK after the candidate migration.
create function pg_temp.expect_comment_failure(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate<>expected then raise exception 'Expected %, got %: %',expected,sqlstate,sqlerrm; end if;
    return;
  end;
  raise exception 'Expected failure %',expected;
end $$;
create temporary table comments_admin as select id from auth.users where email='wf-qa-1789585889426-admin@example.com';
grant select on comments_admin to service_role;
set local role service_role;
do $$
declare a uuid; u uuid; e uuid; peer uuid; b uuid:=gen_random_uuid(); t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  key_id uuid:=gen_random_uuid(); payload jsonb; r jsonb; saved jsonb;
begin
  select id into strict a from comments_admin;
  select id,user_id into strict e,u from public.wf_employees where email='wf-qa-1789585889426-a@example.com';
  select user_id into strict peer from public.wf_employees where email='wf-qa-1789585889426-b@example.com';
  perform public.wf_board_command(a,b,null,'create','{"title":"QA comments rollback"}',gen_random_uuid());
  perform public.wf_task_command(a,t,null,'create',jsonb_build_object('board_id',b,'title','QA comments task','assignee_id',e),gen_random_uuid());
  payload:=jsonb_build_object('comment_id',c,'body','QA original text');
  r:=public.wf_comments_command(u,t,null,'create',payload,key_id);
  if public.wf_comments_command(u,t,null,'create',payload,key_id)<>r then raise exception 'Duplicate comment response changed'; end if;
  if (select version from public.wf_tasks where id=t)<>1 then raise exception 'Comment changed task version'; end if;
  perform pg_temp.expect_comment_failure(format('select public.wf_comments_command(%L,%L,null,''create'',%L,%L)',peer,t,jsonb_build_object('comment_id',gen_random_uuid(),'body','QA forbidden'),gen_random_uuid()),'42501');
  perform pg_temp.expect_comment_failure(format('select public.wf_comments_command(%L,%L,1,''edit'',%L,%L)',a,t,jsonb_build_object('comment_id',c,'body','QA impersonation'),gen_random_uuid()),'42501');
  r:=public.wf_comments_command(u,t,1,'edit',jsonb_build_object('comment_id',c,'body','QA revised text'),gen_random_uuid());
  perform pg_temp.expect_comment_failure(format('select public.wf_comments_command(%L,%L,1,''edit'',%L,%L)',u,t,jsonb_build_object('comment_id',c,'body','QA stale'),gen_random_uuid()),'PT409');
  perform public.wf_comments_command(a,t,2,'archive',jsonb_build_object('comment_id',c,'archived',true),gen_random_uuid());
  perform pg_temp.expect_comment_failure(format('select public.wf_comments_command(%L,%L,3,''edit'',%L,%L)',u,t,jsonb_build_object('comment_id',c,'body','QA archived'),gen_random_uuid()),'PT409');
  perform public.wf_comments_command(a,t,3,'archive',jsonb_build_object('comment_id',c,'archived',false),gen_random_uuid());
  if (select count(*) from public.wf_task_comment_revisions where comment_id=c)<>4 then raise exception 'Revision history incomplete'; end if;
  if (select body from public.wf_task_comment_revisions where comment_id=c and version=1)<>'QA original text' then raise exception 'Original text lost'; end if;
  perform pg_temp.expect_comment_failure(format('update public.wf_task_comment_revisions set body=''QA overwritten'' where comment_id=%L',c),'42501');
  r:=public.wf_task_command(u,t,1,'submit','{"summary":"QA ready"}',gen_random_uuid());
  perform public.wf_comments_command(u,t,null,'create',jsonb_build_object('comment_id',gen_random_uuid(),'body','QA review conversation'),gen_random_uuid());
  r:=public.wf_task_command(a,t,(r->>'version')::integer,'review','{"decision":"approved","reason":"QA accepted"}',gen_random_uuid());
  select to_jsonb(wf_tasks) into saved from public.wf_tasks where id=t;
  perform public.wf_comments_command(a,t,null,'create',jsonb_build_object('comment_id',gen_random_uuid(),'body','QA after completion'),gen_random_uuid());
  if (select to_jsonb(wf_tasks) from public.wf_tasks where id=t)<>saved then raise exception 'Conversation changed completed task'; end if;
  perform public.wf_task_command(a,t,(r->>'version')::integer,'archive','{"archived":true}',gen_random_uuid());
  perform pg_temp.expect_comment_failure(format('select public.wf_comments_command(%L,%L,null,''create'',%L,%L)',u,t,jsonb_build_object('comment_id',gen_random_uuid(),'body','QA archived task'),gen_random_uuid()),'PT409');
end $$;
reset role;
select 'comment ownership, moderation, retry, versions, immutable history, completion isolation and archive guard passed' as result;
