import {apiError,assertMutation,workforceActor} from '@/lib/workforce/server';
import {privateResponse} from '@/lib/workforce/task-server';
import {uuid,WorkforceError} from '@/lib/workforce/validation';
import {riyadhToday,salesMonth} from '@/lib/workforce/sales';
import {validatePolicyConfig} from '@/lib/workforce/incentives';
import {incentiveCommand,incentiveView,previewPolicy} from '@/lib/workforce/incentive-server';

const employeeOf=(actor:Awaited<ReturnType<typeof workforceActor>>,value:unknown)=>uuid(actor.role==='admin'?value:actor.employee?.id);

export async function GET(request:Request){try{
 const actor=await workforceActor();const q=new URL(request.url).searchParams;
 const month=salesMonth(q.get('month')??riyadhToday().slice(0,7));
 return privateResponse(await incentiveView(actor,employeeOf(actor,q.get('employee_id')),month));
}catch(error){return apiError(error);}}

export async function POST(request:Request){try{
 await assertMutation(request);const actor=await workforceActor();const raw=await request.text();
 if(raw.length>200000)throw new WorkforceError('الطلب كبير جدًا');
 const body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))throw new WorkforceError('صيغة الطلب غير صحيحة');
 const p=body.payload;if(!p||typeof p!=='object'||Array.isArray(p))throw new WorkforceError('بيانات الإجراء غير صحيحة');
 const command=String(body.command??'');
 if(command==='preview')return privateResponse(await previewPolicy(actor,uuid(p.employee_id),salesMonth(p.month),validatePolicyConfig(p.config)));
 if(String(p.reason??'').trim().length<3)throw new WorkforceError('وضح سبب الإجراء');
 if(p.month!==undefined)p.month=salesMonth(p.month);
 return privateResponse(await incentiveCommand(actor,command,p,uuid(body.request_key)));
}catch(error){return apiError(error);}}
