import type { FormFields, Options, CreateInput, CreatedObjective, Mode } from "./create-objective.types";

export const rank = { organization: 0, department: 1, team: 2, individual: 3 };
const has = (items: { id: string }[], id: string) => !!id && items.some(item => item.id === id);
export const initialFields = (mode: Mode, planId = ""): FormFields => ({
  mode, planId, scope: mode === "propose" ? "individual" : "", departmentId: "", teamId: "", ownerId: "",
  title: "", description: "", parentId: "", standaloneReason: "",
});

export function validate(f: FormFields, o: Options): string | null {
  if (!(f.mode === "assign" ? o.access.assign : o.access.propose)) return "Creation is not permitted.";
  if (!f.title.trim() || f.title.trim().length > 160) return "Enter an objective title (1–160 characters).";
  if (f.description.trim().length > 2000) return "Description must not exceed 2000 characters.";
  if (!has(o.plans, f.planId) || !f.scope || !has(o.scopes, f.scope)) return "Select an eligible Plan and scope.";
  if (f.mode === "propose" && (f.scope !== "individual" || !o.self || f.ownerId !== o.self.id)) return "A proposal must be owned by you.";
  if (f.scope === "department" ? !has(o.departments, f.departmentId) : !!f.departmentId) return "Select the correct Department.";
  if (f.scope === "team" ? !has(o.teams, f.teamId) : !!f.teamId) return "Select the correct Team.";
  if (!has(o.owners, f.ownerId)) return "Select an eligible owner.";
  if (f.scope === "organization") return f.parentId || f.standaloneReason.trim() ? "Organization Goals cannot have a parent or standalone reason." : null;
  if (f.parentId) {
    const parent = o.parents.find(item => item.id === f.parentId);
    if (!parent || rank[parent.scope] >= rank[f.scope]) return "Select an eligible broader-scope parent.";
    if (f.standaloneReason.trim()) return "Remove the standalone reason when aligned.";
  } else if (!f.standaloneReason.trim() || f.standaloneReason.trim().length > 1000) return "Enter a standalone reason (1–1000 characters).";
  return null;
}

export function toInput(f: FormFields, o: Options): CreateInput {
  const error = validate(f, o);
  if (error || !f.scope) throw new Error(error || "Select scope.");
  return {
    mode: f.mode, planId: f.planId, scope: f.scope, title: f.title.trim(), description: f.description.trim(),
    ...(f.mode === "assign" ? { ownerId: f.ownerId } : {}),
    ...(f.scope === "department" ? { departmentId: f.departmentId } : {}),
    ...(f.scope === "team" ? { teamId: f.teamId } : {}),
    ...(f.parentId ? { parentId: f.parentId } : f.scope !== "organization" ? { standaloneReason: f.standaloneReason.trim() } : {}),
  };
}

// A malformed response is an uncertain write, never permission to POST again.
export function isDraftReceipt(row: CreatedObjective, input: CreateInput): boolean {
  return !!row && typeof row.id === "string" && !!row.id && row.title === input.title && row.description === input.description &&
    row.planId === input.planId && row.scope === input.scope && typeof row.ownerId === "string" && !!row.ownerId &&
    (input.mode === "propose" || row.ownerId === input.ownerId) &&
    row.parentId === (input.parentId ?? null) && row.departmentId === (input.departmentId ?? null) &&
    row.teamId === (input.teamId ?? null) && row.standaloneReason === (input.standaloneReason ?? null) &&
    row.status === "draft" && row.approval === "not_submitted" && row.aggregationMode === "own_key_results" &&
    row.reportedProgress === 0 && row.verifiedProgress === null && row.version === 1 &&
    typeof row.canViewDetails === "boolean";
}
