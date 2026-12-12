import type { Config, View, Progress, Save, Receipt } from "./aggregation.types";
import type { PrototypeObjective } from "./prototype-goal-eligibility";
export const modes = { own_key_results: "Own Key Results", children_only: "Children Only", blended: "Blended Aggregation" };
export const levels = ["organization", "department", "team", "individual"];
export const ownConfig = (): Config => ({ mode: "own_key_results", ownShareBps: 10000, childShareBps: 0, children: [] });
const counter = (n: unknown, positive = false): n is number => Number.isSafeInteger(n) && Number(n) >= (positive ? 1 : 0) && Number(n) < Number.MAX_SAFE_INTEGER;
export function bps(s: string): number | null { if (!/^\d{1,3}(\.\d{1,2})?$/.test(s.trim())) return null; const [a, b = ""] = s.trim().split("."); const n = Number(a) * 100 + Number(b.padEnd(2, "0")); return n <= 10000 ? n : null; }
export function validConfig(c: Config, scope?: string): boolean {
  if (!c || Object.keys(c).length !== 4 || Object.keys(c).some(k => !["mode", "ownShareBps", "childShareBps", "children"].includes(k)) || !Object.hasOwn(modes, c.mode) ||
    ![c.ownShareBps, c.childShareBps].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 10000) || c.ownShareBps + c.childShareBps !== 10000 || !Array.isArray(c.children) || c.children.length > 2000) return false;
  if (c.mode === "own_key_results") return c.ownShareBps === 10000 && c.childShareBps === 0 && c.children.length === 0;
  if (scope === "individual" || !c.children.length || (c.mode === "children_only" ? c.ownShareBps !== 0 : c.ownShareBps <= 0 || c.childShareBps <= 0)) return false;
  return new Set(c.children.map(x => x?.goalId)).size === c.children.length && c.children.every(x => x && Object.keys(x).length === 2 && typeof x.goalId === "string" && !!x.goalId.trim() && x.goalId.length <= 256 && counter(x.weightBps, true) && x.weightBps <= 10000) && c.children.reduce((n, x) => n + x.weightBps, 0) === 10000;
}
export const configKey = (c: Config) => JSON.stringify({ mode: c.mode, ownShareBps: c.ownShareBps, childShareBps: c.childShareBps, children: [...c.children].sort((a, b) => a.goalId.localeCompare(b.goalId)).map(x => ({ goalId: x.goalId, weightBps: x.weightBps })) });
export function configurationFor(g: Pick<PrototypeObjective, "aggregationMode" | "aggregationConfiguration" | "scope">): Config | null {
  if (g.aggregationConfiguration !== undefined) return validConfig(g.aggregationConfiguration, g.scope) && g.aggregationConfiguration.mode === g.aggregationMode ? structuredClone(g.aggregationConfiguration) : null;
  return g.aggregationMode === "own_key_results" ? ownConfig() : null;
}
export function hasContributionDependency(goals: readonly PrototypeObjective[], id: string): boolean {
  return goals.some(g => ["active", "completed"].includes(g.status) && configurationFor(g)?.children.some(x => x.goalId === id));
}
export function errors(v: View, c: Config, requireEdit = true): string[] {
  const e: string[] = [];
  if (requireEdit && (!v.canConfigure || v.status !== "draft" || !["draft", "active"].includes(v.planStatus) || !["not_submitted", "changes_requested", "rejected"].includes(v.approval ?? ""))) e.push("This configuration is read-only.");
  if (!validConfig(c, v.scope)) e.push("Use positive weights totaling exactly 100% and valid contribution shares.");
  if (c.ownShareBps > 0 && !v.ownKRCount) e.push("Define own Key Results before assigning an own contribution share.");
  if (c.mode !== "own_key_results" && (!v.childrenComplete || v.scope === "individual")) e.push("Complete eligible direct-child information is required.");
  for (const x of c.children) {
    const ch = v.children.find(ch => ch.id === x.goalId);
    if (!ch || ch.parentId !== v.goalId || ch.planId !== v.planId || levels.indexOf(ch.scope) <= levels.indexOf(v.scope) ||
      (ch.status === "cancelled" ? !v.current?.children.some(old => old.goalId === x.goalId && old.weightBps === x.weightBps) : !ch.canContribute)) e.push("A selected contributor is unavailable, ineligible or has a changed retained weight.");
  }
  return [...new Set(e)];
}
export function preview(v: View, c: Config): Progress {
  const selected = c.children.map(x => ({ child: v.children.find(y => y.id === x.goalId), weight: x.weightBps }));
  const channel = (key: "reported" | "verified") => {
    let n = 0;
    if (c.ownShareBps) { const p = v.ownProgress[key]; if (!percent(p)) return null; n += p * c.ownShareBps / 10000; }
    if (c.childShareBps) for (const { child, weight } of selected) { if (!child) return null; if (child.status === "cancelled") continue; const p = child.progress[key]; if (!percent(p)) return null; n += p * weight * c.childShareBps / 100000000; }
    return n;
  };
  if (!validConfig(c, v.scope)) return { reported: null, verified: null, verificationIncomplete: true };
  const reported = channel("reported"), verified = channel("verified");
  return { reported, verified, verificationIncomplete: verified === null || !!(c.ownShareBps && v.ownProgress.verificationIncomplete) || !!(c.childShareBps && selected.some(x => !x.child || x.child.status === "cancelled" || x.child.progress.verificationIncomplete)) };
}
const percent = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
const nullablePercent = (n: unknown) => n === null || percent(n);
export function saveRequest(id: string, input: Save) {
  const keys = ["configuration", "reason", "confirmed", "expectedVersion", "expectedApprovalRevision", "expectedCheckInRevision"];
  if (!id || !input || Object.keys(input).length !== keys.length || Object.keys(input).some(k => !keys.includes(k)) || !validConfig(input.configuration) || typeof input.reason !== "string" || !input.reason.trim() || input.reason.trim().length > 1000 || input.confirmed !== true || !counter(input.expectedVersion, true) || !counter(input.expectedApprovalRevision) || !counter(input.expectedCheckInRevision)) throw Error("Invalid aggregation request.");
  return { path: `/objectives/${encodeURIComponent(id)}/aggregation`, body: { ...input, reason: input.reason.trim(), configuration: JSON.parse(configKey(input.configuration)) as Config } };
}
export function verifyView(v: View, id: string): View {
  const text = (s: unknown) => typeof s === "string" && !!s.trim();
  const progress = (p: Progress) => !!p && nullablePercent(p.reported) && nullablePercent(p.verified) && typeof p.verificationIncomplete === "boolean";
  if (!v || v.goalId !== id || ![v.title, v.planId, v.planTitle].every(text) || !levels.includes(v.scope) || !["draft", "active", "completed", "cancelled"].includes(v.status) || !["draft", "active", "closed", "archived"].includes(v.planStatus) ||
    v.ownerName !== null && typeof v.ownerName !== "string" || v.approval !== null && !["not_submitted", "pending", "approved", "changes_requested", "rejected"].includes(v.approval) ||
    v.version !== null && !counter(v.version, true) || v.approvalRevision !== null && !counter(v.approvalRevision) || v.checkInRevision !== null && !counter(v.checkInRevision) || v.ownKRCount !== null && !counter(v.ownKRCount) ||
    !progress(v.ownProgress) || !progress(v.currentProgress) || typeof v.canConfigure !== "boolean" || typeof v.childrenComplete !== "boolean" || v.blocker !== null && typeof v.blocker !== "string" ||
    v.currentMode !== null && !Object.hasOwn(modes, v.currentMode) || v.current !== null && (!validConfig(v.current, v.scope) || v.current.mode !== v.currentMode) || !Array.isArray(v.children) || v.children.length > 2000 || new Set(v.children.map(c => c.id)).size !== v.children.length) throw Error("Invalid aggregation response.");
  for (const child of v.children) if (![child.id, child.title].every(text) || child.parentId !== id || child.planId !== v.planId || !levels.includes(child.scope) || levels.indexOf(child.scope) <= levels.indexOf(v.scope) || !["draft", "active", "completed", "cancelled"].includes(child.status) || typeof child.canContribute !== "boolean" || !progress(child.progress)) throw Error("Invalid authorized child.");
  if (v.current?.children.some(x => !v.children.some(ch => ch.id === x.goalId)) || v.canConfigure && (!v.current || v.blocker !== null || !counter(v.version, true) || !counter(v.approvalRevision) || v.checkInRevision !== 0 || v.status !== "draft" || !["draft", "active"].includes(v.planStatus) || !["not_submitted", "changes_requested", "rejected"].includes(v.approval ?? ""))) throw Error("Invalid aggregation capability.");
  if (new TextEncoder().encode(JSON.stringify(v)).length > 10 * 1024 * 1024) throw Error("Aggregation response exceeds the supported limit.");
  return v;
}
export function validReceipt(r: Receipt, input: Save): boolean { return !!r && r.version === input.expectedVersion + 1 && typeof r.simulated === "boolean" && validConfig(r.configuration) && configKey(r.configuration) === configKey(input.configuration); }
