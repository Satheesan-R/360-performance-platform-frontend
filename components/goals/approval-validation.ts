import type { Action, Decision, GoalApprovalRow, Mutation, Submission, Workspace } from "./approvals.types";
import { validDefinition } from "./key-result-validation";
import { validConfig } from "./aggregation-validation";

export const APPROVAL_LIMIT = 2000;
export const validVersion = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) > 0 && Number(n) < Number.MAX_SAFE_INTEGER;
export const validRevision = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) < Number.MAX_SAFE_INTEGER;
export function decisionError(s: Submission, self: string, decision: Decision, reason: string, confirmed: boolean): string | null {
  if (!self || self === s.ownerId || self === s.submittedById || self !== s.approverId || !s.canDecide || s.status !== "pending") return "Independent decision not permitted.";
  if (!["approve", "request_changes", "reject"].includes(decision)) return "Select a decision.";
  if (typeof reason !== "string" || reason.trim().length > 1000 || (decision !== "approve" && !reason.trim())) return "A reason of 1–1000 characters is required for changes or rejection.";
  return confirmed ? null : "Confirm review of this exact submitted version.";
}
export function goalActionError(g: GoalApprovalRow, action: "submit" | "activate"): string | null {
  if (g.status !== "draft" || !validVersion(g.version) || !validRevision(g.approvalRevision)) return g.blocker ?? "Goal workflow state unavailable.";
  if (action === "submit" && g.canSubmit && ["draft", "active"].includes(g.planStatus) && ["not_submitted", "changes_requested", "rejected"].includes(g.approval ?? "") && !g.currentSubmissionId) return null;
  if (action === "activate" && g.canActivate && g.planStatus === "active" && g.approval === "approved" && !g.currentSubmissionId) return null;
  return g.blocker ?? "Action not permitted.";
}
// Local submissionId routes a future URL; only body is serialized into JSON.
export function mutationRequest(goalId: string, action: Action, input: Mutation) {
  if (typeof goalId !== "string" || !goalId || !input || !validVersion(input.expectedVersion) || !validRevision(input.expectedApprovalRevision)) throw Error("Invalid workflow versions.");
  const extra = action === "decide" ? ["submissionId", "decision", "reason", "confirmed"] : action === "withdraw" ? ["submissionId"] : [];
  if (!["submit", "withdraw", "decide", "activate"].includes(action) || Object.keys(input).some(key => !["expectedVersion", "expectedApprovalRevision", ...extra].includes(key))) throw Error("Invalid workflow fields.");
  const { submissionId, ...body } = input;
  const root = `/objectives/${encodeURIComponent(goalId)}`;
  if (action === "submit") return { path: `${root}/approval/submissions`, body };
  if (action === "activate") return { path: `${root}/activate`, body };
  if (typeof submissionId !== "string" || !submissionId) throw Error("Submission unavailable.");
  if (action === "decide" && (!["approve", "request_changes", "reject"].includes(input.decision ?? "") || input.confirmed !== true || typeof input.reason !== "string" || input.reason.trim().length > 1000 || (input.decision !== "approve" && !input.reason.trim()))) throw Error("Invalid decision, reason or confirmation.");
  return { path: `${root}/approval/submissions/${encodeURIComponent(submissionId)}/${action === "decide" ? "decision" : "withdraw"}`, body };
}
export function verifyWorkspace(w: Workspace, self: string): Workspace {
  const text = (s: unknown): s is string => typeof s === "string" && !!s.trim();
  if (!w || !self || w.self?.id !== self || !text(w.self.name) || !Array.isArray(w.myGoals) || !Array.isArray(w.submissions) || typeof w.historyAvailable !== "boolean" || w.myGoals.length + w.submissions.length > APPROVAL_LIMIT) throw Error("Incomplete or foreign approval workspace.");
  const ids = new Set<string>();
  for (const g of w.myGoals) {
    if (!g || !text(g.id) || ids.has(g.id) || !text(g.title) || !text(g.planId) || !text(g.planTitle) || !["organization", "department", "team", "individual"].includes(g.scope) ||
      !["draft", "active", "completed", "cancelled"].includes(g.status) || !["draft", "active", "closed", "archived"].includes(g.planStatus) ||
      (g.approval !== null && !["not_submitted", "pending", "approved", "changes_requested", "rejected"].includes(g.approval)) ||
      (g.version !== null && !validVersion(g.version)) || (g.approvalRevision !== null && !validRevision(g.approvalRevision)) ||
      (g.currentSubmissionId !== null && !text(g.currentSubmissionId)) || ![g.canSubmit, g.canActivate, g.canViewDetails].every(v => typeof v === "boolean") || (g.blocker !== null && typeof g.blocker !== "string") ||
      (g.canSubmit && goalActionError(g, "submit")) || (g.canActivate && goalActionError(g, "activate"))) throw Error("Invalid Goal workflow data.");
    ids.add(g.id);
  }
  ids.clear();
  for (const s of w.submissions) {
    const p = s?.snapshot;
    if (!s || !text(s.id) || ids.has(s.id) || !text(s.goalId) || !validVersion(s.version) || !validRevision(s.approvalRevision) || !["pending", "approved", "changes_requested", "rejected", "withdrawn"].includes(s.status) ||
      ![s.ownerId, s.submittedById, s.approverId, s.submittedByName, s.approverName].every(text) || (s.ownerId !== self && s.approverId !== self) ||
      !Number.isFinite(Date.parse(s.submittedAt)) || (s.status === "pending" ? s.decisionAt !== null || s.reason !== null : !s.decisionAt || !Number.isFinite(Date.parse(s.decisionAt))) ||
      (s.reason !== null && (typeof s.reason !== "string" || s.reason.length > 1000)) || (["changes_requested", "rejected"].includes(s.status) && !s.reason?.trim()) ||
      typeof s.canDecide !== "boolean" || typeof s.canWithdraw !== "boolean" ||
      (s.canDecide && decisionError(s, self, "approve", "", true)) || (s.canWithdraw && (s.status !== "pending" || s.ownerId !== self || s.submittedById !== self)) ||
      !p || ![p.title, p.planId, p.planTitle, p.ownerName, p.alignmentLabel].every(text) || typeof p.description !== "string" || !["organization", "department", "team", "individual"].includes(p.scope) || !["own_key_results", "children_only", "blended"].includes(p.aggregationMode) || !Array.isArray(p.keyResults) || (p.aggregationMode !== "children_only" && !p.keyResults.length) || !p.keyResults.every(validDefinition) ||
      (p.configuration === undefined ? p.aggregationMode !== "own_key_results" : p.configuration === null ? s.canDecide : !validConfig(p.configuration, p.scope) || p.configuration.mode !== p.aggregationMode) ||
      p.contributors !== undefined && (!Array.isArray(p.contributors) || p.contributors.some(x => !text(x.id) || !text(x.title)) || new Set(p.contributors.map(x => x.id)).size !== p.contributors.length || p.configuration?.children.some(x => !p.contributors!.some(ch => ch.id === x.goalId)))) throw Error("Invalid authorized submission.");
    ids.add(s.id);
  }
  for (const g of w.myGoals) if (g.currentSubmissionId && !w.submissions.some(s => s.id === g.currentSubmissionId && s.goalId === g.id && s.ownerId === self && s.status === "pending" && s.version === g.version && s.approvalRevision === g.approvalRevision)) throw Error("Current submission mismatch.");
  return w;
}
