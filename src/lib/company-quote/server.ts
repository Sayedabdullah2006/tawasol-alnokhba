import 'server-only'

import { randomBytes } from 'node:crypto'
import { createServiceRoleClient } from '../supabase-server'
import { sendEmail } from '../email'
import { buildAuthHeader, MOYASAR_API_URL } from '../moyasar'
import type { MoyasarPayment } from '../../types/moyasar'
import { quoteFilename, renderQuoteAnswerEmail, renderQuoteEmail, renderQuotePaymentEmail, renderQuoteReceiptEmail } from './email'
import { renderQuotePdf } from './pdf'
import {
  EDITABLE_STATUSES, OPEN_STATUSES, QuoteInputError, halalas, PREVIEW_TOKEN, isExpired, nextStatuses, quoteRecipients, quoteTotal, riyadhToday,
  type CompanyQuote, type QuoteEvent, type QuoteInput, type QuoteStatus,
} from './model'

const adminEmail = () => process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || 'first1saudi@gmail.com'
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
  id: '', kind: input.kind, number: input.kind === 'invoice' ? `INV-${riyadhToday().slice(0, 4)}-000000` : 'NKB-QT-000000', token: PREVIEW_TOKEN, status: 'draft', status_changed_at: '', events: [], revision: 1,
  send_count: 0, sent_at: null, accepted_at: null, paid_at: null, moyasar_payment_id: null, payment_method: null, ...current, issued_at: new Date().toISOString(), ...columns(input),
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

/** The invoice behind a request that was created by paying it. */
export async function paidCompanyInvoice(requestId: string) {
  const { data, error } = await (await table()).select('*').eq('id', requestId).eq('kind', 'invoice').eq('status', 'paid').maybeSingle()
  if (error) throw error
  return data ? { pdf: await renderQuotePdf(row(data)), filename: quoteFilename(row(data)) } : null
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
    .insert({ id, kind: input.kind, token: randomBytes(16).toString('hex'), created_by: userId, ...columns(input) }).select('*').single()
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
  if (quote.kind === 'quote' && quote.valid_until < riyadhToday()) throw new QuoteInputError('انتهت صلاحية العرض. عدّل تاريخ الصلاحية ثم أرسله.')
  if (!['draft', ...OPEN_STATUSES].includes(quote.status)) throw new QuoteInputError('لا يمكن إرسال المستند في حالته الحالية')
  const { subject, html } = renderQuoteEmail(quote)
  const pdf = await renderQuotePdf(quote)
  const sent = await sendEmail(quoteRecipients(quote.buyer), subject, html,
    [{ filename: quoteFilename(quote), content: pdf.toString('base64'), contentType: 'application/pdf' }],
    'nukhba', `company-quote:${quote.id}:${quote.revision}:${quote.send_count}`)
  if (!sent) return { quote, sent: false }

  const now = new Date().toISOString()
  const first = quote.status === 'draft'
  const { data, error } = await (await table()).update({
    send_count: quote.send_count + 1, sent_at: now,
    ...(first && { status: 'sent', status_changed_at: now }),
    events: [...quote.events, event(first ? 'sent' : quote.status, 'admin', quote.send_count ? 'أُعيد الإرسال بالبريد' : 'أُرسل بالبريد')],
  }).eq('id', quote.id).eq('revision', quote.revision).eq('send_count', quote.send_count).eq('status', quote.status).select('*').maybeSingle()
  if (error) throw error
  // The company may have answered in the same moment; its answer stays.
  return { quote: data ? row(data) : await quoteById(quote.id), sent: true }
}

async function moveQuote(quote: CompanyQuote, status: QuoteStatus, entry: QuoteEvent) {
  const { data, error } = await (await table()).update({
    status, status_changed_at: entry.at, events: [...quote.events, entry],
    ...(status === 'accepted' && quote.status !== 'paid' && { accepted_at: entry.at }),
    paid_at: status === 'paid' ? entry.at : null, payment_method: status === 'paid' ? 'تحويل بنكي' : null,
  }).eq('id', quote.id).eq('status', quote.status).eq('revision', quote.revision).select('*').maybeSingle()
  if (error?.message === 'company_quote_request_started') throw new QuoteInputError('تغيّرت حالة الطلب المرتبط، فلا يمكن إلغاء تسجيل السداد. عالجه من صفحة الطلب.')
  if (error) throw error
  if (!data) throw new QuoteInputError(STALE)
  return row(data)
}

/** Payment by transfer is recorded here. `from` is the status the administrator was looking at. */
export async function setQuoteStatus(id: string, from: string, status: QuoteStatus, note: string) {
  const quote = await quoteById(id)
  if (quote.status !== from) throw new QuoteInputError(STALE)
  if (!nextStatuses(quote).includes(status)) throw new QuoteInputError('لا يمكن النقل إلى هذه الحالة')
  if (quote.moyasar_payment_id) throw new QuoteInputError('هذا المستند مدفوع إلكترونيًا. لإرجاع المبلغ استخدم الاسترجاع من صفحة الطلب.')
  return moveQuote(quote, status, event(status, 'admin', note))
}

