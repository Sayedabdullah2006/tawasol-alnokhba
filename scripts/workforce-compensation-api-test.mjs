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
const endpoint = `/api/workforce/employees/${a.id}/compensation`
const read = async account => { const response = await account.request(endpoint); assert.equal(response.status, 200); return response.json() }
const before = await read(admin)
assert(before.current && before.current.allowances.length === 2 && before.current.commissions.length === 2, 'Create compensation through admin UI first')
const payload = { basic_salary: before.latest.basic_salary, effective_from: before.latest.effective_from, allowances: before.latest.allowances, commissions: before.latest.commissions, reason: 'QA تحقق API مع إبقاء مبالغ الإعداد دون تغيير' }
const save = (account, revision, input = payload, request_key = crypto.randomUUID()) => account.request(endpoint, { method: 'POST', body: JSON.stringify({ revision, payload: input, request_key }) })
await check('employee sees exact basic salary and multiple terms', async () => { const data = await read(first); assert.equal(data.current.basic_salary, '8000.15'); assert.equal(data.current.allowances[1].amount, '500.25'); assert.equal(data.current.commissions[0].value, '2.5555'); assert.equal(data.current.commissions[1].value, '1.25') })
await check('peer, client and anonymous cannot read compensation', async () => {
  assert.equal((await second.request(endpoint)).status, 404)
  assert.equal((await client.request(endpoint)).status, 403)
  assert.equal((await fetch(`${base}${endpoint}`)).status, 401)
  const { data, error } = await second.db.from('wf_compensation_versions').select('*').eq('employee_id', a.id)
  assert.equal(error, null); assert.deepEqual(data, [])
})
await check('employee cannot change salary, role or responsibilities', async () => {
  assert.equal((await save(first, before.latest.revision)).status, 403)
  const response = await first.request(`/api/workforce/employees/${a.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'profile', version: a.version, phone: a.phone, city: a.city, responsibilities: 'forbidden', job_title: 'forbidden' }) }); assert.equal(response.status, 403)
  const { error } = await first.db.rpc('wf_save_compensation', { p_actor: state.accounts.admin.id, p_employee: a.id, p_revision: before.latest.revision, p_payload: payload, p_key: crypto.randomUUID() }); assert(error)
})
await check('invalid amounts percentages and calendar dates rejected', async () => {
  for (const invalid of [{ ...payload, basic_salary: '-1' }, { ...payload, basic_salary: '1.001' }, { ...payload, effective_from: '2026-02-31' }, { ...payload, commissions: [{ ...payload.commissions[0], value: '100.0001' }] }]) assert.equal((await save(admin, before.latest.revision, invalid)).status, 400)
})
await check('duplicate salary save creates one immutable version', async () => {
  const key = crypto.randomUUID(); const revision = (await read(admin)).latest.revision
  const responses = await Promise.all([save(admin, revision, payload, key), save(admin, revision, payload, key)])
  assert.deepEqual(responses.map(r => r.status), [200, 200]); assert.deepEqual(await responses[0].json(), await responses[1].json())
  assert.equal((await read(admin)).latest.revision, revision + 1)
})
await check('concurrent salary edits conflict and preserve original history', async () => {
  const revision = (await read(admin)).latest.revision
  const responses = await Promise.all([save(admin, revision), save(admin, revision)])
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
  const after = await read(first); assert.equal(after.latest.revision, revision + 1)
  assert(after.history.some(version => version.id === before.current.id && version.basic_salary === before.current.basic_salary))
})
await check('salary responses are private and pagination validates input', async () => {
  assert.equal((await first.request(endpoint)).headers.get('cache-control'), 'private, no-store')
  assert.equal((await first.request(`${endpoint}?page=0`)).status, 400)
  const response = await first.request(`${endpoint}?page=999`); assert.equal(response.status, 200); assert.deepEqual((await response.json()).history, [])
})
report.finishedAt = new Date().toISOString()
await writeFile('.workforce-test/compensation-api-results.json', JSON.stringify(report, null, 2))
console.log(`${report.checks.filter(c => c.passed).length}/${report.checks.length} passed`)
if (report.checks.some(c => !c.passed)) process.exitCode = 1
