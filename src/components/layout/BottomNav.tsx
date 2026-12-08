'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import Icon from '@/components/admin/ui/Icon'
import { hasIcon } from '@/lib/admin/icons'

interface NavItem {
  href: string
  label: string
  icon: string
}

interface BottomNavProps {
  items: NavItem[]
}

export default function BottomNav({ items }: BottomNavProps) {
  const pathname = usePathname()

  if (pathname.startsWith('/dashboard/membership/request')) return null

  return (
    <nav className="glass-panel fixed bottom-3 left-3 right-3 z-40 rounded-lg md:hidden">
      <div className="overflow-x-auto overscroll-x-contain touch-pan-x" dir="rtl" aria-label="التنقل الإداري">
        <div className="flex w-max min-w-full gap-1 px-2 py-2 snap-x snap-proximity">
          {items.map(item => {
            const isActive = pathname === item.href.split(/[?#]/)[0]
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex w-[76px] shrink-0 snap-start flex-col items-center gap-1 rounded-[var(--radius-md)] px-2 py-1.5 text-center text-xs font-medium transition-all',
                  isActive ? 'bg-[var(--surface)] text-[var(--green)] shadow-[var(--shadow-sm)]' : 'text-[var(--muted)]'
                )}
              >
                <span className="grid h-6 place-items-center">{hasIcon(item.icon) ? <Icon name={item.icon} size={22} /> : <span className="text-xl">{item.icon}</span>}</span>
                <span className="w-full truncate">{item.label}</span>
              </Link>
            )
          })}
        </div>
      </div>
    </nav>
  )
}
