"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import Header from "./Header";
import Footer from "./Footer";
import DiscountPopup from "@/components/ui/DiscountPopup";
import WorkforceHeader from "@/components/workforce/WorkforceHeader";
import { isAdminChrome } from "@/lib/admin/chrome";

/** Internal workspaces never mount customer navigation, marketing or promotions. */
export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/') return children;
  if (pathname.startsWith('/checkout/partner')) {
    return <div className="min-h-screen bg-cream"><header className="border-b border-border bg-card px-5 py-4 text-sm font-bold">تواصل النخبة · الدفع الآمن</header>{children}</div>;
  }
  const employee =
    pathname === "/employee" || pathname.startsWith("/employee/");
  const workforceAdmin =
    pathname === "/admin/workforce" || pathname.startsWith("/admin/workforce/");

  if (employee || workforceAdmin) {
    return (
      <>
        <WorkforceHeader admin={workforceAdmin} />
        <main
          id="workspace-main"
          className="flex min-w-0 flex-1 flex-col pt-28 sm:pt-24"
        >
          {children}
        </main>
        <footer className="px-5 pb-24 pt-6 text-center text-xs text-muted md:pb-6">
          تواصل النخبة · {employee ? "بوابة الموظف" : "إدارة فريق العمل"}
        </footer>
      </>
    );
  }

  // لوحة الإدارة تملك chrome خاصًّا (AdminAreaShell): بلا هيدر/فوتر/عروض تسويقية.
  if (isAdminChrome(pathname)) {
    return <main id="admin-main" className="flex min-w-0 flex-1 flex-col">{children}</main>;
  }

  return (
    <>
      <Header />
      <main className="min-w-0 flex-1 flex flex-col pt-[84px]">{children}</main>
      <Footer />
      <DiscountPopup />
    </>
  );
}
