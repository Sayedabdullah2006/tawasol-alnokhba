// تحويل حالة الطلب إلى شارة (StatusPill): يعيد استخدام التسميات الرسمية للإدارة
// من status-labels.ts، ويشتق النبرة الدلالية من لونها — بلا تكرار نصوص.
import { ADMIN_STATUS_LABELS } from '../status-labels'

export type PillTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

// خريطة ألوان المصدر الرسمي → نبرات نظام التصميم الجديد.
const COLOR_TONE: Record<string, PillTone> = {
  green: 'success',
  cyan: 'info',
  blue: 'info',
  purple: 'info',
  orange: 'warning',
  yellow: 'warning',
  red: 'danger',
  gray: 'neutral',
}

export function statusToPill(status: string): { label: string; tone: PillTone } {
  const entry = (ADMIN_STATUS_LABELS as Record<string, { label: string; color: string }>)[status]
  if (!entry) return { label: status, tone: 'neutral' }
  return { label: entry.label, tone: COLOR_TONE[entry.color] ?? 'neutral' }
}
