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
await writeFile('.workforce-test/accounts.json', JSON.stringify(state, null, 2))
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
await check('anonymous API denied', async () => assert.equal((await fetch(`${base}/api/workforce/employees`)).status, 401))
await check('client API denied', async () => assert.equal((await client.request('/api/workforce/employees')).status, 403))
await check('employee admin listing denied', async () => assert.equal((await first.request('/api/workforce/employees')).status, 403))
await check('employee own API record available without admin notes', async () => { const response = await first.request(`/api/workforce/employees/${a.id}`); assert.equal(response.status, 200); const data = await response.json(); assert.equal(data.employee.id, a.id); assert.equal('notes' in data, false); assert.equal('events' in data, false) })
await check('employee peer API denied', async () => assert.equal((await first.request(`/api/workforce/employees/${b.id}`)).status, 404))
await check('employee A sees only own DB row', async () => { const { data, error } = await first.db.from('wf_employees').select('id'); assert.equal(error, null); assert.deepEqual(data.map(x => x.id), [a.id]) })
await check('employee B sees only own DB row', async () => { const { data, error } = await second.db.from('wf_employees').select('id'); assert.equal(error, null); assert.deepEqual(data.map(x => x.id), [b.id]) })
await check('employee cannot read admin notes directly', async () => { const { data, error } = await first.db.from('wf_employee_admin_notes').select('*'); assert.equal(error, null); assert.deepEqual(data, []) })
await check('employee cannot write table directly', async () => { const { error } = await first.db.from('wf_employees').update({ status: 'ended', status_reason: 'forbidden QA attempt' }).eq('id', a.id); assert(error) })
await check('employee cannot promote own profile role', async () => { const { error } = await first.db.from('profiles').update({ role: 'admin' }).eq('id', a.user_id); if (!error) await service.from('profiles').update({ role: 'employee' }).eq('id', a.user_id); assert(error); const { data } = await service.from('profiles').select('role').eq('id', a.user_id).single(); assert.equal(data.role, 'employee') })
await check('client cannot promote own profile role', async () => { const { error } = await client.db.from('profiles').update({ role: 'admin' }).eq('id', state.accounts.client.id); if (!error) await service.from('profiles').update({ role: 'client' }).eq('id', state.accounts.client.id); assert(error) })
await check('employee cannot invoke privileged decision RPC', async () => { const { error } = await first.db.rpc('wf_decide_profile_change', { p_id: crypto.randomUUID(), p_actor: state.accounts.admin.id, p_decision: 'approved', p_reason: 'attempted forged actor' }); assert(error) })
await check('cross-origin write rejected', async () => assert.equal((await admin.request('/api/workforce/departments', { method: 'POST', headers: { Origin: 'https://untrusted.example' }, body: JSON.stringify({ name: 'must-not-be-created' }) })).status, 403))
await check('employee cannot change job or compensation fields', async () => assert.equal((await first.request(`/api/workforce/employees/${a.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'profile', version: a.version, phone: '', city: '', job_title: 'forbidden', salary: 1 }) })).status, 403))
await check('concurrent self updates: one succeeds and one conflicts', async () => {
  const before = (await (await first.request(`/api/workforce/employees/${a.id}`)).json()).employee
  const body = JSON.stringify({ action: 'profile', version: before.version, phone: before.phone, city: before.city })
  const responses = await Promise.all([first.request(`/api/workforce/employees/${a.id}`, { method: 'PATCH', body }), first.request(`/api/workforce/employees/${a.id}`, { method: 'PATCH', body })])
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
})
await check('client profile contact updates still work', async () => { const { error } = await client.db.from('profiles').update({ city: 'مدينة اختبار الجودة' }).eq('id', state.accounts.client.id); assert.equal(error, null) })
await check('invalid calendar date rejected server-side', async () => { const response = await admin.request(`/api/workforce/employees/${b.id}`, { method: 'PATCH', body: JSON.stringify({ ...b, action: 'profile', start_date: '2026-02-31' }) }); assert.equal(response.status, 400) })
await check('suspended account denied with existing session and data preserved', async () => {
  let before = (await (await admin.request(`/api/workforce/employees/${b.id}`)).json()).employee
  try {
    const response = await admin.request(`/api/workforce/employees/${b.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'status', status: 'suspended', reason: 'تعليق مؤقت لاختبار الجودة', version: before.version }) }); assert.equal(response.status, 200)
    assert.equal((await second.request(`/api/workforce/employees/${b.id}`)).status, 403)
    const { data, error } = await second.db.from('wf_employees').select('id'); assert.equal(error, null); assert.deepEqual(data, [])
    const { data: stored } = await service.from('wf_employees').select('id,status').eq('id', b.id).single(); assert.equal(stored.status, 'suspended')
  } finally {
    before = (await (await admin.request(`/api/workforce/employees/${b.id}`)).json()).employee
    const response = await admin.request(`/api/workforce/employees/${b.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'status', status: 'active', reason: 'إعادة التفعيل بعد اختبار الجودة', version: before.version }) }); assert.equal(response.status, 200)
  }
})
await check('approved bank request is visible only to its owner', async () => {
  const { data } = await first.db.from('wf_employee_bank_details').select('employee_id,bank_name')
  assert(data.some(row => row.employee_id === a.id && row.bank_name === 'بنك تجريبي — لا يستخدم للصرف'))
  const { data: other } = await second.db.from('wf_employee_bank_details').select('employee_id').eq('employee_id', a.id)
  assert.deepEqual(other, [])
})
const { data: ownDocuments } = await service.from('wf_employee_documents').select('*').eq('employee_id', a.id).eq('employee_visible', true).is('archived_at', null)
const ownDocument = ownDocuments.find(d => d.title === 'مستند اختبار من بوابة الموظف')
await check('employee document downloads with same bytes and no-store', async () => {
  assert(ownDocument, 'Upload a document through the UI first')
  const response = await first.request(`/api/workforce/documents/${ownDocument.id}`)
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile('.workforce-test/test-document.png'))
})
await check('peer cannot download document by guessed ID', async () => { assert(ownDocument); assert.equal((await second.request(`/api/workforce/documents/${ownDocument.id}`)).status, 404) })
await check('direct storage download is forbidden even with a known path', async () => { assert(ownDocument); const { error } = await second.db.storage.from('workforce-private').download(ownDocument.object_path); assert(error) })
await check('repeated upload uses one document record', async () => {
  const key = crypto.randomUUID()
  const submit = () => { const form = new FormData(); form.set('employee_id', a.id); form.set('request_key', key); form.set('title', 'اختبار تكرار رفع المستند'); form.set('file', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR4kAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }), 'qa-repeat.png'); return first.request('/api/workforce/documents', { method: 'POST', body: form }) }
  assert.equal((await submit()).status, 201); assert.equal((await submit()).status, 200)
  const { count } = await service.from('wf_employee_documents').select('id', { count: 'exact', head: true }).eq('id', key)
  assert.equal(count, 1)
})
await check('employee cannot read or download administrative document', async () => {
  const { data: privateDoc } = await service.from('wf_employee_documents').select('id').eq('employee_id', a.id).eq('title', 'مستند إداري خاص — اختبار العزل').eq('employee_visible', false).single()
  assert(privateDoc, 'Upload the administrative document through the UI first')
  const { data, error } = await first.db.from('wf_employee_documents').select('id').eq('id', privateDoc.id)
  assert.equal(error, null); assert.deepEqual(data, [])
  assert.equal((await first.request(`/api/workforce/documents/${privateDoc.id}`)).status, 404)
})
await check('archive/restore changes document access and records an audit event', async () => {
  const endpoint = `/api/workforce/documents/${ownDocument.id}`
  try {
    assert.equal((await admin.request(endpoint, { method: 'PATCH', body: JSON.stringify({ archived: true }) })).status, 200)
    assert.equal((await first.request(endpoint)).status, 404)
    const { data: events } = await service.from('wf_audit_events').select('action').eq('entity_table', 'wf_employee_documents').eq('entity_id', ownDocument.id).eq('action', 'ARCHIVE')
    assert(events.length > 0)
  } finally {
    assert.equal((await admin.request(endpoint, { method: 'PATCH', body: JSON.stringify({ archived: false }) })).status, 200)
  }
  assert.equal((await first.request(endpoint)).status, 200)
})
await check('repeating an approved decision cannot apply it twice', async () => {
  const { data } = await service.from('wf_profile_change_requests').select('id').eq('employee_id', a.id).eq('field', 'bank_name').eq('status', 'approved').limit(1).single()
  const response = await admin.request('/api/workforce/profile-changes', { method: 'PATCH', body: JSON.stringify({ id: data.id, decision: 'approved', reason: 'اختبار منع تكرار القرار' }) })
  assert.equal(response.status, 409)
  const { count } = await service.from('wf_audit_events').select('id', { count: 'exact', head: true }).eq('entity_table', 'wf_profile_change_requests').eq('entity_id', data.id).eq('action', 'approved')
  assert.equal(count, 1)
})
await check('approval pagination matches authorized database rows and rejects invalid pages', async () => {
  const expected = await admin.db.from('wf_profile_change_requests').select('id', { count: 'exact' }).eq('status', 'pending').order('created_at').order('id').range(0, 19)
  assert.equal(expected.error, null)
  const response = await admin.request('/api/workforce/profile-changes?page=1')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const actual = await response.json()
  assert.equal(actual.count, expected.count)
  assert.equal(actual.pageSize, 20)
  assert.deepEqual(actual.requests.map(row => row.id), expected.data.map(row => row.id))
  const beyond = await admin.request('/api/workforce/profile-changes?page=999999')
  assert.equal(beyond.status, 200)
  assert.deepEqual((await beyond.json()).requests, [])
  for (const page of ['0', '-1', '1.5', 'Infinity', 'abc']) assert.equal((await admin.request(`/api/workforce/profile-changes?page=${page}`)).status, 400)
  assert.equal((await first.request('/api/workforce/profile-changes?page=1')).status, 403)
})
await check('employee history pagination preserves isolation and rejects forged cursors', async () => {
  const endpoint = `/api/workforce/employees/${a.id}/records`
  // Exercise a real page boundary using this QA employee's normal audited update API.
  // Never insert invented audit rows, and always restore the employee's original city.
  const before = (await (await first.request(`/api/workforce/employees/${a.id}`)).json()).employee
  const auditCount = await admin.db.from('wf_audit_events').select('id', { count: 'exact', head: true }).eq('entity_table', 'wf_employees').eq('entity_id', a.id)
  assert.equal(auditCount.error, null)
  if (auditCount.count < 21) {
    try {
      for (let i = auditCount.count; i < 21; i++) {
        const current = (await (await first.request(`/api/workforce/employees/${a.id}`)).json()).employee
        assert.equal((await first.request(`/api/workforce/employees/${a.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'profile', version: current.version, phone: current.phone, city: `اختبار صفحات سجل الجودة ${i + 1}` }) })).status, 200)
      }
    } finally {
      const current = (await (await first.request(`/api/workforce/employees/${a.id}`)).json()).employee
      assert.equal((await first.request(`/api/workforce/employees/${a.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'profile', version: current.version, phone: current.phone, city: before.city }) })).status, 200)
    }
  }
  const response = await first.request(`${endpoint}?kind=documents`)
  assert.equal(response.status, 200)
  const data = await response.json()
  assert(data.rows.length <= 20)
  assert(data.rows.every(row => row.employee_id === a.id && row.employee_visible && !row.archived_at))
  assert.equal((await second.request(`${endpoint}?kind=documents`)).status, 404)
  assert.equal((await first.request(`${endpoint}?kind=events`)).status, 403)
  assert.equal((await client.request(`${endpoint}?kind=changes`)).status, 403)
  assert.equal((await first.request(`${endpoint}?kind=documents&cursor=${encodeURIComponent('{"id":"x","created_at":"x),id.neq.null"}')}`)).status, 400)
  const expected = await admin.db.from('wf_audit_events').select('id').eq('entity_table', 'wf_employees').eq('entity_id', a.id).order('created_at', { ascending: false }).order('id', { ascending: false })
  assert.equal(expected.error, null)
  const ids = []; let cursor = null; let pages = 0
  do {
    const pageResponse = await admin.request(`${endpoint}?kind=events${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    assert.equal(pageResponse.status, 200)
    const page = await pageResponse.json()
    ids.push(...page.rows.map(row => row.id)); cursor = page.nextCursor
    assert(++pages < 100, 'Pagination must terminate')
  } while (cursor)
  assert.deepEqual(ids, expected.data.map(row => row.id))
  assert.equal(new Set(ids).size, ids.length)
  assert(pages > 1, 'Verify traversal across a real page boundary')
})
report.finishedAt = new Date().toISOString()
await writeFile(process.argv[2] ? '.workforce-test/security-focused-results.json' : '.workforce-test/security-results.json', JSON.stringify(report, null, 2))
console.log(`${report.checks.filter(x => x.passed).length}/${report.checks.length} checks passed`)
if (report.checks.some(x => !x.passed)) process.exitCode = 1
