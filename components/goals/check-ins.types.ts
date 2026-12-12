import type { Scope, GoalStatus } from "./objectives.types";
import type { KeyResult } from "./key-results.types";

export interface CheckInRecord {
  id: string; krId: string; sequence: number; actual: number; comment: string; evidenceLinks: string[];
  status: "pending" | "accepted" | "rejected"; correctsId: string | null; actorName: string; submittedAt: string;
}
export interface CheckInKR extends KeyResult { canCheckIn: boolean; history: CheckInRecord[] | null; blocker: string | null }
export interface CheckInGoal {
  id: string; title: string; planId: string; planTitle: string; scope: Scope; ownerId: string; ownerName: string;
  canViewDetails: boolean; status: GoalStatus; version: number | null; approvalRevision: number | null; checkInRevision: number | null;
  reportedProgress: number | null; verifiedProgress: number | null; unverified?: boolean; decisionCount?: number; keyResults: CheckInKR[] | null;
}
export interface Workspace { self: { id: string; name: string }; goals: CheckInGoal[] }
export interface CheckInInput {
  actual: number; comment: string; evidenceLinks: string[]; correctsId?: string;
  expectedVersion: number; expectedApprovalRevision: number; expectedCheckInRevision: number;
}
export interface CheckInResult {
  record: CheckInRecord; reportedProgress: number; krReportedProgress: number; checkInRevision: number; simulated: boolean;
}
export interface CheckInAdapter {
  list(signal: AbortSignal): Promise<Workspace>;
  submit(goalId: string, krId: string, input: CheckInInput): Promise<CheckInResult>;
}
export interface CheckInSelection { goalId?: string; krId?: string; correctsId?: string }
export class CheckInError extends Error {
  readonly confirmedRejected = true;
  constructor(public readonly code: string, message: string) { super(message); }
}
