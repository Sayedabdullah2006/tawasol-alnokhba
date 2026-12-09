"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/admin/ui/Icon";
import PageHeader from "@/components/admin/ui/PageHeader";

// ترويسة موحّدة لصفحات الفريق — عنوان + وصف + مسار بأسلوب PageHeader نفسه
// المستخدم في بقيّة الإدارة. مُركّبة في تخطيط /admin/workforce (نطاق الإدارة
// فقط). العناوين الداخلية للمكوّنات المشتركة مكبوتة في وضع الإدارة عبر
// خاصيّة admin/hideHeading، فتبقى كما هي في بوابة الموظّف ولا تتكرّر هنا.

type Page = { title: string; description?: string };

const PAGES: Record<string, Page> = {
  tasks: { title: "المهام", description: "متابعة مهام الفريق وتوزيعها" },
  meetings: { title: "الاجتماعات", description: "تقويم الاجتماعات وجدولتها" },
  employees: { title: "الموظفون", description: "إدارة ملفّات أعضاء الفريق" },
  people: { title: "رحلات الفريق", description: "تقدّم أعضاء الفريق وتطويرهم" },
  attendance: { title: "الحضور والإجازات", description: "سجلّ الحضور وطلبات الإجازات" },
  payroll: { title: "الرواتب والحوافز", description: "كشوف الرواتب والمستحقات" },
  approvals: { title: "طلبات الموظفين", description: "مراجعة الطلبات واعتمادها" },
  knowledge: { title: "مركز المعرفة", description: "أدلّة الفريق وموارده" },
  notifications: { title: "الإشعارات", description: "إشعارات الفريق وإعداداتها" },
  profile: { title: "حسابي", description: "بيانات حسابك وبطاقتك" },
};

const SALES: Record<string, string> = {
  goals: "الأهداف الشهرية",
  crm: "المبيعات",
  competition: "لوحة التنافس",
  reviews: "تقييم المبيعات",
};

export default function WorkforceBreadcrumb() {
  const pathname = usePathname() ?? "";
  const rest = pathname.replace(/^\/admin\/workforce\/?/, "");
  const segs = rest.split("/").filter(Boolean);
  const seg0 = segs[0] ?? "";
  const seg1 = segs[1];

  const trail: { label: string; href?: string }[] = [
    { label: "الإدارة", href: "/admin" },
    { label: "الفريق", href: "/admin/workforce" },
  ];

  let page: Page | null = null;

  if (seg0 === "sales") {
    const title = SALES[seg1 ?? "crm"] ?? "المبيعات";
    page = { title, description: "متابعة المبيعات والأهداف" };
    trail.push({ label: title });
  } else if (seg0 && PAGES[seg0] && !seg1) {
    page = PAGES[seg0];
    trail.push({ label: PAGES[seg0].title });
  } else if (seg0 && PAGES[seg0] && seg1) {
    // صفحة تفصيلية (تحمل عنوانها الخاص) — نكتفي بالمسار
    trail.push({ label: PAGES[seg0].title });
  }
  // الجذر (لوحة الفريق) يحمل ترويسة PortalIntro الخاصّة؛ نكتفي بالمسار.

  if (!page) {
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

  return (
    <div className="mx-auto w-full max-w-screen-2xl px-4 pt-5 md:px-8">
      <PageHeader title={page.title} description={page.description} breadcrumb={trail} />
    </div>
  );
}
