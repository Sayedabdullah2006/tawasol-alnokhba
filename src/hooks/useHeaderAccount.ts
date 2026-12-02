'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { createClient } from '@/lib/supabase'

interface UserInfo {
  id: string
  fullName: string
  role: string
}

export function useHeaderAccount() {
  const pathname = usePathname()
  const supabase = createClient()
  const [user, setUser] = useState<UserInfo | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    let sequence = 0
    const load = async () => {
      const request = ++sequence
      try {
        const { data: { session }, error } = await supabase.auth.getSession()
        if (!active || request !== sequence) return
        if (error) throw error
        if (!session) { setUser(null); return }
        const response = await fetch('/api/auth/session', {
          cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10000),
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (!active || request !== sequence) return
        if (response.status === 401) { setUser(null); return }
        if (!response.ok) return // A temporary outage is not proof of logout.
        const result = await response.json()
        if (active && request === sequence) setUser(result.user)
      } catch {
        // Keep the last verified navigation state during a connection outage.
      } finally {
        if (active && request === sequence) setLoading(false)
      }
    }
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    void load()
    window.addEventListener('focus', refreshVisible)
    window.addEventListener('pageshow', refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        ++sequence
        setUser(null)
        setLoading(false)
      } else {
        // Run outside the Auth callback's lock and ignore older responses.
        queueMicrotask(() => { if (active) void load() })
      }
    })

    return () => {
      active = false
      ++sequence
      subscription.unsubscribe()
      window.removeEventListener('focus', refreshVisible)
      window.removeEventListener('pageshow', refreshVisible)
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [supabase, pathname])

  const dashboardLink = user?.role === 'admin' ? '/admin' : user?.role === 'employee' ? '/employee' : '/dashboard'
  return { supabase, user, loading, dashboardLink, setUser }
}
