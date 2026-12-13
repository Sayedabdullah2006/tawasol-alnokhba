import test from 'node:test';import assert from 'node:assert/strict';
import {defaultSalesTemplate,validatePolicyConfig,tieredCommission,halalas,riyals,computeIncentives,policyForMonth,servicePosition,variances,pendingDecisions,scopeForEmployee} from '../src/lib/workforce/incentives.ts';

const SAMIA='rep',OTHER='other';
const decided=()=>{const c=defaultSalesTemplate();c.decisions={partial_start_month:'counts',late_cost_approval:'wait',refund_after_payout:'offset_same_deal',payout_cycle:'next_month',meeting_quote_same_opportunity:'count_both'};return c;};
const policy=(config=decided(),id='p1',version=1)=>({id,version,name:'قالب المبيعات',config});
const task=(score,extra={})=>({score,eligible:score===null?2:5,required:5,pending:0,assigned:score===null?2:6,...extra});
let seq=0;const id=p=>`${p}-${String(++seq).padStart(4,'0')}`;
/** Builds approved CRM facts the way the RPC returns them. */
function facts({start='2026-09-01',employee=SAMIA}={}){return{employee:{id:employee,full_name:'موظفة المبيعات',start_date:start,status:'active'},activities:[],opportunities:[],financials:[],costs:[],accruals:[]};}
function opportunity(f,{source=f.employee.id,closer=f.employee.id,origin='employee',vat='excluded',confirmed=true,created='2026-08-01T08:00:00+00:00'}={}){
 const o={id:id('opp'),title:`فرصة ${seq}`,account_id:id('acc'),account_name:'جهة',account_has_contact:true,source_employee_id:source,closing_employee_id:closer,need:'احتياج موثق',next_action:'اجتماع متابعة',created_at:created};
 f.opportunities.push(o);f.financials.push({opportunity_id:o.id,origin,vat_mode:vat,vat_rate:'15',costs_confirmed:confirmed,beneficiary_id:null,preapproved_at:null,renewal_participation:'',version:1});return o;
}
const act=(f,metric,o,day,{amount=0,status='approved',employee=f.employee.id,evidence=true}={})=>{const a={id:id('act'),month:day.slice(0,7)+'-01',employee_id:employee,opportunity_id:o?.id??null,account_id:o?.account_id??null,metric,occurred_on:day,status,amount,has_evidence:evidence,decided_at:status==='approved'?`${day}T12:00:00+00:00`:null};f.activities.push(a);return a;};
/** A deal with a contract and one or more collections; profit = collections − costs. */
function deal(f,collections,{costs=[],contract,...opts}={}){const o=opportunity(f,opts);const total=collections.reduce((s,[,v])=>s+v,0);act(f,'contract',o,collections[0]?.[0]??'2026-11-02',{amount:contract??Math.max(total,1)});for(const [day,v] of collections)act(f,'collection',o,day,{amount:v});for(const c of costs)f.costs.push({id:id('cost'),opportunity_id:o.id,kind:'cost',amount:c,occurred_on:'2026-11-01',status:'approved'});return o;}
function activity(f,month,{opps=0,meetings=0}){for(let i=0;i<opps;i++){const o=opportunity(f);act(f,'qualified',o,`${month}-0${1+i%9}`);}for(let i=0;i<meetings;i++){const o=opportunity(f);act(f,'meeting',o,`${month}-1${i%9}`);}}
const run=(f,month,score,config)=>computeIncentives(f,policy(config),month,task(score));

