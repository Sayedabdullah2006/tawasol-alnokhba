// Full accounting cycle against the real payroll trigger chain in an isolated PGlite.
// Nothing here touches production; every account is a fixture.
import test from 'node:test';import assert from 'node:assert/strict';import {createHash,randomUUID} from 'node:crypto';
import {createIncentiveDB,command,facts,ids,setTime} from './helpers/incentive-db.mjs';
import {MONTH,NEXT,M2,M3,D1,YM,SERVICE_INDEX,config,sales,statement,cycle,closeMonth} from './helpers/incentive-cycle.mjs';
import {defaultSalesTemplate,computeIncentives,policyForMonth,accrualSnapshot,canonical,scopeForEmployee} from '../src/lib/workforce/incentives.ts';

const fp=v=>createHash('sha256').update(canonical(v)).digest('hex');
const FULL_TASK={score:100,eligible:5,required:5,pending:0,assigned:5};


/** Engine run on the server read model, exactly as the API does it. */
async function calculate(db,employee,month,task=FULL_TASK){
 const f=await facts(db,employee,month);const policy=policyForMonth(f.policies,month);
 const result=computeIncentives(f,policy,month,task);
 const prepared=kind=>{const s=accrualSnapshot(result,kind);return{...s,fingerprint:fp(s)};};
 return{f,policy,result,allowance:prepared('performance_allowance'),commission:prepared('sales_commission')};
}
const submit=(db,employee,month,policy,p,kind,key)=>command(db,'submit_accrual',{employee_id:employee,earn_month:month+'-01',kind,amount:p.amount,calculation:p.calculation,fingerprint:p.fingerprint,policy_id:policy.id,policy_version:policy.version,reason:'احتساب نهاية الشهر'},ids.admin,key);


