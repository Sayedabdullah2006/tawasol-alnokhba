"use client";
// Development preview: the manager and employee screens against the PGlite preview database
// (scripts/incentive-preview-server.mjs). Fixture accounts only; no Supabase, no production.
import {useEffect,useLayoutEffect,useState} from 'react';
import IncentivePanel from '@/components/workforce/IncentivePanel';
import EmployeeIncentives from '@/components/workforce/EmployeeIncentives';
import PayrollCard from '@/components/workforce/PayrollCard';
import type {PayrollCardData} from '@/lib/workforce/payroll-attendance';

const DB='http://127.0.0.1:3124';
const state={role:'admin'};
if(typeof window!=='undefined'&&!(window as unknown as {__incentivePreview?:boolean}).__incentivePreview){
 (window as unknown as {__incentivePreview?:boolean}).__incentivePreview=true;
 const original=window.fetch.bind(window);
 window.fetch=(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,window.location.origin);
  if(url.pathname==='/api/workforce/incentives'){const target=new URL('/incentives',DB);url.searchParams.forEach((v,k)=>target.searchParams.set(k,v));target.searchParams.set('as',state.role);window.dispatchEvent(new Event('incentive-preview-change'));return original(target,init);}
  return original(input,init);
 };
}
export default function Preview({employeeId}:{employeeId:string}){
 const [role,setRole]=useState<'admin'|'employee'>('admin');
 const [payroll,setPayroll]=useState<{month:string;data:PayrollCardData|null}|null>(null);
 const [tick,setTick]=useState(0);
 // Layout effects run before the children's data effects, so their first request already uses the chosen account.
 useLayoutEffect(()=>{state.role=role;},[role]);
 useEffect(()=>{const on=()=>setTimeout(()=>setTick(n=>n+1),400);window.addEventListener('incentive-preview-change',on);return()=>window.removeEventListener('incentive-preview-change',on);},[]);
 useEffect(()=>{let live=true;fetch(`${DB}/payroll?employee_id=${employeeId}`).then(r=>r.json()).then(v=>{if(live)setPayroll({month:v.statement?.month??'',data:v.statement});}).catch(()=>{});return()=>{live=false;};},[tick,employeeId]);
 return <main dir="rtl" className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
  <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#10243c] p-5 text-white">
   <h1 className="text-xl font-black">معاينة المبيعات والعمولات (بيانات تجريبية)</h1>
   <div className="flex gap-2">{(['admin','employee'] as const).map(r=><button key={r} type="button" onClick={()=>setRole(r)} className={`rounded-full px-4 py-2 text-sm font-bold ${role===r?'bg-white text-[#10243c]':'border border-white/40'}`}>{r==='admin'?'حساب المدير':'حساب الموظفة'}</button>)}</div>
  </header>
  {role==='admin'?<IncentivePanel key="admin" employeeId={employeeId}/>:<EmployeeIncentives key="employee" employeeId={employeeId}/>}
  {payroll?.data&&<div className="max-w-md"><PayrollCard key={tick} initial={payroll.data} month={payroll.month} employeeId={employeeId} preview title="كشف الشهر التالي (تجريبي)"/></div>}
 </main>;
}
