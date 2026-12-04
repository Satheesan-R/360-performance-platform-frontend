import type { PlanDetail } from "./plans.types";

export interface CreatePlanInput {
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  approvalRequired: true;
  graceDays: number;
}

export interface PlanFormValues {
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  graceDays: string;
}

export type FieldErrors = Partial<Record<keyof PlanFormValues, string>>;
export interface CreatePlanAdapter { create(input: CreatePlanInput): Promise<PlanDetail> }

// Only an adapter that knows no write occurred may opt into an editable retry.
export class CreatePlanError extends Error {
  constructor(message: string, public readonly definiteNoWrite: boolean) { super(message); }
}
