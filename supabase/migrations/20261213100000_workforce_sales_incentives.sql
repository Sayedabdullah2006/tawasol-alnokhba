-- Sales incentives: per-employee policies, approved accruals and payroll posting.
-- Additive: employees without an active policy keep the previous payroll exactly.
-- The TypeScript engine (src/lib/workforce/incentives.ts) calculates; this layer
-- re-checks authority, arithmetic invariants, uniqueness and payroll freezing.

create table public.wf_incentive_policies (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('template','employee')),
 employee_id uuid references public.wf_employees(id),
 template_id uuid references public.wf_incentive_policies(id),
 lineage uuid not null,
 name text not null check(length(btrim(name)) between 2 and 150),
 version integer not null check(version>0),
 effective_from date check(effective_from is null or extract(day from effective_from)=1),
 status text not null default 'draft' check(status in ('draft','active','archived')),
 config jsonb not null check(jsonb_typeof(config)='object' and config ?& array['fixed','allowance','commission','decisions']),
 fixed_source jsonb,
 preview jsonb,
 reason text not null check(length(btrim(reason)) between 3 and 2000),
 created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
 activated_by uuid references public.profiles(id), activated_at timestamptz,
 unique(lineage,version),
 check((kind='template' and employee_id is null and effective_from is null) or (kind='employee' and employee_id is not null and effective_from is not null)),
 check(status<>'active' or activated_at is not null)
);
create unique index wf_incentive_policy_active_month on public.wf_incentive_policies(employee_id,effective_from) where status='active' and kind='employee';
create index wf_incentive_policy_employee on public.wf_incentive_policies(employee_id);
create index wf_incentive_policy_template on public.wf_incentive_policies(template_id);

-- One financial record per deal: origin, tax treatment, sole beneficiary, cost completeness.
create table public.wf_sales_deal_financials (
 opportunity_id uuid primary key references public.wf_crm_opportunities(id),
 origin text not null default 'employee' check(origin in ('employee','company','existing_client','renewal')),
 vat_mode text check(vat_mode in ('excluded','included')),
 vat_rate numeric(7,4) not null default 15 check(vat_rate between 0 and 100),
 beneficiary_id uuid references public.wf_employees(id),
 costs_confirmed boolean not null default false, costs_confirmed_by uuid references public.profiles(id), costs_confirmed_at timestamptz,
 preapproved_by uuid references public.profiles(id), preapproved_at timestamptz, preapproval_reason text not null default '',
 renewal_participation text not null default '' check(length(renewal_participation)<=2000),
 notes text not null default '' check(length(notes)<=4000),
 version integer not null default 1, updated_by uuid not null references public.profiles(id), updated_at timestamptz not null default now(),
 check(preapproved_at is null or length(btrim(preapproval_reason))>=3)
);
create index wf_sales_deal_beneficiary on public.wf_sales_deal_financials(beneficiary_id);
create table public.wf_sales_deal_costs (
 id uuid primary key default gen_random_uuid(),
 opportunity_id uuid not null references public.wf_crm_opportunities(id),
 kind text not null check(kind in ('cost','refund')),
 amount numeric(14,2) not null check(amount>0),
 occurred_on date not null,
 description text not null check(length(btrim(description)) between 3 and 2000),
 reference text not null check(length(btrim(reference)) between 2 and 180),
 evidence_url text not null default '' check(length(evidence_url)<=1500),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 decision_note text not null default '',
 created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
 decided_by uuid references public.profiles(id), decided_at timestamptz
);
-- The same supplier document or credit note cannot be deducted twice.
create unique index wf_sales_deal_cost_reference on public.wf_sales_deal_costs(opportunity_id,kind,lower(btrim(reference))) where status<>'rejected';
create index wf_sales_deal_cost_opportunity on public.wf_sales_deal_costs(opportunity_id);

create table public.wf_incentive_task_reviews (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.wf_employees(id),
 month date not null check(extract(day from month)=1),
 score numeric(5,1) not null check(score between 0 and 100),
 category text not null check(category in ('insufficient_assignments','not_completed','pending_approval')),
 reason text not null check(length(btrim(reason)) between 3 and 2000),
 evidence_url text not null check(length(btrim(evidence_url)) between 8 and 1500),
 created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
 superseded_at timestamptz
);
create unique index wf_incentive_task_review_current on public.wf_incentive_task_reviews(employee_id,month) where superseded_at is null;

create table public.wf_incentive_accruals (
 id uuid primary key default gen_random_uuid(),
 employee_id uuid not null references public.wf_employees(id),
 earn_month date not null check(extract(day from earn_month)=1),
 kind text not null check(kind in ('performance_allowance','sales_commission','allowance_adjustment','commission_adjustment')),
 revision integer not null default 1 check(revision>0),
 status text not null default 'pending' check(status in ('pending','approved','returned','superseded')),
 amount numeric(15,2) not null check(amount>=0),
 policy_id uuid not null references public.wf_incentive_policies(id), policy_version integer not null,
 calculation jsonb not null check(jsonb_typeof(calculation)='object'),
 fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),
 adjusts_accrual_id uuid references public.wf_incentive_accruals(id),
 payroll_month date check(payroll_month is null or extract(day from payroll_month)=1),
 posting_ref text not null unique,
 reason text not null default '',
 created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
 decided_by uuid references public.profiles(id), decided_at timestamptz, decision_reason text not null default '',
 check((kind in ('allowance_adjustment','commission_adjustment'))=(adjusts_accrual_id is not null)),
 check(status<>'approved' or (payroll_month is not null and decided_by is not null and decided_at is not null)),
 check(kind not in ('allowance_adjustment','commission_adjustment') or amount>0)
);
-- One live base accrual per employee, month and kind; one pending adjustment per base.
create unique index wf_incentive_accrual_live on public.wf_incentive_accruals(employee_id,earn_month,kind) where status in ('pending','approved') and adjusts_accrual_id is null;
create unique index wf_incentive_adjustment_pending on public.wf_incentive_accruals(adjusts_accrual_id) where status='pending';
create index wf_incentive_accrual_payroll on public.wf_incentive_accruals(employee_id,payroll_month) where status='approved';
create index wf_incentive_accrual_policy on public.wf_incentive_accruals(policy_id);