export async function answerQuote(token: string, revision: number, accepted: boolean, name: string, note: string) {
  const quote = await quoteByToken(token)
  if (!quote || quote.kind !== 'quote') throw new QuoteInputError('العرض غير متاح')
  if (quote.revision !== revision) throw new QuoteInputError('تم تحديث العرض. حدّث الصفحة وراجع النسخة الجديدة.')
  if (!OPEN_STATUSES.includes(quote.status)) throw new QuoteInputError('سُجّل الرد على هذا العرض من قبل')
  if (isExpired(quote)) throw new QuoteInputError('انتهت صلاحية العرض. تواصل معنا لتجديده.')
  const status = accepted ? 'accepted' : 'rejected'
  const updated = await moveQuote(quote, status, event(status, 'company', note ? `${name}: ${note}` : name))
  const mail = renderQuoteAnswerEmail(updated, accepted, name, note)
  await sendEmail(adminEmail(), mail.subject, mail.html, undefined, 'nukhba', `company-quote-answer:${quote.id}:${quote.revision}:${status}:${quote.events.length}`)
  return updated
}

export type QuotePaymentResult = 'paid' | 'not_paid' | 'needs_review'

/**
 * Records an online payment after asking Moyasar about it. Called by the webhook and by the company's
 * return to the site, in any order and any number of times. Throws when it could not be recorded, so it is retried.
 */
export async function settleQuotePayment(paymentId: string, expectedQuoteId?: string): Promise<QuotePaymentResult> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(paymentId)) throw new QuoteInputError('معرّف الدفعة غير صحيح')
  const response = await fetch(`${MOYASAR_API_URL}/payments/${paymentId}`, { headers: { Authorization: buildAuthHeader() }, cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`Moyasar answered ${response.status} for a quote payment`)
  const payment = await response.json() as MoyasarPayment
  const quoteId = payment.metadata?.resource_type === 'company_quote' ? String(payment.metadata.quote_id ?? '') : ''
  if (!quoteId || (expectedQuoteId && quoteId !== expectedQuoteId)) throw new QuoteInputError('الدفعة لا تخص هذا العرض')
  if (payment.status !== 'paid') return 'not_paid'

  // The quote may change while the payment is being recorded; look again rather than lose it.
  for (let attempt = 0; attempt < 3; attempt++) {
    const quote = await quoteById(quoteId)
    if (quote.moyasar_payment_id === payment.id) return 'paid'
    if (quote.events.some(entry => entry.payment === payment.id)) return 'needs_review'
    const at = new Date().toISOString()
    const method = payment.source?.type === 'applepay' ? 'Apple Pay' : `${payment.source?.company?.toUpperCase() ?? 'CARD'} ***${payment.source?.number?.slice(-4) ?? '****'}`
    const expected = ['accepted', ...OPEN_STATUSES].includes(quote.status) && !quote.moyasar_payment_id
      && payment.currency === 'SAR' && payment.amount === halalas(quote.total)
    const entry: QuoteEvent = {
      at, by: 'company', payment: payment.id, status: expected ? 'paid' : quote.status,
      note: expected ? `دُفع إلكترونيًا (${method})` : `وصلت دفعة إلكترونية بمبلغ ${payment.amount / 100} ${payment.currency} لا تطابق الحالة أو المبلغ، وتحتاج مراجعة. رقمها في ميسر: ${payment.id}`,
    }
    const { data, error } = await (await table()).update({
      events: [...quote.events, entry],
      ...(expected && { status: 'paid', status_changed_at: at, accepted_at: quote.accepted_at ?? at, paid_at: at, moyasar_payment_id: payment.id, payment_method: method }),
    }).eq('id', quote.id).eq('status', quote.status).eq('revision', quote.revision).eq('total', quote.total)
      .not('events', 'cs', JSON.stringify([{ payment: payment.id }])).select('*').maybeSingle()
    if (error) throw error
    if (!data) continue

    const notice = renderQuotePaymentEmail(row(data), entry.note!, expected)
    await sendEmail(adminEmail(), notice.subject, notice.html, undefined, 'nukhba', `company-quote-payment:${payment.id}`)
    if (expected) {
      const paid = row(data)
      const receipt = renderQuoteReceiptEmail(paid)
      // The payment is already recorded; a drawing failure must not turn it into a retry.
      const pdf = await renderQuotePdf(paid).catch(error => { console.error('[COMPANY_QUOTE_RECEIPT]', error); return null })
      await sendEmail(quoteRecipients(quote.buyer), receipt.subject, receipt.html, pdf ? [{ filename: quoteFilename(paid), content: pdf.toString('base64'), contentType: 'application/pdf' }] : undefined, 'nukhba', `company-quote-receipt:${payment.id}`)
    }
    return expected ? 'paid' : 'needs_review'
  }
  throw new Error('The quote kept changing while its payment was being recorded')
}
