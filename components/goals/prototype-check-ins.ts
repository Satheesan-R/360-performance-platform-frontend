import type { PrototypeActor, PrototypeObjective } from "./prototype-goal-eligibility";
import { prototypeSelf } from "./prototype-goal-eligibility";
import type { PlanDetail } from "./plans.types";
import type { ApprovalContext } from "./prototype-approvals";
import type { KRDefinition } from "./key-results.types";
import { hasApprovedDefinition } from "./prototype-approvals";
import { validRevision, validVersion } from "./approval-validation";
import { CheckInError, type CheckInInput, type CheckInKR, type CheckInRecord, type CheckInResult, type Workspace } from "./check-ins.types";
import { checkInRequest, progress, validHistory, verifyCheckIns, MAX_BYTES, MAX_GOALS, MAX_ROWS } from "./check-in-validation";
import { validDefinition } from "./key-result-validation";
import { hasContributionDependency } from "./aggregation-validation";

export interface CheckInGrant { employeeId: string; goalId: string; readHistory: boolean; write: boolean; viewDetails: boolean }
export interface CheckInPolicy { grants: readonly CheckInGrant[]; ownProgressOnlyGoalIds: readonly string[] }
export interface SubmittedMeasurement { goalVersion: number; approvalRevision: number; revision: number; definition: KRDefinition; goalTitle: string; ownerName: string; ownerUserId: string }
export interface StoredCheckIn extends CheckInRecord { goalId: string; ownerId: string; actorEmployeeId: string; actorUserId: string; submission?: SubmittedMeasurement; decision?: { actorId: string; at: string; reason: string } }
export interface VerificationAudit { checkInId: string; goalId: string; sequence: number; goalVersion: number; revision: number; decision: "accepted" | "rejected"; verifierId: string; verifierUserId: string; verifierName: string; reason: string; at: string }
export interface CheckInState { records: readonly StoredCheckIn[]; decisions?: readonly VerificationAudit[] }
export interface CheckInContext { goals: readonly PrototypeObjective[]; plans: readonly PlanDetail[]; actor: PrototypeActor | null; state: CheckInState; policy?: CheckInPolicy; approvals: ApprovalContext; now: Date }
const fail = (code: string, message: string): never => { throw new CheckInError(code, message); };
function selfOf(c: CheckInContext) { return c.actor?.personalAccess !== false && prototypeSelf(c.actor) || fail("FORBIDDEN", "Trusted Employee context unavailable."); }
function grant(c: CheckInContext, id: string) { const self = selfOf(c); return c.policy?.grants.find(g => g.goalId === id && g.employeeId === self.id); }
export function canReadCheckInGoal(c: CheckInContext, g: PrototypeObjective): boolean { return (g.ownerId === selfOf(c).id || !!grant(c, g.id)) && c.plans.some(p => p.id === g.planId && p.canViewDetails); }
export function canReadDelegatedDetails(c: CheckInContext, g: PrototypeObjective): boolean { return canReadCheckInGoal(c, g) && grant(c, g.id)?.viewDetails === true; }
function day(s: string): number | null { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null; const n = Date.parse(`${s}T00:00:00.000Z`); return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s ? n / 86400000 : null; }
export function businessDate(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  return ["year", "month", "day"].map(key => parts.find(p => p.type === key)!.value).join("-");
}
export function withinWindow(plan: PlanDetail, now: Date): boolean {
  try { const today = day(businessDate(now)), start = day(plan.startDate), end = day(plan.endDate);
    return today !== null && start !== null && end !== null && start <= end && Number.isSafeInteger(plan.graceDays) && plan.graceDays !== null && plan.graceDays >= 0 && plan.graceDays <= 365 && today >= start && today <= end + plan.graceDays;
  } catch { return false; }
}
function safeRecord(r: StoredCheckIn): CheckInRecord {
  const { id, krId, sequence, actual, comment, evidenceLinks, status, correctsId, actorName, submittedAt } = r;
  return structuredClone({ id, krId, sequence, actual, comment, evidenceLinks, status, correctsId, actorName, submittedAt });
}
export function historyComplete(c: CheckInContext, g: PrototypeObjective): boolean {
  if (g.knownCheckInHistory !== true || !validRevision(g.checkInRevision) || !Array.isArray(g.keyResults) || !g.keyResults.every(validDefinition)) return false;
  const records = c.state.records.filter(r => r.goalId === g.id);
  const decisions = c.state.decisions?.filter(d => d.goalId === g.id) ?? [];
  if (records.length + decisions.length !== g.checkInRevision || new Set(decisions.map(d => d.checkInId)).size !== decisions.length || decisions.some(d => !records.some(r => r.id === d.checkInId && r.status === d.decision && r.sequence === d.sequence)) || new Set(records.map(r => r.id)).size !== records.length || records.some(r => r.ownerId !== g.ownerId || !g.keyResults!.some(k => k.id === r.krId))) return false;
  return g.keyResults.every(k => { const rows = records.filter(r => r.krId === k.id); return validHistory(rows, k, true) && k.hasCheckIns === (rows.length > 0); });
}
function blocker(c: CheckInContext, g: PrototypeObjective): string | null {
  if (!grant(c, g.id)?.write) return "Trusted owner or delegated check-in permission is required.";
  if (g.status !== "active") return "Only active Goals accept check-ins.";
  const plan = c.plans.find(p => p.id === g.planId && p.canViewDetails);
  if (plan?.status !== "active") return "The Goal Plan must be active.";
  if (!validVersion(g.version) || !validRevision(g.workflow?.revision) || g.approval !== "approved" || g.workflow?.currentSubmissionId || !hasApprovedDefinition(c.approvals, g)) return "The exact approved version and activation history must be available.";
  if (!withinWindow(plan, c.now)) return "The Plan check-in date window is closed or unavailable.";
  if (g.aggregationMode !== "own_key_results" || hasContributionDependency(c.goals, g.id) || !c.policy?.ownProgressOnlyGoalIds.includes(g.id)) return "Own-KR progress and absence of ancestor contribution must be confirmed.";
  if (g.keyResults?.some(k => !validDefinition(k))) return "A valid measurement definition is required.";
  if (!historyComplete(c, g) || !grant(c, g.id)?.readHistory) return "Complete authorized Goal and KR history is required.";
  if (!g.keyResults?.length) return "No measurable Key Results are available.";
  return null;
}
export function checkInWorkspace(c: CheckInContext): Workspace {
  const self = selfOf(c), visible = c.goals.filter(g => canReadCheckInGoal(c, g));
  if (visible.length > MAX_GOALS) return fail("SIZE_LIMIT", "Complete check-in workspace exceeds the supported limit.");
  const readableIds = new Set(visible.filter(g => grant(c, g.id)?.readHistory).map(g => g.id));
  if (visible.length + visible.reduce((n, g) => n + (g.keyResults?.length ?? 0), 0) + c.state.records.filter(r => readableIds.has(r.goalId)).length > MAX_ROWS) return fail("SIZE_LIMIT", "Complete check-in workspace exceeds the supported limit.");
  const goals = visible.map(g => {
    const plan = c.plans.find(p => p.id === g.planId)!, complete = historyComplete(c, g) && grant(c, g.id)?.readHistory === true, reason = blocker(c, g);
    const keyResults: CheckInKR[] | null = !Array.isArray(g.keyResults) ? null : g.keyResults.map(k => ({ id: k.id, title: k.title, type: k.type, baseline: k.baseline, target: k.target, unit: k.unit, evidenceRequired: k.evidenceRequired,
      reportedActual: k.reportedActual, verifiedActual: k.verifiedActual, reportedProgress: k.reportedProgress, verifiedProgress: k.verifiedProgress, unverified: k.unverified, hasCheckIns: k.hasCheckIns, canEdit: false,
      canCheckIn: reason === null, blocker: reason, history: complete ? c.state.records.filter(r => r.goalId === g.id && r.krId === k.id).map(safeRecord).sort((a, b) => a.sequence - b.sequence) : null }));
    return { id: g.id, title: g.title, planId: plan.id, planTitle: plan.title, scope: g.scope, ownerId: g.ownerId!, ownerName: g.ownerName ?? "Unavailable", canViewDetails: g.canViewDetails && (g.ownerId === self.id || canReadDelegatedDetails(c, g)),
      status: g.status, version: validVersion(g.version) ? g.version : null, approvalRevision: validRevision(g.workflow?.revision) ? g.workflow!.revision : null, checkInRevision: complete && validRevision(g.checkInRevision) ? g.checkInRevision! : null,
      reportedProgress: g.reportedProgress, verifiedProgress: g.verifiedProgress, unverified: g.unverified, decisionCount: complete ? c.state.decisions?.filter(d => d.goalId === g.id).length ?? 0 : undefined, keyResults };
  });
  const w = { self: { id: self.id, name: self.label }, goals };
  const rows = goals.length + goals.reduce((n, g) => n + (g.keyResults?.reduce((a, k) => a + 1 + (k.history?.length ?? 0), 0) ?? 0), 0);
  if (rows > MAX_ROWS || new TextEncoder().encode(JSON.stringify(w)).length > MAX_BYTES) return fail("SIZE_LIMIT", "Complete check-in workspace exceeds the supported limit.");
  try { return verifyCheckIns(w, self.id); } catch { return fail("INVALID_DATA", "Check-in records could not be validated."); }
}
export function appendCheckIn(c: CheckInContext, goalId: string, krId: string, input: CheckInInput, makeId: () => string): { goals: PrototypeObjective[]; state: CheckInState; result: CheckInResult } {
  const self = selfOf(c), workspace = checkInWorkspace(c), row = workspace.goals.find(g => g.id === goalId), item = row?.keyResults?.find(k => k.id === krId);
  if (!row || !item) return fail("UNAVAILABLE", "Goal or Key Result unavailable.");
  let parsed;
  try { parsed = checkInRequest(goalId, krId, input, item).body; } catch { return fail("INVALID_INPUT", "Check the absolute actual, comment and evidence."); }
  if (row.version !== parsed.expectedVersion || row.approvalRevision !== parsed.expectedApprovalRevision || row.checkInRevision !== parsed.expectedCheckInRevision) return fail("STALE_REVISION", "The Goal or check-in history changed. Reload before submitting.");
  if (!item.canCheckIn || !item.history) return fail("LOCKED", item.blocker ?? "Check-ins are not permitted.");
  const latest = item.history.at(-1);
  if (parsed.correctsId && parsed.correctsId !== latest?.id) return fail("STALE_CORRECTION", "Only the latest record can be corrected.");
  const revision = parsed.expectedCheckInRevision + 1;
  if (!validRevision(revision)) return fail("INVALID_VERSION", "Check-in revision cannot be incremented safely.");
  const id = makeId();
  if (typeof id !== "string" || !id || c.state.records.some(r => r.id === id)) return fail("INVALID_INPUT", "Unable to prepare a unique check-in.");
  const stored: StoredCheckIn = { id, goalId, krId, sequence: (latest?.sequence ?? 0) + 1, actual: parsed.actual, comment: parsed.comment, evidenceLinks: parsed.evidenceLinks,
    status: "pending", correctsId: parsed.correctsId ?? null, actorName: self.label, actorEmployeeId: self.id, actorUserId: c.actor!.id, ownerId: row.ownerId, submittedAt: c.now.toISOString(),
    submission: { goalVersion: row.version!, approvalRevision: row.approvalRevision!, revision, definition: { title: item.title, type: item.type, baseline: item.baseline, target: item.target, unit: item.unit, evidenceRequired: item.evidenceRequired }, goalTitle: row.title, ownerName: row.ownerName,
      ownerUserId: c.approvals.state.records.find(r => r.goalId === goalId && r.version === row.version && r.ownerId === row.ownerId &&
        c.approvals.state.events.some(e => e.submissionId === r.id && e.status === "activated") && [...c.approvals.state.events].reverse().find(e => e.submissionId === r.id && e.status !== "activated")?.status === "approved")?.submittedByActorId ?? "" } };
  const state = { ...c.state, records: [...c.state.records, stored] };
  let krReportedProgress = 0, reportedProgress = 0;
  const goals = c.goals.map(g => {
    if (g.id !== goalId) return g;
    const keyResults = g.keyResults!.map(k => {
      const records = state.records.filter(r => r.goalId === goalId && r.krId === k.id).sort((a, b) => b.sequence - a.sequence);
      const actual = records.find(r => r.status !== "rejected")?.actual ?? k.baseline, percent = progress(actual, k)!;
      if (k.id === krId) krReportedProgress = percent;
      return { ...k, reportedActual: records.some(r => r.status !== "rejected") ? actual : null, reportedProgress: percent, hasCheckIns: records.length > 0, canEdit: false };
    });
    reportedProgress = keyResults.reduce((n, k) => n + k.reportedProgress, 0) / keyResults.length;
    return { ...g, keyResults, reportedProgress, checkInRevision: revision };
  });
  checkInWorkspace({ ...c, goals, state });
  return { goals, state, result: { record: safeRecord(stored), reportedProgress, krReportedProgress, checkInRevision: revision, simulated: true } };
}
