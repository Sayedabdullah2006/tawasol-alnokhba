// Sales incentives: one pure engine for the server, previews and accounting tests.
// All money is integer halalas (BigInt). Ratios are exact fractions; one rounding
// policy (half up to the halala) is applied per displayed line.
import { textField, WorkforceError } from "./validation";

// ───────────────────────────── Types ─────────────────────────────

export const INCENTIVE_SOURCES = {
  task_score: "تقييم المهام وحده",
  qualified_opportunities: "فرص مؤهلة",
  meetings_quotes: "اجتماعات أو عروض تجارية مؤهلة",
  collected_profit: "صافي الربح المحصّل المؤهل",
  new_contacts: "عملاء جدد تم التواصل معهم",
  deals: "صفقات فعلية",
} as const;
export type IncentiveSource = keyof typeof INCENTIVE_SOURCES;

export type AllowanceComponent = { key: string; source: IncentiveSource; amount: string; target: string };
export type TrackingTarget = { key: string; source: IncentiveSource; target: string | null };
export type AllowanceStage = { from_month: number; to_month: number | null; components: AllowanceComponent[]; tracking: TrackingTarget[] };
export type CommissionTier = { from: string; to: string | null; rate: string };

export const DECISIONS = {
  partial_start_month: {
    label: "شهر المباشرة الجزئي",
    options: {
      counts: "يُحتسب شهر المباشرة شهرًا أول كاملًا",
      prorated: "يُحتسب شهرًا أول بمستهدفات وسقوف نسبية لأيام الخدمة",
      excluded: "لا بدل في شهر المباشرة الجزئي، ويبدأ الشهر الأول من الشهر التالي",
    },
  },
  late_cost_approval: {
    label: "تأخر اعتماد التكاليف لشهر لاحق",
    options: {
      wait: "تنتظر الصفقة حتى اعتماد تكاليفها؛ وإن اعتُمد شهرها يُقترح فرق موجب كتسوية، ولا يُسجل فرق سالب دينًا",
      owner_review: "كل تكلفة تُعتمد بعد صرف عمولة الصفقة تُعرض على المالك لقرار مستقل",
    },
  },
  refund_after_payout: {
    label: "المرتجع بعد الصرف",
    options: {
      offset_same_deal: "يُعوَّض من أرباح الصفقة نفسها لاحقًا دون دين على الموظفة",
      owner_review: "يُعرض كل مرتجع بعد الصرف على المالك لقرار مستقل، ولا يُكرر صرف الربح المسترد",
    },
  },
  payout_cycle: {
    label: "دورة الصرف",
    options: {
      next_month: "يُرحّل استحقاق الشهر إلى كشف الشهر التالي",
      same_month: "يُرحّل إلى كشف شهر الاكتساب نفسه إن كان مسودة",
    },
  },
  meeting_quote_same_opportunity: {
    label: "اجتماع وعرض للفرصة نفسها في الشهر",
    options: {
      count_both: "يُحتسبان نشاطين مستقلين",
      count_once: "يُحتسبان نشاطًا مؤهلًا واحدًا",
    },
  },
} as const;
export type DecisionKey = keyof typeof DECISIONS;
export type Decisions = { [K in DecisionKey]: keyof (typeof DECISIONS)[K]["options"] | null };
/** Shown, clearly labelled, when a preview runs before the owner decides. */
export const PREVIEW_ASSUMPTIONS: { [K in DecisionKey]: keyof (typeof DECISIONS)[K]["options"] } = {
  partial_start_month: "counts",
  late_cost_approval: "wait",
  refund_after_payout: "offset_same_deal",
  payout_cycle: "next_month",
  meeting_quote_same_opportunity: "count_both",
};

export type PolicyConfig = {
  fixed: { basic: string; allowances: { name: string; amount: string }[] };
  probation_days: number;
  allowance: { enabled: boolean; cap: string; minimum_tasks: number; stages: AllowanceStage[] };
  commission: {
    enabled: boolean;
    basis: "collected_net_profit";
    beneficiary: "source" | "closer";
    tiers: CommissionTier[];
    preapproval_origins: ("company" | "existing_client" | "renewal")[];
    renewal_requires_negotiation: boolean;
  };
  decisions: Decisions;
};
export type PolicyRow = {
  id: string; kind: "template" | "employee"; employee_id: string | null; template_id: string | null;
  name: string; version: number; effective_from: string | null; status: "draft" | "active" | "archived";
  reason: string; config: PolicyConfig; created_at: string; activated_at: string | null;
};

