import type { PrototypeActor, PrototypeObjective } from "./prototype-goal-eligibility";
import { prototypeSelf } from "./prototype-goal-eligibility";
import type { CheckInContext } from "./prototype-check-ins";
import { historyComplete } from "./prototype-check-ins";
import { progress } from "./check-in-validation";
import { trustedHistory } from "./prototype-verification";
import { validDefinition } from "./key-result-validation";
import { AggregationError, type Config, type Progress, type Save, type View } from "./aggregation.types";
import { configurationFor, configKey, errors, hasContributionDependency, levels, saveRequest, verifyView } from "./aggregation-validation";
export interface AggregationPolicy {
  grants: readonly { goalId: string; employeeId: string; userId: string; read: boolean; configure: boolean }[];
  completeParents: readonly string[];
  organizations: Readonly<Record<string, string>>;
  contributors: readonly { parentId: string; childId: string; eligible: boolean }[];
}
export interface AggregationAudit { goalId: string; fromVersion: number; version: number; approvalRevision: number; actorId: string; employeeId: string; reason: string; at: string; before: Config; configuration: Config }
export type AggregationContext = CheckInContext & { aggregationPolicy?: AggregationPolicy };
const fail = (code: string, message: string): never => { throw new AggregationError(code, message); };
const validCounter = (n: unknown, positive = false): n is number => Number.isSafeInteger(n) && Number(n) >= (positive ? 1 : 0) && Number(n) < Number.MAX_SAFE_INTEGER;
function grant(policy: AggregationPolicy | undefined, actor: PrototypeActor | null, goalId: string) { const self = prototypeSelf(actor); return policy?.grants.find(p => p.goalId === goalId && p.employeeId === self?.id && p.userId === actor?.id); }
export function canReadAggregation(g: PrototypeObjective, actor: PrototypeActor | null, policy?: AggregationPolicy): boolean {
  return actor?.personalAccess !== false && !!prototypeSelf(actor) && g.canViewDetails && (g.ownerId === prototypeSelf(actor)?.id || actor?.role === "hr" || grant(policy, actor, g.id)?.read === true);
}
export function eligibleContributor(goals: readonly PrototypeObjective[], parent: PrototypeObjective, child: PrototypeObjective, policy?: AggregationPolicy): boolean {
  return typeof policy?.organizations[parent.id] === "string" && !!policy.organizations[parent.id].trim() && policy.organizations[parent.id] === policy.organizations[child.id] && child.parentId === parent.id && child.planId === parent.planId &&
    levels.indexOf(child.scope) > levels.indexOf(parent.scope) && ["active", "completed"].includes(child.status) && child.approval === "approved" && policy.contributors.some(p => p.parentId === parent.id && p.childId === child.id && p.eligible) && goals.filter(g => g.id === child.id).length === 1;
}
export function aggregationDefinitionProblem(goals: readonly PrototypeObjective[], g: PrototypeObjective, policy?: AggregationPolicy): string | null {
  const config = configurationFor(g);
  if (!config) return "The complete aggregation definition is unavailable.";
  if (config.mode === "own_key_results") return null;
  if (!policy?.completeParents.includes(g.id)) return "Complete contributor eligibility is unavailable.";
  for (const weight of config.children) {
    const child = goals.find(ch => ch.id === weight.goalId);
    if (!child || !eligibleContributor(goals, g, child, policy)) return "A selected child is no longer eligible. Revise the draft before approval.";
  }
  return null;
}
const finite = (n: number | null) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
function ownProjection(c: AggregationContext, g: PrototypeObjective): Progress {
  const unknown: Progress = { reported: null, verified: null, verificationIncomplete: true };
  if (!g.keyResults?.length || !trustedHistory(c, g)) return unknown;
  let reported = 0, verified = 0, incomplete = false;
  for (const k of g.keyResults) {
    const rows = c.state.records.filter(r => r.goalId === g.id && r.krId === k.id).sort((a, b) => b.sequence - a.sequence);
    const rp = rows.find(r => r.status !== "rejected"), vp = rows.find(r => r.status === "accepted");
    reported += progress(rp?.actual ?? k.baseline, k)!; verified += progress(vp?.actual ?? k.baseline, k)!; incomplete ||= !vp;
  }
  return { reported: reported / g.keyResults.length, verified: verified / g.keyResults.length, verificationIncomplete: incomplete };
}
export function aggregationView(c: AggregationContext, id: string): View {
  if (new Set(c.goals.map(g => g.id)).size !== c.goals.length) return fail("INVALID_DATA", "Goal identifiers are inconsistent.");
  const g = c.goals.find(g => g.id === id), self = prototypeSelf(c.actor), plan = g && c.plans.find(p => p.id === g.planId && p.canViewDetails);
  if (!g || !plan || !self || !canReadAggregation(g, c.actor, c.aggregationPolicy)) return fail("UNAVAILABLE", "Aggregation configuration unavailable.");
  const direct = c.goals.filter(ch => ch.parentId === g.id && ch.planId === g.planId), visible = direct.filter(ch => canReadAggregation(ch, c.actor, c.aggregationPolicy) && levels.indexOf(ch.scope) > levels.indexOf(g.scope));
  if (direct.length > 2000 || c.goals.filter(ch => ch.planId === g.planId).length > 2000) return fail("SIZE_LIMIT", "Complete aggregation data exceeds the supported limit.");
  const original = configurationFor(g), current = original && original.children.every(x => visible.some(ch => ch.id === x.goalId)) ? original : null;
  const complete = !!c.aggregationPolicy?.completeParents.includes(id) && visible.length === direct.length;
  let blocker: string | null = null;
  if (!grant(c.aggregationPolicy, c.actor, id)?.configure || !grant(c.aggregationPolicy, c.actor, id)?.read) blocker = "Configuration changes are not authorized for your account.";
  else if (g.status !== "draft" || !["draft", "active"].includes(plan.status) || !["not_submitted", "changes_requested", "rejected"].includes(g.approval ?? "")) blocker = "This Goal or Plan is read-only. Approved and active definitions require a separate revision workflow.";
  else if (!validCounter(g.version, true) || !validCounter(g.workflow?.revision) || g.workflow?.currentSubmissionId || c.approvals.state.records.some(s => s.goalId === id && !c.approvals.state.events.some(e => e.submissionId === s.id && e.status !== "activated"))) blocker = "Current version or submission history is unavailable.";
  else if (hasContributionDependency(c.goals, id)) blocker = "A contributing parent requires coordinated progress updates before this definition can change.";
  else if (g.checkInRevision !== 0 || !historyComplete(c, g)) blocker = "Recorded or unknown check-in history locks configuration changes.";
  else if (!current) blocker = "The complete current configuration is unavailable.";
  const children = visible.map(ch => ({ id: ch.id, title: ch.title, scope: ch.scope, status: ch.status, parentId: id, planId: g.planId,
    canContribute: eligibleContributor(c.goals, g, ch, c.aggregationPolicy), progress: { reported: ch.status === "cancelled" ? 0 : finite(ch.reportedProgress), verified: ch.status === "cancelled" ? 0 : finite(ch.verifiedProgress), verificationIncomplete: ch.status === "cancelled" || ownProjection(c, ch).verificationIncomplete || ch.verifiedProgress === null || ch.reportedProgress !== ch.verifiedProgress } }));
  const view: View = { goalId: id, title: g.title, ownerName: g.ownerName, scope: g.scope, status: g.status, planId: plan.id, planTitle: plan.title, planStatus: plan.status, approval: g.approval,
    version: validCounter(g.version, true) ? g.version : null, approvalRevision: validCounter(g.workflow?.revision) ? g.workflow!.revision : null, checkInRevision: validCounter(g.checkInRevision) ? g.checkInRevision! : null,
    canConfigure: blocker === null, childrenComplete: complete, ownKRCount: Array.isArray(g.keyResults) && g.keyResults.every(validDefinition) ? g.keyResults.length : null, ownProgress: ownProjection(c, g),
    currentProgress: { reported: finite(g.reportedProgress), verified: finite(g.verifiedProgress), verificationIncomplete: g.unverified === true || g.verifiedProgress === null || g.reportedProgress !== g.verifiedProgress }, currentMode: g.aggregationMode ?? null, current, children, blocker };
  try { return verifyView(view, id); } catch { return fail("INVALID_DATA", "Aggregation data could not be validated."); }
}
export function saveAggregation(c: AggregationContext, id: string, input: Save) {
  let parsed: Save; try { parsed = saveRequest(id, input).body; } catch { return fail("INVALID_INPUT", "Check the configuration, reason, confirmation and expected revisions."); }
  const v = aggregationView(c, id);
  if (v.version !== parsed.expectedVersion || v.approvalRevision !== parsed.expectedApprovalRevision || v.checkInRevision !== parsed.expectedCheckInRevision) return fail("STALE_REVISION", "The Goal changed. Reload and review again.");
  const invalid = errors(v, parsed.configuration); if (invalid.length) return fail("LOCKED", invalid.join(" "));
  if (!v.current || configKey(v.current) === configKey(parsed.configuration)) return fail("NO_CHANGE", "Change the configuration before saving.");
  const version = parsed.expectedVersion + 1, approvalRevision = parsed.expectedApprovalRevision + 1;
  if (!validCounter(version, true) || !validCounter(approvalRevision)) return fail("INVALID_INPUT", "Version cannot be incremented safely.");
  const goals = c.goals.map(g => g.id === id ? { ...g, aggregationMode: parsed.configuration.mode, aggregationConfiguration: structuredClone(parsed.configuration), version, approval: "not_submitted" as const, workflow: { revision: approvalRevision, currentSubmissionId: null } } : g);
  const audit: AggregationAudit = { goalId: id, fromVersion: parsed.expectedVersion, version, approvalRevision, actorId: c.actor!.id, employeeId: prototypeSelf(c.actor)!.id, reason: parsed.reason, at: c.now.toISOString(), before: structuredClone(v.current), configuration: structuredClone(parsed.configuration) };
  aggregationView({ ...c, goals }, id);
  return { goals, audit, result: { version, configuration: structuredClone(parsed.configuration), simulated: true } };
}
