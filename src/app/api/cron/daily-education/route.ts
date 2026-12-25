import { NextRequest, NextResponse } from 'next/server'
import { cronAuthorized } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({
    success: true,
    disabled: true,
    message: 'تم تعطيل التوليد والجدولة التلقائية للمحتوى التثقيفي.',
  })
}

export async function GET(request: NextRequest) {
  return POST(request)
}
