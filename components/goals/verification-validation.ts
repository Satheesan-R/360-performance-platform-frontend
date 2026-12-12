import type { Decision, VerificationInput, VerificationRequest, VerificationResult, VerificationWorkspace } from "./verification.types";
import { bounded, progress, safeEvidenceLink } from "./check-in-validation";
import { validRevision, validVersion } from "./approval-validation";
import { validDefinition } from "./key-result-validation";
export { safeEvidenceLink } from "./check-in-validation";
export const VERIFICATION_LIMIT = 2000;
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const percent = (v: unknown) => v === null || typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
export function measurementPreview(r: VerificationRequest): number | null { return r.definition ? progress(r.actual, r.definition) : null; }
export function decisionError(r: VerificationRequest, self: string, decision: Decision, reason: string, confirmed: boolean): string | null {
  if (!self || self === r.ownerId || self === r.actorId) return "Independent verification is required.";
  if (!r.canVerify || r.status !== "pending" || !validVersion(r.goalVersion) || r.goalVersion !== r.version || !validRevision(r.approvalRevision) || !validRevision(r.checkInRevision)) return "Submission is unavailable or no longer eligible. Reload and review again.";
  if (decision !== "accepted" && decision !== "rejected") return "Choose a valid decision.";
  if (typeof reason !== "string" || reason.trim().length > 1000 || decision === "rejected" && !reason.trim()) return "A rejection reason is required; maximum 1000 characters.";
  if (decision === "accepted" && (measurementPreview(r) === null || !r.evidenceLinks.every(safeEvidenceLink) || r.definition?.evidenceRequired && !r.evidenceLinks.length)) return "Acceptance requires a valid measurement and safe required evidence.";
  return confirmed === true ? null : "Confirm review of this exact submission and evidence.";
}
export function makeInput(r: VerificationRequest, decision: Decision, reason: string): VerificationInput {
  if (!validVersion(r.version) || !validRevision(r.approvalRevision) || !validRevision(r.checkInRevision)) throw Error("Version information unavailable.");
  return { decision, reason: reason.trim(), confirmed: true, expectedVersion: r.version!, expectedApprovalRevision: r.approvalRevision!, expectedCheckInRevision: r.checkInRevision!, expectedSequence: r.sequence };
}
export function decisionRequest(goalId: string, krId: string, id: string, input: VerificationInput) {
  const keys = ["decision", "reason", "confirmed", "expectedVersion", "expectedApprovalRevision", "expectedCheckInRevision", "expectedSequence"];
  if (![goalId, krId, id].every(text) || !input || Object.keys(input).length !== keys.length || Object.keys(input).some(k => !keys.includes(k)) ||
    !["accepted", "rejected"].includes(input.decision) || typeof input.reason !== "string" || input.reason.trim().length > 1000 || input.decision === "rejected" && !input.reason.trim() || input.confirmed !== true ||
    !validVersion(input.expectedVersion) || !validRevision(input.expectedApprovalRevision) || !validRevision(input.expectedCheckInRevision) || !validVersion(input.expectedSequence)) throw Error("Invalid verification request.");
  return { path: `/objectives/${encodeURIComponent(goalId)}/key-results/${encodeURIComponent(krId)}/check-ins/${encodeURIComponent(id)}/decision`, body: { ...input, reason: input.reason.trim() } };
}
export function counts(rows: VerificationRequest[]) { return { pending: rows.filter(r => r.status === "pending" && r.canVerify).length, accepted: rows.filter(r => r.status === "accepted").length, rejected: rows.filter(r => r.status === "rejected").length }; }
export function verifyWorkspace(w: VerificationWorkspace, employeeId: string): VerificationWorkspace {
  if (!w || w.self?.id !== employeeId || !text(w.self.name) || typeof w.available !== "boolean" || !Array.isArray(w.requests) || w.requests.length > VERIFICATION_LIMIT || !w.available && w.requests.length) throw Error("Verification context unavailable.");
  const ids = new Set<string>();
  for (const r of w.requests) {
    if (!r || ![r.id, r.krId, r.goalId, r.goalTitle, r.krTitle, r.planId, r.planTitle, r.ownerId, r.ownerName, r.actorId, r.actorName].every(text) || ids.has(r.id) ||
      !["organization", "department", "team", "individual"].includes(r.scope) || !validVersion(r.sequence) || !bounded(r.actual) || typeof r.comment !== "string" || r.comment.length > 2000 ||
      !Array.isArray(r.evidenceLinks) || r.evidenceLinks.length > 5 || r.evidenceLinks.some(l => typeof l !== "string" || l.length > 2048) || !["pending", "accepted", "rejected"].includes(r.status) || !Number.isFinite(Date.parse(r.submittedAt)) ||
      (r.correctsId !== null && !text(r.correctsId)) || (r.definition !== null && !validDefinition(r.definition)) || ![r.reportedProgress, r.verifiedProgress].every(percent) ||
      (r.goalVersion !== null && !validVersion(r.goalVersion)) || (r.version !== null && !validVersion(r.version)) || (r.approvalRevision !== null && !validRevision(r.approvalRevision)) || (r.checkInRevision !== null && !validRevision(r.checkInRevision)) ||
      typeof r.canVerify !== "boolean" || typeof r.canViewGoal !== "boolean" || (r.unverified !== undefined && typeof r.unverified !== "boolean") ||
      [r.blocker, r.decisionReason, r.verifierName, r.decidedAt].some(v => v !== null && typeof v !== "string") || r.canVerify && (r.status !== "pending" || r.ownerId === employeeId || r.actorId === employeeId || !validVersion(r.goalVersion) || r.goalVersion !== r.version || !validRevision(r.approvalRevision) || !validRevision(r.checkInRevision) || !r.definition || r.blocker !== null)) throw Error("Invalid verification record.");
    ids.add(r.id);
  }
  if (new TextEncoder().encode(JSON.stringify(w)).length > 10 * 1024 * 1024) throw Error("Verification workspace exceeds the supported limit.");
  return w;
}
export function validResult(result: VerificationResult, r: VerificationRequest, input: VerificationInput): boolean {
  return !!result && result.recordId === r.id && result.decision === input.decision && result.checkInRevision === input.expectedCheckInRevision + 1 && typeof result.simulated === "boolean" &&
    [result.reportedProgress, result.verifiedProgress, result.krReportedProgress, result.krVerifiedProgress].every(n => typeof n === "number" && percent(n));
}
