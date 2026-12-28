import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// One quote in memory behind the same query calls the server makes.
const stub = source => `data:text/javascript,${encodeURIComponent(source)}`
const stubs = {
  'server-only': stub(''),
  '../supabase-server': stub('export const createServiceRoleClient = async () => ({ from: () => globalThis.quoteQuery() })'),
  '../email': stub('export const sendEmail = async (...args) => { globalThis.mails.push(args); return true }'),
  '../moyasar': stub('export const buildAuthHeader = () => "Basic x"; export const MOYASAR_API_URL = "https://moyasar.test"'),
  './pdf': stub('export const renderQuotePdf = async () => Buffer.from("")'),
}
registerHooks({ resolve: (name, context, next) => stubs[name] && (name === 'server-only' || context.parentURL?.includes('/company-quote/server')) ? { url: stubs[name], shortCircuit: true } : next(name, context) })
const { settleQuotePayment, setQuoteStatus } = await import('../src/lib/company-quote/server.ts')

let quote, payment
globalThis.quoteQuery = () => {
  let patch = null
  const checks = []
  const query = {
    select: () => query,
    update: value => { patch = value; return query },
    eq: (key, value) => { checks.push(row => row[key] === value); return query },
    not: (_key, _operator, value) => { const [{ payment: id }] = JSON.parse(value); checks.push(row => !row.events.some(entry => entry.payment === id)); return query },
    maybeSingle: async () => {
      globalThis.beforeWrite?.(patch)
      if (!checks.every(check => check(quote))) return { data: null, error: null }
      if (patch) quote = { ...quote, ...patch }
      return { data: { ...quote }, error: null }
    },
  }
  return query
}
globalThis.fetch = async () => Response.json(payment)
const reset = (patch = {}, paid = {}) => {
  globalThis.mails = []
  globalThis.beforeWrite = undefined
  quote = { id: 'q1', kind: 'quote', number: 'NKB-QT-000001', token: 'a'.repeat(32), title: 'حملة', buyer: { company: 'شركة', email: 'a@example.com' }, items: [], total: 300.07, valid_until: '2027-01-01', status: 'sent', revision: 1, events: [], accepted_at: null, paid_at: null, moyasar_payment_id: null, payment_method: null, ...patch }
  payment = { id: 'pay_1', status: 'paid', amount: 30007, currency: 'SAR', metadata: { resource_type: 'company_quote', quote_id: 'q1' }, source: { type: 'creditcard', company: 'mada', number: 'XXXX-1234' }, ...paid }
}

test('a confirmed payment is recorded once, however often it is reported', async () => {
  for (const status of ['sent', 'negotiating', 'accepted']) {
    reset({ status })
    assert.equal(await settleQuotePayment('pay_1', 'q1'), 'paid')
    assert.equal(await settleQuotePayment('pay_1'), 'paid')
    assert.equal(quote.status, 'paid')
    assert.equal(quote.moyasar_payment_id, 'pay_1')
    assert.equal(quote.payment_method, 'MADA ***1234')
    assert.ok(quote.paid_at && quote.accepted_at)
    assert.equal(quote.events.length, 1)
    assert.equal(mails.length, 2)
  }
})

test('an unfinished payment or one for something else changes nothing', async () => {
  reset({}, { status: 'failed' })
  assert.equal(await settleQuotePayment('pay_1', 'q1'), 'not_paid')
  reset({}, { metadata: { resource_type: 'company_quote', quote_id: 'q2' } })
  await assert.rejects(settleQuotePayment('pay_1', 'q1'))
  reset({}, { metadata: { request_id: 'q1' } })
  await assert.rejects(settleQuotePayment('pay_1', 'q1'))
  assert.equal(quote.status, 'sent')
  assert.equal(quote.events.length, 0)
})

test('money that does not match is reported once and never marks the quote paid', async () => {
  for (const [patch, paid] of [[{}, { amount: 100 }], [{}, { currency: 'USD' }], [{ status: 'cancelled' }, {}], [{ status: 'paid', moyasar_payment_id: 'pay_0' }, {}]]) {
    reset(patch, paid)
    const before = quote.status
    assert.equal(await settleQuotePayment('pay_1'), 'needs_review')
    assert.equal(await settleQuotePayment('pay_1'), 'needs_review')
    assert.equal(quote.status, before)
    assert.equal(quote.events.length, 1)
    assert.equal(mails.length, 1)
  }
})

test('a payment survives the company approving at the same moment', async () => {
  reset()
  globalThis.beforeWrite = patch => { if (patch) { globalThis.beforeWrite = undefined; quote = { ...quote, status: 'accepted' } } }
  assert.equal(await settleQuotePayment('pay_1'), 'paid')
  assert.equal(quote.status, 'paid')
})

test('an online payment cannot be undone by hand, and a transfer is labelled', async () => {
  reset({ status: 'paid', moyasar_payment_id: 'pay_1' })
  await assert.rejects(setQuoteStatus('q1', 'paid', 'accepted', ''), /مدفوع إلكترونيًا/)
  reset({ status: 'accepted' })
  assert.equal((await setQuoteStatus('q1', 'accepted', 'paid', '')).payment_method, 'تحويل بنكي')
})

test('a transfer for an invoice is recorded without an approval step', async () => {
  reset({ kind: 'invoice', valid_until: '2020-01-01' })
  assert.equal((await setQuoteStatus('q1', 'sent', 'paid', '')).payment_method, 'تحويل بنكي')
  reset({ kind: 'quote' })
  await assert.rejects(setQuoteStatus('q1', 'sent', 'paid', ''))
})
