import { validateEmail } from '../email-validation'

export type QuoteStatus = 'draft' | 'sent' | 'negotiating' | 'accepted' | 'paid' | 'rejected' | 'cancelled'

export interface QuoteBuyer {
  company: string
  contact: string
  email: string
  /** Others who receive the same emails. */
  extraEmails?: string[]
  phone: string
  unifiedNumber: string
  vatNumber?: string
  address: string
}
export interface QuoteItem { description: string; detail: string; quantity: number; unitPrice: number }
export type QuoteKind = 'quote' | 'invoice'
export interface QuoteInput {
  /** An invoice is for work already done. The kind is fixed once the document has a number. */
  kind: QuoteKind
  buyer: QuoteBuyer
  title: string
  message: string
  items: QuoteItem[]
  notes: string
  validUntil: string
}
export interface QuoteEvent { at: string; status: QuoteStatus; by: 'admin' | 'company'; note?: string; payment?: string }

/** A row of public.company_quotes. */
export interface CompanyQuote {
  id: string
  kind: QuoteKind
  number: string
  token: string
  buyer: QuoteBuyer
  title: string
  message: string
  items: QuoteItem[]
  notes: string
  total: number
  issued_at: string
  valid_until: string
  status: QuoteStatus
  status_changed_at: string
  events: QuoteEvent[]
  revision: number
  send_count: number
  sent_at: string | null
  accepted_at: string | null
  paid_at: string | null
  /** Set only by a card or Apple Pay payment that Moyasar confirmed. */
  moyasar_payment_id: string | null
  payment_method: string | null
}

export const QUOTE_SELLER = {
  name: 'شركة تواصل النخبة للدعاية والإعلان',
  brand: 'تواصل النخبة',
  tagline: 'للدعاية والإعلان',
  address: 'طريق الملك عبدالله بن عبدالعزيز، حي الملك سلمان، الرياض',
  unifiedNumber: '7042572656',
  email: 'support@nukhba.media',
  phone: '+966 54 327 8747',
  whatsapp: 'https://wa.me/966543278747',
  site: 'https://nukhba.media',
} as const

export const QUOTE_STATUS: Record<QuoteStatus, string> = {
  draft: 'لم يُرسل',
  sent: 'مُرسل، بانتظار الرد',
  negotiating: 'قيد التفاوض',
  accepted: 'معتمد، بانتظار السداد',
  paid: 'مدفوع',
  rejected: 'مرفوض',
  cancelled: 'ملغي',
}

/** What the administrator may set by hand. Approval never means payment: that is recorded here by hand, or by a confirmed online payment. */
export const QUOTE_TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
  draft: ['cancelled'],
  sent: ['negotiating', 'accepted', 'rejected', 'cancelled'],
  negotiating: ['sent', 'accepted', 'rejected', 'cancelled'],
  accepted: ['paid', 'negotiating', 'cancelled'],
  paid: ['accepted'],
  rejected: ['negotiating', 'accepted', 'cancelled'],
  cancelled: ['negotiating'],
}
/** An invoice needs no approval: it waits for payment only. */
const INVOICE_TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
  draft: ['cancelled'], sent: ['paid', 'cancelled'], paid: ['sent'], negotiating: [], accepted: [], rejected: [], cancelled: [],
}
export const nextStatuses = (quote: Pick<CompanyQuote, 'kind' | 'status'>) => (quote.kind === 'invoice' ? INVOICE_TRANSITIONS : QUOTE_TRANSITIONS)[quote.status]
const INVOICE_STATUS: Partial<Record<QuoteStatus, string>> = { draft: 'لم تُرسل', sent: 'مُرسلة، بانتظار السداد', paid: 'مدفوعة', cancelled: 'ملغاة' }
export const statusLabel = (kind: QuoteKind, status: QuoteStatus) => (kind === 'invoice' && INVOICE_STATUS[status]) || QUOTE_STATUS[status]
/** The words that differ between the two documents. */
export const DOCUMENT_TEXT = {
  quote: { name: 'عرض سعر', the: 'عرض السعر', number: 'رقم العرض', issued: 'تاريخ العرض', until: 'صالح حتى', buyer: 'مقدّم إلى' },
  invoice: { name: 'فاتورة', the: 'الفاتورة', number: 'رقم الفاتورة', issued: 'تاريخ الإصدار', until: 'آخر موعد للسداد', buyer: 'العميل' },
} as const
export const EDITABLE_STATUSES: QuoteStatus[] = ['draft', 'sent', 'negotiating', 'rejected']
/** Statuses in which the company can still answer. */
export const OPEN_STATUSES: QuoteStatus[] = ['sent', 'negotiating']
export const MAX_EXTRA_EMAILS = 9
export const quoteRecipients = (buyer: QuoteBuyer) => [buyer.email, ...(buyer.extraEmails ?? [])]
/** Stands in for the token of a document that has not been saved yet. */
export const PREVIEW_TOKEN = '0'.repeat(32)
export const MAX_ITEMS = 20

