import { NextResponse } from 'next/server'
import { QuoteInputError } from '@/lib/company-quote/model'
import { answerQuote } from '@/lib/company-quote/server'

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  try {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>
    const text = (value: unknown, max: number) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
    const name = text(body.name, 80)
    if (name.length < 2) throw new QuoteInputError('اكتب اسمك لتسجيل الرد')
    if (typeof body.accepted !== 'boolean' || !Number.isInteger(body.revision)) throw new QuoteInputError('الرد غير مكتمل')
    const quote = await answerQuote(token, body.revision as number, body.accepted, name, text(body.note, 400))
    return NextResponse.json({ status: quote.status })
  } catch (error) {
    if (error instanceof QuoteInputError) return NextResponse.json({ error: error.message }, { status: 400 })
    console.error('[COMPANY_QUOTE_ANSWER]', error)
    return NextResponse.json({ error: 'تعذّر تسجيل الرد. حاول مرة أخرى.' }, { status: 500 })
  }
}