test('default sales template is generic, carries the approved owner decisions and a minimum of 4 tasks',()=>{
 const t=defaultSalesTemplate();const v=validatePolicyConfig(t);
 assert.equal(pendingDecisions(v).length,0);
 assert.deepEqual(v.decisions,{partial_start_month:'prorated',late_cost_approval:'wait',refund_after_payout:'offset_same_deal',payout_cycle:'next_month',meeting_quote_same_opportunity:'count_once'});
 assert.equal(v.allowance.minimum_tasks,4);assert.equal('fixed' in v,false);assert.equal('probation_days' in v,false);
 // Fixed pay is the employee's own salary record, so the template has nothing employee-specific.
 assert.ok(!JSON.stringify(t).includes('3200'));
 const undecided=validatePolicyConfig({...t,decisions:{partial_start_month:null,late_cost_approval:null,refund_after_payout:null,payout_cycle:null,meeting_quote_same_opportunity:null}});
 assert.deepEqual(pendingDecisions(undecided).sort(),['late_cost_approval','meeting_quote_same_opportunity','partial_start_month','payout_cycle','refund_after_payout']);
 for(const stage of v.allowance.stages)assert.equal(riyals(stage.components.reduce((s,c)=>s+halalas(c.amount),0n)),'1000.00');
});

test('new allowance cases: 1,000 / 770 / 700 / 930',()=>{
 // Month 1: tasks 100, opportunities 8/8, meetings 4/4, profit 0 → 500+300+200 (profit not part of month one)
 let f=facts({start:'2026-11-01'});activity(f,'2026-11',{opps:8,meetings:4});let r=run(f,'2026-11',100);
 assert.equal(r.allowance.position.index,1);assert.equal(r.allowance.amount,'1000.00');assert.equal(r.commission.amount,'0.00');
 assert.ok(!r.allowance.components.some(c=>c.source==='collected_profit'),'profit is not used in month one');
 assert.equal(r.allowance.tracking.find(t=>t.source==='collected_profit').note,'غير إلزامي؛ للمتابعة فقط');
 // Month 2: tasks 90 → 270, opportunities 9/12 → 150, meetings 6/6 → 200, profit 5,000/10,000 → 150
 f=facts({start:'2026-10-01'});activity(f,'2026-11',{opps:9,meetings:6});deal(f,[['2026-11-20',5000]]);r=run(f,'2026-11',90);
 assert.equal(r.allowance.position.index,2);assert.deepEqual(r.allowance.components.map(c=>[c.key,c.amount]),[['opportunities','150.00'],['meetings','200.00'],['profit','150.00'],['tasks','270.00']]);
 assert.equal(r.allowance.amount,'770.00');
 // Month 2: tasks 100, 12/12, 6/6, profit 0 → 700
 f=facts({start:'2026-10-01'});activity(f,'2026-11',{opps:12,meetings:6});r=run(f,'2026-11',100);assert.equal(r.allowance.amount,'700.00');
 // Month 3: tasks 90, 12/15, 8/8, 30,000 from one deal → 270+160+200+300 = 930; commission 4,500; with fixed 10,430
 f=facts({start:'2026-09-01'});activity(f,'2026-11',{opps:12,meetings:8});deal(f,[['2026-11-25',30000]]);r=run(f,'2026-11',90);
 assert.equal(r.allowance.position.index,3);assert.equal(r.allowance.amount,'930.00');assert.equal(r.commission.amount,'4500.00');
 assert.equal(riyals(halalas('5000.00')+halalas(r.total)),'10430.00');
 const tracking=Object.fromEntries(r.allowance.tracking.map(t=>[t.key,t]));assert.equal(tracking.deals.actual,'1.00');assert.equal(tracking.deals.target,'2.00');assert.equal(tracking.new_contacts.target,'80.00');
});

