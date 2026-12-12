import type { PrototypeObjective } from "./prototype-goal-eligibility";
import { prototypeSelf } from "./prototype-goal-eligibility";
import type { CheckInContext, StoredCheckIn, VerificationAudit } from "./prototype-check-ins";
import { historyComplete } from "./prototype-check-ins";
import { hasContributionDependency } from "./aggregation-validation";
import { hasApprovedDefinition } from "./prototype-approvals";
import { validRevision, validVersion } from "./approval-validation";
import { progress, safeEvidenceLink } from "./check-in-validation";
import type { KRDefinition } from "./key-results.types";
import { validDefinition } from "./key-result-validation";
import { VerificationError, type VerificationInput, type VerificationRequest, type VerificationResult, type VerificationWorkspace } from "./verification.types";
import { decisionError, decisionRequest, verifyWorkspace, VERIFICATION_LIMIT } from "./verification-validation";

// Policy is supplied by the same trusted prototype boundary as UI09/10.
// No role inference, storage, fixture fallback, or module-owned mutable records.
export interface VerificationPolicy {
  assignments: readonly { goalId: string; krId: string; checkInId?: string; employeeId: string; userId: string; name: string }[];
  historyGrants: readonly { goalId: string; employeeId: string }[];
  ownProgressOnlyGoalIds: readonly string[];
}
export type VerificationContext = CheckInContext & { verificationPolicy?: VerificationPolicy };
const fail = (code: string, message: string): never => { throw new VerificationError(code, message); };
const definitionKey = (k: KRDefinition) => JSON.stringify([k.title, k.type, k.baseline, k.target, k.unit, k.evidenceRequired]);
function selfOf(c: VerificationContext) { return c.actor?.personalAccess !== false && prototypeSelf(c.actor) || fail("FORBIDDEN", "Trusted Employee context unavailable."); }
function assigned(c: VerificationContext, r: StoredCheckIn) { const self = selfOf(c); return c.verificationPolicy?.assignments.find(a => a.goalId === r.goalId && a.krId === r.krId && (!a.checkInId || a.checkInId === r.id) && a.employeeId === self.id && a.userId === c.actor?.id && !!a.name.trim()); }
function historyAllowed(c: VerificationContext, goalId: string) { return c.verificationPolicy?.historyGrants.some(a => a.goalId === goalId && a.employeeId === selfOf(c).id) === true; }
export function trustedHistory(c: VerificationContext, g: PrototypeObjective): boolean {
  if (!historyComplete(c, g)) return false;
  const records = c.state.records.filter(r => r.goalId === g.id), audits = c.state.decisions?.filter(d => d.goalId === g.id) ?? [], revisions = new Set<number>();
  for (const r of records) {
    const s = r.submission, k = g.keyResults?.find(k => k.id === r.krId), audit = audits.find(d => d.checkInId === r.id);
    if (!s || !k || !validDefinition(s.definition) || s.goalVersion !== g.version || s.approvalRevision !== g.workflow?.revision || !validVersion(s.revision) || !s.ownerUserId ||
      s.goalTitle !== g.title || s.ownerName !== g.ownerName || definitionKey(s.definition) !== definitionKey(k) || !r.actorEmployeeId || !r.actorUserId || revisions.has(s.revision) ||
      (r.status === "pending" ? !!audit || !!r.decision : !audit || audit.decision !== r.status) || r.status === "accepted" && (r.evidenceLinks.some(l => !safeEvidenceLink(l)) || k.evidenceRequired && !r.evidenceLinks.length)) return false;
    revisions.add(s.revision);
    if (audit) {
      if (!validVersion(audit.revision) || audit.revision <= s.revision || revisions.has(audit.revision) || audit.goalVersion !== s.goalVersion || audit.sequence !== r.sequence ||
        !audit.verifierId || !audit.verifierUserId || !audit.verifierName.trim() || audit.verifierId === r.ownerId || audit.verifierId === r.actorEmployeeId || audit.verifierUserId === s.ownerUserId || audit.verifierUserId === r.actorUserId ||
        typeof audit.reason !== "string" || audit.reason.length > 1000 || audit.decision === "rejected" && !audit.reason.trim() || !Number.isFinite(Date.parse(audit.at))) return false;
      revisions.add(audit.revision);
    }
  }
  return revisions.size === g.checkInRevision && [...revisions].every(n => n <= g.checkInRevision!);
}
function blocker(c: VerificationContext, g: PrototypeObjective, r: StoredCheckIn, complete: boolean): string | null {
  const self = selfOf(c);
  if (!assigned(c, r)) return "An explicit independent verifier assignment is required.";
  if (self.id === r.ownerId || self.id === r.actorEmployeeId || c.actor?.id === r.actorUserId || c.actor?.id === r.submission?.ownerUserId) return "The owner and submitting actor cannot verify this achievement.";
  if (r.status !== "pending") return "This submission already has a decision.";
  if (g.status !== "active" || c.plans.find(p => p.id === g.planId)?.status !== "active") return "Verification requires an active Goal and Plan.";
  if (!validVersion(g.version) || !validRevision(g.workflow?.revision) || g.approval !== "approved" || g.workflow?.currentSubmissionId || !hasApprovedDefinition(c.approvals, g)) return "The exact approved definition and activation history are required.";
  if (g.aggregationMode !== "own_key_results" || hasContributionDependency(c.goals, g.id) || !c.verificationPolicy?.ownProgressOnlyGoalIds.includes(g.id)) return "Own-KR progress and no contributing ancestor must be confirmed.";
  if (!g.keyResults?.length || !complete) return "Complete trustworthy submitted definitions and decision history are required.";
  return null;
}
export function verificationWorkspace(c: VerificationContext): VerificationWorkspace {
  const self = selfOf(c), rows: VerificationRequest[] = [];
  const recordsById = new Map(c.state.records.map(r => [r.id, r]));
  const audits = c.state.decisions ?? [];
  if (recordsById.size !== c.state.records.length || new Set(audits.map(d => d.checkInId)).size !== audits.length || audits.some(d => recordsById.get(d.checkInId)?.goalId !== d.goalId)) return fail("INVALID_DATA", "Verification history is inconsistent.");
  const visible = c.state.records.filter(r => c.plans.some(p => p.canViewDetails && p.id === c.goals.find(g => g.id === r.goalId)?.planId) && (r.status === "pending" ? !!assigned(c, r) : historyAllowed(c, r.goalId)));
  if (visible.length > VERIFICATION_LIMIT) return fail("SIZE_LIMIT", "Complete verification workspace exceeds the supported limit.");
  const complete = new Map<string, boolean>();
  for (const r of visible) {
    const g = c.goals.find(g => g.id === r.goalId)!, plan = c.plans.find(p => p.id === g.planId)!, audit = c.state.decisions?.find(d => d.checkInId === r.id);
    if (!complete.has(g.id)) complete.set(g.id, trustedHistory(c, g));
    const reason = blocker(c, g, r, complete.get(g.id)!);
    rows.push({ id: r.id, krId: r.krId, sequence: r.sequence, actual: r.actual, comment: r.comment, evidenceLinks: [...r.evidenceLinks], status: r.status, correctsId: r.correctsId, actorName: r.actorName, submittedAt: r.submittedAt,
      goalId: g.id, goalTitle: r.submission?.goalTitle ?? g.title, krTitle: r.submission?.definition.title ?? "Submitted definition unavailable", planId: plan.id, planTitle: plan.title, scope: g.scope,
      ownerId: r.ownerId, ownerName: r.submission?.ownerName ?? "Unavailable", actorId: r.actorEmployeeId, definition: r.submission ? structuredClone(r.submission.definition) : null,
      goalVersion: r.submission?.goalVersion ?? null, version: g.version ?? null, approvalRevision: g.workflow?.revision ?? null, checkInRevision: g.checkInRevision ?? null,
      canVerify: reason === null, blocker: reason, reportedProgress: g.reportedProgress, verifiedProgress: g.verifiedProgress, unverified: g.unverified,
      // Assignment to review evidence does not grant access to Goal Details.
      canViewGoal: false, decisionReason: audit?.reason ?? r.decision?.reason ?? null, verifierName: audit?.verifierName ?? null, decidedAt: audit?.at ?? r.decision?.at ?? null });
  }
  try { return verifyWorkspace({ self: { id: self.id, name: self.label }, requests: rows, available: !!c.verificationPolicy }, self.id); }
  catch { return fail("INVALID_DATA", "Authorized verification records could not be validated."); }
}
export function decideVerification(c: VerificationContext, goalId: string, krId: string, id: string, input: VerificationInput): { goals: PrototypeObjective[]; state: CheckInContext["state"]; result: VerificationResult } {
  const self = selfOf(c);
  let parsed: VerificationInput;
  try { parsed = decisionRequest(goalId, krId, id, input).body; } catch { return fail("INVALID_INPUT", "Check the decision, reason, confirmation and expected revisions."); }
  const row = verificationWorkspace(c).requests.find(r => r.goalId === goalId && r.krId === krId && r.id === id);
  if (!row) return fail("UNAVAILABLE", "Submission unavailable.");
  if (row.version !== parsed.expectedVersion || row.approvalRevision !== parsed.expectedApprovalRevision || row.checkInRevision !== parsed.expectedCheckInRevision || row.sequence !== parsed.expectedSequence) return fail("STALE_REVISION", "Submission changed. Reload and review again.");
  const error = decisionError(row, self.id, parsed.decision, parsed.reason, parsed.confirmed);
  if (error) return fail("LOCKED", error);
  const revision = parsed.expectedCheckInRevision + 1;
  if (!validRevision(revision)) return fail("INVALID_DATA", "Revision cannot be incremented safely.");
  const reviewer = assigned(c, c.state.records.find(r => r.id === id)!)!;
  const audit: VerificationAudit = { checkInId: id, goalId, sequence: row.sequence, goalVersion: row.goalVersion!, revision, decision: parsed.decision, verifierId: self.id, verifierUserId: c.actor!.id, verifierName: reviewer.name, reason: parsed.reason, at: c.now.toISOString() };
  const state = { records: c.state.records.map(r => r.id === id && r.goalId === goalId && r.krId === krId ? { ...r, status: parsed.decision } : r), decisions: [...(c.state.decisions ?? []), audit] };
  let krReportedProgress = 0, krVerifiedProgress = 0, reportedProgress = 0, verifiedProgress = 0;
  const goals = c.goals.map(g => {
    if (g.id !== goalId) return g;
    const keyResults = g.keyResults!.map(k => {
      const rows = state.records.filter(r => r.goalId === goalId && r.krId === k.id).sort((a, b) => b.sequence - a.sequence);
      const reported = rows.find(r => r.status !== "rejected"), verified = rows.find(r => r.status === "accepted");
      const rp = progress(reported?.actual ?? k.baseline, k)!, vp = progress(verified?.actual ?? k.baseline, k)!;
      if (k.id === krId) { krReportedProgress = rp; krVerifiedProgress = vp; }
      return { ...k, reportedActual: reported?.actual ?? null, verifiedActual: verified?.actual ?? null, reportedProgress: rp, verifiedProgress: vp, unverified: !verified, hasCheckIns: rows.length > 0, canEdit: false };
    });
    reportedProgress = keyResults.reduce((n, k) => n + k.reportedProgress, 0) / keyResults.length;
    verifiedProgress = keyResults.reduce((n, k) => n + k.verifiedProgress, 0) / keyResults.length;
    return { ...g, keyResults, reportedProgress, verifiedProgress, unverified: keyResults.every(k => k.unverified), checkInRevision: revision };
  });
  if (!trustedHistory({ ...c, goals, state }, goals.find(g => g.id === goalId)!)) return fail("INVALID_DATA", "Decision history could not be validated. No changes saved.");
  return { goals, state, result: { recordId: id, decision: parsed.decision, checkInRevision: revision, reportedProgress, verifiedProgress, krReportedProgress, krVerifiedProgress, simulated: true } };
}
