// Seeded sales-and-payroll scenario shared by the accounting tests and the development preview server.
import {randomUUID} from 'node:crypto';
import {createIncentiveDB,command,ids,setTime} from './incentive-db.mjs';
import {payrollSnapshot} from './payroll-attendance-db.mjs';
import {defaultSalesPlan,evaluateSales} from '../../src/lib/workforce/sales.ts';
import {defaultSalesTemplate,addMonths} from '../../src/lib/workforce/incentives.ts';
// The shipped sales CRM stamps activities with the database clock, so the cycle runs in the real current
// Riyadh month and the incentive clock (work_now) moves forward to close it.
export const MONTH=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit'}).format(new Date()).slice(0,7);
export const NEXT=addMonths(MONTH,1),M2=addMonths(MONTH,2),M3=addMonths(MONTH,3),D1=MONTH+'-01',YM=MONTH.replace('-','');
export const SERVICE_INDEX=(Number(MONTH.slice(0,4))-2026)*12+Number(MONTH.slice(5,7))-10+1;
export const decided={...defaultSalesTemplate().decisions,partial_start_month:'counts',late_cost_approval:'wait',refund_after_payout:'offset_same_deal',payout_cycle:'next_month',meeting_quote_same_opportunity:'count_both'};
export const config=()=>({...defaultSalesTemplate(),decisions:decided});
export async function sales(db,cmd,payload={},actor=ids.admin,month=MONTH,key=randomUUID()){
 const snap=(await db.query('select wf_sales_snapshot($1,$2) d',[ids.admin,month+'-01'])).rows[0].d;
 return(await db.query('select wf_sales_command($1,$2,$3,$4,$5,$6) d',[actor,month+'-01',snap.month?.version??0,cmd,payload,key])).rows[0].d;
}
export const salesSnap=async(db,month=MONTH)=>(await db.query('select wf_sales_snapshot($1,$2) d',[ids.admin,month+'-01'])).rows[0].d;
export const statement=async(db,employee,month)=>(await payrollSnapshot(db,ids.admin,employee,month+'-01')).statement;
/** Month with one plan, one employee-originated deal: 23,000 collected, 3,000 approved cost. */
export async function cycle(){
 const db=await createIncentiveDB();
 await setTime(db,`${D1}T09:00:00+03:00`);
 await sales(db,'create_month',{closing_employee_id:ids.en});
 await sales(db,'save_plan',{employee_id:ids.en,...defaultSalesPlan(MONTH,true),reason:'خطة نوفمبر'});
 await sales(db,'publish',{});
 const tpl=await command(db,'save_template',{name:'قالب المبيعات',config:config(),reason:'قالب المبيعات المعتمد'});
 const draft=await command(db,'save_policy',{employee_id:ids.en,template_id:tpl.id,name:'سياسة نور',effective_from:D1,config:config(),preview:{month:MONTH,total:'0.00'},reason:'نسخة من القالب'});
 await command(db,'activate_policy',{id:draft.id,reason:'تفعيل بعد المعاينة'});
 const account=randomUUID(),opp=randomUUID();
 await sales(db,'account_create',{id:account,name:'شركة الاختبار',name_key:'incentive-test',contact_name:'المسؤول',email:'buyer@example.com',phone:'',website:'',fit_reason:'تحتاج موقعًا'},ids.noor);
 await sales(db,'opportunity_create',{id:opp,account_id:account,title:'موقع الشركة',service:'موقع',value:30000,need:'موقع تعريفي جديد',decision_maker:'المدير',purchase_timing:'هذا الشهر',next_action:'اجتماع العرض',next_on:D1,stage:'qualified'},ids.noor);
 const act=(metric,amount=0,on=D1)=>sales(db,'activity',{employee_id:ids.en,account_id:account,opportunity_id:opp,metric,occurred_on:on,summary:'نشاط موثق للاختبار',details:'تفاصيل',reference:metric+'-'+on,evidence_url:'https://example.com/e/'+metric,amount},ids.noor);
 await setTime(db,`${D1}T10:00:00+03:00`);
 for(const m of ['qualified','meeting'])await act(m);await act('quote',30000);
 let s=await salesSnap(db);for(const a of s.activities)await sales(db,'approve_activity',{id:a.id,status:'approved',reason:'تحقق الدليل'});
 await act('contract',30000,D1);s=await salesSnap(db);await sales(db,'approve_activity',{id:s.activities.find(a=>a.metric==='contract').id,status:'approved',reason:'عقد موقع'});
 await act('collection',23000,D1);s=await salesSnap(db);await sales(db,'approve_activity',{id:s.activities.find(a=>a.metric==='collection').id,status:'approved',reason:'إيصال تحويل'});
 await command(db,'deal_financials',{opportunity_id:opp,version:0,origin:'employee',vat_mode:'excluded',vat_rate:15,beneficiary_id:ids.en,costs_confirmed:false,reason:'السجل المالي'});
 const cost=randomUUID();
 await command(db,'deal_cost',{id:cost,opportunity_id:opp,kind:'cost',amount:3000,occurred_on:D1,description:'استضافة ومورد خارجي',reference:'INV-77',reason:'فاتورة المورد'});
 return{db,opp,account,cost,tpl,policyId:draft.id};
}
export async function closeMonth(db){
 const s=await salesSnap(db);
 for(const p of s.plans)await sales(db,'review',{employee_id:p.employee_id,manager_note:'تقييم موثق',development:'تطوير',snapshot:evaluateSales(p,s.activities),reason:'اعتماد التقييم'});
 await sales(db,'close',{});
}
/** The same dependencies the API route wires to Supabase, wired to PGlite with a fixed task summary. */
export function coreDeps(db,actor=ids.admin,task={score:90,eligible:5,required:5,pending:0,assigned:5}){
 return{
  facts:async(employee,month)=>(await db.query('select wf_incentive_facts($1,$2,$3) f',[actor,employee,month+'-01'])).rows[0].f,
  task:async()=>task,
  rpc:async(cmd,payload,key)=>(await db.query('select wf_incentive_command($1,$2,$3,$4) r',[actor,cmd,payload,key])).rows[0].r,
 };
}
