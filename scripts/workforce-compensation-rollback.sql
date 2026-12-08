-- Execute only within BEGIN/ROLLBACK; no salary fixtures are committed.
create temporary table compensation_fixture as select
  (select id from auth.users where email='wf-qa-1789585889426-admin@example.com') admin_id,
  (select id from public.wf_employees where email='wf-qa-1789585889426-a@example.com') employee_id,
  (select user_id from public.wf_employees where email='wf-qa-1789585889426-a@example.com') user_a,
  (select user_id from public.wf_employees where email='wf-qa-1789585889426-b@example.com') user_b;
grant select on compensation_fixture to service_role,authenticated;
set local role service_role;
do $$ declare f record; payload jsonb; first_result jsonb; second_result jsonb; key_id uuid:=gen_random_uuid(); revision integer; effective date; begin
  select * into f from compensation_fixture;
  select coalesce(max(v.revision),0),greatest(max(v.effective_from),'2026-09-16'::date) into revision,effective from public.wf_compensation_versions v where employee_id=f.employee_id;
  payload:=jsonb_build_object('basic_salary','8000.15','effective_from',effective::text,'reason','QA initial terms','allowances','[{"name":"سكن","amount":"2000"},{"name":"نقل","amount":"500.25"}]'::jsonb,'commissions','[{"name":"تحصيل","mode":"percent","value":"2.5555","basis":"collections","conditions":"عند التحصيل"},{"name":"بيع","mode":"fixed","value":"150.50","basis":"sales","conditions":"بعد الاعتماد"}]'::jsonb);
  first_result:=public.wf_save_compensation(f.admin_id,f.employee_id,revision,payload,key_id);
  second_result:=public.wf_save_compensation(f.admin_id,f.employee_id,revision,payload,key_id);
  if first_result<>second_result then raise exception 'Idempotency failed'; end if;
  begin perform public.wf_save_compensation(f.user_a,f.employee_id,revision+1,payload,gen_random_uuid()); raise exception 'Employee changed salary'; exception when insufficient_privilege then null; end;
  begin perform public.wf_save_compensation(f.admin_id,f.employee_id,revision,payload,gen_random_uuid()); raise exception 'Stale salary saved'; exception when sqlstate 'PT409' then null; end;
  begin perform public.wf_save_compensation(f.admin_id,f.employee_id,revision+1,jsonb_set(payload,'{commissions,0,value}','"100.1"'),gen_random_uuid()); raise exception 'Invalid percentage'; exception when sqlstate 'PT400' then null; end;
  begin perform public.wf_save_compensation(f.admin_id,f.employee_id,revision+1,jsonb_set(payload,'{basic_salary}','"123.456"'),gen_random_uuid()); raise exception 'Rounded money accepted'; exception when sqlstate 'PT400' then null; end;
  perform public.wf_save_compensation(f.admin_id,f.employee_id,revision+1,jsonb_set(payload,'{basic_salary}','"9000"'),gen_random_uuid());
  if not exists(select 1 from public.wf_compensation_versions where id=(first_result->>'id')::uuid and basic_salary=8000.15 and jsonb_array_length(allowances)=2 and jsonb_array_length(commissions)=2) then raise exception 'History changed or terms missing'; end if;
  begin update public.wf_compensation_versions set basic_salary=0 where id=(first_result->>'id')::uuid; raise exception 'Immutable version changed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select user_a::text from compensation_fixture),true);
set local role authenticated;
do $$ begin
  if not exists(select 1 from public.wf_compensation_versions where employee_id=(select employee_id from compensation_fixture)) then raise exception 'Owner cannot read terms'; end if;
  if has_function_privilege('authenticated','public.wf_save_compensation(uuid,uuid,integer,jsonb,uuid)','EXECUTE') then raise exception 'Salary command exposed'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',(select user_b::text from compensation_fixture),true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.wf_compensation_versions where employee_id=(select employee_id from compensation_fixture)) then raise exception 'Peer salary leaked'; end if;
end $$;
reset role;
select 'PASS compensation: exact amounts, multiple allowances and commissions, percentage validation, immutable history, retries, version conflicts, admin-only writes, owner read, peer denial' result;
