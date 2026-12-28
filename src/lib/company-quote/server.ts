import 'server-only'

import { randomBytes } from 'node:crypto'
import { createServiceRoleClient } from '../supabase-server'
import { sendEmail } from '../email'
import { quoteFilename, renderQuoteAnswerEmail, renderQuoteEmail } from './email'
import { renderQuotePdf } from './pdf'
import {
  EDITABLE_STATUSES, OPEN_STATUSES, QUOTE_TRANSITIONS, QuoteInputError, isExpired, quoteTotal, riyadhToday,
  type CompanyQuote, type QuoteEvent, type QuoteInput, type QuoteStatus,
} from './model'

const STALE = 'تغيّر العرض منذ فتحه. حدّث الصفحة ثم أعد المحاولة.'
const table = async () => (await createServiceRoleClient()).from('company_quotes')
const row = (data: unknown) => { const quote = data as CompanyQuote; return { ...quote, total: Number(quote.total) } }
const event = (status: QuoteStatus, by: QuoteEvent['by'], note = ''): QuoteEvent => ({ at: new Date().toISOString(), status, by, ...(note && { note }) })
const columns = (input: QuoteInput) => ({
  buyer: input.buyer, title: input.title, message: input.message, items: input.items, notes: input.notes,
  valid_until: input.validUntil, total: quoteTotal(input.items),
})

/** Not saved: what the company would receive if the form were sent now. */
export const quoteFromInput = (input: QuoteInput, current?: CompanyQuote): CompanyQuote => ({
  id: '', number: 'NKB-QT-000000', token: '0'.repeat(32), status: 'draft', status_changed_at: '', events: [], revision: 1,
  send_count: 0, sent_at: null, accepted_at: null, paid_at: null, ...current, issued_at: new Date().toISOString(), ...columns(input),
})

export async function listQuotes() {
  const { data, error } = await (await table()).select('*').order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  return data.map(row)
}

export async function quoteById(id: string) {
  const { data, error } = await (await table()).select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new QuoteInputError('عرض السعر غير موجود')
  return row(data)
}

/** What a company may open: never a quote whose email has not gone out. */
export async function quoteByToken(token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) return null
  const { data, error } = await (await table()).select('*').eq('token', token).neq('status', 'draft').maybeSingle()
  if (error) throw error
  return data ? row(data) : null
}

/** The browser chooses the id, so pressing send twice cannot create two quotes. */
export async function createQuote(id: string, input: QuoteInput, userId: string) {
  const { data, error } = await (await table())
    .insert({ id, token: randomBytes(16).toString('hex'), created_by: userId, ...columns(input) }).select('*').single()
  if (error?.code === '23505') return quoteById(id)
  if (error) throw error
  return row(data)
}

export async function reviseQuote(id: string, revision: number, input: QuoteInput) {
  const { data, error } = await (await table()).update({
    ...columns(input), revision: revision + 1, status: 'draft', status_changed_at: new Date().toISOString(), issued_at: new Date().toISOString(),
  }).eq('id', id).eq('revision', revision).in('status', EDITABLE_STATUSES).select('*').maybeSingle()
  if (error) throw error
  if (!data) throw new QuoteInputError(STALE)
  return row(data)
}

/** Returns the quote as stored afterwards, and whether the email was handed to the provider. */
export async function deliverQuote(quote: CompanyQuote): Promise<{ quote: CompanyQuote; sent: boolean }> {
  if (quote.valid_until < riyadhToday()) throw new QuoteInputError('انتهت صلاحية العرض. عدّل تاريخ الصلاحية ثم أرسله.')
  if (!['draft', ...OPEN_STATUSES].includes(quote.status)) throw new QuoteInputError('لا يمكن إرسال العرض في حالته الحالية')
  const { subject, html } = renderQuoteEmail(quote)
  const pdf = await renderQuotePdf(quote)
  const sent = await sendEmail(quote.buyer.email, subject, html,
    [{ filename: quoteFilename(quote), content: pdf.toString('base64'), contentType: 'application/pdf' }],
    'nukhba', `company-quote:${quote.id}:${quote.revision}:${quote.send_count}`)
  if (!sent) return { quote, sent: false }

  const now = new Date().toISOString()
  const first = quote.status === 'draft'
  const { data, error } = await (await table()).update({
    send_count: quote.send_count + 1, sent_at: now,
    ...(first && { status: 'sent', status_changed_at: now }),
    events: [...quote.events, event(first ? 'sent' : quote.status, 'admin', quote.send_count ? 'أُعيد إرسال العرض بالبريد' : 'أُرسل العرض بالبريد')],
  }).eq('id', quote.id).eq('revision', quote.revision).eq('send_count', quote.send_count).eq('status', quote.status).select('*').maybeSingle()
  if (error) throw error
  // The company may have answered in the same moment; its answer stays.
  return { quote: data ? row(data) : await quoteById(quote.id), sent: true }
}

async function moveQuote(quote: CompanyQuote, status: QuoteStatus, entry: QuoteEvent) {
  const { data, error } = await (await table()).update({
    status, status_changed_at: entry.at, events: [...quote.events, entry],
    ...(status === 'accepted' && quote.status !== 'paid' && { accepted_at: entry.at }),
    paid_at: status === 'paid' ? entry.at : null,
  }).eq('id', quote.id).eq('status', quote.status).eq('revision', quote.revision).select('*').maybeSingle()
  if (error) throw error
  if (!data) throw new QuoteInputError(STALE)
  return row(data)
}

/** The only way a quote becomes paid. `from` is the status the administrator was looking at. */
export async function setQuoteStatus(id: string, from: string, status: QuoteStatus, note: string) {
  const quote = await quoteById(id)
  if (quote.status !== from) throw new QuoteInputError(STALE)
  if (!QUOTE_TRANSITIONS[quote.status].includes(status)) throw new QuoteInputError('لا يمكن نقل العرض إلى هذه الحالة')
  return moveQuote(quote, status, event(status, 'admin', note))
}

export async function answerQuote(token: string, revision: number, accepted: boolean, name: string, note: string) {
  const quote = await quoteByToken(token)
  if (!quote) throw new QuoteInputError('العرض غير متاح')
  if (quote.revision !== revision) throw new QuoteInputError('تم تحديث العرض. حدّث الصفحة وراجع النسخة الجديدة.')
  if (!OPEN_STATUSES.includes(quote.status)) throw new QuoteInputError('سُجّل الرد على هذا العرض من قبل')
  if (isExpired(quote)) throw new QuoteInputError('انتهت صلاحية العرض. تواصل معنا لتجديده.')
  const status = accepted ? 'accepted' : 'rejected'
  const updated = await moveQuote(quote, status, event(status, 'company', note ? `${name}: ${note}` : name))
  const mail = renderQuoteAnswerEmail(updated, accepted, name, note)
  await sendEmail(process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || 'first1saudi@gmail.com', mail.subject, mail.html, undefined, 'nukhba', `company-quote-answer:${quote.id}:${quote.revision}:${status}:${quote.events.length}`)
  return updated
}
