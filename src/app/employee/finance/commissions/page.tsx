import EmployeeFinanceRecords from "@/components/workforce/EmployeeFinanceRecords";
import EmployeeIncentives from "@/components/workforce/EmployeeIncentives";
import { employeePageActor } from "@/lib/workforce/employee-page";
export default async function Page() {
  const { employee } = await employeePageActor();
  return (
    <div className="space-y-6">
      <EmployeeIncentives employeeId={employee.id} />
      <EmployeeFinanceRecords employeeId={employee.id} section="commissions" />
    </div>
  );
}
