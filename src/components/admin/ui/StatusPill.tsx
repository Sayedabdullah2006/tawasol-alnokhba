import { cn } from '@/lib/utils'
import { statusToPill, type PillTone } from '@/lib/admin/status'

const TONE_BG: Record<PillTone, string> = {
  success: 'bg-[var(--success-soft)]',
  warning: 'bg-[var(--warning-soft)]',
  danger: 'bg-[var(--danger-soft)]',
  info: 'bg-[var(--info-soft)]',
  neutral: 'bg-[var(--surface-2)]',
}
const TONE_DOT: Record<PillTone, string> = {
  success: 'bg-[var(--success)]',
  warning: 'bg-[var(--warning)]',
  danger: 'bg-[var(--danger)]',
  info: 'bg-[var(--info)]',
  neutral: 'bg-[var(--muted)]',
}

/**
 * شارة حالة موحّدة. مرّر `status` فتُشتق التسمية والنبرة من المصدر الرسمي،
 * أو مرّر `label` و`tone` يدويًا لحالات خارج الطلبات.
 */
export default function StatusPill({
  status,
  label,
  tone,
  className,
}: {
  status?: string
  label?: string
  tone?: PillTone
  className?: string
}) {
  const resolved = status ? statusToPill(status) : { label: label ?? '', tone: tone ?? 'neutral' }
  const finalTone = tone ?? resolved.tone
  const finalLabel = label ?? resolved.label
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-[var(--dark)]',
        TONE_BG[finalTone],
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', TONE_DOT[finalTone])} />
      {finalLabel}
    </span>
  )
}
