import type { Scope, GoalStatus as Status } from "./objectives.types";
export type { Scope, Status };
export type Choice = { id: string; title: string };
export type Query = { planId: string; scope: Scope | "all"; status: Status | "all"; departmentId: string; teamId: string; search: string };
export type ProgressStat = { average: number | null; available: number; eligible: number };
export type Summary = { total: number; draft: number; active: number; completed: number; cancelled: number; completionRate: number | null; reported: ProgressStat; verified: ProgressStat; verificationIncomplete: number; verificationUnknown: number };
export type Row = { id: string; title: string; planId: string; planTitle: string; scope: Scope; status: Status; ownerName: string | null; department: Choice | null; team: Choice | null; reportedProgress: number | null; verifiedProgress: number | null; verificationIncomplete: boolean | null; canViewDetails: boolean; canViewHistory: boolean };
export type Group = { id: string | null; title: string; summary: Summary };
export type Report = { asOf: string; query: Query; options: { plans: Choice[]; departments: Choice[]; teams: Choice[] }; summary: Summary; scopes: Group[]; departments: Group[]; teams: Group[]; rows: Row[]; canExport: boolean };
export interface ReportAdapter { get(query: Query, signal: AbortSignal): Promise<Report>; exportCsv(query: Query, signal: AbortSignal): Promise<Blob> }
export class ReportError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = "ReportError"; }
}
