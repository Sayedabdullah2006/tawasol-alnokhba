import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { QUOTE_TRANSITIONS, QUOTE_STATUS, isExpired, isPayable, parseQuoteInput, quoteTotal } from '../src/lib/company-quote/model.ts'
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

test('by hand, payment is only reachable from an approved quote', () => {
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

test('only a live or approved quote without an online payment can be paid', () => {
  const payable = (status, valid_until = today, moyasar_payment_id = null) => isPayable({ status, valid_until, moyasar_payment_id }, today)
  assert.deepEqual(Object.keys(QUOTE_STATUS).filter(status => payable(status)), ['sent', 'negotiating', 'accepted'])
  assert.equal(payable('sent', '2026-12-27'), false)
  assert.equal(payable('accepted', '2026-12-27'), true)
  assert.equal(payable('accepted', today, 'pay_1'), false)
})

test('the email escapes what was typed and links to the quote', () => {
  const parsed = parseQuoteInput(input({ title: '<img src=x>', message: 'سطر\nثان <b>' }), today)
  const { html } = renderQuoteEmail({ ...parsed, number: 'NKB-QT-000001', token: 'a'.repeat(32), valid_until: parsed.validUntil, total: 300.07 })
  assert.doesNotMatch(html, /<img src=x>|<b>/)
  assert.match(html, /https:\/\/nukhba\.media\/quote\/a{32}"/)
  assert.match(html, /https:\/\/nukhba\.media\/quote\/a{32}#pay"/)
  assert.match(html, /300\.07 ر\.س/)
})

const REQUESTS = `create sequence publish_requests_number; create table publish_requests(
  id uuid primary key default gen_random_uuid(), request_number integer not null default nextval('publish_requests_number'), user_id uuid,
  is_external boolean not null default false, client_type text check (client_type in ('individual','business')), category text not null, scope text not null check (scope in ('single','all')),
  images text not null check (images in ('one','multi')), request_type text not null check (request_type in ('single','campaign')), title text not null, content text not null,
  client_name text not null, client_phone text not null, client_email text not null, org_name text, org_representative text, admin_notes text, num_posts integer,
  base_price numeric, extras_total numeric, vat_amount numeric, total_amount numeric, admin_quoted_price numeric, final_total numeric,
  status text, payment_status text default 'pending', payment_method text, moyasar_payment_id text, quoted_at timestamptz, approved_at timestamptz, paid_at timestamptz,
  last_status_change timestamptz, created_at timestamptz default now(), updated_at timestamptz default now());`

async function database() {
  const db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create table profiles(id uuid primary key); ${REQUESTS}
    grant select, insert, update on publish_requests to service_role; grant usage on sequence publish_requests_number to service_role;`)
  await db.exec(readFileSync('supabase/migrations/20261228123000_company_quotes.sql', 'utf8'))
  await db.exec('set role service_role')
  return db
}

test('the table accepts every known status and is closed to visitors', async () => {
  const db = await database()
  let n = 0
  for (const status of Object.keys(QUOTE_STATUS)) {
    await db.query(`insert into company_quotes(id,token,buyer,title,items,total,valid_until,status) values (gen_random_uuid(),$1,'{}','t','[{}]',1,'2027-01-01',$2)`, [String(++n).padStart(32, '0'), status])
  }
  const { rows } = await db.query('select number from company_quotes order by number limit 1')
  assert.equal(rows[0].number, 'NKB-QT-000001')
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`reset role; set role ${role}`)
    await assert.rejects(db.query('select * from company_quotes'), /permission denied/)
    await assert.rejects(db.query('select * from private_document_assets'), /permission denied/)
  }
  await db.close()
})

test('a quote becomes a request when it is paid, never before', async () => {
  const db = await database()
  const id = '11111111-1111-4111-8111-111111111111'
  await db.query(`insert into company_quotes(id,token,buyer,title,items,total,valid_until,status) values ($1,$2,$3,'حملة',$4,300.07,'2027-01-01','sent')`,
    [id, 'a'.repeat(32), { company: 'شركة المثال', contact: 'سارة', email: 'a@example.com', phone: '' }, JSON.stringify([{ description: 'نشر خبر', detail: 'على X', quantity: 3 }, { description: 'تقرير', detail: '', quantity: 1 }])])
  const move = (status, paidAt = null) => db.query('update company_quotes set status=$2, paid_at=$3 where id=$1', [id, status, paidAt])
  const requests = async () => (await db.query('select * from publish_requests')).rows

  await move('accepted')
  assert.equal((await requests()).length, 0)
  await move('paid', '2026-12-28T10:00:00Z')
  const [request] = await requests()
  assert.equal(request.id, id)
  assert.equal(request.status, 'in_progress')
  assert.equal(Number(request.final_total), 300.07)
  assert.equal(request.client_name, 'شركة المثال')
  assert.equal(request.client_phone, '-')
  assert.equal(request.content, 'نشر خبر × 3\nعلى X\nتقرير × 1')

  await move('accepted')
  assert.deepEqual((await requests()).map(row => [row.status, row.paid_at]), [['cancelled', null]])
  await move('paid', '2026-12-29T10:00:00Z')
  assert.deepEqual((await requests()).map(row => [row.status, row.payment_status]), [['in_progress', 'paid']])
  await db.exec("update publish_requests set status='completed'")
  await assert.rejects(move('accepted'), /company_quote_request_started/)
  await db.close()
})
