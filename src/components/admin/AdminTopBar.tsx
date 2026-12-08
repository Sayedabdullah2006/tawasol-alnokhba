'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import ClientNameFixed from '@/components/ui/ClientNameFixed'
import Icon from './ui/Icon'

interface AdminUser { fullName: string; role: string }

/** الشريط العلوي الخاص بلوحة الإدارة: هوية + روابط سريعة + قائمة الحساب. */
export default function AdminTopBar() {
  const router = useRouter()
  const supabase = createClient()
  const [user, setUser] = useState<AdminUser | null>(null)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: { user: authUser } } = await supabase.auth.getUser()
      if (!authUser || !active) return
      const { data: profile } = await supabase.from('profiles').select('full_name, role').eq('id', authUser.id).single()
      if (active) setUser({ fullName: profile?.full_name || authUser.email?.split('@')[0] || 'مدير', role: profile?.role || 'admin' })
    })()
    return () => { active = false }
  }, [supabase])

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const logout = async () => {
    await supabase.auth.signOut()
    setUser(null); setOpen(false)
    router.push('/'); router.refresh()
  }

  return (
    <header className="glass-panel sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b border-white/60 px-4 md:px-6">
      <Link href="/admin" className="flex items-center gap-2.5" aria-label="لوحة الإدارة">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-8 w-auto object-contain" onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} />
        <span className="text-sm font-black text-[var(--dark)]">لوحة الإدارة</span>
        <span className="hidden rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10px] font-black text-[var(--dark)] sm:inline">همزة</span>
      </Link>

      <div className="flex items-center gap-1.5">
        <Link href="/" title="عرض الموقع" aria-label="عرض الموقع" className="grid h-9 w-9 place-items-center rounded-[var(--radius-md)] text-[var(--muted)] transition hover:bg-white/70 hover:text-[var(--dark)]">
          <Icon name="external" size={18} />
        </Link>

        {user && (
          <div className="relative" ref={ref}>
            <button onClick={() => setOpen(o => !o)} className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-white/60 bg-white/50 py-1.5 ps-1.5 pe-2.5 text-sm font-medium text-[var(--dark)] transition hover:bg-white/80">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--green)] text-xs font-black text-white">{user.fullName.charAt(0)}</span>
              <ClientNameFixed name={user.fullName} maxLength={14} className="hidden max-w-[110px] sm:block" />
              <Icon name="chevron-down" size={14} className={cn('transition-transform', open && 'rotate-180')} />
            </button>
            {open && (
              <div className="glass-panel absolute end-0 z-50 mt-2 w-56 overflow-hidden rounded-[var(--radius-md)]">
                <div className="border-b border-[var(--hairline)] px-4 py-3">
                  <ClientNameFixed name={user.fullName} className="text-sm font-bold text-[var(--dark)]" />
                  <p className="text-xs text-[var(--muted)]">مدير المنصة</p>
                </div>
                <Link href="/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-4 py-3 text-sm text-[var(--dark)] transition hover:bg-[var(--surface-2)]"><Icon name="requests" size={16} /> لوحة العميل</Link>
                <Link href="/dashboard/profile" onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-4 py-3 text-sm text-[var(--dark)] transition hover:bg-[var(--surface-2)]"><Icon name="users" size={16} /> الملف الشخصي</Link>
                <button onClick={logout} className="flex w-full cursor-pointer items-center gap-2.5 border-t border-[var(--hairline)] px-4 py-3 text-sm text-[var(--danger)] transition hover:bg-[var(--danger-soft)]"><Icon name="logout" size={16} /> تسجيل الخروج</button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}
