import { quoteFilename } from '@/lib/company-quote/email'
import { renderQuotePdf } from '@/lib/company-quote/pdf'
import { quoteByToken } from '@/lib/company-quote/server'

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const quote = await quoteByToken((await params).token)
  if (!quote) return new Response('Not found', { status: 404 })
  return new Response(new Uint8Array(await renderQuotePdf(quote)), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${quoteFilename(quote)}"`, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
  })
}