test('commission tiers on the monthly total',()=>{
 const tiers=defaultSalesTemplate().commission.tiers;
 const expected={0:'0.00',10000:'1000.00',20000:'2500.00',30000:'4500.00',40000:'7000.00',50000:'10000.00',75000:'18750.00',100000:'27500.00'};
 for(const [profit,amount] of Object.entries(expected))assert.equal(tieredCommission(halalas(String(profit)),tiers).total,amount,`profit ${profit}`);
 // one halala before and after every boundary
 const boundary={'9999.99':'1000.00','10000.01':'1000.00','19999.99':'2500.00','20000.01':'2500.00','29999.99':'4500.00','30000.01':'4500.00','39999.99':'7000.00','40000.01':'7000.00','49999.99':'10000.00','50000.01':'10000.00'};
 const exact={'9999.99':999.999,'10000.01':1000.0015,'19999.99':2499.9985,'20000.01':2500.002,'29999.99':4499.998,'30000.01':4500.0025,'39999.99':6999.9975,'40000.01':7000.003,'49999.99':9999.997,'50000.01':10000.0035};
 for(const [profit] of Object.entries(boundary)){const r=tieredCommission(halalas(profit),tiers);assert.ok(Math.abs(Number(r.total)-exact[profit])<=0.01,`${profit} → ${r.total}`);assert.equal(riyals(r.lines.reduce((s,l)=>s+halalas(l.amount),0n)),r.total);}
 assert.equal(tieredCommission(halalas('10000.01'),tiers).lines[1].base,'0.01');
});

test('12,000 then 18,000 in one month is 4,500, not two tier restarts',()=>{
 const f=facts();deal(f,[['2026-11-05',12000]]);deal(f,[['2026-11-22',18000]]);
 const r=run(f,'2026-11',90);assert.equal(r.commission.qualifying_profit,'30000.00');assert.equal(r.commission.amount,'4500.00');
 assert.equal(r.commission.tiers.length,3);
});

test('tiers restart each month; multiple installments of one deal never create phantom profit',()=>{
 const f=facts();deal(f,[['2026-11-05',8000],['2026-12-05',8000],['2026-12-20',4000]],{costs:[6000],contract:20000});
 const nov=run(f,'2026-11',90),dec=run(f,'2026-12',90);
 assert.equal(nov.commission.qualifying_profit,'2000.00');assert.equal(dec.commission.qualifying_profit,'12000.00');
 assert.equal(riyals(halalas(nov.commission.qualifying_profit)+halalas(dec.commission.qualifying_profit)),'14000.00','deal total = collections − costs');
 assert.equal(nov.commission.amount,'200.00');assert.equal(dec.commission.amount,'1300.00');
});

test('contract without collection, pending or unknown costs, and losses earn nothing',()=>{
 const f=facts();const o=opportunity(f);act(f,'contract',o,'2026-11-03',{amount:50000});
 let r=run(f,'2026-11',90);assert.equal(r.commission.amount,'0.00');assert.equal(r.commission.deals.length,0);
 const pending=deal(f,[['2026-11-10',20000]]);f.costs.push({id:'c1',opportunity_id:pending.id,kind:'cost',amount:3000,occurred_on:'2026-11-10',status:'pending'});
 const unknown=deal(f,[['2026-11-11',9000]],{confirmed:false});
 const loss=deal(f,[['2026-11-12',4000]],{costs:[7000]});
 r=run(f,'2026-11',90);
 const status=Object.fromEntries(r.commission.deals.map(d=>[d.opportunity_id,[d.status,d.qualifying]]));
 assert.deepEqual(status[pending.id],['awaiting_costs','0.00']);assert.deepEqual(status[unknown.id],['awaiting_costs','0.00']);assert.deepEqual(status[loss.id],['eligible','0.00']);
 assert.equal(r.commission.amount,'0.00');
});

