// هيكل تحميل فوري لكل مسارات الإدارة أثناء الانتقال (بدل شاشة فارغة ثم سبينر).
export default function Loading() {
  return (
    <div role="status" aria-label="جارٍ التحميل" className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <div className="h-8 w-56 animate-pulse rounded-xl bg-slate-200" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
    </div>
  )
}
