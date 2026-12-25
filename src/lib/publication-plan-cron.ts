import { NextResponse } from 'next/server'
import { preparePublicationDay,syncEditorialSources } from './publication-plans'
import { createServiceRoleClient } from './supabase-server'
import { cronAuthorized } from './cron-auth'

export async function runPublicationCron(req:Request,task:string){
  if(!cronAuthorized(req))return NextResponse.json({error:'غير مصرح'},{status:401})
  try{
    if(task==='sync')return NextResponse.json({success:true,...await syncEditorialSources()})
    if(task==='rollover'){const db=await createServiceRoleClient();const {data,error}=await db.rpc('editorial_close_expired_plans');if(error)throw error;return NextResponse.json({success:true,archived:data})}
    // Retired morning triggers cannot generate free-form posts outside the plan's preparation window.
    const hhmm=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date())
    if(hhmm<'08:00'||hhmm>'23:00')return NextResponse.json({success:true,skipped:true,reason:'outside_plan_preparation_window'})
    return NextResponse.json(await preparePublicationDay())
  }catch(error){return NextResponse.json({success:false,error:error instanceof Error?error.message:'تعذرت معالجة الخطة'},{status:500})}
}
