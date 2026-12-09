import { type NavEntry, type NavLeaf } from '@/components/layout/Sidebar'
import AdminAreaShell from '@/components/workforce/AdminAreaShell'
import { createServerSupabaseClient } from '@/lib/supabase-server'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

// قائمة شجرية: أقسام رئيسية وتحتها روابط فرعية ذات علاقة.
// البنية الجديدة: نظام تنقّل واحد منظّم في مساحات عمل حسب عمل المالك.
// (راجع docs/admin-restructure-design.md)
const adminNav: NavEntry[] = [
  { href: '/admin', label: 'لوحة القيادة', icon: '📊' },
  {
    label: 'الطلبات',
    icon: '🧾',
    children: [
      { href: '/admin/requests', label: 'الطلبات', icon: '🧾' },
      { href: '/admin/member-requests', label: 'طلبات الأعضاء', icon: '◈' },
      { href: '/admin/inventor-store-requests', label: 'طلبات المخترع', icon: '◉' },
    ],
  },
  {
    label: 'الأعضاء والعملاء',
    icon: '★',
    children: [
      { href: '/admin/memberships', label: 'الأعضاء', icon: '★' },
      { href: '/admin/users', label: 'المستخدمون', icon: '👤' },
    ],
  },
  {
    label: 'المحتوى',
    icon: '📣',
    children: [
      { href: '/admin/studio', label: 'استوديو الذكاء', icon: '🤖' },
      { href: '/admin/social', label: 'الخطة اليومية', icon: '🗓️' },
      { href: '/admin/social/calendar', label: 'تقويم الجدولة', icon: '📆' },
      { href: '/admin/newsletter', label: 'النشرة', icon: '🗞️' },
      { href: '/admin/integrations', label: 'التوزيع للقنوات', icon: '🔗' },
      { href: '/admin/social/inso-2026', label: 'حملة INSO 2026', icon: '⚛️' },
    ],
  },
  {
    label: 'النمو — First1Saudi',
    icon: '📡',
    children: [
      { href: '/admin/x-radar', label: 'رادار X', icon: '📡' },
      { href: '/admin/x-insights', label: 'تحليلات X', icon: '𝕏' },
      { href: '/showcase', label: 'مجلة المبدعين', icon: '🎬' },
    ],
  },
  {
    label: 'الكتالوج والتسعير',
    icon: '🛒',
    children: [
      { href: '/admin/packages', label: 'الباقات والأسعار', icon: '▦' },
      { href: '/admin/categories', label: 'الفئات والمزايا', icon: '⚙️' },
      { href: '/admin/discounts', label: 'أكواد الخصم', icon: '🏷️' },
      { href: '/admin/influencers', label: 'المؤثرون والتسعير', icon: '👥' },
    ],
  },
  {
    label: 'الفريق',
    icon: '🧑‍💼',
    children: [
      { href: '/admin/workforce', label: 'الأداء', icon: '📈' },
      { href: '/admin/workforce/sales', label: 'المبيعات', icon: '💰' },
      { href: '/admin/workforce/tasks', label: 'المهام', icon: '✅' },
      { href: '/admin/workforce/meetings', label: 'الاجتماعات', icon: '📅' },
      { href: '/admin/workforce/employees', label: 'الموظفات', icon: '👥' },
      { href: '/admin/workforce/people', label: 'شؤون الفريق', icon: '🗂️' },
      { href: '/admin/workforce/attendance', label: 'الحضور والإجازات', icon: '🕒' },
      { href: '/admin/workforce/payroll', label: 'الرواتب والحوافز', icon: '💵' },
      { href: '/admin/workforce/approvals', label: 'طلبات الموظفات', icon: '📥' },
      { href: '/admin/workforce/knowledge', label: 'مركز المعرفة', icon: '📚' },
    ],
  },
  { href: '/admin/virtual-office', label: 'المكتب الافتراضي', icon: '🏢' },
  {
    label: 'الإعدادات والأدوات',
    icon: '🎨',
    children: [
      { href: '/admin/brand', label: 'شعار التصاميم', icon: '🖼️' },
      { href: '/admin/site-content', label: 'محتوى النموذج', icon: '📄' },
      { href: '/admin/debug', label: 'تشخيص النظام', icon: '🧪' },
      { href: '/admin/email-tools', label: 'أدوات الإيميل', icon: '✉️' },
      { href: '/admin/reminders', label: 'التذكيرات اليومية', icon: '⏰' },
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
