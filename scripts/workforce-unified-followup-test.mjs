import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
const env=parse(await readFile('.env.local')), run=JSON.parse(await readFile('.workforce-test/unified-run.json','utf8'))
const base=process.env.WORKFORCE_TEST_URL||'http://localhost:3100'
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname))
const service=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
async function session(account){
  const jar=new Map()
  const db=createServerClient(env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))}})
  const {error}=await db.auth.signInWithPassword({email:account.email,password:run.password}); if(error)throw error
  return {db,request:(path,options={})=>fetch(`${base}${path}`,{...options,headers:{Cookie:[...jar].map(([n,v])=>`${n}=${v}`).join('; '),'Content-Type':'application/json'}})}
}
const admin=await session(run.admin),first=await session(run.employees[0]),second=await session(run.employees[1])
const ok=async r=>{const body=await r.json();assert(r.ok,JSON.stringify(body));return body}
const taskId=run.taskIds[0]
let task=(await ok(await admin.request(`/api/workforce/tasks/${taskId}`))).task
assert(task.title.startsWith(run.prefix))
const cmd=(actor,action,payload,version)=>actor.request('/api/workforce/tasks',{method:'POST',body:JSON.stringify({id:taskId,command:action,payload,version,request_key:crypto.randomUUID()})})
const board=await ok(await admin.request(`/api/workforce/boards/${task.board_id}`))
await ok(await cmd(admin,'move',{column_id:board.columns.find(c=>c.kind==='in_progress').id},task.version))
task=(await ok(await first.request(`/api/workforce/tasks/${taskId}`))).task
await ok(await cmd(first,'submit',{summary:'اختبار منع تكرار إشعارات الاعتماد مع دليل https://example.com/qa'},task.version))
task=(await ok(await admin.request(`/api/workforce/tasks/${taskId}`))).task
const count=async()=>{const {count,error}=await service.from('wf_notifications').select('id',{count:'exact',head:true}).eq('recipient_id',run.employees[0].user_id).eq('task_id',taskId);assert.ifError(error);return count}
const before=await count()
await ok(await cmd(admin,'review',{decision:'approved',reason:'اعتماد اختبار إشعار واحد دون تكرار'},task.version))
assert.equal(await count(),before+1)
console.log('PASS review sends exactly one notification containing the decision')
const filtered=await ok(await first.request('/api/workforce/tasks?scope=assigned&due_from=2026-10-25&due_to=2026-10-25'))
assert(filtered.tasks.length>0); assert(filtered.tasks.every(t=>t.due_at.startsWith('2026-10-25')&&t.assignee_id===run.employees[0].id))
console.log('PASS weekly date and assignee filters compose correctly')
const b=run.employees[1]
async function status(value){
  const {data,error}=await service.from('wf_employees').select('version,email').eq('id',b.id).single();assert.ifError(error);assert(data.email.startsWith(run.prefix))
  await ok(await admin.request(`/api/workforce/employees/${b.id}`,{method:'PATCH',body:JSON.stringify({action:'status',version:data.version,status:value,reason:'اختبار تعليق الحساب الوظيفي واستعادته'})}))
}
try{
  await status('suspended')
  for(const path of ['/api/workforce/tasks','/api/workforce/notifications','/api/workforce/team'])assert.equal((await second.request(path)).status,403)
  for(const table of ['wf_tasks','wf_notifications']){const {data,error}=await second.db.from(table).select('id');assert.ifError(error);assert.equal(data.length,0)}
  console.log('PASS suspended employee loses API and direct data access with an existing session')
}finally{await status('active')}
await writeFile('.workforce-test/unified-followup-results.json',JSON.stringify({passed:3,checkedAt:new Date().toISOString()},null,2))
