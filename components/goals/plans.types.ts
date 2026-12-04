export type PlanStatus = "draft" | "active" | "closed" | "archived";
export type PlanFilter = "all" | PlanStatus;

export interface PlanSummary {
  id: string;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  status: PlanStatus;
  visibleObjectives: number | null;
  canViewDetails: boolean;
}

export interface PlanDetail extends PlanSummary {
  approvalRequired: boolean | null;
  graceDays: number | null;
  version: number | null;
}

export interface PlanQuery { search: string; status: PlanFilter; page: number; limit: number }
export interface PlanList {
  plans: PlanSummary[];
  summary: { total: number; draft: number; active: number; closed: number; archived: number };
  pagination: { page: number; limit: number; total: number };
  access: { createPlan: boolean };
}

export interface PlansAdapter {
  list(query: PlanQuery, signal: AbortSignal): Promise<PlanList>;
  detail(id: string, signal: AbortSignal): Promise<PlanDetail>;
}
