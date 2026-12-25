import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmailResumeToken, parseRecoveryToken } from '../src/lib/request-recovery.ts'

const names = ['REQUEST_RECOVERY_SECRET', 'CRON_API_KEY', 'SUPABASE_SERVICE_ROLE_KEY']

test('resume links survive configuring a cron key, and forged ones are refused', t => {
  const saved = names.map(name => process.env[name])
  t.after(() => names.forEach((name, i) => { if (saved[i] === undefined) delete process.env[name]; else process.env[name] = saved[i] }))
  names.forEach(name => delete process.env[name])
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service'
  const sent = createEmailResumeToken('draft-1')
  process.env.CRON_API_KEY = 'cron'
  assert.deepEqual(parseRecoveryToken(sent), { id: 'draft-1', emailSigned: true })
  assert.notEqual(createEmailResumeToken('draft-1'), sent)
  assert.equal(parseRecoveryToken(sent.replace('draft-1', 'draft-2')), null)
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'other'
  assert.equal(parseRecoveryToken(sent), null)
  names.forEach(name => delete process.env[name])
  assert.equal(parseRecoveryToken(sent), null)
})
