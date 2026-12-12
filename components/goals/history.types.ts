export type Category = "definition" | "approval" | "measurement" | "verification" | "aggregation" | "completion" | "lifecycle";
export type Coverage = "complete" | "partial" | "unknown";
export interface Progress { reported: number | null; verified: number | null }
export interface HistorySource { kind: "approval" | "completion"; id: string }
export interface HistoryEvent {
  id: string; sequence: number; occurredAt: string; type: string; category: Category; actorName: string | null;
  version: number | null; approvalRevision: number | null; checkInRevision: number | null; completionRevision: number | null;
  reason: string | null;
  definition: { title: string; description: string; scope: string } | null;
  measurement: { krTitle: string | null; actual: number | null; baseline: number | null; target: number | null; unit: string | null; sequence: number | null; correctsSequence: number | null; status: "pending" | "accepted" | "rejected" | null } | null;
  workflow: { from: string | null; to: string | null } | null;
  aggregation: { mode: string | null; ownShareBps: number | null; childShareBps: number | null; contributors: { title: string | null; weightBps: number | null }[] } | null;
  progress: { before: Progress; after: Progress } | null; evidenceLinks: string[]; restricted: boolean; source: HistorySource | null;
}
export interface GoalChoice { id: string; title: string; planId: string; planTitle: string; scope: string; ownerName: string | null }
export interface Options { goals: GoalChoice[]; complete: boolean; available: boolean }
export interface Filters { category: Category | "all"; from: string; to: string }
export interface Query { category?: Category; from?: string; to?: string; limit: number; beforeSequence?: number; snapshotThrough?: number }
export interface HistoryPage { goal: GoalChoice; events: HistoryEvent[]; snapshotThrough: number; nextBeforeSequence: number | null; coverage: Coverage }
export interface HistoryAdapter { options(signal: AbortSignal): Promise<Options>; history(goalId: string, query: Query, signal: AbortSignal): Promise<HistoryPage> }
export class HistoryError extends Error { readonly confirmedRejected = true; constructor(public readonly code: string, message: string) { super(message); } }
