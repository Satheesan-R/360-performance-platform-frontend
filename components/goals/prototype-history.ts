import { prototypeSelf, type PrototypeActor, type PrototypeObjective } from "./prototype-goal-eligibility";
import type { PlanDetail } from "./plans.types";
import type { Config } from "./aggregation.types";
import { HistoryError, type Category, type Coverage, type GoalChoice, type HistoryEvent, type HistoryPage, type HistorySource, type Options, type Query } from "./history.types";
import { counter, matches, mergePage, validateQuery, verifyEvent, verifyOptions } from "./history-utils";
import { safeEvidenceLink } from "./check-in-validation";

export type HistoryField = "owner" | "actor" | "reason" | "definition" | "measurement" | "workflow" | "aggregation" | "progress" | "evidence" | "source";
export interface HistoryPolicy { grants: readonly { goalId: string; employeeId: string; userId: string; metadata: boolean; fields: readonly HistoryField[] }[] }
export interface StoredHistoryEvent extends HistoryEvent { goalId: string; eventKey: string; correlationId: string; contributorIds: readonly string[] }
export interface HistoryState { events: readonly StoredHistoryEvent[]; coverage: Readonly<Record<string, Coverage>> }
export interface HistoryContext { goals: readonly PrototypeObjective[]; plans: readonly PlanDetail[]; actor: PrototypeActor | null; state: HistoryState; policy?: HistoryPolicy; canReadSource: (source: HistorySource, goalId: string) => boolean }
export interface EventInput { goalId: string; eventKey: string; correlationId: string; type: string; category: Category; occurredAt: string; actorName: string | null; before: PrototypeObjective | null; after: PrototypeObjective; reason?: string | null; measurement?: HistoryEvent["measurement"]; workflow?: HistoryEvent["workflow"]; configuration?: Config; source?: HistorySource; created?: boolean; definition?: boolean; evidenceLinks?: readonly string[] }
const fail = (code: string, message: string): never => { throw new HistoryError(code, message); };
const n = (x: unknown, positive = false) => counter(x, positive) ? x : null;
const pct = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 100 ? x : null;
function integrity(state: HistoryState) {
  if (!state || !Array.isArray(state.events) || !state.coverage || Object.values(state.coverage).some(c => !["complete", "partial", "unknown"].includes(c))) return fail("INVALID_DATA", "History coverage is inconsistent.");
  const ids = new Set<string>(), keys = new Set<string>(), sequences = new Map<string, number>();
  for (const e of state.events) {
    verifyEvent(e);
    if (!e.goalId || !e.eventKey || !e.correlationId || !Array.isArray(e.contributorIds) || e.contributorIds.some((id: unknown) => typeof id !== "string" || !id) || ids.has(e.id) || keys.has(JSON.stringify([e.goalId, e.eventKey])) || e.sequence !== (sequences.get(e.goalId) ?? 0) + 1) return fail("INVALID_DATA", "Recorded history ordering is inconsistent.");
    ids.add(e.id); keys.add(JSON.stringify([e.goalId, e.eventKey])); sequences.set(e.goalId, e.sequence);
  }
}
/** Called only while preparing an existing authorized business transaction. */
export function appendHistory(state: HistoryState, inputs: readonly EventInput[], goals: readonly PrototypeObjective[]): HistoryState {
  integrity(state);
  const events = [...state.events], coverage = { ...state.coverage };
  for (const input of inputs) {
    const { after: g, before, configuration } = input;
    const sequence = events.filter(e => e.goalId === input.goalId).at(-1)?.sequence ?? 0;
    if (!counter(sequence + 1, true) || !input.eventKey || !input.correlationId || g.id !== input.goalId || events.some(e => e.goalId === input.goalId && e.eventKey === input.eventKey)) return fail("INVALID_DATA", "History event cannot be recorded uniquely.");
    const event: StoredHistoryEvent = {
      goalId: g.id, id: `${g.id}:history:${sequence + 1}`, sequence: sequence + 1, eventKey: input.eventKey, correlationId: input.correlationId,
      occurredAt: new Date(input.occurredAt).toISOString(), type: input.type, category: input.category, actorName: input.actorName,
      version: n(g.version, true), approvalRevision: n(g.workflow?.revision), checkInRevision: n(g.checkInRevision), completionRevision: n(g.completion?.revision),
      reason: input.reason?.trim() || null, definition: input.definition ? { title: g.title, description: g.description, scope: g.scope } : null,
      measurement: structuredClone(input.measurement ?? null), workflow: input.workflow ? structuredClone(input.workflow) : null,
      aggregation: configuration ? { mode: configuration.mode, ownShareBps: configuration.ownShareBps, childShareBps: configuration.childShareBps, contributors: configuration.children.map(x => ({ title: goals.find(ch => ch.id === x.goalId)?.title ?? null, weightBps: x.weightBps })) } : null,
      contributorIds: configuration?.children.map(x => x.goalId) ?? [],
      progress: { before: { reported: pct(before?.reportedProgress), verified: pct(before?.verifiedProgress) }, after: { reported: pct(g.reportedProgress), verified: pct(g.verifiedProgress) } },
      evidenceLinks: input.evidenceLinks?.filter(safeEvidenceLink) ?? [], restricted: input.evidenceLinks?.some(l => !safeEvidenceLink(l)) ?? false, source: input.source ?? null,
    };
    events.push(event); coverage[g.id] = input.created ? "complete" : coverage[g.id] === "complete" ? "complete" : "partial";
  }
  const next = { events, coverage }; integrity(next); return structuredClone(next);
}
function grant(c: HistoryContext, id: string) {
  const self = prototypeSelf(c.actor);
  if (!self || c.actor?.personalAccess === false) return null;
  const grants = c.policy?.grants.filter(g => g.goalId === id && g.employeeId === self.id && g.userId === c.actor?.id && g.metadata === true) ?? [];
  return grants.length === 1 ? grants[0] : null;
}
function readable(c: HistoryContext, id: string) { return !!grant(c, id) && c.goals.some(g => g.id === id && g.canViewDetails && c.plans.some(p => p.id === g.planId && p.canViewDetails)); }
function goalChoice(c: HistoryContext, g: PrototypeObjective): GoalChoice {
  return { id: g.id, title: g.title, planId: g.planId, planTitle: c.plans.find(p => p.id === g.planId)!.title, scope: g.scope, ownerName: grant(c, g.id)?.fields.includes("owner") ? g.ownerName : null };
}
export function historyOptions(c: HistoryContext): Options {
  if (!prototypeSelf(c.actor) || c.actor?.personalAccess === false) return fail("FORBIDDEN", "Your trusted Goal workspace context is unavailable.");
  if (new Set(c.goals.map(g => g.id)).size !== c.goals.length) return fail("INVALID_DATA", "Goal options are inconsistent.");
  const goals = c.goals.filter(g => readable(c, g.id));
  if (goals.length > 2000) return fail("SIZE_LIMIT", "Complete authorized history options exceed the supported limit.");
  return verifyOptions({ goals: goals.map(g => goalChoice(c, g)), complete: true, available: !!c.policy });
}
function project(c: HistoryContext, raw: StoredHistoryEvent): HistoryEvent {
  const fields = grant(c, raw.goalId)!.fields;
  const allowed = (field: HistoryField) => fields.includes(field);
  const childrenAllowed = raw.contributorIds.every(id => readable(c, id));
  const e: HistoryEvent = { id: raw.id, sequence: raw.sequence, occurredAt: raw.occurredAt, type: raw.type, category: raw.category,
    actorName: allowed("actor") ? raw.actorName : null, reason: allowed("reason") ? raw.reason : null,
    version: raw.version, approvalRevision: raw.approvalRevision, checkInRevision: raw.checkInRevision, completionRevision: raw.completionRevision,
    definition: allowed("definition") ? raw.definition : null, measurement: allowed("measurement") ? raw.measurement : null,
    workflow: allowed("workflow") ? raw.workflow : null, aggregation: allowed("aggregation") && raw.aggregation ? { ...raw.aggregation, contributors: childrenAllowed ? raw.aggregation.contributors : [] } : null,
    progress: allowed("progress") ? raw.progress : null, evidenceLinks: allowed("evidence") && allowed("measurement") ? raw.evidenceLinks.filter(safeEvidenceLink) : [],
    restricted: raw.restricted || !childrenAllowed || ["actor", "reason", "definition", "measurement", "workflow", "aggregation", "progress", "evidence"].some(f => !allowed(f as HistoryField)),
    source: allowed("source") && raw.source && c.canReadSource(raw.source, raw.goalId) ? raw.source : null };
  return structuredClone(verifyEvent(e));
}
export function historyPage(c: HistoryContext, goalId: string, q: Query): HistoryPage {
  try { validateQuery(q); } catch { return fail("INVALID_QUERY", "Check the UTC dates, category and page cursor."); }
  if (!readable(c, goalId)) return fail("UNAVAILABLE", "Goal history is unavailable or unauthorized.");
  integrity(c.state);
  const all = c.state.events.filter(e => e.goalId === goalId), maximum = all.at(-1)?.sequence ?? 0, water = q.snapshotThrough ?? maximum;
  if (water > maximum) return fail("STALE_CURSOR", "History snapshot changed. Reload history.");
  const records = all.filter(e => e.sequence <= water && (q.beforeSequence === undefined || e.sequence < q.beforeSequence) && matches(e, q)).reverse();
  const events = records.slice(0, q.limit).map(e => project(c, e));
  const page: HistoryPage = { goal: goalChoice(c, c.goals.find(g => g.id === goalId)!), events, snapshotThrough: water, nextBeforeSequence: records.length > q.limit ? events.at(-1)!.sequence : null, coverage: c.state.coverage[goalId] ?? "unknown" };
  mergePage([], page, goalId, q.snapshotThrough, q); return page;
}