test('VAT-inclusive collections are taxed out; refunds reduce profit; preapproval and renewal evidence are enforced',()=>{
 const f=facts();const vat=deal(f,[['2026-11-05',11500]],{vat:'included'});
 let r=run(f,'2026-11',90);assert.equal(r.commission.deals.find(d=>d.opportunity_id===vat.id).collected_net,'10000.00');
 f.costs.push({id:'r1',opportunity_id:vat.id,kind:'refund',amount:2300,occurred_on:'2026-11-20',status:'approved'});
 r=run(f,'2026-11',90);assert.equal(r.commission.qualifying_profit,'8000.00');
 const company=deal(f,[['2026-11-06',5000]],{origin:'company'});const renewal=deal(f,[['2026-11-07',5000]],{origin:'renewal'});
 r=run(f,'2026-11',90);const s=id=>r.commission.deals.find(d=>d.opportunity_id===id).status;
 assert.equal(s(company.id),'needs_preapproval');assert.equal(s(renewal.id),'needs_preapproval');
 for(const fin of f.financials.filter(x=>[company.id,renewal.id].includes(x.opportunity_id)))fin.preapproved_at='2026-11-01T08:00:00+00:00';
 r=run(f,'2026-11',90);assert.equal(s(company.id),'eligible');assert.equal(s(renewal.id),'needs_negotiation_evidence');
 f.financials.find(x=>x.opportunity_id===renewal.id).renewal_participation='حضرت اجتماع التفاوض في 3 نوفمبر';
 r=run(f,'2026-11',90);assert.equal(s(renewal.id),'eligible');assert.equal(r.commission.qualifying_profit,'18000.00');
 // Created after contracting: not a documented pre-contract source.
 const late=deal(f,[['2026-11-08',1000]],{created:'2026-11-30T08:00:00+00:00'});r=run(f,'2026-11',90);assert.equal(s(late.id),'needs_preapproval');
});

test('refund after an approved month is offset against the same deal, never as debt or double pay',()=>{
 const f=facts();const o=deal(f,[['2026-11-05',10000],['2026-12-10',5000]],{contract:20000});
 const nov=run(f,'2026-11',90);assert.equal(nov.commission.amount,'1000.00');
 f.accruals.push({id:'a-nov',employee_id:SAMIA,earn_month:'2026-11-01',kind:'sales_commission',status:'approved',amount:'1000.00',calculation:nov,revision:1});
 f.costs.push({id:'ref',opportunity_id:o.id,kind:'refund',amount:6000,occurred_on:'2026-12-02',status:'approved'});
 const dec=run(f,'2026-12',90);assert.equal(dec.commission.qualifying_profit,'0.00','5,000 collected only recovers part of the 6,000 refund');
 const v=variances(run(f,'2026-11',90),f.accruals);assert.equal(v.length,0,'November itself is unchanged');
 act(f,'collection',o,'2026-12-28',{amount:3000});assert.equal(run(f,'2026-12',90).commission.qualifying_profit,'2000.00');
});

test('late cost after approval shows a negative variance but no debt; a newly eligible deal gives a positive adjustment',()=>{
 const f=facts();const o=deal(f,[['2026-11-05',10000]]);const waiting=deal(f,[['2026-11-06',5000]],{confirmed:false});
 const nov=run(f,'2026-11',90);assert.equal(nov.commission.amount,'1000.00');
 f.accruals.push({id:'base',employee_id:SAMIA,earn_month:'2026-11-01',kind:'sales_commission',status:'approved',amount:'1000.00',calculation:nov,revision:1});
 f.financials.find(x=>x.opportunity_id===waiting.id).costs_confirmed=true;
 let v=variances(run(f,'2026-11',90),f.accruals);assert.deepEqual(v.map(x=>[x.kind,x.difference]),[['commission_adjustment','750.00']]);
 f.costs.push({id:'late',opportunity_id:o.id,kind:'cost',amount:9000,occurred_on:'2026-11-01',status:'approved'});
 v=variances(run(f,'2026-11',90),f.accruals);assert.ok(halalas(v[0].difference)<0n,'negative variance is only reported');
 assert.equal(run(f,'2026-12',90).commission.amount,'0.00');
});

