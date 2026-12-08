import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {parse} from 'dotenv'
import {createServerClient} from '@supabase/ssr'
const env=parse(await readFile('.env.local'))
const qa=JSON.parse(await readFile('.workforce-test/accounts.json','utf8'))
const base='http://localhost:3100'
async function session(email){
  const jar=new Map()
  const db=createServerClient(env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))}})
  const {error}=await db.auth.signInWithPassword({email,password:qa.password});assert.equal(error,null)
  return {db,request:(path,options={})=>fetch(base+path,{...options,headers:{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; '),'Content-Type':'application/json'}})}
}
const [admin,a,b]=await Promise.all(['admin','a','b'].map(s=>session(`${qa.prefix}-${s}@example.com`)))
const my=await a.db.from('wf_employees').select('id').eq('user_id',qa.accounts.a.id).single();assert.equal(my.error,null)
const peer=await b.db.from('wf_employees').select('id').eq('user_id',qa.accounts.b.id).single();assert.equal(peer.error,null)
const board=crypto.randomUUID(),task=crypto.randomUUID(),entry=crypto.randomUUID(),other=crypto.randomUUID()
const command=(who,scope,id,cmd,payload,version=null,key=crypto.randomUUID())=>who.request(`/api/workforce/${scope}`,{method:'POST',body:JSON.stringify({id,command:cmd,payload,version,request_key:key})})
const ok=async r=>{const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));return body}
const read=(who=a,suffix='')=>who.request(`/api/workforce/tasks/${task}/time${suffix}`).then(ok)
const report={startedAt:new Date().toISOString(),checks:[]}
async function check(name,fn){try{await fn();report.checks.push({name,passed:true});console.log('PASS',name)}catch(e){report.checks.push({name,passed:false,error:e.message});console.error('FAIL',name,e.message)}}
// Unique past periods per run; archived entries do not reserve time.
const start=new Date(Date.now()-10*86400000);start.setUTCSeconds(0,0)
const payload={entry_id:entry,starts_at:start.toISOString(),ends_at:new Date(+start+3600000).toISOString(),note:'QA وقت عمل اختباري'}
let created=false
try{
  await ok(await command(admin,'boards',board,'create',{title:`QA سجل الوقت ${Date.now()}`}));created=true
  await ok(await command(admin,'tasks',task,'create',{board_id:board,title:'QA اختبار وقت التنفيذ',assignee_id:my.data.id}))
  await check('idempotent concurrent creation and exact aggregate',async()=>{
    const key=crypto.randomUUID();const replies=await Promise.all([command(a,'time',task,'create',payload,null,key),command(a,'time',task,'create',payload,null,key)]);assert.deepEqual(await ok(replies[0]),await ok(replies[1]));const result=await read();assert.equal(result.count,1);assert.equal(result.summary.seconds,3600)
  })
  await check('overlap, future period and stale edits rejected',async()=>{
    assert.equal((await command(a,'time',task,'create',{...payload,entry_id:other})).status,409)
    assert.equal((await command(a,'time',task,'edit',{...payload,reason:'QA تصحيح'},8)).status,409)
    assert.equal((await command(a,'time',task,'edit',{...payload,ends_at:'2099-09-16T07:00:00Z',reason:'QA مستقبل'},1)).status,400)
  })
  await check('peer participant cannot read or change personal time or summary',async()=>{
    const detail=await ok(await admin.request(`/api/workforce/tasks/${task}`));await ok(await command(admin,'members',task,'save',{members:[{employee_id:peer.data.id,participation:'participant'}]},detail.task.version))
    const result=await read(b);assert.equal(result.count,0);assert.equal(result.summary.seconds,0);assert.equal(result.canRecord,true)
    assert.equal((await b.request(`/api/workforce/tasks/${task}/time?entry_id=${entry}`)).status,404)
    assert.equal((await command(b,'time',task,'edit',{...payload,reason:'QA ممنوع'},1)).status,403)
    const rows=await b.db.from('wf_task_time_entries').select('id').eq('id',entry);assert.deepEqual(rows.data,[])
    const history=await b.db.from('wf_task_time_revisions').select('entry_id').eq('entry_id',entry);assert.deepEqual(history.data,[])
    const rpc=await b.db.rpc('wf_time_command',{p_actor:qa.accounts.admin.id,p_id:task,p_version:1,p_command:'archive',p_payload:{entry_id:entry,archived:true,reason:'QA forbidden'},p_key:crypto.randomUUID()});assert(rpc.error)
  })
  await check('owner correction, admin archive and restore preserve versions and total',async()=>{
    assert.equal((await command(admin,'time',task,'edit',{...payload,reason:'QA ممنوع'},1)).status,403)
    await ok(await command(a,'time',task,'edit',{...payload,ends_at:new Date(+start+5400000).toISOString(),reason:'QA إضافة وقت التحقق'},1));assert.equal((await read(admin)).summary.seconds,5400)
    await ok(await command(admin,'time',task,'archive',{entry_id:entry,archived:true,reason:'QA اختبار الأرشفة'},2));assert.equal((await read()).summary.seconds,0)
    await ok(await command(admin,'time',task,'archive',{entry_id:entry,archived:false,reason:'QA اختبار الاستعادة'},3));assert.equal((await read()).summary.seconds,5400)
    const history=await read(a,`?entry_id=${entry}`);assert.equal(history.count,4);assert.deepEqual(history.revisions.map(x=>x.version),[4,3,2,1])
  })
  await check('concurrent overlapping periods across tasks serialize',async()=>{
    const secondTask=crypto.randomUUID();await ok(await command(admin,'tasks',secondTask,'create',{board_id:board,title:'QA وقت مهمة أخرى',assignee_id:my.data.id}))
    const next={...payload,starts_at:new Date(+start+7200000).toISOString(),ends_at:new Date(+start+9000000).toISOString()}
    const ids=[crypto.randomUUID(),crypto.randomUUID()]
    const responses=await Promise.all([command(a,'time',task,'create',{...next,entry_id:ids[0]}),command(a,'time',secondTask,'create',{...next,entry_id:ids[1]})]);assert.deepEqual(responses.map(x=>x.status).sort(),[200,409])
    const index=responses.findIndex(x=>x.status===200);await ok(await command(admin,'time',index===0?task:secondTask,'archive',{entry_id:ids[index],archived:true,reason:'QA تنظيف الفترة'},1))
  })
}finally{
  if(created){
    const remaining=await read(admin)
    for(const row of remaining.entries) await ok(await command(admin,'time',task,'archive',{entry_id:row.id,archived:true,reason:'QA إنهاء تجربة الوقت'},row.version))
    const boardData=await ok(await admin.request(`/api/workforce/boards/${board}`));await ok(await command(admin,'boards',board,'archive',{archived:true},boardData.board.version))
    await check('archived board freezes time and out-of-range pages are empty',async()=>{
      assert.equal((await command(a,'time',task,'create',{...payload,entry_id:crypto.randomUUID()})).status,409)
      assert.deepEqual((await read(a,'?page=999')).entries,[])
      assert.equal((await a.request(`/api/workforce/tasks/${task}/time?page=0`)).status,400)
    })
  }
  report.finishedAt=new Date().toISOString();report.fixture={board,task,entry};await writeFile('.workforce-test/time-api-results.json',JSON.stringify(report,null,2))
}
console.log(`${report.checks.filter(x=>x.passed).length}/${report.checks.length} passed`)
if(report.checks.some(x=>!x.passed))process.exitCode=1
