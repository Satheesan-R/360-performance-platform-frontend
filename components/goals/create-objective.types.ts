import type { Scope, ObjectiveRow } from "./objectives.types";

export type Mode = "assign" | "propose";
export interface Choice { id: string; label: string }
export interface ParentChoice extends Choice { scope: Scope }
export interface Query { mode: Mode; planId: string; scope: Scope | ""; departmentId: string; teamId: string; ownerId: string }
export interface Options {
  plans: Choice[]; scopes: Choice[]; departments: Choice[]; teams: Choice[]; owners: Choice[];
  parents: ParentChoice[]; self: Choice | null; access: { assign: boolean; propose: boolean };
}
export interface FormFields extends Query { title: string; description: string; parentId: string; standaloneReason: string }
export interface CreateInput {
  mode: Mode; planId: string; scope: Scope; title: string; description: string;
  ownerId?: string; departmentId?: string; teamId?: string; parentId?: string; standaloneReason?: string;
}
export interface CreatedObjective extends ObjectiveRow {
  status: "draft"; approval: "not_submitted"; ownerId: string; parentId: string | null;
  departmentId: string | null; teamId: string | null; standaloneReason: string | null;
  aggregationMode: "own_key_results"; version: number;
}
export interface Adapter { options(q: Query, signal: AbortSignal): Promise<Options>; create(input: CreateInput): Promise<CreatedObjective> }
export class CreateObjectiveError extends Error {
  constructor(message: string, public readonly definitelyNotWritten = true) { super(message); }
}
