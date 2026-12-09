"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/admin/ui/Icon";

// مسار تنقّل موحّد لصفحات الفريق — يطابق أسلوب PageHeader في بقيّة الإدارة.
// يُعرض فوق محتوى كل صفحة /admin/workforce دون تعديل المكوّنات المشتركة
// (التي تظهر عناوينها كما هي في بوابة الموظّف).
const LABELS: Record<string, string> = {
  "": "لوحة الفريق",
  tasks: "المهام",
  meetings: "الاجتماعات",
  employees: "الموظفون",
  people: "رحلات الفريق",
  attendance: "الحضور والإجازات",
  payroll: "الرواتب",
  approvals: "الاعتمادات",
  knowledge: "مركز المعرفة",
  notifications: "الإشعارات",
  profile: "حسابي",
  sales: "المبيعات",
};

export default function WorkforceBreadcrumb() {
  const pathname = usePathname() ?? "";
  const rest = pathname.replace(/^\/admin\/workforce\/?/, "");
  const segment = rest.split("/")[0] ?? "";
  const leaf = LABELS[segment] ?? "الفريق";

  const trail: { label: string; href?: string }[] = [
    { label: "الإدارة", href: "/admin" },
    { label: "الفريق", href: "/admin/workforce" },
  ];
  if (segment) trail.push({ label: leaf });
  else trail[1] = { label: "لوحة الفريق" };

  return (
    <nav
      className="mx-auto flex w-full max-w-screen-2xl items-center gap-1 px-4 pt-5 text-xs text-[var(--muted)] md:px-8"
      aria-label="المسار"
    >
      {trail.map((c, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <Icon name="chevron" size={12} className="rotate-180 opacity-50" />}
          {c.href && i < trail.length - 1 ? (
            <Link href={c.href} className="transition-colors hover:text-[var(--green)]">
              {c.label}
            </Link>
          ) : (
            <span className="text-[var(--dark)]/70">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