test('targets above 100% are capped; duplicate quotes and duplicate meetings count once; meeting+quote rule is configurable',()=>{
 const f=facts({start:'2026-09-01'});activity(f,'2026-11',{opps:30,meetings:20});let r=run(f,'2026-11',100);
 assert.equal(r.allowance.components.find(c=>c.key==='opportunities').amount,'200.00');assert.equal(r.allowance.components.find(c=>c.key==='meetings').ratio,'100.00');
 const g=facts({start:'2026-09-01'});const o=opportunity(g);act(g,'quote',o,'2026-11-03');act(g,'quote',o,'2026-11-09');act(g,'meeting',o,'2026-11-03');act(g,'meeting',o,'2026-11-03');act(g,'meeting',o,'2026-11-12',{evidence:false});
 r=run(g,'2026-11',100);let m=r.allowance.components.find(c=>c.source==='meetings_quotes');assert.equal(m.actual,'2.00');assert.equal(m.excluded.length,3);
 const once=decided();once.decisions.meeting_quote_same_opportunity='count_once';r=run(g,'2026-11',100,once);m=r.allowance.components.find(c=>c.source==='meetings_quotes');assert.equal(m.actual,'1.00');
 // an opportunity qualified twice counts in its first month only
 act(g,'qualified',o,'2026-10-20');act(g,'qualified',o,'2026-11-21');r=run(g,'2026-11',100);
 const q=r.allowance.components.find(c=>c.source==='qualified_opportunities');assert.equal(q.actual,'0.00');assert.match(q.excluded[0].reason,/2026-10-20/);
});

test('few tasks go to manager review with the right gap; never auto zero or full',()=>{
 const f=facts({start:'2026-09-01'});activity(f,'2026-11',{opps:15,meetings:8});
 let r=computeIncentives(f,policy(),'2026-11',{score:null,eligible:2,required:5,pending:0,assigned:2});
 const t=r.allowance.components.find(c=>c.source==='task_score');assert.equal(t.status,'needs_review');assert.equal(t.amount,'0.00');assert.equal(r.allowance.status,'needs_review');assert.match(t.note,/أقل من الحد الأدنى/);
 r=computeIncentives(f,policy(),'2026-11',{score:null,eligible:3,required:5,pending:2,assigned:6});assert.match(r.allowance.review[0],/تنتظر الاعتماد/);
 r=computeIncentives(f,policy(),'2026-11',{score:null,eligible:3,required:5,pending:0,assigned:7});assert.match(r.allowance.review[0],/لم تُنجز/);
 r=computeIncentives(f,policy(),'2026-11',{score:null,eligible:2,required:5,pending:0,assigned:2,review:{month:'2026-11-01',score:'80',category:'insufficient_assignments',reason:'تكليفان فقط في الشهر',evidence_url:'https://example.com/x',created_at:''}});
 assert.equal(r.allowance.status,'calculated');assert.equal(r.allowance.components.find(c=>c.source==='task_score').amount,'240.00');assert.equal(r.allowance.amount,'640.00','240 tasks + 200 + 200 + 0 profit');
});

test('month transitions, partial joining month decisions and policy versions',()=>{
 const c=decided();
 assert.equal(servicePosition(c,'2026-10-20','2026-10').index,1);assert.equal(servicePosition(c,'2026-10-20','2026-12').index,3);assert.equal(servicePosition(c,'2026-10-20','2027-06').stage.from_month,3);
 const ex=decided();ex.decisions.partial_start_month='excluded';assert.equal(servicePosition(ex,'2026-10-20','2026-10').stage,null);assert.equal(servicePosition(ex,'2026-10-20','2026-11').index,1);
 assert.equal(servicePosition(ex,'2026-10-01','2026-10').index,1,'joining on the 1st is not partial');
 const pr=decided();pr.decisions.partial_start_month='prorated';const f=facts({start:'2026-11-16'});activity(f,'2026-11',{opps:8,meetings:4});
 const r=computeIncentives(f,policy(pr),'2026-11',task(100));assert.equal(r.allowance.cap,'500.00');assert.equal(r.allowance.components.find(x=>x.key==='opportunities').target,'4.00');assert.equal(r.allowance.amount,'500.00');
 const undecided={...defaultSalesTemplate(),decisions:{partial_start_month:null,late_cost_approval:null,refund_after_payout:null,payout_cycle:null,meeting_quote_same_opportunity:null}};assert.equal(servicePosition(undecided,'2026-10-20','2026-10').assumed,true);
 const rows=[{id:'v1',kind:'employee',status:'active',effective_from:'2026-10-01',version:1},{id:'v2',kind:'employee',status:'active',effective_from:'2027-01-01',version:2},{id:'d',kind:'employee',status:'draft',effective_from:'2026-12-01',version:3}];
 assert.equal(policyForMonth(rows,'2026-12').id,'v1');assert.equal(policyForMonth(rows,'2027-02').id,'v2');assert.equal(policyForMonth(rows,'2026-09'),null);
});

