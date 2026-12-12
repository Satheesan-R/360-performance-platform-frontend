import type { Scope } from "./objectives.types";
import type { KRDefinition } from "./key-results.types";
import type { CheckInRecord } from "./check-ins.types";

export type Decision = "accepted" | "rejected";
export interface VerificationRequest extends CheckInRecord {
  goalId: string; goalTitle: string; krTitle: string; planId: string; planTitle: string; scope: Scope;
  ownerId: string; ownerName: string; actorId: string; definition: KRDefinition | null;
  goalVersion: number | null; version: number | null; approvalRevision: number | null; checkInRevision: number | null;
  canVerify: boolean; blocker: string | null; reportedProgress: number | null; verifiedProgress: number | null;
  unverified?: boolean; canViewGoal: boolean;
  decisionReason: string | null; verifierName: string | null; decidedAt: string | null;
}
export interface VerificationWorkspace { self: { id: string; name: string }; requests: VerificationRequest[]; available: boolean }
export interface VerificationInput {
  decision: Decision; reason: string; confirmed: true; expectedVersion: number; expectedApprovalRevision: number;
  expectedCheckInRevision: number; expectedSequence: number;
}
export interface VerificationResult {
  recordId: string; decision: Decision; checkInRevision: number; reportedProgress: number; verifiedProgress: number;
  krReportedProgress: number; krVerifiedProgress: number; simulated: boolean;
}
export interface VerificationAdapter {
  list(signal: AbortSignal): Promise<VerificationWorkspace>;
  decide(goalId: string, krId: string, checkInId: string, input: VerificationInput): Promise<VerificationResult>;
}
export class VerificationError extends Error {
  readonly confirmedRejected = true;
  constructor(public readonly code: string, message: string) { super(message); }
}
