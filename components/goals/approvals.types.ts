import type { Approval, GoalStatus, Scope } from "./objectives.types";
import type { KRDefinition, Aggregation } from "./key-results.types";
import type { Config } from "./aggregation.types";
import type { PlanStatus } from "./plans.types";

export type Decision = "approve" | "request_changes" | "reject";
export type Action = "submit" | "withdraw" | "decide" | "activate";
export type SubmissionStatus = "pending" | "approved" | "changes_requested" | "rejected" | "withdrawn";
export interface Snapshot {
  title: string; description: string; planId: string; planTitle: string; scope: Scope; ownerName: string;
  alignmentLabel: string; aggregationMode: Aggregation; keyResults: KRDefinition[];
  configuration?: Config | null; contributors?: { id: string; title: string }[];
}
export interface GoalApprovalRow {
  id: string; title: string; planId: string; planTitle: string; scope: Scope; status: GoalStatus; approval: Approval | null;
  version: number | null; approvalRevision: number | null; planStatus: PlanStatus; currentSubmissionId: string | null;
  canSubmit: boolean; canActivate: boolean; canViewDetails: boolean; blocker: string | null;
}
export interface Submission {
  id: string; goalId: string; version: number; approvalRevision: number; status: SubmissionStatus; submittedAt: string;
  submittedByName: string; approverName: string; ownerId: string; submittedById: string; approverId: string;
  decisionAt: string | null; reason: string | null; snapshot: Snapshot; canDecide: boolean; canWithdraw: boolean;
}
export interface Workspace {
  self: { id: string; name: string }; myGoals: GoalApprovalRow[]; submissions: Submission[];
  historyAvailable: boolean;
}
export interface Mutation {
  expectedVersion: number; expectedApprovalRevision: number; submissionId?: string;
  decision?: Decision; reason?: string; confirmed?: true;
}
export interface ApprovalAdapter {
  list(signal: AbortSignal): Promise<Workspace>;
  mutate(goalId: string, action: Action, input: Mutation): Promise<{ simulated: boolean }>;
}
export class ApprovalError extends Error {
  constructor(public readonly code: string, message: string, public readonly confirmedNoWrite = true) { super(message); }
}
