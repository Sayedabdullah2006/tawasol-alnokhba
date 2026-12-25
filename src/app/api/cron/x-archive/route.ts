import { NextRequest, NextResponse } from 'next/server'
import { cronAuthorized } from '@/lib/cron-auth'
import { importFirst1XArchiveBatch } from '@/lib/first1-x-archive'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json({ success: true, ...(await importFirst1XArchiveBatch()) })
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'تعذّر استيراد أرشيف X' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  return POST(request)
}
