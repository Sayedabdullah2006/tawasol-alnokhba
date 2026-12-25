"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import PortalIcon from "@/components/layout/PortalIcon";
import NavGlider from "@/components/motion/NavGlider";
const links = [
  ["/admin/workforce", "الأداء", "performance"],
  ["/admin/workforce/sales", "المبيعات", "sales"],
  ["/admin/workforce/tasks", "المهام", "tasks"],
  ["/admin/workforce/meetings", "الاجتماعات", "meetings"],
  ["/admin/workforce/employees", "الموظفات", "people"],
  ["/admin/workforce/people", "شؤون الفريق", "profile"],
  ["/admin/workforce/attendance", "الحضور والإجازات", "attendance"],
  ["/admin/workforce/payroll", "الرواتب والحوافز", "finance"],
  ["/admin/workforce/approvals", "طلبات الموظفات", "requests"],
  ["/admin/workforce/knowledge", "مركز المعرفة", "knowledge"],
];
export default function AdminNavigation({ activePath }: { activePath?: string } = {}) {
  const currentPath = usePathname(), pathname = activePath ?? currentPath;
  return (
    <nav
      aria-label="أقسام إدارة الفريق المستقلة"
      className="portal-dock employee-dock grid w-full grid-cols-2 gap-2 min-[390px]:grid-cols-3 sm:grid-cols-5 xl:grid-cols-10"
    >
      <NavGlider />
      {links.map(([href, label, icon]) => (
        <Link
          key={href}
          href={href}
          aria-current={
            pathname === href ||
            (href !== "/admin/workforce" && pathname.startsWith(href + "/"))
              ? "page"
              : undefined
          }
          className="portal-launcher h-full"
        >
          <PortalIcon name={icon} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
