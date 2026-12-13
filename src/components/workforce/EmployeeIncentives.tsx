"use client";
import { useEffect, useState } from "react";
import type { IncentiveView } from "@/lib/workforce/incentive-core";
import IncentiveReport from "./IncentiveReport";
import { api, controlClass, Field, Notice, Panel } from "./shared";

const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);

/** The employee's own targets, achievement, expected allowance and commission, and approval status. */
export default function EmployeeIncentives({ employeeId }: { employeeId: string }) {
  const [month, setMonth] = useState(thisMonth());
  const [view, setView] = useState<IncentiveView | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api<IncentiveView>(`/api/workforce/incentives?employee_id=${employeeId}&month=${month}`)
      .then((v) => { if (live) { setView(v); setError(""); } })
      .catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [employeeId, month]);
  return (
    <Panel title="أهدافي ودخلي المتوقع" description="ما يُحتسب من أنشطتك المعتمدة وتحصيلك، وسبب كل مبلغ، وحالة اعتماده وصرفه.">
      <div className="space-y-4" dir="rtl">
        <div className="max-w-[200px]">
          <Field label="الشهر" id="my-inc-month">
            <input id="my-inc-month" type="month" className={controlClass} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </Field>
        </div>
        <Notice message={error} error />
        {view ? <IncentiveReport view={view} admin={false} /> : !error && <p className="text-sm text-[var(--muted)]">جارٍ التحميل…</p>}
      </div>
    </Panel>
  );
}
