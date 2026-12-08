// هل يملك هذا المسار «chrome» الإدارة المخصّص (شريط علوي + جانبي)،
// أم يستخدم شكلًا آخر؟ منطقة الموظفين لها chrome منفصل، فتُستثنى.

export function isAdminChrome(pathname: string): boolean {
  if (pathname === '/admin/workforce' || pathname.startsWith('/admin/workforce/')) return false
  return pathname === '/admin' || pathname.startsWith('/admin/')
}
