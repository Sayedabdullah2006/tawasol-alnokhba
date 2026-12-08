// Named QA-only work for browser verification; cleanup archives it with its history.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {parse} from 'dotenv'
import {createClient} from '@supabase/supabase-js'
const env=parse(await readFile('.env.local')),state=JSON.parse(await readFile('.workforce-test/accounts.json','utf8'))
const service=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
if(process.argv.includes('--cleanup')){
  const fixture=JSON.parse(await readFile('.workforce-test/dashboard-ui.json','utf8'))
  assert(/^QA Dashboard UI \d+$/.test(fixture.label))
  const tasks=await service.from('wf_tasks').select('id').eq('client_name',fixture.label).eq('created_by',state.accounts.admin.id);assert.ifError(tasks.error)
  if(tasks.data.length){
    const ids=tasks.data.map(t=>t.id),now=new Date().toISOString()
    const archive=await service.from('wf_tasks').update({archived_at:now,updated_by:state.accounts.admin.id}).in('id',ids);assert.ifError(archive.error)
    const notifications=await service.from('wf_notifications').update({read_at:now}).in('task_id',ids);assert.ifError(notifications.error)
  }
  console.log(`Archived ${tasks.data.length} dashboard UI QA tasks`)
}else{
  const {data:staff,error}=await service.from('wf_employees').select('id,user_id,email').in('email',[state.accounts.a.email,state.accounts.b.email]);assert.ifError(error);assert.equal(staff.length,2)
  const a=staff.find(e=>e.email===state.accounts.a.email),b=staff.find(e=>e.email===state.accounts.b.email)
  const fixture={label:`QA Dashboard UI ${Date.now()}`,a,b,tasks:[]}
  async function command(id,actor,cmd,payload,version=null){const {data,error}=await service.rpc('wf_task_command',{p_actor:actor,p_id:id,p_version:version,p_command:cmd,p_payload:payload,p_key:crypto.randomUUID()});if(error)throw error;return data}
  for(const [owner,title,due]of [[a,'متابعة التسليم المتأخر','2020-01-01T16:00:00+03:00'],[a,'إعداد خطة العميل','2030-10-25T16:00:00+03:00'],[b,'تقرير جاهز للاعتماد','2030-10-25T16:00:00+03:00']]){
    const id=crypto.randomUUID();await command(id,state.accounts.admin.id,'create',{title:`اختبار داشبورد — ${title}`,client_name:fixture.label,assignee_id:owner.id,due_at:due,requires_approval:true,completion_criteria:'تقرير موثق مع رابط العمل النهائي'})
    if(owner===b)await command(id,b.user_id,'submit',{summary:'تقرير اختبار الواجهة جاهز للمراجعة: https://example.com/qa-dashboard'},1)
    fixture.tasks.push(id)
  }
  await writeFile('.workforce-test/dashboard-ui.json',JSON.stringify(fixture,null,2))
  console.log('Dashboard browser fixtures ready')
}
