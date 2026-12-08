"use client";
import { usePathname } from "next/navigation";
import Sidebar, {
  type NavEntry,
  type NavLeaf,
} from "@/components/layout/Sidebar";
import BottomNav from "@/components/layout/BottomNav";
import GenerationJobMonitor from "@/components/admin/GenerationJobMonitor";
import AdminTopBar from "@/components/admin/AdminTopBar";
export default function AdminAreaShell({
  children,
  items,
  flatItems,
}: {
  children: React.ReactNode;
  items: NavEntry[];
  flatItems: NavLeaf[];
}) {
  const pathname = usePathname();
  if (
    pathname === "/admin/workforce" ||
    pathname.startsWith("/admin/workforce/")
  )
    return children;
  return (
    <div className="admin-shell flex min-h-screen w-full min-w-0 flex-1 flex-col overflow-x-clip">
      <AdminTopBar />
      <div className="flex w-full min-w-0 flex-1 overflow-x-clip md:px-3">
        <Sidebar items={items} title="لوحة الإدارة" />
        <div className="admin-content w-full min-w-0 flex-1 overflow-x-clip pb-20 md:pb-0">
          {children}
        </div>
      </div>
      <BottomNav items={flatItems} />
      <GenerationJobMonitor />
    </div>
  );
}
