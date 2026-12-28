import { quotePagePath } from '@/lib/company-quote/model'
import { quoteByToken, settleQuotePayment } from '@/lib/company-quote/server'

/** Moyasar returns the company here. The address proves nothing: the payment is always checked with Moyasar. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const quote = await quoteByToken((await params).token)
  if (!quote) return new Response('Not found', { status: 404 })
  let result = 'not_paid'
  const id = new URL(request.url).searchParams.get('id')
  if (id) {
    try { result = await settleQuotePayment(id, quote.id) } catch (error) {
      console.error('[COMPANY_QUOTE_PAYMENT]', error)
      result = 'checking'
    }
  }
  return new Response(null, { status: 303, headers: { Location: `${quotePagePath(quote.token)}?payment=${result}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
}
