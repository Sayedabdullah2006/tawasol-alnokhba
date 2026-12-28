import { NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/admin-auth'
import { renderQuoteEmail } from '@/lib/company-quote/email'
import { QUOTE_STATUS, QuoteInputError, parseQuoteInput, type QuoteStatus } from '@/lib/company-quote/model'
import { renderQuoteDocument } from '@/lib/company-quote/pdf'
import { createQuote, deliverQuote, listQuotes, quoteById, quoteFromInput, reviseQuote, setQuoteStatus } from '@/lib/company-quote/server'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const denied = () => NextResponse.json({ error: 'غير مصرح' }, { status: 403 })

function failed(error: unknown) {
  if (error instanceof QuoteInputError) return NextResponse.json({ error: error.message }, { status: 400 })
  console.error('[COMPANY_QUOTES]', error)
  return NextResponse.json({ error: 'تعذّر تنفيذ العملية. حاول مرة أخرى.' }, { status: 500 })
}

export async function GET() {
  if (!await getAdminUser()) return denied()
  try { return NextResponse.json({ quotes: await listQuotes() }) } catch (error) { return failed(error) }
}

export async function POST(request: Request) {
  const user = await getAdminUser()
  if (!user) return denied()
  try {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>
    const id = typeof body.id === 'string' && UUID.test(body.id) ? body.id : null
    const revision = Number.isInteger(body.revision) ? body.revision as number : null

    if (body.action === 'preview') {
      const quote = quoteFromInput(parseQuoteInput(body.quote), id && revision ? await quoteById(id) : undefined)
      const { subject, html } = renderQuoteEmail(quote)
      const { pdf, images } = await renderQuoteDocument(quote)
      // The document has no page yet, so a link in the preview would only replace it with an error.
      return NextResponse.json({ subject, html: html.replace(/ href="[^"]*"/g, ''), pdf: pdf.toString('base64'), images: images.map(image => image.toString('base64')) })
    }
    if (!id) throw new QuoteInputError('المستند غير محدد')
    if (body.action === 'send') {
      const input = parseQuoteInput(body.quote)
      const quote = revision ? await reviseQuote(id, revision, input) : await createQuote(id, input, user.id)
      // A repeated press finds the quote already sent and must not mail it again.
      return NextResponse.json(quote.status === 'draft' ? await deliverQuote(quote) : { quote, sent: true })
    }
    if (body.action === 'resend') return NextResponse.json(await deliverQuote(await quoteById(id)))
    if (body.action === 'status') {
      if (typeof body.status !== 'string' || !Object.hasOwn(QUOTE_STATUS, body.status)) throw new QuoteInputError('الحالة غير معروفة')
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : ''
      return NextResponse.json({ quote: await setQuoteStatus(id, String(body.from), body.status as QuoteStatus, note) })
    }
    throw new QuoteInputError('إجراء غير معروف')
  } catch (error) { return failed(error) }
}
