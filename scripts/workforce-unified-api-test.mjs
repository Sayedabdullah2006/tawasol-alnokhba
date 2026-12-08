// Integration checks against the local app and isolated QA accounts only.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
const env = parse(await readFile('.env.local'))
const state = JSON.parse(await readFile('.workforce-test/accounts.json', 'utf8'))
const base = process.env.WORKFORCE_TEST_URL || 'http://localhost:3100'
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname))
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const prefix = `wf-unified-${Date.now()}`
const report = { checks: [] }
async function session(account) {
  const jar = new Map()
  const db = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { getAll: () => [...jar].map(([name,value]) => ({name,value})), setAll: values => values.forEach(({name,value}) => jar.set(name,value)) } })
  const { error } = await db.auth.signInWithPassword({ email: account.email, password: state.password }); if (error) throw error
  return { db, request: (path,options={}) => fetch(`${base}${path}`,{...options,headers:{Cookie:[...jar].map(([n,v])=>`${n}=${v}`).join('; '),'Content-Type':'application/json',...options.headers}}) }
}
const admin = await session(state.accounts.admin), client = await session(state.accounts.client)
const ok = async response => { const body=await response.json(); assert(response.ok, `${response.status}: ${JSON.stringify(body)}`); return body }
const command = (account,scope,id,action,payload,version=null,key=crypto.randomUUID()) => account.request(`/api/workforce/${scope}`,{method:'POST',body:JSON.stringify({id,command:action,payload,version,request_key:key})})
const check = async (name,fn) => { await fn(); report.checks.push(name); console.log('PASS',name) }
const employees = []
for (const [index,label] of ['أ','ب'].entries()) {
  const id=crypto.randomUUID(), email=`${prefix}-${index}@example.com`
  const body={request_key:id,email,password:state.password,full_name:`اختبار الفريق ${label}`,contract_type:'full_time',start_date:'2026-10-18',job_title:'اختبار مهام الفريق'}
  await ok(await admin.request('/api/workforce/employees',{method:'POST',body:JSON.stringify(body)}))
  assert.equal((await ok(await admin.request('/api/workforce/employees',{method:'POST',body:JSON.stringify(body)}))).id,id)
  const {data,error}=await service.from('wf_employees').select('id,user_id,email').eq('id',id).single(); if(error) throw error
  employees.push(data)
}
const [a,b]=employees, first=await session(a), second=await session(b)
const testState={prefix,employees,taskIds:[],password:state.password,admin:state.accounts.admin}
await writeFile('.workforce-test/unified-run.json',JSON.stringify(testState,null,2))
try {
  await check('employee creation is retry-safe and welcomes each new employee once',async()=>{
    const result=await ok(await first.request('/api/workforce/notifications'))
    assert.equal(result.notifications.filter(n=>n.kind==='welcome').length,1)
    assert(result.notifications[0].body.includes('اختبار الفريق أ'))
    assert.equal((await client.request('/api/workforce/notifications')).status,403)
    assert.equal((await fetch(`${base}/api/workforce/notifications`)).status,401)
  })
  const task=crypto.randomUUID(); testState.taskIds.push(task)
  let current
  await check('admin assigns a task for an arbitrary client without creating a board',async()=>{
    await ok(await command(admin,'tasks',task,'create',{title:`${prefix} تسليم يومي`,client_name:'عميل إضافي للاختبار',completion_criteria:'رابط العمل النهائي مع ملخص النتيجة',assignee_id:a.id,requires_approval:true,due_at:'2026-10-22T16:00:00+03:00'}))
    current=(await ok(await first.request(`/api/workforce/tasks/${task}`))).task
    assert.equal(current.client_name,'عميل إضافي للاختبار')
    assert.equal((await ok(await second.request(`/api/workforce/tasks/${task}`))).canWork,false)
    assert.equal((await ok(await first.request(`/api/workforce/tasks/${task}`))).canWork,true)
    assert.equal((await ok(await second.request(`/api/workforce/tasks?client_name=${encodeURIComponent(current.client_name)}`))).tasks[0].id,task)
  })
  const item=crypto.randomUUID()
  await ok(await command(admin,'checklist',task,'add',{item_id:item,title:'إرفاق دليل التسليم',required:true},current.version))
  current=(await ok(await first.request(`/api/workforce/tasks/${task}`))).task
  await check('even a legacy participant cannot act on another employee task',async()=>{
    await ok(await command(admin,'members',task,'save',{members:[{employee_id:b.id,participation:'participant'}]},current.version))
    current=(await ok(await first.request(`/api/workforce/tasks/${task}`))).task
    const board=await ok(await first.request(`/api/workforce/boards/${current.board_id}`))
    for(const [scope,action,payload] of [
      ['tasks','move',{column_id:board.columns.find(c=>c.kind==='in_progress').id}],
      ['tasks','block',{reason:'لا يحق للزميلة التعديل'}],
      ['tasks','submit',{summary:'تسليم غير مصرح'}],
      ['tasks','edit',{title:'تعديل غير مصرح'}],
      ['tasks','archive',{archived:true}],
      ['checklist','toggle',{item_id:item,completed:true}],
      ['comments','create',{comment_id:crypto.randomUUID(),body:'تعليق غير مصرح'}],
      ['time','create',{entry_id:crypto.randomUUID(),starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()-1800000).toISOString(),note:'وقت غير مصرح'}],
    ]) assert.equal((await command(second,scope,task,action,payload,current.version)).status,403,`${scope}:${action}`)
    assert.equal((await ok(await second.request(`/api/workforce/tasks/${task}/comments`))).canComment,false)
    assert.equal((await ok(await second.request(`/api/workforce/tasks/${task}/time`))).canRecord,false)
    const {error}=await second.db.from('wf_tasks').update({title:'forbidden'}).eq('id',task); assert(error)
  })
  await check('required checklist blocks submission, owner completes and submits',async()=>{
    assert.equal((await command(first,'tasks',task,'submit',{summary:'تسليم قبل المتطلبات'},current.version)).status,409)
    await ok(await command(first,'checklist',task,'toggle',{item_id:item,completed:true},current.version))
    current=(await ok(await first.request(`/api/workforce/tasks/${task}`))).task
    await ok(await command(first,'comments',task,'create',{comment_id:crypto.randomUUID(),body:'تم تجهيز العمل والمصدر للمراجعة'},current.version))
    const key=crypto.randomUUID(), payload={summary:'تم العمل: https://example.com/qa-delivery مع توثيق النتيجة'}
    await ok(await command(first,'tasks',task,'submit',payload,current.version,key))
    await ok(await command(first,'tasks',task,'submit',payload,current.version,key))
    current=(await ok(await first.request(`/api/workforce/tasks/${task}`))).task
    assert.equal(current.column.kind,'review')
    assert.equal((await command(first,'tasks',task,'review',{decision:'approved',reason:'قرار غير مصرح'},current.version)).status,403)
  })
  await check('admin requests changes, employee resubmits, admin approves and both see decision',async()=>{
    await ok(await command(admin,'tasks',task,'review',{decision:'changes',reason:'أضيفي توثيق المصدر النهائي'},current.version))
    let detail=await ok(await first.request(`/api/workforce/tasks/${task}`)); assert.equal(detail.task.column.kind,'changes'); assert.equal(detail.latestSubmission.decision_reason,'أضيفي توثيق المصدر النهائي')
    await ok(await command(first,'tasks',task,'submit',{summary:'أضيف المصدر النهائي: https://example.com/source'},detail.task.version))
    detail=await ok(await admin.request(`/api/workforce/tasks/${task}`))
    await ok(await command(admin,'tasks',task,'review',{decision:'approved',reason:'تمت مراجعة التسليم واعتماده'},detail.task.version))
    detail=await ok(await first.request(`/api/workforce/tasks/${task}`)); assert.equal(detail.task.column.kind,'done'); assert.equal(detail.latestSubmission.status,'approved')
    const ownerNotifications=await ok(await first.request('/api/workforce/notifications'))
    for(const kind of ['assigned','changes','approved']) assert(ownerNotifications.notifications.some(n=>n.kind===kind),kind)
    const adminNotifications=await ok(await admin.request('/api/workforce/notifications'))
    assert(adminNotifications.notifications.some(n=>n.kind==='submitted'))
  })
  await check('notifications are recipient-only and another employee cannot mark them read',async()=>{
    const own=await ok(await first.request('/api/workforce/notifications')), welcome=own.notifications.find(n=>n.kind==='welcome')
    await ok(await second.request('/api/workforce/notifications',{method:'POST',body:JSON.stringify({id:welcome.id})}))
    assert.equal((await ok(await first.request('/api/workforce/notifications'))).notifications.find(n=>n.id===welcome.id).read_at,null)
    const {data,error}=await second.db.from('wf_notifications').select('id').eq('id',welcome.id); assert.ifError(error); assert.equal(data.length,0)
    await ok(await first.request('/api/workforce/notifications',{method:'POST',body:JSON.stringify({id:welcome.id})}))
    assert((await ok(await first.request('/api/workforce/notifications'))).notifications.find(n=>n.id===welcome.id).read_at)
  })
  const batchKey=crypto.randomUUID(), batchIds=[crypto.randomUUID(),crypto.randomUUID()]
  const batch={request_key:batchKey,tasks:batchIds.map((id,index)=>({id,title:`${prefix} خطة ${index}`,client_name:index?'تطوير الشركة':'بلاتفورم',completion_criteria:'تقرير موثق ورابط التسليم',assignee_id:employees[index].id,due_at:'2026-10-25T16:00:00+03:00',requires_approval:true}))}
  await check('weekly plan is atomic, repeat-safe and admin-only',async()=>{
    const send=(actor,body)=>actor.request('/api/workforce/weekly-plan',{method:'POST',body:JSON.stringify(body)})
    assert.equal((await send(first,batch)).status,403)
    const invalid={request_key:crypto.randomUUID(),tasks:[{...batch.tasks[0],id:crypto.randomUUID()},{...batch.tasks[1],id:crypto.randomUUID(),assignee_id:crypto.randomUUID()}]}
    assert(!(await send(admin,invalid)).ok)
    const {data,error}=await service.from('wf_tasks').select('id').in('id',invalid.tasks.map(t=>t.id)); assert.ifError(error); assert.equal(data.length,0)
    const results=await Promise.all([send(admin,batch),send(admin,batch)])
    const one=await ok(results[0]),two=await ok(results[1]); assert.deepEqual(one,two); assert.equal(one.count,2)
    testState.taskIds.push(...batchIds)
    const assigned=await ok(await second.request('/api/workforce/tasks?scope=assigned'))
    assert(assigned.tasks.some(t=>t.id===batchIds[1])); assert(!assigned.tasks.some(t=>t.id===batchIds[0]))
  })
  await check('employee dashboard and admin pages render, HR data stays private',async()=>{
    for(const path of ['/employee','/employee/work/tasks','/employee/notifications/inbox']) assert.equal((await first.request(path)).status,200,path)
    for(const path of ['/admin/workforce','/admin/workforce/tasks','/admin/workforce/notifications']) assert.equal((await admin.request(path)).status,200,path)
    assert.equal((await second.request(`/api/workforce/employees/${a.id}`)).status,404)
    const directory=await ok(await second.request('/api/workforce/team')); assert(directory.employees.every(e=>Object.keys(e).sort().join(',')==='full_name,id'))
    assert.equal((await client.request('/api/workforce/team')).status,403)
  })
  console.log(`PASS ${report.checks.length} integration groups`)
} finally {
  await writeFile('.workforce-test/unified-run.json',JSON.stringify(testState,null,2))
  await writeFile('.workforce-test/unified-results.json',JSON.stringify(report,null,2))
}
