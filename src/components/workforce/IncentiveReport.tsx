"use client";
import type { IncentiveView } from "@/lib/workforce/incentive-core";
import { DECISIONS, type DecisionKey } from "@/lib/workforce/incentives";

export const money = (value: string | number | null | undefined) =>
  `${Number(value ?? 0).toLocaleString("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ر.س`;
const count = (value: string) => Number(value).toLocaleString("ar-SA", { maximumFractionDigits: 2 });
const pct = (value: string) => (value === "" ? "—" : `${Number(value).toLocaleString("ar-SA", { maximumFractionDigits: 2 })}٪`);
export const ACCRUAL_KIND: Record<string, string> = {
  performance_allowance: "بدل الأداء", sales_commission: "عمولة المبيعات",
  allowance_adjustment: "تسوية بدل الأداء", commission_adjustment: "تسوية عمولة المبيعات",
};
export const ACCRUAL_STATUS: Record<string, string> = {
  pending: "محسوب وبانتظار اعتماد المدير", approved: "معتمد ومرحّل لكشف الراتب", returned: "أُعيد للمراجعة", superseded: "استُبدل بإعادة احتساب",
};
const STATUS_TONE: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900", approved: "bg-emerald-100 text-emerald-900", returned: "bg-rose-100 text-rose-900", superseded: "bg-slate-100 text-slate-700",
};
const isMoney = (source: string) => source === "collected_profit";

