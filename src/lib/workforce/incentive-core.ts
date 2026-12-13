// Read model → engine → command payloads. No Supabase or Next.js imports, so the API route and the
// development preview server (backed by the real SQL in PGlite) run exactly the same code.
import { createHash } from "node:crypto";
import { WorkforceError } from "./validation";
import {
  accrualSnapshot, canonical, computeIncentives, pendingDecisions, policyForMonth, scopeForEmployee, validatePolicyConfig, variances,
  type AccrualRow, type IncentiveFacts, type IncentiveResult, type PolicyConfig, type PolicyRow, type TaskInput, type TaskReview,
} from "./incentives";

export type IncentiveFactsRow = IncentiveFacts & {
  admin: boolean;
  compensation: { id: string; basic_salary: string; allowances: { title?: string; name?: string; amount: string | number }[]; effective_from: string; revision: number } | null;
  policies: PolicyRow[]; templates: PolicyRow[]; task_reviews: (TaskReview & { id: string; employee_id: string })[];
  payroll: { month: string; status: string; paid_amount: string; total_amount: string; incentive_amount: string; incentives: { accrual_id: string; posting_ref: string; kind: string; title: string; earn_month: string; amount: string }[]; manual_items: unknown[] }[];
  events: { id: number; entity: string; action: string; reason: string; created_at: string }[];
  today: string;
};
export type PreparedAccrual = { kind: "performance_allowance" | "sales_commission"; amount: string; fingerprint: string; live: AccrualRow | null; unchanged: boolean };
export type IncentiveView = {
  month: string; facts: IncentiveFactsRow; policy: PolicyRow | null; task: TaskInput; result: IncentiveResult | null;
  prepared: PreparedAccrual[]; variances: ReturnType<typeof variances>; pending_decisions: string[]; month_ended: boolean;
};
export type PolicyPreview = { month: string; result: IncentiveResult; fixed: { basic: string; allowances: NonNullable<IncentiveFactsRow["compensation"]>["allowances"] } | null; pending_decisions: string[] };
/** Task score from the existing engine only; counts let the manager see why a score is missing. */
export type TaskSummary = Omit<TaskInput, "review">;
export type IncentiveDeps = {
  facts(employeeId: string, month: string): Promise<IncentiveFactsRow>;
  task(employeeId: string, month: string, minimum: number): Promise<TaskSummary>;
  rpc(command: string, payload: Record<string, unknown>, key: string): Promise<unknown>;
};

export const fingerprint = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");

async function taskInput(deps: IncentiveDeps, facts: IncentiveFactsRow, month: string, minimum: number): Promise<TaskInput> {
  const summary = await deps.task(facts.employee.id, month, minimum);
  const review = facts.task_reviews.find((r) => r.month.slice(0, 7) === month) ?? null;
  return {
    ...summary,
    review: review ? { month: review.month, score: String(review.score), category: review.category, reason: review.reason, evidence_url: review.evidence_url, created_at: review.created_at } : null,
  };
}

function prepare(result: IncentiveResult, accruals: AccrualRow[], month: string): PreparedAccrual[] {
  return (["performance_allowance", "sales_commission"] as const).map((kind) => {
    const snap = accrualSnapshot(result, kind);
    const print = fingerprint(snap);
    const live = accruals.find((a) => a.kind === kind && a.earn_month.slice(0, 7) === month && !a.adjusts_accrual_id && (a.status === "pending" || a.status === "approved")) ?? null;
    return { kind, amount: snap.amount, fingerprint: print, live, unchanged: !!live && live.fingerprint === print };
  });
}

export async function buildView(deps: IncentiveDeps, employeeId: string, month: string): Promise<IncentiveView> {
  const raw = await deps.facts(employeeId, month);
  const facts = raw.admin ? raw : ({ ...raw, ...scopeForEmployee(raw) } as IncentiveFactsRow);
  const policy = policyForMonth(facts.policies.filter((p) => p.status === "active"), month);
  const task = await taskInput(deps, facts, month, policy?.config.allowance.minimum_tasks ?? 5);
  const result = computeIncentives(facts, policy, month, task);
  return {
    month, facts, policy, task, result,
    prepared: result && raw.admin ? prepare(result, facts.accruals, month) : [],
    variances: result ? variances(result, facts.accruals) : [],
    pending_decisions: policy ? pendingDecisions(policy.config) : [],
    month_ended: month < raw.today.slice(0, 7),
  };
}