export type SalesFact = {
  id: string; month: string; employee_id: string; opportunity_id: string | null; account_id: string | null;
  metric: string; occurred_on: string; status: "pending" | "approved" | "rejected"; amount: number | string;
  has_evidence: boolean; decided_at: string | null;
};
export type OpportunityFact = {
  id: string; title: string; account_id: string; account_name: string; account_has_contact: boolean;
  source_employee_id: string; closing_employee_id: string; need: string; next_action: string; created_at: string;
};
export type DealFinancial = {
  opportunity_id: string; origin: "employee" | "company" | "existing_client" | "renewal";
  vat_mode: "excluded" | "included" | null; vat_rate: string; costs_confirmed: boolean;
  beneficiary_id: string | null; preapproved_at: string | null; renewal_participation: string; version: number;
};
export type DealCost = {
  id: string; opportunity_id: string; kind: "cost" | "refund"; amount: number | string; occurred_on: string;
  status: "pending" | "approved" | "rejected"; description?: string; reference?: string; evidence_url?: string;
};
export type AccrualKind = "performance_allowance" | "sales_commission" | "allowance_adjustment" | "commission_adjustment";
export type AccrualRow = {
  id: string; employee_id: string; earn_month: string; kind: AccrualKind; revision: number;
  status: "pending" | "approved" | "returned" | "superseded"; amount: string; fingerprint: string;
  calculation: IncentiveResult | AdjustmentCalculation; payroll_month: string | null; posting_ref: string;
  policy_id: string | null; policy_version: number | null; adjusts_accrual_id: string | null;
  created_at: string; decided_at: string | null; decision_reason: string;
};
export type AdjustmentCalculation = { adjusts: string; approved: string; recalculated: string; difference: string; note: string };
export type TaskReview = { month: string; score: string; category: TaskGap; reason: string; evidence_url: string; created_at: string };
export type TaskGap = "insufficient_assignments" | "not_completed" | "pending_approval";
export type TaskInput = {
  score: number | null; eligible: number; required: number; pending: number; assigned: number;
  review?: TaskReview | null;
};
export type IncentiveFacts = {
  employee: { id: string; full_name: string; start_date: string; status: string };
  activities: SalesFact[]; opportunities: OpportunityFact[]; financials: DealFinancial[]; costs: DealCost[];
  accruals: AccrualRow[]; sales_months?: { month: string; status: string; minimum_tasks: number }[];
};

// ───────────────────────────── Money ─────────────────────────────

const H = BigInt(100);
export function halalas(value: unknown): bigint {
  const text = typeof value === "number" ? value.toFixed(2) : String(value ?? "0").trim();
  const match = /^(-)?(\d{1,13})(?:\.(\d{1,2})\d*)?$/.exec(text);
  if (!match) throw new WorkforceError("مبلغ غير صحيح");
  const cents = BigInt(match[2]) * H + BigInt((match[3] ?? "").padEnd(2, "0"));
  return match[1] ? -cents : cents;
}
export function riyals(value: bigint): string {
  const negative = value < BigInt(0), abs = negative ? -value : value;
  return `${negative ? "-" : ""}${abs / H}.${String(abs % H).padStart(2, "0")}`;
}
/** Exact a×n/d rounded half up (non-negative inputs). */
function mulDiv(a: bigint, n: bigint, d: bigint): bigint {
  if (d <= BigInt(0)) throw new WorkforceError("مقام غير صحيح");
  return (a * n * BigInt(2) + d) / (BigInt(2) * d);
}
/** Percent with up to 4 decimals → the fraction in parts per million (10% → 100000). */
function ratePpm(rate: string): bigint {
  const match = /^(\d{1,3})(?:\.(\d{1,4}))?$/.exec(rate);
  if (!match || Number(rate) > 100) throw new WorkforceError("النسبة بين 0 و100 وبأربع خانات عشرية كحد أقصى");
  return BigInt(match[1]) * BigInt(10000) + BigInt((match[2] ?? "").padEnd(4, "0"));
}
const PPM = BigInt(1000000);
/** A score with up to one decimal, as tenths. */
function tenths(value: number): bigint { return BigInt(Math.round(value * 10)); }

// ─────────────────────────── Validation ──────────────────────────

const money = (value: unknown, label: string) => {
  if (typeof value !== "string" || !/^\d{1,9}(\.\d{1,2})?$/.test(value)) throw new WorkforceError(`${label}: اكتب المبلغ بالأرقام وبمنزلتين عشريتين كحد أقصى`);
  return riyals(halalas(value));
};
const integer = (value: unknown, label: string, min: number, max: number) => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) throw new WorkforceError(`${label}: عدد صحيح من ${min} إلى ${max}`);
  return value;
};
const record = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkforceError(`${label} غير صحيح`);
  return value as Record<string, unknown>;
};
const list = (value: unknown, label: string, max: number): unknown[] => {
  if (!Array.isArray(value) || value.length > max) throw new WorkforceError(`${label} غير صحيحة`);
  return value;
};
const source = (value: unknown): IncentiveSource => {
  if (typeof value !== "string" || !Object.hasOwn(INCENTIVE_SOURCES, value)) throw new WorkforceError("مصدر المؤشر غير صحيح");
  return value as IncentiveSource;
};

