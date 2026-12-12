import type { MyGoalsData, MyGoalsQuery, PersonalGoal } from "./my-goals.types";
import { validDefinition } from "./key-result-validation";

export const defaultQuery: MyGoalsQuery = { search: "", planId: "", status: "all", page: 1, limit: 6 };
export const MAX_PERSONAL_GOALS = 2000;
const statuses = ["draft", "active", "completed", "cancelled"];
const scopes = ["organization", "department", "team", "individual"];
const approvals = ["not_submitted", "pending", "approved", "changes_requested", "rejected"];
const nullableNumber = (value: unknown) => value === null || typeof value === "number";
const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
export const progressLabel = (value: number | null) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? `${Number(value.toFixed(2))}%` : "Unavailable";
export const actualLabel = (value: number | null, unit: string) => typeof value === "number" && Number.isFinite(value) ? `${value} ${unit}` : "Unavailable";
export function validateQuery(query: MyGoalsQuery): void {
  if (!query || Object.keys(query).some(key => !Object.hasOwn(defaultQuery, key)) || typeof query.search !== "string" || query.search.length > 160 ||
    typeof query.planId !== "string" || query.planId.length > 128 || !(query.status === "all" || statuses.includes(query.status)) ||
    !Number.isSafeInteger(query.page) || query.page < 1 || query.page > 10000 || !Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 50) throw Error("Invalid personal Goal query.");
}
export function verifyPage(data: MyGoalsData, expectedEmployeeId: string, query: MyGoalsQuery): MyGoalsData {
  validateQuery(query);
  if (!expectedEmployeeId || !data?.self || data.self.id !== expectedEmployeeId || typeof data.self.name !== "string" || !data.self.name.trim() ||
    !Array.isArray(data.goals) || !Array.isArray(data.plans) || !data.summary || !data.pagination || typeof data.access?.proposeGoal !== "boolean") throw Error("Personal Goal context mismatch.");
  const planIds = new Set<string>(), goalIds = new Set<string>();
  for (const plan of data.plans) {
    if (!plan || typeof plan.id !== "string" || !plan.id || planIds.has(plan.id) || typeof plan.title !== "string") throw Error("Invalid authorized Plans.");
    planIds.add(plan.id);
  }
  const total = data.summary.total;
  if (!count(total) || total > MAX_PERSONAL_GOALS || !count(data.summary.active) || data.summary.active > total || !count(data.summary.completed) || data.summary.completed > total || data.summary.active + data.summary.completed > total ||
    (data.summary.pendingApproval !== null && (!count(data.summary.pendingApproval) || data.summary.pendingApproval > total)) ||
    !count(data.pagination.total) || data.pagination.total > total || data.pagination.page !== query.page || data.pagination.limit !== query.limit ||
    data.goals.length !== Math.min(query.limit, Math.max(0, data.pagination.total - (query.page - 1) * query.limit)) ||
    (query.planId && !planIds.has(query.planId))) throw Error("Invalid personal Goal page.");
  for (const goal of data.goals) {
    if (!goal || typeof goal.id !== "string" || !goal.id || goalIds.has(goal.id) || goal.ownerId !== expectedEmployeeId || typeof goal.title !== "string" || typeof goal.description !== "string" ||
      !planIds.has(goal.planId) || (goal.planTitle !== null && typeof goal.planTitle !== "string") || (goal.ownerName !== null && typeof goal.ownerName !== "string") ||
      !scopes.includes(goal.scope) || !statuses.includes(goal.status) || (goal.approval !== null && !approvals.includes(goal.approval)) ||
      (goal.planStatus !== null && !["draft", "active", "closed", "archived"].includes(goal.planStatus)) || typeof goal.canViewDetails !== "boolean" ||
      !nullableNumber(goal.reportedProgress) || !nullableNumber(goal.verifiedProgress) ||
      (goal.aggregationMode !== null && !["own_key_results", "children_only", "blended"].includes(goal.aggregationMode)) ||
      (query.planId && goal.planId !== query.planId) || (query.status !== "all" && goal.status !== query.status) || !goal.title.toLowerCase().includes(query.search.trim().toLowerCase())) throw Error("Invalid personal Goal record.");
    goalIds.add(goal.id);
    if (!["root", "aligned", "standalone", "unavailable"].includes(goal.alignment) || (goal.alignment === "aligned" ? !goal.parent || typeof goal.parent.id !== "string" || !goal.parent.id || typeof goal.parent.title !== "string" : goal.parent !== null) ||
      (goal.alignment === "root" && goal.scope !== "organization") || (goal.alignment === "standalone" && goal.scope === "organization")) throw Error("Invalid authorized parent context.");
    if (goal.keyResults !== null) {
      if (!Array.isArray(goal.keyResults) || new Set(goal.keyResults.map(kr => kr?.id)).size !== goal.keyResults.length) throw Error("Invalid Key Result summary.");
      for (const kr of goal.keyResults) {
        if (!kr || typeof kr.id !== "string" || !kr.id || !validDefinition(kr) ||
          ![kr.reportedActual, kr.verifiedActual, kr.reportedProgress, kr.verifiedProgress].every(nullableNumber)) throw Error("Invalid Key Result summary.");
      }
    }
  }
  if (data.goals.some(goal => goal.approval === null) && data.summary.pendingApproval !== null) throw Error("Approval summary availability mismatch.");
  const sorted = [...data.goals].sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  if (sorted.some((goal, index) => goal.id !== data.goals[index].id)) throw Error("Unstable personal Goal order.");
  return data;
}
// Prototype counts use the full already-authorized personal population, before filters.
export function summarize(goals: PersonalGoal[], approvalSupported: boolean): MyGoalsData["summary"] {
  return { total: goals.length, active: goals.filter(goal => goal.status === "active").length,
    pendingApproval: approvalSupported && goals.every(goal => goal.approval !== null) ? goals.filter(goal => goal.approval === "pending").length : null,
    completed: goals.filter(goal => goal.status === "completed").length };
}
export function filterOwned(goals: PersonalGoal[], owner: string, query: MyGoalsQuery): PersonalGoal[] {
  validateQuery(query);
  const search = query.search.trim().toLowerCase();
  return goals.filter(goal => goal.ownerId === owner && (!query.planId || goal.planId === query.planId) &&
    (query.status === "all" || goal.status === query.status) && goal.title.toLowerCase().includes(search))
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}
