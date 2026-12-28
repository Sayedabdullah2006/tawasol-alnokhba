import { DOCUMENT_TEXT, QUOTE_SELLER as seller, quoteAmount, quoteDay, quotePagePath, quotePayPath, quotePdfPath, type CompanyQuote } from './model'

const esc = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

export const quoteFilename = (quote: Pick<CompanyQuote, 'number'>) => `${quote.number}.pdf`

/** The letter layout already used for متابع's quotes, in تواصل النخبة's identity. */
export function renderQuoteEmail(quote: CompanyQuote) {
  const words = DOCUMENT_TEXT[quote.kind], invoice = quote.kind === 'invoice'
  const deadline = quoteDay(quote.valid_until)
  const subject = `${words.name}: ${quote.title} | ${seller.brand}`
  const greeting = quote.buyer.contact ? `مرحبًا ${quote.buyer.contact}،` : 'السلام عليكم،'
  const body = invoice
    ? `نرفق لكم فاتورة الخدمات المنجزة لصالح ${quote.buyer.company}. نأمل إتمام السداد قبل نهاية يوم ${deadline}. زر الدفع أدناه ينقلكم إلى صفحة الفاتورة مباشرة دون تسجيل دخول.`
    : `نرفق لكم عرض السعر الرسمي المقدّم إلى ${quote.buyer.company}. نأمل إتمام السداد أو اعتماد العرض قبل نهاية يوم ${deadline}. زر الدفع أدناه ينقلكم إلى صفحة العرض مباشرة دون تسجيل دخول.`
  const rows = [['الجهة', quote.buyer.company], [words.number, quote.number], ['المبلغ', quoteAmount(quote.total)], [words.until, deadline]]
    .map(([label, value]) => `<tr><td align="right" style="padding:13px 0;border-top:1px solid #d5d9e2;color:#4f5b70;font-size:15px">${label}</td><td align="left" style="padding:13px 0;border-top:1px solid #d5d9e2;color:#0E2855;font-size:15px;font-weight:700"><bdi>${esc(value)}</bdi></td></tr>`).join('')
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body dir="rtl" style="margin:0;background:#F7F4ED;font-family:Tahoma,Arial,sans-serif;color:#0E2855">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F4ED"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="max-width:600px;background:#ffffff;border-radius:12px;border-top:5px solid #C9A961"><tr><td align="right" style="padding:32px 28px">
<table role="presentation" cellpadding="0" cellspacing="0" dir="rtl"><tr><td style="padding-left:16px;border-left:2px solid #C9A961"><img src="${seller.site}/email-logo.png" width="88" alt="${seller.brand}" style="display:block;border:0"></td><td align="right" style="padding-right:16px"><div style="font-size:19px;font-weight:700">${seller.brand}</div><div style="font-size:14px;color:#4f5b70">${seller.tagline}</div></td></tr></table>
<p style="margin:28px 0 4px;color:#80601f;font-size:14px;font-weight:700">${words.name}</p>
<h1 style="margin:0 0 12px;font-size:25px;line-height:1.5">${esc(quote.title)}</h1>
<p style="margin:0 0 ${quote.message ? '14' : '22'}px;font-size:16px;line-height:1.8">${esc(greeting)} ${esc(body)}</p>
${quote.message ? `<p style="margin:0 0 22px;font-size:16px;line-height:1.8">${esc(quote.message).replace(/\n/g, '<br>')}</p>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1px solid #d5d9e2">${rows}</table>
<a href="${seller.site}${quotePayPath(quote.token)}" style="display:block;margin:24px 0 0;padding:16px;border-radius:8px;background:#0E2855;color:#ffffff;text-align:center;text-decoration:none;font-size:17px;font-weight:700">ادفع <bdi>${quoteAmount(quote.total)}</bdi></a>
<p style="margin:16px 0 0;text-align:center;font-size:15px"><a href="${seller.site}${quotePagePath(quote.token)}" style="color:#2C5099">${invoice ? 'عرض الفاتورة وبيانات التحويل البنكي' : 'مراجعة العرض أو اعتماده دون دفع'}</a></p>
<p style="margin:10px 0 0;text-align:center;font-size:15px"><a href="${seller.site}${quotePdfPath(quote.token)}" style="color:#2C5099">تحميل ${words.the} PDF</a></p>
<p style="margin:22px 0 0;padding:14px 16px;border:1px solid #d5d9e2;border-radius:8px;font-size:14px;line-height:1.8">المرفق: <bdi style="font-weight:700">${esc(quoteFilename(quote))}</bdi></p>
<p style="margin:22px 0 0;color:#4f5b70;font-size:14px;line-height:1.8">للاستفسار: <a href="mailto:${seller.email}" style="color:#4f5b70"><bdi>${seller.email}</bdi></a> أو <a href="${seller.whatsapp}" style="color:#4f5b70">واتساب <bdi dir="ltr">${seller.phone}</bdi></a></p>
</td></tr></table></td></tr></table></body></html>`
  return { subject, html }
}

/** Tells the administration that a company answered. */
export function renderQuoteAnswerEmail(quote: CompanyQuote, accepted: boolean, name: string, note: string) {
  const subject = `${accepted ? 'تم اعتماد' : 'تم رفض'} عرض السعر ${quote.number} | ${quote.buyer.company}`
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#0E2855;font-size:15px;line-height:1.9;padding:20px">
<h1 style="font-size:20px">${esc(subject)}</h1><p>${esc(quote.title)}: <bdi>${esc(quoteAmount(quote.total))}</bdi></p><p>اسم المجيب: ${esc(name)}</p>${note ? `<p>ملاحظة الشركة: ${esc(note)}</p>` : ''}
${accepted ? '<p>العرض معتمد وبانتظار السداد. لن يُسجّل مدفوعًا إلا إذا دفعت الشركة أونلاين، أو غيّرت حالته بنفسك من صفحة الطلبات بعد وصول التحويل.</p>' : ''}<p><a href="${seller.site}/admin/requests?quotes=1">فتح العروض والفواتير</a></p></div>`
  return { subject, html }
}

const letter = (title: string, body: string) => `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#0E2855;font-size:15px;line-height:1.9;padding:20px">
<h1 style="font-size:20px">${esc(title)}</h1>${body}</div>`

/** Tells the administration about an online payment, including one that could not be matched. */
export function renderQuotePaymentEmail(quote: CompanyQuote, note: string, recorded: boolean) {
  const subject = `${recorded ? 'تم سداد' : 'دفعة تحتاج مراجعة على'} ${DOCUMENT_TEXT[quote.kind].the} ${quote.number} | ${quote.buyer.company}`
  return { subject, html: letter(subject, `<p>${esc(quote.title)}: <bdi>${esc(quoteAmount(quote.total))}</bdi></p><p>${esc(note)}</p>
${recorded ? `<p>${quote.kind === 'invoice' ? 'سُجّلت الفاتورة مدفوعة، وأُضيفت إلى الطلبات المكتملة.' : 'سُجّل العرض مدفوعًا، وأُنشئ له طلب قيد التنفيذ.'}</p>` : ''}<p><a href="${seller.site}/admin/requests${recorded ? `/${quote.id}` : '?quotes=1'}">${recorded ? 'فتح الطلب' : 'فتح العروض والفواتير'}</a></p>`) }
}

/** Confirms the online payment to the company. */
export function renderQuoteReceiptEmail(quote: CompanyQuote) {
  const subject = `تأكيد سداد ${DOCUMENT_TEXT[quote.kind].the} ${quote.number} | ${seller.brand}`
  return { subject, html: letter('استلمنا دفعتكم، شكرًا لثقتكم', `<p>${esc(quote.buyer.company)}</p><p>${esc(quote.title)}: <bdi>${esc(quoteAmount(quote.total))}</bdi></p><p>${DOCUMENT_TEXT[quote.kind].number}: <bdi>${esc(quote.number)}</bdi><br>وسيلة الدفع: <bdi>${esc(quote.payment_method ?? '')}</bdi><br>رقم العملية: <bdi>${esc(quote.moyasar_payment_id ?? '')}</bdi></p>
<p><a href="${seller.site}${quotePagePath(quote.token)}">${quote.kind === 'invoice' ? 'فتح صفحة الفاتورة' : 'فتح صفحة العرض'}</a></p><p>للاستفسار: <bdi>${seller.email}</bdi> أو واتساب <bdi dir="ltr">${seller.phone}</bdi></p>`) }
}
