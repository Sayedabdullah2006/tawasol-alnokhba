import { NextRequest, NextResponse } from 'next/server'
import { cronAuthorized } from '@/lib/cron-auth'
import { generateRadarDraftsForScan, scanXRadar } from '@/lib/x-radar'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function handle(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const scan = await scanXRadar('scheduled')
    const drafts = await generateRadarDraftsForScan(scan.scanId)
    return NextResponse.json({ ...scan, drafts })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'X radar scan failed' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) { return handle(request) }
export async function POST(request: NextRequest) { return handle(request) }
