import { redirect } from "next/navigation";
import { workforceActor } from "@/lib/workforce/server";
import { WorkforceError } from "@/lib/workforce/validation";
import AdminNavigation from "@/components/workforce/AdminNavigation";
import WorkforceBreadcrumb from "@/components/workforce/WorkforceBreadcrumb";
export default async function WorkforceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let actor;
  try {
    actor = await workforceActor();
  } catch (error) {
    if (error instanceof WorkforceError && error.status === 401)
      redirect("/auth/login?next=/admin/workforce");
    if (error instanceof WorkforceError && error.status === 403)
      redirect("/employee/unavailable");
    throw error;
  }
  if (actor.role !== "admin") redirect("/employee");
  return (
    <div className="mx-auto flex w-full max-w-screen-2xl flex-col">
      <AdminNavigation />
      <div data-page-content className="min-w-0 flex-1">
        <WorkforceBreadcrumb />
        {children}
      </div>
    </div>
  );
}
