import type { CreatePlanInput, FieldErrors, PlanFormValues } from "./create-plan.types";
import type { PlanDetail } from "./plans.types";

// Explicit prototype limits; legacy backend naming/limits differ. See module docs.
export const LIMITS = { title: 120, description: 2000, graceDays: 365 } as const;
export const initialValues: PlanFormValues = { title: "", description: "", startDate: "", endDate: "", graceDays: "0" };

export function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validatePlan(values: PlanFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.title.trim() || values.title.trim().length > LIMITS.title) errors.title = "Enter a plan name (1–120 characters).";
  if (values.description.trim().length > LIMITS.description) errors.description = "Description must be at most 2000 characters.";
  if (!isDateOnly(values.startDate)) errors.startDate = "Enter a valid start date.";
  if (!isDateOnly(values.endDate)) errors.endDate = "Enter a valid end date.";
  else if (!errors.startDate && values.endDate < values.startDate) errors.endDate = "End date cannot precede start date.";
  if (!/^\d+$/.test(values.graceDays) || !Number.isSafeInteger(Number(values.graceDays)) || Number(values.graceDays) > LIMITS.graceDays) {
    errors.graceDays = "Enter a whole number from 0 to 365.";
  }
  return errors;
}

export function toInput(values: PlanFormValues): CreatePlanInput {
  if (Object.keys(validatePlan(values)).length) throw new Error("Invalid form");
  return {
    title: values.title.trim(), description: values.description.trim(),
    startDate: values.startDate, endDate: values.endDate, approvalRequired: true,
    graceDays: Number(values.graceDays),
  };
}

export function isDraftReceipt(value: unknown, input: CreatePlanInput): value is PlanDetail {
  if (!value || typeof value !== "object") return false;
  const plan = value as Partial<PlanDetail>;
  return typeof plan.id === "string" && plan.id.length > 0 && plan.status === "draft" &&
    plan.title === input.title && plan.description === input.description &&
    plan.startDate === input.startDate && plan.endDate === input.endDate &&
    plan.approvalRequired === true && plan.graceDays === input.graceDays &&
    plan.visibleObjectives === 0 && plan.canViewDetails === true &&
    (plan.version === null || (typeof plan.version === "number" && Number.isSafeInteger(plan.version) && plan.version >= 1));
}
