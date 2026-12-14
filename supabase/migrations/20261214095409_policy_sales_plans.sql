-- Operational goals come from the effective policy. No compensation values in the shared plan.
create function workforce_private.sales_blueprint(cfg jsonb, joining date, m date, first_day date, last_day date, workdays int[])
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  stage jsonb; rule text:=cfg#>>'{decisions,partial_start_month}';
  idx int:=(extract(year from m)-extract(year from joining))*12+extract(month from m)-extract(month from joining)+1;
  days int:=(m+interval '1 month')::date-m; served int:=days;
  item jsonb; src text; v numeric; targets jsonb:='{}'; goals jsonb:='[]'; weeks jsonb:='[]';
  n int:=0; i int:=0; total numeric:=0; used numeric:=0; wt numeric; label text; unit text;
  dates date[]; num int; rec record; pass int:=0; quota int; msg text; qa text; lead text;
  contacts int; qualified int; meetings int; profit numeric; deals int;
begin
  if idx<1 or not (cfg#>>'{allowance,enabled}')::boolean then return null; end if;
  if extract(day from joining)>1 then
    if rule='excluded' then idx:=idx-1;
    elsif rule='prorated' and idx=1 then served:=days-extract(day from joining)+1; end if;
  end if;
  select x into stage from jsonb_array_elements(cfg#>'{allowance,stages}') x
    where idx between (x->>'from_month')::int and coalesce((x->>'to_month')::int,2147483647) limit 1;
  if stage is null then return null; end if;
  for item in select x from jsonb_array_elements((stage->'tracking')||(stage->'components')) x loop
    src:=item->>'source';
    if src='task_score' or item->>'target' is null then continue; end if;
    v:=ceil((item->>'target')::numeric*100*served/days)/100;
    targets:=targets||jsonb_build_object(src,v);
    if item ? 'amount' and (item->>'amount')::numeric>0 then
      n:=n+1; total:=total+(item->>'amount')::numeric;
    end if;
  end loop;
  -- Sales score follows the relative weights of the paid sales indicators.
  -- Task quality is evaluated separately. Tracking indicators never dilute the score.
  for item in select x from jsonb_array_elements(stage->'components') x
    where x->>'source'<>'task_score' and (x->>'amount')::numeric>0 loop
    src:=item->>'source'; i:=i+1;
    label:=case src when 'new_contacts' then 'التواصل مع جهات جديدة' when 'qualified_opportunities' then 'تأهيل فرص جديدة'
      when 'meetings_quotes' then 'اجتماعات أو عروض مؤهلة' when 'collected_profit' then 'صافي الربح المحصّل المؤهل' when 'deals' then 'صفقات مدفوعة' end;
    unit:=case src when 'new_contacts' then 'جهة' when 'qualified_opportunities' then 'فرصة' when 'meetings_quotes' then 'نشاط' when 'collected_profit' then 'ريال' else 'صفقة' end;
    wt:=case when i=n then 100-used else trunc((item->>'amount')::numeric*100/total,2) end; used:=used+wt;
    goals:=goals||jsonb_build_array(jsonb_build_object('key','policy_'||(item->>'key'),'metric','policy_'||src,
      'title',label,'unit',unit,'group','role','weight',wt,'excluded',false,'exclusion_reason','',
      'target',ceil((item->>'target')::numeric*100*served/days)/100));
  end loop;
  if n=0 then return null; end if;
  select array_agg(d order by d) into dates from
    (select first_day+j d from generate_series(0,last_day-first_day) j) t where extract(dow from d)::int=any(workdays);
  num:=cardinality(dates);
  if num is null then return null; end if;
  contacts:=ceil((targets->>'new_contacts')::numeric); qualified:=ceil((targets->>'qualified_opportunities')::numeric);
  meetings:=ceil((targets->>'meetings_quotes')::numeric); profit:=(targets->>'collected_profit')::numeric;
  deals:=ceil((targets->>'deals')::numeric);
  for rec in select min(d) a,max(d) b,max(k)::int finish,count(*) len from unnest(dates) with ordinality t(d,k)
    group by date_trunc('week',(d+2)::timestamp) order by min(d) loop
    pass:=pass+1;
    -- Differences of rounded cumulative goals keep the exact monthly count.
    quota:=round(contacts::numeric*rec.finish/num)-round(contacts::numeric*(rec.finish-rec.len)/num);
    lead:=case when quota>0 then format('تواصلي مع %s من العملاء الجدد هذا الأسبوع. ',quota) else '' end;
    qa:=case when qualified>0 then format('ارفعي إجمالي الفرص المؤهلة منذ بداية الشهر إلى %s. ',round(qualified::numeric*rec.finish/num)) else '' end;
    if round(qualified::numeric*rec.finish/num)=0 then qa:='';end if;
    msg:=lead||qa||'سجّلي كل تواصل في سجل العملاء. لكل فرصة مؤهلة، اكتبي وسيلة الاتصال والاحتياج والخطوة التالية وموعدها. أرفقي روابط السجلات عند التسليم.';
    if rec.len>1 then
      weeks:=weeks||jsonb_build_array(jsonb_build_object('key','reach_'||pass,'title',format('الأسبوع %s · التواصل وتأهيل الفرص',pass),
        'details',msg,'starts_on',rec.a,'due_on',dates[rec.finish-1]));
      msg:='';
    end if;
    if meetings>0 and round(meetings::numeric*rec.finish/num)>0 then
      msg:=msg||format('أكملي ما مجموعه %s من الاجتماعات أو العروض المؤهلة منذ بداية الشهر. ',round(meetings::numeric*rec.finish/num));
      if cfg#>>'{decisions,meeting_quote_same_opportunity}'='count_once' then msg:=msg||'يُحسب الاجتماع والعرض للفرصة نفسها مرة واحدة في الشهر. ';end if;
    end if;
    msg:=msg||'أرفقي محضر الاجتماع أو العرض بمرجعه وقيمته وشروطه. حدّثي موعد المتابعة لكل فرصة مفتوحة، وأرفقي ملخص المتابعة إذا لم ينعقد اجتماع أو يصدر عرض.';
    if profit>0 or deals>0 then
      msg:=msg||' وثّقي العقود والمبالغ المحصّلة بإثباتاتها. لا يكفي توقيع العقد لاحتساب التحصيل.';
      if profit>0 then msg:=msg||format(' هدف صافي الربح المحصّل للشهر %s ريال.',trim_scale(profit));end if;
    end if;
    weeks:=weeks||jsonb_build_array(jsonb_build_object('key','follow_'||pass,'title',format('الأسبوع %s · %s',pass,
      case when rec.len=1 then 'التواصل ومتابعة الفرص' when profit>0 then 'العروض والتحصيل' else 'الاجتماعات والعروض والمتابعة' end),
      'details',msg,'starts_on',rec.a,'due_on',rec.b));
  end loop;
  return jsonb_build_object('goals',goals,'weekly',weeks,'competition_weight',0);
end $$;
revoke all on function workforce_private.sales_blueprint(jsonb,date,date,date,date,int[]) from public,anon,authenticated;
-- Keep proposals for a published month or a manager-edited draft private until explicit approval.
create table workforce_private.sales_plan_sources (
  month date not null references public.wf_sales_months(month),
  employee_id uuid not null references public.wf_employees(id),
  policy_id uuid not null references public.wf_incentive_policies(id),
  proposed jsonb not null, applied jsonb, pending boolean not null,
  primary key(month,employee_id)
);
revoke all on workforce_private.sales_plan_sources from public,anon,authenticated;
create index sales_plan_sources_policy on workforce_private.sales_plan_sources(policy_id);
create index sales_plan_sources_employee on workforce_private.sales_plan_sources(employee_id);

create function workforce_private.prepare_sales_month(m date, today date, only_employee uuid default null)
returns int language plpgsql set search_path='' as $$
declare r record; draft jsonb; prev jsonb; baseline jsonb; ms text; admin_id uuid; pending_review boolean;
  cnt int:=0; from_day date; until_day date; first_of_month date:=date_trunc('month',today)::date;
begin
  if m<first_of_month or extract(day from m)<>1 then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('wf-plan:'||m::text,0));
  select status into ms from public.wf_sales_months where month=m for update;
  if ms='closed' then return 0; end if;
  for r in
    select e.id,e.start_date,e.contract_end,e.employment_ends_on,coalesce(a.workdays,array[0,1,2,3,4,6]) wd,
      pol.id pid,pol.config cfg,pol.activated_by actor
    from public.wf_employees e left join public.wf_attendance_settings a on a.employee_id=e.id
    join lateral (select p.* from public.wf_incentive_policies p where p.employee_id=e.id and p.kind='employee'
      and p.status='active' and p.effective_from<=m order by p.effective_from desc,p.version desc limit 1) pol on true
    where e.status='active' and e.start_date<(m+interval '1 month')::date and (only_employee is null or only_employee=e.id)
    order by e.start_date,e.id
  loop
    from_day:=greatest(m,today,r.start_date);
    until_day:=least((m+interval '1 month')::date-1,r.contract_end,r.employment_ends_on);
    if from_day>until_day then continue; end if;
    if exists(select 1 from workforce_private.sales_plan_sources s where s.month=m and s.employee_id=r.id and s.policy_id=r.pid) then continue; end if;
    draft:=workforce_private.sales_blueprint(r.cfg,r.start_date,m,from_day,until_day,r.wd);
    if draft is null then continue; end if;
    select id into admin_id from public.profiles where role='admin' order by (id=r.actor) desc,id limit 1;
    if admin_id is null then continue; end if;
    if ms is null then
      insert into public.wf_sales_months(month,closing_employee_id,team_target,minimum_tasks,note,created_by)
      values(m,r.id,0,(r.cfg#>>'{allowance,minimum_tasks}')::int,'مسودة من سياسات المبيعات. راجعي المستهدفات ومواعيد المهام قبل النشر.',admin_id)
      on conflict(month) do nothing;
      select status into ms from public.wf_sales_months where month=m for update;
      if ms='closed' then return cnt; end if;
    end if;
    select jsonb_build_object('goals',goals,'weekly',weekly,'competition_weight',competition_weight)
      into prev from public.wf_sales_plans where month=m and employee_id=r.id;
    select applied into baseline from workforce_private.sales_plan_sources where employee_id=r.id and month=m;
    pending_review:=ms<>'draft' or (prev is not null and prev is distinct from baseline);
    if not pending_review then
      insert into public.wf_sales_plans(month,employee_id,goals,weekly,competition_weight) values(m,r.id,draft->'goals',draft->'weekly',0)
        on conflict(month,employee_id) do update set goals=excluded.goals,weekly=excluded.weekly,competition_weight=excluded.competition_weight;
      update public.wf_sales_months set version=version+1,updated_at=now() where month=m;
      baseline:=draft;
    end if;
    insert into workforce_private.sales_plan_sources values(m,r.id,r.pid,draft,baseline,pending_review)
      on conflict(month,employee_id) do update set policy_id=excluded.policy_id,proposed=excluded.proposed,applied=excluded.applied,pending=excluded.pending;
    insert into public.wf_sales_audit(month,actor_id,action,reason,after_data)
      values(m,admin_id,'policy_draft','إعداد آلي من سياسة سارية',jsonb_build_object('employee_id',r.id,'policy_id',r.pid,'pending',pending_review));
    insert into public.wf_notifications(recipient_id,kind,title,body,href,event_key)
      select id,'sales_plan_review','خطة المبيعات · '||to_char(m,'YYYY-MM'),
      case when pending_review then 'توجد خطة مقترحة بانتظار المراجعة. بقيت الخطة الحالية دون تغيير.'
        else 'مسودة الأهداف والمهام جاهزة للمراجعة والنشر. لم تُسند المهام بعد.' end,
      '/admin/workforce/sales/goals?month='||to_char(m,'YYYY-MM'),'sales-policy:'||m::text||':'||r.pid::text
      from public.profiles where role='admin' on conflict(recipient_id,event_key) do nothing;
    cnt:=cnt+1;
  end loop;
  return cnt;
end $$;
revoke all on function workforce_private.prepare_sales_month(date,date,uuid) from public,anon,authenticated;

create function workforce_private.refresh_sales_plans(only_employee uuid default null)
returns int language plpgsql set search_path='' as $$
declare today date:=(workforce_private.work_now() at time zone 'Asia/Riyadh')::date;
  m date:=date_trunc('month',today)::date; n int;
begin
  n:=workforce_private.prepare_sales_month(m,today,only_employee);
  if extract(day from today)>=25 or exists(select 1 from public.wf_sales_months where month=(m+interval '1 month')::date) then
    n:=n+workforce_private.prepare_sales_month((m+interval '1 month')::date,today,only_employee);
  end if;
  return n;
end $$;
revoke all on function workforce_private.refresh_sales_plans(uuid) from public,anon,authenticated;
create function workforce_private.sales_plan_on_activation() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform workforce_private.refresh_sales_plans(new.employee_id);
  return new;
end $$;
revoke all on function workforce_private.sales_plan_on_activation() from public,anon,authenticated;
create trigger wf_sales_policy_activated after insert or update of status on public.wf_incentive_policies
  for each row when (new.kind='employee' and new.status='active') execute function workforce_private.sales_plan_on_activation();
-- Server-only review endpoint. Never publish a month, replace a linked task or change payroll.
create function public.wf_sales_policy_review(p_actor uuid,p_month date,p_employee uuid default null,p_version int default null,p_policy uuid default null,p_weekly jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s workforce_private.sales_plan_sources; m public.wf_sales_months; original jsonb; draft jsonb;
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'للإدارة فقط' using errcode='42501'; end if;
  if p_employee is null then
    return coalesce((select jsonb_agg(jsonb_build_object('employee_id',employee_id,'policy_id',policy_id,'proposed',proposed))
      from workforce_private.sales_plan_sources src where month=p_month and pending
      and exists(select 1 from public.wf_incentive_policies p where p.id=src.policy_id and p.status='active')),'[]');
  end if;
  select * into m from public.wf_sales_months where month=p_month for update;
  select * into s from workforce_private.sales_plan_sources where month=p_month and employee_id=p_employee for update;
  if s.policy_id is null or m.status='closed' or m.version is distinct from p_version
    or not exists(select 1 from public.wf_incentive_policies p join public.wf_employees e on e.id=p.employee_id where p.id=s.policy_id and p.status='active' and e.status='active')
    then raise exception 'حدّث الصفحة لمراجعة الخطة' using errcode='PT409'; end if;
  select to_jsonb(p) into original from public.wf_sales_plans p where month=p_month and employee_id=p_employee;
  if p_weekly is not null then
    if original is null or m.status<>'draft' or jsonb_typeof(p_weekly)<>'array' or jsonb_array_length(p_weekly)>12
    or exists(select 1 from jsonb_array_elements(p_weekly) w where date_trunc('month',(w->>'due_on')::date)::date<>p_month
      or coalesce((w->>'starts_on')::date,(w->>'due_on')::date) not between p_month and (w->>'due_on')::date)
    then raise exception 'راجع مواعيد المهام في المسودة' using errcode='PT400'; end if;
    update public.wf_sales_plans set weekly=p_weekly where month=p_month and employee_id=p_employee;
  else
    if not s.pending or s.policy_id is distinct from p_policy then raise exception 'تغيرت الخطة المقترحة' using errcode='PT409'; end if;
    draft:=s.proposed;
    if m.status='published' and original is not null then draft:=jsonb_set(draft,'{weekly}',original->'weekly');end if;
    insert into public.wf_sales_plans(month,employee_id,goals,weekly,competition_weight) values(p_month,p_employee,draft->'goals',draft->'weekly',0)
      on conflict(month,employee_id) do update set goals=excluded.goals,weekly=excluded.weekly,competition_weight=0;
    update workforce_private.sales_plan_sources set applied=draft,pending=false where month=p_month and employee_id=p_employee;
  end if;
  update public.wf_sales_reviews set status='draft',snapshot=null where month=p_month and employee_id=p_employee;
  update public.wf_sales_months set version=version+1,updated_at=now() where month=p_month;
  insert into public.wf_sales_audit(month,actor_id,action,reason,before_data,after_data)
    values(p_month,p_actor,'review_policy_plan',case when p_weekly is null then 'اعتماد الأهداف المقترحة' else 'تعديل المهام قبل النشر' end,original,
      (select to_jsonb(p) from public.wf_sales_plans p where month=p_month and employee_id=p_employee));
  return jsonb_build_object('version',m.version+1);
end $$;
revoke all on function public.wf_sales_policy_review(uuid,date,uuid,int,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.wf_sales_policy_review(uuid,date,uuid,int,uuid,jsonb) to service_role;

-- 00:05 Riyadh daily, including the 25th. Other runs recover missed or newly eligible plans.
select cron.schedule('workforce-sales-plan-drafts','5 21 * * *','select workforce_private.refresh_sales_plans()');
notify pgrst, 'reload schema';