/** Normalises a policy and rejects overlaps, gaps, bad weights and conflicting values. */
export function validatePolicyConfig(value: unknown): PolicyConfig {
  const data = record(value, "السياسة");
  const fixedData = record(data.fixed, "الثابت الشهري");
  const fixed = {
    basic: money(fixedData.basic, "الراتب الأساسي"),
    allowances: list(fixedData.allowances, "البدلات الثابتة", 20).map((raw) => {
      const item = record(raw, "البدل");
      return { name: textField(item.name, "اسم البدل", 2, 80), amount: money(item.amount, "قيمة البدل") };
    }),
  };
  const probation_days = integer(data.probation_days, "فترة التجربة بالأيام", 0, 365);
  const a = record(data.allowance, "بدل الأداء");
  const cap = money(a.cap, "سقف بدل الأداء");
  const stages = list(a.stages, "مراحل البدل", 12).map((raw, index): AllowanceStage => {
    const s = record(raw, "المرحلة");
    const from_month = integer(s.from_month, "بداية المرحلة", 1, 120);
    const to_month = s.to_month === null ? null : integer(s.to_month, "نهاية المرحلة", from_month, 120);
    const keys = new Set<string>();
    const components = list(s.components, "بنود البدل", 12).map((rawItem) => {
      const c = record(rawItem, "بند البدل");
      const key = textField(c.key, "رمز البند", 1, 40);
      if (!/^[a-z0-9_-]+$/.test(key) || keys.has(key)) throw new WorkforceError(`المرحلة ${index + 1}: رمز البند مكرر أو غير صحيح`);
      keys.add(key);
      const src = source(c.source);
      const target = src === "task_score" ? "100.00" : money(c.target, "المستهدف");
      if (halalas(target) <= BigInt(0)) throw new WorkforceError(`المرحلة ${index + 1}: المستهدف يجب أن يتجاوز صفرًا`);
      return { key, source: src, amount: money(c.amount, "مبلغ البند"), target };
    });
    if ((new Set(components.map((c) => c.source))).size !== components.length) throw new WorkforceError(`المرحلة ${index + 1}: لا يتكرر مصدر المؤشر في بندين`);
    const total = components.reduce((sum, c) => sum + halalas(c.amount), BigInt(0));
    if (total > halalas(cap)) throw new WorkforceError(`المرحلة ${index + 1}: مجموع البنود ${riyals(total)} يتجاوز السقف ${cap}`);
    const tracking = list(s.tracking ?? [], "مؤشرات المتابعة", 12).map((rawItem) => {
      const t = record(rawItem, "مؤشر المتابعة");
      const key = textField(t.key, "رمز المؤشر", 1, 40);
      if (!/^[a-z0-9_-]+$/.test(key) || keys.has(key)) throw new WorkforceError(`المرحلة ${index + 1}: رمز مؤشر المتابعة مكرر`);
      keys.add(key);
      return { key, source: source(t.source), target: t.target === null ? null : money(t.target, "مستهدف المتابعة") };
    });
    return { from_month, to_month, components, tracking };
  });
  if (!stages.length) throw new WorkforceError("أضف مرحلة واحدة على الأقل");
  stages.forEach((stage, i) => {
    const expected = i === 0 ? 1 : (stages[i - 1].to_month ?? 0) + 1;
    if (stage.from_month !== expected) throw new WorkforceError(`المراحل يجب أن تبدأ من الشهر الأول وتتوالى دون فجوة أو تداخل (المرحلة ${i + 1})`);
    if (i < stages.length - 1 && stage.to_month === null) throw new WorkforceError("المرحلة المفتوحة يجب أن تكون الأخيرة");
  });
  if (stages[stages.length - 1].to_month !== null) throw new WorkforceError("اجعل المرحلة الأخيرة مستمرة بلا نهاية");
  const allowance = { enabled: a.enabled === true, cap, minimum_tasks: integer(a.minimum_tasks, "الحد الأدنى للمهام", 1, 100), stages };

  const c = record(data.commission, "العمولة");
  if (c.basis !== "collected_net_profit") throw new WorkforceError("أساس العمولة غير مدعوم");
  if (c.beneficiary !== "source" && c.beneficiary !== "closer") throw new WorkforceError("حدد مستفيدة العمولة");
  const tiers = list(c.tiers, "الشرائح", 20).map((raw): CommissionTier => {
    const t = record(raw, "الشريحة");
    const rate = typeof t.rate === "string" ? t.rate : "";
    ratePpm(rate);
    return { from: money(t.from, "بداية الشريحة"), to: t.to === null ? null : money(t.to, "نهاية الشريحة"), rate };
  });
  if (!tiers.length) throw new WorkforceError("أضف شريحة واحدة على الأقل");
  tiers.forEach((tier, i) => {
    if (i === 0 && halalas(tier.from) !== BigInt(0)) throw new WorkforceError("الشريحة الأولى تبدأ من صفر");
    if (i > 0 && halalas(tier.from) !== halalas(tiers[i - 1].to ?? "-1")) throw new WorkforceError(`الشريحة ${i + 1} يجب أن تبدأ من نهاية السابقة دون فجوة أو تداخل`);
    if (tier.to !== null && halalas(tier.to) <= halalas(tier.from)) throw new WorkforceError(`الشريحة ${i + 1}: النهاية بعد البداية`);
    if (i < tiers.length - 1 && tier.to === null) throw new WorkforceError("الشريحة المفتوحة يجب أن تكون الأخيرة");
  });
  if (tiers[tiers.length - 1].to !== null) throw new WorkforceError("اجعل الشريحة الأخيرة مفتوحة للأرباح الأعلى");
  const origins = list(c.preapproval_origins ?? [], "أصول الصفقات", 3).map((o) => {
    if (o !== "company" && o !== "existing_client" && o !== "renewal") throw new WorkforceError("أصل الصفقة غير صحيح");
    return o;
  });
  const commission = { enabled: c.enabled === true, basis: "collected_net_profit" as const, beneficiary: c.beneficiary as "source" | "closer", tiers, preapproval_origins: origins, renewal_requires_negotiation: c.renewal_requires_negotiation !== false };

  const d = record(data.decisions ?? {}, "القرارات المالية");
  const decisions = {} as Decisions;
  for (const key of Object.keys(DECISIONS) as DecisionKey[]) {
    const v = d[key] ?? null;
    if (v !== null && (typeof v !== "string" || !Object.hasOwn(DECISIONS[key].options, v))) throw new WorkforceError(`قيمة غير صحيحة لقرار «${DECISIONS[key].label}»`);
    (decisions as Record<string, unknown>)[key] = v;
  }
  if (Object.keys(d).some((key) => !Object.hasOwn(DECISIONS, key))) throw new WorkforceError("قرار غير معروف");
  if (!allowance.enabled && !commission.enabled) throw new WorkforceError("فعّل بدل الأداء أو العمولة على الأقل");
  return { fixed, probation_days, allowance, commission, decisions };
}
export function pendingDecisions(config: PolicyConfig): DecisionKey[] {
  return (Object.keys(DECISIONS) as DecisionKey[]).filter((key) => config.decisions[key] === null);
}

