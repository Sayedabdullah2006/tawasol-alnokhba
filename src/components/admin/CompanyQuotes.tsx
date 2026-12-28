'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Button from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import StatusPill from '@/components/admin/ui/StatusPill'
import { useExtras } from '@/lib/hooks'
import type { PillTone } from '@/lib/admin/status'
import {
  DOCUMENT_TEXT, EDITABLE_STATUSES, MAX_EXTRA_EMAILS, MAX_ITEMS, OPEN_STATUSES, QUOTE_STATUS, addDays, isExpired, isOverdue, lineTotal, nextStatuses, quoteAmount, quoteDay, quotePagePath, quotePdfPath, quoteRecipients, quoteTotal, riyadhToday, statusLabel,
  type CompanyQuote, type QuoteBuyer, type QuoteKind, type QuoteStatus,
} from '@/lib/company-quote/model'

type FormItem = { description: string; detail: string; quantity: string; unitPrice: string }
type Form = { kind: QuoteKind; buyer: QuoteBuyer; title: string; message: string; items: FormItem[]; notes: string; validUntil: string }
type Preview = { subject: string; html: string; pdfUrl: string; images: string[] }
type View = 'list' | 'form' | 'preview'

const TONES: Record<QuoteStatus, PillTone> = { draft: 'neutral', sent: 'info', negotiating: 'warning', accepted: 'success', paid: 'success', rejected: 'danger', cancelled: 'neutral' }
const ENDPOINT = '/api/admin/company-quotes'
const emptyItem = (): FormItem => ({ description: '', detail: '', quantity: '1', unitPrice: '' })
const emptyForm = (): Form => ({
  kind: 'quote',
  buyer: { company: '', contact: '', email: '', extraEmails: [], phone: '', unifiedNumber: '', vatNumber: '', address: '' },
  title: '', message: '', items: [emptyItem()], notes: '', validUntil: addDays(riyadhToday(), 14),
})
const formFrom = (quote: CompanyQuote): Form => ({
  kind: quote.kind, buyer: { ...quote.buyer }, title: quote.title, message: quote.message, notes: quote.notes,
  items: quote.items.map(item => ({ ...item, quantity: String(item.quantity), unitPrice: String(item.unitPrice) })),
  validUntil: quote.valid_until < riyadhToday() ? addDays(riyadhToday(), 14) : quote.valid_until,
})
const inputClass = 'mt-1 w-full rounded-lg border border-[var(--hairline)] bg-white px-3 py-2.5 text-sm text-[var(--dark)] outline-none focus:border-[var(--info)] focus:ring-2 focus:ring-[var(--info-soft)]'
const labelClass = 'block text-xs font-bold text-[var(--dark)]'
const linkClass = 'inline-flex min-h-9 items-center rounded-md px-2 py-1.5 text-xs font-bold text-[var(--light)] hover:bg-[var(--surface-2)] disabled:opacity-50'

async function call(body?: unknown) {
  const response = await fetch(ENDPOINT, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'تعذّر الاتصال بالخادم')
  return data
}
const reason = (error: unknown) => error instanceof TypeError ? 'تعذّر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.' : error instanceof Error ? error.message : 'حدث خطأ غير متوقع'