test('end to end: approved sales activity and collected profit post «بدل الأداء» and «عمولة المبيعات» to the next draft payslip',async()=>{
 const {db,opp,cost}=await cycle();try{
  // Unknown cost blocks the deal; confirmation needs every cost decided first.
  await assert.rejects(command(db,'deal_financials',{opportunity_id:opp,version:2,origin:'employee',vat_mode:'excluded',beneficiary_id:ids.en,costs_confirmed:true,reason:'تأكيد'}),/التكاليف المعلقة/);
  await setTime(db,`${NEXT}-02T09:00:00+03:00`);
  let c=await calculate(db,ids.en,MONTH);
  assert.equal(c.result.commission.deals[0].status,'awaiting_costs');assert.equal(c.result.commission.amount,'0.00');
  await command(db,'decide_cost',{id:cost,status:'approved',reason:'فاتورة مطابقة'});
  await command(db,'deal_financials',{opportunity_id:opp,version:2,origin:'employee',vat_mode:'excluded',vat_rate:15,beneficiary_id:ids.en,costs_confirmed:true,reason:'اكتملت التكاليف'});
  // Submitting needs an ended month; approval needs the sales month closed.
  c=await calculate(db,ids.en,MONTH);
  assert.equal(c.result.commission.qualifying_profit,'20000.00');assert.equal(c.result.commission.amount,'2500.00');
  assert.equal(c.result.allowance.position.index,SERVICE_INDEX);
  const subA=await submit(db,ids.en,MONTH,c.policy,c.allowance,'performance_allowance');
  const subC=await submit(db,ids.en,MONTH,c.policy,c.commission,'sales_commission');
  assert.match(subA.posting_ref,new RegExp(`^INC-20000000-${YM}-PA-R1$`));assert.match(subC.posting_ref,/-SC-R1$/);
  // Same calculation again is a no-op; a tampered amount is refused by the server's own arithmetic.
  assert.equal((await submit(db,ids.en,MONTH,c.policy,c.commission,'sales_commission')).unchanged,true);
  await assert.rejects(submit(db,ids.en,MONTH,c.policy,{...c.commission,amount:'2600.00'},'sales_commission'),/الشرائح/);
  await assert.rejects(command(db,'approve_accrual',{id:subA.id,fingerprint:c.allowance.fingerprint,reason:'اعتماد'}),/أغلق شهر المبيعات/);
  await closeMonth(db);
  // Employees cannot run commands; the owner of the entitlement cannot approve it.
  await assert.rejects(command(db,'approve_accrual',{id:subA.id,fingerprint:c.allowance.fingerprint,reason:'اعتماد'},ids.noor),/للإدارة فقط/);
  await db.query('update wf_employees set user_id=$1 where id=$2',[ids.admin,ids.en]);
  await assert.rejects(command(db,'approve_accrual',{id:subA.id,fingerprint:c.allowance.fingerprint,reason:'اعتماد'}),/لا يعتمد صاحب/);
  await db.query('update wf_employees set user_id=$1 where id=$2',[ids.noor,ids.en]);
  // Stale fingerprint after an influential change is rejected.
  await assert.rejects(command(db,'approve_accrual',{id:subC.id,fingerprint:'0'.repeat(64),reason:'اعتماد'}),/تغيرت مدخلات/);
  // Double click and concurrent approvals: exactly one wins, one posting each.
  const key=randomUUID();
  const r1=await command(db,'approve_accrual',{id:subA.id,fingerprint:c.allowance.fingerprint,reason:'اعتماد البدل'},ids.admin,key);
  const r2=await command(db,'approve_accrual',{id:subA.id,fingerprint:c.allowance.fingerprint,reason:'اعتماد البدل'},ids.admin,key);
  assert.deepEqual(r1,r2);
  const results=await Promise.allSettled([1,2].map(()=>command(db,'approve_accrual',{id:subC.id,fingerprint:c.commission.fingerprint,reason:'اعتماد العمولة'})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(r1.payroll_month,NEXT+'-01');
  const dec=await statement(db,ids.en,NEXT);
  assert.deepEqual(dec.incentives.map(l=>l.title),['بدل الأداء','عمولة المبيعات']);
  assert.equal(new Set(dec.incentives.map(l=>l.posting_ref)).size,2);
  assert.equal(Number(dec.incentive_amount),Number(c.allowance.amount)+2500);
  const before=await (async()=>{const x=await createIncentiveDB({incentives:false});try{await setTime(x,`${NEXT}-02T09:00:00+03:00`);return await statement(x,ids.en,NEXT);}finally{await x.close();}})();
  assert.equal(Number(dec.gross_amount),Number(before.gross_amount)+Number(dec.incentive_amount));
  assert.equal(Number(dec.total_amount),Number(before.total_amount)+Number(dec.incentive_amount));
  // Earning month statement is untouched.
  assert.equal(Number((await statement(db,ids.en,MONTH)).incentive_amount),0);
  // A manual line cannot impersonate an entitlement.
  await assert.rejects(db.query("select wf_payroll_command($1,$2,$3,$7::date,$4,'save',$5,$6)",[ids.admin,dec.id,ids.en,dec.version,JSON.stringify({basic_amount:String(dec.basic_amount),allowances_amount:String(dec.allowances_amount),items:[{title:'عمولة',mode:'fixed',value:'100',reference:'INC-manual'}],deductions:[],notes:'',reason:'إدخال يدوي'}),randomUUID(),NEXT+'-01']),/محجوز/);
  // Policy changes cannot rewrite a month that has entitlements.
  await assert.rejects(command(db,'save_policy',{employee_id:ids.en,name:'تعديل',effective_from:D1,config:config(),preview:{},reason:'تعديل بأثر رجعي'}),/لا تُغيّر سياسة شهر/);
  await command(db,'save_policy',{employee_id:ids.en,name:'إصدار ديسمبر',effective_from:NEXT+'-01',config:config(),preview:{},reason:'إصدار جديد'});
  // The employee sees her own result without restricted documents; a colleague cannot read it.
  const mine=await facts(db,ids.en,MONTH,ids.noor);
  assert.equal(mine.admin,false);assert.equal(mine.templates.length,0);assert.equal(mine.events.length,0);
  assert.ok(mine.costs.every(x=>!('reference' in x)&&!('description' in x)));assert.ok(mine.payroll.every(p=>p.manual_items.length===0));
  assert.equal(mine.policies.every(p=>p.status==='active'),true);
  await assert.rejects(facts(db,ids.en,MONTH,ids.monwa),/خاصة بصاحبتها/);
  const scoped=computeIncentives(scopeForEmployee(mine),policyForMonth(mine.policies,MONTH),MONTH,FULL_TASK);
  assert.equal(scoped.total,c.result.total);
 }finally{await db.close();}
});

test('returns, paid statements, adjustments and the employee without a policy',async()=>{
 const {db,opp,cost}=await cycle();try{
  await command(db,'decide_cost',{id:cost,status:'approved',reason:'فاتورة مطابقة'});
  await command(db,'deal_financials',{opportunity_id:opp,version:2,origin:'employee',vat_mode:'excluded',vat_rate:15,beneficiary_id:ids.en,costs_confirmed:true,reason:'اكتملت'});
  await closeMonth(db);await setTime(db,`${NEXT}-02T09:00:00+03:00`);
  let c=await calculate(db,ids.en,MONTH);
  const sub=await submit(db,ids.en,MONTH,c.policy,c.commission,'sales_commission');
  // December statement already approved: the posting moves to the next draft month, never into it.
  const dec=await statement(db,ids.en,NEXT);
  await db.query("update wf_monthly_payroll set status='approved',approved_at=now(),approved_by=$1 where id=$2",[ids.admin,dec.id]);
  const ok=await command(db,'approve_accrual',{id:sub.id,fingerprint:c.commission.fingerprint,reason:'اعتماد'});
  assert.equal(ok.payroll_month,M2+'-01');
  assert.equal(Number((await statement(db,ids.en,NEXT)).incentive_amount),0);
  // Returning is allowed while the target statement is draft and unpaid; then it disappears from it.
  // The target month has no statement yet; it picks the line up when payroll creates it.
  await setTime(db,`${M2}-02T09:00:00+03:00`);
  const jan=await statement(db,ids.en,M2);assert.equal(Number(jan.incentive_amount),2500);
  await command(db,'return_accrual',{id:sub.id,reason:'مراجعة الصفقة'});
  assert.equal(Number((await statement(db,ids.en,M2)).incentive_amount),0);
  // A fresh revision can be submitted and approved; references stay unique.
  c=await calculate(db,ids.en,MONTH);const sub2=await submit(db,ids.en,MONTH,c.policy,c.commission,'sales_commission');
  assert.match(sub2.posting_ref,/-SC-R2$/);
  await command(db,'approve_accrual',{id:sub2.id,fingerprint:c.commission.fingerprint,reason:'اعتماد'});
  // Once paid, nothing changes it; corrections go through a separate positive adjustment.
  const jan2=await statement(db,ids.en,M2);
  await db.query("update wf_monthly_payroll set status='paid',approved_at=now(),approved_by=$1,paid_amount=total_amount where id=$2",[ids.admin,jan2.id]);
  await assert.rejects(command(db,'return_accrual',{id:sub2.id,reason:'محاولة'}),/استخدم تسوية مستقلة/);
  await assert.rejects(command(db,'save_policy',{employee_id:ids.en,name:'x',effective_from:D1,config:config(),preview:{},reason:'رجعي'}),/لا تُغيّر/);
  await assert.rejects(command(db,'submit_accrual',{employee_id:ids.en,earn_month:D1,kind:'commission_adjustment',adjusts_accrual_id:sub2.id,amount:'-100',calculation:{},fingerprint:'a'.repeat(64),policy_id:c.policy.id,policy_version:c.policy.version,reason:'فرق سالب'}),/غير صحيح|دينًا/);
  const adj=await command(db,'submit_accrual',{employee_id:ids.en,earn_month:D1,kind:'commission_adjustment',adjusts_accrual_id:sub2.id,amount:'150.00',calculation:{adjusts:sub2.id,approved:'2500.00',recalculated:'2650.00',difference:'150.00',note:'تحصيل موثق لاحقًا'},fingerprint:'b'.repeat(64),policy_id:c.policy.id,policy_version:c.policy.version,reason:'تسوية موثقة'});
  assert.match(adj.posting_ref,/-SCX-R1$/);
  // Reopening the sales month blocks further approvals until it is reviewed and closed again.
  await sales(db,'reopen',{reason:'تصحيح موثق'});
  await assert.rejects(command(db,'approve_accrual',{id:adj.id,fingerprint:'b'.repeat(64),reason:'اعتماد التسوية'}),/أغلق شهر المبيعات/);
  await closeMonth(db);
  await command(db,'approve_accrual',{id:adj.id,fingerprint:'b'.repeat(64),reason:'اعتماد التسوية'});
  const paid=await statement(db,ids.en,M2);assert.equal(Number(paid.incentive_amount),2500);
  await setTime(db,`${M3}-02T09:00:00+03:00`);
  const feb=await statement(db,ids.en,M3);assert.deepEqual(feb.incentives.map(l=>l.title),['تسوية عمولة المبيعات']);
  // The colleague without a policy: identical statements with and without the migration.
  const plain=await createIncentiveDB({incentives:false});
  try{await setTime(plain,`${M3}-02T09:00:00+03:00`);
   for(const m of [MONTH,NEXT]){const a=await statement(db,ids.em,m),b=await statement(plain,ids.em,m);
    for(const k of ['basic_amount','allowances_amount','gross_amount','total_amount'])assert.equal(String(a[k]),String(b[k]),m+' '+k);
    assert.equal(Number(a.incentive_amount),0);}
  }finally{await plain.close();}
  assert.equal(computeIncentives(await facts(db,ids.em,MONTH),policyForMonth((await facts(db,ids.em,MONTH)).policies,MONTH),MONTH,FULL_TASK),null);
 }finally{await db.close();}
});

test('activation requires every financial decision and a preview',async()=>{
 const db=await createIncentiveDB();try{
  await setTime(db,`${D1}T09:00:00+03:00`);
  const undecided=await command(db,'save_policy',{employee_id:ids.em,name:'مسودة',effective_from:D1,config:{...defaultSalesTemplate(),decisions:{partial_start_month:null,late_cost_approval:null,refund_after_payout:null,payout_cycle:null,meeting_quote_same_opportunity:null}},preview:{month:MONTH},reason:'مسودة'});
  await assert.rejects(command(db,'activate_policy',{id:undecided.id,reason:'تفعيل'}),/احسم القرارات/);
  const noPreview=await command(db,'save_policy',{employee_id:ids.em,name:'بلا معاينة',effective_from:D1,config:config(),reason:'مسودة'});
  await assert.rejects(command(db,'activate_policy',{id:noPreview.id,reason:'تفعيل'}),/شهر تجريبي/);
  await assert.rejects(command(db,'save_policy',{employee_id:ids.em,name:'قبل المباشرة',effective_from:'2026-09-01',config:config(),preview:{},reason:'مبكر'}),/أول شهر/);
  await assert.rejects(command(db,'submit_accrual',{employee_id:ids.em,earn_month:D1,kind:'sales_commission',amount:'0',calculation:{},fingerprint:'c'.repeat(64),policy_id:noPreview.id,policy_version:1,reason:'مبكر'}),/بعد انتهاء الشهر/);
  // Draft policies never affect results; employees see active ones only.
  assert.equal((await facts(db,ids.em,MONTH,ids.monwa)).policies.length,0);
  assert.equal((await facts(db,ids.em,MONTH)).policies.length,2);
 }finally{await db.close();}
});

test('production command path: the server recalculates, the browser never supplies an amount',async()=>{
 const {buildView,buildPreview,runCommand}=await import('../src/lib/workforce/incentive-core.ts');
 const {coreDeps}=await import('./helpers/incentive-cycle.mjs');
 const {db,opp,cost}=await cycle();try{
  const deps=coreDeps(db);
  await runCommand(deps,'decide_cost',{id:cost,status:'approved',reason:'فاتورة مطابقة'},randomUUID());
  await runCommand(deps,'deal_financials',{opportunity_id:opp,version:2,origin:'employee',vat_mode:'excluded',vat_rate:15,beneficiary_id:ids.en,costs_confirmed:true,reason:'اكتملت'},randomUUID());
  await closeMonth(db);await setTime(db,`${NEXT}-02T09:00:00+03:00`);
  let v=await buildView(deps,ids.en,MONTH);
  assert.equal(v.month_ended,true);assert.equal(v.pending_decisions.length,0);
  // Tasks 90 → 270 of 300; profit 20,000 ≥ target → full share; commission 2,500.
  assert.equal(v.result.commission.amount,'2500.00');
  for(const kind of ['performance_allowance','sales_commission'])await runCommand(deps,'submit_accrual',{employee_id:ids.en,month:MONTH,kind,amount:'999999',reason:'احتساب'},randomUUID());
  v=await buildView(deps,ids.en,MONTH);
  assert.ok(v.prepared.every(p=>p.live&&p.unchanged&&Number(p.live.amount)===Number(p.amount)));
  for(const p of v.prepared)await runCommand(deps,'approve_accrual',{employee_id:ids.en,month:MONTH,kind:p.kind,id:p.live.id,reason:'اعتماد'},randomUUID());
  const lines=(await statement(db,ids.en,NEXT)).incentives;
  assert.deepEqual(lines.map(l=>[l.title,l.amount]),[['بدل الأداء',v.prepared[0].amount],['عمولة المبيعات','2500.00']]);
  // Employee read path: own data only, no amounts to prepare, same totals.
  const mine=await buildView(coreDeps(db,ids.noor),ids.en,MONTH);
  assert.equal(mine.prepared.length,0);assert.equal(mine.result.total,v.result.total);
  await assert.rejects(buildPreview(coreDeps(db,ids.noor),ids.en,MONTH,config()),/لمدير النظام/);
  const preview=await buildPreview(deps,ids.en,MONTH,{...config(),commission:{...config().commission,enabled:false}});
  assert.equal(preview.result.commission.amount,'0.00');
 }finally{await db.close();}
});
