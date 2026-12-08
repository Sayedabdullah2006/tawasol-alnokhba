import { cn } from '@/lib/utils'
import Link from 'next/link'
import type { ReactNode } from 'react'
import Icon from './Icon'

export interface Crumb {
  label: string
  href?: string
}

/** ترويسة صفحة موحّدة: مسار اختياري + عنوان + وصف + إجراءات. */
export default function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  breadcrumb?: Crumb[]
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        {breadcrumb && breadcrumb.length > 0 && (
          <nav className="mb-1.5 flex items-center gap-1 text-xs text-[var(--muted)]" aria-label="المسار">
            {breadcrumb.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <Icon name="chevron" size={12} className="rotate-180 opacity-50" />}
                {c.href && i < breadcrumb.length - 1 ? (
                  <Link href={c.href} className="transition-colors hover:text-[var(--green)]">{c.label}</Link>
                ) : (
                  <span className="text-[var(--dark)]/70">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="text-xl font-black text-[var(--dark)] md:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-[var(--muted)]">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