/** Effect of a draft policy on a trial month, shown before saving and stored as the activation preview. */
export async function buildPreview(deps: IncentiveDeps, employeeId: string, month: string, config: PolicyConfig): Promise<PolicyPreview> {
  const facts = await deps.facts(employeeId, month);
  if (!facts.admin) throw new WorkforceError("هذه العملية متاحة لمدير النظام فقط", 403);
  const task = await taskInput(deps, facts, month, config.allowance.minimum_tasks);
  const result = computeIncentives(facts, { id: "preview", version: 0, name: "معاينة", config }, month, task)!;
  const fixed = facts.compensation ? { basic: facts.compensation.basic_salary, allowances: facts.compensation.allowances } : null;
  return { month, result, fixed, pending_decisions: pendingDecisions(config) };
}

/**
 * Manager commands. Amounts are never taken from the browser: they are recalculated here from the
 * same read model, and the database re-checks authority, tiers, caps, policy version and the fingerprint.
 */
export async function runCommand(deps: IncentiveDeps, command: string, p: Record<string, unknown>, key: string) {
  const reason = String(p.reason ?? "").trim();
  if (command === "save_template") return deps.rpc(command, { lineage: p.lineage ?? null, name: p.name, config: validatePolicyConfig(p.config), reason }, key);
  if (command === "save_policy") {
    const config = validatePolicyConfig(p.config);
    const employeeId = String(p.employee_id);
    const trialMonth = String(p.preview_month ?? String(p.effective_from).slice(0, 7));
    const preview = await buildPreview(deps, employeeId, trialMonth, config);
    return deps.rpc(command, {
      employee_id: employeeId, template_id: p.template_id ?? null, name: p.name, effective_from: p.effective_from, config, reason,
      preview: { month: trialMonth, total: preview.result.total, allowance: preview.result.allowance.amount, commission: preview.result.commission.amount, assumptions: preview.pending_decisions },
    }, key);
  }
  if (command === "task_review") return deps.rpc(command, { ...p, month: `${String(p.month)}-01`, reason }, key);
  if (["activate_policy", "archive_policy", "deal_financials", "deal_cost", "decide_cost", "return_accrual"].includes(command)) return deps.rpc(command, { ...p, reason }, key);
  if (command === "submit_accrual" || command === "approve_accrual") {
    const employeeId = String(p.employee_id), month = String(p.month);
    const view = await buildView(deps, employeeId, month);
    if (!view.result || !view.policy) throw new WorkforceError("لا توجد سياسة سارية لهذا الشهر", 409);
    const kind = String(p.kind);
    if (kind === "allowance_adjustment" || kind === "commission_adjustment") {
      const v = view.variances.find((x) => x.kind === kind);
      if (!v) throw new WorkforceError("لا يوجد فرق يحتاج تسوية", 409);
      const calculation = { adjusts: v.base.id, approved: v.approved, recalculated: v.recalculated, difference: v.difference, note: reason };
      const print = fingerprint({ amount: v.difference, calculation: { ...calculation, note: "" } });
      if (command === "approve_accrual") return deps.rpc(command, { id: p.id, fingerprint: print, reason }, key);
      return deps.rpc(command, { employee_id: employeeId, earn_month: `${month}-01`, kind, adjusts_accrual_id: v.base.id, amount: v.difference, calculation, fingerprint: print, policy_id: view.policy.id, policy_version: view.policy.version, reason }, key);
    }
    const prepared = view.prepared.find((x) => x.kind === kind);
    if (!prepared) throw new WorkforceError("نوع الاستحقاق غير صحيح");
    if (command === "approve_accrual") return deps.rpc(command, { id: p.id, fingerprint: prepared.fingerprint, reason }, key);
    const snap = accrualSnapshot(view.result, prepared.kind);
    return deps.rpc(command, { employee_id: employeeId, earn_month: `${month}-01`, kind, amount: snap.amount, calculation: snap.calculation, fingerprint: prepared.fingerprint, policy_id: view.policy.id, policy_version: view.policy.version, reason }, key);
  }
  throw new WorkforceError("الإجراء غير معروف");
}
