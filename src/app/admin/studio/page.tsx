'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import StandaloneStudio from '@/components/admin/StandaloneStudio'
import { PageHeader } from '@/components/admin/ui'

export default function AdminStandaloneStudioPage() {
  const router = useRouter()
  const supabase = createClient()
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const check = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { router.push('/auth/login'); return }
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      if (profile?.role !== 'admin') { router.push('/dashboard'); return }
      setLoading(false)
    }
    check()
  }, [supabase, router])

  if (loading) return <LoadingSpinner size="lg" />

  return (
    <div className="min-h-screen bg-[var(--surface-2)]">
      <div className="max-w-3xl mx-auto p-4 md:p-6">
        <PageHeader
          breadcrumb={[{ label: 'الطلبات', href: '/admin/requests' }, { label: 'الاستوديو المستقل' }]}
          title="🤖 استوديو الذكاء الاصطناعي (مستقل)"
          description="أدخل الخبر ونفّذ الخطوات يدوياً لتوليد المحتوى والتصاميم — بلا حاجة لطلب."
          className="mb-5"
        />
        <StandaloneStudio />
      </div>
    </div>
  )
}