export class QuoteInputError extends Error {}

export const riyadhToday = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })
export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)
export const isExpired = (quote: Pick<CompanyQuote, 'kind' | 'status' | 'valid_until'>, today = riyadhToday()) =>
  quote.kind === 'quote' && OPEN_STATUSES.includes(quote.status) && quote.valid_until < today

/** An unpaid invoice past its date is late, but still due. */
export const isOverdue = (quote: Pick<CompanyQuote, 'kind' | 'status' | 'valid_until'>, today = riyadhToday()) =>
  quote.kind === 'invoice' && quote.status === 'sent' && quote.valid_until < today

/** A company may pay an open quote directly, or one it approved earlier even after its last day. */
export const isPayable = (quote: Pick<CompanyQuote, 'kind' | 'status' | 'valid_until' | 'moyasar_payment_id'>, today = riyadhToday()) =>
  !quote.moyasar_payment_id && (quote.status === 'accepted' || (OPEN_STATUSES.includes(quote.status) && !isExpired(quote, today)))

const riyadh = { calendar: 'gregory', numberingSystem: 'latn', timeZone: 'Asia/Riyadh' } as const
export const quoteDay = (value: string) => new Intl.DateTimeFormat('ar-SA', { ...riyadh, day: 'numeric', month: 'long', year: 'numeric' })
  .format(new Date(value.length === 10 ? `${value}T12:00:00+03:00` : value))
export const quoteNumberText = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const quoteAmount = (value: number) => `${quoteNumberText(value)} ر.س`

export const halalas = (value: number) => Math.round(value * 100)
export const lineTotal = (item: Pick<QuoteItem, 'quantity' | 'unitPrice'>) => item.quantity * halalas(item.unitPrice) / 100
export const quoteTotal = (items: Pick<QuoteItem, 'quantity' | 'unitPrice'>[]) =>
  items.reduce((sum, item) => sum + item.quantity * halalas(item.unitPrice), 0) / 100

export const quotePagePath = (token: string) => `/quote/${token}`
export const quotePayPath = (token: string) => `${quotePagePath(token)}#pay`
export const quotePdfPath = (token: string) => `/api/quote/${token}/pdf`

function field(value: unknown, label: string, max: number, required = false) {
  const text = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim() : ''
  if (required && !text) throw new QuoteInputError(`${label} مطلوب`)
  if (text.length > max) throw new QuoteInputError(`${label}: الحد الأقصى ${max} حرفًا`)
  return text
}
const line = (value: unknown, label: string, max: number, required = false) => field(value, label, max, required).replace(/\s+/g, ' ')

