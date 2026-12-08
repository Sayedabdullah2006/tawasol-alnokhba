// Read-only pagination verification against the QA fixture from the latest API run.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
const env = parse(await readFile('.env.local'))
const accounts = JSON.parse(await readFile('.workforce-test/accounts.json', 'utf8'))
const run = JSON.parse(await readFile('.workforce-test/task-api-results.json', 'utf8'))
const base = process.env.WORKFORCE_TEST_URL || 'http://localhost:3100'
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname))
assert(run.checks.every(check => check.passed) && run.fixture.archived)
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const task = await service.from('wf_tasks').select('id,title').eq('id',run.fixture.taskId).eq('board_id',run.fixture.boardId).like('title','QA %').single()
assert.equal(task.error,null)
const jar = new Map()
const db = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:values=>values.forEach(({name,value})=>jar.set(name,value))}})
const login = await db.auth.signInWithPassword({email:`${accounts.prefix}-a@example.com`,password:accounts.password})
assert.equal(login.error,null)
const getPage = async page => {
  const response = await fetch(`${base}/api/workforce/tasks/${task.data.id}/history?page=${page}`,{headers:{Cookie:[...jar].map(([name,value])=>`${name}=${value}`).join('; ')}})
  assert.equal(response.status,200)
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  return response.json()
}
const first = await getPage(1)
assert(first.count>20 && first.count<500)
const ids=first.events.map(event=>event.id)
for(let page=2;page<=Math.ceil(first.count/20);page++) ids.push(...(await getPage(page)).events.map(event=>event.id))
assert.equal(ids.length,first.count)
assert.equal(new Set(ids).size,ids.length)
const authoritative=await service.from('wf_task_events').select('id').eq('task_id',task.data.id).order('id',{ascending:false})
assert.equal(authoritative.error,null)
assert.deepEqual(ids,authoritative.data.map(row=>row.id))
const result={passed:true,events:ids.length,pages:Math.ceil(ids.length/20),checkedAt:new Date().toISOString()}
await writeFile('.workforce-test/task-history-results.json',JSON.stringify(result,null,2))
console.log(JSON.stringify(result))
