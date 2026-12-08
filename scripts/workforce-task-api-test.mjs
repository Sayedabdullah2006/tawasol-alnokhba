// Real API + Supabase RLS checks, restricted to accounts created for this named QA run.
// UI evidence is recorded separately. These tests do not claim to replace browser testing.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
const env = parse(await readFile('.env.local'))
const state = JSON.parse(await readFile('.workforce-test/accounts.json', 'utf8'))
const base = process.env.WORKFORCE_TEST_URL || 'http://localhost:3100'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Test app must be local')
const report = { startedAt: new Date().toISOString(), checks: [] }
const service = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { data: employees, error: findError } = await service.from('wf_employees').select('*').like('email', `${state.prefix}-%@example.com`)
if (findError) throw findError
const a = employees.find(e => e.email === `${state.prefix}-a@example.com`)
const b = employees.find(e => e.email === `${state.prefix}-b@example.com`)
assert(a && b, 'Create two employees through the UI first')
state.accounts.a = { id: a.user_id, employeeId: a.id, email: a.email }
state.accounts.b = { id: b.user_id, employeeId: b.id, email: b.email }

async function session(account) {
  const jar = new Map()
  const db = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: values => values.forEach(({ name, value }) => jar.set(name, value)) } })
  const { error } = await db.auth.signInWithPassword({ email: account.email, password: state.password })
  if (error) throw error
  const request = (path, options = {}) => fetch(`${base}${path}`, { ...options, headers: { Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '), ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...options.headers } })
  return { db, request }
}
const admin = await session(state.accounts.admin)
const first = await session(state.accounts.a)
const second = await session(state.accounts.b)
const client = await session(state.accounts.client)
async function check(name, fn) { if (process.argv[2] && !name.includes(process.argv[2])) return; try { await fn(); report.checks.push({ name, passed: true }); console.log('PASS', name) } catch (error) { report.checks.push({ name, passed: false, error: error.message }); console.error('FAIL', name, error.message) } }

const boardId = crypto.randomUUID()
const taskId = crypto.randomUUID()
const sharedId = crypto.randomUUID()
const unassignedId = crypto.randomUUID()
const commentId = crypto.randomUUID()
const command = (account, scope, id, action, payload, version = null, key = crypto.randomUUID()) => account.request(`/api/workforce/${scope}`, { method: 'POST', body: JSON.stringify({ id, command: action, payload, version, request_key: key }) })
const ok = async response => { const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); return body }
const detail = async () => (await ok(await admin.request(`/api/workforce/tasks/${taskId}`))).task
let created = false
try {
  await check('anonymous and client task API denied', async () => {
    assert.equal((await fetch(`${base}/api/workforce/tasks`)).status, 401)
    assert.equal((await client.request('/api/workforce/tasks')).status, 403)
  })
  await check('employee cannot create a board', async () => assert.equal((await command(first, 'boards', crypto.randomUUID(), 'create', { title: 'QA forbidden' })).status, 403))
  await check('admin creates board and membership through API', async () => {
    await ok(await command(admin, 'boards', boardId, 'create', { title: `QA مهام — ${Date.now()}` })); created = true
    await ok(await command(admin, 'boards', boardId, 'members', { employee_ids: [a.id, b.id] }, 1))
    const board = await ok(await first.request(`/api/workforce/boards/${boardId}`))
    assert.equal(board.columns.length, 5); assert.equal(board.canCreate, true); assert.equal(board.canManage, false)
  })
  assert(created, 'Board fixture setup failed')
  await check('custom columns save atomically with admin ownership and preserved workflow', async () => {
    const detail = await ok(await admin.request(`/api/workforce/boards/${boardId}`))
    const columns = detail.columns.map(c => ({ id: c.id, title: c.title, kind: c.kind, archived: !!c.archived_at }))
    const custom = { id: crypto.randomUUID(), title: 'QA تدقيق داخلي', kind: 'in_progress', archived: false }
    const payload = { columns: [custom, ...columns] }
    const key = crypto.randomUUID()
    const results = await Promise.all([command(admin, 'columns', boardId, 'save', payload, detail.board.version, key), command(admin, 'columns', boardId, 'save', payload, detail.board.version, key)])
    assert.deepEqual(await ok(results[0]), await ok(results[1]))
    const saved = await ok(await first.request(`/api/workforce/boards/${boardId}`))
    assert.equal(saved.columns.length, 6); assert.equal(saved.columns[0].id, custom.id)
    assert.equal((await command(first, 'columns', boardId, 'save', payload, saved.board.version)).status, 403)
    assert.equal((await command(admin, 'columns', boardId, 'save', payload, detail.board.version)).status, 409)
    const bad = { columns: payload.columns.map(c => c.kind === 'review' ? { ...c, archived: true } : { ...c, title: 'QA partial should not save' }) }
    assert.equal((await command(admin, 'columns', boardId, 'save', bad, saved.board.version)).status, 409)
    const unchanged = await ok(await admin.request(`/api/workforce/boards/${boardId}`))
    assert.equal(unchanged.board.version, saved.board.version)
    assert(!unchanged.columns.some(c => c.title === 'QA partial should not save'))
    const { error } = await first.db.rpc('wf_columns_command', { p_actor: state.accounts.admin.id, p_id: boardId, p_version: saved.board.version, p_command: 'save', p_payload: payload, p_key: crypto.randomUUID() })
    assert(error)
  })
  await check('board membership management is admin-only and contains minimal work identities', async () => {
    const response = await ok(await admin.request(`/api/workforce/boards/${boardId}/members`))
    assert.equal(response.members.length, 2)
    assert.deepEqual(Object.keys(response.members[0].employee), ['full_name'])
    assert.equal((await first.request(`/api/workforce/boards/${boardId}/members`)).status, 403)
  })
  await check('duplicate task creation produces one record', async () => {
    const key = crypto.randomUUID(); const payload = { board_id: boardId, title: 'QA مهمة مستقلة', assignee_id: a.id }
    const responses = await Promise.all([command(admin, 'tasks', taskId, 'create', payload, null, key), command(admin, 'tasks', taskId, 'create', payload, null, key)])
    const results = await Promise.all(responses.map(ok)); assert.deepEqual(results[0], results[1])
    const { count, error } = await service.from('wf_tasks').select('id', { head: true, count: 'exact' }).eq('id', taskId)
    assert.equal(error, null); assert.equal(count, 1)
  })
  await ok(await command(admin, 'tasks', sharedId, 'create', { board_id: boardId, title: 'QA عمل مشترك', assignee_id: a.id, shared_with_board: true }))
  await ok(await command(admin, 'tasks', unassignedId, 'create', { board_id: boardId, title: 'QA عمل غير مسند' }))
  await check('board membership does not disclose private peer tasks', async () => {
    const response = await second.request(`/api/workforce/tasks?board_id=${boardId}`)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    const body = await ok(response); assert.deepEqual(body.tasks.map(t => t.id), [sharedId]); assert.equal(body.count, 1)
    assert.equal((await second.request(`/api/workforce/tasks/${taskId}`)).status, 404)
    assert.equal((await second.request(`/api/workforce/tasks/${unassignedId}`)).status, 404)
    assert.equal((await command(second, 'tasks', unassignedId, 'block', { reason: 'QA ممنوع' }, 1)).status, 403)
  })
  await check('assigned employee cannot change manager deadline', async () => assert.equal((await command(first, 'tasks', taskId, 'edit', { due_at: '2026-11-01T12:00:00Z' }, 1)).status, 403))
  await check('shared board task is readable without granting write access', async () => {
    const shared = await ok(await second.request(`/api/workforce/tasks/${sharedId}`))
    assert.equal(shared.canWork, false); assert.equal(shared.canEdit, false)
    assert.equal((await command(second, 'tasks', sharedId, 'block', { reason: 'QA تعديل ممنوع' }, 1)).status, 403)
  })
  await check('self task can be edited but cannot be reassigned to a peer', async () => {
    const ownId = crypto.randomUUID()
    await ok(await command(second, 'tasks', ownId, 'create', { board_id: boardId, title: 'QA مهمة ذاتية' }))
    await ok(await command(second, 'tasks', ownId, 'edit', { title: 'QA مهمة ذاتية معدلة' }, 1))
    assert.equal((await command(second, 'tasks', ownId, 'edit', { assignee_id: a.id }, 2)).status, 403)
    assert.equal((await first.request(`/api/workforce/tasks/${ownId}`)).status, 404)
  })
  await check('forged actor field and invalid payload rejected', async () => {
    const response = await first.request('/api/workforce/tasks', { method: 'POST', body: JSON.stringify({ id: taskId, version: 1, command: 'edit', actor_id: state.accounts.admin.id, payload: { title: 'QA forged' }, request_key: crypto.randomUUID() }) })
    assert.equal(response.status, 400)
    assert.equal((await command(admin, 'tasks', taskId, 'archive', {}, 1)).status, 400)
    assert.equal((await command(admin, 'tasks', taskId, 'edit', { due_at: 'not-a-date' }, 1)).status, 400)
  })
  await check('task watcher, participant and revocation preserve work and HR boundaries', async () => {
    const payload = {members:[{employee_id:b.id,participation:'watcher'}]}
    const key = crypto.randomUUID(); const before = await detail()
    const pair = await Promise.all([command(admin,'members',taskId,'save',payload,before.version,key),command(admin,'members',taskId,'save',payload,before.version,key)])
    assert.deepEqual(await ok(pair[0]),await ok(pair[1]))
    let mine = await ok(await second.request(`/api/workforce/tasks/${taskId}`))
    assert.equal(mine.canWork,false);assert.equal(mine.canEdit,false)
    const scoped = async (account, scope) => ok(await account.request(`/api/workforce/tasks?board_id=${boardId}&scope=${scope}`))
    assert((await scoped(second,'watcher')).tasks.some(t=>t.id===taskId))
    assert(!(await scoped(second,'executing')).tasks.some(t=>t.id===taskId))
    assert(!(await scoped(second,'participant')).tasks.some(t=>t.id===taskId))
    assert((await scoped(first,'executing')).tasks.some(t=>t.id===taskId))
    assert.equal((await second.request('/api/workforce/tasks?scope=invalid')).status,400)
    assert.equal((await admin.request('/api/workforce/tasks?scope=executing')).status,400)
    const identities = await ok(await second.request(`/api/workforce/tasks/${taskId}/members`))
    assert.equal(identities.canManage,false);assert.equal(identities.members[0].name,b.full_name)
    assert.deepEqual(Object.keys(identities.assignee).sort(),['employee_id','name'])
    assert([403,404].includes((await second.request(`/api/workforce/employees/${a.id}/compensation`)).status))
    assert.equal((await command(second,'members',taskId,'save',{members:[]},mine.task.version)).status,403)
    assert.equal((await command(second,'tasks',taskId,'block',{reason:'QA watcher forbidden'},mine.task.version)).status,403)
    assert.equal((await command(second,'comments',taskId,'create',{comment_id:crypto.randomUUID(),body:'QA watcher forbidden'})).status,403)
    assert.equal((await command(admin,'members',taskId,'save',payload,before.version)).status,409)
    await ok(await command(admin,'members',taskId,'save',{members:[{employee_id:b.id,participation:'participant'}]},mine.task.version))
    mine = await ok(await second.request(`/api/workforce/tasks/${taskId}`))
    assert.equal(mine.canWork,true);assert.equal(mine.canEdit,false)
    const execution = await scoped(second,'executing')
    assert(execution.tasks.some(t=>t.id===taskId))
    assert.equal(execution.count,execution.tasks.length)
    assert((await scoped(second,'participant')).tasks.some(t=>t.id===taskId))
    assert(!(await scoped(second,'assigned')).tasks.some(t=>t.id===taskId))
    assert(!(await scoped(second,'watcher')).tasks.some(t=>t.id===taskId))
    const list = await ok(await second.request(`/api/workforce/tasks?board_id=${boardId}`))
    assert.equal(list.tasks.find(task=>task.id===taskId).canWork,true)
    await ok(await command(second,'tasks',taskId,'block',{reason:'QA participant execution'},mine.task.version))
    await ok(await command(second,'tasks',taskId,'block',{reason:''},(await detail()).version))
    assert.equal((await command(second,'tasks',taskId,'edit',{due_at:'2026-12-01T10:00:00Z'},(await detail()).version)).status,403)
    await ok(await command(admin,'members',taskId,'save',{members:[]},(await detail()).version))
    for(const suffix of ['', '/members','/comments','/history']) assert.equal((await second.request(`/api/workforce/tasks/${taskId}${suffix}`)).status,404)
    const hidden=await second.db.from('wf_tasks').select('id').eq('id',taskId)
    assert.equal(hidden.error,null);assert.deepEqual(hidden.data,[])
    assert(!(await scoped(second,'executing')).tasks.some(t=>t.id===taskId))
    assert.equal((await command(second,'tasks',taskId,'block',{reason:'QA revoked'},(await detail()).version)).status,403)
    const {error}=await first.db.rpc('wf_members_command',{p_actor:state.accounts.admin.id,p_id:taskId,p_version:1,p_command:'save',p_payload:payload,p_key:crypto.randomUUID()})
    assert(error)
  })
  await check('concurrent writes do not overwrite each other', async () => {
    const before = await detail()
    const responses = await Promise.all(['أول', 'ثان'].map(reason => command(first, 'tasks', taskId, 'block', { reason: `QA ${reason}` }, before.version)))
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
    await ok(await command(first, 'tasks', taskId, 'block', { reason: '' }, (await detail()).version))
  })
  await check('task comments preserve authorship, history, isolation and task state', async () => {
    const taskVersion = (await detail()).version
    assert.equal((await command(first, 'comments', taskId, 'create', {comment_id:crypto.randomUUID(),body:'   '})).status,400)
    const key = crypto.randomUUID()
    const payload = { comment_id: commentId, body: 'QA تعليق الموظف الأصلي' }
    const pair = await Promise.all([command(first, 'comments', taskId, 'create', payload, null, key), command(first, 'comments', taskId, 'create', payload, null, key)])
    assert.deepEqual(await ok(pair[0]), await ok(pair[1]))
    let list = await ok(await admin.request(`/api/workforce/tasks/${taskId}/comments`))
    assert.equal(list.comments.length, 1); assert.equal(list.comments[0].canEdit, false); assert.equal(list.comments[0].canArchive, true)
    assert.equal(list.comments[0].authorName, a.full_name); assert(!('author_id' in list.comments[0]))
    assert.equal((await command(admin, 'comments', taskId, 'edit', { comment_id: commentId, body: 'QA forbidden impersonation' }, 1)).status, 403)
    assert.equal((await second.request(`/api/workforce/tasks/${taskId}/comments`)).status, 404)
    assert.equal((await command(second, 'comments', sharedId, 'create', { comment_id: crypto.randomUUID(), body: 'QA read-only cannot comment' })).status, 403)
    const edits = await Promise.all(['أول', 'ثان'].map(value => command(first, 'comments', taskId, 'edit', { comment_id: commentId, body: `QA تعديل ${value}` }, 1)))
    assert.deepEqual(edits.map(response => response.status).sort(), [200, 409])
    await ok(await command(admin, 'comments', taskId, 'archive', { comment_id: commentId, archived: true }, 2))
    assert.equal((await ok(await first.request(`/api/workforce/tasks/${taskId}/comments`))).count, 0)
    assert.equal((await ok(await first.request(`/api/workforce/tasks/${taskId}/comments?archived=true`))).count, 1)
    await ok(await command(first, 'comments', taskId, 'archive', { comment_id: commentId, archived: false }, 3))
    const history = await ok(await first.request(`/api/workforce/tasks/${taskId}/comments?comment_id=${commentId}`))
    assert.deepEqual(history.revisions.map(row => row.version), [4,3,2,1])
    assert.equal(history.revisions[3].body, payload.body)
    assert.equal((await second.request(`/api/workforce/tasks/${taskId}/comments?comment_id=${commentId}`)).status, 404)
    assert.equal((await first.request(`/api/workforce/tasks/${sharedId}/comments?comment_id=${commentId}`)).status, 404)
    const hidden = await second.db.from('wf_task_comment_revisions').select('comment_id').eq('comment_id', commentId)
    assert.equal(hidden.error, null); assert.deepEqual(hidden.data, [])
    const denied = await first.db.from('wf_task_comment_revisions').update({body:'QA forbidden'}).eq('comment_id', commentId)
    assert(denied.error)
    assert.equal((await detail()).version, taskVersion)
  })
  await check('comments cross page boundary without duplicates and search safely', async () => {
    const ids = Array.from({length:21}, () => crypto.randomUUID())
    await Promise.all(ids.map((id,index) => command(admin, 'comments', taskId, 'create', {comment_id:id,body:`QA pagination note ${index}`} ).then(ok)))
    const firstPage = await ok(await first.request(`/api/workforce/tasks/${taskId}/comments`))
    const nextPage = await ok(await first.request(`/api/workforce/tasks/${taskId}/comments?page=2`))
    assert.equal(firstPage.count,22); assert.equal(firstPage.comments.length,20); assert.equal(nextPage.comments.length,2)
    const returned = [...firstPage.comments,...nextPage.comments].map(comment=>comment.id)
    assert.equal(new Set(returned).size,22)
    assert.deepEqual([...returned].sort(),[...ids,commentId].sort())
    assert.equal((await ok(await first.request(`/api/workforce/tasks/${taskId}/comments?q=pagination`))).count,21)
    assert.equal((await ok(await first.request(`/api/workforce/tasks/${taskId}/comments?page=999`))).comments.length,0)
    assert.equal((await first.request(`/api/workforce/tasks/${taskId}/comments?page=-1`)).status,400)
    const {error} = await first.db.rpc('wf_comments_command',{p_actor:state.accounts.admin.id,p_id:taskId,p_version:1,p_command:'edit',p_payload:{comment_id:commentId,body:'QA forbidden'},p_key:crypto.randomUUID()})
    assert(error)
  })
  await check('checklist enforces assigner ownership, completion gate and stable retries', async () => {
    const item = crypto.randomUUID()
    const key = crypto.randomUUID()
    const payload = { item_id: item, title: 'QA تحقق من اكتمال التقرير', required: true }
    const version = (await detail()).version
    const responses = await Promise.all([command(admin, 'checklist', taskId, 'add', payload, version, key), command(admin, 'checklist', taskId, 'add', payload, version, key)])
    assert.deepEqual(await ok(responses[0]), await ok(responses[1]))
    const details = await ok(await first.request(`/api/workforce/tasks/${taskId}`))
    assert.equal(details.checklist.length, 1); assert.equal(details.checklist[0].completed, false)
    assert.equal((await command(first, 'checklist', taskId, 'edit', payload, details.task.version)).status, 403)
    assert.equal((await command(second, 'checklist', taskId, 'toggle', { item_id: item, completed: true }, details.task.version)).status, 403)
    assert.equal((await command(first, 'tasks', taskId, 'submit', { summary: 'QA incomplete' }, details.task.version)).status, 409)
    await ok(await command(first, 'checklist', taskId, 'toggle', { item_id: item, completed: true }, details.task.version))
    await ok(await command(admin, 'checklist', taskId, 'edit', { ...payload, title: 'QA تحقق بعد تعديل الشرط' }, (await detail()).version))
    assert.equal((await ok(await first.request(`/api/workforce/tasks/${taskId}`))).checklist[0].completed, false)
    await ok(await command(first, 'checklist', taskId, 'toggle', { item_id: item, completed: true }, (await detail()).version))
    const { error } = await first.db.rpc('wf_checklist_command', { p_actor: state.accounts.admin.id, p_id: taskId, p_version: 1, p_command: 'remove', p_payload: { item_id: item }, p_key: crypto.randomUUID() })
    assert(error)
  })
  await check('submit, return, resubmit and approve persist correctly', async () => {
    await ok(await command(first, 'tasks', taskId, 'submit', { summary: 'QA تسليم أول للاختبار' }, (await detail()).version))
    assert.equal((await command(first, 'tasks', taskId, 'review', { decision: 'approved', reason: 'QA اعتماد ذاتي ممنوع' }, (await detail()).version)).status, 403)
    await ok(await command(admin, 'tasks', taskId, 'review', { decision: 'changes', reason: 'QA استكمل التفاصيل' }, (await detail()).version))
    assert.equal((await detail()).column.kind, 'changes')
    await ok(await command(first, 'tasks', taskId, 'submit', { summary: 'QA تسليم بعد التعديل' }, (await detail()).version))
    await ok(await command(admin, 'tasks', taskId, 'review', { decision: 'approved', reason: 'QA تحقق معيار الإنجاز' }, (await detail()).version))
    const current = (await ok(await first.request(`/api/workforce/tasks/${taskId}`))).task
    assert.equal(current.column.kind, 'done'); assert(current.completed_at)
    const details = await ok(await first.request(`/api/workforce/tasks/${taskId}`))
    assert.equal(details.latestSubmission.status, 'approved')
    assert.equal(details.latestSubmission.decision_reason, 'QA تحقق معيار الإنجاز')
    assert.equal(details.assigneeName, a.full_name)
    assert.equal('salary' in details, false)
  })
  await check('history retains both decisions with private task isolation', async () => {
    const history = await ok(await first.request(`/api/workforce/tasks/${taskId}/history?kind=submissions`))
    assert.equal(history.count, 2)
    assert.deepEqual(history.submissions.map(s => s.status), ['approved', 'changes'])
    assert.equal(history.submissions[1].decision_reason, 'QA استكمل التفاصيل')
    const events = await ok(await first.request(`/api/workforce/tasks/${taskId}/history`))
    assert(events.events.length > 0)
    assert(events.events.every(e => typeof e.actorName === 'string' && !('actor_id' in e)))
    assert.equal((await second.request(`/api/workforce/tasks/${taskId}/history`)).status, 404)
    assert.equal((await second.request(`/api/workforce/tasks/${taskId}/history?kind=submissions`)).status, 404)
    assert.equal((await first.request(`/api/workforce/tasks/${taskId}/history?page=-1`)).status, 400)
    assert.equal((await first.request(`/api/workforce/tasks/${taskId}/history?kind=secret`)).status, 400)
    assert.equal((await ok(await first.request(`/api/workforce/tasks/${taskId}/history?page=999`))).events.length, 0)
  })
  await check('filters, invalid page and empty later page', async () => {
    const body = await ok(await first.request(`/api/workforce/tasks?board_id=${boardId}&state=done&sort=title&q=${encodeURIComponent('مهمة')}`))
    assert.equal(body.count, 1); assert.equal(body.tasks[0].id, taskId)
    assert.equal((await first.request('/api/workforce/tasks?page=-1')).status, 400)
    assert.deepEqual((await ok(await first.request(`/api/workforce/tasks?board_id=${boardId}&page=999`))).tasks, [])
  })
  await check('direct RPC remains unavailable to employee token', async () => {
    const { error } = await first.db.rpc('wf_task_command', { p_actor: state.accounts.admin.id, p_id: taskId, p_version: 1, p_command: 'edit', p_payload: { title: 'QA forbidden' }, p_key: crypto.randomUUID() })
    assert(error)
  })
} finally {
  if (created) {
    const board = await ok(await admin.request(`/api/workforce/boards/${boardId}`))
    await ok(await command(admin, 'boards', boardId, 'archive', { archived: true }, board.board.version))
    await check('archived board leaves daily list but keeps explicit history', async () => {
      const daily = await ok(await first.request('/api/workforce/tasks?q=QA'))
      assert(!daily.tasks.some(t => [taskId, sharedId, unassignedId].includes(t.id)))
      const history = await ok(await first.request(`/api/workforce/tasks?board_id=${boardId}`))
      assert.equal(history.count, 2)
    })
  }
  report.finishedAt = new Date().toISOString()
  report.fixture = { boardId, taskId, sharedId, unassignedId, archived: created }
  await writeFile('.workforce-test/task-api-results.json', JSON.stringify(report, null, 2))
}
console.log(`${report.checks.filter(c => c.passed).length}/${report.checks.length} passed`)
if (report.checks.some(c => !c.passed)) process.exitCode = 1
