-- Run inside BEGIN/ROLLBACK after the candidate migration.
create function pg_temp.expect_column_failure(statement text, expected text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate<>expected then raise exception 'Expected %, got %: %',expected,sqlstate,sqlerrm; end if;
    return;
  end;
  raise exception 'Expected failure %',expected;
end $$;
create temporary table columns_admin as select id from auth.users where email='wf-qa-1789585889426-admin@example.com';
grant select on columns_admin to service_role;
set local role service_role;
do $$
declare a uuid; u uuid; b uuid:=gen_random_uuid(); custom uuid:=gen_random_uuid(); replacement uuid:=gen_random_uuid(); t uuid:=gen_random_uuid();
  rows jsonb; modified jsonb; r jsonb; k uuid:=gen_random_uuid(); v integer; new_id uuid; review_id uuid;
begin
  select id into strict a from columns_admin;
  select user_id into strict u from public.wf_employees where email='wf-qa-1789585889426-a@example.com';
  perform public.wf_board_command(a,b,null,'create','{"title":"QA columns rollback"}',gen_random_uuid());
  select jsonb_agg(jsonb_build_object('id',id,'title',title,'kind',kind,'archived',false) order by position,id) into rows from public.wf_task_columns where board_id=b;
  select id into new_id from public.wf_task_columns where board_id=b and kind='new';
  select id into review_id from public.wf_task_columns where board_id=b and kind='review';
  rows:=jsonb_build_array(jsonb_build_object('id',custom,'title','QA تنفيذ داخلي','kind','in_progress','archived',false))||rows;
  r:=public.wf_columns_command(a,b,1,'save',jsonb_build_object('columns',rows),k);
  if public.wf_columns_command(a,b,1,'save',jsonb_build_object('columns',rows),k)<>r then raise exception 'Retry changed result'; end if;
  v:=(r->>'version')::integer;
  if (select position from public.wf_task_columns where id=custom)<>0 or (select count(*) from public.wf_task_columns where board_id=b)<>6 then raise exception 'Order or duplicate count failed'; end if;
  perform pg_temp.expect_column_failure(format('select public.wf_columns_command(%L,%L,%s,''save'',%L,%L)',u,b,v,jsonb_build_object('columns',rows),gen_random_uuid()),'42501');
  perform pg_temp.expect_column_failure(format('select public.wf_columns_command(%L,%L,1,''save'',%L,%L)',a,b,jsonb_build_object('columns',rows),gen_random_uuid()),'PT409');
  perform pg_temp.expect_column_failure(format('select public.wf_board_command(%L,%L,%s,''column'',%L,%L)',a,b,v,jsonb_build_object('id',review_id,'archived',true),gen_random_uuid()),'PT409');
  select jsonb_agg(case when j->>'kind'='review' then jsonb_set(j,'{archived}','true') else j end order by ord) into modified from jsonb_array_elements(rows) with ordinality x(j,ord);
  perform pg_temp.expect_column_failure(format('select public.wf_columns_command(%L,%L,%s,''save'',%L,%L)',a,b,v,jsonb_build_object('columns',modified),gen_random_uuid()),'PT409');
  perform pg_temp.expect_column_failure(format('select public.wf_columns_command(%L,%L,%s,''save'',%L,%L)',a,b,v,jsonb_build_object('columns',rows-0),gen_random_uuid()),'PT409');
  modified:=jsonb_set(rows,'{0,kind}','"done"');
  perform pg_temp.expect_column_failure(format('select public.wf_columns_command(%L,%L,%s,''save'',%L,%L)',a,b,v,jsonb_build_object('columns',modified),gen_random_uuid()),'PT409');
  modified:=jsonb_set(rows,'{0,archived}','true');
  r:=public.wf_columns_command(a,b,v,'save',jsonb_build_object('columns',modified),gen_random_uuid()); v:=(r->>'version')::integer;
  if (select archived_at from public.wf_task_columns where id=custom) is null then raise exception 'Archive failed'; end if;
  r:=public.wf_columns_command(a,b,v,'save',jsonb_build_object('columns',rows),gen_random_uuid()); v:=(r->>'version')::integer;
  if (select archived_at from public.wf_task_columns where id=custom) is not null then raise exception 'Restore failed'; end if;
  perform public.wf_task_command(a,t,null,'create',jsonb_build_object('board_id',b,'title','QA populated phase'),gen_random_uuid());
  select jsonb_agg(case when j->>'id'=new_id::text then jsonb_set(j,'{archived}','true') else jsonb_set(j,'{title}','"QA should rollback"') end order by ord) into modified from jsonb_array_elements(rows) with ordinality x(j,ord);
  modified:=modified||jsonb_build_array(jsonb_build_object('id',replacement,'title','QA replacement','kind','new','archived',false));
  perform pg_temp.expect_column_failure(format('select public.wf_columns_command(%L,%L,%s,''save'',%L,%L)',a,b,v,jsonb_build_object('columns',modified),gen_random_uuid()),'PT409');
  if exists(select 1 from public.wf_task_columns where board_id=b and title='QA should rollback') or exists(select 1 from public.wf_task_columns where id=replacement) then raise exception 'Failed command saved partial changes'; end if;
  perform public.wf_board_command(a,b,v,'archive','{"archived":true}',gen_random_uuid());
  perform pg_temp.expect_column_failure(format('select public.wf_columns_command(%L,%L,%s,''save'',%L,%L)',a,b,v+1,jsonb_build_object('columns',rows),gen_random_uuid()),'PT409');
  perform pg_temp.expect_column_failure(format('select public.wf_board_command(%L,%L,%s,''column'',%L,%L)',a,b,v+1,jsonb_build_object('id',custom,'title','QA frozen'),gen_random_uuid()),'PT409');
end $$;
reset role;
select 'atomic columns, ordering, retry, permissions, versions, mandatory states, archive/restore and rollback passed' as result;
