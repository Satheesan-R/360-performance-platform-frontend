"use client";
import { verifiedLabel } from "./overview-utils";
import Link from "next/link";

import { useEffect, useId, useState } from "react";
import type { MyGoalsAdapter, MyGoalsData, MyGoalsQuery, PersonalGoal } from "./my-goals.types";
import { actualLabel, defaultQuery, progressLabel, verifyPage } from "./my-goals-utils";
import styles from "./my-goals.module.css";
import type { ReactNode } from "react";

interface Props {
  adapter: MyGoalsAdapter; identityKey: string; employeeId: string; refreshKey?: number;
  onView?: (id: string) => void; onPropose?: (initialPlanId: string) => void; proposalReady?: boolean; detailsReady?: boolean;
  onApprovals?: () => void; approvalActions?: (id: string) => ReactNode;
  onCheckIns?: () => void; checkInActions?: (goalId: string, krId?: string) => ReactNode;
  completionActions?: (goalId: string) => ReactNode;
  historyActions?: (goalId: string) => ReactNode;
}
interface Result { key: string; adapter: MyGoalsAdapter; data?: MyGoalsData; plans?: MyGoalsData["plans"]; error?: string }
const pretty = (value: string | null) => value ? value.replaceAll("_", " ").replace(/^./, first => first.toUpperCase()) : "Unavailable";
export default function MyGoals(props: Props) { return <PersonalWorkspace key={JSON.stringify([props.identityKey, props.employeeId])} {...props} />; }
export function PersonalWorkspace({ adapter, employeeId, onView, onPropose, onApprovals, approvalActions, onCheckIns, checkInActions, completionActions, historyActions, proposalReady = false, detailsReady = false, refreshKey = 0 }: Props) {
  const id = useId();
  const [query, setQuery] = useState<MyGoalsQuery>({ ...defaultQuery });
  const [result, setResult] = useState<Result | null>(null), [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState<{ result: Result; ids: string[] } | null>(null);
  const key = JSON.stringify([query, retry, refreshKey, employeeId]);
  const current = result?.key === key && result.adapter === adapter ? result : null;
  const data = current?.data;
  const plans = data?.plans ?? (result?.adapter === adapter ? result.data?.plans ?? result.plans : undefined) ?? [];
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => { controller.signal.throwIfAborted(); return adapter.list(query, controller.signal); }).then(value => {
      if (controller.signal.aborted) return;
      setResult({ key, adapter, data: structuredClone(verifyPage(value, employeeId, query)) });
    }).catch(cause => {
      if (controller.signal.aborted) return;
      const code = (cause as { code?: string })?.code;
      const error = ["UNAUTHENTICATED", "FORBIDDEN"].includes(code ?? "") ? "Your accountable Employee context is unavailable or access is denied." :
        code === "PLAN_UNAVAILABLE" ? "Goal Plan unavailable. Select an authorized Plan or retry." :
        code === "INCOMPLETE_DATA" ? "The complete personal Goal population could not be loaded. No partial results are shown." : "Unable to load My Goals. Please try again.";
      setResult(old => ({ key, adapter, error, plans: old?.adapter === adapter ? old.data?.plans ?? old.plans : undefined }));
    });
    return () => controller.abort();
  }, [adapter, employeeId, query, key]);
  function change(patch: Partial<MyGoalsQuery>) { setExpanded(null); setQuery(old => ({ ...old, ...patch, page: patch.page ?? 1 })); }
  const pages = data ? Math.max(1, Math.ceil(data.pagination.total / query.limit)) : 1;
  const metrics = [["My Goals", data?.summary.total], ["Active", data?.summary.active], ["Pending approval", data?.summary.pendingApproval], ["Completed", data?.summary.completed]] as const;
  return <main className={styles.myGoals} aria-labelledby={`${id}-title`}>
    <p className={styles.crumb}>Goal &amp; OKR / My Goals</p>
    <header className={styles.between}><div><h1 id={`${id}-title`}>My Goals</h1><p>Track your personally owned Objectives and measurable outcomes.</p></div>
      <div className={styles.actions}><Link href="/employee/goals/verification" className="rounded-lg border border-slate-200 px-3 py-2 font-semibold text-blue-700 focus-visible:outline-blue-600">Verification</Link>{onApprovals && <button type="button" onClick={onApprovals}>Goal approvals</button>}{onCheckIns && <button type="button" onClick={onCheckIns}>Manual Check-ins</button>}{data?.access.proposeGoal && <button type="button" className={styles.primary} disabled={!proposalReady || !onPropose} onClick={() => { if (proposalReady) onPropose?.(query.planId); }}>+ Propose Goal</button>}</div>
    </header>
    <p><Link href="/employee/goals/completion-requests" className="font-semibold text-blue-700 underline focus-visible:outline-blue-600">Completion Requests</Link></p>
    <p><Link href="/employee/goals/progress-history" className="font-semibold text-blue-700 underline focus-visible:outline-blue-600">Progress History</Link></p>
    <p><Link href="/employee/goals/progress-reports" className="font-semibold text-blue-700 underline focus-visible:outline-blue-600">Progress Reports</Link></p>
    {data && <p>Accountable owner: <strong>{data.self.name}</strong></p>}
    <div className={styles.counts} aria-label="Personal Goal summary">{metrics.map(([label, value]) => <section key={label} className={styles.card}><span>{label}</span><strong>{!current ? "…" : value ?? "Unavailable"}</strong></section>)}</div>
    <section className={`${styles.card} ${styles.filters}`} aria-label="Personal Goal filters">
      <label htmlFor={`${id}-search`}>Search Goals<input id={`${id}-search`} name="search" type="search" maxLength={160} placeholder="Search by title" value={query.search} onChange={event => change({ search: event.target.value })} /></label>
      <label htmlFor={`${id}-plan`}>Goal Plan<select id={`${id}-plan`} name="planId" value={query.planId} onChange={event => change({ planId: event.target.value })}>
        <option value="">All Plans</option>{query.planId && !plans.some(plan => plan.id === query.planId) && <option value={query.planId}>Selected Plan unavailable</option>}
        {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.title}</option>)}
      </select></label>
      <label htmlFor={`${id}-status`}>Lifecycle<select id={`${id}-status`} name="status" value={query.status} onChange={event => change({ status: event.target.value as MyGoalsQuery["status"] })}>
        {["all", "draft", "active", "completed", "cancelled"].map(status => <option key={status} value={status}>{pretty(status)}</option>)}
      </select></label>
      <button type="button" onClick={() => { setExpanded(null); setQuery({ ...defaultQuery }); }}>Clear filters</button>
    </section>
    {!current ? <section className={styles.card} aria-busy="true"><p role="status">Loading personal Goals…</p></section> : current.error ? <section className={styles.card}>
      <p role="alert" className={styles.error}>{current.error}</p><button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
    </section> : data ? <>
      <p role="status">{data.pagination.total} matching Goals</p>
      {!data.goals.length ? <section className={styles.card}><p>{data.summary.total === 0 ? "No personally owned Goals yet." : query.page > pages ? "No personal Goals on this page." : "No matching personal Goals."}</p>
        {query.page > pages && <button type="button" onClick={() => change({ page: 1 })}>First page</button>}
      </section> : data.goals.map(goal => <GoalCard key={goal.id} goal={goal} prefix={id}
        open={expanded?.result === current && expanded.ids.includes(goal.id)} toggle={() => setExpanded(old => ({ result: current, ids: old?.result === current ? old.ids.includes(goal.id) ? old.ids.filter(value => value !== goal.id) : [...old.ids, goal.id] : [goal.id] }))}
        ready={detailsReady && !!onView} onView={() => { if (detailsReady && goal.canViewDetails) onView?.(goal.id); }} approvalActions={approvalActions?.(goal.id)} checkInActions={checkInActions} completionActions={completionActions} historyActions={historyActions} />)}
      <nav className={styles.between} aria-label="Personal Goal pages"><span>Page {query.page} of {pages}</span><div className={styles.actions}>
        <button type="button" disabled={query.page <= 1} onClick={() => change({ page: query.page - 1 })}>Previous</button>
        <button type="button" disabled={query.page >= pages || query.page >= 10000} onClick={() => change({ page: query.page + 1 })}>Next</button>
      </div></nav>
    </> : null}
  </main>;
}
export function GoalCard({ goal, open, toggle, onView, ready, prefix, approvalActions, checkInActions, completionActions, historyActions }: { goal: PersonalGoal; open: boolean; toggle: () => void; onView: () => void; ready: boolean; prefix: string; approvalActions?: ReactNode; checkInActions?: (goalId: string, krId?: string) => ReactNode; completionActions?: (goalId: string) => ReactNode; historyActions?: (goalId: string) => ReactNode }) {
  const controls = `${prefix}-${encodeURIComponent(goal.id)}-krs`;
  return <article className={styles.card} aria-label={`Personal Goal: ${goal.title}`} data-personal-goal={goal.id}>
    <div className={styles.between}><div><small>{goal.planTitle ?? "Plan unavailable"} · {pretty(goal.scope)}</small><h2>{goal.title}</h2><p>{goal.description || "No description provided."}</p></div><span className={`${styles.status} ${styles[goal.status]}`}>{pretty(goal.status)}</span></div>
    <p className={styles.meta}>Approval: {pretty(goal.approval)} · Plan: {pretty(goal.planStatus)} · {pretty(goal.aggregationMode)}</p>
    <p className={styles.meta}>{goal.alignment === "aligned" && goal.parent ? `Aligned to: ${goal.parent.title}` : goal.alignment === "root" ? "Organization root" : goal.alignment === "standalone" ? "Standalone Goal" : "Parent unavailable"}</p>
    <div className={styles.dual}><Progress name="Reported" value={goal.reportedProgress} title={goal.title} /><Progress name="Verified" value={goal.verifiedProgress} title={goal.title} unverified={goal.unverified} /></div>
    <div className={`${styles.between} ${styles.cardActions}`}><button type="button" aria-label={`${open ? "Hide" : "Show"} Key Results: ${goal.title}`} aria-expanded={open} aria-controls={controls} onClick={toggle}>{open ? "Hide" : "Show"} Key Results ({goal.keyResults?.length ?? "unavailable"})</button>
      <button type="button" disabled={!ready || !goal.canViewDetails} aria-label={`View Goal Details: ${goal.title}`} onClick={() => { if (ready && goal.canViewDetails) onView(); }}>View Goal Details →</button>
    </div>
    {approvalActions}
    {checkInActions?.(goal.id)}
    {completionActions?.(goal.id)}
    {historyActions?.(goal.id)}
    <section id={controls} hidden={!open} className={styles.krs} aria-label={`Key Results: ${goal.title}`}><h3>Key Results</h3>
      {goal.keyResults === null ? <p>Key Result information unavailable.</p> : !goal.keyResults.length ? <p>No Key Results defined.</p> : goal.keyResults.map(kr => <div key={kr.id} className={styles.kr}>
        <div className={styles.between}><strong>{kr.title}</strong><small>{pretty(kr.type)}</small></div>
        <p>Baseline: {kr.baseline} · Target: {kr.target} {kr.unit} · Evidence {kr.evidenceRequired ? "required" : "optional"}</p>
        <div className={styles.dual}><div><small>Reported actual: {actualLabel(kr.reportedActual, kr.unit)}</small><Progress name="Reported" value={kr.reportedProgress} title={kr.title} /></div>
          <div><small>Verified actual: {actualLabel(kr.verifiedActual, kr.unit)}</small><Progress name="Verified" value={kr.verifiedProgress} title={kr.title} unverified={kr.unverified} /></div></div>
        {checkInActions?.(goal.id, kr.id)}
      </div>)}
    </section>
  </article>;
}
function Progress({ name, value, title, unverified }: { name: "Reported" | "Verified"; value: number | null; title: string; unverified?: boolean }) {
  const text = verifiedLabel(value, name === "Verified" && unverified, progressLabel(value));
  return <div className={`${styles.progress} ${name === "Verified" ? styles.verified : ""}`}><span>{name}<strong>{text}</strong></span>
    {text !== "Unavailable" && <div className={styles.track} role="progressbar" aria-label={`${name} progress: ${title}`} aria-valuenow={value!} aria-valuemin={0} aria-valuemax={100} aria-valuetext={text}><div style={{ width: `${value}%` }} /></div>}
  </div>;
}
