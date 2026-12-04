import type { PlanDetail, PlanList, PlanQuery, PlanStatus } from "./plans.types";

export const statuses: PlanStatus[] = ["draft", "active", "closed", "archived"];
export const defaultPlanQuery: PlanQuery = { search: "", status: "all", page: 1, limit: 6 };

export function countText(value: number | null): string {
  return value === null || !Number.isSafeInteger(value) || value < 0 ? "Unavailable" : String(value);
}

export function formatDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Unavailable";
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return "Unavailable";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

export function validatePlanQuery(query: PlanQuery): void {
  if (typeof query.search !== "string" || query.search.length > 120 ||
    (query.status !== "all" && !statuses.includes(query.status)) ||
    !Number.isInteger(query.page) || query.page < 1 || query.page > 100000 ||
    !Number.isInteger(query.limit) || query.limit < 1 || query.limit > 100) {
    throw new Error("Invalid plan filters");
  }
}

export function filterPlans(plans: readonly PlanDetail[], query: PlanQuery, createPlan: boolean): PlanList {
  validatePlanQuery(query);
  const summary = { total: plans.length, draft: 0, active: 0, closed: 0, archived: 0 };
  plans.forEach(plan => summary[plan.status]++);
  const search = query.search.trim().toLowerCase();
  const filtered = plans.filter(plan => (query.status === "all" || plan.status === query.status) &&
    `${plan.title} ${plan.description}`.toLowerCase().includes(search))
    .sort((left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id));
  const offset = (query.page - 1) * query.limit;
  return {
    plans: filtered.slice(offset, offset + query.limit).map(plan => ({
      id: plan.id, title: plan.title, description: plan.description,
      startDate: plan.startDate, endDate: plan.endDate, status: plan.status,
      visibleObjectives: plan.visibleObjectives, canViewDetails: plan.canViewDetails,
    })),
    summary,
    pagination: { page: query.page, limit: query.limit, total: filtered.length },
    access: { createPlan },
  };
}

// URL state belongs only to this module. Unknown filters normalize to safe defaults.
export function readPlanQuery(params: { get(name: string): string | null }): PlanQuery {
  const status = params.get("status");
  const page = params.get("page") ?? "1";
  const limit = params.get("limit") ?? "6";
  return {
    search: (params.get("search") ?? "").slice(0, 120),
    status: statuses.includes(status as PlanStatus) ? status as PlanStatus : "all",
    page: /^\d+$/.test(page) && Number(page) >= 1 && Number(page) <= 100000 ? Number(page) : 1,
    limit: /^\d+$/.test(limit) && Number(limit) >= 1 && Number(limit) <= 100 ? Number(limit) : 6,
  };
}

export function planQueryString(query: PlanQuery): string {
  validatePlanQuery(query);
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.status !== "all") params.set("status", query.status);
  if (query.page !== 1) params.set("page", String(query.page));
  if (query.limit !== 6) params.set("limit", String(query.limit));
  const value = params.toString();
  return value ? `?${value}` : "";
}

export function planListHref(query: PlanQuery): string {
  return `/hr/goals/plans${planQueryString(query)}`;
}

export function planDetailHref(id: string, query: PlanQuery = defaultPlanQuery): string {
  return `/hr/goals/plans/${encodeURIComponent(id)}${planQueryString(query)}`;
}
