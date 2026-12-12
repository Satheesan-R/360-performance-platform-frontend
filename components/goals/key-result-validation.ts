import type { GoalDetail, KeyResult, KRDefinition, KRFields, KRWrite } from "./key-results.types";
import { validConfig } from "./aggregation-validation";

export const LIMIT = 1e12;
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export function parseDefinition(fields: KRFields): KRDefinition {
  const title = fields.title.trim(), unit = fields.unit.trim();
  if (!title || title.length > 160) throw Error("Title must contain 1–160 characters.");
  if (!["increase", "decrease", "milestone"].includes(fields.type)) throw Error("Invalid measurement type.");
  if (!unit || unit.length > 40) throw Error("Unit must contain 1–40 characters.");
  if (typeof fields.evidenceRequired !== "boolean") throw Error("Invalid evidence policy.");
  const [baseline, target] = [fields.baseline, fields.target].map(text => {
    if (!numeric.test(text.trim())) throw Error("Enter valid numeric baseline and target.");
    const value = Number(text);
    if (!Number.isFinite(value) || Math.abs(value) > LIMIT) throw Error("Measurements must be finite and within ±1 trillion.");
    return value;
  });
  if (fields.type === "increase" && target <= baseline) throw Error("Increasing target must exceed baseline.");
  if (fields.type === "decrease" && target >= baseline) throw Error("Decreasing target must be below baseline.");
  if (fields.type === "milestone" && (baseline !== 0 || target !== 1 || unit !== "completion")) throw Error("Milestones require 0 to 1, unit completion.");
  return { title, type: fields.type, baseline, target, unit, evidenceRequired: fields.evidenceRequired };
}
export function fieldsFor(kr?: KeyResult): KRFields {
  return { title: kr?.title ?? "", type: kr?.type ?? "increase", baseline: String(kr?.baseline ?? 0),
    target: kr ? String(kr.target) : "", unit: kr?.unit ?? "", evidenceRequired: kr?.evidenceRequired ?? false };
}
export function measurementPreview(kr: KRDefinition, actual: number): number | null {
  if (!Number.isFinite(actual) || Math.abs(actual) > LIMIT || !Number.isFinite(kr.baseline) || !Number.isFinite(kr.target)) return null;
  if (kr.type === "milestone") return kr.baseline === 0 && kr.target === 1 && (actual === 0 || actual === 1) ? actual * 100 : null;
  if (kr.type === "increase" ? kr.target <= kr.baseline : kr.type === "decrease" ? kr.target >= kr.baseline : true) return null;
  return Math.max(0, Math.min(1, (actual - kr.baseline) / (kr.target - kr.baseline))) * 100;
}
export const displayProgress = (value: number | null) => value === null || !Number.isFinite(value) || value < 0 || value > 100 ? "Unavailable" : `${Number(value.toFixed(2))}%`;
export function lockReason(goal: GoalDetail, kr?: KeyResult): string | null {
  if (goal.canViewDetails !== true) return "Goal unavailable.";
  if (!Number.isSafeInteger(goal.version) || Number(goal.version) < 1 || Number(goal.version) >= Number.MAX_SAFE_INTEGER) return "Business version unavailable. Definitions are read-only.";
  if (goal.status !== "draft") return "Only draft Goals can change Key Result definitions.";
  if (!goal.planStatus || !["draft", "active"].includes(goal.planStatus)) return "This Goal Plan does not permit definition changes.";
  if (!["not_submitted", "changes_requested", "rejected"].includes(goal.approval ?? "")) return "This approval state does not permit definition changes.";
  if (goal.aggregationMode !== "own_key_results" && (!goal.access.configureAggregation || !goal.aggregationConfiguration || !validConfig(goal.aggregationConfiguration, goal.scope))) return "Definitions are read-only for this aggregation mode.";
  if (goal.keyResults.some(item => item.hasCheckIns === true)) return "Definitions are locked after any recorded check-in, including rejected or corrected check-ins.";
  if (goal.keyResults.some(item => item.hasCheckIns !== false)) return "Check-in history is unavailable. Definitions are locked.";
  if (kr && (!goal.keyResults.some(item => item.id === kr.id) || kr.canEdit !== true || kr.hasCheckIns !== false)) return "You cannot edit this Key Result definition.";
  if (!kr && goal.access.addKR !== true) return "You cannot add Key Results to this Goal.";
  return null;
}
export const editable = (goal: GoalDetail, kr?: KeyResult) => lockReason(goal, kr) === null;
export function validDefinition(value: KRDefinition): boolean {
  try {
    if (typeof value.title !== "string" || typeof value.unit !== "string" || typeof value.baseline !== "number" || typeof value.target !== "number") return false;
    parseDefinition({ ...value, baseline: String(value.baseline), target: String(value.target) });
    return true;
  } catch { return false; }
}
export function isGoalDetail(value: GoalDetail, id: string): boolean {
  return !!value && value.id === id && value.canViewDetails === true && typeof value.title === "string" &&
    typeof value.description === "string" && Array.isArray(value.keyResults) && !!value.access && typeof value.access.addKR === "boolean" &&
    value.keyResults.every(item => !!item && typeof item.id === "string" && item.id.length > 0 && typeof item.title === "string") &&
    new Set(value.keyResults.map(item => item.id)).size === value.keyResults.length;
}
export function isWriteReceipt(next: GoalDetail, before: GoalDetail, input: KRWrite, krId?: string): boolean {
  if (!isGoalDetail(next, before.id) || next.version !== input.expectedVersion + 1 || next.planId !== before.planId || next.ownerId !== before.ownerId ||
    next.status !== before.status || next.approval !== before.approval || next.aggregationMode !== before.aggregationMode) return false;
  const changed = krId ? next.keyResults.find(item => item.id === krId) : next.keyResults.find(item => !before.keyResults.some(old => old.id === item.id));
  return !!changed && next.keyResults.length === before.keyResults.length + (krId ? 0 : 1) &&
    (["title", "type", "baseline", "target", "unit", "evidenceRequired"] as const).every(key => changed[key] === input[key]);
}
