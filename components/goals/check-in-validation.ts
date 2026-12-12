import type { KRDefinition } from "./key-results.types";
import type { CheckInGoal, CheckInInput, CheckInKR, CheckInRecord, CheckInResult, Workspace } from "./check-ins.types";
import { validDefinition, measurementPreview } from "./key-result-validation";
import { validRevision, validVersion } from "./approval-validation";
export { validDefinition } from "./key-result-validation";

export const bounded = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1e12;
export const progress = (actual: number, k: KRDefinition) => validDefinition(k) && bounded(actual) ? measurementPreview(k, actual) : null;
export function parseActual(raw: string, k: KRDefinition): number | null {
  if (typeof raw !== "string" || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())) return null;
  const n = Number(raw); return progress(n, k) === null ? null : n;
}
export function safeEvidenceLink(s: string): boolean {
  try { const u = new URL(s); return s.length <= 2048 && /^https:\/\//i.test(s) && u.protocol === "https:" && !!u.hostname && !u.username && !u.password && !/[\s\\]/.test(s); } catch { return false; }
}
export function validateForm(raw: string, comment: string, links: string[], k: KRDefinition, correcting = false) {
  const actual = parseActual(raw, k);
  if (typeof comment !== "string" || !Array.isArray(links) || links.some(l => typeof l !== "string")) return { actual, comment: "", evidenceLinks: [] as string[], error: "Invalid comment or evidence." };
  const evidenceLinks = [...new Set(links.map(l => l.trim()).filter(Boolean))];
  const error = actual === null ? "Enter a valid absolute measurement." : comment.trim().length > 2000 ? "Comment exceeds 2000 characters." : correcting && !comment.trim() ? "Explain the correction." :
    evidenceLinks.length > 5 || evidenceLinks.some(l => !safeEvidenceLink(l)) ? "Use up to five valid HTTPS links without credentials, whitespace or backslashes." : k.evidenceRequired && !evidenceLinks.length ? "Evidence is required." : null;
  return { actual, comment: comment.trim(), evidenceLinks, error };
}
export function checkInRequest(goalId: string, krId: string, input: CheckInInput, k: KRDefinition) {
  const keys = ["actual", "comment", "evidenceLinks", "correctsId", "expectedVersion", "expectedApprovalRevision", "expectedCheckInRevision"];
  if (!goalId || !krId || !input || Object.keys(input).some(key => !keys.includes(key)) || !bounded(input.actual) || !validVersion(input.expectedVersion) || !validRevision(input.expectedApprovalRevision) || !validRevision(input.expectedCheckInRevision) ||
    (input.correctsId !== undefined && (typeof input.correctsId !== "string" || !input.correctsId))) throw Error("Invalid check-in request.");
  const parsed = validateForm(String(input.actual), input.comment, input.evidenceLinks, k, !!input.correctsId);
  if (parsed.error) throw Error(parsed.error);
  return { path: `/objectives/${encodeURIComponent(goalId)}/key-results/${encodeURIComponent(krId)}/check-ins`, body: { actual: parsed.actual!, comment: parsed.comment, evidenceLinks: parsed.evidenceLinks,
    ...(input.correctsId ? { correctsId: input.correctsId } : {}), expectedVersion: input.expectedVersion, expectedApprovalRevision: input.expectedApprovalRevision, expectedCheckInRevision: input.expectedCheckInRevision } };
}
export const MAX_GOALS = 2000, MAX_ROWS = 10000, MAX_BYTES = 10 * 1024 * 1024;
const text = (s: unknown): s is string => typeof s === "string" && !!s.trim();
const nullableProgress = (n: unknown) => n === null || typeof n === "number";
export function validHistory(history: CheckInRecord[], k: KRDefinition & { id: string }, historical = false): boolean {
  const sorted = [...history].sort((a, b) => a.sequence - b.sequence), ids = new Set<string>();
  return sorted.every((r, i) => {
    const valid = !!r && text(r.id) && !ids.has(r.id) && r.krId === k.id && r.sequence === i + 1 && progress(r.actual, k) !== null && typeof r.comment === "string" && r.comment.length <= 2000 &&
      Array.isArray(r.evidenceLinks) && r.evidenceLinks.length <= 5 && (historical || !k.evidenceRequired || r.evidenceLinks.length > 0) && r.evidenceLinks.every(l => typeof l === "string" && l.length <= 2048 && (historical || safeEvidenceLink(l))) && new Set(r.evidenceLinks).size === r.evidenceLinks.length &&
      ["pending", "accepted", "rejected"].includes(r.status) && text(r.actorName) && Number.isFinite(Date.parse(r.submittedAt)) &&
      (r.correctsId === null || (i > 0 && r.correctsId === sorted[i - 1].id && !!r.comment.trim()));
    ids.add(r.id); return valid;
  });
}
export function verifyCheckIns(w: Workspace, employeeId: string): Workspace {
  if (!w || !employeeId || w.self?.id !== employeeId || !text(w.self.name) || !Array.isArray(w.goals) || w.goals.length > MAX_GOALS) throw Error("Invalid check-in workspace context.");
  const goals = new Set<string>(), records = new Set<string>(); let rows = w.goals.length;
  for (const g of w.goals) {
    if (!g || !text(g.id) || goals.has(g.id) || ![g.title, g.planId, g.planTitle, g.ownerId, g.ownerName].every(text) || !["organization", "department", "team", "individual"].includes(g.scope) || !["draft", "active", "completed", "cancelled"].includes(g.status) ||
      typeof g.canViewDetails !== "boolean" || (g.version !== null && !validVersion(g.version)) || (g.approvalRevision !== null && !validRevision(g.approvalRevision)) || (g.checkInRevision !== null && !validRevision(g.checkInRevision)) || ![g.reportedProgress, g.verifiedProgress].every(nullableProgress) || (g.keyResults !== null && !Array.isArray(g.keyResults))) throw Error("Invalid check-in Goal.");
    goals.add(g.id); const krs = new Set<string>(); let total = 0, complete = g.keyResults !== null && g.checkInRevision !== null;
    for (const k of g.keyResults ?? []) {
      rows++;
      if (!k || !text(k.id) || krs.has(k.id) || typeof k.title !== "string" || typeof k.unit !== "string" || !["increase", "decrease", "milestone"].includes(k.type) || !bounded(k.baseline) || !bounded(k.target) || typeof k.evidenceRequired !== "boolean" ||
        (!validDefinition(k) && (k.canCheckIn || k.history !== null)) || ![k.reportedActual, k.verifiedActual, k.reportedProgress, k.verifiedProgress].every(nullableProgress) || ![true, false, null].includes(k.hasCheckIns) || typeof k.canEdit !== "boolean" || typeof k.canCheckIn !== "boolean" || (k.blocker !== null && typeof k.blocker !== "string") || (k.history !== null && !Array.isArray(k.history))) throw Error("Invalid check-in KR.");
      krs.add(k.id);
      if (k.history === null) complete = false;
      else {
        if (!validHistory(k.history, k, true) || k.hasCheckIns !== (k.history.length > 0)) throw Error("Incomplete or inconsistent history.");
        total += k.history.length; rows += k.history.length;
        for (const r of k.history) { if (records.has(r.id)) throw Error("Duplicate check-in IDs."); records.add(r.id); }
      }
      if (k.canCheckIn && (g.status !== "active" || !validVersion(g.version) || !validRevision(g.approvalRevision) || !validRevision(g.checkInRevision) || k.history === null || k.blocker !== null)) throw Error("Invalid check-in capability.");
    }
    if (g.decisionCount !== undefined && (!validRevision(g.decisionCount) || g.decisionCount > total)) throw Error("Invalid decision count.");
    if (complete && g.checkInRevision !== total + (g.decisionCount ?? 0)) throw Error("Incomplete Goal history.");
    if (!complete && g.keyResults?.some(k => k.canCheckIn)) throw Error("Cannot write using partial history.");
  }
  if (rows > MAX_ROWS || new TextEncoder().encode(JSON.stringify(w)).length > MAX_BYTES) throw Error("Complete check-in workspace exceeds the supported limit.");
  return w;
}
export function validResult(r: CheckInResult, g: CheckInGoal, k: CheckInKR, input: CheckInInput): boolean {
  const record = r?.record;
  return !!record && text(record.id) && !k.history?.some(old => old.id === record.id) && record.krId === k.id && record.status === "pending" && record.sequence === (k.history?.length ?? 0) + 1 &&
    record.actual === input.actual && record.comment === input.comment && JSON.stringify(record.evidenceLinks) === JSON.stringify(input.evidenceLinks) && record.correctsId === (input.correctsId ?? null) && text(record.actorName) && Number.isFinite(Date.parse(record.submittedAt)) &&
    r.checkInRevision === input.expectedCheckInRevision + 1 && r.krReportedProgress === progress(input.actual, k) && typeof r.reportedProgress === "number" && Number.isFinite(r.reportedProgress) && r.reportedProgress >= 0 && r.reportedProgress <= 100 && typeof r.simulated === "boolean" && g.version === input.expectedVersion;
}
