import type { IncentiveResult } from './incentives';
import type { SalesGuide, SalesPlan, PolicyLine } from './sales';

export const usesPolicy = (plan?: SalesPlan) => !!plan?.goals.some(g=>g.metric.startsWith('policy_'));

// Never copy an incentive view (which contains the admin's financial records) into the sales workspace.
export function salesGuide(plan:SalesPlan, result: IncentiveResult, once:boolean):SalesGuide {
  const a=result.allowance;
  const lines:PolicyLine[]=[...a.components,...a.tracking].map(c=>({
    key:c.key,source:c.source,label:c.label,target:c.target===null?null:Number(c.target),
    actual:c.actual===''?null:Number(c.actual),pending:c.pending,
    max:'max' in c?Number(c.max):null,amount:'amount' in c?Number(c.amount):null
  }));
  const paid=lines.filter(l=>l.source!=='task_score' && l.max!==null);
  const stale=paid.length!==plan.goals.length||plan.goals.some(g=>!paid.some(l=>
    g.key==='policy_'+l.key && g.metric==='policy_'+l.source && g.target===l.target));
  return {lines,cap:Number(a.cap),amount:Number(a.amount),eligible:result.task.eligible,minimum:result.task.required,once,stale};
}

export function practicalTarget(source:string,target:number) {
  return ['task_score','collected_profit'].includes(source)?target:Math.ceil(target);
}
