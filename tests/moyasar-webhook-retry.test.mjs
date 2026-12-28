import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The handler's collaborators are replaced so only its response to Moyasar is tested.
const stub = source => `data:text/javascript,${encodeURIComponent(source)}`
const settle = name => stub(`export const ${name} = async (...args) => globalThis.settle('${name}', args)`)
const stubs = {
  'next/server': stub('export const NextRequest = Request; export const NextResponse = { json: (body, init) => Response.json(body, init) }'),
  '@/lib/supabase-server': stub('const q = { insert: async () => ({}), update: () => q, eq: async () => ({}) }; export const createServiceRoleClient = async () => ({ from: () => q })'),
  '@/lib/moyasar-server': settle('verifyAndUpdatePayment'),
  '@/lib/membership-payment': settle('verifyAndActivateMembership'),
  '@/lib/membership-topup-payment': settle('verifyAndApplyMembershipTopup'),
  '@/lib/company-quote/server': stub("export const settleQuotePayment = async (...args) => { const result = await globalThis.settle('settleQuotePayment', args); if (!result.success) throw new Error(result.reason) }"),
}
registerHooks({ resolve: (name, context, next) => stubs[name] ? { url: stubs[name], shortCircuit: true } : next(name, context) })

process.env.MOYASAR_WEBHOOK_SECRET = 'test-secret'
const { POST } = await import('../src/app/api/webhooks/moyasar/route.ts')
const send = (metadata, secret_token = 'test-secret', type = 'payment_paid') => POST(new Request('https://example.test', {
  method: 'POST', body: JSON.stringify({ type, secret_token, data: { id: 'pay_1', metadata } }),
}))

const kinds = {
  verifyAndUpdatePayment: { request_id: 'r1' },
  verifyAndActivateMembership: { resource_type: 'membership', membership_id: 'm1' },
  verifyAndApplyMembershipTopup: { resource_type: 'membership_topup', topup_id: 't1' },
}
for (const [name, metadata] of Object.entries(kinds)) {
  test(`${name}: recorded payments are acknowledged, unrecorded ones are retried`, async () => {
    const calls = []
    globalThis.settle = (fn, args) => { calls.push([fn, ...args]); return { success: true, reason: 'ok' } }
    assert.equal((await send(metadata)).status, 200)
    assert.deepEqual(calls, [[name, 'pay_1', Object.values(metadata).at(-1)]])
    globalThis.settle = () => ({ success: false, reason: 'db down' })
    assert.equal((await send(metadata)).status, 503)
    globalThis.settle = () => { throw new Error('network') }
    assert.equal((await send(metadata)).status, 503)
  })
}

test('company quote payments are retried until recorded', async () => {
  const metadata = { resource_type: 'company_quote', quote_id: 'q1' }
  globalThis.settle = (fn, args) => { assert.deepEqual([fn, ...args], ['settleQuotePayment', 'pay_1']); return { success: true } }
  assert.equal((await send(metadata)).status, 200)
  globalThis.settle = () => ({ success: false, reason: 'db down' })
  assert.equal((await send(metadata)).status, 503)
})

test('a wrong secret is rejected and other events are acknowledged', async () => {
  globalThis.settle = () => assert.fail('must not settle')
  assert.equal((await send({ request_id: 'r1' }, 'wrong-secret')).status, 401)
  assert.equal((await send({ request_id: 'r1' }, 'test-secret', 'payment_failed')).status, 200)
})
