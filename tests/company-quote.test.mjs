import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { QUOTE_TRANSITIONS, QUOTE_STATUS, isExpired, parseQuoteInput, quoteTotal } from '../src/lib/company-quote/model.ts'
import { renderQuoteEmail } from '../src/lib/company-quote/email.ts'

const today = '2026-12-28'
const input = (patch = {}) => ({
  buyer: { company: 'شركة المثال', contact: 'سارة', email: 'Info@Example.com ' }, title: 'حملة إعلامية', validUntil: '2027-01-10',
  items: [{ description: 'نشر خبر', quantity: '3', unitPrice: '99.99' }, { description: 'تقرير', quantity: 1, unitPrice: 0.1 }], ...patch,
})

test('a quote is normalised and its total is exact', () => {
  const quote = parseQuoteInput(input(), today)
  assert.equal(quote.buyer.email, 'info@example.com')
  assert.equal(quoteTotal(quote.items), 300.07)
})

test('incomplete or unsafe quotes are refused', () => {
  const bad = [
    { buyer: { company: '', email: 'a@example.com' } },
    { buyer: { company: 'س', email: 'a@example.com,b@example.com' } },
    { buyer: { company: 'س', email: 'a@gmial.com' } },
    { items: [] },
    { items: [{ description: 'x', quantity: 1.5, unitPrice: 5 }] },
    { items: [{ description: 'x', quantity: 1, unitPrice: '' }] },
    { items: [{ description: 'x', quantity: 1, unitPrice: -5 }] },
    { items: [{ description: 'x', quantity: 1, unitPrice: 0 }] },
    { validUntil: '2026-12-27' }, { validUntil: '2027-02-31' }, { validUntil: '2029-01-01' },
  ]
  for (const patch of bad) assert.throws(() => parseQuoteInput(input(patch), today), undefined, JSON.stringify(patch))
})

test('payment is only reachable from an approved quote', () => {
  const sources = Object.entries(QUOTE_TRANSITIONS).filter(([, next]) => next.includes('paid')).map(([status]) => status)
  assert.deepEqual(sources, ['accepted'])
  const server = readFileSync('src/lib/company-quote/server.ts', 'utf8')
  assert.match(server, /const status = accepted \? 'accepted' : 'rejected'/)
})

test('a quote stays open through its last day', () => {
  assert.equal(isExpired({ status: 'sent', valid_until: today }, today), false)
  assert.equal(isExpired({ status: 'sent', valid_until: '2026-12-27' }, today), true)
  assert.equal(isExpired({ status: 'accepted', valid_until: '2026-12-27' }, today), false)
})

test('the email escapes what was typed and links to the quote', () => {
  const parsed = parseQuoteInput(input({ title: '<img src=x>', message: 'سطر\nثان <b>' }), today)
  const { html } = renderQuoteEmail({ ...parsed, number: 'NKB-QT-000001', token: 'a'.repeat(32), valid_until: parsed.validUntil, total: 300.07 })
  assert.doesNotMatch(html, /<img src=x>|<b>/)
  assert.match(html, /https:\/\/nukhba\.media\/quote\/a{32}"/)
  assert.match(html, /300\.07 ر\.س/)
})

test('the table accepts every known status and is closed to visitors', async () => {
  const db = new PGlite()
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create table profiles(id uuid primary key);')
  await db.exec(readFileSync('supabase/migrations/20261228123000_company_quotes.sql', 'utf8'))
  await db.exec('set role service_role')
  let n = 0
  for (const status of Object.keys(QUOTE_STATUS)) {
    await db.query(`insert into company_quotes(id,token,buyer,title,items,total,valid_until,status) values (gen_random_uuid(),$1,'{}','t','[{}]',1,'2027-01-01',$2)`, [String(++n).padStart(32, '0'), status])
  }
  const { rows } = await db.query('select number from company_quotes order by number limit 1')
  assert.equal(rows[0].number, 'NKB-QT-000001')
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`reset role; set role ${role}`)
    await assert.rejects(db.query('select * from company_quotes'), /permission denied/)
  }
  await db.close()
})