// ─────────────────────────── Template ───────────────────────────

const comp = (key: string, src: IncentiveSource, amount: string, target: string): AllowanceComponent => ({ key, source: src, amount, target });
const track = (key: string, src: IncentiveSource, target: string | null): TrackingTarget => ({ key, source: src, target });
/** Samia's sales representative model. A template only: activation needs a real employee and owner decisions. */
export function samiaTemplate(): PolicyConfig {
  const tiers: CommissionTier[] = [
    { from: "0.00", to: "10000.00", rate: "10" }, { from: "10000.00", to: "20000.00", rate: "15" },
    { from: "20000.00", to: "30000.00", rate: "20" }, { from: "30000.00", to: "40000.00", rate: "25" },
    { from: "40000.00", to: "50000.00", rate: "30" }, { from: "50000.00", to: null, rate: "35" },
  ];
  return {
    fixed: { basic: "3200.00", allowances: [{ name: "بدل سكن", amount: "800.00" }, { name: "بدل نقل", amount: "500.00" }, { name: "بدل اتصال", amount: "500.00" }] },
    probation_days: 180,
    allowance: {
      enabled: true, cap: "1000.00", minimum_tasks: 5,
      stages: [
        { from_month: 1, to_month: 1,
          components: [comp("opportunities", "qualified_opportunities", "300.00", "8.00"), comp("meetings", "meetings_quotes", "200.00", "4.00"), comp("tasks", "task_score", "500.00", "100.00")],
          tracking: [track("new_contacts", "new_contacts", "40.00"), track("deals", "deals", null), track("profit", "collected_profit", null)] },
        { from_month: 2, to_month: 2,
          components: [comp("opportunities", "qualified_opportunities", "200.00", "12.00"), comp("meetings", "meetings_quotes", "200.00", "6.00"), comp("profit", "collected_profit", "300.00", "10000.00"), comp("tasks", "task_score", "300.00", "100.00")],
          tracking: [track("new_contacts", "new_contacts", "60.00"), track("deals", "deals", "1.00")] },
        { from_month: 3, to_month: null,
          components: [comp("opportunities", "qualified_opportunities", "200.00", "15.00"), comp("meetings", "meetings_quotes", "200.00", "8.00"), comp("profit", "collected_profit", "300.00", "20000.00"), comp("tasks", "task_score", "300.00", "100.00")],
          tracking: [track("new_contacts", "new_contacts", "80.00"), track("deals", "deals", "2.00")] },
      ],
    },
    commission: { enabled: true, basis: "collected_net_profit", beneficiary: "source", tiers, preapproval_origins: ["company", "existing_client", "renewal"], renewal_requires_negotiation: true },
    decisions: { partial_start_month: null, late_cost_approval: null, refund_after_payout: null, payout_cycle: null, meeting_quote_same_opportunity: null },
  };
}

// ─────────────────────────── Months ─────────────────────────────

export const monthKey = (value: string) => value.slice(0, 7);
const monthIndex = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
export function addMonths(month: string, count: number) {
  const index = monthIndex(month) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}
const daysInMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

export function policyForMonth(policies: PolicyRow[], month: string): PolicyRow | null {
  return policies
    .filter((p) => p.kind === "employee" && p.status === "active" && p.effective_from && monthKey(p.effective_from) <= month)
    .sort((x, y) => (y.effective_from! > x.effective_from! ? 1 : y.effective_from! < x.effective_from! ? -1 : y.version - x.version))[0] ?? null;
}

export type ServicePosition = {
  index: number | null; stage: AllowanceStage | null; factor: { days: number; of: number } | null; note: string; assumed: boolean;
};
/** Service month from the start date (1-based). Partial joining months follow the owner's decision. */
export function servicePosition(config: PolicyConfig, startDate: string, month: string): ServicePosition {
  const startMonth = monthKey(startDate), partial = startDate.slice(8, 10) !== "01";
  const decision = config.decisions.partial_start_month ?? PREVIEW_ASSUMPTIONS.partial_start_month;
  const assumed = config.decisions.partial_start_month === null && partial;
  if (month < startMonth) return { index: null, stage: null, factor: null, note: "قبل تاريخ المباشرة", assumed: false };
  let index = monthIndex(month) - monthIndex(startMonth) + 1;
  let factor: ServicePosition["factor"] = null, note = "";
  if (partial && decision === "excluded") {
    if (month === startMonth) return { index: null, stage: null, factor: null, note: "شهر المباشرة الجزئي مستثنى من بدل الأداء حسب السياسة", assumed };
    index -= 1;
  }
  if (partial && decision === "prorated" && month === startMonth) {
    const of = daysInMonth(month), days = of - Number(startDate.slice(8, 10)) + 1;
    factor = { days, of }; note = `مستهدفات وسقوف نسبية لـ ${days} من ${of} يومًا`;
  }
  const stage = config.allowance.stages.find((s) => index >= s.from_month && (s.to_month === null || index <= s.to_month)) ?? null;
  return { index, stage, factor, note, assumed };
}

// ─────────────────────────── Commission ─────────────────────────