create table public.wf_incentive_events (
 id bigint generated always as identity primary key,
 employee_id uuid references public.wf_employees(id),
 entity text not null, entity_id uuid not null, action text not null,
 reason text not null default '', before_data jsonb, after_data jsonb,
 actor_id uuid not null references public.profiles(id), created_at timestamptz not null default now()
);
create index wf_incentive_event_employee on public.wf_incentive_events(employee_id,id desc);
create index wf_incentive_event_entity on public.wf_incentive_events(entity_id);
create table workforce_private.incentive_receipts (actor_id uuid not null,key uuid not null,payload jsonb not null,response jsonb not null,primary key(actor_id,key));

do $$ declare t text;begin
 foreach t in array array['wf_incentive_policies','wf_sales_deal_financials','wf_sales_deal_costs','wf_incentive_task_reviews','wf_incentive_accruals','wf_incentive_events'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
revoke all on workforce_private.incentive_receipts from public,anon,authenticated;
grant all on workforce_private.incentive_receipts to service_role;
grant usage,select on sequence public.wf_incentive_events_id_seq to service_role;

-- ───────────────────────── Payroll posting ─────────────────────────
alter table public.wf_monthly_payroll add column incentive_amount numeric(15,2) not null default 0 check(incentive_amount>=0),
 add column incentives jsonb not null default '[]' check(jsonb_typeof(incentives)='array');

create function workforce_private.incentive_total(p_employee uuid,p_month date) returns numeric
language sql stable security invoker set search_path='' as $$
 select coalesce(sum(amount),0) from public.wf_incentive_accruals where employee_id=p_employee and status='approved' and payroll_month=p_month
$$;
create function workforce_private.incentive_lines(p_employee uuid,p_month date) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('accrual_id',a.id,'posting_ref',a.posting_ref,'kind',a.kind,
  'title',case a.kind when 'performance_allowance' then 'بدل الأداء' when 'sales_commission' then 'عمولة المبيعات'
   when 'allowance_adjustment' then 'تسوية بدل الأداء' else 'تسوية عمولة المبيعات' end,
  'earn_month',a.earn_month,'amount',a.amount::text,'approved_at',a.decided_at) order by a.earn_month,a.kind,a.posting_ref),'[]')
 from public.wf_incentive_accruals a where a.employee_id=p_employee and a.status='approved' and a.payroll_month=p_month
$$;
revoke all on function workforce_private.incentive_total(uuid,date),workforce_private.incentive_lines(uuid,date) from public,anon,authenticated;
grant execute on function workforce_private.incentive_total(uuid,date),workforce_private.incentive_lines(uuid,date) to service_role;

-- Same position in the trigger chain as overtime: earned pay is part of gross,
-- never part of the hourly rate or the insured basis (both read compensation).
-- A statement freezes its incentive lines once it leaves draft.
create or replace function workforce_private.apply_overtime_payroll() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if TG_OP='UPDATE' and old.status='paid' then
  new.overtime_amount:=old.overtime_amount;new.gross_amount:=old.gross_amount;new.incentive_amount:=old.incentive_amount;new.incentives:=old.incentives;return new;
 end if;
 if exists(select 1 from jsonb_array_elements(new.items) i where coalesce(i->>'reference','') ilike 'INC-%') then
  raise sqlstate 'PT409' using message='المرجع INC- محجوز لاستحقاقات المبيعات المعتمدة؛ لا تُدخل بدل الأداء أو العمولة يدويًا';
 end if;
 new.overtime_amount:=workforce_private.overtime_total(new.employee_id,new.month);
 if TG_OP='UPDATE' and old.status<>'draft' then new.incentive_amount:=old.incentive_amount;new.incentives:=old.incentives;
 else new.incentive_amount:=workforce_private.incentive_total(new.employee_id,new.month);new.incentives:=workforce_private.incentive_lines(new.employee_id,new.month);
 end if;
 new.gross_amount:=new.basic_amount+new.allowances_amount+coalesce((select sum((i->>'amount')::numeric) from jsonb_array_elements(new.items) i),0)+new.overtime_amount+new.incentive_amount;
 return new;
end $$;
revoke all on function workforce_private.apply_overtime_payroll() from public,anon,authenticated;

