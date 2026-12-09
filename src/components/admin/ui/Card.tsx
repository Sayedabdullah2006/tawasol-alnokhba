import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'
import Icon, { type IconName } from './Icon'

/** بطاقة سطح صلبة — الوحدة الأساسية لعرض المحتوى في اللوحة. */
export function Card({ className, children, as: As = 'div', ...rest }: { className?: string; children: ReactNode; as?: 'div' | 'section' | 'article' } & Record<string, unknown>) {
  return (
    <As
      className={cn(
        'rounded-[var(--radius-lg)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--shadow-sm)]',
        className,
      )}
      {...rest}
    >
      {children}
    </As>
  )
}

/** قسم معنون داخل الصفحة: عنوان + وصف + إجراءات + محتوى. */
export function Section({
  title,
  description,
  actions,
  icon,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  icon?: IconName
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <Card as="section" className={cn('overflow-hidden', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            {icon && (
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-md)] bg-[var(--surface-2)] text-[var(--green)]">
                <Icon name={icon} size={18} />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-base font-black text-[var(--dark)]">{title}</h2>}
              {description && <p className="mt-0.5 text-xs text-[var(--muted)]">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </Card>
  )
}

/** بطاقة إحصائية: قيمة بارزة + تسمية + أيقونة + اتجاه نمو اختياري. */
export function StatCard({
  label,
  value,
  icon,
  hint,
  trend,
  tone = 'default',
}: {
  label: ReactNode
  value: ReactNode
  icon?: IconName
  hint?: ReactNode
  trend?: { value: number; up: boolean }
  tone?: 'default' | 'success' | 'info' | 'warning'
}) {
  const toneBg: Record<string, string> = {
    default: 'bg-[var(--surface-2)] text-[var(--green)]',
    success: 'bg-[var(--success-soft)] text-[var(--success)]',
    info: 'bg-[var(--info-soft)] text-[var(--info)]',
    warning: 'bg-[var(--warning-soft)] text-[var(--dark)]',
  }
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-bold text-[var(--muted)]">{label}</p>
        {icon && (
          <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-md)]', toneBg[tone])}>
            <Icon name={icon} size={18} />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-end gap-2">
        <span className="text-2xl font-black leading-none text-[var(--dark)]">{value}</span>
        {trend && (
          <span className={cn('mb-0.5 text-xs font-bold', trend.up ? 'text-[var(--success)]' : 'text-[var(--danger)]')}>
            {trend.up ? '▲' : '▼'} {Math.abs(trend.value).toFixed(1)}%
          </span>
        )}
      </div>
      {hint && <p className="mt-1 text-xs text-[var(--muted)]">{hint}</p>}
    </Card>
  )
}
