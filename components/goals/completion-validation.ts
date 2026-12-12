import type { Decision, RequestBody, DecisionBody, Revisions, GoalRow, RequestRow, Result, Workspace, Snapshot } from "./completion.types";
import { validConfig } from "./aggregation-validation";
import { safeEvidenceLink } from "./check-in-validation";
import { validDefinition } from "./key-result-validation";
export { safeEvidenceLink as safeEvidence };
export const LIMIT = 2000;
export const counter = (n: unknown, positive = false): n is number => Number.isSafeInteger(n) && Number(n) >= (positive ? 1 : 0) && Number(n) < Number.MAX_SAFE_INTEGER;
export function revisions(r: Revisions | null | undefined): r is Revisions { return !!r && counter(r.version, true) && counter(r.approvalRevision) && counter(r.checkInRevision) && counter(r.completionRevision); }
export function requestError(g: GoalRow, self: string, reason: string, confirmed: boolean): string | null {
  if (g.ownerId !== self || !g.canRequest || !g.eligible || g.status !== "active" || g.currentRequestId || !revisions(g.current) || !g.checks.length || g.checks.some(c => !c.ok) || g.snapshot.restricted) return "This Goal is not eligible for a completion request.";
  return reason.length > 1000 ? "Use at most 1000 characters." : !confirmed ? "Confirm that you reviewed the verified targets." : null;
}
export function decisionError(r: RequestRow, self: string, decision: Decision, reason: string, confirmed: boolean): string | null {
  if (!r.canDecide || r.status !== "pending" || r.ownerId === self || r.requestedById === self || r.approverId !== self || !revisions(r.current)) return "An independent assigned superior and current revisions are required.";
  if (decision !== "confirmed" && decision !== "rejected") return "Choose a valid decision.";
  if (decision === "confirmed" && (!r.canConfirm || r.stale || r.snapshot.restricted || !r.snapshot.checks.length || r.snapshot.checks.some(c => !c.ok))) return "Completion proof is stale or unavailable. Reload and review again.";
  return reason.length > 1000 ? "Use at most 1000 characters." : decision === "rejected" && !reason.trim() ? "A rejection reason is required." : !confirmed ? "Confirm review of this exact request." : null;
}
export function body(r: Revisions, reason: string): RequestBody { return { expectedVersion: r.version, expectedApprovalRevision: r.approvalRevision, expectedCheckInRevision: r.checkInRevision, expectedCompletionRevision: r.completionRevision, reason, confirmed: true }; }
export function mutation(input: RequestBody | DecisionBody, decision = false): RequestBody | DecisionBody {
  const keys = ["expectedVersion", "expectedApprovalRevision", "expectedCheckInRevision", "expectedCompletionRevision", "reason", "confirmed", ...(decision ? ["decision"] : [])];
  if (!input || Object.keys(input).length !== keys.length || Object.keys(input).some(k => !keys.includes(k)) || !revisions({ version: input.expectedVersion, approvalRevision: input.expectedApprovalRevision, checkInRevision: input.expectedCheckInRevision, completionRevision: input.expectedCompletionRevision }) || input.confirmed !== true || typeof input.reason !== "string" || input.reason.length > 1000 || decision && !["confirmed", "rejected"].includes((input as DecisionBody).decision) || decision && (input as DecisionBody).decision === "rejected" && !input.reason.trim()) throw Error("Invalid completion mutation.");
  return { ...input, reason: input.reason.trim() };
}
export function validResult(r: Result, input: RequestBody, decision?: Decision, id?: string): boolean { return !!r && typeof r.requestId === "string" && !!r.requestId && (!id || r.requestId === id) && r.completionRevision === input.expectedCompletionRevision + 1 && r.requestStatus === (decision ?? "pending") && r.goalStatus === (decision === "confirmed" ? "completed" : "active"); }
export const requestBody = (g: GoalRow, reason: string) => { if (!revisions(g.current)) throw Error("Current revisions unavailable."); return body(g.current, reason); };
export const decisionBody = (r: RequestRow, decision: Decision, reason: string): DecisionBody => { if (!revisions(r.current)) throw Error("Current revisions unavailable."); return { ...body(r.current, reason), decision }; };
const text = (s: unknown): s is string => typeof s === "string" && !!s.trim() && s.length <= 10000;
const pct = (n: unknown) => n === null || typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
function snapshot(s: Snapshot) {
  return !!s && (s.version === null || counter(s.version, true)) && typeof s.restricted === "boolean" && (s.configuration === null || validConfig(s.configuration) && s.configuration.mode === s.aggregationMode) && Array.isArray(s.checks) && s.checks.length > 0 && s.checks.length <= 20 && s.checks.every(c => text(c.id) && text(c.label) && typeof c.ok === "boolean" && text(c.detail)) && Array.isArray(s.measurements) && s.measurements.length <= LIMIT && s.measurements.every(m => text(m.label) && ["increase", "decrease", "milestone"].includes(m.type) && [m.baseline, m.target].every(Number.isFinite) && (m.actual === null || Number.isFinite(m.actual)) && text(m.unit) && (m.sequence === null || counter(m.sequence, true)) && typeof m.accepted === "boolean" && typeof m.evidenceRequired === "boolean" && Array.isArray(m.evidenceLinks) && m.evidenceLinks.length <= 5 && m.evidenceLinks.every(safeEvidenceLink)) && Array.isArray(s.children) && s.children.length <= LIMIT && s.children.every(c => text(c.id) && text(c.title) && counter(c.weightBps, true) && c.weightBps <= 10000 && ["draft", "active", "completed", "cancelled"].includes(c.status) && (c.completionId === null || text(c.completionId))) && (!s.restricted || !s.configuration && !s.children.length && !s.measurements.length);
}
export function verifyWorkspace(w: Workspace, self: string): Workspace {
  if (!w || w.self?.id !== self || !text(w.self.name) || w.complete !== true || typeof w.available !== "boolean" || !Array.isArray(w.plans) || !Array.isArray(w.goals) || !Array.isArray(w.requests) || w.goals.length + w.requests.length > LIMIT || w.plans.length > LIMIT || new Set(w.plans.map(p => p.id)).size !== w.plans.length || w.plans.some(p => !text(p.id) || !text(p.title))) throw Error("Complete authorized completion data unavailable.");
  if (new Set(w.goals.map(g => g.id)).size !== w.goals.length || new Set(w.requests.map(r => r.id)).size !== w.requests.length) throw Error("Duplicate completion records.");
  const row = (r: { title: string; planId: string; planTitle: string; ownerId: string; ownerName: string }) => [r.title, r.planId, r.planTitle, r.ownerId, r.ownerName].every(text) && w.plans.some(p => p.id === r.planId);
  for (const g of w.goals) if (!text(g.id) || !row(g) || g.ownerId !== self || !["draft", "active", "completed", "cancelled"].includes(g.status) || !pct(g.reportedProgress) || !pct(g.verifiedProgress) || g.current !== null && !revisions(g.current) || !snapshot(g.snapshot) || JSON.stringify(g.checks) !== JSON.stringify(g.snapshot.checks) || typeof g.canRequest !== "boolean" || typeof g.eligible !== "boolean" || g.currentRequestId !== null && !text(g.currentRequestId) || g.canRequest && (!g.eligible || !g.current || g.status !== "active" || !!g.currentRequestId || g.snapshot.restricted || g.checks.some(c => !c.ok))) throw Error("Invalid completion readiness.");
  for (const r of w.requests) if (!text(r.id) || !text(r.goalId) || !row(r) || !text(r.requestedById) || !text(r.approverId) || !text(r.approverName) || !Number.isFinite(Date.parse(r.requestedAt)) || !["pending", "confirmed", "rejected"].includes(r.status) || typeof r.reason !== "string" || r.reason.length > 1000 || r.decisionReason !== null && typeof r.decisionReason !== "string" || r.decidedAt !== null && !Number.isFinite(Date.parse(r.decidedAt)) || !snapshot(r.snapshot) || r.current !== null && !revisions(r.current) || [r.canDecide, r.canConfirm, r.stale].some(x => typeof x !== "boolean") || r.canDecide && (!r.current || r.status !== "pending" || r.approverId !== self || r.ownerId === self || r.requestedById === self) || r.canConfirm && (!r.canDecide || r.stale || r.snapshot.restricted || r.snapshot.checks.some(c => !c.ok))) throw Error("Invalid authorized completion request.");
  const completeProof = (s: Snapshot) => {
    const config = s.configuration;
    if (s.restricted || !counter(s.version, true) || !config) return false;
    if (config.ownShareBps && (!s.measurements.length || s.measurements.some(m => !validDefinition({ title: m.label, type: m.type, baseline: m.baseline, target: m.target, unit: m.unit, evidenceRequired: m.evidenceRequired }) || !m.accepted || m.actual === null || !counter(m.sequence, true) || m.evidenceRequired && !m.evidenceLinks.length || !(m.type === "increase" ? m.actual >= m.target : m.type === "decrease" ? m.actual <= m.target : m.actual === 1)))) return false;
    return s.children.length === config.children.length && config.children.every(x => s.children.some(ch => ch.id === x.goalId && ch.weightBps === x.weightBps && ch.status === "completed" && !!ch.completionId));
  };
  if (w.goals.some(g => g.canRequest && (!w.available || g.snapshot.version !== g.current?.version || !completeProof(g.snapshot))) || w.requests.some(r => r.canConfirm && (!w.available || r.snapshot.version !== r.current?.version || !completeProof(r.snapshot)))) throw Error("Completion capability has incomplete proof.");
  if (new TextEncoder().encode(JSON.stringify(w)).length > 10 * 1024 * 1024) throw Error("Completion response exceeds supported limit.");
  return w;
}
