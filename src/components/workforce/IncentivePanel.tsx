"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import type { IncentiveView } from "@/lib/workforce/incentive-core";
import {
  DECISIONS, INCENTIVE_SOURCES, samiaTemplate, validatePolicyConfig,
  type DecisionKey, type IncentiveResult, type PolicyConfig, type PolicyRow,
} from "@/lib/workforce/incentives";
import IncentiveReport, { ACCRUAL_KIND, money } from "./IncentiveReport";
import { api, controlClass, Field, Notice, Panel } from "./shared";

const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const previousMonth = (m: string) => { const [y, n] = m.split("-").map(Number); const d = new Date(Date.UTC(y, n - 2, 1)); return d.toISOString().slice(0, 7); };
const ORIGIN = { employee: "فرصة أنشأتها الموظفة", company: "فرصة من الشركة", existing_client: "عميل قائم", renewal: "تجديد" } as const;
const GAP = { insufficient_assignments: "تكليفات غير كافية", not_completed: "مهام لم تُنجز", pending_approval: "مهام تنتظر الاعتماد" } as const;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

type Preview = { month: string; result: IncentiveResult; fixed: { basic: string; allowances: { title?: string; name?: string; amount: string | number }[] } | null; pending_decisions: string[] };

export default function IncentivePanel({ employeeId }: { employeeId: string }) {
  const [month, setMonth] = useState(previousMonth(thisMonth()));
  const [view, setView] = useState<IncentiveView | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [reason, setReason] = useState("");
  const [reload, setReload] = useState(0);
  const keys = useRef<Record<string, string>>({});

  useEffect(() => {
    let live = true;
    api<IncentiveView>(`/api/workforce/incentives?employee_id=${employeeId}&month=${month}`)
      .then((v) => { if (live) { setView(v); setError(""); } })
      .catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [employeeId, month, reload]);

  /** One request key per pending action: a double click or retry repeats the same request, never a second one. */
  const run = useCallback(async (label: string, command: string, payload: Record<string, unknown>, needsReason = true) => {
    if (needsReason && reason.trim().length < 3) { setError("اكتب سبب الإجراء أولًا (3 أحرف على الأقل)"); return null; }
    const key = (keys.current[label] ??= crypto.randomUUID());
    setBusy(label); setError(""); setMessage("");
    try {
      const data = await api<unknown>("/api/workforce/incentives", { method: "POST", body: JSON.stringify({ command, request_key: key, payload: { reason, ...payload } }) });
      delete keys.current[label];
      setMessage("تم الحفظ"); setReload((n) => n + 1);
      return data;
    } catch (e) { setError((e as Error).message); return null; } finally { setBusy(""); }
  }, [reason]);

  return (
    <Panel title="المبيعات والعمولات" description="سياسة الموظفة، احتساب بدل الأداء والعمولة من الأنشطة والتحصيل المعتمد، واعتماد ترحيلها لكشف الراتب.">
      <div className="space-y-6" dir="rtl">
        <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
          <Field label="شهر الاكتساب" id="inc-month">
            <input id="inc-month" type="month" className={controlClass} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </Field>
          <Field label="سبب الإجراء (يُحفظ في السجل)" id="inc-reason">
            <input id="inc-reason" className={controlClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: مطابقة الإيصالات وفواتير المورد" />
          </Field>
        </div>
        <div className="sticky top-2 z-10 space-y-2" aria-live="polite">
          <Notice message={error} error />
          <Notice message={message} />
        </div>
        {!view ? <p className="text-sm text-[var(--muted)]">جارٍ التحميل…</p> : (
          <>
            <IncentiveReport view={view} admin />
            <Accruals view={view} busy={busy} run={run} />
            <TaskReview view={view} busy={busy} run={run} />
            <Deals view={view} busy={busy} run={run} />
            <Policies key={view.month} view={view} employeeId={employeeId} busy={busy} run={run} setError={setError} />
            <details className="rounded-2xl border border-[var(--hairline)] p-4 text-sm">
              <summary className="cursor-pointer font-bold">سجل التعديلات والاعتمادات</summary>
              <ul className="mt-3 space-y-1 text-xs leading-6">
                {view.facts.events.map((e) => <li key={e.id}>{e.created_at.slice(0, 16).replace("T", " ")} · {e.entity} · {e.action} · {e.reason}</li>)}
                {!view.facts.events.length && <li className="text-[var(--muted)]">لا توجد أحداث بعد.</li>}
              </ul>
            </details>
          </>
        )}
      </div>
    </Panel>
  );
}

type Run = (label: string, command: string, payload: Record<string, unknown>, needsReason?: boolean) => Promise<unknown>;

function Accruals({ view, busy, run }: { view: IncentiveView; busy: string; run: Run }) {
  if (!view.result || !view.policy) return null;
  const base = { employee_id: view.facts.employee.id, month: view.month };
  if (!view.month_ended) return <p className="text-sm text-[var(--muted)]">يُحتسب الاستحقاق ويُعتمد بعد انتهاء الشهر.</p>;
  const blocked = view.pending_decisions.length > 0;
  return (
    <section className="space-y-3">
      <h3 className="font-bold text-[var(--dark)]">الاعتماد</h3>
      {blocked && <p className="text-sm text-amber-900">لا يمكن إرسال الاستحقاق قبل حسم القرارات المالية في السياسة.</p>}
      {view.prepared.map((p) => {
        const enabled = p.kind === "performance_allowance" ? view.result!.allowance.enabled : view.result!.commission.enabled;
        if (!enabled) return null;
        const needsReview = p.kind === "performance_allowance" && view.result!.allowance.status === "needs_review";
        const live = p.live;
        return (
          <div key={p.kind} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--hairline)] p-3 text-sm">
            <span><b>{ACCRUAL_KIND[p.kind]}</b> · المحسوب الآن {money(p.amount)}{live ? ` · المسجل ${money(live.amount)}` : ""}{live && !p.unchanged && live.status === "pending" ? " · تغيرت المدخلات" : ""}</span>
            <span className="flex flex-wrap gap-2">
              {(!live || (live.status === "pending" && !p.unchanged)) && (
                <Button size="sm" disabled={!!busy || blocked || needsReview} loading={busy === `submit-${p.kind}`} onClick={() => run(`submit-${p.kind}`, "submit_accrual", { ...base, kind: p.kind })}>
                  {live ? "إعادة الاحتساب" : "احتساب وإرسال للاعتماد"}
                </Button>
              )}
              {live?.status === "pending" && p.unchanged && (
                <Button size="sm" disabled={!!busy} loading={busy === `approve-${p.kind}`} onClick={() => run(`approve-${p.kind}`, "approve_accrual", { ...base, kind: p.kind, id: live.id })}>اعتماد وترحيل للكشف</Button>
              )}
              {live && (
                <Button size="sm" variant="outline" disabled={!!busy} loading={busy === `return-${p.kind}`} onClick={() => run(`return-${p.kind}`, "return_accrual", { id: live.id })}>إعادة مع السبب</Button>
              )}
            </span>
            {needsReview && <p className="w-full text-xs text-sky-900">أكمل مراجعة تقييم المهام أدناه قبل احتساب البدل.</p>}
          </div>
        );
      })}
      {view.variances.filter((v) => Number(v.difference) > 0).map((v) => {
        const pending = view.facts.accruals.find((a) => a.kind === v.kind && a.adjusts_accrual_id === v.base.id && a.status === "pending");
        return (
          <div key={v.kind} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-3 text-sm">
            <span>{ACCRUAL_KIND[v.kind]} بفرق {money(v.difference)}</span>
            {pending ? (
              <Button size="sm" disabled={!!busy} onClick={() => run(`approve-${v.kind}`, "approve_accrual", { ...base, kind: v.kind, id: pending.id })}>اعتماد التسوية</Button>
            ) : (
              <Button size="sm" disabled={!!busy} onClick={() => run(`submit-${v.kind}`, "submit_accrual", { ...base, kind: v.kind })}>تسجيل تسوية مستقلة</Button>
            )}
          </div>
        );
      })}
    </section>
  );
}