/** The same calculation for manager and employee; the employee copy carries no cost documents or colleague data. */
export default function IncentiveReport({ view, admin }: { view: IncentiveView; admin: boolean }) {
  const { result, policy, facts, month } = view;
  if (!policy || !result)
    return (
      <p className="rounded-2xl border border-dashed border-[var(--hairline)] p-5 text-sm leading-7 text-[var(--muted)]">
        لا توجد سياسة مبيعات وعمولات سارية لهذا الشهر؛ يبقى كشف الراتب على النظام السابق دون أي بند إضافي.
      </p>
    );
  const a = result.allowance, c = result.commission;
  const accruals = facts.accruals.filter((x) => x.earn_month.slice(0, 7) === month && x.status !== "superseded");
  const position = a.position.index ? `الشهر ${a.position.index.toLocaleString("ar-SA")} من الخدمة` : a.position.note;
  return (
    <div className="space-y-5" dir="rtl">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="بدل الأداء المتوقع" value={a.enabled ? money(a.amount) : "غير مشمول"} hint={a.enabled ? `السقف ${money(a.cap)} · ${a.status === "needs_review" ? "يحتاج مراجعة المدير" : "محسوب"}` : "غير مفعّل في سياستك"} />
        <Stat label="عمولة المبيعات المتوقعة" value={c.enabled ? money(c.amount) : "غير مشمولة"} hint={c.enabled ? `على ربح مؤهل ${money(c.qualifying_profit)}` : "غير مفعّلة في سياستك"} />
        <Stat label="إجمالي المتغير المتوقع" value={money(result.total)} hint={`${policy.name} · الإصدار ${policy.version} · ${position}`} />
      </div>
      {view.pending_decisions.length > 0 && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
          قرارات مالية لم يحسمها المالك بعد؛ الأرقام تعرض افتراضًا مؤقتًا لا يُعتمد ولا يُرحّل: {view.pending_decisions.map((k) => DECISIONS[k as DecisionKey].label).join("، ")}.
        </p>
      )}
      {a.enabled && a.review.length > 0 && (
        <p className="rounded-2xl border border-sky-300 bg-sky-50 p-4 text-sm leading-7 text-sky-950">{a.review.join(" · ")}</p>
      )}

      {a.enabled && (
        <section>
          <h3 className="mb-2 font-bold text-[var(--dark)]">مؤشرات بدل الأداء</h3>
          <p className="mb-3 text-xs leading-6 text-[var(--muted)]">كل بند = مبلغه × نسبة الإنجاز (حتى 100٪)، والمجموع لا يتجاوز السقف. تقييم المهام من محرك المهام وحده، منفصلًا عن التقييم الكلي.</p>
          <div className="overflow-x-auto rounded-2xl border border-[var(--hairline)]">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-[var(--surface-2)] text-xs text-[var(--muted)]">
                <tr><th className="p-3 text-start">المؤشر</th><th className="p-3 text-start">المستهدف</th><th className="p-3 text-start">المحقق</th><th className="p-3 text-start">قيد الاعتماد</th><th className="p-3 text-start">النسبة</th><th className="p-3 text-start">مبلغ البند</th><th className="p-3 text-start">المستحق</th></tr>
              </thead>
              <tbody>
                {a.components.map((line) => (
                  <tr key={line.key} className="border-t border-[var(--hairline)] align-top">
                    <td className="p-3">
                      <p className="font-bold">{line.label}</p>
                      {line.note && <p className="mt-1 text-xs leading-6 text-[var(--muted)]">{line.note}</p>}
                      {(line.counted.length > 0 || line.excluded.length > 0) && (
                        <details className="mt-2 text-xs leading-6">
                          <summary className="cursor-pointer text-[var(--green)]">ما احتُسب وما استُبعد</summary>
                          <ul className="mt-1 space-y-1">
                            {line.counted.map((i) => <li key={i.id}>✓ {i.label} · {i.occurred_on}</li>)}
                            {line.excluded.map((i) => <li key={i.id} className="text-rose-800">✗ {i.label} — {i.reason}</li>)}
                          </ul>
                        </details>
                      )}
                    </td>
                    <td className="p-3">{line.source === "task_score" ? "100" : isMoney(line.source) ? money(line.target) : count(line.target)}</td>
                    <td className="p-3">{line.status === "needs_review" ? "بانتظار المراجعة" : isMoney(line.source) ? money(line.actual) : count(line.actual)}</td>
                    <td className="p-3">{line.pending ? line.pending.toLocaleString("ar-SA") : "—"}</td>
                    <td className="p-3">{pct(line.ratio)}</td>
                    <td className="p-3">{money(line.max)}</td>
                    <td className="p-3 font-bold">{money(line.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {a.enabled && a.tracking.length > 0 && (
        <section>
          <h3 className="mb-2 font-bold text-[var(--dark)]">مؤشرات للمتابعة فقط</h3>
          <p className="mb-3 text-xs leading-6 text-[var(--muted)]">لا تدخل في البدل ولا يشترط بلوغها لصرف أي بند.</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {a.tracking.map((t) => (
              <li key={t.key} className="rounded-2xl border border-[var(--hairline)] p-3 text-sm">
                <p className="font-bold">{t.label}</p>
                <p className="mt-1">{isMoney(t.source) ? money(t.actual) : count(t.actual)} {t.target !== null && <>من {isMoney(t.source) ? money(t.target) : count(t.target)}</>}{t.pending ? ` · ${t.pending.toLocaleString("ar-SA")} قيد الاعتماد` : ""}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{t.note}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {c.enabled && (
        <section>
          <h3 className="mb-2 font-bold text-[var(--dark)]">العمولة: شرائح الشهر وصفقاته</h3>
          <p className="mb-3 text-xs leading-6 text-[var(--muted)]">تُحتسب بعد التحصيل وخصم التكاليف المعتمدة ودون ضريبة القيمة المضافة، بشرائح تبدأ من جديد كل شهر. لا عمولة على خسارة ولا دين على الموظفة.</p>
          {c.tiers.length > 0 ? (
            <ul className="mb-3 space-y-1 text-sm">
              {c.tiers.map((t) => (
                <li key={t.from} className="flex flex-wrap justify-between gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2">
                  <span>{count(t.rate)}٪ على {money(t.base)} (من {money(t.from)}{t.to ? ` إلى ${money(t.to)}` : " فأكثر"})</span><b>{money(t.amount)}</b>
                </li>
              ))}
            </ul>
          ) : <p className="mb-3 text-sm text-[var(--muted)]">لا ربح مؤهل في هذا الشهر.</p>}
          <div className="space-y-2">
            {c.deals.map((d) => (
              <div key={d.opportunity_id} className="rounded-2xl border border-[var(--hairline)] p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{d.title} · {d.account}</p>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${d.status === "eligible" ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>{d.status === "eligible" ? "مؤهلة" : d.reason}</span>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                  <dt className="text-[var(--muted)]">العقد</dt><dd>{money(d.contract)}</dd>
                  <dt className="text-[var(--muted)]">المحصل دون الضريبة</dt><dd>{money(d.collected_net)}</dd>
                  <dt className="text-[var(--muted)]">المرتجعات</dt><dd>{money(d.refunds_net)}</dd>
                  <dt className="text-[var(--muted)]">التكاليف المعتمدة</dt><dd>{money(d.costs)}{d.pending_costs ? ` · ${d.pending_costs.toLocaleString("ar-SA")} معلقة` : ""}</dd>
                  <dt className="text-[var(--muted)]">الربح التراكمي</dt><dd>{money(d.cumulative_profit)}</dd>
                  <dt className="text-[var(--muted)]">سبق احتسابه</dt><dd>{money(d.baseline)}</dd>
                  <dt className="text-[var(--muted)]">المؤهل هذا الشهر</dt><dd className="font-bold">{money(d.qualifying)}</dd>
                </dl>
                {d.collections.length > 0 && <p className="mt-2 text-xs text-[var(--muted)]">دفعات الشهر: {d.collections.map((x) => `${x.occurred_on} ${money(x.gross)}`).join(" · ")}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-2 font-bold text-[var(--dark)]">حالة الاعتماد والصرف</h3>
        {accruals.length ? (
          <ul className="space-y-2 text-sm">
            {accruals.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--hairline)] p-3">
                <span><b>{ACCRUAL_KIND[x.kind]}</b> · {money(x.amount)} · <span className="text-xs text-[var(--muted)]">{x.posting_ref}</span></span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[x.status]}`}>
                  {ACCRUAL_STATUS[x.status]}{x.payroll_month ? ` · كشف ${x.payroll_month.slice(0, 7)}` : ""}
                </span>
                {x.status === "returned" && x.decision_reason && <p className="w-full text-xs text-rose-800">سبب الإعادة: {x.decision_reason}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--muted)]">{view.month_ended ? "لم يُعتمد استحقاق هذا الشهر بعد." : "الشهر جارٍ؛ الأرقام متوقعة وتُعتمد بعد انتهائه وإغلاق شهر المبيعات."}</p>
        )}
        <p className="mt-2 text-xs leading-6 text-[var(--muted)]">اعتماد العمولة لا يعني اعتماد الراتب ولا إثبات صرفه؛ يظهر البند في كشف الراتب ويُصرف مع اعتماده.</p>
      </section>
      {admin && view.variances.length > 0 && (
        <p className="rounded-2xl border border-violet-300 bg-violet-50 p-4 text-sm leading-7 text-violet-950">
          فروق على شهر معتمد: {view.variances.map((v) => `${ACCRUAL_KIND[v.kind]} ${money(v.difference)} (المعتمد ${money(v.approved)} والمعاد احتسابه ${money(v.recalculated)})`).join(" · ")}. الفرق الموجب يُعتمد كتسوية مستقلة، والسالب لا يُسجل دينًا ويُعرض على المالك.
        </p>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-[var(--hairline)] bg-white p-4">
      <p className="text-xs text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-xl font-black text-[var(--dark)]">{value}</p>
      <p className="mt-1 text-xs leading-6 text-[var(--muted)]">{hint}</p>
    </div>
  );
}