export function parseQuoteInput(raw: unknown, today = riyadhToday()): QuoteInput {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const source = (body.buyer && typeof body.buyer === 'object' ? body.buyer : {}) as Record<string, unknown>
  const kind: QuoteKind = body.kind === 'invoice' ? 'invoice' : 'quote'
  const words = kind === 'invoice' ? { total: 'الفاتورة', until: 'آخر موعد للسداد', title: 'عنوان الفاتورة' } : { total: 'العرض', until: 'تاريخ صلاحية العرض', title: 'عنوان العرض' }
  const buyer: QuoteBuyer = {
    company: line(source.company, 'اسم الشركة', 120, true),
    contact: line(source.contact, 'اسم المسؤول', 80),
    email: line(source.email, 'البريد الإلكتروني', 160, true).toLowerCase(),
    phone: line(source.phone, 'رقم الجوال', 25),
    unifiedNumber: line(source.unifiedNumber, 'الرقم الموحد أو السجل التجاري', 20),
    vatNumber: line(source.vatNumber, 'الرقم الضريبي', 40).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[\s-]/g, ''),
    address: line(source.address, 'العنوان', 160),
  }
  if (buyer.vatNumber && !/^3\d{13}3$/.test(buyer.vatNumber)) throw new QuoteInputError('الرقم الضريبي 15 رقمًا، يبدأ بالرقم 3 وينتهي به')
  const extra = (Array.isArray(source.extraEmails) ? source.extraEmails : []).map(value => line(value, 'البريد الإلكتروني', 160).toLowerCase()).filter(Boolean)
  buyer.extraEmails = [...new Set(extra)].filter(value => value !== buyer.email)
  if (buyer.extraEmails.length > MAX_EXTRA_EMAILS) throw new QuoteInputError(`الحد الأقصى ${MAX_EXTRA_EMAILS + 1} إيميلات`)
  for (const address of quoteRecipients(buyer)) {
    const email = validateEmail(address)
    // One plain address in each field: separators would turn it into several recipients.
    if (!email.valid || /[,;<>"()]/.test(address)) throw new QuoteInputError(`${email.error ?? 'صيغة البريد الإلكتروني غير صحيحة'}: ${address}`)
  }

  const rows = Array.isArray(body.items) ? body.items : []
  if (!rows.length) throw new QuoteInputError('أضف بندًا واحدًا على الأقل')
  if (rows.length > MAX_ITEMS) throw new QuoteInputError(`الحد الأقصى ${MAX_ITEMS} بندًا`)
  const items = rows.map((value, index): QuoteItem => {
    const item = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
    const quantity = Number(item.quantity), unitPrice = Number(item.unitPrice)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) throw new QuoteInputError(`كمية البند ${index + 1} يجب أن تكون عددًا صحيحًا من 1 فأكثر`)
    if (item.unitPrice === '' || item.unitPrice == null || !Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 10_000_000) throw new QuoteInputError(`سعر البند ${index + 1} غير صالح`)
    return {
      description: line(item.description, `وصف البند ${index + 1}`, 120, true),
      detail: line(item.detail, `تفاصيل البند ${index + 1}`, 300),
      quantity, unitPrice: halalas(unitPrice) / 100,
    }
  })
  const total = quoteTotal(items)
  if (total <= 0) throw new QuoteInputError(`إجمالي ${words.total} يجب أن يكون أكبر من صفر`)
  if (total > 100_000_000) throw new QuoteInputError(`إجمالي ${words.total} أكبر من الحد المسموح`)

  const validUntil = typeof body.validUntil === 'string' ? body.validUntil : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil) || Number.isNaN(Date.parse(validUntil)) || addDays(validUntil, 0) !== validUntil) throw new QuoteInputError(`حدد ${words.until}`)
  if (validUntil < today) throw new QuoteInputError(`${words.until} مضى`)
  if (validUntil > addDays(today, 365)) throw new QuoteInputError(`${words.until} لا يتجاوز سنة`)
  return {
    kind, buyer, items, validUntil,
    title: line(body.title, words.title, 100, true),
    message: field(body.message, 'رسالة الإيميل', 1000),
    notes: field(body.notes, 'الشروط والملاحظات', 1500),
  }
}