export type TierLine = { from: string; to: string | null; rate: string; base: string; amount: string };
/** Marginal tiers on the month's total; each month restarts from zero. */
export function tieredCommission(profit: bigint, tiers: CommissionTier[]): { lines: TierLine[]; total: string } {
  let total = BigInt(0);
  const lines: TierLine[] = [];
  for (const tier of tiers) {
    const from = halalas(tier.from), to = tier.to === null ? null : halalas(tier.to);
    if (profit <= from) break;
    const top = to === null || profit < to ? profit : to;
    const base = top - from, amount = mulDiv(base, ratePpm(tier.rate), PPM);
    total += amount;
    lines.push({ from: tier.from, to: tier.to, rate: tier.rate, base: riyals(base), amount: riyals(amount) });
  }
  return { lines, total: riyals(total) };
}

export type DealStatus = "eligible" | "awaiting_costs" | "awaiting_vat" | "no_contract" | "needs_preapproval" | "needs_negotiation_evidence" | "not_beneficiary" | "no_financial_record";
export const DEAL_STATUS: Record<DealStatus, string> = {
  eligible: "مؤهلة",
  awaiting_costs: "تنتظر اعتماد التكاليف المباشرة",
  awaiting_vat: "حدد معاملة الضريبة في السجل المالي للصفقة",
  no_contract: "لا يوجد عقد معتمد",
  needs_preapproval: "فرصة شركة أو عميل حالي أو تجديد دون موافقة مسبقة قبل التعاقد",
  needs_negotiation_evidence: "التجديد يحتاج توثيق المشاركة في التفاوض",
  not_beneficiary: "المستفيدة من العمولة موظفة أخرى",
  no_financial_record: "لم يُنشأ السجل المالي للصفقة بعد",
};
export type DealLine = {
  opportunity_id: string; title: string; account: string; status: DealStatus; reason: string;
  contract: string; collected_net: string; refunds_net: string; costs: string; pending_costs: number;
  cumulative_profit: string; baseline: string; qualifying: string;
  collections: { id: string; occurred_on: string; gross: string; net: string; month: string }[];
};
const net = (gross: bigint, f: DealFinancial | undefined) => {
  if (!f || f.vat_mode !== "included") return gross;
  return mulDiv(gross, PPM, PPM + ratePpm(f.vat_rate));
};
function dealBeneficiary(opp: OpportunityFact, f: DealFinancial | undefined, config: PolicyConfig) {
  return f?.beneficiary_id ?? (config.commission.beneficiary === "closer" ? opp.closing_employee_id : opp.source_employee_id);
}
/** Cumulative profit up to and including `month`: approved net collections − approved refunds − all approved costs. */
function cumulativeProfit(oppId: string, month: string, facts: IncentiveFacts, f: DealFinancial | undefined) {
  const collections = facts.activities.filter((a) => a.opportunity_id === oppId && a.metric === "collection" && a.status === "approved" && monthKey(a.occurred_on) <= month);
  const gross = collections.reduce((s, a) => s + halalas(a.amount), BigInt(0));
  const collected = collections.reduce((s, a) => s + net(halalas(a.amount), f), BigInt(0));
  const costs = facts.costs.filter((c) => c.opportunity_id === oppId && c.status === "approved");
  const refunds = costs.filter((c) => c.kind === "refund" && monthKey(c.occurred_on) <= month).reduce((s, c) => s + net(halalas(c.amount), f), BigInt(0));
  const direct = costs.filter((c) => c.kind === "cost").reduce((s, c) => s + halalas(c.amount), BigInt(0));
  const value = collected - refunds - direct;
  return { gross, collected, refunds, direct, profit: value > BigInt(0) ? value : BigInt(0), collections };
}
/** Highest cumulative profit already paid for a deal in approved months before `month`. */
function approvedHighWater(oppId: string, employeeId: string, month: string, accruals: AccrualRow[]) {
  let best = BigInt(0);
  for (const a of accruals) {
    if (a.employee_id !== employeeId || a.status !== "approved" || a.kind !== "sales_commission" || monthKey(a.earn_month) >= month) continue;
    const deal = (a.calculation as IncentiveResult).commission?.deals.find((d) => d.opportunity_id === oppId && d.status === "eligible");
    if (deal && halalas(deal.cumulative_profit) > best) best = halalas(deal.cumulative_profit);
  }
  return best;
}
export function commissionForMonth(facts: IncentiveFacts, config: PolicyConfig, month: string) {
  const employeeId = facts.employee.id;
  const deals: DealLine[] = [];
  for (const opp of facts.opportunities) {
    const f = facts.financials.find((x) => x.opportunity_id === opp.id);
    if (dealBeneficiary(opp, f, config) !== employeeId) continue;
    const touched = facts.activities.some((a) => a.opportunity_id === opp.id && a.metric === "collection" && monthKey(a.occurred_on) <= month)
      || facts.costs.some((c) => c.opportunity_id === opp.id && monthKey(c.occurred_on) <= month);
    if (!touched) continue;
    const contract = facts.activities.find((a) => a.opportunity_id === opp.id && a.metric === "contract" && a.status === "approved");
    const now = cumulativeProfit(opp.id, month, facts, f), before = cumulativeProfit(opp.id, addMonths(month, -1), facts, f);
    const pending = facts.costs.filter((c) => c.opportunity_id === opp.id && c.status === "pending").length;
    let status: DealStatus = "eligible";
    if (!contract) status = "no_contract";
    else if (!f) status = "no_financial_record";
    else if (!f.vat_mode) status = "awaiting_vat";
    else if (!f.costs_confirmed || pending > 0) status = "awaiting_costs";
    else if (f.origin !== "employee" && config.commission.preapproval_origins.includes(f.origin) && (!f.preapproved_at || (contract.decided_at && f.preapproved_at > contract.decided_at))) status = "needs_preapproval";
    else if (f.origin === "renewal" && config.commission.renewal_requires_negotiation && f.renewal_participation.trim().length < 5) status = "needs_negotiation_evidence";
    else if (f.origin === "employee" && contract.decided_at && opp.created_at > contract.decided_at) status = "needs_preapproval";
    const high = approvedHighWater(opp.id, employeeId, month, facts.accruals);
    const baseline = before.profit > high ? before.profit : high;
    const qualifying = status === "eligible" && now.profit > baseline ? now.profit - baseline : BigInt(0);
    const activeThisMonth = facts.activities.some((a) => a.opportunity_id === opp.id && a.metric === "collection" && a.status !== "rejected" && monthKey(a.occurred_on) === month)
      || facts.costs.some((c) => c.opportunity_id === opp.id && c.status !== "rejected" && monthKey(c.occurred_on) === month);
    if (!activeThisMonth && qualifying === BigInt(0)) continue;
    deals.push({
      opportunity_id: opp.id, title: opp.title, account: opp.account_name, status, reason: DEAL_STATUS[status],
      contract: riyals(contract ? halalas(contract.amount) : BigInt(0)), collected_net: riyals(now.collected), refunds_net: riyals(now.refunds),
      costs: riyals(now.direct), pending_costs: pending, cumulative_profit: riyals(now.profit), baseline: riyals(baseline), qualifying: riyals(qualifying),
      collections: now.collections.filter((a) => monthKey(a.occurred_on) === month).map((a) => ({ id: a.id, occurred_on: a.occurred_on, gross: riyals(halalas(a.amount)), net: riyals(net(halalas(a.amount), f)), month })),
    });
  }
  const qualifying = deals.reduce((s, d) => s + halalas(d.qualifying), BigInt(0));
  const tiers = tieredCommission(qualifying, config.commission.tiers);
  return { enabled: config.commission.enabled, qualifying_profit: riyals(qualifying), tiers: tiers.lines, amount: config.commission.enabled ? tiers.total : "0.00", deals };
}

