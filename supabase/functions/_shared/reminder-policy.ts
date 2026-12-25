export const REMINDER_SETTINGS = {
  startAfterDays: { quoted: 2, approved: 1, content_review: 3 },
  maxReminders: { quoted: 5, approved: 7, content_review: 4 },
  intervalDays: { quoted: 3, approved: 2, content_review: 4 },
}
export const MAX_REMINDER_AGE_DAYS = 30
const DAY = 86_400_000

export interface ReminderEligibility {
  status: string
  createdAt: string
  lastStatusChange: string
  reminderCount: number
  lastReminderSent?: string | null
  paymentStatus?: string | null
  paidAt?: string | null
}

// Fail closed when dates/history are unavailable. Age caps do not alter order status.
export function reminderSkipReason(data: ReminderEligibility, now = Date.now()): string | null {
  if (!['quoted', 'approved', 'content_review'].includes(data.status)) return 'status_not_eligible'
  const status = data.status as keyof typeof REMINDER_SETTINGS.startAfterDays
  const created = Date.parse(data.createdAt)
  const changed = Date.parse(data.lastStatusChange)
  if (![created, changed].every(t => Number.isFinite(t) && t <= now)) return 'invalid_dates'
  if (now - created >= MAX_REMINDER_AGE_DAYS * DAY || now - changed >= MAX_REMINDER_AGE_DAYS * DAY) return 'request_too_old'
  if (status === 'approved' && (data.paidAt || data.paymentStatus === 'paid')) return 'already_paid'
  if (data.reminderCount >= REMINDER_SETTINGS.maxReminders[status]) return 'reminder_limit'
  if (now - changed < REMINDER_SETTINGS.startAfterDays[status] * DAY) return 'initial_wait'
  if (data.reminderCount > 0 && !data.lastReminderSent) return 'missing_reminder_history'
  if (data.lastReminderSent) {
    const last = Date.parse(data.lastReminderSent)
    if (!Number.isFinite(last) || last > now) return 'invalid_reminder_date'
    if (now - last < REMINDER_SETTINGS.intervalDays[status] * DAY) return 'reminder_interval'
  }
  return null
}
