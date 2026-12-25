import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { cronAuthorized } from '../src/lib/cron-auth.ts'
import { listAllAuthUsers } from '../src/lib/auth-users.ts'
import { generateCode } from '../src/lib/auth-codes.ts'

const routes = dir => readdirSync(dir, { recursive: true, encoding: 'utf8' })
  .filter(file => file.endsWith('route.ts')).map(file => join(dir, file))
const call = (headers = {}, query = '') => new Request(`https://site.invalid/api/cron/x${query}`, { headers })

function withEnv(values, run) {
  const names = ['CRON_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY']
  const before = names.map(name => process.env[name])
  names.forEach(name => { if (values[name]) process.env[name] = values[name]; else delete process.env[name] })
  try { run() } finally { names.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i] }) }
}

test('scheduled calls are refused when no key is configured', () => withEnv({}, () => {
  assert.equal(cronAuthorized(call()), false)
  assert.equal(cronAuthorized(call({ 'x-api-key': 'anything' })), false)
}))

test('scheduled calls need the configured key', () => withEnv({ CRON_API_KEY: 'right-key' }, () => {
  assert.equal(cronAuthorized(call({ 'x-api-key': 'right-key' })), true)
  assert.equal(cronAuthorized(call({ authorization: 'Bearer right-key' })), true)
  assert.equal(cronAuthorized(call({}, '?key=right-key')), true)
  assert.equal(cronAuthorized(call({ 'x-api-key': 'wrong-key' })), false)
  assert.equal(cronAuthorized(call()), false)
}))

test('every cron and scheduler route checks the caller and has no built-in key', () => {
  for (const file of [...routes('src/app/api/cron'), ...routes('src/app/api/internal')]) {
    const source = readFileSync(file, 'utf8')
    assert.match(source, /cronAuthorized\(|runPublicationCron\(/, file)
    assert.doesNotMatch(source, /process\.env\.\w*KEY \|\| '/, file)
  }
})

test('every admin route verifies an administrator ', () => {
  const guard = /officeActor\(|partnerAdmin\(|getAdminUser|verifyAdmin|requireAdmin|checkAdmin|isAdmin|assertAdmin|role !== 'admin'|role === 'admin'|role!=='admin'|role==='admin'/
  for (const file of routes('src/app/api/admin')) assert.match(readFileSync(file, 'utf8'), guard, file)
})

test('debug routes are limited to administrators or development', () => {
  for (const file of routes('src/app/api/debug')) {
    assert.match(readFileSync(file, 'utf8'), /getAdminUser\(\)|NODE_ENV/, file)
  }
})

test('listing users walks every page', async () => {
  const all = Array.from({ length: 466 }, (_, id) => ({ id }))
  const service = { auth: { admin: { async listUsers({ page }) { return { data: { users: all.slice((page - 1) * 200, page * 200) }, error: null } } } } }
  assert.equal((await listAllAuthUsers(service)).length, 466)
})

test('verification codes are always six digits', () => {
  for (let i = 0; i < 1000; i++) assert.match(generateCode(), /^[1-9]\d{5}$/)
})
