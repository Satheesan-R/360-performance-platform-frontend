export type Scope = "organization" | "department" | "team" | "individual";
export type PlanStatus = "draft" | "active" | "closed" | "archived";
export type GoalStatus = "draft" | "active" | "completed" | "cancelled";
export type Approval = "not_submitted" | "pending" | "approved" | "changes_requested" | "rejected";
export type DecisionKind = "approvals" | "verification" | "completion";

export interface OverviewPlan {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  status: PlanStatus;
  canViewDetails: boolean;
}

export interface OverviewGoal {
  id: string;
  planId: string;
  title: string;
  ownerName: string;
  scope: Scope;
  status: GoalStatus;
  approval: Approval | null;
  reportedProgress: number | null;
  verifiedProgress: number | null;
  unverified?: boolean;
  canViewDetails: boolean;
}

// This is the proposed overview projection, separate from the existing write APIs.
// Null counts explicitly support unavailable statistics; they must never become zero.
export interface OverviewData {
  selectedPlanId: string | null;
  plans: OverviewPlan[];
  goals: OverviewGoal[];
  summary: {
    visibleObjectives: number | null;
    myActiveGoals: number | null;
    averageVerifiedProgress: number | null;
    verifiedSampleSize: number;
    pendingDecisions: Record<DecisionKind, number | null>;
  };
  access: {
    createPlan: boolean;
    createGoal: boolean;
    proposeGoal: boolean;
    decisionPages: Record<DecisionKind, boolean>;
  };
}

export type OverviewAction =
  | { kind: "plan" | "goal"; id: string }
  | { kind: "createPlan" | "createGoal" | "proposeGoal" }
  | { kind: "decision"; decision: DecisionKind };

export type OverviewLoad = (planId: string | null, signal: AbortSignal) => Promise<OverviewData>;

// An action needs both data permission and a mounted destination supplied by the caller.
export interface OverviewDestinations {
  plan?: (id: string) => string;
  goal?: (id: string) => string;
  createPlan?: string;
  createGoal?: string;
  proposeGoal?: string;
  decisions?: Partial<Record<DecisionKind, string>>;
}
