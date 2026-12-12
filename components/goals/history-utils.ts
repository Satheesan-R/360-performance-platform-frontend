import type { Category, Filters, GoalChoice, HistoryEvent, HistoryPage, Options, Query } from "./history.types";
import { safeEvidenceLink } from "./check-in-validation";
export { safeEvidenceLink as safeLink };
export const labels: Record<Category, string> = { definition: "Definition", approval: "Approval", measurement: "Check-in", verification: "Verification", aggregation: "Aggregation", completion: "Completion", lifecycle: "Lifecycle" };
export const defaults: Filters = { category: "all", from: "", to: "" };
export const title = (s: string) => s.replaceAll("_", " ").replace(/^./, s => s.toUpperCase());
export const format = (n: number | null) => n === null ? "Unavailable" : `${Number(n.toFixed(2))}%`;
export const counter = (n: unknown, positive = false): n is number => Number.isSafeInteger(n) && Number(n) >= (positive ? 1 : 0) && Number(n) < Number.MAX_SAFE_INTEGER;
export const validDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
export function queryFor(f: Filters): Query {
  if (!f || !["all", ...Object.keys(labels)].includes(f.category) || typeof f.from !== "string" || typeof f.to !== "string" || f.from && !validDay(f.from) || f.to && !validDay(f.to) || f.from && f.to && f.from > f.to) throw Error("Enter a valid inclusive UTC date interval.");
  return { limit: 20, ...(f.category === "all" ? {} : { category: f.category }), ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}) };
}
export function validateQuery(q: Query): void {
  const keys = ["category", "from", "to", "limit", "beforeSequence", "snapshotThrough"];
  if (!q || Object.keys(q).some(k => !keys.includes(k)) || !counter(q.limit, true) || q.limit > 100 || q.category !== undefined && !Object.hasOwn(labels, q.category) || q.from !== undefined && (typeof q.from !== "string" || !validDay(q.from)) || q.to !== undefined && (typeof q.to !== "string" || !validDay(q.to)) || q.from && q.to && q.from > q.to || (q.beforeSequence === undefined) !== (q.snapshotThrough === undefined) || q.beforeSequence !== undefined && (!counter(q.beforeSequence, true) || !counter(q.snapshotThrough) || q.beforeSequence > q.snapshotThrough)) throw Error("Invalid history filters or cursor.");
}
export function matches(e: HistoryEvent, q: Query) {
  const at = Date.parse(e.occurredAt);
  return (!q.category || q.category === e.category) && (!q.from || at >= Date.parse(q.from + "T00:00:00Z")) && (!q.to || at < Date.parse(q.to + "T00:00:00Z") + 86400000);
}
export function goalOptions(goals: GoalChoice[], plan: string, scope: string, search: string) { const s = search.trim().toLowerCase(); return goals.filter(g => (!plan || g.planId === plan) && (!scope || g.scope === scope) && `${g.title} ${g.ownerName ?? ""}`.toLowerCase().includes(s)); }
const text = (s: unknown): s is string => typeof s === "string" && !!s.trim() && s.length <= 10000;
const nullableText = (s: unknown) => s === null || text(s);
const finite = (n: unknown) => n === null || typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1e12;
const percent = (n: unknown) => n === null || typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
const choice = (g: GoalChoice) => !!g && [g.id, g.title, g.planId, g.planTitle].every(text) && ["organization", "department", "team", "individual"].includes(g.scope) && nullableText(g.ownerName);
export function verifyOptions(o: Options): Options {
  if (!o || o.complete !== true || typeof o.available !== "boolean" || !Array.isArray(o.goals) || o.goals.length > 2000 || o.goals.some(g => !choice(g)) || new Set(o.goals.map(g => g.id)).size !== o.goals.length || !o.available && o.goals.length) throw Error("Complete authorized history options unavailable.");
  return o;
}
export function verifyEvent(e: HistoryEvent): HistoryEvent {
  if (e?.version !== null && !counter(e?.version, true)) throw Error("Invalid historical business version.");
  if (!e || !text(e.id) || !counter(e.sequence, true) || !text(e.type) || !Object.hasOwn(labels, e.category) || !Number.isFinite(Date.parse(e.occurredAt)) || !/^\d{4}-\d{2}-\d{2}T/.test(e.occurredAt) || !nullableText(e.actorName) || ![e.version, e.approvalRevision, e.checkInRevision, e.completionRevision].every(n => n === null || counter(n)) || !nullableText(e.reason) || typeof e.restricted !== "boolean" || !Array.isArray(e.evidenceLinks) || e.evidenceLinks.length > 5 || e.evidenceLinks.some(l => !safeEvidenceLink(l))) throw Error("Invalid recorded history event.");
  const m = e.measurement, a = e.aggregation, p = e.progress;
  if (m && (![m.actual, m.baseline, m.target].every(finite) || !nullableText(m.krTitle) || !nullableText(m.unit) || ![m.sequence, m.correctsSequence].every(n => n === null || counter(n, true)) || m.status !== null && !["pending", "accepted", "rejected"].includes(m.status)) || a && (a.mode !== null && !["own_key_results", "children_only", "blended"].includes(a.mode) || ![a.ownShareBps, a.childShareBps].every(n => n === null || counter(n) && n <= 10000) || !Array.isArray(a.contributors) || a.contributors.length > 2000 || a.contributors.some(c => !nullableText(c.title) || c.weightBps !== null && (!counter(c.weightBps, true) || c.weightBps > 10000))) || p && (!p.before || !p.after || ![p.before.reported, p.before.verified, p.after.reported, p.after.verified].every(percent)) || e.definition && (!text(e.definition.title) || typeof e.definition.description !== "string" || e.definition.description.length > 2000 || !["organization", "department", "team", "individual"].includes(e.definition.scope)) || e.workflow && ![e.workflow.from, e.workflow.to].every(nullableText) || e.source && (!text(e.source.id) || !["approval", "completion"].includes(e.source.kind))) throw Error("Invalid historical fields.");
  return e;
}
export function mergePage(old: HistoryEvent[], p: HistoryPage, goalId: string, water?: number, q?: Query): HistoryEvent[] {
  if (!p || !choice(p.goal) || p.goal.id !== goalId || !counter(p.snapshotThrough) || water !== undefined && p.snapshotThrough !== water || !["complete", "partial", "unknown"].includes(p.coverage) || !Array.isArray(p.events) || p.events.length > (q?.limit ?? 100)) throw Error("History context changed; reload.");
  let previous = old.at(-1)?.sequence ?? q?.beforeSequence ?? Infinity;
  const ids = new Set(old.map(e => e.id));
  for (const e of p.events) { verifyEvent(e); if (e.sequence >= previous || e.sequence > p.snapshotThrough || ids.has(e.id) || q && !matches(e, q)) throw Error("Invalid history ordering or filters; reload."); previous = e.sequence; ids.add(e.id); }
  if (p.nextBeforeSequence !== null && (!counter(p.nextBeforeSequence, true) || !p.events.length || p.nextBeforeSequence !== p.events.at(-1)?.sequence)) throw Error("Invalid history cursor; reload.");
  if (new TextEncoder().encode(JSON.stringify(p)).length > 10 * 1024 * 1024) throw Error("History page exceeds the supported limit.");
  return [...old, ...p.events];
}