-- Final settlements cap deductions by the full gross; include posted incentives there too.
do $patch$ declare b text; f regprocedure;begin
 f:=to_regprocedure('workforce_private.apply_employment_cutoff()');
 if f is null then return;end if;
 select prosrc into b from pg_proc where oid=f;
 if position('incentive_total' in b)>0 then return;end if;
 if position('+workforce_private.overtime_total(new.employee_id,new.month);' in b)=0 then raise exception 'apply_employment_cutoff changed; review the incentive patch';end if;
 b:=replace(b,'+workforce_private.overtime_total(new.employee_id,new.month);',
  '+workforce_private.overtime_total(new.employee_id,new.month)+case when TG_OP=''UPDATE'' and old.status<>''draft'' then old.incentive_amount else workforce_private.incentive_total(new.employee_id,new.month) end;');
 execute format('create or replace function workforce_private.apply_employment_cutoff() returns trigger language plpgsql set search_path='''' as %L',b);
 revoke all on function workforce_private.apply_employment_cutoff() from public,anon,authenticated;
end $patch$;

-- ───────────────────────── Read model ─────────────────────────
create function public.wf_incentive_facts(p_actor uuid,p_employee uuid,p_month date) returns jsonb
language plpgsql stable set search_path='' as $$
declare emp uuid; adm boolean; e public.wf_employees; opp uuid[];
begin
 emp:=workforce_private.assert_task_actor(p_actor);adm:=emp is null;
 if not adm and emp is distinct from p_employee then raise exception 'بيانات الاستحقاق خاصة بصاحبتها والإدارة' using errcode='42501';end if;
 if p_month is null or extract(day from p_month)<>1 then raise exception 'الشهر غير صحيح' using errcode='PT400';end if;
 select * into e from public.wf_employees where id=p_employee;
 if not found then raise exception 'الموظفة غير متاحة' using errcode='P0002';end if;
 select coalesce(array_agg(o.id),'{}') into opp from public.wf_crm_opportunities o left join public.wf_sales_deal_financials f on f.opportunity_id=o.id
  where o.source_employee_id=p_employee or o.closing_employee_id=p_employee or f.beneficiary_id=p_employee
   or exists(select 1 from public.wf_sales_activities a where a.opportunity_id=o.id and a.employee_id=p_employee);
 return jsonb_build_object(
  'admin',adm,
  'employee',jsonb_build_object('id',e.id,'full_name',e.full_name,'start_date',e.start_date,'status',e.status),
  'compensation',(select jsonb_build_object('id',c.id,'basic_salary',c.basic_salary::text,'allowances',c.allowances,'effective_from',c.effective_from,'revision',c.revision)
    from public.wf_compensation_versions c where c.employee_id=p_employee and c.effective_from<=(p_month+interval '1 month - 1 day')::date order by c.effective_from desc,c.revision desc limit 1),
  'policies',coalesce((select jsonb_agg(to_jsonb(p) order by p.effective_from,p.version) from public.wf_incentive_policies p where p.kind='employee' and p.employee_id=p_employee and (adm or p.status='active')),'[]'),
  'templates',case when adm then coalesce((select jsonb_agg(to_jsonb(p) order by p.name,p.version desc) from public.wf_incentive_policies p where p.kind='template' and p.status<>'archived'),'[]') else '[]'::jsonb end,
  'activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'month',a.month,'employee_id',a.employee_id,'opportunity_id',a.opportunity_id,'account_id',a.account_id,'metric',a.metric,
    'occurred_on',a.occurred_on,'status',a.status,'amount',a.amount,'has_evidence',(a.evidence_url<>'' or a.evidence_attachment_id is not null),'decided_at',a.decided_at))
    from public.wf_sales_activities a join public.wf_sales_months sm on sm.month=a.month
    where (adm or sm.status<>'draft') and (a.employee_id=p_employee or (a.opportunity_id=any(opp) and a.metric in ('contract','collection')))),'[]'),
  'opportunities',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'title',o.title,'account_id',o.account_id,'account_name',ac.name,
    'account_has_contact',(ac.email<>'' or ac.phone<>'' or ac.website<>''),'source_employee_id',o.source_employee_id,'closing_employee_id',o.closing_employee_id,
    'need',o.need,'next_action',o.next_action,'created_at',o.created_at,'stage',o.stage))
    from public.wf_crm_opportunities o join public.wf_crm_accounts ac on ac.id=o.account_id where o.id=any(opp)),'[]'),
  'financials',coalesce((select jsonb_agg(case when adm then to_jsonb(f) else to_jsonb(f)-'notes'-'preapproved_by'-'costs_confirmed_by'-'updated_by' end) from public.wf_sales_deal_financials f where f.opportunity_id=any(opp)),'[]'),
  'costs',coalesce((select jsonb_agg(case when adm then to_jsonb(c) else jsonb_build_object('id',c.id,'opportunity_id',c.opportunity_id,'kind',c.kind,'amount',c.amount,'occurred_on',c.occurred_on,'status',c.status) end order by c.occurred_on)
    from public.wf_sales_deal_costs c where c.opportunity_id=any(opp)),'[]'),
  'accruals',coalesce((select jsonb_agg(to_jsonb(x) order by x.earn_month desc,x.created_at desc) from public.wf_incentive_accruals x where x.employee_id=p_employee and (adm or x.status in ('pending','approved'))),'[]'),
  'task_reviews',coalesce((select jsonb_agg(to_jsonb(r)-'created_by') from public.wf_incentive_task_reviews r where r.employee_id=p_employee and r.superseded_at is null),'[]'),
  'sales_months',coalesce((select jsonb_agg(jsonb_build_object('month',m.month,'status',m.status,'minimum_tasks',m.minimum_tasks) order by m.month) from public.wf_sales_months m where adm or m.status<>'draft'),'[]'),
  'payroll',coalesce((select jsonb_agg(jsonb_build_object('month',p.month,'status',p.status,'paid_amount',p.paid_amount::text,'total_amount',p.total_amount::text,'incentive_amount',p.incentive_amount::text,'incentives',p.incentives,
    'manual_items',case when adm then p.items else '[]'::jsonb end) order by p.month) from public.wf_monthly_payroll p where p.employee_id=p_employee),'[]'),
  'events',case when adm then coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'entity',v.entity,'entity_id',v.entity_id,'action',v.action,'reason',v.reason,'created_at',v.created_at) order by v.id desc)
    from (select * from public.wf_incentive_events where employee_id=p_employee order by id desc limit 200) v),'[]') else '[]'::jsonb end,
  'today',(workforce_private.work_now() at time zone 'Asia/Riyadh')::date);
end $$;

-- ───────────────────────── Commands ─────────────────────────
create function workforce_private.incentive_tiers(p_profit numeric,p_tiers jsonb) returns numeric
language sql immutable set search_path='' as $$
 select coalesce(sum(round((least(p_profit,coalesce((t->>'to')::numeric,p_profit))-(t->>'from')::numeric)*(t->>'rate')::numeric/100,2)),0)
 from jsonb_array_elements(p_tiers) t where p_profit>(t->>'from')::numeric
$$;
create function workforce_private.incentive_event(p_employee uuid,p_entity text,p_id uuid,p_action text,p_reason text,p_before jsonb,p_after jsonb,p_actor uuid) returns void
language sql security invoker set search_path='' as $$
 insert into public.wf_incentive_events(employee_id,entity,entity_id,action,reason,before_data,after_data,actor_id) values(p_employee,p_entity,p_id,p_action,coalesce(p_reason,''),p_before,p_after,p_actor)
$$;
create function workforce_private.incentive_touch_payroll(p_employee uuid,p_month date) returns void
language sql security invoker set search_path='' as $$
 update public.wf_monthly_payroll set version=version+1,updated_at=clock_timestamp() where employee_id=p_employee and month=p_month and status='draft'
$$;

create function public.wf_incentive_command(p_actor uuid,p_command text,p_payload jsonb,p_key uuid) returns jsonb
language plpgsql set search_path='' as $$
declare emp uuid; receipt workforce_private.incentive_receipts; result jsonb; v_reason text:=btrim(coalesce(p_payload->>'reason',''));
 pol public.wf_incentive_policies; prev public.wf_incentive_policies; acc public.wf_incentive_accruals; base public.wf_incentive_accruals; fin public.wf_sales_deal_financials;
 cost public.wf_sales_deal_costs; e public.wf_employees; v_target uuid; v_lineage uuid; v_ver integer; v_month date; v_payroll date; v_today date; v_expected numeric; v_amount numeric;
 v_cycle text; v_ref text; v_code text; v_rev integer; v_collected numeric; v_refunds numeric; v_latest date;
begin
 emp:=workforce_private.assert_task_actor(p_actor);
 if emp is not null then raise exception 'إعداد الاستحقاقات واعتمادها للإدارة فقط' using errcode='42501';end if;
 if p_key is null or jsonb_typeof(p_payload) is distinct from 'object' then raise exception 'بيانات غير صحيحة' using errcode='PT400';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||p_key::text,7));
 select * into receipt from workforce_private.incentive_receipts where actor_id=p_actor and key=p_key;
 if found then
  if receipt.payload<>jsonb_build_object('command',p_command,'payload',p_payload) then raise exception 'مفتاح الطلب مستخدم لعملية أخرى' using errcode='PT409';end if;
  return receipt.response;
 end if;
 if length(v_reason)<3 then raise exception 'وضح سبب الإجراء' using errcode='PT400';end if;
 v_today:=(workforce_private.work_now() at time zone 'Asia/Riyadh')::date;

 if p_command='save_template' then
  v_lineage:=coalesce(nullif(p_payload->>'lineage','')::uuid,gen_random_uuid());
  select coalesce(max(version),0)+1 into v_ver from public.wf_incentive_policies where wf_incentive_policies.lineage=v_lineage;
  insert into public.wf_incentive_policies(kind,lineage,name,version,status,config,reason,created_by,activated_by,activated_at)
   values('template',v_lineage,p_payload->>'name',v_ver,'active',p_payload->'config',v_reason,p_actor,p_actor,now()) returning * into pol;
  update public.wf_incentive_policies set status='archived' where wf_incentive_policies.lineage=pol.lineage and id<>pol.id and kind='template';
  perform workforce_private.incentive_event(null,'policy',pol.id,'save_template',v_reason,null,to_jsonb(pol),p_actor);
  result:=jsonb_build_object('id',pol.id,'version',pol.version);

 elsif p_command='save_policy' then
  v_target:=(p_payload->>'employee_id')::uuid;v_month:=(p_payload->>'effective_from')::date;
  select * into e from public.wf_employees where id=v_target for update;
  if not found then raise exception 'الموظفة غير متاحة' using errcode='P0002';end if;
  if v_month is null or extract(day from v_month)<>1 or v_month<date_trunc('month',e.start_date)::date then raise exception 'تاريخ السريان يبدأ من أول شهر لا يسبق المباشرة' using errcode='PT400';end if;
  select max(earn_month) into v_latest from public.wf_incentive_accruals where employee_id=v_target and status in ('pending','approved');
  if v_latest is not null and v_month<=v_latest then raise exception 'لا تُغيّر سياسة شهر له استحقاق محسوب أو معتمد؛ اختر شهرًا بعد %',to_char(v_latest,'YYYY-MM') using errcode='PT409';end if;
  if nullif(p_payload->>'template_id','') is not null and not exists(select 1 from public.wf_incentive_policies where id=(p_payload->>'template_id')::uuid and kind='template') then raise exception 'القالب غير متاح' using errcode='P0002';end if;
  select coalesce(max(version),0)+1 into v_ver from public.wf_incentive_policies where wf_incentive_policies.lineage=v_target;
  insert into public.wf_incentive_policies(kind,employee_id,template_id,lineage,name,version,effective_from,status,config,fixed_source,preview,reason,created_by)
   values('employee',v_target,nullif(p_payload->>'template_id','')::uuid,v_target,p_payload->>'name',v_ver,v_month,'draft',p_payload->'config',
    (select jsonb_build_object('compensation_id',c.id,'revision',c.revision,'basic_salary',c.basic_salary::text,'allowances',c.allowances,'effective_from',c.effective_from)
     from public.wf_compensation_versions c where c.employee_id=v_target and c.effective_from<=(v_month+interval '1 month - 1 day')::date order by c.effective_from desc,c.revision desc limit 1),
    p_payload->'preview',v_reason,p_actor) returning * into pol;
  perform workforce_private.incentive_event(v_target,'policy',pol.id,'save_policy',v_reason,null,to_jsonb(pol),p_actor);
  result:=jsonb_build_object('id',pol.id,'version',pol.version);

 elsif p_command in ('activate_policy','archive_policy') then
  select * into pol from public.wf_incentive_policies where id=(p_payload->>'id')::uuid and kind='employee' for update;
  if not found then raise exception 'السياسة غير متاحة' using errcode='P0002';end if;
  perform 1 from public.wf_employees where id=pol.employee_id for update;
  if p_command='activate_policy' then
   if pol.status<>'draft' then raise exception 'فعّل مسودة فقط؛ أنشئ إصدارًا جديدًا للتعديل' using errcode='PT409';end if;
   if exists(select 1 from jsonb_each(pol.config->'decisions') d where d.value='null'::jsonb) or (select count(*) from jsonb_object_keys(pol.config->'decisions'))<5 then
    raise exception 'احسم القرارات المالية المعلقة قبل التفعيل' using errcode='PT409';end if;
   if pol.preview is null then raise exception 'اعرض أثر السياسة على شهر تجريبي قبل التفعيل' using errcode='PT409';end if;
   select max(earn_month) into v_latest from public.wf_incentive_accruals where employee_id=pol.employee_id and status in ('pending','approved');
   if v_latest is not null and pol.effective_from<=v_latest then raise exception 'السريان يسبق استحقاقًا محسوبًا؛ أنشئ إصدارًا يسري لاحقًا' using errcode='PT409';end if;
   select * into prev from public.wf_incentive_policies where employee_id=pol.employee_id and effective_from=pol.effective_from and status='active' and kind='employee';
   if found then update public.wf_incentive_policies set status='archived' where id=prev.id;end if;
   update public.wf_incentive_policies set status='active',activated_by=p_actor,activated_at=now() where id=pol.id returning * into pol;
  else
   if pol.status='active' and exists(select 1 from public.wf_incentive_accruals where policy_id=pol.id and status in ('pending','approved')) then raise exception 'السياسة مستخدمة في استحقاقات؛ أنشئ إصدارًا جديدًا بتاريخ سريان لاحق' using errcode='PT409';end if;
   update public.wf_incentive_policies set status='archived' where id=pol.id returning * into pol;
  end if;
  perform workforce_private.incentive_event(pol.employee_id,'policy',pol.id,p_command,v_reason,null,to_jsonb(pol),p_actor);
  result:=jsonb_build_object('id',pol.id,'status',pol.status);

 elsif p_command='deal_financials' then
  v_target:=(p_payload->>'opportunity_id')::uuid;
  perform 1 from public.wf_crm_opportunities where id=v_target for update;
  if not found then raise exception 'الفرصة غير متاحة' using errcode='P0002';end if;
  select * into fin from public.wf_sales_deal_financials where opportunity_id=v_target for update;
  if coalesce(fin.version,0)<>coalesce((p_payload->>'version')::integer,-1) then raise exception 'تغير السجل المالي للصفقة؛ حدّث الصفحة' using errcode='PT409';end if;
  if (p_payload->>'costs_confirmed')::boolean and exists(select 1 from public.wf_sales_deal_costs where opportunity_id=v_target and status='pending') then raise exception 'اعتمد التكاليف المعلقة أو ارفضها قبل تأكيد اكتمالها' using errcode='PT409';end if;
  if nullif(p_payload->>'beneficiary_id','') is not null and not exists(select 1 from public.wf_employees where id=(p_payload->>'beneficiary_id')::uuid) then raise exception 'المستفيدة غير متاحة' using errcode='PT400';end if;
  if fin.opportunity_id is null then
   insert into public.wf_sales_deal_financials(opportunity_id,updated_by) values(v_target,p_actor) returning * into fin;
  end if;
  update public.wf_sales_deal_financials set origin=p_payload->>'origin',vat_mode=nullif(p_payload->>'vat_mode',''),vat_rate=coalesce((p_payload->>'vat_rate')::numeric,15),
   beneficiary_id=nullif(p_payload->>'beneficiary_id','')::uuid,renewal_participation=coalesce(p_payload->>'renewal_participation',''),notes=coalesce(p_payload->>'notes',''),
   costs_confirmed=(p_payload->>'costs_confirmed')::boolean,
   costs_confirmed_by=case when (p_payload->>'costs_confirmed')::boolean then coalesce(case when fin.costs_confirmed then fin.costs_confirmed_by end,p_actor) end,
   costs_confirmed_at=case when (p_payload->>'costs_confirmed')::boolean then coalesce(case when fin.costs_confirmed then fin.costs_confirmed_at end,now()) end,
   preapproved_by=case when (p_payload->>'preapprove')::boolean then coalesce(fin.preapproved_by,p_actor) end,
   preapproved_at=case when (p_payload->>'preapprove')::boolean then coalesce(fin.preapproved_at,now()) end,
   preapproval_reason=case when (p_payload->>'preapprove')::boolean then coalesce(nullif(fin.preapproval_reason,''),p_payload->>'preapproval_reason') else '' end,
   version=version+1,updated_by=p_actor,updated_at=now()
   where opportunity_id=v_target returning * into fin;
  perform workforce_private.incentive_event(fin.beneficiary_id,'deal',v_target,'deal_financials',v_reason,null,to_jsonb(fin),p_actor);
  result:=jsonb_build_object('opportunity_id',v_target,'version',fin.version);

 elsif p_command='deal_cost' then
  v_target:=(p_payload->>'opportunity_id')::uuid;
  perform 1 from public.wf_crm_opportunities where id=v_target for update;
  if not found then raise exception 'الفرصة غير متاحة' using errcode='P0002';end if;
  if (p_payload->>'occurred_on')::date>v_today then raise exception 'تاريخ التكلفة في المستقبل' using errcode='PT400';end if;
  insert into public.wf_sales_deal_costs(id,opportunity_id,kind,amount,occurred_on,description,reference,evidence_url,created_by)
   values((p_payload->>'id')::uuid,v_target,p_payload->>'kind',(p_payload->>'amount')::numeric,(p_payload->>'occurred_on')::date,p_payload->>'description',p_payload->>'reference',coalesce(p_payload->>'evidence_url',''),p_actor) returning * into cost;
  -- A newly known cost re-opens cost completeness for the deal.
  update public.wf_sales_deal_financials set costs_confirmed=false,costs_confirmed_by=null,costs_confirmed_at=null,version=version+1,updated_by=p_actor,updated_at=now() where opportunity_id=v_target and costs_confirmed;
  perform workforce_private.incentive_event(null,'cost',cost.id,'deal_cost',v_reason,null,to_jsonb(cost),p_actor);
  result:=jsonb_build_object('id',cost.id);

 elsif p_command='decide_cost' then
  select * into cost from public.wf_sales_deal_costs where id=(p_payload->>'id')::uuid for update;
  if not found then raise exception 'البند غير متاح' using errcode='P0002';end if;
  if cost.status<>'pending' then raise exception 'تمت معالجة البند' using errcode='PT409';end if;
  if p_payload->>'status' not in ('approved','rejected') then raise exception 'قرار غير صحيح' using errcode='PT400';end if;
  if cost.kind='refund' and p_payload->>'status'='approved' then
   select coalesce(sum(amount),0) into v_collected from public.wf_sales_activities where opportunity_id=cost.opportunity_id and metric='collection' and status='approved';
   select coalesce(sum(amount),0) into v_refunds from public.wf_sales_deal_costs where opportunity_id=cost.opportunity_id and kind='refund' and status='approved';
   if v_refunds+cost.amount>v_collected then raise exception 'المرتجع يتجاوز المحصل المعتمد للصفقة' using errcode='PT400';end if;
  end if;
  update public.wf_sales_deal_costs set status=p_payload->>'status',decision_note=v_reason,decided_by=p_actor,decided_at=now() where id=cost.id returning * into cost;
  perform workforce_private.incentive_event(null,'cost',cost.id,'decide_cost',v_reason,null,to_jsonb(cost),p_actor);
  result:=jsonb_build_object('id',cost.id,'status',cost.status);

 elsif p_command='task_review' then
  v_target:=(p_payload->>'employee_id')::uuid;v_month:=(p_payload->>'month')::date;
  perform 1 from public.wf_employees where id=v_target for update;
  if exists(select 1 from public.wf_incentive_accruals where employee_id=v_target and earn_month=v_month and kind='performance_allowance' and status='approved') then raise exception 'بدل الشهر معتمد؛ أي تغيير يحتاج تسوية مستقلة' using errcode='PT409';end if;
  update public.wf_incentive_task_reviews set superseded_at=now() where employee_id=v_target and wf_incentive_task_reviews.month=v_month and superseded_at is null;
  insert into public.wf_incentive_task_reviews(employee_id,month,score,category,reason,evidence_url,created_by)
   values(v_target,v_month,(p_payload->>'score')::numeric,p_payload->>'category',v_reason,p_payload->>'evidence_url',p_actor) returning id into v_target;
  perform workforce_private.incentive_event((p_payload->>'employee_id')::uuid,'task_review',v_target,'task_review',v_reason,null,p_payload,p_actor);
  result:=jsonb_build_object('id',v_target);

 elsif p_command='submit_accrual' then
  v_target:=(p_payload->>'employee_id')::uuid;v_month:=(p_payload->>'earn_month')::date;v_amount:=(p_payload->>'amount')::numeric;
  if v_month is null or extract(day from v_month)<>1 or v_month>=date_trunc('month',v_today)::date then raise exception 'يُحتسب الاستحقاق بعد انتهاء الشهر' using errcode='PT409';end if;
  if v_amount is null or v_amount<0 or v_amount<>round(v_amount,2) then raise exception 'المبلغ غير صحيح' using errcode='PT400';end if;
  perform 1 from public.wf_employees where id=v_target for update;
  select * into pol from public.wf_incentive_policies where employee_id=v_target and kind='employee' and status='active' and effective_from<=v_month order by effective_from desc,version desc limit 1;
  if not found or pol.id<>(p_payload->>'policy_id')::uuid or pol.version<>(p_payload->>'policy_version')::integer then raise exception 'السياسة السارية للشهر تغيرت؛ أعد الاحتساب' using errcode='PT409';end if;
  if p_payload->>'kind' in ('performance_allowance','allowance_adjustment') then
   if not (pol.config->'allowance'->>'enabled')::boolean then raise exception 'بدل الأداء غير مفعّل في السياسة' using errcode='PT400';end if;
   if p_payload->>'kind'='performance_allowance' then
    if p_payload->'calculation'->'allowance'->>'status' is distinct from 'calculated' then raise exception 'أكمل مراجعة تقييم المهام قبل احتساب البدل' using errcode='PT409';end if;
    select least(coalesce(sum((c->>'amount')::numeric),0),(p_payload->'calculation'->'allowance'->>'cap')::numeric) into v_expected from jsonb_array_elements(p_payload->'calculation'->'allowance'->'components') c;
    if v_expected is distinct from v_amount or v_amount>(pol.config->'allowance'->>'cap')::numeric then raise exception 'مبلغ البدل لا يطابق تفصيله أو يتجاوز السقف' using errcode='PT400';end if;
   end if;
  elsif p_payload->>'kind' in ('sales_commission','commission_adjustment') then
   if not (pol.config->'commission'->>'enabled')::boolean then raise exception 'العمولة غير مفعّلة في السياسة' using errcode='PT400';end if;
   if p_payload->>'kind'='sales_commission' then
    v_expected:=workforce_private.incentive_tiers((p_payload->'calculation'->'commission'->>'qualifying_profit')::numeric,pol.config->'commission'->'tiers');
    if v_expected is distinct from v_amount then raise exception 'مبلغ العمولة لا يطابق الشرائح' using errcode='PT400';end if;
   end if;
  else raise exception 'نوع الاستحقاق غير صحيح' using errcode='PT400';end if;
  if p_payload->>'kind' in ('performance_allowance','sales_commission') then
   select * into acc from public.wf_incentive_accruals where employee_id=v_target and earn_month=v_month and kind=p_payload->>'kind' and adjusts_accrual_id is null and status in ('pending','approved') for update;
   if acc.status='approved' then raise exception 'استحقاق الشهر معتمد؛ أي فرق يُعالج بتسوية مستقلة' using errcode='PT409';end if;
   if acc.status='pending' and acc.fingerprint=p_payload->>'fingerprint' then result:=jsonb_build_object('id',acc.id,'revision',acc.revision,'unchanged',true);end if;
   if result is null then
    if acc.id is not null then update public.wf_incentive_accruals set status='superseded' where id=acc.id;end if;
    select coalesce(max(revision),0)+1 into v_rev from public.wf_incentive_accruals where employee_id=v_target and earn_month=v_month and kind=p_payload->>'kind' and adjusts_accrual_id is null;
   end if;
  else
   select * into base from public.wf_incentive_accruals where id=(p_payload->>'adjusts_accrual_id')::uuid for update;
   if not found or base.employee_id<>v_target or base.earn_month<>v_month or base.status<>'approved' or base.kind<>(case p_payload->>'kind' when 'allowance_adjustment' then 'performance_allowance' else 'sales_commission' end) then
    raise exception 'التسوية يجب أن ترتبط باستحقاق معتمد للشهر والنوع نفسيهما' using errcode='PT400';end if;
   if v_amount<=0 then raise exception 'الفرق السالب لا يُسجل دينًا؛ يُعرض على المالك فقط' using errcode='PT400';end if;
   select coalesce(max(revision),0)+1 into v_rev from public.wf_incentive_accruals where adjusts_accrual_id=base.id;
  end if;
  if result is null then
   v_code:=case p_payload->>'kind' when 'performance_allowance' then 'PA' when 'sales_commission' then 'SC' when 'allowance_adjustment' then 'PAX' else 'SCX' end;
   v_ref:='INC-'||upper(substr(replace(v_target::text,'-',''),1,8))||'-'||to_char(v_month,'YYYYMM')||'-'||v_code||'-R'||v_rev;
   insert into public.wf_incentive_accruals(employee_id,earn_month,kind,revision,amount,policy_id,policy_version,calculation,fingerprint,adjusts_accrual_id,posting_ref,reason,created_by)
    values(v_target,v_month,p_payload->>'kind',v_rev,v_amount,pol.id,pol.version,p_payload->'calculation',p_payload->>'fingerprint',base.id,v_ref,v_reason,p_actor) returning * into acc;
   perform workforce_private.incentive_event(v_target,'accrual',acc.id,'submit',v_reason,null,jsonb_build_object('amount',acc.amount,'fingerprint',acc.fingerprint,'posting_ref',acc.posting_ref),p_actor);
   result:=jsonb_build_object('id',acc.id,'revision',acc.revision,'posting_ref',acc.posting_ref);
  end if;

 elsif p_command='approve_accrual' then
  select * into acc from public.wf_incentive_accruals where id=(p_payload->>'id')::uuid for update;
  if not found then raise exception 'الاستحقاق غير متاح' using errcode='P0002';end if;
  select * into e from public.wf_employees where id=acc.employee_id for update;
  if e.user_id=p_actor then raise exception 'لا يعتمد صاحب الاستحقاق استحقاقه' using errcode='42501';end if;
  if acc.status<>'pending' then raise exception 'تمت معالجة الاستحقاق؛ حدّث الصفحة' using errcode='PT409';end if;
  if acc.fingerprint<>p_payload->>'fingerprint' then raise exception 'تغيرت مدخلات الاحتساب بعد إعداده؛ أعد الاحتساب قبل الاعتماد' using errcode='PT409';end if;
  if acc.earn_month>=date_trunc('month',v_today)::date then raise exception 'يُعتمد الاستحقاق بعد انتهاء الشهر' using errcode='PT409';end if;
  if exists(select 1 from public.wf_sales_months where month=acc.earn_month and status<>'closed') then raise exception 'أغلق شهر المبيعات بعد مراجعة أنشطته قبل اعتماد استحقاقه' using errcode='PT409';end if;
  select config->'decisions'->>'payout_cycle' into v_cycle from public.wf_incentive_policies where id=acc.policy_id;
  v_payroll:=case when v_cycle='same_month' then acc.earn_month else (acc.earn_month+interval '1 month')::date end;
  if v_payroll<date_trunc('month',e.start_date)::date then v_payroll:=date_trunc('month',e.start_date)::date;end if;
  -- Never touch an approved, partially paid or paid statement.
  while exists(select 1 from public.wf_monthly_payroll where employee_id=acc.employee_id and month=v_payroll and (status<>'draft' or paid_amount>0)) loop
   v_payroll:=(v_payroll+interval '1 month')::date;
  end loop;
  update public.wf_incentive_accruals set status='approved',payroll_month=v_payroll,decided_by=p_actor,decided_at=now(),decision_reason=v_reason where id=acc.id returning * into acc;
  perform workforce_private.incentive_touch_payroll(acc.employee_id,v_payroll);
  perform workforce_private.incentive_event(acc.employee_id,'accrual',acc.id,'approve',v_reason,null,jsonb_build_object('amount',acc.amount,'payroll_month',acc.payroll_month,'posting_ref',acc.posting_ref),p_actor);
  result:=jsonb_build_object('id',acc.id,'payroll_month',acc.payroll_month,'posting_ref',acc.posting_ref);

 elsif p_command='return_accrual' then
  select * into acc from public.wf_incentive_accruals where id=(p_payload->>'id')::uuid for update;
  if not found then raise exception 'الاستحقاق غير متاح' using errcode='P0002';end if;
  perform 1 from public.wf_employees where id=acc.employee_id for update;
  if acc.status not in ('pending','approved') then raise exception 'تمت معالجة الاستحقاق؛ حدّث الصفحة' using errcode='PT409';end if;
  if acc.status='approved' and exists(select 1 from public.wf_monthly_payroll where employee_id=acc.employee_id and month=acc.payroll_month and (status<>'draft' or paid_amount>0)) then
   raise exception 'الاستحقاق مرحّل إلى كشف معتمد أو مصروف؛ استخدم تسوية مستقلة' using errcode='PT409';end if;
  if acc.status='approved' and exists(select 1 from public.wf_incentive_accruals where adjusts_accrual_id=acc.id and status in ('pending','approved')) then raise exception 'للاستحقاق تسويات قائمة؛ أعدها أولًا' using errcode='PT409';end if;
  v_payroll:=acc.payroll_month;
  update public.wf_incentive_accruals set status='returned',decided_by=p_actor,decided_at=now(),decision_reason=v_reason where id=acc.id returning * into acc;
  if v_payroll is not null then perform workforce_private.incentive_touch_payroll(acc.employee_id,v_payroll);end if;
  perform workforce_private.incentive_event(acc.employee_id,'accrual',acc.id,'return',v_reason,null,jsonb_build_object('amount',acc.amount),p_actor);
  result:=jsonb_build_object('id',acc.id,'status',acc.status);
 else raise exception 'الإجراء غير معروف' using errcode='PT400';
 end if;
 insert into workforce_private.incentive_receipts values(p_actor,p_key,jsonb_build_object('command',p_command,'payload',p_payload),result);
 return result;
end $$;

revoke all on function public.wf_incentive_facts(uuid,uuid,date),public.wf_incentive_command(uuid,text,jsonb,uuid),
 workforce_private.incentive_tiers(numeric,jsonb),workforce_private.incentive_event(uuid,text,uuid,text,text,jsonb,jsonb,uuid),workforce_private.incentive_touch_payroll(uuid,date) from public,anon,authenticated;
grant execute on function public.wf_incentive_facts(uuid,uuid,date),public.wf_incentive_command(uuid,text,jsonb,uuid) to service_role;
-- Commands run with the service role (security invoker); it needs the private helpers they call.
grant execute on function workforce_private.incentive_tiers(numeric,jsonb),workforce_private.incentive_event(uuid,text,uuid,text,text,jsonb,jsonb,uuid),
 workforce_private.incentive_touch_payroll(uuid,date) to service_role;
