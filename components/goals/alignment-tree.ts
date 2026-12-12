import type { AlignmentData, AlignmentGoal, AlignmentFilters, AlignmentNode } from "./alignment.types";

export const rank = { organization: 0, department: 1, team: 2, individual: 3 };
export const MAX_GOALS = 2000;
export const emptyFilters: AlignmentFilters = { search: "", scope: "all", status: "all" };
export const progressLabel = (value: number | null) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? `${Number(value.toFixed(2))}%` : "Unavailable";
const lifecycles = ["draft", "active", "completed", "cancelled"];
const approvals = ["not_submitted", "pending", "approved", "changes_requested", "rejected"];
const modes = ["own_key_results", "children_only", "blended"];

// Validate the complete authorized snapshot before filtering, never a partial tree.
export function buildTree(data: AlignmentData, filters: AlignmentFilters = emptyFilters) {
  if (!data || !Array.isArray(data.goals) || !Array.isArray(data.plans) || data.goals.length > MAX_GOALS) throw Error("Incomplete or invalid hierarchy.");
  const planIds = new Set<string>();
  for (const plan of data.plans) {
    if (!plan || typeof plan.id !== "string" || !plan.id || planIds.has(plan.id) || typeof plan.title !== "string" ||
      !["draft", "active", "closed", "archived"].includes(plan.status)) throw Error("Invalid authorized Plans.");
    planIds.add(plan.id);
  }
  if (data.planId === null ? data.plans.length > 0 || data.goals.length > 0 : typeof data.planId !== "string" || !planIds.has(data.planId)) throw Error("Invalid selected Plan.");
  if (!filters || typeof filters.search !== "string" || !(filters.scope === "all" || Object.hasOwn(rank, filters.scope)) ||
    !(filters.status === "all" || lifecycles.includes(filters.status))) throw Error("Invalid alignment filters.");
  const map = new Map<string, AlignmentGoal>(), children = new Map<string, AlignmentGoal[]>(), roots: AlignmentGoal[] = [];
  for (const goal of data.goals) {
    if (!goal || typeof goal.id !== "string" || !goal.id || map.has(goal.id) || goal.planId !== data.planId || !Object.hasOwn(rank, goal.scope) ||
      typeof goal.title !== "string" || typeof goal.description !== "string" || (goal.ownerName !== null && typeof goal.ownerName !== "string") ||
      (goal.planTitle !== null && typeof goal.planTitle !== "string") || !lifecycles.includes(goal.status) ||
      (goal.approval !== null && !approvals.includes(goal.approval)) || (goal.aggregationMode !== null && !modes.includes(goal.aggregationMode)) ||
      typeof goal.canViewDetails !== "boolean") throw Error("Invalid hierarchy data.");
    map.set(goal.id, goal);
  }
  for (const goal of map.values()) {
    if (goal.alignment === "aligned") {
      const parent = typeof goal.parentId === "string" ? map.get(goal.parentId) : undefined;
      if (!parent || rank[parent.scope] >= rank[goal.scope]) throw Error("Invalid visible parent link.");
      const list = children.get(parent.id) ?? []; list.push(goal); children.set(parent.id, list);
    } else {
      if (goal.parentId !== null || !["root", "standalone", "unavailable", "invalid"].includes(goal.alignment) ||
        (goal.alignment === "root" && goal.scope !== "organization") || (goal.alignment === "standalone" && goal.scope === "organization")) throw Error("Invalid root metadata.");
      roots.push(goal);
    }
  }
  const query = filters.search.trim().toLowerCase();
  let matchingCount = 0, renderedCount = 0;
  const scopeCounts = { organization: 0, department: 0, team: 0, individual: 0 };
  for (const goal of data.goals) scopeCounts[goal.scope]++;
  const sort = (a: AlignmentGoal, b: AlignmentGoal) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
  function visit(goal: AlignmentGoal): AlignmentNode | null {
    const descendants = (children.get(goal.id) ?? []).sort(sort).map(visit).filter((node): node is AlignmentNode => node !== null);
    const matches = (filters.scope === "all" || goal.scope === filters.scope) && (filters.status === "all" || goal.status === filters.status) &&
      `${goal.title} ${goal.ownerName ?? ""}`.toLowerCase().includes(query);
    if (matches) matchingCount++;
    if (!matches && !descendants.length) return null;
    renderedCount++;
    return { goal, children: descendants, contextOnly: !matches };
  }
  return { roots: roots.sort(sort).map(visit).filter((node): node is AlignmentNode => node !== null), matchingCount, renderedCount, scopeCounts,
    integrityCount: data.goals.filter(goal => goal.alignment === "invalid").length };
}
