import { type NavEntry, type NavLeaf } from '@/components/layout/Sidebar'
import AdminAreaShell from '@/components/workforce/AdminAreaShell'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

// قائمة شجرية: أقسام رئيسية وتحتها روابط فرعية ذات علاقة.
const adminNav: NavEntry[] = [
  { href: '/admin', label: 'الإحصائيات', icon: 'dashboard' },
  { href: '/admin/workforce', label: 'إدارة الموظفين', icon: 'users' },
  { href: '/admin/virtual-office', label: 'المكتب الافتراضي', icon: 'office' },
  {
    label: 'الطلبات والعملاء',
    icon: 'requests',
    children: [
      { href: '/admin/requests', label: 'الطلبات', icon: 'requests' },
      { href: '/admin/inventor-store-requests', label: 'طلبات مسار المخترع', icon: 'store' },
      { href: '/admin/member-requests', label: 'طلبات الأعضاء', icon: 'members' },
      { href: '/admin/memberships', label: 'الأعضاء', icon: 'members' },
      { href: '/admin/influencers', label: 'المؤثرون', icon: 'influencers' },
      { href: '/admin/users', label: 'المستخدمون', icon: 'users' },
    ],
  },
  {
    label: 'المحتوى والنشر',
    icon: 'content',
    children: [
      { href: '/admin/studio', label: 'استوديو الذكاء (مستقل)', icon: 'studio' },
      { href: '/admin/social', label: 'خطة النشر اليومية', icon: 'calendar' },
      { href: '/admin/social/inso-2026', label: 'تغطية INSO 2026', icon: 'content' },
      { href: '/admin/newsletter', label: 'النخبة في ٧', icon: 'mail' },
      { href: '/admin/social/calendar', label: 'تقويم الجدولة', icon: 'calendar' },
      { href: '/admin/x-radar', label: 'رادار X', icon: 'radar' },
      { href: '/admin/x-insights', label: 'تحليلات X', icon: 'chart' },
      { href: '/admin/integrations', label: 'النشر للقنوات', icon: 'link' },
      { href: '/showcase', label: 'مجلة المبدعين', icon: 'brand' },
    ],
  },
  {
    label: 'المبيعات والتسعير',
    icon: 'sales',
    children: [
      { href: '/admin/categories', label: 'الفئات والمزايا', icon: 'settings' },
      { href: '/admin/discounts', label: 'أكواد الخصم', icon: 'discount' },
    ],
  },
  {
    label: 'الإعدادات والهوية',
    icon: 'settings',
    children: [
      { href: '/admin/brand', label: 'شعار التصاميم', icon: 'brand' },
      { href: '/admin/site-content', label: 'محتوى النموذج', icon: 'content' },
    ],
  },
]

// نسخة مسطّحة (روابط فقط) لشريط التنقّل السفلي في الجوال.
const adminFlatNav: NavLeaf[] = adminNav.flatMap(e => ('children' in e ? e.children : [e]))

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const auth = await createServerSupabaseClient()
  const { data: { user } } = await auth.auth.getUser()
  if (!user) redirect('/auth/login?next=/admin')
  const { data: profile } = await auth.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') redirect(profile?.role === 'employee' ? '/employee' : '/dashboard')
  return (
    <AdminAreaShell items={adminNav} flatItems={adminFlatNav}>{children}</AdminAreaShell>
  )
}