test('two employees on different policies are independent; a third without policy keeps the old system',()=>{
 const a=facts({employee:'A',start:'2026-09-01'}),b=facts({employee:'B',start:'2026-09-01'});
 const shared=deal(a,[['2026-11-05',30000]]);b.opportunities.push(...a.opportunities);b.financials.push(...a.financials);b.activities.push(...a.activities);
 const flat=decided();flat.commission.tiers=[{from:'0.00',to:null,rate:'5'}];flat.allowance.enabled=false;
 const ra=computeIncentives(a,policy(),'2026-11',task(90)),rb=computeIncentives(b,policy(flat,'p2'),'2026-11',task(90));
 assert.equal(ra.commission.amount,'4500.00');assert.equal(rb.commission.amount,'0.00','B is not the documented source');
 b.financials[0].beneficiary_id='B';assert.equal(computeIncentives(b,policy(flat,'p2'),'2026-11',task(90)).commission.amount,'1500.00');
 assert.equal(rb.allowance.amount,'0.00');assert.equal(computeIncentives(facts({employee:'C'}),null,'2026-11',task(90)),null);
 assert.equal(shared.source_employee_id,'A');
});

test('policy validation rejects overlaps, gaps, over-cap stages and bad tiers',()=>{
 const bad=fn=>{const c=defaultSalesTemplate();fn(c);return()=>validatePolicyConfig(c);};
 assert.throws(bad(c=>{c.allowance.stages[1].from_month=3;c.allowance.stages[1].to_month=3;}),/فجوة|تداخل/);
 assert.throws(bad(c=>{c.allowance.stages[2].to_month=12;}),/مستمرة/);
 assert.throws(bad(c=>{c.allowance.stages[0].components[0].amount='900.00';}),/يتجاوز السقف/);
 assert.throws(bad(c=>{c.commission.tiers[2].from='21000.00';}),/فجوة|تداخل/);
 assert.throws(bad(c=>{c.commission.tiers[0].rate='101';}),/النسبة/);
 assert.throws(bad(c=>{c.decisions.payout_cycle='weekly';}),/قرار/);
 assert.throws(bad(c=>{c.allowance.stages[0].components[1].source='qualified_opportunities';}),/يتكرر/);
 assert.throws(bad(c=>{c.allowance.enabled=false;c.commission.enabled=false;}),/على الأقل/);
});

test('employee scope hides cost documents',()=>{
 const f=facts();const o=deal(f,[['2026-11-05',1000]]);f.costs.push({id:'x',opportunity_id:o.id,kind:'cost',amount:10,occurred_on:'2026-11-01',status:'approved',description:'فاتورة مورد',reference:'INV-9',evidence_url:'https://files/x'});
 const s=scopeForEmployee(f).costs.find(c=>c.id==='x');assert.equal(s.description,undefined);assert.equal(s.reference,undefined);assert.equal(s.evidence_url,undefined);assert.equal(s.amount,10);
});
