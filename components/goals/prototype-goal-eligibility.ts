import type { ObjectiveRow, Scope } from "./objectives.types";
import type { PlanDetail } from "./plans.types";
import type { Options, Query, Choice } from "./create-objective.types";
import { rank } from "./create-objective-validation";
import type { Aggregation, KeyResult } from "./key-results.types";
import type { Config } from "./aggregation.types";

export interface PrototypeActor {
  id: string; email?: string; role: "hr" | "employee" | "department_manager" | "tech_lead";
  // Explicit trusted prototype context, never query values or User-to-Employee inference.
  employee?: PrototypeEmployee | null; personalAccess?: boolean; proposeGoal?: boolean;
}
export const personalGoalRoles = ["hr", "employee", "department_manager", "tech_lead"] as const;
export interface GoalRelations { ownerId: string; parentId: string | null; departmentId: string | null; teamId: string | null }
export type PrototypeObjective = ObjectiveRow & Partial<GoalRelations> & {
  standaloneReason?: string | null; version?: number | null; aggregationMode?: Aggregation | null;
  keyResults?: KeyResult[]; definitionAccess?: boolean;
  workflow?: { revision: number; currentSubmissionId: string | null };
  checkInRevision?: number; knownCheckInHistory?: boolean;
  aggregationConfiguration?: Config;
  completion?: import("./prototype-completion").CompletionMetadata;
};
export interface PrototypeEmployee extends Choice { departmentIds: string[]; teamIds: string[] }
type Employee = PrototypeEmployee;

// Explicit sample organizational context belonging to the SAME prototype store.
// These are not production Employee IDs or inferred authorization from owner names.
export const department = { id: "dep_eng", label: "Engineering" };
export const team = { id: "team_backend", label: "Backend Engineering", departmentId: department.id };
export const sampleEmployees: Employee[] = [
  { id: "emp_hr", label: "Anika Rao", departmentIds: [], teamIds: [] },
  { id: "emp_manager", label: "Nimal Perera", departmentIds: [department.id], teamIds: [] },
  { id: "emp_lead", label: "Kavitha Kumar", departmentIds: [department.id], teamIds: [team.id] },
  { id: "emp_a", label: "Employee A", departmentIds: [department.id], teamIds: [team.id] },
];
export function prototypeSelf(actor: PrototypeActor | null): Employee | null {
  // AuthUser has no Employee mapping. Approved synthetic mapping is session-local;
  // account ID is NEVER submitted as ownerId. All state is cleared on actor change.
  if (!actor?.id || !personalGoalRoles.some(role => role === actor.role)) return null;
  if (actor.employee !== undefined) {
    const employee = actor.employee;
    return employee && typeof employee.id === "string" && employee.id.trim() && typeof employee.label === "string" && employee.label.trim() &&
      Array.isArray(employee.departmentIds) && employee.departmentIds.every(id => typeof id === "string") &&
      Array.isArray(employee.teamIds) && employee.teamIds.every(id => typeof id === "string") ? structuredClone(employee) : null;
  }
  return { id: "prototype-self", label: actor.email || "Your prototype Employee", departmentIds: [department.id], teamIds: [team.id] };
}

export function creationOptions(q: Query, plans: readonly PlanDetail[], goals: readonly PrototypeObjective[], actor: PrototypeActor | null,
  access: Options["access"]): Options {
  const self = prototypeSelf(actor);
  const allowed = q.mode === "assign" ? access.assign : q.mode === "propose" && access.propose;
  const eligiblePlans = allowed ? plans.filter(plan => plan.canViewDetails && ["draft", "active"].includes(plan.status)) : [];
  const validPlan = eligiblePlans.some(plan => plan.id === q.planId);
  const scopes: Scope[] = !validPlan ? [] : q.mode === "propose" ? ["individual"] : ["organization", "department", "team", "individual"];
  const validScope = !!q.scope && scopes.includes(q.scope);
  const unitsValid = validScope && (q.scope === "department" ? q.departmentId === department.id : !q.departmentId) &&
    (q.scope === "team" ? q.teamId === team.id : !q.teamId);
  const employees = self ? [...sampleEmployees.filter(employee => employee.id !== self.id), self] : [...sampleEmployees];
  const owners = !unitsValid ? [] : q.mode === "propose" ? (self ? [self] : []) : employees.filter(employee =>
    q.scope === "department" ? employee.departmentIds.includes(q.departmentId) :
      q.scope === "team" ? employee.teamIds.includes(q.teamId) : q.scope === "organization" ? employee.id === "emp_hr" : true);
  const owner = owners.find(employee => employee.id === q.ownerId);
  const parentFitsUnit = (goal: PrototypeObjective) => goal.scope === "organization" ||
    (goal.scope === "department" && !!goal.departmentId && (q.scope === "team" ? goal.departmentId === team.departmentId : !!owner?.departmentIds.includes(goal.departmentId))) ||
    (goal.scope === "team" && !!goal.teamId && !!owner?.teamIds.includes(goal.teamId));
  // Validate the COMPLETE ancestry before offering an alignment target.
  function ancestryValid(goal: PrototypeObjective, visited = new Set<string>()): boolean {
    const accountable = employees.find(employee => employee.id === goal.ownerId);
    if (visited.has(goal.id) || goal.planId !== q.planId || !goal.canViewDetails || !["draft", "active"].includes(goal.status) ||
      !goal.ownerId || !employees.some(employee => employee.id === goal.ownerId) || !parentFitsUnit(goal)) return false;
    visited.add(goal.id);
    if (goal.scope === "organization") return goal.parentId === null && !goal.departmentId && !goal.teamId;
    if (goal.scope === "department" && (goal.departmentId !== department.id || !!goal.teamId || !accountable?.departmentIds.includes(goal.departmentId))) return false;
    if (goal.scope === "team" && (goal.teamId !== team.id || !!goal.departmentId || !accountable?.teamIds.includes(goal.teamId))) return false;
    if (goal.parentId === null) return !!goal.standaloneReason?.trim();
    const parent = goals.find(candidate => candidate.id === goal.parentId);
    return !!parent && rank[parent.scope] < rank[goal.scope] && ancestryValid(parent, visited);
  }
  return {
    plans: eligiblePlans.map(plan => ({ id: plan.id, label: plan.title })),
    scopes: scopes.map(id => ({ id, label: id[0].toUpperCase() + id.slice(1) })),
    departments: validScope && q.scope === "department" ? [department] : [],
    teams: validScope && q.scope === "team" ? [{ id: team.id, label: team.label }] : [],
    owners: owners.map(({ id, label }) => ({ id, label })),
    parents: !owner || !q.scope ? [] : goals.filter(goal => rank[goal.scope] < rank[q.scope as Scope] && ancestryValid(goal))
      .map(goal => ({ id: goal.id, label: goal.title, scope: goal.scope })),
    self: self ? { id: self.id, label: self.label } : null, access: { ...access },
  };
}
