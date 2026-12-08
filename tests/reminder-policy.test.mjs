import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const policyPath = 'supabase/functions/_shared/reminder-policy.ts'
const policyModule = { exports: {} }
vm.runInNewContext(ts.transpileModule(readFileSync(policyPath, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: policyModule.exports })
const { reminderSkipReason } = policyModule.exports
const now = Date.parse('2026-11-07T12:00:00Z')
const daysAgo = n => new Date(now - n * 86400000).toISOString()
const base = { status: 'approved', createdAt: daysAgo(10), lastStatusChange: daysAgo(8), reminderCount: 1, lastReminderSent: daysAgo(1) }

test('regression: an older approval cannot repeat yesterday’s reminder', () => {
  assert.equal(reminderSkipReason(base, now), 'reminder_interval')
  assert.equal(reminderSkipReason({ ...base, lastReminderSent: daysAgo(2).replace('12:00:00', '12:00:01') }, now), 'reminder_interval')
  assert.equal(reminderSkipReason({ ...base, lastReminderSent: daysAgo(2) }, now), null)
})
test('each reminder type waits its full interval, including manual reminder timestamps', () => {
  for (const [status, interval] of [['quoted', 3], ['approved', 2], ['content_review', 4]]) {
    assert.equal(reminderSkipReason({ ...base, status, lastReminderSent: daysAgo(interval - .001) }, now), 'reminder_interval')
    assert.equal(reminderSkipReason({ ...base, status, lastReminderSent: daysAgo(interval) }, now), null)
    assert.equal(reminderSkipReason({ ...base, status, reminderCount: 0 }, now), 'reminder_interval')
  }
})
test('orders at least 30 days old remain blocked after a recent status change', () => {
  assert.equal(reminderSkipReason({ ...base, createdAt: daysAgo(30), lastStatusChange: daysAgo(2) }, now), 'request_too_old')
  assert.equal(reminderSkipReason({ ...base, createdAt: daysAgo(150) }, now), 'request_too_old')
  assert.equal(reminderSkipReason({ ...base, lastStatusChange: daysAgo(30) }, now), 'request_too_old')
})
test('initial wait, caps, paid/cancelled orders, and unavailable history fail closed', () => {
  assert.equal(reminderSkipReason({ ...base, reminderCount: 0, lastReminderSent: null, lastStatusChange: daysAgo(.9) }, now), 'initial_wait')
  assert.equal(reminderSkipReason({ ...base, reminderCount: 0, lastReminderSent: null, lastStatusChange: daysAgo(1) }, now), null)
  assert.equal(reminderSkipReason({ ...base, reminderCount: 7 }, now), 'reminder_limit')
  assert.equal(reminderSkipReason({ ...base, paymentStatus: 'paid' }, now), 'already_paid')
  assert.equal(reminderSkipReason({ ...base, paidAt: daysAgo(1) }, now), 'already_paid')
  assert.equal(reminderSkipReason({ ...base, status: 'cancelled' }, now), 'status_not_eligible')
  assert.equal(reminderSkipReason({ ...base, lastReminderSent: null }, now), 'missing_reminder_history')
  assert.equal(reminderSkipReason({ ...base, createdAt: 'invalid' }, now), 'invalid_dates')
})

// Execute the actual deployed handler with an in-memory DB/transport; no external mail.
async function handlerFixture({ historyError = false } = {}) {
  const current = Date.now()
  const ago = n => new Date(current - n * 86400000).toISOString()
  const order = { id: 'order-1', request_number: 341, status: 'approved', created_at: ago(10), last_status_change: ago(8), client_email: 'test@example.invalid', last_reminder_sent: null }
  const logs = [{ reminder_number: 2, sent_at: ago(3) }]
  const sends = [], mutations = []
  const client = {
    from(table) {
      const filters = []
      const chain = {
        select() { return chain }, eq(k, v) { filters.push([k, v]); return chain },
        in() { return chain }, not() { return chain }, lt() { return chain }, order() { return chain },
        insert(row) { mutations.push(row); logs.unshift(row); return Promise.resolve({ error: null }) },
        update(row) { mutations.push(row); return chain },
        then(resolve) {
          if (table === 'email_reminder_logs') return resolve({ data: logs, error: historyError ? new Error('offline') : null })
          return resolve({ data: filters.some(([k]) => k === 'status') ? [] : [order], error: null })
        },
      }
      return chain
    },
    functions: { async invoke(name, { body }) { sends.push(body); return { data: { ok: true }, error: null } } },
  }
  let handler
  const source = readFileSync('supabase/functions/daily-reminders/index.ts', 'utf8').replace(/^import .*$/gm, '')
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText, {
    createClient: () => client, reminderSkipReason, Deno: { env: { get: () => 'test' }, serve: fn => { handler = fn } },
    Request, Response, Date, crypto: globalThis.crypto, console: { log() {}, error() {} },
  })
  const call = async dryRun => (await handler(new Request('https://example.invalid', { method: 'POST', body: JSON.stringify({ dryRun, source: 'test' }) }))).json()
  return { order, logs, sends, mutations, call }
}
test('dry run evaluates eligible orders without sending or writing anything', async () => {
  const f = await handlerFixture()
  const r = await f.call(true)
  assert.equal(r.results[0].action, 'would_send')
  assert.equal(f.sends.length, 0)
  assert.equal(f.mutations.length, 0)
})
test('successful delivery is recorded; immediately rerunning sends nothing', async () => {
  const f = await handlerFixture()
  assert.equal((await f.call(false)).sent, 1)
  assert.equal(f.sends[0].notificationKey, 'reminder:order-1:approved:3')
  assert.equal((await f.call(false)).results[0].reason, 'reminder_interval')
  assert.equal(f.sends.length, 1)
})
test('old orders and history failures never reach the mail transport', async () => {
  const old = await handlerFixture()
  old.order.created_at = new Date(Date.now() - 100 * 86400000).toISOString()
  assert.equal((await old.call(false)).results[0].reason, 'request_too_old')
  assert.equal(old.sends.length, 0)
  const offline = await handlerFixture({ historyError: true })
  assert.equal((await offline.call(false)).results[0].action, 'error')
  assert.equal(offline.sends.length, 0)
})
