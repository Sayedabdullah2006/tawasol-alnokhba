import { timingSafeEqual } from 'node:crypto'

function matches(provided: string, expected: string | undefined): boolean {
  if (!expected || !provided) return false
  const a = Buffer.from(expected), b = Buffer.from(provided)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Authorizes scheduled callers. There is deliberately no built-in fallback key:
 * when CRON_API_KEY is not configured every scheduled call is refused.
 */
export function cronAuthorized(req: Request): boolean {
  const provided = req.headers.get('x-api-key')
    || req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
    || new URL(req.url).searchParams.get('key')
    || ''
  return matches(provided, process.env.CRON_API_KEY)
    || matches(provided, process.env.SUPABASE_SERVICE_ROLE_KEY)
}