// ─────────────────────────── Activity counts ────────────────────

export type CountedItem = { id: string; label: string; occurred_on: string };
export type ExcludedItem = { id: string; label: string; reason: string };
export type Measure = { actual: string; pending: number; counted: CountedItem[]; excluded: ExcludedItem[] };
const inMonth = (a: SalesFact, month: string) => monthKey(a.occurred_on) === month;
const oppLabel = (facts: IncentiveFacts, id: string | null) => facts.opportunities.find((o) => o.id === id)?.title ?? "فرصة";
/** First approved activity date for a key across all months. */
function firstApproved(facts: IncentiveFacts, metric: string, key: (a: SalesFact) => string | null) {
  const first = new Map<string, SalesFact>();
  for (const a of facts.activities) {
    const k = key(a);
    if (a.metric !== metric || a.status !== "approved" || !k) continue;
    const prev = first.get(k);
    if (!prev || a.occurred_on < prev.occurred_on || (a.occurred_on === prev.occurred_on && a.id < prev.id)) first.set(k, a);
  }
  return first;
}
export function measure(facts: IncentiveFacts, src: IncentiveSource, month: string, config: PolicyConfig, commissionProfit: string): Measure {
  const me = facts.employee.id, mine = (a: SalesFact) => a.employee_id === me;
  if (src === "collected_profit") return { actual: commissionProfit, pending: 0, counted: [], excluded: [] };
  if (src === "qualified_opportunities") {
    const first = firstApproved(facts, "qualified", (a) => a.opportunity_id);
    const counted: CountedItem[] = [], excluded: ExcludedItem[] = [];
    for (const a of facts.activities.filter((x) => x.metric === "qualified" && mine(x) && inMonth(x, month) && x.status === "approved")) {
      const opp = facts.opportunities.find((o) => o.id === a.opportunity_id);
      const firstAct = first.get(a.opportunity_id ?? "");
      if (!opp) { excluded.push({ id: a.id, label: "فرصة", reason: "الفرصة غير متاحة" }); continue; }
      if (firstAct && firstAct.id !== a.id) { excluded.push({ id: a.id, label: opp.title, reason: `احتُسبت عند تأهيلها الأول في ${firstAct.occurred_on}` }); continue; }
      if (opp.need.trim().length < 3) { excluded.push({ id: a.id, label: opp.title, reason: "لا يوجد احتياج موثق" }); continue; }
      if (!opp.account_has_contact) { excluded.push({ id: a.id, label: opp.title, reason: "لا توجد وسيلة تواصل للجهة" }); continue; }
      if (opp.next_action.trim().length < 3) { excluded.push({ id: a.id, label: opp.title, reason: "لا توجد خطوة تالية" }); continue; }
      counted.push({ id: a.id, label: opp.title, occurred_on: a.occurred_on });
    }
    const pending = facts.activities.filter((x) => x.metric === "qualified" && mine(x) && inMonth(x, month) && x.status === "pending").length;
    return { actual: riyals(BigInt(counted.length) * H), pending, counted, excluded };
  }
  if (src === "meetings_quotes") {
    const rule = config.decisions.meeting_quote_same_opportunity ?? PREVIEW_ASSUMPTIONS.meeting_quote_same_opportunity;
    const firstQuote = firstApproved(facts, "quote", (a) => a.opportunity_id);
    const counted: CountedItem[] = [], excluded: ExcludedItem[] = [], seen = new Set<string>();
    const rows = facts.activities.filter((x) => (x.metric === "meeting" || x.metric === "quote") && mine(x) && inMonth(x, month) && x.status === "approved")
      .sort((x, y) => (x.occurred_on < y.occurred_on ? -1 : x.occurred_on > y.occurred_on ? 1 : x.id < y.id ? -1 : 1));
    for (const a of rows) {
      const label = `${a.metric === "meeting" ? "اجتماع" : "عرض"} · ${oppLabel(facts, a.opportunity_id)}`;
      if (a.metric === "meeting" && !a.has_evidence) { excluded.push({ id: a.id, label, reason: "الاجتماع بلا دليل انعقاد" }); continue; }
      if (a.metric === "quote" && firstQuote.get(a.opportunity_id ?? "")?.id !== a.id) { excluded.push({ id: a.id, label, reason: "نسخة إضافية من عرض الفرصة نفسها" }); continue; }
      const key = rule === "count_once" ? `opp:${a.opportunity_id}` : a.metric === "meeting" ? `meeting:${a.opportunity_id}:${a.occurred_on}` : `quote:${a.opportunity_id}`;
      if (seen.has(key)) { excluded.push({ id: a.id, label, reason: rule === "count_once" ? "اجتماع وعرض للفرصة نفسها يُحتسبان مرة واحدة" : "تكرار تسجيل النشاط نفسه" }); continue; }
      seen.add(key);
      counted.push({ id: a.id, label, occurred_on: a.occurred_on });
    }
    const pending = facts.activities.filter((x) => (x.metric === "meeting" || x.metric === "quote") && mine(x) && inMonth(x, month) && x.status === "pending").length;
    return { actual: riyals(BigInt(counted.length) * H), pending, counted, excluded };
  }
  if (src === "new_contacts") {
    const first = firstApproved(facts, "contact", (a) => a.account_id);
    const counted = [...first.values()].filter((a) => mine(a) && inMonth(a, month)).map((a) => ({ id: a.id, label: facts.opportunities.find((o) => o.account_id === a.account_id)?.account_name ?? "جهة", occurred_on: a.occurred_on }));
    const pending = facts.activities.filter((x) => x.metric === "contact" && mine(x) && inMonth(x, month) && x.status === "pending").length;
    return { actual: riyals(BigInt(counted.length) * H), pending, counted, excluded: [] };
  }
  // deals: an approved contract plus the first approved positive collection, once per deal.
  const contracts = new Set(facts.activities.filter((a) => a.metric === "contract" && a.status === "approved").map((a) => a.opportunity_id));
  const first = firstApproved(facts, "collection", (a) => (contracts.has(a.opportunity_id) && halalas(a.amount) > BigInt(0) ? a.opportunity_id : null));
  const counted = [...first.values()].filter((a) => {
    const opp = facts.opportunities.find((o) => o.id === a.opportunity_id);
    const f = facts.financials.find((x) => x.opportunity_id === a.opportunity_id);
    return opp && dealBeneficiary(opp, f, config) === me && inMonth(a, month);
  }).map((a) => ({ id: a.id, label: oppLabel(facts, a.opportunity_id), occurred_on: a.occurred_on }));
  return { actual: riyals(BigInt(counted.length) * H), pending: 0, counted, excluded: [] };
}

