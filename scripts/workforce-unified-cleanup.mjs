// Archive only this run's QA tasks and suspend only its newly created QA staff.
// Keep history and accounts recoverable; never delete real employees or tasks.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
const env=parse(await readFile('.env.local')), run=JSON.parse(await readFile('.workforce-test/unified-run.json','utf8'))
assert(/^wf-unified-\d+$/.test(run.prefix))
const service=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const ids=run.employees.map(e=>e.id), users=run.employees.map(e=>e.user_id)
const {data:employees,error:employeeError}=await service.from('wf_employees').select('id,email,user_id').in('id',ids)
assert.ifError(employeeError);assert.equal(employees.length,2)
assert(employees.every(e=>e.email.startsWith(run.prefix+'-')&&users.includes(e.user_id)))
const {data:tasks,error}=await service.from('wf_tasks').select('id,title').eq('created_by',run.admin.id).in('assignee_id',ids)
assert.ifError(error)
assert(tasks.every(t=>t.title.startsWith(run.prefix)||t.title.startsWith('اختبار واجهة — مهمة أسبوعية ')))
const timestamp=new Date().toISOString()
if(tasks.length){
  const taskIds=tasks.map(t=>t.id)
  const archive=await service.from('wf_tasks').update({archived_at:timestamp,updated_by:run.admin.id}).in('id',taskIds).is('archived_at',null);assert.ifError(archive.error)
  const notifications=await service.from('wf_notifications').update({read_at:timestamp}).in('task_id',taskIds).is('read_at',null);assert.ifError(notifications.error)
}
const welcomes=await service.from('wf_notifications').update({read_at:timestamp}).in('recipient_id',users).is('read_at',null);assert.ifError(welcomes.error)
const suspend=await service.from('wf_employees').update({status:'suspended',status_reason:'انتهاء اختبار المهام الموحدة — حساب اختبار محفوظ للرجوع',updated_by:run.admin.id}).in('id',ids).eq('status','active');assert.ifError(suspend.error)
run.cleanedAt=timestamp;run.archivedTaskIds=tasks.map(t=>t.id)
await writeFile('.workforce-test/unified-run.json',JSON.stringify(run,null,2))
console.log(`Archived ${tasks.length} QA tasks, marked their test notifications read, suspended 2 QA employees. No deletion.`)
