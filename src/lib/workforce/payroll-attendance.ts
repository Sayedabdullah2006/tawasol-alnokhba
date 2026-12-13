import {fromCents,moneyCents} from './payroll';
/** The sick wage adjustment is part of the existing total, never an extra deduction. */
export function splitAttendanceAdjustment(total:string|number,sick:string|number="0",unpaid:string|number="0",remote:string|number="0") {
 const all=moneyCents(String(total)),remoteCents=moneyCents(String(remote)),unpaidCents=moneyCents(String(unpaid)),sickCents=moneyCents(String(sick));
 const remotePart=remoteCents>all?all:remoteCents,rest=all-remotePart,leave=unpaidCents>rest?rest:unpaidCents,remaining=rest-leave;
 const medical=sickCents>remaining?remaining:sickCents;
 return {hours:fromCents(remaining-medical),sick:fromCents(medical),unpaid:fromCents(leave),...(remotePart>0?{remote:fromCents(remotePart)}:{})};
}
export type AttendanceSettlement = {
 remote_work?:{amount:string;days:{day:string;amount:string;required_minutes:number}[]};
 weekly_compensation?:import('./weekly-hours').WeeklyHours;
 waived_amount?:string;waiver_reason?:string|null;
 starts_on: string; through: string | null; required_seconds: number; credited_seconds: number;
 missing_seconds: number; days: number; hourly_rate: string | null; calculated_amount: string;
 applied_amount?: string; unapplied_amount?: string;
 sick_leave?: {amount:string;days:{day:string;ordinal:number;pay_rate:number;amount:string;cycle_start:string;cycle_end:string}[]};
 unpaid_leave?:{amount:string;days:{day:string;amount:string}[]};
 missing_days: {day:string;required_seconds:number;credited_seconds:number;missing_seconds:number;hourly_rate:string}[];
};
export type DailyPayrollAccrual = {
 starts_on:string;through:string|null;as_of:string;closed:boolean;gross_amount:string;
 insurance_amount:string;other_amount:string;attendance_amount:string;total_amount:string;current_credited_seconds:number;
};
export type PayrollCardData = {
 remote_work_projection?:AttendanceSettlement['remote_work']|null;
 month: string; status: "draft"|"approved"|"paid"; total_amount: string; paid_amount: string;
 gross_amount: string; basic_amount: string; allowances_amount: string; attendance_amount: string;
 attendance_details: AttendanceSettlement;
 deductions?: {kind:"insurance"|"other";amount:string;title?:string;reference?:string}[];
 insurance_details?:{rate:string;basis_amount:string;amount:string;reference:string}|null;
 daily_accrual?:DailyPayrollAccrual;
 overtime_amount?:string;
 incentive_amount?:string;
 incentives?:IncentivePayrollLine[];
 reimbursement_amount?:string;
 reimbursements?:ExpenseReimbursement[];
};
/** Use the approved full-period allowance stop only in the month-end display. */
export function payrollCardProjection(data:PayrollCardData|null|undefined) {
 const detail=data?.attendance_details;
 const adjustment=splitAttendanceAdjustment(data?.attendance_amount??'0',detail?.sick_leave?.amount??'0',detail?.unpaid_leave?.amount??'0',detail?.remote_work?.amount??'0');
 const posted=moneyCents(adjustment.remote??'0'),target=moneyCents(data?.remote_work_projection?.amount??'0');
 const remaining=data?.status!=='paid'&&target>posted?target-posted:BigInt(0);
 const available=moneyCents(String(data?.total_amount??'0'));
 const extra=remaining>available?available:remaining;
 return {adjustment:{...adjustment,remote:fromCents(posted+extra)},total:fromCents(available-extra),remoteDays:data?.status!=='paid'&&data?.remote_work_projection?.days.length?data.remote_work_projection.days:detail?.remote_work?.days??[]};
}
/** Approved sales entitlements posted to the statement, one line each with its unique reference. */
export type IncentivePayrollLine={accrual_id:string;posting_ref:string;kind:string;title:string;earn_month:string;amount:string};
export type ExpenseReimbursement={request_id:string;title:string;amount:string;approved_at:string;invoices:{id:string;filename:string;mime_type:string}[]};
