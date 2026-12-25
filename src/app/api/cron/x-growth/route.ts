import { NextRequest, NextResponse } from 'next/server'
import { cronAuthorized } from '@/lib/cron-auth'
import { syncCurrentXInsights } from '@/lib/x-insights'
import { xConfigured } from '@/lib/x-oauth'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

async function run(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
  if (!xConfigured()) return NextResponse.json({ error: 'إعدادات X غير مكتملة' }, { status: 503 })
  try {
    return NextResponse.json({ success: true, ...(await syncCurrentXInsights()) })
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'تعذّر تحديث نمو X' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  return run(request)
}
