import type { Config } from "./aggregation.types";
export type Lifecycle = "draft" | "active" | "completed" | "cancelled";
export type RequestStatus = "pending" | "confirmed" | "rejected";
export type Decision = "confirmed" | "rejected";
export interface Revisions { version: number; approvalRevision: number; checkInRevision: number; completionRevision: number }
export interface Check { id: string; label: string; ok: boolean; detail: string }
export interface Measurement { label: string; type: "increase" | "decrease" | "milestone"; baseline: number; actual: number | null; target: number; unit: string; sequence: number | null; accepted: boolean; evidenceRequired: boolean; evidenceLinks: string[] }
export interface ChildProof { id: string; title: string; status: Lifecycle; weightBps: number; completionId: string | null }
export interface Snapshot { version: number | null; aggregationMode: Config["mode"] | null; configuration: Config | null; checks: Check[]; measurements: Measurement[]; children: ChildProof[]; restricted: boolean }
export interface GoalRow { id: string; title: string; planId: string; planTitle: string; ownerId: string; ownerName: string; status: Lifecycle; reportedProgress: number | null; verifiedProgress: number | null; current: Revisions | null; canRequest: boolean; eligible: boolean; checks: Check[]; snapshot: Snapshot; currentRequestId: string | null }
export interface RequestRow { id: string; goalId: string; title: string; planId: string; planTitle: string; ownerId: string; ownerName: string; requestedById: string; approverId: string; approverName: string; requestedAt: string; status: RequestStatus; reason: string; decisionReason: string | null; decidedAt: string | null; snapshot: Snapshot; canDecide: boolean; canConfirm: boolean; current: Revisions | null; stale: boolean }
export interface Workspace { self: { id: string; name: string }; plans: { id: string; title: string }[]; goals: GoalRow[]; requests: RequestRow[]; complete: boolean; available: boolean }
export interface RequestBody { expectedVersion: number; expectedApprovalRevision: number; expectedCheckInRevision: number; expectedCompletionRevision: number; reason: string; confirmed: true }
export interface DecisionBody extends RequestBody { decision: Decision }
export interface Result { requestId: string; goalStatus: "active" | "completed"; requestStatus: RequestStatus; completionRevision: number }
export interface Adapter { load(signal: AbortSignal): Promise<Workspace>; request(goalId: string, body: RequestBody): Promise<Result>; decide(goalId: string, requestId: string, body: DecisionBody): Promise<Result> }
export class CompletionError extends Error { readonly confirmedRejected = true; constructor(public readonly code: string, message: string) { super(message); } }
