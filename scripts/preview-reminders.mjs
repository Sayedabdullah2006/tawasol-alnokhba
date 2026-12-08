// Read-only production preview. Never invokes the sending mode.
import { readFileSync, writeFileSync } from 'node:fs'
import { parse } from 'dotenv'
const env = { ...parse(readFileSync('.env.local')), ...parse(readFileSync('.env.production')), ...process.env }
const url = env.NEXT_PUBLIC_SUPABASE_URL
if (!url?.includes('rbyglvwbojitxyazmgap.supabase.co')) throw new Error('Unexpected project')
const key = env.SUPABASE_SERVICE_ROLE_KEY
if (!key) throw new Error('Missing server credential')
const response = await fetch(url + '/functions/v1/daily-reminders', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + key, apikey: key, 'Content-Type': 'application/json' },
  body: JSON.stringify({ dryRun: true, source: 'reminder-fix-verification' }),
})
const result = await response.json()
if (!response.ok || !result.success || !result.dryRun || result.sent !== 0) throw new Error('Preview failed: ' + response.status)
const summary = { runId: result.runId, timestamp: result.timestamp, processed: result.processed, sent: result.sent, results: result.results.map(({ requestNumber, action, reason }) => ({ requestNumber, action, reason })) }
writeFileSync('outputs/reminder-fix-2026-11-07/preview.json', JSON.stringify(summary, null, 2))
console.log(JSON.stringify(summary, null, 2))