// ─────────────────────────── Allowance ──────────────────────────

export const TASK_GAP: Record<TaskGap, string> = {
  insufficient_assignments: "التكليفات المسندة أقل من الحد الأدنى",
  not_completed: "مهام مسندة لم تُنجز",
  pending_approval: "مهام مكتملة تنتظر الاعتماد",
};
export function taskGap(task: TaskInput): TaskGap {
  if (task.eligible + task.pending >= task.required && task.pending > 0) return "pending_approval";
  if (task.assigned < task.required) return "insufficient_assignments";
  return "not_completed";
}
export type ComponentLine = {
  key: string; source: IncentiveSource; label: string; target: string; actual: string; pending: number;
  ratio: string; max: string; amount: string; status: "calculated" | "needs_review"; note: string;
  counted: CountedItem[]; excluded: ExcludedItem[];
};
export type TrackingLine = { key: string; source: IncentiveSource; label: string; target: string | null; actual: string; pending: number; note: string };
function percentText(n: bigint, d: bigint) { return riyals(mulDiv(n, BigInt(10000), d)); }
export function allowanceForMonth(facts: IncentiveFacts, config: PolicyConfig, month: string, task: TaskInput, commissionProfit: string) {
  const position = servicePosition(config, facts.employee.start_date, month);
  const components: ComponentLine[] = [], tracking: TrackingLine[] = [];
  const review: string[] = [];
  if (!config.allowance.enabled) return { enabled: false, position, components, tracking, cap: config.allowance.cap, amount: "0.00", status: "not_applicable" as const, review };
  if (!position.stage) return { enabled: true, position, components, tracking, cap: config.allowance.cap, amount: "0.00", status: "not_applicable" as const, review: [position.note] };
  const factor = position.factor;
  const scale = (value: bigint, round: "up" | "half") => {
    if (!factor) return value;
    const n = value * BigInt(factor.days), d = BigInt(factor.of);
    return round === "up" ? (n + d - BigInt(1)) / d : mulDiv(value, BigInt(factor.days), d);
  };
  let total = BigInt(0);
  for (const c of position.stage.components) {
    const max = scale(halalas(c.amount), "half");
    if (c.source === "task_score") {
      const useReview = task.score === null && task.review;
      const score = task.score ?? (task.review ? Number(task.review.score) : null);
      if (score === null) {
        const gap = taskGap(task);
        review.push(`تقييم المهام: ${TASK_GAP[gap]} (${task.eligible}/${task.required})`);
        components.push({ key: c.key, source: c.source, label: INCENTIVE_SOURCES[c.source], target: "100.00", actual: "", pending: task.pending, ratio: "", max: riyals(max), amount: "0.00", status: "needs_review",
          note: `${TASK_GAP[gap]} — يحيله النظام لمراجعة المدير بدرجة وسبب ودليل، ولا يحوله إلى صفر أو درجة كاملة`, counted: [], excluded: [] });
        continue;
      }
      const t = tenths(Math.max(0, Math.min(100, score)));
      const amount = mulDiv(max, t, BigInt(1000));
      total += amount;
      components.push({ key: c.key, source: c.source, label: INCENTIVE_SOURCES[c.source], target: "100.00", actual: String(score), pending: task.pending, ratio: percentText(t, BigInt(1000)), max: riyals(max), amount: riyals(amount), status: "calculated",
        note: useReview ? `درجة مراجعة المدير: ${task.review!.reason}` : `من محرك التقييم: المواعيد 40% والجودة 35% والإنجاز 25% (${task.eligible}/${task.required} مهام مؤهلة)`, counted: [], excluded: [] });
      continue;
    }
    const m = measure(facts, c.source, month, config, commissionProfit);
    const target = scale(halalas(c.target), "up");
    const actual = halalas(m.actual);
    const capped = actual > target ? target : actual;
    const amount = mulDiv(max, capped, target);
    total += amount;
    components.push({ key: c.key, source: c.source, label: INCENTIVE_SOURCES[c.source], target: riyals(target), actual: m.actual, pending: m.pending, ratio: percentText(capped, target), max: riyals(max), amount: riyals(amount), status: "calculated",
      note: actual > target ? "تجاوز المستهدف؛ النسبة محدودة بـ 100%" : "", counted: m.counted, excluded: m.excluded });
  }
  for (const t of position.stage.tracking) {
    const m = measure(facts, t.source, month, config, commissionProfit);
    tracking.push({ key: t.key, source: t.source, label: INCENTIVE_SOURCES[t.source], target: t.target === null ? null : riyals(scale(halalas(t.target), "up")), actual: m.actual, pending: m.pending,
      note: t.target === null ? "غير إلزامي؛ للمتابعة فقط" : "للمتابعة فقط؛ لا يشترط بلوغه لصرف أي بند" });
  }
  const cap = scale(halalas(config.allowance.cap), "half");
  const amount = total > cap ? cap : total;
  return { enabled: true, position, components, tracking, cap: riyals(cap), amount: riyals(amount), status: review.length ? ("needs_review" as const) : ("calculated" as const), review };
}

