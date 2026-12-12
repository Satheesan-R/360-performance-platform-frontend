import type { PrototypeActor, PrototypeObjective } from "./prototype-goal-eligibility";
import { prototypeSelf } from "./prototype-goal-eligibility";
import type { PlanDetail } from "./plans.types";
import type { Action, GoalApprovalRow, Mutation, Snapshot, Submission, SubmissionStatus, Workspace } from "./approvals.types";
import { ApprovalError } from "./approvals.types";
import { APPROVAL_LIMIT, mutationRequest, validRevision, validVersion, verifyWorkspace } from "./approval-validation";
import { validDefinition } from "./key-result-validation";
import { rank } from "./create-objective-validation";
import { configKey, validConfig } from "./aggregation-validation";
import { aggregationDefinitionProblem, canReadAggregation, type AggregationPolicy } from "./prototype-aggregation";

// Owned by createPrototypePlanStore. These functions hold no module/global state.
export interface ApprovalPolicy {
  eligibleOwnerIds: readonly string[];
  approvers: Readonly<Record<string, { id: string; name: string; eligible: boolean; actorId?: string }>>;
  activate?: boolean;
}
export interface SubmissionRecord {
  id: string; goalId: string; version: number; revision: number; submittedAt: string;
  ownerId: string; submittedById: string; submittedByActorId: string; submittedByName: string;
  approverId: string; approverName: string; snapshot: Snapshot; parentId: string | null; keyResultIds: readonly string[]; definitionKey: string;
}
export interface ApprovalEvent {
  submissionId: string; goalId: string; revision: number; status: Exclude<SubmissionStatus, "pending"> | "activated";
  at: string; reason: string | null; actorId: string;
}
export interface ApprovalState { records: readonly SubmissionRecord[]; events: readonly ApprovalEvent[] }
export interface ApprovalContext {
  goals: readonly PrototypeObjective[]; plans: readonly PlanDetail[]; state: ApprovalState;
  actor: PrototypeActor | null; policy?: ApprovalPolicy;
  aggregationPolicy?: AggregationPolicy;
}
const fail = (code: string, message: string): never => { throw new ApprovalError(code, message); };
const definitionKey = (g: PrototypeObjective) => {
  const fields: unknown[] = [g.title, g.description, g.planId, g.scope, g.ownerId, g.parentId, g.standaloneReason ?? null, g.departmentId ?? null, g.teamId ?? null, g.aggregationMode, g.keyResults?.map(k => [k.id, k.title, k.type, k.baseline, k.target, k.unit, k.evidenceRequired])];
  // Preserve historical own-KR fingerprints; explicit configurations are versioned.
  if (g.aggregationConfiguration !== undefined) fields.push(validConfig(g.aggregationConfiguration, g.scope) ? configKey(g.aggregationConfiguration) : "invalid-configuration");
  return JSON.stringify(fields);
};
function selfOf(c: ApprovalContext) {
  const self = c.actor?.personalAccess !== false ? prototypeSelf(c.actor) : null;
  return self ?? fail("FORBIDDEN", "Accountable Employee context unavailable.");
}
function assignment(c: ApprovalContext, g: PrototypeObjective) {
  const a = g.ownerId ? c.policy?.approvers[g.ownerId] : null;
  return a?.eligible === true && !!a.id?.trim() && !!a.name?.trim() && a.id !== g.ownerId ? a : null;
}
function definitionBlocker(c: ApprovalContext, g: PrototypeObjective): string | null {
  const plan = c.plans.find(p => p.id === g.planId && p.canViewDetails);
  if (!plan || !["draft", "active"].includes(plan.status)) return "This Plan does not permit approval changes.";
  if (plan.approvalRequired !== true) return "Approval exemption policy is unavailable in this stage.";
  if (!g.ownerId || !c.policy?.eligibleOwnerIds.includes(g.ownerId)) return "Trusted owner eligibility and approver policy are required.";
  if (!validVersion(g.version) || !validRevision(g.workflow?.revision)) return "Workflow history or business version unavailable.";
  if (g.status !== "draft") return "Only draft Goals may enter approval.";
  const aggregationProblem = aggregationDefinitionProblem(c.goals, g, c.aggregationPolicy);
  if (aggregationProblem) return aggregationProblem;
  if (g.aggregationConfiguration?.children.some(x => { const child = c.goals.find(ch => ch.id === x.goalId); return !child || !canReadAggregation(child, c.actor, c.aggregationPolicy); })) return "Complete authorized contributor information is required before submission or review.";
  if (!g.title.trim() || g.title.trim().length > 160 || g.description.length > 2000) return "The Goal definition is invalid.";
  if (!Array.isArray(g.keyResults) || g.aggregationMode !== "children_only" && !g.keyResults.length || !g.keyResults.every(validDefinition) || new Set(g.keyResults.map(k => k.id)).size !== g.keyResults.length || g.keyResults.some(k => !k.id)) return "Define valid Key Results before submission.";
  if (g.aggregationMode !== "own_key_results" && (g.knownCheckInHistory !== true || g.checkInRevision !== 0)) return "Complete absence of check-in history is required.";
  if (g.keyResults.some(k => k.hasCheckIns !== false)) return "Recorded or unknown check-in history locks this workflow.";
  const seen = new Set<string>();
  function aligned(row: PrototypeObjective): boolean {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    if (row.scope === "organization") return row.parentId === null && !row.standaloneReason?.trim();
    if (row.parentId === null) return !!row.standaloneReason?.trim() && row.standaloneReason.trim().length <= 1000;
    const parent = c.goals.find(p => p.id === row.parentId && p.planId === g.planId && p.canViewDetails);
    return !!parent && rank[parent.scope] < rank[row.scope] && !row.standaloneReason?.trim() && aligned(parent);
  }
  return aligned(g) ? null : "Goal alignment must be valid before submission.";
}
const terminal = (c: ApprovalContext, s: SubmissionRecord) => c.state.events.find(e => e.submissionId === s.id && e.status !== "activated");
function current(c: ApprovalContext, g: PrototypeObjective) {
  const open = c.state.records.filter(s => s.goalId === g.id && !terminal(c, s));
  return open.length === 1 ? open.find(s => s.id === g.workflow?.currentSubmissionId && s.version === g.version && s.ownerId === g.ownerId) : undefined;
}
function approved(c: ApprovalContext, g: PrototypeObjective) { return c.state.records.find(s => s.goalId === g.id && s.version === g.version && s.definitionKey === definitionKey(g) && terminal(c, s)?.status === "approved"); }
export function hasApprovedDefinition(c: ApprovalContext, g: PrototypeObjective): boolean {
  const record = approved(c, g);
  return !!record && g.approval === "approved" && !g.workflow?.currentSubmissionId && c.state.events.some(e => e.submissionId === record.id && e.status === "activated" && e.revision <= (g.workflow?.revision ?? -1));
}
function reviewer(c: ApprovalContext, g: PrototypeObjective, s: SubmissionRecord): boolean {
  const self = selfOf(c), a = assignment(c, g);
  return !!a && c.policy?.eligibleOwnerIds.includes(s.ownerId) === true && a.id === s.approverId && self.id === s.approverId && self.id !== s.ownerId && self.id !== s.submittedById &&
    c.actor!.id !== s.submittedByActorId && (!a.actorId || a.actorId === c.actor!.id);
}
export function approvalWorkspace(c: ApprovalContext): Workspace {
  const self = selfOf(c);
  if (new Set(c.state.records.map(s => s.id)).size !== c.state.records.length || c.state.events.some(e => !c.state.records.some(s => s.id === e.submissionId && s.goalId === e.goalId)) ||
    c.state.records.some(s => c.state.events.filter(e => e.submissionId === s.id && e.status !== "activated").length > 1)) fail("INVALID_DATA", "Approval history is inconsistent.");
  const visible = c.goals.filter(g => c.plans.some(p => p.id === g.planId && p.canViewDetails));
  const own = visible.filter(g => g.ownerId === self.id);
  let historyAvailable = own.every(g => validRevision(g.workflow?.revision));
  const myGoals: GoalApprovalRow[] = own.map(g => {
    const plan = c.plans.find(p => p.id === g.planId)!;
    const pending = current(c, g), open = c.state.records.some(s => s.goalId === g.id && !terminal(c, s));
    const known = validRevision(g.workflow?.revision) && (g.approval === "pending" ? !!pending : !g.workflow?.currentSubmissionId && !open);
    if (!known || (g.approval === "pending" && !pending)) historyAvailable = false;
    const blocker = !known ? "Submission history unavailable for this legacy Goal." : definitionBlocker(c, g);
    const ready = !blocker && !g.workflow?.currentSubmissionId;
    const canSubmit = ready && ["not_submitted", "changes_requested", "rejected"].includes(g.approval ?? "") && !!assignment(c, g);
    const canActivate = ready && g.aggregationMode === "own_key_results" && g.approval === "approved" && plan.status === "active" && c.policy?.activate !== false && !!approved(c, g);
    return { id: g.id, title: g.title, planId: plan.id, planTitle: plan.title, scope: g.scope, status: g.status, approval: g.approval,
      version: validVersion(g.version) ? g.version : null, approvalRevision: known ? g.workflow!.revision : null, planStatus: plan.status,
      currentSubmissionId: pending?.id ?? null, canSubmit, canActivate, canViewDetails: g.canViewDetails,
      blocker: blocker ?? (g.approval === "pending" ? "Definitions are locked while a submission is pending." : g.approval === "approved" ? canActivate ? null : g.aggregationMode !== "own_key_results" ? "Activation requires coordinated contributor progress updates, which are unavailable in this stage." : plan.status !== "active" ? "Activate the Plan through its authorized workflow first." : "Matching approved submission unavailable or activation is not permitted." : !assignment(c, g) ? "Independent approver unavailable. Trusted assignment is required." : null) };
  });
  const submissions: Submission[] = [];
  for (const s of c.state.records) {
    const g = visible.find(g => g.id === s.goalId && g.ownerId === s.ownerId && g.planId === s.snapshot.planId);
    if (!g || (self.id !== s.ownerId && self.id !== s.approverId)) continue;
    const event = terminal(c, s), pending = current(c, g)?.id === s.id;
    if (!event && self.id !== s.ownerId && (!pending || !reviewer(c, g, s))) continue;
    const plan = c.plans.find(p => p.id === g.planId)!;
    const eligiblePlan = ["draft", "active"].includes(plan.status);
    const parentVisible = !s.parentId || visible.some(p => p.id === s.parentId && p.canViewDetails && (c.actor?.role === "hr" || p.ownerId === self.id));
    const contributorsVisible = !s.snapshot.configuration?.children.some(x => { const child = c.goals.find(ch => ch.id === x.goalId); return !child || !canReadAggregation(child, c.actor, c.aggregationPolicy); });
    submissions.push({ id: s.id, goalId: s.goalId, version: s.version, approvalRevision: event?.revision ?? g.workflow?.revision ?? s.revision,
      status: event?.status as SubmissionStatus ?? "pending", submittedAt: s.submittedAt, submittedByName: s.submittedByName, approverName: s.approverName,
      ownerId: s.ownerId, submittedById: s.submittedById, approverId: s.approverId, decisionAt: event?.at ?? null, reason: event?.reason ?? null,
      snapshot: { ...structuredClone(s.snapshot), alignmentLabel: parentVisible ? s.snapshot.alignmentLabel : "Parent unavailable", ...(!contributorsVisible ? { configuration: null, contributors: [] } : {}) },
      canDecide: !event && pending && eligiblePlan && contributorsVisible && !definitionBlocker(c, g) && reviewer(c, g, s) && s.definitionKey === definitionKey(g),
      canWithdraw: !event && pending && eligiblePlan && self.id === s.ownerId && self.id === s.submittedById && c.actor!.id === s.submittedByActorId });
  }
  if (myGoals.length + submissions.length > APPROVAL_LIMIT) fail("SIZE_LIMIT", "Complete approval workspace exceeds the supported limit.");
  return verifyWorkspace(structuredClone({ self: { id: self.id, name: self.label }, myGoals, submissions, historyAvailable }), self.id);
}
export function mutateApproval(c: ApprovalContext, goalId: string, action: Action, input: Mutation, makeId: () => string, now = new Date().toISOString()): { goals: PrototypeObjective[]; state: ApprovalState } {
  try { mutationRequest(goalId, action, input); } catch { return fail("INVALID_INPUT", "Check the workflow request."); }
  const self = selfOf(c), w = approvalWorkspace(c);
  const g = c.goals.find(g => g.id === goalId && c.plans.some(p => p.id === g.planId && p.canViewDetails));
  if (!g || (g.ownerId !== self.id && !w.submissions.some(s => s.goalId === goalId && s.canDecide))) return fail("UNAVAILABLE", "Goal or submission unavailable.");
  if (g.version !== input.expectedVersion) return fail("STALE_VERSION", "The Goal definition changed. Reload before acting.");
  if (g.workflow?.revision !== input.expectedApprovalRevision) return fail("STALE_SUBMISSION", "The approval workflow changed. Reload before acting.");
  const pending = current(c, g), owned = g.ownerId === self.id;
  let state: ApprovalState = c.state, approval = g.approval, status = g.status, currentSubmissionId = g.workflow.currentSubmissionId;
  const revision = input.expectedApprovalRevision + 1;
  if (!validRevision(revision)) return fail("INVALID_VERSION", "The workflow revision cannot be incremented safely.");
  if (action === "submit") {
    const row = w.myGoals.find(row => row.id === goalId);
    if (!owned || !row?.canSubmit) return fail("NOT_READY", row?.blocker ?? "Submission is not permitted.");
    const approver = assignment(c, g)!;
    if (approver.actorId === c.actor!.id) return fail("NO_APPROVER", "An independent approver is required.");
    const id = makeId();
    if (!id || c.state.records.some(s => s.id === id)) return fail("INVALID_INPUT", "Unable to prepare a unique submission.");
    const parent = c.goals.find(p => p.id === g.parentId);
    const snapshot: Snapshot = { title: g.title, description: g.description, planId: g.planId, planTitle: c.plans.find(p => p.id === g.planId)!.title,
      scope: g.scope, ownerName: g.ownerName ?? self.label, alignmentLabel: parent?.title ?? (g.scope === "organization" ? "Organization root" : `Standalone: ${g.standaloneReason}`), aggregationMode: g.aggregationMode!,
      ...(g.aggregationConfiguration !== undefined ? { configuration: structuredClone(g.aggregationConfiguration), contributors: g.aggregationConfiguration.children.map(x => ({ id: x.goalId, title: c.goals.find(ch => ch.id === x.goalId)!.title })) } : {}),
      keyResults: g.keyResults!.map(({ title, type, baseline, target, unit, evidenceRequired }) => ({ title, type, baseline, target, unit, evidenceRequired })) };
    const record: SubmissionRecord = { id, goalId, version: input.expectedVersion, revision, submittedAt: now, ownerId: self.id, submittedById: self.id,
      submittedByActorId: c.actor!.id, submittedByName: self.label, approverId: approver.id, approverName: approver.name, snapshot, parentId: g.parentId ?? null, keyResultIds: g.keyResults!.map(k => k.id), definitionKey: definitionKey(g) };
    state = { ...state, records: [...state.records, structuredClone(record)] }; approval = "pending"; currentSubmissionId = id;
  } else if (action === "activate") {
    if (!owned || !w.myGoals.find(row => row.id === goalId)?.canActivate) return fail("NOT_APPROVED", "An active Plan and exact approved definition are required.");
    const record = approved(c, g)!;
    state = { ...state, events: [...state.events, { submissionId: record.id, goalId, revision, status: "activated", at: now, reason: null, actorId: c.actor!.id }] }; status = "active";
  } else {
    const s = w.submissions.find(s => s.id === input.submissionId && s.goalId === goalId);
    if (!pending || pending.id !== input.submissionId || !s || s.status !== "pending") return fail("STALE_SUBMISSION", "This submission is no longer current.");
    if (action === "decide" ? !s.canDecide : !s.canWithdraw || !owned) return fail("FORBIDDEN", "This action is not permitted.");
    const result = action === "withdraw" ? "withdrawn" : input.decision === "approve" ? "approved" : input.decision === "request_changes" ? "changes_requested" : "rejected";
    state = { ...state, events: [...state.events, { submissionId: pending.id, goalId, revision, status: result, at: now, reason: action === "decide" ? input.reason!.trim() || null : null, actorId: c.actor!.id }] };
    approval = result === "withdrawn" ? "not_submitted" : result; currentSubmissionId = null;
  }
  const goals = c.goals.map(row => row.id === goalId ? { ...row, approval, status, workflow: { revision, currentSubmissionId } } : row);
  // Guard limits and projection before publishing either half of the mutation.
  approvalWorkspace({ ...c, goals, state });
  return { goals, state };
}
