import { department, team, prototypeSelf, type PrototypeActor, type PrototypeObjective } from "./prototype-goal-eligibility";
import type { PlanDetail } from "./plans.types";
import { trustedHistory, type VerificationContext } from "./prototype-verification";
import { ReportError, type Query, type Row, type Report } from "./reports.types";
import { assertReport, makeReport, validateQuery, validateRows } from "./reports-utils";

export type ReportField = "owner" | "department" | "team" | "reported" | "verified";
// Optional restrictions narrow the existing Goal projection; they never grant new Goals.
// Export requires an independent explicit, User + Employee bound prototype grant.
export interface ReportPolicy {
  exportGrants: readonly { userId: string; employeeId: string }[];
  fieldGrants?: readonly { goalId: string; userId: string; employeeId: string; fields: readonly ReportField[] }[];
}
export interface ReportContext {
  actor: PrototypeActor | null; goals: readonly PrototypeObjective[]; plans: readonly PlanDetail[]; policy?: ReportPolicy;
  verification: VerificationContext; asOf: string; canViewDetails: (id: string) => boolean; canViewHistory: (id: string) => boolean;
}
function verificationIncomplete(c: ReportContext, g: PrototypeObjective): boolean | null {
  // Cached percentages, lifecycle and `unverified` alone do not establish provenance.
  // Child/blended completeness remains unknown until a complete trusted branch projection exists.
  if (g.aggregationMode !== "own_key_results" || !g.keyResults?.length || !trustedHistory(c.verification, g)) return null;
  return g.keyResults.some(k => {
    const rows = c.verification.state.records.filter(r => r.goalId === g.id && r.krId === k.id).sort((a, b) => b.sequence - a.sequence);
    return rows.find(r => r.status !== "rejected")?.status !== "accepted";
  });
}
export function reportFor(c: ReportContext, raw: Query): Report {
  const query = validateQuery(raw), self = prototypeSelf(c.actor);
  if (!self || c.actor?.personalAccess === false) throw new ReportError("FORBIDDEN", "Your authorized Goal reporting context is unavailable.");
  const plans = c.plans.filter(p => p.canViewDetails);
  const rows: Row[] = c.goals.filter(g => g.canViewDetails && plans.some(p => p.id === g.planId)).map(g => {
    const grants = c.policy?.fieldGrants?.filter(p => p.goalId === g.id && p.userId === c.actor!.id && p.employeeId === self.id);
    const field = (key: ReportField) => grants === undefined || grants.length === 1 && grants[0].fields.includes(key);
    return { id: g.id, title: g.title, planId: g.planId, planTitle: plans.find(p => p.id === g.planId)!.title, scope: g.scope, status: g.status,
      ownerName: field("owner") ? g.ownerName : null,
      department: field("department") && g.departmentId === department.id ? { id: department.id, title: department.label } : null,
      team: field("team") && g.teamId === team.id ? { id: team.id, title: team.label } : null,
      reportedProgress: field("reported") ? g.reportedProgress : null, verifiedProgress: field("verified") ? g.verifiedProgress : null,
      verificationIncomplete: field("verified") ? verificationIncomplete(c, g) : null,
      canViewDetails: c.canViewDetails(g.id), canViewHistory: c.canViewHistory(g.id) };
  });
  validateRows(rows); // Complete authorized cohort, never an already paged My Goals result.
  const choices = (key: "department" | "team") => [...new Map(rows.flatMap(r => r[key] ? [[r[key]!.id, r[key]!] as const] : [])).values()];
  const options = { plans: plans.map(p => ({ id: p.id, title: p.title })), departments: choices("department"), teams: choices("team") };
  if (query.planId && !options.plans.some(p => p.id === query.planId) || query.departmentId && !options.departments.some(d => d.id === query.departmentId) || query.teamId && !options.teams.some(t => t.id === query.teamId)) {
    throw new ReportError("UNAVAILABLE", "The selected report context is unavailable or unauthorized.");
  }
  const canExport = c.policy?.exportGrants.some(g => g.userId === c.actor!.id && g.employeeId === self.id) === true;
  return assertReport(makeReport(rows, query, options, c.asOf, canExport), query);
}
