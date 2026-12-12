// Shared prototype calculations run at the store boundary, never in React.
import type { VerificationContext } from "./prototype-verification";
import { trustedHistory } from "./prototype-verification";
import type { AggregationPolicy } from "./prototype-aggregation";
import { eligibleContributor } from "./prototype-aggregation";
import { configurationFor, preview } from "./aggregation-validation";
import { progress } from "./check-in-validation";
import type { Progress, View } from "./aggregation.types";
import { CompletionError } from "./completion.types";
type Context = VerificationContext & { aggregationPolicy?: AggregationPolicy };
const unavailable = (): Progress => ({ reported: null, verified: null, verificationIncomplete: true });
export function projectProgress(c: Context, id: string, visiting = new Set<string>()): Progress {
  const g = c.goals.find(g => g.id === id);
  if (!g || visiting.has(id) || visiting.size > 4) throw new CompletionError("INVALID_GRAPH", "Contribution information unavailable.");
  if (g.status === "cancelled") return { reported: 0, verified: 0, verificationIncomplete: true };
  if (g.status === "completed") {
    const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
    return finite(g.reportedProgress) && finite(g.verifiedProgress) ? { reported: g.reportedProgress, verified: g.verifiedProgress, verificationIncomplete: g.unverified === true } : unavailable();
  }
  const config = configurationFor(g);
  if (!config) return unavailable();
  const next = new Set(visiting).add(id);
  let own = unavailable();
  if (config.ownShareBps && g.keyResults?.length && trustedHistory(c, g)) {
    let reported = 0, verified = 0, incomplete = false;
    for (const k of g.keyResults) {
      const rows = c.state.records.filter(r => r.goalId === id && r.krId === k.id).sort((a, b) => b.sequence - a.sequence);
      const rp = rows.find(r => r.status !== "rejected"), vp = rows.find(r => r.status === "accepted");
      reported += progress(rp?.actual ?? k.baseline, k)!; verified += progress(vp?.actual ?? k.baseline, k)!; incomplete ||= !vp;
    }
    own = { reported: reported / g.keyResults.length, verified: verified / g.keyResults.length, verificationIncomplete: incomplete };
  }
  const children = config.children.map(x => {
    const child = c.goals.find(ch => ch.id === x.goalId);
    if (!child || !c.aggregationPolicy?.completeParents.includes(id) || child.status !== "cancelled" && !eligibleContributor(c.goals, g, child, c.aggregationPolicy)) throw new CompletionError("INVALID_GRAPH", "Contribution information unavailable.");
    return { id: child.id, title: child.title, scope: child.scope, status: child.status, parentId: g.id, planId: g.planId, canContribute: true, progress: projectProgress(c, child.id, next) };
  });
  return preview({ scope: g.scope, ownProgress: own, children } as View, config);
}
export function coordinatedProgress(c: Context, id: string, completePlans: readonly string[], recorded?: (goalId: string) => void) {
  const g = c.goals.find(g => g.id === id);
  if (!g || !completePlans.includes(g.planId)) throw new CompletionError("UNAVAILABLE", "Complete trusted Plan contribution information is required.");
  const planGoals = c.goals.filter(x => x.planId === g.planId);
  if (planGoals.length > 2000 || new Set(c.goals.map(x => x.id)).size !== c.goals.length || planGoals.some(x => ["active", "completed"].includes(x.status) && !configurationFor(x))) throw new CompletionError("UNAVAILABLE", "Complete trusted contribution definitions are required.");
  const affected = new Set([id]);
  for (let changed = true; changed;) {
    changed = false;
    for (const parent of c.goals) {
      if (!["active", "completed"].includes(parent.status) || !configurationFor(parent)?.children.some(x => affected.has(x.goalId))) continue;
      if (parent.planId !== g.planId || parent.status === "completed") throw new CompletionError("LOCKED", "A frozen contributing ancestor prevents this completion.");
      if (!affected.has(parent.id)) { affected.add(parent.id); changed = true; }
    }
  }
  const updates = new Map<string, Progress>();
  for (const goalId of affected) {
    const p = projectProgress(c, goalId);
    if (p.reported === null || p.verified === null) throw new CompletionError("UNAVAILABLE", "Affected Goal progress cannot be refreshed safely.");
    updates.set(goalId, p);
  }
  for (const goalId of affected) recorded?.(goalId);
  return c.goals.map(row => { const p = updates.get(row.id); return p ? { ...row, reportedProgress: p.reported, verifiedProgress: p.verified, unverified: p.verificationIncomplete } : row; });
}
