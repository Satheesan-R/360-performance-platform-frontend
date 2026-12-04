import type { ObjectiveList, ObjectiveQuery, ObjectiveRow } from "./objectives.types";
export { label, formatProgress as progressText } from "./overview-utils";

export const scopes = ["organization", "department", "team", "individual"] as const;
export const lifecycles = ["draft", "active", "completed", "cancelled"] as const;
export const approvals = ["not_submitted", "pending", "approved", "changes_requested", "rejected", "unavailable"] as const;
export const defaultQuery: ObjectiveQuery = { search: "", planId: "all", scope: "all", status: "all", approval: "all", page: 1, limit: 5 };

export function validateObjectiveQuery(query: ObjectiveQuery): void {
  const keys = Object.keys(defaultQuery);
  if (Object.keys(query).some(key => !keys.includes(key)) || typeof query.search !== "string" || query.search.length > 120 ||
    typeof query.planId !== "string" || !query.planId || query.planId.length > 128 ||
    (query.scope !== "all" && !scopes.some(value => value === query.scope)) ||
    (query.status !== "all" && !lifecycles.some(value => value === query.status)) ||
    (query.approval !== "all" && !approvals.some(value => value === query.approval)) ||
    !Number.isSafeInteger(query.page) || query.page < 1 || query.page > 100000 ||
    !Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 100) throw new Error("Invalid objective filters");
}

// Prototype only: rows must be the COMPLETE already-authorized dataset.
// Filtering is not authorization and does not calculate or aggregate progress.
export function localList(rows: readonly ObjectiveRow[], query: ObjectiveQuery): Pick<ObjectiveList, "objectives" | "summary" | "pagination"> {
  validateObjectiveQuery(query);
  const text = query.search.trim().toLowerCase();
  const matches = rows.filter(row => (query.planId === "all" || row.planId === query.planId) &&
    (query.scope === "all" || row.scope === query.scope) && (query.status === "all" || row.status === query.status) &&
    (query.approval === "all" || (query.approval === "unavailable" ? row.approval === null : row.approval === query.approval)) &&
    `${row.title} ${row.ownerName ?? ""}`.toLowerCase().includes(text))
    .sort((left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id));
  return {
    objectives: matches.slice((query.page - 1) * query.limit, query.page * query.limit).map(row => ({ ...row })),
    summary: { total: rows.length, active: rows.filter(row => row.status === "active").length, draft: rows.filter(row => row.status === "draft").length, completed: rows.filter(row => row.status === "completed").length, cancelled: rows.filter(row => row.status === "cancelled").length },
    pagination: { page: query.page, limit: query.limit, total: matches.length },
  };
}

