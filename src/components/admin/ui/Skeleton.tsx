import { cn } from '@/lib/utils'

/** عنصر تحميل نابض بلون السطح. */
export default function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-[var(--radius-sm)] bg-[var(--surface-2)]', className)} />
}