function TaskReview({ view, busy, run }: { view: IncentiveView; busy: string; run: Run }) {
  const line = view.result?.allowance.components.find((c) => c.source === "task_score");
  const [score, setScore] = useState("");
  const [category, setCategory] = useState<keyof typeof GAP>("insufficient_assignments");
  const [evidence, setEvidence] = useState("");
  if (!line || (line.status !== "needs_review" && !view.task.review)) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
      <h3 className="font-bold text-sky-950">مراجعة تقييم المهام</h3>
      <p className="text-xs leading-6 text-sky-950">المؤهل {view.task.eligible}/{view.task.required} · المسند {view.task.assigned} · بانتظار الاعتماد {view.task.pending}. لا يُحوَّل النقص إلى صفر أو درجة كاملة تلقائيًا.</p>
      {view.task.review && <p className="text-sm">المراجعة الحالية: {view.task.review.score} — {GAP[view.task.review.category]} — {view.task.review.reason}</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="الدرجة (0–100)" id="tr-score"><input id="tr-score" inputMode="decimal" className={controlClass} value={score} onChange={(e) => setScore(e.target.value)} /></Field>
        <Field label="الحالة" id="tr-cat"><select id="tr-cat" className={controlClass} value={category} onChange={(e) => setCategory(e.target.value as keyof typeof GAP)}>{Object.entries(GAP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="رابط الدليل" id="tr-ev"><input id="tr-ev" dir="ltr" className={controlClass} value={evidence} onChange={(e) => setEvidence(e.target.value)} /></Field>
      </div>
      <Button size="sm" disabled={!!busy} onClick={() => run("task-review", "task_review", { employee_id: view.facts.employee.id, month: view.month, score: Number(score), category, evidence_url: evidence })}>حفظ المراجعة</Button>
    </section>
  );
}

function Deals({ view, busy, run }: { view: IncentiveView; busy: string; run: Run }) {
  const deals = view.facts.opportunities.filter((o) => view.facts.activities.some((a) => a.opportunity_id === o.id && (a.metric === "contract" || a.metric === "collection")));
  if (!deals.length) return null;
  return (
    <section className="space-y-3">
      <h3 className="font-bold text-[var(--dark)]">السجل المالي للصفقات</h3>
      {deals.map((o) => <Deal key={o.id} view={view} opp={o} busy={busy} run={run} />)}
    </section>
  );
}
function Deal({ view, opp, busy, run }: { view: IncentiveView; opp: IncentiveView["facts"]["opportunities"][number]; busy: string; run: Run }) {
  const f = view.facts.financials.find((x) => x.opportunity_id === opp.id);
  const [form, setForm] = useState({ origin: f?.origin ?? "employee", vat_mode: f?.vat_mode ?? "", vat_rate: f?.vat_rate ?? "15", beneficiary_id: f?.beneficiary_id ?? opp.source_employee_id, costs_confirmed: f?.costs_confirmed ?? false, preapprove: !!f?.preapproved_at, preapproval_reason: "", renewal_participation: f?.renewal_participation ?? "" });
  const [cost, setCost] = useState({ kind: "cost", amount: "", occurred_on: "", description: "", reference: "", evidence_url: "" });
  const costs = view.facts.costs.filter((c) => c.opportunity_id === opp.id);
  const set = (k: string, v: unknown) => setForm((s) => ({ ...s, [k]: v }));
  return (
    <details className="rounded-2xl border border-[var(--hairline)] p-4 text-sm">
      <summary className="cursor-pointer font-bold">{opp.title} · {opp.account_name}</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="مصدر الفرصة" id={`o-${opp.id}`}><select id={`o-${opp.id}`} className={controlClass} value={form.origin} onChange={(e) => set("origin", e.target.value)}>{Object.entries(ORIGIN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="المبالغ المحصلة" id={`v-${opp.id}`}><select id={`v-${opp.id}`} className={controlClass} value={form.vat_mode} onChange={(e) => set("vat_mode", e.target.value)}><option value="">لم يُحدد بعد</option><option value="excluded">دون ضريبة</option><option value="included">شاملة الضريبة</option></select></Field>
        <Field label="نسبة الضريبة ٪" id={`r-${opp.id}`}><input id={`r-${opp.id}`} inputMode="decimal" className={controlClass} value={form.vat_rate} onChange={(e) => set("vat_rate", e.target.value)} /></Field>
      </div>
      <label className="mt-3 flex items-center gap-2"><input type="checkbox" checked={form.costs_confirmed} onChange={(e) => set("costs_confirmed", e.target.checked)} /> اكتملت تكاليف الصفقة المباشرة واعتُمدت</label>
      {form.origin !== "employee" && <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={form.preapprove} onChange={(e) => set("preapprove", e.target.checked)} /> موافقة مسبقة على استحقاق الموظفة (قبل التعاقد)</label>}
      {form.origin !== "employee" && form.preapprove && !f?.preapproved_at && <input className={`${controlClass} mt-2`} placeholder="سبب الموافقة المسبقة" value={form.preapproval_reason} onChange={(e) => set("preapproval_reason", e.target.value)} />}
      {form.origin === "renewal" && <textarea className={`${controlClass} mt-2`} placeholder="توثيق مشاركة الموظفة في تفاوض التجديد" value={form.renewal_participation} onChange={(e) => set("renewal_participation", e.target.value)} />}
      <Button className="mt-3" size="sm" disabled={!!busy} onClick={() => run(`fin-${opp.id}`, "deal_financials", { opportunity_id: opp.id, version: f?.version ?? 0, ...form, vat_rate: Number(form.vat_rate) })}>حفظ السجل المالي</Button>

      <h4 className="mt-5 font-bold">التكاليف والمرتجعات</h4>
      <ul className="mt-2 space-y-1">
        {costs.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-xs">
            <span>{c.kind === "refund" ? "مرتجع" : "تكلفة"} · {money(c.amount)} · {c.occurred_on} · {c.description} · {c.reference}</span>
            {c.status === "pending" ? (
              <span className="flex gap-2">
                <Button size="sm" disabled={!!busy} onClick={() => run(`cost-a-${c.id}`, "decide_cost", { id: c.id, status: "approved" })}>اعتماد</Button>
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(`cost-r-${c.id}`, "decide_cost", { id: c.id, status: "rejected" })}>رفض</Button>
              </span>
            ) : <span>{c.status === "approved" ? "معتمد" : "مرفوض"}</span>}
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <select className={controlClass} value={cost.kind} onChange={(e) => setCost({ ...cost, kind: e.target.value })}><option value="cost">تكلفة مباشرة</option><option value="refund">مرتجع أو إشعار دائن</option></select>
        <input className={controlClass} inputMode="decimal" placeholder="المبلغ" value={cost.amount} onChange={(e) => setCost({ ...cost, amount: e.target.value })} />
        <input className={controlClass} type="date" value={cost.occurred_on} onChange={(e) => setCost({ ...cost, occurred_on: e.target.value })} />
        <input className={controlClass} placeholder="الوصف" value={cost.description} onChange={(e) => setCost({ ...cost, description: e.target.value })} />
        <input className={controlClass} placeholder="رقم الفاتورة أو المستند" value={cost.reference} onChange={(e) => setCost({ ...cost, reference: e.target.value })} />
        <input className={controlClass} dir="ltr" placeholder="رابط الدليل" value={cost.evidence_url} onChange={(e) => setCost({ ...cost, evidence_url: e.target.value })} />
      </div>
      <Button className="mt-2" size="sm" variant="outline" disabled={!!busy} onClick={() => run(`cost-${opp.id}`, "deal_cost", { id: crypto.randomUUID(), opportunity_id: opp.id, ...cost, amount: Number(cost.amount) })}>إضافة البند (ينتظر الاعتماد)</Button>
    </details>
  );
}

function Policies({ view, employeeId, busy, run, setError }: { view: IncentiveView; employeeId: string; busy: string; run: Run; setError: (m: string) => void }) {
  const policies = view.facts.policies as PolicyRow[];
  const templates = view.facts.templates as PolicyRow[];
  const current = policies.filter((p) => p.status === "active").at(-1);
  const [config, setConfig] = useState<PolicyConfig>(() => clone(current?.config ?? templates[0]?.config ?? samiaTemplate()));
  const [templateId, setTemplateId] = useState<string>(templates[0]?.id ?? "");
  const [name, setName] = useState(current?.name ?? `سياسة ${view.facts.employee.full_name}`);
  const [effective, setEffective] = useState(`${view.facts.today.slice(0, 7)}-01`);
  const [trial, setTrial] = useState(view.month);
  const [preview, setPreview] = useState<Preview | null>(null);
  const edit = (fn: (c: PolicyConfig) => void) => setConfig((c) => { const n = clone(c); fn(n); setPreview(null); return n; });

  const showPreview = async () => {
    try { validatePolicyConfig(config); } catch (e) { setError((e as Error).message); return; }
    try { setPreview(await api<Preview>("/api/workforce/incentives", { method: "POST", body: JSON.stringify({ command: "preview", request_key: crypto.randomUUID(), payload: { employee_id: employeeId, month: trial, config } }) })); }
    catch (e) { setError((e as Error).message); }
  };
  const comp = view.facts.compensation;
  return (
    <section className="space-y-4 rounded-2xl border border-[var(--hairline)] p-4">
      <h3 className="font-bold text-[var(--dark)]">سياسة الأهلية</h3>
      <p className="text-xs leading-6 text-[var(--muted)]">
        الراتب الثابت من إعداد الراتب الحالي: {comp ? `${money(comp.basic_salary)} أساسي + ${comp.allowances.map((a) => `${a.title ?? a.name ?? "بدل"} ${money(a.amount)}`).join(" + ")}` : "لا يوجد إعداد راتب"}. التعديل يُحفظ إصدارًا جديدًا بتاريخ سريان؛ لا يغيّر الأشهر السابقة ولا الموظفين الآخرين.
      </p>
      <ul className="space-y-2 text-sm">
        {policies.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2">
            <span>{p.name} · الإصدار {p.version} · يسري من {p.effective_from} · {{ draft: "مسودة", active: "سارية", archived: "مؤرشفة" }[p.status]}{(p as PolicyRow & { preview?: { total?: string } }).preview?.total ? ` · معاينة ${money((p as PolicyRow & { preview: { total: string } }).preview.total)}` : ""}</span>
            <span className="flex gap-2">
              {p.status === "draft" && <Button size="sm" disabled={!!busy} onClick={() => run(`act-${p.id}`, "activate_policy", { id: p.id })}>تفعيل</Button>}
              {p.status !== "archived" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(`arc-${p.id}`, "archive_policy", { id: p.id })}>أرشفة</Button>}
            </span>
          </li>
        ))}
        {!policies.length && <li className="text-[var(--muted)]">لا توجد سياسة؛ الموظفة على النظام السابق.</li>}
      </ul>

      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="القالب" id="p-tpl">
          <select id="p-tpl" className={controlClass} value={templateId} onChange={(e) => { setTemplateId(e.target.value); const t = templates.find((x) => x.id === e.target.value); edit((c) => Object.assign(c, clone(t?.config ?? samiaTemplate()))); }}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} (إصدار {t.version})</option>)}
            <option value="">نموذج سامية الافتراضي</option>
          </select>
        </Field>
        <Field label="اسم السياسة" id="p-name"><input id="p-name" className={controlClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="يسري من" id="p-eff"><input id="p-eff" type="month" className={controlClass} value={effective.slice(0, 7)} onChange={(e) => setEffective(`${e.target.value}-01`)} /></Field>
        <Field label="شهر المعاينة" id="p-trial"><input id="p-trial" type="month" className={controlClass} value={trial} onChange={(e) => setTrial(e.target.value)} /></Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={config.allowance.enabled} onChange={(e) => edit((c) => { c.allowance.enabled = e.target.checked; })} /> بدل الأداء مفعّل</label>
        <Field label="سقف البدل" id="p-cap"><input id="p-cap" inputMode="decimal" className={controlClass} value={config.allowance.cap} onChange={(e) => edit((c) => { c.allowance.cap = e.target.value; })} /></Field>
        <Field label="الحد الأدنى للمهام المؤهلة" id="p-min"><input id="p-min" inputMode="numeric" className={controlClass} value={config.allowance.minimum_tasks} onChange={(e) => edit((c) => { c.allowance.minimum_tasks = Number(e.target.value) || 0; })} /></Field>
      </div>
      <div className="space-y-3">
        {config.allowance.stages.map((s, i) => (
          <div key={i} className="overflow-x-auto rounded-xl border border-[var(--hairline)] p-3">
            <p className="mb-2 text-sm font-bold">الشهر {s.from_month}{s.to_month === null ? " فما بعده" : s.to_month !== s.from_month ? ` إلى ${s.to_month}` : ""} من الخدمة</p>
            <table className="w-full min-w-[520px] text-xs">
              <thead><tr className="text-[var(--muted)]"><th className="p-1 text-start">البند</th><th className="p-1 text-start">المبلغ</th><th className="p-1 text-start">المستهدف</th></tr></thead>
              <tbody>
                {s.components.map((c, j) => (
                  <tr key={c.key}>
                    <td className="p-1">{INCENTIVE_SOURCES[c.source]}</td>
                    <td className="p-1"><input aria-label="المبلغ" inputMode="decimal" className={controlClass} value={c.amount} onChange={(e) => edit((x) => { x.allowance.stages[i].components[j].amount = e.target.value; })} /></td>
                    <td className="p-1">{c.source === "task_score" ? "100" : <input aria-label="المستهدف" inputMode="decimal" className={controlClass} value={c.target} onChange={(e) => edit((x) => { x.allowance.stages[i].components[j].target = e.target.value; })} />}</td>
                  </tr>
                ))}
                {s.tracking.map((t, j) => (
                  <tr key={t.key} className="text-[var(--muted)]">
                    <td className="p-1">{INCENTIVE_SOURCES[t.source]} (متابعة فقط)</td><td className="p-1">—</td>
                    <td className="p-1"><input aria-label="مستهدف المتابعة" inputMode="decimal" className={controlClass} value={t.target ?? ""} placeholder="غير مطلوب" onChange={(e) => edit((x) => { x.allowance.stages[i].tracking[j].target = e.target.value === "" ? null : e.target.value; })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={config.commission.enabled} onChange={(e) => edit((c) => { c.commission.enabled = e.target.checked; })} /> العمولة مفعّلة</label>
        <Field label="المستفيد" id="p-ben"><select id="p-ben" className={controlClass} value={config.commission.beneficiary} onChange={(e) => edit((c) => { c.commission.beneficiary = e.target.value as "source" | "closer"; })}><option value="source">منشئة الفرصة الموثقة قبل التعاقد</option><option value="closer">مسؤولة الإغلاق والمتابعة</option></select></Field>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-xs">
          <thead><tr className="text-[var(--muted)]"><th className="p-1 text-start">من</th><th className="p-1 text-start">إلى</th><th className="p-1 text-start">النسبة ٪</th></tr></thead>
          <tbody>
            {config.commission.tiers.map((t, i) => (
              <tr key={i}>
                <td className="p-1"><input aria-label="من" className={controlClass} value={t.from} onChange={(e) => edit((c) => { c.commission.tiers[i].from = e.target.value; })} /></td>
                <td className="p-1"><input aria-label="إلى" className={controlClass} value={t.to ?? ""} placeholder="مفتوح" onChange={(e) => edit((c) => { c.commission.tiers[i].to = e.target.value === "" ? null : e.target.value; })} /></td>
                <td className="p-1"><input aria-label="النسبة" className={controlClass} value={t.rate} onChange={(e) => edit((c) => { c.commission.tiers[i].rate = e.target.value; })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-bold">قرارات مالية يحسمها المالك قبل التفعيل</p>
        {(Object.keys(DECISIONS) as DecisionKey[]).map((k) => (
          <Field key={k} label={DECISIONS[k].label} id={`d-${k}`}>
            <select id={`d-${k}`} className={controlClass} value={config.decisions[k] ?? ""} onChange={(e) => edit((c) => { (c.decisions as Record<string, string | null>)[k] = e.target.value || null; })}>
              <option value="">لم يُحسم بعد</option>
              {Object.entries(DECISIONS[k].options).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </Field>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!!busy} onClick={showPreview}>معاينة الأثر على شهر تجريبي</Button>
        <Button size="sm" disabled={!!busy || !preview} onClick={() => run("save-policy", "save_policy", { employee_id: employeeId, template_id: templateId || null, name, effective_from: effective, preview_month: trial, config })}>حفظ مسودة الإصدار</Button>
      </div>
      {preview && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-7">
          <p className="font-bold">أثر السياسة على {preview.month}</p>
          <p>بدل الأداء {money(preview.result.allowance.amount)} · العمولة {money(preview.result.commission.amount)} · الإجمالي المتغير {money(preview.result.total)}</p>
          {preview.pending_decisions.length > 0 && <p className="text-amber-900">المعاينة تستخدم افتراضًا مؤقتًا للقرارات غير المحسومة، ولا يمكن تفعيل السياسة قبل حسمها.</p>}
        </div>
      )}
    </section>
  );
}
