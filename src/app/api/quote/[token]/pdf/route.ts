import { quoteFilename } from '@/lib/company-quote/email'
import { PREVIEW_TOKEN, quotePagePath } from '@/lib/company-quote/model'
import { renderQuotePdf } from '@/lib/company-quote/pdf'
import { quoteByToken } from '@/lib/company-quote/server'

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  // A preview file carries links too; its page explains that nothing was sent yet.
  if (token === PREVIEW_TOKEN) return new Response(null, { status: 307, headers: { Location: quotePagePath(token) } })
  const quote = await quoteByToken(token)
  if (!quote) return new Response('Not found', { status: 404 })
  return new Response(new Uint8Array(await renderQuotePdf(quote)), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${quoteFilename(quote)}"`, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' },
  })
}
