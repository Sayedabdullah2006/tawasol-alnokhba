'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import MembershipPlanBadge from '@/components/memberships/MembershipPlanBadge'
import Icon from '@/components/admin/ui/Icon'
import { hasIcon } from '@/lib/admin/icons'

// ورقة (رابط مباشر) أو قسم رئيسي يحوي روابط فرعية → قائمة شجرية.
export interface NavLeaf {
  href: string
  label: string
  icon: string
}
export interface NavGroup {
  label: string
  icon: string
  children: NavLeaf[]
}
export type NavEntry = NavLeaf | NavGroup

function isGroup(e: NavEntry): e is NavGroup {
  return (e as NavGroup).children !== undefined
}

function isActivePath(pathname: string, href: string) {
  return pathname === href.split(/[?#]/)[0]
}

// يعرض أيقونة SVG إن كان الاسم معروفًا، وإلا النص/الإيموجي كما هو (توافق خلفي مع لوحة العميل).
function NavIcon({ icon, size = 18 }: { icon: string; size?: number }) {
  if (hasIcon(icon)) return <Icon name={icon} size={size} />
  return <span style={{ fontSize: size }}>{icon}</span>
}

interface SidebarProps {
  items: NavEntry[]
  title: string
  membershipPlanId?: string
}

export default function Sidebar({ items, title, membershipPlanId }: SidebarProps) {
  const pathname = usePathname()

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const toggle = (label: string) =>
    setCollapsed(prev => ({ ...prev, [label]: !prev[label] }))

  return (
    <aside className={cn(
      'glass-panel hidden shrink-0 flex-col overflow-visible border-l-0 md:sticky md:top-[68px] md:flex md:h-[calc(100vh-84px)] md:rounded-[var(--radius-lg)] md:transition-[width] md:duration-200',
      sidebarCollapsed ? 'w-[72px]' : 'w-64'
    )}>
      <div className={cn('flex items-center border-b border-white/60', sidebarCollapsed ? 'flex-col justify-center gap-1 p-2' : 'justify-between p-4')}>
        {sidebarCollapsed && membershipPlanId && <MembershipPlanBadge planId={membershipPlanId} size="sm" />}
        {!sidebarCollapsed && <div className="flex min-w-0 items-center gap-2">{membershipPlanId && <MembershipPlanBadge planId={membershipPlanId} size="sm" />}<h2 className="truncate text-sm font-black text-[var(--dark)]">{title}</h2></div>}
        <button
          type="button"
          onClick={() => setSidebarCollapsed(current => !current)}
          className="grid h-8 w-8 place-items-center rounded-[var(--radius-md)] text-[var(--muted)] transition hover:bg-white/70 hover:text-[var(--dark)]"
          title={sidebarCollapsed ? 'إظهار القائمة الجانبية' : 'طي القائمة الجانبية'}
          aria-label={sidebarCollapsed ? 'إظهار القائمة الجانبية' : 'طي القائمة الجانبية'}
          aria-expanded={!sidebarCollapsed}
        >
          <Icon name="chevron" size={16} className={cn('transition-transform', sidebarCollapsed ? '' : 'rotate-180')} />
        </button>
      </div>
      {sidebarCollapsed ? (
        <nav className="flex-1 space-y-2 overflow-y-auto px-2 py-3" aria-label={title}>
          {items.flatMap(entry => isGroup(entry) ? entry.children : [entry]).map(item => (
            <CollapsedLink key={item.href} item={item} active={isActivePath(pathname, item.href)} />
          ))}
        </nav>
      ) : (
        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label={title}>
          {items.map(entry =>
            isGroup(entry) ? (
              <Group
                key={entry.label}
                group={entry}
                pathname={pathname}
                open={!collapsed[entry.label]}
                onToggle={() => toggle(entry.label)}
              />
            ) : (
              <LeafLink key={entry.href} item={entry} active={isActivePath(pathname, entry.href)} />
            )
          )}
        </nav>
      )}
    </aside>
  )
}

function Group({
  group,
  pathname,
  open,
  onToggle,
}: {
  group: NavGroup
  pathname: string
  open: boolean
  onToggle: () => void
}) {
  const hasActiveChild = group.children.some(c => isActivePath(pathname, c.href))
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        className={cn(
          'flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-bold transition-all',
          hasActiveChild ? 'text-[var(--green)]' : 'text-[var(--dark)]/80 hover:bg-white/60'
        )}
      >
        <span className="grid h-7 w-7 place-items-center text-[var(--muted)]"><NavIcon icon={group.icon} /></span>
        <span className="flex-1 text-start">{group.label}</span>
        <Icon name="chevron-down" size={12} className={cn('text-[var(--muted)] transition-transform', open ? '' : '-rotate-90')} />
      </button>
      {open && (
        <div className="mt-1 me-4 space-y-1 border-e-2 border-[var(--hairline)] pe-3">
          {group.children.map(child => (
            <LeafLink key={child.href} item={child} active={isActivePath(pathname, child.href)} sub />
          ))}
        </div>
      )}
    </div>
  )
}

function LeafLink({ item, active, sub }: { item: NavLeaf; active: boolean; sub?: boolean }) {
  return (
    <Link
      href={item.href}
      className={cn(
        'flex items-center gap-3 rounded-[var(--radius-md)] font-medium transition-all',
        sub ? 'px-3 py-2 text-[13px]' : 'px-3 py-2.5 text-sm',
        active
          ? 'border border-[var(--hairline)] bg-[var(--surface)] text-[var(--green)] shadow-[var(--shadow-sm)]'
          : 'text-[var(--dark)]/70 hover:bg-white/60 hover:text-[var(--dark)]'
      )}
    >
      <span className={cn('grid place-items-center', active ? 'text-[var(--green)]' : 'text-[var(--muted)]', sub ? 'h-6 w-6' : 'h-7 w-7')}><NavIcon icon={item.icon} size={sub ? 16 : 18} /></span>
      {item.label}
    </Link>
  )
}

function CollapsedLink({ item, active }: { item: NavLeaf; active: boolean }) {
  return (
    <Link
      href={item.href}
      title={item.label}
      aria-label={item.label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-11 w-full items-center justify-center rounded-[var(--radius-md)] transition-all',
        active
          ? 'border border-[var(--hairline)] bg-[var(--surface)] text-[var(--green)] shadow-[var(--shadow-sm)]'
          : 'text-[var(--muted)] hover:bg-white/65 hover:text-[var(--dark)]'
      )}
    >
      <NavIcon icon={item.icon} size={20} />
      <span className="pointer-events-none absolute start-[calc(100%+0.65rem)] top-1/2 z-50 w-max -translate-y-1/2 rounded-md border border-white/70 bg-[var(--dark)] px-3 py-1.5 text-xs font-bold text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
        {item.label}
      </span>
    </Link>
  )
}
