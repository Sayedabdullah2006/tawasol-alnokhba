'use client'
import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'
import Icon from './Icon'

/** شريط أدوات القائمة: بحث + فلاتر + إجراءات، يلتفّ على الجوال. */
export default function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-2.5', className)}>{children}</div>
  )
}

/** حقل بحث منسّق بأيقونة. */
export function SearchInput({
  value,
  onChange,
  placeholder = 'بحث…',
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <div className={cn('relative min-w-[200px] flex-1', className)}>
      <span className="pointer-events-none absolute inset-y-0 start-3 grid place-items-center text-[var(--muted)]">
        <Icon name="search" size={16} />
      </span>
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--hairline)] bg-[var(--surface)] ps-9 pe-3 text-sm text-[var(--dark)] outline-none transition focus:border-[var(--info)] focus:ring-2 focus:ring-[var(--info-soft)]"
      />
    </div>
  )
}

/** مجموعة تُدفع لطرف الشريط. */
export function ToolbarSpacer() {
  return <div className="flex-1" />
}
