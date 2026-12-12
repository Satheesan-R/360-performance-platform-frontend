import { prototypeSelf, type PrototypeObjective } from "./prototype-goal-eligibility";
import { hasApprovedDefinition } from "./prototype-approvals";
import { trustedHistory, type VerificationContext } from "./prototype-verification";
import { eligibleContributor, type AggregationPolicy } from "./prototype-aggregation";
import { configurationFor, configKey } from "./aggregation-validation";
import { coordinatedProgress } from "./prototype-progress";
import { counter, mutation, verifyWorkspace, LIMIT } from "./completion-validation";
import { safeEvidenceLink } from "./check-in-validation";
import { CompletionError, type Revisions, type Snapshot, type RequestBody, type DecisionBody, type Workspace, type RequestRow, type Result, type Decision } from "./completion.types";
export interface CompletionPolicy {
  assignments: readonly { goalId: string; ownerUserId: string; employeeId: string; userId: string; name: string }[];
  grants: readonly { goalId: string; employeeId: string; userId: string; request: boolean; history: boolean; proof: boolean }[];
  completePlanIds: readonly string[];
}
export interface CompletionMetadata { revision: number; currentRequestId: string | null; confirmedCompletionId: string | null; completedAt: string | null }
export interface CompletionRecord {
  id: string; goalId: string; title: string; planId: string; planTitle: string; ownerId: string; ownerName: string; ownerUserId: string;
  requestedById: string; requestedByUserId: string; approverId: string; approverUserId: string; approverName: string;
  requestedAt: string; reason: string; revision: number; snapshot: Snapshot; fingerprint: string; proofGoalIds: string[];
}
export interface CompletionEvent { requestId: string; goalId: string; revision: number; decision: Decision; actorId: string; actorUserId: string; reason: string; at: string }
export interface CompletionState { records: readonly CompletionRecord[]; events: readonly CompletionEvent[] }
export type CompletionContext = VerificationContext & { aggregationPolicy?: AggregationPolicy; completionPolicy?: CompletionPolicy; completionState: CompletionState };
const fail = (code: string, message: string): never => { throw new CompletionError(code, message); };
const selfOf = (c: CompletionContext) => c.actor?.personalAccess !== false && prototypeSelf(c.actor) || fail("FORBIDDEN", "Your trusted Employee context is unavailable.");
const assignment = (c: CompletionContext, id: string) => { const rows = c.completionPolicy?.assignments.filter(a => a.goalId === id) ?? []; return rows.length === 1 && rows[0].ownerUserId && rows[0].employeeId && rows[0].userId && rows[0].name.trim() ? rows[0] : null; };
function grant(c: CompletionContext, id: string) { const self = selfOf(c); return c.completionPolicy?.grants.find(g => g.goalId === id && g.employeeId === self.id && g.userId === c.actor?.id); }
const terminal = (c: CompletionContext, id: string) => c.completionState.events.find(e => e.requestId === id);
function current(g: PrototypeObjective): Revisions | null {
  if (!counter(g.version, true) || !counter(g.workflow?.revision) || !counter(g.checkInRevision) || !counter(g.completion?.revision)) return null;
  return { version: g.version, approvalRevision: g.workflow!.revision, checkInRevision: g.checkInRevision, completionRevision: g.completion!.revision };
}
function integrity(c: CompletionContext) {
  const { records, events } = c.completionState;
  if (new Set(c.goals.map(g => g.id)).size !== c.goals.length || new Set(records.map(r => r.id)).size !== records.length || new Set(events.map(e => e.requestId)).size !== events.length) return fail("INVALID_DATA", "Completion history is inconsistent.");
  for (const r of records) if (!r.id || !c.goals.some(g => g.id === r.goalId) || !r.ownerUserId || r.ownerId !== r.requestedById || r.ownerUserId !== r.requestedByUserId || r.approverId === r.ownerId || r.approverUserId === r.ownerUserId || !counter(r.revision, true) || !r.fingerprint || !Number.isFinite(Date.parse(r.requestedAt)) || r.snapshot.restricted || !r.snapshot.checks.length || r.snapshot.checks.some(x => !x.ok)) fail("INVALID_DATA", "Completion request provenance is unavailable.");
  for (const e of events) { const r = records.find(r => r.id === e.requestId); if (!r || e.goalId !== r.goalId || e.actorId !== r.approverId || e.actorUserId !== r.approverUserId || !["confirmed", "rejected"].includes(e.decision) || !counter(e.revision, true) || e.revision <= r.revision || !Number.isFinite(Date.parse(e.at)) || Date.parse(e.at) < Date.parse(r.requestedAt) || typeof e.reason !== "string" || e.reason.length > 1000 || e.decision === "rejected" && !e.reason.trim()) fail("INVALID_DATA", "Completion decision provenance is unavailable."); }
  for (const g of c.goals) {
    const rs = records.filter(r => r.goalId === g.id), es = events.filter(e => e.goalId === g.id), m = g.completion;
    if (!m) { if (rs.length || es.length) fail("INVALID_DATA", "Completion revision unavailable."); continue; }
    const ns = [...rs.map(r => r.revision), ...es.map(e => e.revision)], pending = rs.filter(r => !terminal(c, r.id));
    if (!counter(m.revision) || ns.length !== m.revision || new Set(ns).size !== ns.length || ns.some(n => n > m.revision) || pending.length > 1 || (pending[0]?.id ?? null) !== m.currentRequestId || es.filter(e => e.decision === "confirmed").length > 1 || (m.confirmedCompletionId ? g.status !== "completed" || !es.some(e => e.requestId === m.confirmedCompletionId && e.decision === "confirmed" && e.at === m.completedAt) : es.some(e => e.decision === "confirmed") || m.completedAt !== null)) fail("INVALID_DATA", "Completion revisions and lifecycle are inconsistent.");
  }
}
function proof(c: CompletionContext, g: PrototypeObjective, visiting = new Set<string>()): { snapshot: Snapshot; fingerprint: string; goalIds: string[]; eligible: boolean } {
  if (visiting.has(g.id) || visiting.size > 4) return fail("INVALID_GRAPH", "Completion contribution proof unavailable.");
  const next = new Set(visiting).add(g.id), config = configurationFor(g), plan = c.plans.find(p => p.id === g.planId), ids = [g.id];
  const snapshot: Snapshot = { version: g.version ?? null, aggregationMode: g.aggregationMode ?? null, configuration: config, checks: [], measurements: [], children: [], restricted: false };
  const approved = !!plan && plan.status === "active" && ["active", "completed"].includes(g.status) && g.approval === "approved" && !g.workflow?.currentSubmissionId && !!current(g) && hasApprovedDefinition(c.approvals, g);
  let targets = true, verified = true, clear = true, children = true, structure = !!config;
  const measurementKeys: unknown[] = [], childKeys: unknown[] = [];
  if (config?.ownShareBps) {
    const trusted = trustedHistory(c, g);
    if (!g.keyResults?.length || !trusted) targets = verified = clear = false;
    for (const k of g.keyResults ?? []) {
      const rows = c.state.records.filter(r => r.goalId === g.id && r.krId === k.id).sort((a, b) => b.sequence - a.sequence), effective = rows.find(r => r.status !== "rejected"), audit = effective && c.state.decisions?.find(d => d.checkInId === effective.id);
      const accepted = trusted && effective?.status === "accepted" && !!audit;
      const reached = accepted && (k.type === "increase" ? effective!.actual >= k.target : k.type === "decrease" ? effective!.actual <= k.target : effective!.actual === 1);
      targets &&= !!reached; verified &&= !!accepted; clear &&= !rows.some(r => r.status === "pending");
      snapshot.measurements.push({ label: k.title, type: k.type, baseline: k.baseline, actual: trusted ? effective?.actual ?? null : null, target: k.target, unit: k.unit, sequence: trusted ? effective?.sequence ?? null : null, accepted: !!accepted, evidenceRequired: k.evidenceRequired, evidenceLinks: trusted ? effective?.evidenceLinks.filter(safeEvidenceLink) ?? [] : [] });
      measurementKeys.push([k.id, effective ?? null, audit ?? null]);
    }
  }
  for (const x of config?.children ?? []) {
    const ch = c.goals.find(ch => ch.id === x.goalId);
    structure &&= !!ch && c.aggregationPolicy?.completeParents.includes(g.id) === true && !!ch && eligibleContributor(c.goals, g, ch, c.aggregationPolicy);
    if (!ch) { children = false; continue; }
    const p = proof(c, ch, next); ids.push(...p.goalIds);
    const record = c.completionState.records.find(r => r.id === ch.completion?.confirmedCompletionId && r.goalId === ch.id), event = record && terminal(c, record.id);
    const completed = ch.status === "completed" && !!record && event?.decision === "confirmed" && record.fingerprint === p.fingerprint && p.eligible;
    children &&= completed; targets &&= p.snapshot.checks.find(x => x.id === "targets")?.ok === true; verified &&= p.snapshot.checks.find(x => x.id === "verified")?.ok === true; clear &&= p.snapshot.checks.find(x => x.id === "pending")?.ok === true;
    snapshot.children.push({ id: ch.id, title: ch.title, status: ch.status, weightBps: x.weightBps, completionId: ch.completion?.confirmedCompletionId ?? null });
    childKeys.push([x.goalId, x.weightBps, ch.status, ch.completion, p.fingerprint, record?.id ?? null, event ?? null]);
  }
  snapshot.checks = [
    { id: "definition", label: "Active approved definition", ok: approved && structure, detail: approved && structure ? "Exact approved version and contribution definition are available." : "Approved definition, active Plan or trusted contributor information is unavailable." },
    { id: "targets", label: "Exact actual targets reached", ok: targets && structure, detail: targets && structure ? "Every contributing raw target is reached." : "A contributing raw target is unmet or unavailable; displayed percentages are insufficient." },
    { id: "verified", label: "Latest effective measurements independently verified", ok: verified && structure, detail: verified && structure ? "Accepted decisions, evidence policy and measurement sequences checked." : "Trusted accepted measurement and evidence proof is required." },
    { id: "pending", label: "All contributing verification work resolved", ok: clear && structure, detail: clear && structure ? "No pending verification work on contributing branches." : "Resolve every pending verification record, including older pending records." },
    { id: "children", label: "Selected children independently completed", ok: children && structure, detail: children && structure ? "No unresolved selected child completion proof." : "Selected children require valid independent completion. Cancelled contributors block completion without weight redistribution." },
  ];
  // Root completion transitions do not change achievement proof. Child transitions do.
  const fingerprint = JSON.stringify([[g.title,g.description,g.scope,g.parentId,g.standaloneReason,g.departmentId,g.teamId,g.keyResults?.map(k=>[k.id,k.title,k.type,k.baseline,k.target,k.unit,k.evidenceRequired])], g.version ?? null, g.workflow ?? null, g.checkInRevision ?? null, g.ownerId, g.planId, plan?.status ?? null, config ? configKey(config) : null, measurementKeys, childKeys]);
  return { snapshot, fingerprint, goalIds: ids, eligible: snapshot.checks.every(x => x.ok) };
}
function safeSnapshot(c: CompletionContext, s: Snapshot, goalIds: readonly string[]): Snapshot {
  const allowed = goalIds.every(id => grant(c, id)?.proof === true && c.goals.some(g => g.id === id && g.canViewDetails && c.plans.some(p => p.id === g.planId && p.canViewDetails)));
  return allowed ? structuredClone(s) : { ...s, configuration: null, measurements: [], children: [], restricted: true, checks: s.checks.map(x => ({ ...x, ok: false, detail: "Authorized completion proof is unavailable." })) };
}
function independent(c: CompletionContext, g: PrototypeObjective, r?: CompletionRecord) {
  const a = assignment(c, g.id), self = selfOf(c);
  return !!a && a.employeeId !== g.ownerId && a.userId !== a.ownerUserId && a.employeeId === self.id && a.userId === c.actor?.id && (!r || a.employeeId === r.approverId && a.userId === r.approverUserId && a.ownerUserId === r.ownerUserId && self.id !== r.requestedById && c.actor?.id !== r.requestedByUserId);
}
function ownRequest(c: CompletionContext, g: PrototypeObjective) { const a = assignment(c, g.id); return g.ownerId === selfOf(c).id && grant(c, g.id)?.request === true && !!a && a.ownerUserId === c.actor?.id && a.employeeId !== g.ownerId && a.userId !== a.ownerUserId; }
export function completionWorkspace(c: CompletionContext): Workspace {
  const self = selfOf(c); integrity(c);
  const visiblePlan = (id: string) => c.plans.some(p => p.id === id && p.canViewDetails);
  const mine = c.goals.filter(g => g.ownerId === self.id && g.canViewDetails && visiblePlan(g.planId));
  const records = c.completionState.records.filter(r => visiblePlan(r.planId) && (r.ownerId === self.id && r.ownerUserId === c.actor?.id || independent(c, c.goals.find(g => g.id === r.goalId)!, r) || grant(c, r.goalId)?.history === true));
  if (mine.length + records.length > LIMIT) fail("SIZE_LIMIT", "Complete completion data exceeds the supported limit.");
  const goals = mine.map(g => {
    const p = proof(c, g), s = safeSnapshot(c, p.snapshot, p.goalIds), plan = c.plans.find(p => p.id === g.planId)!;
    let coordinator = true; try { coordinatedProgress(c, g.id, c.completionPolicy?.completePlanIds ?? []); } catch { coordinator = false; }
    const eligible = p.eligible && coordinator && !s.restricted && g.status === "active";
    if (!coordinator) s.checks.push({ id: "graph", label: "Trusted shared progress transaction", ok: false, detail: "Complete contribution graph or affected progress is unavailable, or a contributing ancestor is frozen." });
    return { id: g.id, title: g.title, planId: g.planId, planTitle: plan.title, ownerId: g.ownerId!, ownerName: g.ownerName ?? "Owner unavailable", status: g.status, reportedProgress: g.reportedProgress, verifiedProgress: g.verifiedProgress, current: current(g), canRequest: eligible && ownRequest(c, g) && g.completion?.currentRequestId === null, eligible, checks: s.checks, snapshot: s, currentRequestId: g.completion?.currentRequestId ?? null };
  });
  const requests: RequestRow[] = records.map(r => {
    const g = c.goals.find(g => g.id === r.goalId)!, event = terminal(c, r.id), a = assignment(c, g.id), p = proof(c, g), snapshot = safeSnapshot(c, r.snapshot, r.proofGoalIds);
    const stale = p.fingerprint !== r.fingerprint || a?.employeeId !== r.approverId || a?.userId !== r.approverUserId || a?.ownerUserId !== r.ownerUserId || !p.eligible;
    const canDecide = !event && independent(c, g, r) && g.status === "active" && c.plans.some(p => p.id === g.planId && p.status === "active") && g.completion?.currentRequestId === r.id && !!current(g);
    let coordinator = true; try { coordinatedProgress(c, g.id, c.completionPolicy?.completePlanIds ?? []); } catch { coordinator = false; }
    return { id: r.id, goalId: r.goalId, title: r.title, planId: r.planId, planTitle: r.planTitle, ownerId: r.ownerId, ownerName: r.ownerName, requestedById: r.requestedById, approverId: r.approverId, approverName: r.approverName, requestedAt: r.requestedAt, status: event?.decision ?? "pending", reason: r.reason, decisionReason: event?.reason ?? null, decidedAt: event?.at ?? null, snapshot, canDecide, canConfirm: canDecide && !stale && !snapshot.restricted && coordinator, current: current(g), stale };
  });
  const planIds = new Set([...goals, ...requests].map(g => g.planId));
  return verifyWorkspace({ self: { id: self.id, name: self.label }, plans: c.plans.filter(p => p.canViewDetails && planIds.has(p.id)).map(p => ({ id: p.id, title: p.title })), goals, requests, complete: true, available: !!c.completionPolicy }, self.id);
}
export function mutateCompletion(c: CompletionContext, goalId: string, requestId: string | null, input: RequestBody | DecisionBody, makeId: () => string) {
  let parsed: RequestBody | DecisionBody; try { parsed = mutation(input, requestId !== null); } catch { return fail("INVALID_INPUT", "Check confirmation, reason and expected revisions."); }
  const w = completionWorkspace(c), g = c.goals.find(g => g.id === goalId), rev = g && current(g);
  if (!g || !rev || rev.version !== parsed.expectedVersion || rev.approvalRevision !== parsed.expectedApprovalRevision || rev.checkInRevision !== parsed.expectedCheckInRevision || rev.completionRevision !== parsed.expectedCompletionRevision) return fail("STALE_REVISION", "The Goal changed or is unavailable. Reload and review again.");
  const revision = rev.completionRevision + 1; if (!counter(revision)) return fail("INVALID_INPUT", "Completion revision cannot advance safely.");
  const recalculatedGoalIds: string[] = [];
  const at = c.now.toISOString(); let goals = [...c.goals], state = c.completionState, id: string, requestStatus: Result["requestStatus"], goalStatus: Result["goalStatus"] = "active";
  if (requestId === null) {
    const row = w.goals.find(g => g.id === goalId);
    if (!row?.canRequest) return fail("LOCKED", "This Goal cannot request completion.");
    id = makeId(); if (!id || state.records.some(r => r.id === id)) return fail("INVALID_DATA", "Unable to prepare a unique request.");
    const a = assignment(c, goalId)!, p = proof(c, g), record: CompletionRecord = { id, goalId, title: g.title, planId: g.planId, planTitle: row.planTitle, ownerId: g.ownerId!, ownerName: row.ownerName, ownerUserId: c.actor!.id, requestedById: selfOf(c).id, requestedByUserId: c.actor!.id, approverId: a.employeeId, approverUserId: a.userId, approverName: a.name, requestedAt: at, reason: parsed.reason, revision, snapshot: structuredClone(p.snapshot), fingerprint: p.fingerprint, proofGoalIds: p.goalIds };
    state = { records: [...state.records, record], events: [...state.events] };
    goals = goals.map(x => x.id === goalId ? { ...x, completion: { ...x.completion!, revision, currentRequestId: id } } : x); requestStatus = "pending";
  } else {
    const row = w.requests.find(r => r.id === requestId && r.goalId === goalId), decision = (parsed as DecisionBody).decision;
    if (!row?.canDecide || decision === "confirmed" && !row.canConfirm) return fail("STALE_PROOF", "This request is no longer confirmable or decision authority is unavailable. Reload and review again.");
    if (decision === "confirmed") { goals = coordinatedProgress(c, goalId, c.completionPolicy!.completePlanIds, id => recalculatedGoalIds.push(id)); goalStatus = "completed"; }
    id = requestId; requestStatus = decision;
    state = { records: [...state.records], events: [...state.events, { requestId, goalId, revision, decision, actorId: selfOf(c).id, actorUserId: c.actor!.id, reason: parsed.reason, at }] };
    goals = goals.map(x => x.id === goalId ? { ...x, status: goalStatus, completion: { revision, currentRequestId: null, confirmedCompletionId: decision === "confirmed" ? id : null, completedAt: decision === "confirmed" ? at : null } } : x);
  }
  integrity({ ...c, goals, completionState: state });
  return { goals, state, recalculatedGoalIds, result: { requestId: id, goalStatus, requestStatus, completionRevision: revision } satisfies Result };
}