/** Writes, previews, sends and follows price quotes for companies, without needing an existing request. */
export default function CompanyQuotes() {
  const { showToast } = useToast()
  const { extras } = useExtras()
  const dialog = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState<View>('list')
  const [quotes, setQuotes] = useState<CompanyQuote[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [filter, setFilter] = useState<QuoteStatus | ''>('')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<Form>(emptyForm)
  // The id is fixed before sending, so a repeated press reaches the same quote.
  const [target, setTarget] = useState<{ id: string; revision: number | null; number?: string } | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [previewTab, setPreviewTab] = useState<'document' | 'email'>('document')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [moving, setMoving] = useState<{ id: string; status: QuoteStatus; note: string } | null>(null)

  const load = useCallback(async () => {
    try { setQuotes((await call()).quotes); setLoadError('') } catch (failure) { setLoadError(reason(failure)) }
  }, [])
  const open = useCallback((next: View) => {
    setView(next)
    setError('')
    if (!dialog.current?.open) dialog.current?.showModal()
    void load()
  }, [load])

  // The notification email links here with ?quotes=1.
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('quotes')) return
    url.searchParams.delete('quotes')
    window.history.replaceState(window.history.state, '', url)
    const timer = window.setTimeout(() => open('list'), 0)
    return () => window.clearTimeout(timer)
  }, [open])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.pdfUrl) }, [preview])

  const start = (next: Form, existing?: CompanyQuote) => {
    setForm(next)
    setTarget(existing ? { id: existing.id, revision: existing.revision, number: existing.number } : { id: crypto.randomUUID(), revision: null })
    open('form')
  }
  const store = (quote: CompanyQuote) => setQuotes(current => current?.some(item => item.id === quote.id)
    ? current.map(item => item.id === quote.id ? quote : item) : [quote, ...(current ?? [])])
  const setBuyer = (key: keyof QuoteBuyer, value: string) => setForm(current => ({ ...current, buyer: { ...current.buyer, [key]: value } }))
  const setItem = (index: number, patch: Partial<FormItem>) => setForm(current => ({ ...current, items: current.items.map((item, at) => at === index ? { ...item, ...patch } : item) }))
  const total = quoteTotal(form.items.map(item => ({ quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0 })))

  const showPreview = async () => {
    setBusy('preview'); setError('')
    try {
      const data = await call({ action: 'preview', ...target, quote: form })
      const bytes = Uint8Array.from(atob(data.pdf), character => character.charCodeAt(0))
      setPreviewTab('document')
      setPreview({ subject: data.subject, html: data.html, images: data.images, pdfUrl: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })) })
      setView('preview')
    } catch (failure) { setError(reason(failure)) } finally { setBusy('') }
  }
  const finish = (data: { quote: CompanyQuote; sent: boolean }) => {
    store(data.quote)
    if (data.sent) showToast(`أُرسل ${data.quote.number} إلى ${quoteRecipients(data.quote.buyer).join('، ')}`)
    else showToast(`لم يُرسل البريد. ${DOCUMENT_TEXT[data.quote.kind].the} ${data.quote.number} محفوظ في القائمة، ويمكنك إعادة المحاولة من القائمة.`, 'error')
  }
  const send = async () => {
    setBusy('send'); setError('')
    try {
      finish(await call({ action: 'send', ...target, quote: form }))
      setForm(emptyForm()); setTarget(null); setPreview(null); setFilter(''); setSearch(''); setView('list')
    } catch (failure) { setError(reason(failure)) } finally { setBusy('') }
  }
  const resend = async (quote: CompanyQuote) => {
    if (quote.status !== 'draft' && !window.confirm(`إعادة إرسال ${quote.number} إلى ${quoteRecipients(quote.buyer).join('، ')}؟`)) return
    setBusy(quote.id); setError('')
    try { finish(await call({ action: 'resend', id: quote.id })) } catch (failure) { setError(reason(failure)) } finally { setBusy('') }
  }
  const saveStatus = async (quote: CompanyQuote) => {
    if (!moving) return
    setBusy(quote.id); setError('')
    try {
      store((await call({ action: 'status', id: quote.id, from: quote.status, status: moving.status, note: moving.note })).quote)
      setMoving(null)
      showToast(`أصبحت حالة ${quote.number}: ${statusLabel(quote.kind, moving.status)}`)
    } catch (failure) { setError(reason(failure)); void load() } finally { setBusy('') }
  }
  const copyLink = async (quote: CompanyQuote) => {
    try { await navigator.clipboard.writeText(window.location.origin + quotePagePath(quote.token)); showToast('نُسخ الرابط') } catch { showToast('تعذّر نسخ الرابط', 'error') }
  }

  const visible = useMemo(() => {
    const words = search.trim().toLowerCase()
    return (quotes ?? []).filter(quote => (!filter || quote.status === filter)
      && (!words || [quote.number, quote.title, quote.buyer.company, quote.buyer.contact, ...quoteRecipients(quote.buyer)].some(value => value.toLowerCase().includes(words))))
  }, [quotes, filter, search])
  // The list comes newest first, so each company keeps its latest details.
  const companies = useMemo(() => {
    const known = new Map<string, QuoteBuyer>()
    for (const { buyer } of quotes ?? []) if (!known.has(buyer.company)) known.set(buyer.company, buyer)
    return [...known.values()].sort((a, b) => a.company.localeCompare(b.company, 'ar'))
  }, [quotes])
  // Services typed here before are offered again with their latest price. They stay on this page: the publishing catalogue is untouched.
  const services = useMemo(() => {
    const known = new Map(extras.map(extra => [extra.name_ar, extra.default_price]))
    for (const { items } of quotes ?? []) for (const item of items) if (!known.has(item.description)) known.set(item.description, item.unitPrice)
    return known
  }, [extras, quotes])
  const count = (status: QuoteStatus) => quotes?.filter(quote => quote.status === status).length ?? 0
  const extraEmails = form.buyer.extraEmails ?? []
  const setExtraEmails = (next: string[]) => setForm({ ...form, buyer: { ...form.buyer, extraEmails: next } })
  const heading = view === 'list' ? 'عروض الأسعار والفواتير' : view === 'preview' ? 'معاينة قبل الإرسال' : target?.number ? `تعديل ${target.number}` : form.kind === 'invoice' ? 'فاتورة جديدة لشركة' : 'عرض سعر جديد لشركة'

  return <>
    <Button onClick={() => target ? open('form') : start(emptyForm())}>إرسال عرض سعر أو فاتورة</Button>
    <Button variant="outline" onClick={() => open('list')}>متابعة العروض والفواتير</Button>

    <dialog ref={dialog} aria-labelledby="company-quotes-title" className="m-auto h-dvh max-h-dvh w-full max-w-4xl flex-col overflow-hidden bg-white p-0 text-[var(--dark)] backdrop:bg-black/50 open:flex sm:h-[92dvh] sm:rounded-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3 sm:px-6">
        <h2 id="company-quotes-title" className="text-lg font-black">{heading}</h2>
        <div className="flex gap-1">
          {view === 'list' && <Button size="sm" className="whitespace-nowrap" onClick={() => start(emptyForm())}>جديد</Button>}
          {view === 'form' && <Button size="sm" variant="ghost" onClick={() => { setError(''); setView('list') }}>القائمة السابقة</Button>}
          <Button size="sm" variant="ghost" onClick={() => dialog.current?.close()}>إغلاق</Button>
        </div>
      </header>
      {error && <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-800 sm:px-6">{error}</p>}

      {view === 'list' && <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {quotes && quotes.length > 0 && <div className="mb-4 space-y-3">
          <input type="search" aria-label="بحث في العروض والفواتير" placeholder="بحث بالشركة أو الرقم…" value={search} onChange={event => setSearch(event.target.value)} className={inputClass} />
          <div className="flex gap-2 overflow-x-auto pb-1" aria-label="تصفية حسب الحالة">
            {(['', ...Object.keys(QUOTE_STATUS)] as (QuoteStatus | '')[]).filter(status => !status || count(status)).map(status => (
              <button key={status || 'all'} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-bold ${filter === status ? 'border-[var(--green)] bg-[var(--green)] text-white' : 'border-[var(--hairline)] hover:bg-[var(--surface-2)]'}`}>
                {status ? `${QUOTE_STATUS[status].split('،')[0]} (${count(status)})` : `الكل (${quotes.length})`}
              </button>
            ))}
          </div>
        </div>}
        {loadError ? <div role="alert" className="py-16 text-center text-sm"><p>{loadError}</p><button type="button" className={linkClass} onClick={() => void load()}>إعادة المحاولة</button></div>
          : !quotes ? <p className="py-16 text-center text-sm text-[var(--muted)]">جارٍ التحميل…</p>
          : !quotes.length ? <p className="py-16 text-center text-sm text-[var(--muted)]">لم ترسل أي عرض سعر أو فاتورة بعد. ابدأ من «جديد».</p>
          : !visible.length ? <p className="py-16 text-center text-sm text-[var(--muted)]">لا توجد نتائج مطابقة.</p>
          : <ul className="space-y-3">{visible.map(quote => {
            const waiting = busy === quote.id
            const last = quote.events.at(-1)
            return <li key={quote.id} className="rounded-xl border border-[var(--hairline)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><p className="font-black [overflow-wrap:anywhere]">{quote.buyer.company}</p><p className="text-sm text-[var(--muted)] [overflow-wrap:anywhere]">{quote.title}</p></div>
                <div className="text-left"><p className="font-black"><bdi>{quoteAmount(quote.total)}</bdi></p><p className="text-xs text-[var(--muted)]">{DOCUMENT_TEXT[quote.kind].name} <bdi>{quote.number}</bdi></p></div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                <StatusPill label={statusLabel(quote.kind, quote.status)} tone={TONES[quote.status]} />
                {isExpired(quote) && <StatusPill label="انتهت الصلاحية" tone="danger" />}
                {isOverdue(quote) && <StatusPill label="متأخرة عن السداد" tone="danger" />}
                <span>{quote.sent_at ? `أُرسل ${quoteDay(quote.sent_at)}` : `أُنشئ ${quoteDay(quote.issued_at)}`}، {DOCUMENT_TEXT[quote.kind].until} {quoteDay(quote.valid_until)}</span>
                {quote.paid_at && <span>سُجّل السداد {quoteDay(quote.paid_at)}{quote.payment_method && `، ${quote.payment_method}`}</span>}
              </div>
              {last?.note && <p className="mt-2 text-xs text-[var(--muted)] [overflow-wrap:anywhere]">{last.by === 'company' ? 'رد الشركة' : 'آخر تحديث'}: {last.note}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-[var(--hairline)] pt-2">
                {quote.status === 'paid' && <a className={linkClass} href={`/admin/requests/${quote.id}`}>فتح الطلب</a>}
                {nextStatuses(quote).length > 0 && <button type="button" disabled={waiting} className={linkClass} aria-expanded={moving?.id === quote.id} onClick={() => setMoving(moving?.id === quote.id ? null : { id: quote.id, status: nextStatuses(quote)[0], note: '' })}>تغيير الحالة</button>}
                {(quote.status === 'draft' || OPEN_STATUSES.includes(quote.status)) && !isExpired(quote) && <button type="button" disabled={waiting} className={linkClass} onClick={() => void resend(quote)}>{waiting ? 'جارٍ التنفيذ…' : quote.status === 'draft' ? 'إرسال الآن' : 'إعادة الإرسال'}</button>}
                {EDITABLE_STATUSES.includes(quote.status) && <button type="button" disabled={waiting} className={linkClass} onClick={() => start(formFrom(quote), quote)}>تعديل وإرسال</button>}
                <button type="button" className={linkClass} onClick={() => start(formFrom(quote))}>نسخ كمستند جديد</button>
                {quote.status !== 'draft' && <><a className={linkClass} href={quotePdfPath(quote.token)} target="_blank" rel="noopener">PDF</a><button type="button" className={linkClass} onClick={() => void copyLink(quote)}>نسخ الرابط</button></>}
              </div>
              {moving?.id === quote.id && <div className="mt-2 rounded-lg bg-[var(--surface-2)] p-3">
                <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
                  <label className={labelClass}>الحالة الجديدة<select value={moving.status} onChange={event => setMoving({ ...moving, status: event.target.value as QuoteStatus })} className={inputClass}>{nextStatuses(quote).map(status => <option key={status} value={status}>{statusLabel(quote.kind, status)}</option>)}</select></label>
                  <label className={labelClass}>ملاحظة (اختياري)<input value={moving.note} maxLength={500} onChange={event => setMoving({ ...moving, note: event.target.value })} className={inputClass} /></label>
                  <Button size="sm" loading={waiting} onClick={() => void saveStatus(quote)}>حفظ الحالة</Button>
                </div>
                {quote.events.length > 0 && <ol className="mt-3 space-y-1 border-t border-[var(--hairline)] pt-2 text-xs text-[var(--muted)]">{[...quote.events].reverse().map((entry, index) => <li key={index} className="[overflow-wrap:anywhere]">{quoteDay(entry.at)}: {statusLabel(quote.kind, entry.status)} ({entry.by === 'company' ? 'الشركة' : 'الإدارة'}){entry.note && `، ${entry.note}`}</li>)}</ol>}
              </div>}
            </li>
          })}</ul>}
      </div>}

      {view === 'form' && <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => { event.preventDefault(); void showPreview() }}>
        <div className="flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
          {/* The number is given once, so a saved document keeps its kind. */}
          {!target?.number && <fieldset><legend className="mb-3 font-black">هل تم العمل؟</legend>
            <div className="grid gap-3 sm:grid-cols-2">{([['quote', 'لم يتم بعد', 'يصدر عرض سعر للاعتماد أو الدفع'], ['invoice', 'نعم، تم العمل', 'تصدر فاتورة مستحقة السداد']] as const).map(([kind, label, hint]) => (
              <label key={kind} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${form.kind === kind ? 'border-[var(--green)] bg-[var(--info-soft)]' : 'border-[var(--hairline)]'}`}>
                <input type="radio" name="company-quote-kind" className="mt-1" checked={form.kind === kind} onChange={() => setForm({ ...form, kind })} />
                <span><span className="block font-bold">{label}</span><span className="text-xs text-[var(--muted)]">{hint}</span></span>
              </label>
            ))}</div>
          </fieldset>}
          <fieldset><legend className="mb-3 font-black">بيانات الشركة</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {companies.length > 0 && <label className={`${labelClass} sm:col-span-2`}>اختر شركة سابقة لتعبئة بياناتها
                <select value={companies.some(buyer => buyer.company === form.buyer.company) ? form.buyer.company : ''} className={inputClass}
                  onChange={event => { const chosen = companies.find(buyer => buyer.company === event.target.value); setForm({ ...form, buyer: chosen ? { ...chosen } : emptyForm().buyer }) }}>
                  <option value="">شركة جديدة</option>
                  {companies.map(buyer => <option key={buyer.company} value={buyer.company}>{buyer.company}</option>)}
                </select>
              </label>}
              <label className={labelClass}>اسم الشركة *<input required maxLength={120} value={form.buyer.company} onChange={event => setBuyer('company', event.target.value)} className={inputClass} /></label>
              <label className={labelClass}>البريد الإلكتروني *<input required type="email" dir="ltr" maxLength={160} value={form.buyer.email} onChange={event => setBuyer('email', event.target.value)} className={`${inputClass} text-right`} /></label>
              <div className="space-y-2 sm:col-span-2">
                {extraEmails.map((email, index) => <div key={index} className="flex items-end gap-2">
                  <label className={`${labelClass} min-w-0 flex-1`}>إيميل إضافي {index + 1}<input required type="email" dir="ltr" maxLength={160} value={email} onChange={event => setExtraEmails(extraEmails.map((value, i) => i === index ? event.target.value : value))} className={`${inputClass} text-right`} /></label>
                  <button type="button" className={linkClass} aria-label={`حذف الإيميل الإضافي ${index + 1}`} onClick={() => setExtraEmails(extraEmails.filter((_, i) => i !== index))}>حذف</button>
                </div>)}
                {extraEmails.length < MAX_EXTRA_EMAILS && <button type="button" className={linkClass} onClick={() => setExtraEmails([...extraEmails, ''])}>إضافة إيميل آخر يصله المستند</button>}
              </div>
              <label className={labelClass}>اسم المسؤول<input maxLength={80} value={form.buyer.contact} onChange={event => setBuyer('contact', event.target.value)} className={inputClass} /></label>
              <label className={labelClass}>الجوال<input type="tel" dir="ltr" maxLength={25} value={form.buyer.phone} onChange={event => setBuyer('phone', event.target.value)} className={`${inputClass} text-right`} /></label>
              <label className={labelClass}>الرقم الموحد أو السجل التجاري<input inputMode="numeric" dir="ltr" maxLength={20} value={form.buyer.unifiedNumber} onChange={event => setBuyer('unifiedNumber', event.target.value)} className={`${inputClass} text-right`} /></label>
              <label className={labelClass}>الرقم الضريبي<input inputMode="numeric" dir="ltr" maxLength={40} value={form.buyer.vatNumber ?? ''} onChange={event => setBuyer('vatNumber', event.target.value)} className={`${inputClass} text-right`} /></label>
              <label className={`${labelClass} sm:col-span-2`}>العنوان<input maxLength={160} value={form.buyer.address} onChange={event => setBuyer('address', event.target.value)} className={inputClass} /></label>
            </div>
          </fieldset>

          <fieldset><legend className="mb-3 font-black">تفاصيل {DOCUMENT_TEXT[form.kind].the}</legend>
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
              <label className={labelClass}>{form.kind === 'invoice' ? 'عنوان الفاتورة' : 'عنوان العرض'} *<input required maxLength={100} placeholder="مثال: حملة إعلامية لإطلاق المنتج" value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} className={inputClass} /></label>
              <label className={labelClass}>{DOCUMENT_TEXT[form.kind].until} *<input required type="date" min={riyadhToday()} value={form.validUntil} onChange={event => setForm({ ...form, validUntil: event.target.value })} className={inputClass} /></label>
            </div>
            <datalist id="company-quote-services">{[...services].map(([name, price]) => <option key={name} value={name}>{quoteAmount(price)}</option>)}</datalist>
            <div className="mt-4 space-y-3">{form.items.map((item, index) => (
              <div key={index} className="rounded-xl bg-[var(--surface-2)] p-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_80px_130px]">
                  <label className={`${labelClass} col-span-2 sm:col-span-1`}>الخدمة {form.items.length > 1 && index + 1} *<input required maxLength={120} list="company-quote-services" placeholder="اختر أو اكتب خدمة جديدة" value={item.description} onChange={event => {
                    const price = services.get(event.target.value)
                    setItem(index, { description: event.target.value, ...(price !== undefined && !item.unitPrice && { unitPrice: String(price) }) })
                  }} className={inputClass} /></label>
                  <label className={labelClass}>الكمية *<input required type="number" min={1} max={9999} step={1} value={item.quantity} onChange={event => setItem(index, { quantity: event.target.value })} className={inputClass} /></label>
                  <label className={labelClass}>سعر الوحدة (ر.س) *<input required type="number" min={0} step="0.01" value={item.unitPrice} onChange={event => setItem(index, { unitPrice: event.target.value })} className={inputClass} /></label>
                </div>
                <label className={`${labelClass} mt-3`}>تفاصيل (اختياري)<input maxLength={300} value={item.detail} onChange={event => setItem(index, { detail: event.target.value })} className={inputClass} /></label>
                <div className="mt-2 flex items-center justify-between text-sm"><span className="text-[var(--muted)]">إجمالي البند <bdi className="font-bold text-[var(--dark)]">{quoteAmount(lineTotal({ quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0 }))}</bdi></span>
                  {form.items.length > 1 && <button type="button" className="min-h-9 px-2 text-xs font-bold text-red-700" onClick={() => setForm({ ...form, items: form.items.filter((_, at) => at !== index) })}>حذف البند</button>}</div>
              </div>
            ))}</div>
            {form.items.length < MAX_ITEMS && <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => setForm({ ...form, items: [...form.items, emptyItem()] })}>إضافة بند</Button>}
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>رسالة إضافية داخل الإيميل (اختياري)<textarea rows={4} maxLength={1000} value={form.message} onChange={event => setForm({ ...form, message: event.target.value })} className={inputClass} /></label>
            <label className={labelClass}>ملاحظات داخل {DOCUMENT_TEXT[form.kind].the} (اختياري)<textarea rows={4} maxLength={1500} value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} className={inputClass} /></label>
          </div>
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-[var(--hairline)] px-4 py-3 sm:px-6"><p className="text-sm">الإجمالي <bdi className="block text-lg font-black sm:inline">{quoteAmount(total)}</bdi></p><Button type="submit" loading={busy === 'preview'}>معاينة {DOCUMENT_TEXT[form.kind].the}</Button></footer>
      </form>}

      {view === 'preview' && preview && <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm sm:px-6">
          <div className="min-w-0"><p>إلى: <bdi className="font-bold [overflow-wrap:anywhere]">{quoteRecipients(form.buyer).filter(Boolean).join('، ')}</bdi></p><p className="[overflow-wrap:anywhere]">الموضوع: <span className="font-bold">{preview.subject}</span></p>{!target?.number && <p className="text-xs text-[var(--muted)]">يُحدد الرقم تلقائيًا عند الإرسال.</p>}</div>
          <a href={preview.pdfUrl} download={`${DOCUMENT_TEXT[form.kind].name}.pdf`} className={`${linkClass} border border-[var(--hairline)]`}>تنزيل PDF</a>
        </div>
        <div className="flex gap-2 px-4 pb-3 sm:px-6">{([['document', DOCUMENT_TEXT[form.kind].the], ['email', 'الإيميل']] as const).map(([tab, label]) => (
          <button key={tab} type="button" aria-pressed={previewTab === tab} onClick={() => setPreviewTab(tab)} className={`min-h-9 rounded-full border px-4 text-xs font-bold ${previewTab === tab ? 'border-[var(--green)] bg-[var(--green)] text-white' : 'border-[var(--hairline)] hover:bg-[var(--surface-2)]'}`}>{label}</button>
        ))}</div>
        {previewTab === 'document' ? <div className="min-h-0 flex-1 space-y-4 overflow-y-auto border-y border-[var(--hairline)] bg-[var(--surface-2)] p-3 sm:p-6">
          {/* Images instead of the PDF itself: not every browser can show a PDF inside a page. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview.images.map((image, index) => <img key={index} src={`data:image/png;base64,${image}`} alt={`${DOCUMENT_TEXT[form.kind].the}، صفحة ${index + 1}`} width={1588} height={2246} className="mx-auto h-auto w-full max-w-2xl bg-white shadow" />)}
        </div> : <><p className="px-4 pb-2 text-xs text-[var(--muted)] sm:px-6">هكذا يصل الإيميل. تعمل أزراره وروابطه بعد الإرسال.</p><iframe title="معاينة الإيميل" sandbox="" srcDoc={preview.html} className="min-h-0 w-full flex-1 border-y border-[var(--hairline)] bg-[#F7F4ED]" /></>}
        <footer className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6"><Button variant="outline" disabled={busy === 'send'} onClick={() => { setError(''); setView('form') }}>رجوع للتعديل</Button><Button loading={busy === 'send'} onClick={() => void send()}>إرسال للشركة الآن</Button></footer>
      </div>}
    </dialog>
  </>
}
