import "server-only";
import { createServiceRoleClient, requireAdmin, requireEmployeeAccess, type WorkforceActor } from "./server";
import { employeeTaskPerformance } from "./performance-server";
import { buildPreview, buildView, runCommand, type IncentiveDeps, type IncentiveFactsRow } from "./incentive-core";
import type { PolicyConfig } from "./incentives";
export type { IncentiveView, PolicyPreview } from "./incentive-core";

/** Production wiring: Supabase service role, the existing task engine and the actor's own permissions. */
function deps(actor: WorkforceActor): IncentiveDeps {
  return {
    async facts(employeeId, month) {
      requireEmployeeAccess(actor, employeeId);
      const db = await createServiceRoleClient();
      const { data, error } = await db.rpc("wf_incentive_facts", { p_actor: actor.user.id, p_employee: employeeId, p_month: `${month}-01` });
      if (error) throw error;
      return data as IncentiveFactsRow;
    },
    // Punctuality 40, quality 35, completion 25 from the existing engine; never the shared overall evaluation.
    async task(employeeId, month, minimum) {
      const s = await employeeTaskPerformance(actor, employeeId, month, new Date(), minimum);
      return { score: s.score, eligible: s.eligible, required: s.required, pending: s.pending, assigned: s.rows.length };
    },
    async rpc(command, payload, key) {
      const db = await createServiceRoleClient();
      const { data, error } = await db.rpc("wf_incentive_command", { p_actor: actor.user.id, p_command: command, p_payload: payload, p_key: key });
      if (error) throw error;
      return data;
    },
  };
}
export const incentiveView = (actor: WorkforceActor, employeeId: string, month: string) => buildView(deps(actor), employeeId, month);
export function previewPolicy(actor: WorkforceActor, employeeId: string, month: string, config: PolicyConfig) {
  requireAdmin(actor);
  return buildPreview(deps(actor), employeeId, month, config);
}
export function incentiveCommand(actor: WorkforceActor, command: string, payload: Record<string, unknown>, key: string) {
  requireAdmin(actor);
  return runCommand(deps(actor), command, payload, key);
}