// ─────────────────────────── Result ─────────────────────────────

export type IncentiveResult = {
  month: string; employee_id: string; policy: { id: string; version: number; name: string } | null;
  assumptions: DecisionKey[]; allowance: ReturnType<typeof allowanceForMonth>; commission: ReturnType<typeof commissionForMonth>;
  task: TaskInput; total: string;
};
export function computeIncentives(facts: IncentiveFacts, policy: Pick<PolicyRow, "id" | "version" | "name" | "config"> | null, month: string, task: TaskInput): IncentiveResult | null {
  if (!policy) return null;
  const config = policy.config;
  const commission = config.commission.enabled ? commissionForMonth(facts, config, month) : { enabled: false, qualifying_profit: "0.00", tiers: [], amount: "0.00", deals: [] as DealLine[] };
  // The allowance profit indicator uses the same qualifying profit before commission.
  const profit = config.commission.enabled ? commission.qualifying_profit : commissionForMonth(facts, config, month).qualifying_profit;
  const allowance = allowanceForMonth(facts, config, month, task, profit);
  return {
    month, employee_id: facts.employee.id, policy: { id: policy.id, version: policy.version, name: policy.name },
    assumptions: pendingDecisions(config), allowance, commission, task,
    total: riyals(halalas(allowance.amount) + halalas(commission.amount)),
  };
}
/** Stable serialisation of everything that changes money, used to detect edits before approval. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}
export function accrualSnapshot(result: IncentiveResult, kind: "performance_allowance" | "sales_commission") {
  const amount = kind === "performance_allowance" ? result.allowance.amount : result.commission.amount;
  return { amount, calculation: { ...result, kind } };
}
/** Positive differences on approved months become separate documented adjustments; negative ones never become debt. */
export function variances(result: IncentiveResult, accruals: AccrualRow[]) {
  const out: { kind: "allowance_adjustment" | "commission_adjustment"; base: AccrualRow; approved: string; recalculated: string; difference: string }[] = [];
  for (const [baseKind, adjKind, current] of [["performance_allowance", "allowance_adjustment", result.allowance.amount], ["sales_commission", "commission_adjustment", result.commission.amount]] as const) {
    const base = accruals.find((a) => a.kind === baseKind && a.status === "approved" && monthKey(a.earn_month) === result.month);
    if (!base) continue;
    const paid = accruals.filter((a) => a.status === "approved" && monthKey(a.earn_month) === result.month && (a.id === base.id || (a.kind === adjKind && a.adjusts_accrual_id === base.id)))
      .reduce((s, a) => s + halalas(a.amount), BigInt(0));
    const diff = halalas(current) - paid;
    if (diff !== BigInt(0)) out.push({ kind: adjKind, base, approved: riyals(paid), recalculated: current, difference: riyals(diff) });
  }
  return out;
}

/** Employee-facing copy: no colleague data, no cost documents, no internal references. */
export function scopeForEmployee(facts: IncentiveFacts): IncentiveFacts {
  return { ...facts, costs: facts.costs.map(({ id, opportunity_id, kind, amount, occurred_on, status }) => ({ id, opportunity_id, kind, amount, occurred_on, status })) };
}
