import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BANK_INFO } from '@/lib/bank-info'
import { DOCUMENT_TEXT, OPEN_STATUSES, PREVIEW_TOKEN, QUOTE_SELLER as seller, isExpired, isOverdue, isPayable, lineTotal, quoteAmount, quoteDay, quotePdfPath } from '@/lib/company-quote/model'
import { quoteByToken } from '@/lib/company-quote/server'
import QuoteAnswer from './QuoteAnswer'
import QuotePayment from './QuotePayment'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'تواصل النخبة', robots: { index: false, follow: false }, referrer: 'no-referrer' }

const PAYMENT_NOTICE: Record<string, string> = {
  not_paid: 'لم تكتمل عملية الدفع، ولم يُسجّل أي سداد. يمكنكم المحاولة مرة أخرى.',
  checking: 'نتحقق من الدفعة الآن. إذا خُصم المبلغ فلا تدفعوا مرة أخرى، وحدّثوا الصفحة بعد دقائق.',
  needs_review: 'وصلت دفعتكم وتحتاج مراجعة من فريقنا. لا تدفعوا مرة أخرى، وسنتواصل معكم.',
}

export default async function QuotePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ payment?: string | string[] }> }) {
  const { token } = await params
  if (token === PREVIEW_TOKEN) return (
    <main dir="rtl" className="grid min-h-screen place-items-center bg-[#F7F4ED] p-4 text-[#0E2855]">
      <div className="max-w-md rounded-xl border-t-4 border-[#C9A961] bg-white p-6 text-center"><h1 className="text-xl font-bold">هذا رابط معاينة فقط</h1><p className="mt-2 leading-7">لم يُرسل المستند بعد. تعمل روابط الدفع والتحميل في النسخة التي تصل بالبريد بعد الإرسال.</p></div>
    </main>
  )
  const quote = await quoteByToken(token)
  if (!quote) notFound()
  const words = DOCUMENT_TEXT[quote.kind], invoice = quote.kind === 'invoice'
  const expired = isExpired(quote)
  const approved = quote.status === 'accepted' || quote.status === 'paid'
  const notice = quote.status === 'paid' ? '' : PAYMENT_NOTICE[String((await searchParams).payment)] ?? ''
  // After a payment that is still being checked, the form stays hidden so nobody pays twice.
  const payable = isPayable(quote) && (!notice || notice === PAYMENT_NOTICE.not_paid)
  const card = 'rounded-xl bg-white p-5 sm:p-6'
  const state = approved ? { title: quote.status === 'paid' ? 'تم السداد' : 'تم اعتماد العرض', body: quote.status === 'paid' ? invoice ? 'استلمنا دفعتكم. شكرًا لثقتكم.' : 'استلمنا دفعتكم وسنبدأ العمل. شكرًا لثقتكم.' : 'شكرًا لثقتكم. بقي السداد لنبدأ العمل.' }
    : quote.status === 'rejected' ? { title: 'سُجّل اعتذاركم عن العرض', body: 'يسعدنا تعديل العرض بما يناسبكم. تواصلوا معنا في أي وقت.' }
    : quote.status === 'cancelled' ? invoice ? { title: 'أُلغيت هذه الفاتورة', body: 'لا يلزم سدادها. تواصلوا معنا لأي استفسار.' } : { title: 'هذا العرض لم يعد متاحًا', body: 'تواصلوا معنا للحصول على عرض جديد.' }
    : { title: 'انتهت صلاحية العرض', body: 'تواصلوا معنا لتجديده.' }

  return (
    <main dir="rtl" className="min-h-screen bg-[#F7F4ED] px-3 py-6 text-[#0E2855] sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className={`${card} flex items-center gap-4 border-t-4 border-[#C9A961]`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/email-logo.png" alt="" width={72} height={80} className="h-20 w-auto border-l-2 border-[#C9A961] pl-4" />
          <div><p className="text-lg font-bold">{seller.brand}</p><p className="text-sm text-[#4f5b70]">{seller.tagline}</p></div>
        </header>

        <div className="grid items-start gap-5 md:grid-cols-2">
          <div className="space-y-5">
            <section className="rounded-xl bg-[#0E2855] p-5 text-white sm:p-6">
              <h1 className="font-semibold">{words.name}</h1>
              <p className="my-2 text-3xl font-bold"><bdi>{quoteAmount(quote.total)}</bdi></p>
              <dl className="text-sm">
                {[[words.buyer, quote.buyer.company], [words.number, quote.number], [words.issued, quoteDay(quote.issued_at)], quote.paid_at ? ['تاريخ السداد', quoteDay(quote.paid_at)] : [words.until, quoteDay(quote.valid_until)]].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 border-t border-white/20 py-3"><dt className="shrink-0 text-white/75">{label}</dt><dd className="text-left font-semibold [overflow-wrap:anywhere]"><bdi>{value}</bdi></dd></div>
                ))}
              </dl>
              <a href={quotePdfPath(quote.token)} target="_blank" className="mt-3 flex min-h-12 items-center justify-center rounded-lg border border-[#C9A961] px-4 font-bold text-white hover:bg-white/10">{invoice ? 'تحميل الفاتورة PDF' : 'تحميل العرض PDF'}</a>
            </section>

            <section className={card}>
              <h2 className="mb-3 text-lg font-bold">{quote.title}</h2>
              <ul>
                {quote.items.map((item, index) => (
                  <li key={index} className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-t border-[#d5d9e2] py-3">
                    <div className="min-w-0 flex-1 basis-56"><p className="font-semibold [overflow-wrap:anywhere]">{item.description}</p>{item.detail && <p className="text-sm text-[#4f5b70] [overflow-wrap:anywhere]">{item.detail}</p>}</div>
                    <div className="text-left"><p className="font-semibold"><bdi>{quoteAmount(lineTotal(item))}</bdi></p>{item.quantity > 1 && <p className="text-sm text-[#4f5b70]"><bdi>{item.quantity}</bdi> × <bdi>{quoteAmount(item.unitPrice)}</bdi></p>}</div>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between rounded-lg bg-[#FBF5E6] p-4 text-lg font-bold"><span>{quote.status === 'paid' ? 'الإجمالي المدفوع' : 'الإجمالي المستحق'}</span><bdi>{quoteAmount(quote.total)}</bdi></p>
              <p className="mt-2 text-sm text-[#4f5b70]">ضريبة القيمة المضافة غير مطبقة.</p>
              {quote.notes && <><h3 className="mt-5 font-bold">الشروط والملاحظات</h3><p className="mt-1 whitespace-pre-line text-sm leading-7 text-[#4f5b70] [overflow-wrap:anywhere]">{quote.notes}</p></>}
            </section>
          </div>

          <div className="space-y-5">
            {notice && <p role="status" className="rounded-xl border border-[#C9A961] bg-[#FBF5E6] p-4 font-semibold leading-7">{notice}</p>}
            {approved && <section className={card} role="status"><h2 className="text-xl font-bold">{state.title}</h2><p className="mt-2 text-[#4f5b70]">{state.body}</p></section>}
            {isOverdue(quote) && <p role="status" className="rounded-xl border border-[#C9A961] bg-[#FBF5E6] p-4 font-semibold">مضى آخر موعد لسداد هذه الفاتورة، وما زال بإمكانكم سدادها الآن.</p>}
            {payable && <section id="pay" className={`${card} scroll-mt-4`}>
              <h2 className="mb-3 text-lg font-bold">السداد أونلاين</h2>
              <QuotePayment id={quote.id} label={`${words.the} ${quote.number}`} total={quote.total} />
              <h3 className="mb-1 mt-5 font-bold">أو بالتحويل البنكي</h3>
              <p>{BANK_INFO.bankName}</p><p>{BANK_INFO.accountName}</p><p className="font-bold"><bdi dir="ltr">{BANK_INFO.iban.replace(/(.{4})(?=.)/g, '$1 ')}</bdi></p>
              <p className="mt-1 text-sm text-[#4f5b70]">بعد التحويل أرسلوا الإيصال على واتساب أو البريد، وسنؤكد لكم الاستلام.</p>
            </section>}
            {invoice && quote.status === 'sent' ? null : OPEN_STATUSES.includes(quote.status) && !expired
              ? <QuoteAnswer token={quote.token} revision={quote.revision} contact={quote.buyer.contact} />
              : !approved && <section className={card} role="status"><h2 className="text-xl font-bold">{state.title}</h2><p className="mt-2 text-[#4f5b70]">{state.body}</p></section>}
          </div>
        </div>
        <p className="text-center text-sm text-[#4f5b70]">للاستفسار: <a className="underline" href={`mailto:${seller.email}`}>{seller.email}</a> أو <a className="underline" href={seller.whatsapp}>واتساب <bdi dir="ltr">{seller.phone}</bdi></a></p>
      </div>
    </main>
  )
}
