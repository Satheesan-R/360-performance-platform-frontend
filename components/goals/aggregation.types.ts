import type { Aggregation } from "./key-results.types";
import type { Approval, Scope, GoalStatus } from "./objectives.types";
import type { PlanStatus } from "./plans.types";
export type Mode = Aggregation;
export interface Progress { reported: number | null; verified: number | null; verificationIncomplete: boolean }
export interface Config { mode: Mode; ownShareBps: number; childShareBps: number; children: { goalId: string; weightBps: number }[] }
export interface Child { id: string; title: string; scope: Scope; status: GoalStatus; parentId: string; planId: string; canContribute: boolean; progress: Progress }
export interface View {
  goalId: string; title: string; ownerName: string | null; scope: Scope; status: GoalStatus; planId: string; planTitle: string; planStatus: PlanStatus;
  approval: Approval | null; version: number | null; approvalRevision: number | null; checkInRevision: number | null;
  canConfigure: boolean; childrenComplete: boolean; ownKRCount: number | null; ownProgress: Progress; currentProgress: Progress;
  currentMode: Mode | null; current: Config | null; children: Child[]; blocker: string | null;
}
export interface Save { configuration: Config; reason: string; confirmed: true; expectedVersion: number; expectedApprovalRevision: number; expectedCheckInRevision: number }
export interface Receipt { version: number; configuration: Config; simulated: boolean }
export interface Adapter { get(goalId: string, signal: AbortSignal): Promise<View>; save(goalId: string, input: Save): Promise<Receipt> }
export class AggregationError extends Error { readonly confirmedRejected = true; constructor(public readonly code: string, message: string) { super(message); } }
